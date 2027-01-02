const fs = require('fs');
const path = require('path');
const pool = require('../config/database');
const { writeAudit } = require('./auditService');
const { isValidDate } = require('../validators/dateValidator');

function syncPwaBrandingFiles(schoolName, logoDataUrl) {
  try {
    const frontendDir = path.resolve(__dirname, '../../../frontend');
    const manifestPath = path.join(frontendDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) return;

    const iconsDir = path.join(frontendDir, 'assets', 'icons');
    fs.mkdirSync(iconsDir, { recursive: true });

    let customIconEntry = null;
    if (typeof logoDataUrl === 'string' && logoDataUrl.startsWith('data:image/')) {
      const match = logoDataUrl.match(/^data:(image\/(png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
      if (match) {
        const mime = match[1];
        const ext = match[2] === 'jpeg' ? 'jpg' : match[2];
        const fileName = `app-logo.${ext}`;
        fs.writeFileSync(path.join(iconsDir, fileName), Buffer.from(match[3], 'base64'));
        customIconEntry = {
          src: `./assets/icons/${fileName}`,
          sizes: '512x512',
          type: mime,
          purpose: 'any'
        };
      }
    }

    const existing = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const nextManifest = {
      ...existing,
      id: './',
      scope: './',
      name: schoolName || existing.name || 'Attendance Tracker',
      short_name: (schoolName || existing.short_name || 'Attendance').slice(0, 24),
      display: 'standalone',
      orientation: 'portrait-primary',
      background_color: '#080d1d',
      theme_color: '#080d1d',
      icons: [
        {
          src: './assets/icons/icon-192.png',
          sizes: '192x192',
          type: 'image/png',
          purpose: 'any'
        },
        {
          src: './assets/icons/icon-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'any'
        },
        {
          src: './assets/icons/icon-512.png',
          sizes: '512x512',
          type: 'image/png',
          purpose: 'maskable'
        },
        ...(customIconEntry ? [customIconEntry] : []),
        {
          src: './assets/icons/favicon.svg',
          sizes: 'any',
          type: 'image/svg+xml',
          purpose: 'any'
        }
      ]
    };
    fs.writeFileSync(manifestPath, `${JSON.stringify(nextManifest, null, 2)}\n`, 'utf8');
  } catch {
    // Non-fatal if frontend directory is read-only or not co-located.
  }
}

function fail(message, status = 400) {
  throw Object.assign(new Error(message), { status });
}

function isEnabled(value) {
  return value === true || value === 'true';
}

async function getSettings() {
  const result = await pool.query(
    `SELECT school_name, late_after_minutes_default, min_attendance_rate, face_match_threshold, face_match_margin,
      consecutive_absence_alert, geofence_enabled, geofence_lat, geofence_lng, geofence_radius_m,
      email_notifications_enabled, logo_data AS logo_url, updated_at
     FROM school_settings WHERE singleton=TRUE`);
  return result.rows[0];
}

async function updateSettings(user, input) {
  const latitude = input.geofence_lat === '' || input.geofence_lat == null ? null : Number(input.geofence_lat);
  const longitude = input.geofence_lng === '' || input.geofence_lng == null ? null : Number(input.geofence_lng);
  const radius = input.geofence_radius_m === '' || input.geofence_radius_m == null ? null : Number(input.geofence_radius_m);
  if (latitude !== null && (!Number.isFinite(latitude) || Math.abs(latitude) > 90)) fail('Geofence latitude is invalid');
  if (longitude !== null && (!Number.isFinite(longitude) || Math.abs(longitude) > 180)) fail('Geofence longitude is invalid');
  if (radius !== null && (!Number.isInteger(radius) || radius < 10 || radius > 100000)) fail('Geofence radius must be between 10 and 100000 meters');
  const geofenceEnabled = isEnabled(input.geofence_enabled);
  const emailEnabled = isEnabled(input.email_notifications_enabled);
  if (emailEnabled) fail('Email notifications are unavailable until a mail provider is configured', 503);
  if (geofenceEnabled && (latitude === null || longitude === null || radius === null)) fail('Set a location and radius before enabling the geofence');
  if (input.logo_data !== undefined && input.logo_data !== null && input.logo_data !== '') {
    if (input.logo_data.length > 700000 || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(input.logo_data)) fail('School logo must be a PNG, JPG, or WebP image under 500 KB');
  }
  const current = await getSettings();
  const faceMatchMargin = input.face_match_margin === undefined
    ? Number(current.face_match_margin ?? 0.05)
    : Number(input.face_match_margin);
  if (!Number.isFinite(faceMatchMargin) || faceMatchMargin < 0 || faceMatchMargin > 1) fail('Face match margin must be between 0 and 1');
  await pool.query(
    `UPDATE school_settings SET school_name=$1, late_after_minutes_default=$2, min_attendance_rate=$3,
      face_match_threshold=$4, face_match_margin=$5, consecutive_absence_alert=$6, geofence_enabled=$7, geofence_lat=$8,
      geofence_lng=$9, geofence_radius_m=$10, email_notifications_enabled=$11,
      logo_data=COALESCE(NULLIF($12,''),logo_data), updated_at=NOW() WHERE singleton=TRUE`,
    [input.school_name, input.late_after_minutes_default, input.min_attendance_rate, input.face_match_threshold, faceMatchMargin,
      input.consecutive_absence_alert, geofenceEnabled, latitude, longitude, radius,
      false, input.logo_data || null]
  );
  await writeAudit(pool, user.id, 'settings.updated', 'school_settings', 'school', current, { ...input, logo_data: input.logo_data ? '[updated]' : undefined });
  const saved = await getSettings();
  syncPwaBrandingFiles(saved?.school_name, saved?.logo_url);
  return saved;
}

async function listHolidays({ page = 1, limit = 200 }) {
  const count = await pool.query('SELECT COUNT(*)::int AS total FROM school_holidays');
  const result = await pool.query('SELECT date::text AS id, date::text AS date, name FROM school_holidays ORDER BY date LIMIT $1 OFFSET $2', [limit, (page - 1) * limit]);
  return { items: result.rows, total: count.rows[0].total, page, limit, total_pages: Math.max(1, Math.ceil(count.rows[0].total / limit)) };
}

async function saveHoliday(user, input, existingDate = null) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (existingDate) {
      const updated = await client.query('UPDATE school_holidays SET date=$1, name=$2 WHERE date=$3 RETURNING date::text AS id,date::text AS date,name', [input.date, input.name.trim(), existingDate]);
      if (!updated.rowCount) { await client.query('ROLLBACK'); return null; }
      await writeAudit(client, user.id, 'holiday.updated', 'holiday', existingDate, { date: existingDate }, input);
      await client.query('COMMIT');
      return updated.rows[0];
    }
    const inserted = await client.query('INSERT INTO school_holidays (date,name) VALUES ($1,$2) RETURNING date::text AS id,date::text AS date,name', [input.date, input.name.trim()]);
    await writeAudit(client, user.id, 'holiday.created', 'holiday', input.date, null, input);
    await client.query('COMMIT');
    return inserted.rows[0];
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally { client.release(); }
}

async function removeHoliday(user, date) {
  const result = await pool.query('DELETE FROM school_holidays WHERE date=$1::date RETURNING date::text AS id', [date]);
  if (result.rowCount) await writeAudit(pool, user.id, 'holiday.deleted', 'holiday', date);
  return result.rowCount > 0;
}

async function importHolidays(user, rows) {
  if (!Array.isArray(rows) || rows.length > 500) fail('Provide up to 500 holiday rows');
  const report = [];
  let created = 0;
  let updated = 0;
  for (let index = 0; index < rows.length; index += 1) {
    const item = rows[index];
    if (!item?.date || !item?.name || !isValidDate(String(item.date))) {
      report.push({ row: index + 2, status: 'failed', error: 'Date and name are required' });
      continue;
    }
    const result = await pool.query(
      `INSERT INTO school_holidays (date,name) VALUES ($1,$2)
       ON CONFLICT (date) DO UPDATE SET name=EXCLUDED.name
       RETURNING (xmax=0) AS inserted`, [item.date, String(item.name).slice(0, 160)]);
    if (result.rows[0].inserted) created += 1; else updated += 1;
    report.push({ row: index + 2, status: result.rows[0].inserted ? 'created' : 'updated' });
  }
  await writeAudit(pool, user.id, 'holiday.imported', 'holiday', null, null, { created, updated });
  return { created_count: created, updated_count: updated, failed_count: report.filter((row) => row.status === 'failed').length, rows: report };
}

module.exports = { getSettings, updateSettings, listHolidays, saveHoliday, removeHoliday, importHolidays };
