'use strict';

const crypto = require('node:crypto');
const { getDb } = require('./db.cjs');

// Rate limiting state: map of key -> { count, resetAt }
const failedAttempts = new Map();
const MAX_FAILED = 15;
const LOCKOUT_MS = 60 * 1000; // 1 phút (thay vì 15 phút để thuận tiện chạy thử nghiệm cục bộ)

function checkRateLimit(key) {
  const now = Date.now();
  const entry = failedAttempts.get(key);
  if (!entry) return true;
  if (now > entry.resetAt) {
    failedAttempts.delete(key);
    return true;
  }
  return entry.count < MAX_FAILED;
}

function recordFailedAttempt(key) {
  const now = Date.now();
  const entry = failedAttempts.get(key) || { count: 0, resetAt: now + LOCKOUT_MS };
  if (now > entry.resetAt) {
    entry.count = 1;
    entry.resetAt = now + LOCKOUT_MS;
  } else {
    entry.count += 1;
  }
  failedAttempts.set(key, entry);
}

function clearFailedAttempts(key) {
  failedAttempts.delete(key);
}

function hashPassword(password) {
  if (!password || typeof password !== 'string') {
    throw new Error('Mật khẩu không hợp lệ.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt}$${derivedKey.toString('hex')}`;
}

function verifyPassword(password, storedHash) {
  if (!password || !storedHash || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const salt = parts[1];
  const expectedKey = Buffer.from(parts[2], 'hex');
  const actualKey = crypto.scryptSync(password, salt, expectedKey.length);
  return crypto.timingSafeEqual(expectedKey, actualKey);
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function createSession(userId, durationHours = 24) {
  const db = getDb();
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const sessionId = 'ses_' + crypto.randomBytes(12).toString('hex');
  const now = new Date();
  const expiresAt = new Date(now.getTime() + durationHours * 3600 * 1000).toISOString();
  const createdAt = now.toISOString();

  (await db.prepare(`
    INSERT INTO Sessions (id, user_id, token_hash, expires_at, revoked_at, created_at)
    VALUES (?, ?, ?, ?, NULL, ?)
  `).run(sessionId, userId, tokenHash, expiresAt, createdAt));

  return { rawToken, expiresAt, sessionId };
}

async function verifySession(rawToken) {
  if (!rawToken) return null;
  const db = getDb();
  const tokenHash = hashToken(rawToken);
  const nowIso = new Date().toISOString();

  const session = (await db.prepare(`
    SELECT s.id as session_id, s.expires_at, s.revoked_at,
           u.id as user_id, u.full_name, u.email, u.status
    FROM Sessions s
    JOIN Users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(tokenHash));

  if (!session) return null;
  if (session.revoked_at) return null;
  if (session.expires_at <= nowIso) return null;
  if (session.status !== 'active') return null; // Disabled user immediately rejected

  return {
    sessionId: session.session_id,
    userId: session.user_id,
    fullName: session.full_name,
    email: session.email,
    status: session.status
  };
}

async function revokeSession(rawToken) {
  if (!rawToken) return;
  const db = getDb();
  const tokenHash = hashToken(rawToken);
  (await db.prepare(`
    UPDATE Sessions
    SET revoked_at = ?
    WHERE token_hash = ? AND revoked_at IS NULL
  `).run(new Date().toISOString(), tokenHash));
}

async function revokeAllUserSessions(userId) {
  if (!userId) return;
  const db = getDb();
  (await db.prepare(`
    UPDATE Sessions
    SET revoked_at = ?
    WHERE user_id = ? AND revoked_at IS NULL
  `).run(new Date().toISOString(), userId));
}

module.exports = {
  hashPassword,
  verifyPassword,
  hashToken,
  createSession,
  verifySession,
  revokeSession,
  revokeAllUserSessions,
  checkRateLimit,
  recordFailedAttempt,
  clearFailedAttempts
};
