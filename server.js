require('dotenv').config();

const app = require('./src/app');
const pool = require('./src/config/database');
const faceCrypto = require('./src/services/faceCrypto');
const sessionService = require('./src/services/sessionService');

const port = Number(process.env.PORT) || 5000;

async function start() {
  try {
    const encryptionEnabled = faceCrypto.validateFaceEncryptionKey();
    console.info(`[FACE] FaceRes encryption at rest: ${encryptionEnabled ? 'enabled' : 'disabled (set FACE_ENCRYPTION_KEY to enable)'}`);
    await pool.query('SELECT 1');
    const hasEncryptionColumn = await pool.query(
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema=current_schema() AND table_name='face_credentials' AND column_name='embedding_enc'
       ) AS present`
    );
    if (hasEncryptionColumn.rows[0]?.present) {
      const encryptedRows = await pool.query('SELECT EXISTS (SELECT 1 FROM face_credentials WHERE embedding_enc IS NOT NULL) AS present');
      if (encryptedRows.rows[0]?.present && !encryptionEnabled) {
        throw new Error('Encrypted face records exist; set the original FACE_ENCRYPTION_KEY before starting the API.');
      }
    }
    const server = app.listen(port, '0.0.0.0', () => {
      console.log(`Attendance Tracker API listening on port ${port}`);
      console.log(`Open http://localhost:${port} to check the connection.`);
    });

    const autoAdvanceInterval = setInterval(() => {
      sessionService.autoAdvanceExpiredSessions().catch(() => {});
    }, 15_000);
    autoAdvanceInterval.unref();

    server.on('error', (error) => {
      clearInterval(autoAdvanceInterval);
      if (error.code === 'EADDRINUSE') {
        console.error(`Port ${port} is already in use.`);
        console.error('Stop the existing server, or set PORT in .env to another port.');
        process.exitCode = 0;
      } else {
        console.error('Unable to start the API server:', error.message);
        process.exitCode = 1;
      }
      pool.end();
    });

    async function shutdown() {
      clearInterval(autoAdvanceInterval);
      server.close(async () => {
        await pool.end();
        process.exit(0);
      });
    }

    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  } catch (error) {
    console.error('Unable to start the API:', error.message);
    process.exitCode = 1;
    await pool.end();
  }
}

start();
