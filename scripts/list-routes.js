'use strict';

require('dotenv').config({ path: require('node:path').join(__dirname, '..', '.env.test') });
const app = require('../src/app');

function nameOf(handler) {
  return handler.name || 'anonymous';
}

function normalizePath(prefix, routePath) {
  const parts = `${prefix}/${routePath}`.split('/').filter(Boolean);
  return `/${parts.join('/')}`;
}

function mountPrefix(layer) {
  const source = layer.regexp?.source || '';
  const suffix = source.indexOf('\\/?');
  return suffix < 0 ? '' : source.slice(1, suffix).replace(/\\\//g, '/');
}

function collect(stack, prefix = '', inherited = []) {
  const routes = [];
  let middleware = [...inherited];
  for (const layer of stack || []) {
    if (layer.route) {
      const handlers = [...middleware, ...layer.route.stack.map((item) => nameOf(item.handle))];
      for (const method of Object.keys(layer.route.methods)) {
        if (layer.route.methods[method]) routes.push({ method: method.toUpperCase(), path: normalizePath(prefix, layer.route.path), middleware: handlers });
      }
    } else if (layer.name === 'router' && layer.handle?.stack) {
      routes.push(...collect(layer.handle.stack, `${prefix}${layer.path || ''}`, middleware));
    } else if (!['bound dispatch', 'query', 'expressInit'].includes(layer.name) && layer.handle) {
      middleware.push(nameOf(layer.handle));
    }
  }
  return routes;
}

function mountedRoutes() {
  const routes = [];
  for (const layer of app._router.stack) {
    if (layer.name === 'router' && layer.handle?.stack) routes.push(...collect(layer.handle.stack, mountPrefix(layer)));
    else if (layer.route) routes.push(...collect([layer]));
  }
  return routes.sort((a, b) => `${a.path}:${a.method}`.localeCompare(`${b.path}:${b.method}`));
}

if (require.main === module) {
  const routes = mountedRoutes();
  if (process.argv.includes('--json')) process.stdout.write(`${JSON.stringify(routes, null, 2)}\n`);
  else {
    process.stdout.write('METHOD | PATH | MIDDLEWARE\n');
    for (const route of routes) process.stdout.write(`${route.method} | ${route.path} | ${route.middleware.join(', ')}\n`);
    process.stdout.write(`TOTAL ${routes.length}\n`);
  }
}

module.exports = { mountedRoutes };
