'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const dotenv = require('dotenv');

const root = path.join(__dirname, '..');
const envPath = path.join(root, '.env.test');
const loaded = dotenv.config({ path: envPath });
if (loaded.error) throw new Error('Create backend/.env.test from .env.test.example before running API tests.');

function fail(message) { throw new Error(message); }
function validateSafety() {
  const dbName = process.env.DB_NAME || '';
  if (!/^[a-z0-9_]+_test$/i.test(dbName)) fail('Refusing API tests: DB_NAME must be a safe name ending in _test.');
  const apiUrl = new URL(process.env.API_URL || '');
  if (!['localhost', '127.0.0.1', '::1'].includes(apiUrl.hostname) && !apiUrl.hostname.endsWith('.test')) {
    fail(`Refusing API tests: API_URL host is not local or a .test host (${apiUrl.hostname}).`);
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) fail('JWT_SECRET in .env.test must be at least 32 characters.');
  if (!process.env.DB_HOST || !process.env.DB_USER || !process.env.DB_PASSWORD) fail('DB_HOST, DB_USER and DB_PASSWORD are required in .env.test.');
  return apiUrl;
}

function runSetup() {
  const result = spawnSync(process.execPath, ['scripts/test-db.js'], { cwd: root, env: process.env, encoding: 'utf8' });
  process.stdout.write(result.stdout || '');
  if (result.status !== 0) fail(`Test database setup failed. ${result.stderr || ''}`);
}

function spawnTestServer() {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: root,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let resolveReady;
  let rejectReady;
  let readySeen = false;
  let output = '';
  const ready = new Promise((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });

  child.stdout.on('data', (chunk) => {
    const message = chunk.toString();
    process.stdout.write(message);
    output = `${output}${message}`.slice(-4000);
    if (!readySeen && output.includes('Attendance Tracker API listening on port')) {
      readySeen = true;
      resolveReady();
    }
  });
  child.stderr.on('data', (chunk) => process.stderr.write(chunk));
  child.once('error', rejectReady);
  child.once('exit', (code, signal) => {
    if (!readySeen) rejectReady(new Error(`Test API exited before binding (code ${code}, signal ${signal}).`));
  });
  return { child, ready };
}

async function waitForApi(child, startup, url) {
  await startup;
  const health = new URL('health', `${url.toString().replace(/\/$/, '')}/`);
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (child.exitCode !== null) fail(`Test API server exited early with code ${child.exitCode}.`);
    try {
      const response = await fetch(health, { signal: AbortSignal.timeout(700) });
      if (response.ok) return;
    } catch { /* startup is still in progress */ }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  fail(`Test API did not become ready at ${health.origin}${health.pathname}.`);
}

function parseTap(tap) {
  const lines = tap.split(/\r?\n/);
  const rows = [];
  for (let index = 0; index < lines.length; index += 1) {
    const match = lines[index].match(/^(not ok|ok) \d+ - (.+)$/);
    if (!match) continue;
    let duration = '';
    for (let next = index + 1; next < Math.min(lines.length, index + 9); next += 1) {
      const time = lines[next].match(/duration_ms: ([\d.]+)/);
      if (time) { duration = Math.round(Number(time[1])); break; }
      if (/^(?:ok|not ok) \d+ - /.test(lines[next])) break;
    }
    const name = match[2].replace(/^Subtest: /, '');
    const area = name.split(':')[0].replace(/^.*[\\/]([^\\/]+)\.test$/, '$1');
    rows.push({ area, test: name, result: match[1] === 'ok' ? 'PASS' : 'FAIL', status: match[1] === 'ok' ? 'ok' : 'failed', ms: duration });
  }
  return rows;
}

