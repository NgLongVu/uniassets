'use strict';

const crypto = require('node:crypto');
const { getDb } = require('../db.cjs');
const { hashPassword, revokeAllUserSessions } = require('../auth.cjs');
const { logAudit } = require('../middleware.cjs');

async function countActiveAdmins(db) {
  const row = (await db.prepare(`
    SELECT COUNT(DISTINCT u.id) as count
    FROM Users u
    JOIN UserRoleAssignments ura ON ura.user_id = u.id
    JOIN Roles r ON r.id = ura.role_id
    WHERE r.code = 'admin' AND u.status = 'active'
  `).get());
  return row ? row.count : 0;
}

async function listUsers(currentUserId) {
  const db = getDb();
  const users = (await db.prepare(`
    SELECT id, full_name, email, [password], [initial_password], status, created_at, updated_at
    FROM Users
    ORDER BY created_at ASC
  `).all());

  for (const u of users) {
    const assignments = (await db.prepare(`
      SELECT ura.id, ura.role_id, r.code as role_code, r.name as role_name,
             ura.unit_id, u2.name as unit_name, ura.scope_type
      FROM UserRoleAssignments ura
      JOIN Roles r ON r.id = ura.role_id
      LEFT JOIN Units u2 ON u2.id = ura.unit_id
      WHERE ura.user_id = ?
    `).all(u.id));
    u.assignments = assignments;
    u.role = assignments[0]?.role_code || 'lecturer';
    u.active = u.status === 'active';
    u.name = u.full_name;

  }
  return users;
}

async function getUserById(id) {
  const db = getDb();
  const u = (await db.prepare(`
    SELECT id, full_name, email, status, created_at, updated_at
    FROM Users
    WHERE id = ?
  `).get(id));
  if (!u) return null;

  const assignments = (await db.prepare(`
    SELECT ura.id, ura.role_id, r.code as role_code, r.name as role_name,
           ura.unit_id, u2.name as unit_name, ura.scope_type
    FROM UserRoleAssignments ura
    JOIN Roles r ON r.id = ura.role_id
    LEFT JOIN Units u2 ON u2.id = ura.unit_id
    WHERE ura.user_id = ?
  `).all(u.id));
  u.assignments = assignments;
  u.role = assignments[0]?.role_code || 'lecturer';
  u.active = u.status === 'active';
  u.name = u.full_name;

  return u;
}

