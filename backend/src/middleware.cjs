'use strict';

const crypto = require('node:crypto');
const { getDb } = require('./db.cjs');
const { verifySession } = require('./auth.cjs');
const { getUserEffectivePermissions, hasPermission } = require('./permissions.cjs');

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const [k, v] = part.trim().split('=');
    if (k && v) {
      cookies[k] = decodeURIComponent(v);
    }
  }
  return cookies;
}

function getBearerToken(authHeader) {
  if (!authHeader) return null;
  const parts = authHeader.trim().split(' ');
  if (parts.length === 2 && parts[0].toLowerCase() === 'bearer') {
    return parts[1];
  }
  return null;
}

async function authenticateRequest(req) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies.session || getBearerToken(req.headers.authorization);
  if (!token) return null;

  const user = (await verifySession(token));
  if (!user) return null;

  const userPerms = (await getUserEffectivePermissions(user.userId));
  return {
    user,
    userPerms,
    token
  };
}

async function logAudit(userId, action, targetType, targetId, details = null, ipAddress = null) {
  try {
    const db = getDb();
    const id = 'aud_' + crypto.randomBytes(8).toString('hex');
    const createdAt = new Date().toISOString();
    // Ensure no passwords or secrets are logged
    let cleanDetails = details;
    if (typeof cleanDetails === 'object' && cleanDetails !== null) {
      const copy = { ...cleanDetails };
      delete copy.password;
      delete copy.password_hash;
      delete copy.token;
      cleanDetails = JSON.stringify(copy);
    }
    (await db.prepare(`
      INSERT INTO AuditLogs (id, user_id, action, target_type, target_id, details, ip_address, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, userId, action, targetType, targetId, cleanDetails ? String(cleanDetails) : null, ipAddress, createdAt));
  } catch (err) {
    console.error('AuditLog error:', err.message);
  }
}

module.exports = {
  parseCookies,
  getBearerToken,
  authenticateRequest,
  logAudit
};
