'use strict';

const crypto = require('node:crypto');
const { getDb } = require('./src/db.cjs');
const { hashPassword } = require('./src/auth.cjs');
const { runSeed } = require('./seed.cjs');

async function initAdmin(email, password, fullName = 'Quản trị viên') {
  if (!email || !email.includes('@')) {
    console.error('Lỗi: Email không hợp lệ.');
    process.exit(1);
  }
  if (!password || password.length < 6) {
    console.error('Lỗi: Mật khẩu phải có tối thiểu 6 ký tự.');
    process.exit(1);
  }

  // Ensure database tables and roles exist
  (await runSeed());

  const db = getDb();
  const cleanEmail = email.trim().toLowerCase();
  const passwordHash = hashPassword(password);
  const now = new Date().toISOString();

  (await db.exec('BEGIN TRANSACTION;'));
  try {
    let user = (await db.prepare('SELECT id FROM Users WHERE email = ?').get(cleanEmail));
    let userId;

    if (user) {
      userId = user.id;
      (await db.prepare(`
        UPDATE Users
        SET password_hash = ?, status = 'active', full_name = ?, updated_at = ?
        WHERE id = ?
      `).run(passwordHash, fullName, now, userId));
      console.log(`Đã cập nhật mật khẩu và kích hoạt tài khoản quản trị: ${cleanEmail}`);
    } else {
      userId = 'u_admin_' + crypto.randomBytes(4).toString('hex');
      (await db.prepare(`
        INSERT INTO Users (id, full_name, email, password_hash, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, 'active', ?, ?)
      `).run(userId, fullName, cleanEmail, passwordHash, now, now));
      console.log(`Đã tạo tài khoản quản trị mới: ${cleanEmail}`);
    }

    const adminRole = (await db.prepare("SELECT id FROM Roles WHERE code = 'admin'").get());
    if (!adminRole) {
      throw new Error('Vai trò admin chưa được định nghĩa trong cơ sở dữ liệu.');
    }

    const hasAssignment = (await db.prepare(`
      SELECT 1 FROM UserRoleAssignments
      WHERE user_id = ? AND role_id = ?
    `).get(userId, adminRole.id));

    if (!hasAssignment) {
      const assignId = 'ura_' + crypto.randomBytes(8).toString('hex');
      (await db.prepare(`
        INSERT INTO UserRoleAssignments (id, user_id, role_id, unit_id, scope_type, created_at)
        VALUES (?, ?, ?, NULL, 'all', ?)
      `).run(assignId, userId, adminRole.id, now));
      console.log('Đã gán vai trò Quản trị viên (admin) toàn quyền cho tài khoản.');
    }

    (await db.exec('COMMIT;'));
  } catch (err) {
    (await db.exec('ROLLBACK;'));
    console.error('Lỗi khi khởi tạo tài khoản quản trị:', err.message);
    process.exit(1);
  }
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const email = args[0];
  const password = process.env.UNIASSETS_ADMIN_PASSWORD || args[1];
  const name = args[2] || 'Quản trị hệ thống';
  require('./src/db.cjs').withDatabaseContext(()=>initAdmin(email,password,name)).then(()=>require('./src/db.cjs').closeDatabase()).catch(async error=>{console.error(error.message);await require('./src/db.cjs').closeDatabase();process.exitCode=1;});
}

module.exports = { initAdmin };