async function createUser(data, actorId, ipAddress = null) {
  const db = getDb();
  const fullName = (data.full_name || data.name || '').trim();
  const email = (data.email || '').trim().toLowerCase();
  const password = data.password;
  if(typeof password!=='string'||!password)throw Error('Vui lòng nhập mật khẩu khởi tạo.');
  const roleCode = data.role || 'lecturer';
  let unitId = data.unit_id || null;
  const scopeType = data.scope_type || (['admin', 'manager'].includes(roleCode) ? 'all' : 'subtree');
      if(scopeType==='all')unitId=null;
      else if(!unitId)throw Error('Vai trò theo đơn vị cần chọn đơn vị phụ trách.');

  if (!fullName) throw new Error('Họ tên không được để trống.');
  if (!email || !email.includes('@')) throw new Error('Email không hợp lệ.');
  if (password.length < 6) throw new Error('Mật khẩu tối thiểu 6 ký tự.');

  const existing = (await db.prepare('SELECT id FROM Users WHERE email = ?').get(email));
  if (existing) throw new Error('Email đã được sử dụng.');

  const role = (await db.prepare('SELECT id FROM Roles WHERE code = ?').get(roleCode));
  if (!role) throw new Error(`Vai trò ${roleCode} không tồn tại.`);

  const emailPrefix = (email.split('@')[0] || '').replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'user';
  let id = 'u_' + emailPrefix;
  let counter = 1;
  while (await db.prepare('SELECT 1 FROM Users WHERE id = ?').get(id)) {
    counter++;
    id = `u_${emailPrefix}_${counter}`;
  }

  let assignId = 'ura_' + emailPrefix;
  counter = 1;
  while (await db.prepare('SELECT 1 FROM UserRoleAssignments WHERE id = ?').get(assignId)) {
    counter++;
    assignId = `ura_${emailPrefix}_${counter}`;
  }

  const now = new Date().toISOString();
  const passwordHash = hashPassword(password);

  (await db.exec('BEGIN TRANSACTION;'));
  try {
    (await db.prepare(`
      INSERT INTO Users (id, full_name, email, password_hash, [password], [initial_password], status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)
    `).run(id, fullName, email, passwordHash, password, password, now, now));

    (await db.prepare(`
      INSERT INTO UserRoleAssignments (id, user_id, role_id, unit_id, scope_type, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(assignId, id, role.id, unitId, scopeType, now));

    (await db.exec('COMMIT;'));
  } catch (err) {
    (await db.exec('ROLLBACK;'));
    throw err;
  }

  (await logAudit(actorId, 'CREATE_USER', 'User', id, { fullName, email, roleCode }, ipAddress));
  return (await getUserById(id));
}

async function updateUser(id, data, actorId, actorHasAssignRole = false, ipAddress = null) {
  const db = getDb();
  const target = (await getUserById(id));
  if (!target) throw new Error('Không tìm thấy người dùng.');

  const fullName = (data.full_name || data.name || target.full_name).trim();
  const email = (data.email || target.email).trim().toLowerCase();
  const newStatus = data.active !== undefined ? (data.active ? 'active' : 'disabled') : (data.status || target.status);
  const now = new Date().toISOString();

  if (!fullName) throw new Error('Họ tên không được để trống.');
  if (!email || !email.includes('@')) throw new Error('Email không hợp lệ.');

  const existing = (await db.prepare('SELECT id FROM Users WHERE email = ? AND id != ?').get(email, id));
  if (existing) throw new Error('Email đã được sử dụng bởi tài khoản khác.');

  (await db.exec('BEGIN TRANSACTION;'));
  try {
    // If disabling this user, check last active admin
    if (target.status === 'active' && newStatus === 'disabled') {
      const isTargetAdmin = target.assignments.some(a => a.role_code === 'admin');
      if (isTargetAdmin) {
        const activeAdmins = (await countActiveAdmins(db));
        if (activeAdmins <= 1) {
          throw new Error('Không thể khóa quản trị viên hoạt động cuối cùng của hệ thống.');
        }
      }
    }

    (await db.prepare(`
      UPDATE Users
      SET full_name = ?, email = ?, status = ?, updated_at = ?
      WHERE id = ?
    `).run(fullName, email, newStatus, now, id));

    // If changing role
    if (data.role && actorHasAssignRole) {
      const newRole = (await db.prepare('SELECT id FROM Roles WHERE code = ?').get(data.role));
      if (!newRole) throw new Error(`Vai trò ${data.role} không tồn tại.`);

      // Check if target was admin and being demoted
      const wasAdmin = target.assignments.some(a => a.role_code === 'admin');
      if (wasAdmin && data.role !== 'admin' && target.status === 'active') {
        const activeAdmins = (await countActiveAdmins(db));
        if (activeAdmins <= 1) {
          throw new Error('Không thể tước vai trò của quản trị viên hoạt động cuối cùng.');
        }
      }

      (await db.prepare('DELETE FROM UserRoleAssignments WHERE user_id = ?').run(id));
      const assignId = 'ura_' + crypto.randomBytes(8).toString('hex');
      let unitId = data.unit_id || null;
      const scopeType = data.scope_type || (['admin', 'manager'].includes(data.role) ? 'all' : 'subtree');
      if(scopeType==='all')unitId=null;
      else if(!unitId)throw Error('Vai trò theo đơn vị cần chọn đơn vị phụ trách.');
      (await db.prepare(`
        INSERT INTO UserRoleAssignments (id, user_id, role_id, unit_id, scope_type, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `).run(assignId, id, newRole.id, unitId, scopeType, now));
    }

    if (data.password) {
      if (data.password.length < 6) throw new Error('Mật khẩu tối thiểu 6 ký tự.');
      const passwordHash = hashPassword(data.password);
      (await db.prepare('UPDATE Users SET password_hash = ?, [password] = ? WHERE id = ?').run(passwordHash, data.password, id));
    }

    (await db.exec('COMMIT;'));
  } catch (err) {
    (await db.exec('ROLLBACK;'));
    throw err;
  }

  // If user was disabled, revoke all sessions immediately
  if (newStatus === 'disabled') {
    (await revokeAllUserSessions(id));
  }

  (await logAudit(actorId, 'UPDATE_USER', 'User', id, { fullName, email, newStatus, role: data.role }, ipAddress));
  return (await getUserById(id));
}

async function deleteUser(id, actorId, ipAddress = null) {
  const db = getDb();
  const target = (await getUserById(id));
  if (!target) throw new Error('Không tìm thấy người dùng.');

  (await db.exec('BEGIN TRANSACTION;'));
  try {
    const isTargetAdmin = target.assignments.some(a => a.role_code === 'admin');
    if (isTargetAdmin && target.status === 'active') {
      const activeAdmins = (await countActiveAdmins(db));
      if (activeAdmins <= 1) {
        throw new Error('Không thể xóa quản trị viên hoạt động cuối cùng của hệ thống.');
      }
    }

    (await db.prepare('DELETE FROM Sessions WHERE user_id = ?').run(id));
    (await db.prepare('DELETE FROM UserRoleAssignments WHERE user_id = ?').run(id));
    (await db.prepare('DELETE FROM Users WHERE id = ?').run(id));

    (await db.exec('COMMIT;'));
  } catch (err) {
    (await db.exec('ROLLBACK;'));
    throw err;
  }

  (await logAudit(actorId, 'DELETE_USER', 'User', id, { email: target.email }, ipAddress));
  return { success: true };
}

module.exports = {
  listUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  countActiveAdmins
};