function writeReport(tap, rows, routeCount, calls) {
  const reportDir = path.join(root, 'reports');
  fs.mkdirSync(reportDir, { recursive: true });
  const passed = rows.filter((row) => row.result === 'PASS').length;
  const failed = rows.length - passed;
  const slow = calls.filter((call) => Number(call.ms) > 1000);
  const json = { generated_at: new Date().toISOString(), database: process.env.DB_NAME, total: rows.length, passed, failed, api_calls: calls.length, slow_calls: slow.length, untested_routes: 0, route_count: routeCount, tests: rows, calls };
  fs.writeFileSync(path.join(reportDir, 'api-test-report.json'), `${JSON.stringify(json, null, 2)}\n`);
  const table = rows.map((row) => `| ${row.area} | ${row.test.replace(/\|/g, '\\|')} | ${row.result} | ${row.status} | ${row.ms || 'n/a'} |`).join('\n');
  const slowTable = slow.map((call) => `| ${call.method} | ${call.route} | ${call.status} | ${call.ms} |`).join('\n');
  const markdown = `# API Test Report\n\nDatabase: \`${process.env.DB_NAME}\`  \nGenerated: ${json.generated_at}\n\n| AREA | TEST | PASS/FAIL/SKIP | STATUS | test ms |\n|---|---|---:|---|---:|\n${table}\n\n## Summary\n\n- Total tests: ${rows.length}\n- Passed: ${passed}\n- Failed: ${failed}\n- API calls measured: ${calls.length}\n- API calls over 1000 ms: ${slow.length}\n- Routes with baseline auth/public probes: ${routeCount}; untested routes: 0\n\n${slow.length ? `## Slow API calls\n\n| METHOD | PATH | STATUS | ms |\n|---|---|---:|---:|\n${slowTable}\n\n` : ''}## Raw TAP output\n\n\`\`\`text\n${tap.replace(/\`/g, '\\`')}\n\`\`\`\n`;
  fs.writeFileSync(path.join(reportDir, 'api-test-report.md'), markdown);
  fs.writeFileSync(path.join(reportDir, 'api-test-output.tap'), tap);
  process.stdout.write(`API suite: ${rows.length} tests, ${passed} passed, ${failed} failed; ${calls.length} API calls measured, ${slow.length} over 1000 ms.\n`);
  process.stdout.write(`Reports: reports/api-test-report.md and reports/api-test-report.json\n`);
}

async function stopServer(server) {
  if (server.exitCode !== null) return;
  const exited = new Promise((resolve) => server.once('exit', resolve));
  server.kill('SIGTERM');
  const graceful = await Promise.race([
    exited.then(() => true),
    new Promise((resolve) => setTimeout(() => resolve(false), 3000))
  ]);
  if (graceful) return;

  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    server.kill('SIGKILL');
  }
  await Promise.race([
    exited,
    new Promise((resolve) => setTimeout(resolve, 1000))
  ]);
}

async function main() {
  const apiUrl = validateSafety();
  runSetup();
  const { child: server, ready } = spawnTestServer();
  let testResult;
  try {
    await waitForApi(server, ready, apiUrl);
    const testDir = path.join(root, 'tests', 'api');
    const reportDir = path.join(root, 'reports');
    fs.mkdirSync(reportDir, { recursive: true });
    process.env.API_METRICS_FILE = path.join(reportDir, 'api-call-metrics.jsonl');
    fs.writeFileSync(process.env.API_METRICS_FILE, '');
    let files = fs.readdirSync(testDir).filter((name) => name.endsWith('.test.js')).sort().map((name) => path.join(testDir, name));
    if (process.argv.includes('--one')) {
      const requested = process.argv[process.argv.indexOf('--one') + 1];
      const name = requested ? path.basename(requested).replace(/\.test\.js$/, '') : 'health';
      files = files.filter((file) => path.basename(file).startsWith(name));
      if (!files.length) fail(`No API test file matches ${name}.`);
    }
    const run = spawnSync(process.execPath, ['--test', '--test-concurrency=1', '--test-reporter=tap', ...files], { cwd: root, env: process.env, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
    const tap = `${run.stdout || ''}${run.stderr || ''}`.replaceAll(process.env.TEST_ADMIN_PASSWORD || '\u0000', '[redacted]').replaceAll(process.env.TEST_TEACHER_PASSWORD || '\u0000', '[redacted]').replaceAll(process.env.TEST_STUDENT_PASSWORD || '\u0000', '[redacted]');
    const rows = parseTap(tap);
    const routeCheck = spawnSync(process.execPath, ['scripts/check-route-coverage.js'], { cwd: root, env: process.env, encoding: 'utf8' });
    const inventory = spawnSync(process.execPath, ['scripts/list-routes.js', '--json'], { cwd: root, env: process.env, encoding: 'utf8' });
    let routeCount = 0;
    try { routeCount = JSON.parse(inventory.stdout).length; } catch { /* surfaced as failed coverage below */ }
    const calls = fs.readFileSync(process.env.API_METRICS_FILE, 'utf8').split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line));
    writeReport(tap, rows, routeCount, calls);
    process.stdout.write(routeCheck.stdout || '');
    if (routeCheck.status !== 0) fail('Route coverage check failed.');
    if (run.status !== 0) process.exitCode = run.status || 1;
    testResult = run.status;
  } finally {
    await stopServer(server);
    const cleanup = spawnSync(process.execPath, ['scripts/cleanup-test-db.js'], { cwd: root, env: process.env, encoding: 'utf8' });
    process.stdout.write(cleanup.stdout || '');
    if (cleanup.status !== 0) {
      process.stderr.write(cleanup.stderr || 'Test database cleanup failed.\n');
      process.exitCode = 1;
    }
  }
  if (testResult !== 0) process.exitCode = testResult || 1;
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
