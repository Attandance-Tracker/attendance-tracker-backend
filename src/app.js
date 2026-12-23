const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');
const pool = require('./config/database');

const app = express();
const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

function statusPage(connected) {
  const status = connected ? 'Connected' : 'Not connected';
  const database = connected
    ? '<p>Database: Connected</p>'
    : '<p>Database connection failed. Check the backend configuration and try again.</p>';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Attendance Tracker API</title>
  </head>
  <body>
    <main>
      <h1>Attendance Tracker API</h1>
      <p>Status: ${status}</p>
      ${database}
      <p><a href="/api/health">Open API health check</a></p>
    </main>
  </body>
</html>`;
}

app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    const error = new Error('Origin is not allowed by CORS');
    error.status = 403;
    return callback(error);
  }
}));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: false, limit: '100kb' }));

app.get('/', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.type('html').send(statusPage(true));
  } catch {
    return res.status(503).type('html').send(statusPage(false));
  }
});

app.get('/api/health', async (req, res, next) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    error.status = 503;
    next(error);
  }
});
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/students', require('./routes/studentRoutes'));
app.use('/api/attendance', require('./routes/attendanceRoutes'));
app.use('/api/dashboard', require('./routes/dashboardRoutes'));
app.use('/api/reports', require('./routes/reportRoutes'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
