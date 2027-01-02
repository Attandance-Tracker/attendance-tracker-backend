'use strict';

require('./load-test-env');
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');
const bcrypt = require('bcrypt');
const { assertTestDatabase, createTestPool, cleanupTestRows } = require('./test-db-utils');

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name} in backend/.env`);
  return value;
}

async function ensureDatabase() {
  assertTestDatabase();
  const database = process.env.DB_NAME;
  const client = new Client({
    host: required('DB_HOST'), port: Number(process.env.DB_PORT) || 5432,
    database: 'postgres', user: required('DB_USER'), password: required('DB_PASSWORD'),
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: true } : false
  });
  await client.connect();
  try {
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [database]);
    if (!exists.rowCount) await client.query(`CREATE DATABASE "${database}"`);
  } finally {
    await client.end();
  }
}

async function applySchema(pool) {
  const schemaPath = path.join(__dirname, '..', 'database', 'schema.sql');
  await pool.query(fs.readFileSync(schemaPath, 'utf8'));
  const migrationDir = path.join(__dirname, '..', 'database', 'migrations');
  const migrations = fs.readdirSync(migrationDir).filter((name) => /^\d+_.+\.sql$/.test(name)).sort();
  for (const migration of migrations) await pool.query(fs.readFileSync(path.join(migrationDir, migration), 'utf8'));
}

async function seed(pool) {
  const users = [
    { key: 'ADMIN', username: required('TEST_ADMIN_USERNAME'), email: required('TEST_ADMIN_EMAIL'), password: required('TEST_ADMIN_PASSWORD'), role: 'admin', fullName: 'TEST_Admin' },
    { key: 'TEACHER', username: required('TEST_TEACHER_USERNAME'), email: required('TEST_TEACHER_EMAIL'), password: required('TEST_TEACHER_PASSWORD'), role: 'teacher', fullName: 'TEST_Teacher' },
    { key: 'STUDENT', username: required('TEST_STUDENT_USERNAME'), email: required('TEST_STUDENT_EMAIL'), password: required('TEST_STUDENT_PASSWORD'), role: 'student', fullName: 'TEST_Student' }
  ];
  const ids = {};
  for (const user of users) {
    const hash = await bcrypt.hash(user.password, 12);
    const result = await pool.query(
      `INSERT INTO users (username,email,password_hash,full_name,role,is_active)
       VALUES ($1,$2,$3,$4,$5,TRUE) RETURNING id`,
      [user.username, user.email, hash, user.fullName, user.role]
    );
    ids[user.key] = Number(result.rows[0].id);
  }
  const teacher = users.find((user) => user.key === 'TEACHER');
  await pool.query(
    `INSERT INTO teachers (user_id,teacher_code,full_name,email)
     VALUES ($1,$2,$3,$4)`,
    [ids.TEACHER, `TCH-${String(ids.TEACHER).padStart(6, '0')}`, teacher.fullName, teacher.email]
  );
  const student = await pool.query(
    `INSERT INTO students (student_id,full_name,email,user_id)
     VALUES ('TEST_STUDENT_001','TEST_Student',$1,$2) RETURNING id`,
    [process.env.TEST_STUDENT_EMAIL, ids.STUDENT]
  );
  ids.STUDENT_RECORD = Number(student.rows[0].id);
  const baseClass = await pool.query(
    `INSERT INTO classes (name,subject,term,schedule,teacher_id)
     VALUES ('TEST_BASE_CLASS','TEST QA','TEST_TERM','{"days":[]}'::jsonb,$1) RETURNING id`,
    [ids.TEACHER]
  );
  ids.BASE_CLASS = Number(baseClass.rows[0].id);
  await pool.query('INSERT INTO class_enrollments (class_id,student_id) VALUES ($1,$2)', [ids.BASE_CLASS, ids.STUDENT_RECORD]);
}

async function main() {
  assertTestDatabase();
  for (const key of ['JWT_SECRET', 'PORT', 'API_URL']) required(key);
  await ensureDatabase();
  const pool = createTestPool();
  try {
    await applySchema(pool);
    await cleanupTestRows(pool);
    await seed(pool);
    const check = await pool.query('SELECT current_database() AS name, COUNT(*)::int AS test_users FROM users WHERE left(username,5)=\'TEST_\'');
    process.stdout.write(`Prepared ${check.rows[0].name}; seeded ${check.rows[0].test_users} TEST_ users.\n`);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`Test database setup failed: ${error.message}\n`);
  process.exitCode = 1;
});
