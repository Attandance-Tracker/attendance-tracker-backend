'use strict';

require('dotenv').config({ path: require('node:path').join(__dirname, '..', '.env.test') });
const { createTestPool, cleanupTestRows } = require('./test-db-utils');

async function main() {
  const pool = createTestPool();
  try {
    await cleanupTestRows(pool);
    const result = await pool.query(`SELECT
      (SELECT COUNT(*)::int FROM users WHERE left(username,5)='TEST_' OR email LIKE 'test-%@example.invalid') AS users,
      (SELECT COUNT(*)::int FROM students WHERE left(student_id,5)='TEST_') AS students,
      (SELECT COUNT(*)::int FROM classes WHERE left(name,5)='TEST_') AS classes,
      (SELECT COUNT(*)::int FROM school_holidays WHERE left(name,5)='TEST_') AS holidays,
      (SELECT COUNT(*)::int FROM school_settings WHERE school_name='TEST_Geofence' OR school_name='TEST_School') AS test_settings`);
    const remaining = Object.values(result.rows[0]).some((count) => Number(count) !== 0);
    process.stdout.write(`TEST_ cleanup ${remaining ? 'incomplete' : 'verified'} in ${process.env.DB_NAME}.\n`);
    if (remaining) throw new Error('TEST_ rows remain after cleanup.');
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  process.stderr.write(`Test database cleanup failed: ${error.message}\n`);
  process.exitCode = 1;
});
