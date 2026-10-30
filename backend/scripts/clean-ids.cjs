'use strict';

const { getDb, withDatabaseContext, closeDatabase } = require('../src/db.cjs');

async function cleanIds() {
  const db = getDb();
  console.log('Bắt đầu chuẩn hóa ID và thuộc tính trong SQL Server...');

  // Disable FK constraints
  await db.exec('ALTER TABLE dbo.UserRoleAssignments NOCHECK CONSTRAINT ALL;');
  await db.exec('ALTER TABLE dbo.Sessions NOCHECK CONSTRAINT ALL;');
  await db.exec('ALTER TABLE dbo.AuditLogs NOCHECK CONSTRAINT ALL;');
  await db.exec('ALTER TABLE dbo.Transfers NOCHECK CONSTRAINT ALL;');
  await db.exec('ALTER TABLE dbo.Tickets NOCHECK CONSTRAINT ALL;');

  // 1. Update Users.id
  // Find admin user
  const adminUser = await db.prepare("SELECT id FROM Users WHERE email = 'admin@university.edu.vn'").get();
  if (adminUser && adminUser.id !== 'u_admin') {
    const oldAdminId = adminUser.id;
    await db.prepare("UPDATE Users SET id = 'u_admin' WHERE id = ?").run(oldAdminId);
    await db.prepare("UPDATE UserRoleAssignments SET user_id = 'u_admin' WHERE user_id = ?").run(oldAdminId);
    await db.prepare("UPDATE Sessions SET user_id = 'u_admin' WHERE user_id = ?").run(oldAdminId);
    await db.prepare("UPDATE AuditLogs SET user_id = 'u_admin' WHERE user_id = ?").run(oldAdminId);
    await db.prepare("UPDATE Transfers SET creator_id = 'u_admin' WHERE creator_id = ?").run(oldAdminId);
    await db.prepare("UPDATE Transfers SET confirmed_by_id = 'u_admin' WHERE confirmed_by_id = ?").run(oldAdminId);
    await db.prepare("UPDATE Tickets SET sender_id = 'u_admin' WHERE sender_id = ?").run(oldAdminId);
    await db.prepare("UPDATE Tickets SET tech_id = 'u_admin' WHERE tech_id = ?").run(oldAdminId);
    console.log(`- Đã đổi ID admin từ ${oldAdminId} -> u_admin`);
  }

  // Find minh user
  const minhUser = await db.prepare("SELECT id FROM Users WHERE email = 'minh@university.edu.vn'").get();
  if (minhUser && minhUser.id !== 'u_minh') {
    const oldMinhId = minhUser.id;
    await db.prepare("UPDATE Users SET id = 'u_minh' WHERE id = ?").run(oldMinhId);
    await db.prepare("UPDATE UserRoleAssignments SET user_id = 'u_minh' WHERE user_id = ?").run(oldMinhId);
    await db.prepare("UPDATE Sessions SET user_id = 'u_minh' WHERE user_id = ?").run(oldMinhId);
    await db.prepare("UPDATE AuditLogs SET user_id = 'u_minh' WHERE user_id = ?").run(oldMinhId);
    await db.prepare("UPDATE AuditLogs SET target_id = 'u_minh' WHERE target_id = ?").run(oldMinhId);
    console.log(`- Đã đổi ID Vũ Khánh Minh từ ${oldMinhId} -> u_minh`);
  }

  // 2. Clean full_name (sử dụng tham số để bảo đảm 100% tiếng Việt có dấu Unicode)
  await db.prepare('UPDATE Users SET full_name = ? WHERE email = ?').run('Lê Thị Thu Thảo', 'truongkhoa@university.edu.vn');
  await db.prepare('UPDATE Users SET full_name = ? WHERE email = ?').run('Vũ Hải Đăng', 'bomon@university.edu.vn');
  await db.prepare('UPDATE Users SET full_name = ? WHERE email = ?').run('Đỗ Hồng Quân', 'kiemke@university.edu.vn');
  await db.prepare('UPDATE Users SET full_name = ? WHERE email = ?').run('Nguyễn Minh Anh', 'giangvien@university.edu.vn');
  await db.prepare('UPDATE Users SET full_name = ? WHERE email = ?').run('Trần Văn Kỹ', 'kythuat@university.edu.vn');
  await db.prepare('UPDATE Users SET full_name = ? WHERE email = ?').run('Quản trị viên', 'admin@university.edu.vn');
  console.log('- Đã rút gọn họ tên chuẩn tiếng Việt Unicode');

  // 3. Clean UserRoleAssignments.id
  const assignments = [
    { email: 'admin@university.edu.vn', uraId: 'ura_admin' },
    { email: 'quanly@university.edu.vn', uraId: 'ura_manager' },
    { email: 'truongkhoa@university.edu.vn', uraId: 'ura_faculty' },
    { email: 'bomon@university.edu.vn', uraId: 'ura_department' },
    { email: 'kiemke@university.edu.vn', uraId: 'ura_inventory' },
    { email: 'giangvien@university.edu.vn', uraId: 'ura_lecturer' },
    { email: 'kythuat@university.edu.vn', uraId: 'ura_technician' },
    { email: 'minh@university.edu.vn', uraId: 'ura_minh' }
  ];

  for (const a of assignments) {
    const user = await db.prepare("SELECT id FROM Users WHERE email = ?").get(a.email);
    if (user) {
      await db.prepare("UPDATE UserRoleAssignments SET id = ? WHERE user_id = ?").run(a.uraId, user.id);
    }
  }
  console.log('- Đã chuẩn hóa ID bảng phân quyền (ura_admin, ura_manager, ura_faculty, ...)');

  // 4. Clean Tickets names
  await db.prepare("UPDATE Tickets SET sender_name = 'Nguyễn Minh Anh' WHERE sender_name LIKE '%Nguyễn Minh Anh%'").run();
  await db.prepare("UPDATE Tickets SET tech_name = 'Trần Văn Kỹ' WHERE tech_name LIKE '%Trần Văn Kỹ%'").run();
  console.log('- Đã chuẩn hóa tên người gửi/kỹ thuật viên trong bảng Tickets');

  // Re-enable FK constraints
  await db.exec('ALTER TABLE dbo.UserRoleAssignments WITH CHECK CHECK CONSTRAINT ALL;');
  await db.exec('ALTER TABLE dbo.Sessions WITH CHECK CHECK CONSTRAINT ALL;');
  await db.exec('ALTER TABLE dbo.AuditLogs WITH CHECK CHECK CONSTRAINT ALL;');
  await db.exec('ALTER TABLE dbo.Transfers WITH CHECK CHECK CONSTRAINT ALL;');
  await db.exec('ALTER TABLE dbo.Tickets WITH CHECK CHECK CONSTRAINT ALL;');

  console.log('\n✅ Hoàn tất chuẩn hóa dữ liệu!');
}

withDatabaseContext(() => cleanIds())
  .then(() => closeDatabase())
  .catch(err => {
    console.error('Lỗi chuẩn hóa dữ liệu:', err);
    process.exit(1);
  });
