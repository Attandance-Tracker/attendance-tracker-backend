require('dotenv').config();

const app = require('./src/app');
const pool = require('./src/config/database');

const port = Number(process.env.PORT) || 5000;

async function start() {
  try {
    await pool.query('SELECT 1');
    const server = app.listen(port, () => {
      console.log(`Attendance Tracker API listening on port ${port}`);
      console.log(`Open http://localhost:${port} to check the connection.`);
    });

    server.on('error', (error) => {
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
      server.close(async () => {
        await pool.end();
        process.exit(0);
      });
    }

    process.once('SIGINT', shutdown);
    process.once('SIGTERM', shutdown);
  } catch (error) {
    console.error('Unable to connect to PostgreSQL:', error.message);
    process.exitCode = 1;
    await pool.end();
  }
}

start();
