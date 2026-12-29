require('dotenv').config();

const fs = require('fs');
const path = require('path');
const pool = require('../src/config/database');

async function migrate() {
  const schemaPath = path.join(__dirname, '..', 'database', 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(schema);
  const migrationDir = path.join(__dirname, '..', 'database', 'migrations');
  if (fs.existsSync(migrationDir)) {
    const migrations = fs.readdirSync(migrationDir).filter((name) => /^\d+_.+\.sql$/.test(name)).sort();
    for (const migration of migrations) {
      await pool.query(fs.readFileSync(path.join(migrationDir, migration), 'utf8'));
      console.log(`Applied ${migration}.`);
    }
  }
  console.log('Database schema and additive migrations applied successfully.');
}

migrate()
  .catch((error) => {
    console.error('Database migration failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
