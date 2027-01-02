const bcrypt = require('bcrypt');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const fs = require('fs/promises');
const path = require('path');
const pool = require('../config/database');
const generateToken = require('../utils/generateToken');

const avatarTypes = new Map([
  ['image/png', { extension: '.png', signature: (data) => data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) }],
  ['image/jpeg', { extension: '.jpg', signature: (data) => data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff }],
  ['image/webp', { extension: '.webp', signature: (data) => data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP' }]
]);

function avatarDirectory() {
  return path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', '..', 'private_uploads'));
}

async function removeFileIfPresent(filePath) {
  try {
    await fs.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function login(username, password) {
  const raw = String(username || '').trim();
  const handle = raw.replace(/^@+/, '');
  const result = await pool.query(
    `SELECT id, username, email, password_hash, role, full_name, is_active, token_version
     FROM users
     WHERE LOWER(username) = LOWER($1)
        OR LOWER(username) = LOWER($2)
        OR LOWER(email) = LOWER($1)
        OR LOWER(TRIM(full_name)) = LOWER($1)`,
    [raw, handle]
  );
  let user = null;
  for (const candidate of result.rows) {
    if (candidate.is_active && (await bcrypt.compare(password, candidate.password_hash))) {
      user = candidate;
      break;
    }
  }
  if (!user) return null;

  const refreshToken = await issueRefreshToken(user.id);
  return {
    token: generateToken(user),
    refresh_token: refreshToken,
    user: { id: user.id, username: user.username, email: user.email, full_name: user.full_name, role: user.role }
  };
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function issueRefreshToken(userId, client = pool) {
  const raw = crypto.randomBytes(48).toString('base64url');
  await client.query(
    'INSERT INTO refresh_tokens (token_hash,user_id,expires_at) VALUES ($1,$2,NOW()+INTERVAL \'14 days\')',
    [hashToken(raw), userId]
  );
  return raw;
}

async function logout(token, refreshToken) {
  const payload = jwt.decode(token);
  if (!payload || !payload.exp) return;

  const tokenHash = hashToken(token);
  const expiresAt = new Date(payload.exp * 1000);
  await pool.query(
    `INSERT INTO revoked_tokens (token_hash, expires_at)
     VALUES ($1, $2)
     ON CONFLICT (token_hash) DO NOTHING`,
    [tokenHash, expiresAt]
  );
  if (typeof refreshToken === 'string' && refreshToken.length > 0) {
    await pool.query('UPDATE refresh_tokens SET revoked_at=COALESCE(revoked_at,NOW()) WHERE token_hash=$1', [hashToken(refreshToken)]);
  }
}

async function rotateRefreshToken(rawToken) {
  if (typeof rawToken !== 'string' || rawToken.length < 32 || rawToken.length > 200) {
    throw Object.assign(new Error('Refresh token is invalid or expired'), { status: 401 });
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const oldHash = hashToken(rawToken);
    const result = await client.query(
      `SELECT rt.user_id,rt.user_id AS id,rt.expires_at,rt.revoked_at,u.username,u.email,u.full_name,u.role,u.is_active,u.token_version
       FROM refresh_tokens rt JOIN users u ON u.id=rt.user_id
       WHERE rt.token_hash=$1 FOR UPDATE OF rt`, [oldHash]
    );
    const row = result.rows[0];
    if (!row || row.revoked_at || new Date(row.expires_at) <= new Date() || !row.is_active) {
      throw Object.assign(new Error('Refresh token is invalid or expired'), { status: 401 });
    }
    const replacement = await issueRefreshToken(row.user_id, client);
    const newHash = hashToken(replacement);
    await client.query('UPDATE refresh_tokens SET revoked_at=NOW(), replaced_by_hash=$2 WHERE token_hash=$1', [oldHash, newHash]);
    await client.query('COMMIT');
    return {
      token: generateToken(row),
      refresh_token: replacement,
      user: { id: row.user_id, username: row.username, email: row.email, full_name: row.full_name, role: row.role }
    };
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      error.rollbackError = rollbackError;
    }
    throw error;
  } finally {
    client.release();
  }
}

async function getUserById(id) {
  const result = await pool.query(
    'SELECT id, username, email, full_name, phone, language, role, is_active, avatar_path, created_at FROM users WHERE id = $1',
    [id]
  );
  return result.rows[0] || null;
}

async function updateProfile(userId, input) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query(
      `UPDATE users SET full_name=COALESCE($1, full_name), phone=$2,
         language=COALESCE($3, language)
       WHERE id=$4 AND is_active=TRUE
       RETURNING id, username, email, full_name, phone, language, role, is_active, avatar_path, created_at`,
      [input.full_name ?? null, input.phone ?? null, input.language ?? null, userId]
    );
    const profile = result.rows[0] || null;
    if (!profile) {
      await client.query('ROLLBACK');
      return null;
    }
    if (profile.role === 'teacher') {
      await client.query(
        'UPDATE teachers SET full_name=$1, email=$2, phone=$3, updated_at=NOW() WHERE user_id=$4',
        [profile.full_name || profile.username, profile.email, profile.phone, userId]
      );
    } else if (profile.role === 'student') {
      await client.query(
        'UPDATE students SET full_name=$1, email=$2, phone=$3 WHERE user_id=$4',
        [profile.full_name || profile.username, profile.email, profile.phone, userId]
      );
    }
    await client.query('COMMIT');
    return profile;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function saveAvatar(userId, contentType, data) {
  const avatarType = avatarTypes.get(contentType);
  if (!avatarType || !Buffer.isBuffer(data) || data.length === 0 || data.length > 2 * 1024 * 1024
    || !avatarType.signature(data)) {
    throw Object.assign(new Error('Choose a valid PNG, JPG, or WebP image up to 2 MB'), { status: 400 });
  }
  const directory = avatarDirectory();
  await fs.mkdir(directory, { recursive: true });
  const oldResult = await pool.query('SELECT avatar_path FROM users WHERE id=$1 AND is_active=TRUE', [userId]);
  if (!oldResult.rowCount) return null;
  const oldFilename = oldResult.rows[0].avatar_path;
  const filename = `user-${Number(userId)}-${crypto.randomBytes(12).toString('hex')}${avatarType.extension}`;
  const destination = path.join(directory, filename);
  const temporary = `${destination}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(temporary, data, { flag: 'wx', mode: 0o600 });
  let updated;
  try {
    await fs.rename(temporary, destination);
    updated = await pool.query(
      `UPDATE users SET avatar_path=$1 WHERE id=$2 AND is_active=TRUE
       RETURNING id,username,email,full_name,phone,language,role,is_active,avatar_path,created_at`,
      [filename, userId]
    );
  } catch (error) {
    await removeFileIfPresent(temporary);
    await removeFileIfPresent(destination);
    throw error;
  }
  if (!updated.rowCount) {
    await removeFileIfPresent(destination);
    return null;
  }
  if (oldFilename && path.basename(oldFilename) === oldFilename) {
    await removeFileIfPresent(path.join(directory, oldFilename));
  }
  return updated.rows[0];
}

async function readAvatar(userId) {
  const result = await pool.query('SELECT avatar_path FROM users WHERE id=$1 AND is_active=TRUE', [userId]);
  const filename = result.rows[0]?.avatar_path;
  if (!filename || path.basename(filename) !== filename) return null;
  const contentType = filename.endsWith('.png') ? 'image/png' : filename.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
  try {
    return { data: await fs.readFile(path.join(avatarDirectory(), filename)), contentType };
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function removeAvatar(userId) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query('SELECT avatar_path FROM users WHERE id=$1 AND is_active=TRUE FOR UPDATE', [userId]);
    if (!current.rowCount) {
      await client.query('ROLLBACK');
      return false;
    }
    await client.query('UPDATE users SET avatar_path=NULL WHERE id=$1', [userId]);
    await client.query('COMMIT');
    const filename = current.rows[0].avatar_path;
    if (filename && path.basename(filename) === filename) await removeFileIfPresent(path.join(avatarDirectory(), filename));
    return true;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackError) {
      error.rollbackError = rollbackError;
    }
    throw error;
  } finally {
    client.release();
  }
}

async function changePassword(userId, currentPassword, newPassword, currentToken) {
  const userResult = await pool.query('SELECT password_hash FROM users WHERE id=$1 AND is_active=TRUE', [userId]);
  const user = userResult.rows[0];
  if (!user || !(await bcrypt.compare(currentPassword, user.password_hash))) {
    throw Object.assign(new Error('Current password is incorrect'), { status: 400 });
  }
  const passwordHash = await bcrypt.hash(newPassword, 12);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE users SET password_hash=$1, token_version=token_version+1 WHERE id=$2', [passwordHash, userId]);
    await client.query('UPDATE refresh_tokens SET revoked_at=COALESCE(revoked_at,NOW()) WHERE user_id=$1', [userId]);
    const payload = jwt.decode(currentToken);
    if (payload?.exp) {
      const tokenHash = crypto.createHash('sha256').update(currentToken).digest('hex');
      await client.query(
        `INSERT INTO revoked_tokens (token_hash, expires_at) VALUES ($1,$2)
         ON CONFLICT (token_hash) DO NOTHING`, [tokenHash, new Date(payload.exp * 1000)]
      );
    }
    await client.query('COMMIT');
    return true;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { login, logout, rotateRefreshToken, getUserById, updateProfile, saveAvatar, readAvatar, removeAvatar, changePassword };
