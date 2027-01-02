const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { notFound, errorHandler } = require('./middleware/errorMiddleware');
const responseEnvelope = require('./middleware/responseEnvelope');
const pool = require('./config/database');

const app = express();
const allowedOrigins = (process.env.CORS_ORIGINS || 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

function isSameHostDevelopmentFrontend(origin, requestHostname) {
  if (process.env.NODE_ENV === 'production' || !requestHostname) return false;

  try {
    const parsedOrigin = new URL(origin);
    return ['http:', 'https:'].includes(parsedOrigin.protocol)
      && parsedOrigin.port === '5500'
      && parsedOrigin.hostname.toLowerCase() === requestHostname.toLowerCase();
  } catch {
    return false;
  }
}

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
const corsOptions = {
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    const error = new Error('Origin is not allowed by CORS');
    error.status = 403;
    return callback(error);
  }
};

app.use((req, res, next) => {
  const origin = req.get('Origin');
  if (origin && isSameHostDevelopmentFrontend(origin, req.hostname)) {
    return cors({ origin })(req, res, next);
  }
  return cors(corsOptions)(req, res, next);
});
app.use(responseEnvelope);
app.use(express.json({ limit: '1mb' }));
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
app.use('/api/users', require('./routes/userRoutes'));
app.use('/api/classes', require('./routes/classRoutes'));
app.use('/api/enrollments', require('./routes/enrollmentRoutes'));
app.use('/api/sessions', require('./routes/sessionRoutes'));
app.use('/api/leave', require('./routes/leaveRoutes'));
app.use('/api/settings', require('./routes/settingsRoutes'));
app.use('/api/notifications', require('./routes/notificationRoutes'));
app.use('/api/audit-logs', require('./routes/auditRoutes'));
app.use('/api/face', require('./routes/faceRoutes'));
app.use('/api/students', require('./routes/studentRoutes'));
app.use('/api/teachers', require('./routes/teacherRoutes'));
app.use('/api/attendance', require('./routes/attendanceRoutes'));
app.use('/api/dashboard', require('./routes/dashboardRoutes'));
app.use('/api/reports', require('./routes/reportRoutes'));

app.use(notFound);
app.use(errorHandler);

module.exports = app;
