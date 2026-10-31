'use strict';

const crypto = require('node:crypto');
const { getDb, withDatabaseContext, closeDatabase } = require('./src/db.cjs');
const { hashPassword } = require('./src/auth.cjs');

async function seedSqlServer() {
  const seedPassword = process.env.UNIASSETS_LEGACY_SEED_PASSWORD;
  if (!seedPassword || seedPassword.length < 12) {
    throw new Error('Cần đặt UNIASSETS_LEGACY_SEED_PASSWORD có ít nhất 12 ký tự trước khi nạp dữ liệu SQL Server cũ.');
  }
  const db = getDb();
  console.log('Đang nạp dữ liệu vào SQL Server...');

  const defaultUsers = [
    {
      id: 'u_admin',
      name: 'Quản trị viên',
      email: 'admin@university.edu.vn',
      password: seedPassword,
      role: 'admin',
      unit: null,
      scopeType: 'all'
    },
    {
      id: 'u_manager',
      name: 'Phạm Hoàng Nam',
      email: 'quanly@university.edu.vn',
      password: seedPassword,
      role: 'manager',
      unit: null,
      scopeType: 'all'
    },
    {
      id: 'u_faculty',
      name: 'Lê Thị Thu Thảo',
      email: 'truongkhoa@university.edu.vn',
      password: seedPassword,
      role: 'faculty',
      unit: 'CNTT',
      scopeType: 'subtree'
    },
    {
      id: 'u_department',
      name: 'Vũ Hải Đăng',
      email: 'bomon@university.edu.vn',
      password: seedPassword,
      role: 'department',
      unit: 'CNPM',
      scopeType: 'subtree'
    },
    {
      id: 'u_inventory',
      name: 'Đỗ Hồng Quân',
      email: 'kiemke@university.edu.vn',
      password: seedPassword,
      role: 'inventory',
      unit: 'CNTT',
      scopeType: 'subtree'
    },
    {
      id: 'u_lecturer',
      name: 'Nguyễn Minh Anh',
      email: 'giangvien@university.edu.vn',
      password: seedPassword,
      role: 'lecturer',
      unit: 'CNPM',
      scopeType: 'subtree'
    },
    {
      id: 'u_technician',
      name: 'Trần Văn Kỹ',
      email: 'kythuat@university.edu.vn',
      password: seedPassword,
      role: 'technician',
      unit: null,
      scopeType: 'all'
    }
  ];

  const defaultRooms = [
    { id: 'A101', name: 'Phòng học A101', building: 'Tòa A', type: 'Phòng học', capacity: 60, unit_id: 'CNTT' },
    { id: 'A102', name: 'Phòng học A102', building: 'Tòa A', type: 'Phòng học', capacity: 60, unit_id: 'KT' },
    { id: 'B201', name: 'Phòng máy B201', building: 'Tòa B', type: 'Phòng thực hành', capacity: 40, unit_id: 'CNPM' },
    { id: 'B203', name: 'Văn phòng Bộ môn CNPM', building: 'Tòa B', type: 'Văn phòng', capacity: 20, unit_id: 'CNPM' },
    { id: 'B205', name: 'Phòng Lab Công nghệ phần mềm', building: 'Tòa B', type: 'Phòng thực hành', capacity: 35, unit_id: 'CNPM' },
    { id: 'B207', name: 'Phòng Nghiên cứu & Phát triển phần mềm', building: 'Tòa B', type: 'Phòng nghiên cứu', capacity: 25, unit_id: 'CNPM' },
    { id: 'B202', name: 'Phòng máy B202', building: 'Tòa B', type: 'Phòng thực hành', capacity: 40, unit_id: 'HTTT' },
    { id: 'B204', name: 'Văn phòng Bộ môn HTTT', building: 'Tòa B', type: 'Văn phòng', capacity: 20, unit_id: 'HTTT' },
    { id: 'B206', name: 'Phòng Lab Hệ thống thông tin & AI', building: 'Tòa B', type: 'Phòng thực hành', capacity: 35, unit_id: 'HTTT' },
    { id: 'B208', name: 'Phòng Thực hành Phân tích Dữ liệu', building: 'Tòa B', type: 'Phòng thực hành', capacity: 30, unit_id: 'HTTT' },
    { id: 'A205', name: 'Văn phòng Bộ môn QTKD', building: 'Tòa A', type: 'Văn phòng', capacity: 20, unit_id: 'QTKD' },
    { id: 'A206', name: 'Phòng hội thảo QTKD', building: 'Tòa A', type: 'Phòng học', capacity: 45, unit_id: 'QTKD' },
    { id: 'A207', name: 'Phòng Thực hành Mô phỏng doanh nghiệp', building: 'Tòa A', type: 'Phòng thực hành', capacity: 40, unit_id: 'QTKD' },
    { id: 'A208', name: 'Phòng Nghiên cứu Kinh doanh & Khởi nghiệp', building: 'Tòa A', type: 'Phòng nghiên cứu', capacity: 25, unit_id: 'QTKD' },
    { id: 'B105', name: 'Phòng thực hành TTTH', building: 'Tòa B', type: 'Phòng thực hành', capacity: 50, unit_id: 'TTTH' },
    { id: 'C301', name: 'Hội trường C301', building: 'Tòa C', type: 'Hội trường', capacity: 200, unit_id: 'HC' },
    { id: 'HC01', name: 'Văn phòng hành chính', building: 'Tòa C', type: 'Văn phòng', capacity: 15, unit_id: 'HC' },
    { id: 'TV01', name: 'Phòng đọc Thư viện', building: 'Tòa C', type: 'Phòng đọc', capacity: 100, unit_id: 'TV' }
  ];

  const defaultAssets = [
    { id: 'TS-001', name: 'Máy chiếu Epson EB-X06', category: 'Máy chiếu', room: 'A101', unit: 'CNTT', status: 'good', price: 12500000, bought: '2025-08-15', warranty: '2027-08-15', note: 'Máy chiếu phục vụ giảng dạy.', history: 'Bàn giao cho phòng A101 · 15/08/2025' },
    { id: 'TS-002', name: 'Máy tính Dell OptiPlex 7010', category: 'Máy tính', room: 'B201', unit: 'CNTT', status: 'good', price: 18900000, bought: '2025-09-01', warranty: '2028-09-01', note: 'Máy tính thực hành số 01.', history: 'Bàn giao cho phòng B201 · 01/09/2025' },
    { id: 'TS-003', name: 'Điều hòa Daikin Inverter', category: 'Điều hòa', room: 'A102', unit: 'KT', status: 'repair', price: 15800000, bought: '2024-06-10', warranty: '2027-06-10', note: 'Công suất 18.000 BTU.', history: 'Bàn giao cho phòng A102 · 10/06/2024' },
    { id: 'TS-004', name: 'Máy chiếu Panasonic PT-LB', category: 'Máy chiếu', room: 'C301', unit: 'HC', status: 'broken', price: 14500000, bought: '2024-05-12', warranty: '2026-05-12', note: 'Cần kiểm tra bóng đèn.', history: 'Bàn giao cho hội trường C301 · 12/05/2024' },
    { id: 'TS-005', name: 'Máy in Canon LBP 2900', category: 'Máy in', room: 'HC01', unit: 'HC', status: 'good', price: 4200000, bought: '2025-03-10', warranty: '2027-03-10', note: 'Máy in văn phòng.', history: 'Bàn giao cho phòng HC01 · 10/03/2025' },
    { id: 'TS-006', name: 'Máy tính HP ProDesk 400', category: 'Máy tính', room: 'B202', unit: 'CNTT', status: 'good', price: 16700000, bought: '2025-09-01', warranty: '2028-09-01', note: 'Máy tính thực hành số 02.', history: 'Bàn giao cho phòng B202 · 01/09/2025' },
    { id: 'TS-007', name: 'Bàn giảng viên BG-01', category: 'Bàn ghế', room: 'A101', unit: 'CNPM', status: 'good', price: 2200000, bought: '2025-08-15', warranty: '2026-08-15', note: 'Bàn gỗ công nghiệp.', history: 'Bàn giao cho phòng A101 · 15/08/2025' },
    { id: 'TS-008', name: 'Điều hòa LG Dual Inverter', category: 'Điều hòa', room: 'B201', unit: 'TTTH', status: 'good', price: 13900000, bought: '2025-06-01', warranty: '2028-06-01', note: 'Công suất 24.000 BTU.', history: 'Bàn giao cho phòng B201 · 01/06/2025' },
    { id: 'TS-009', name: 'Máy tính Lenovo ThinkCentre', category: 'Máy tính', room: 'B201', unit: 'HTTT', status: 'good', price: 17200000, bought: '2025-09-01', warranty: '2028-09-01', note: 'Máy tính thực hành số 03.', history: 'Bàn giao cho phòng B201 · 01/09/2025' },
    { id: 'TS-010', name: 'Máy chiếu Sony VPL-DX', category: 'Máy chiếu', room: 'A102', unit: 'KT', status: 'stopped', price: 11000000, bought: '2020-08-12', warranty: '2022-08-12', note: 'Dừng sử dụng do xuống cấp.', history: 'Bàn giao cho phòng A102 · 12/08/2020' },
    { id: 'TS-011', name: 'Máy in Brother HL-L2321D', category: 'Máy in', room: null, unit: 'CNTT', status: 'good', price: 3500000, bought: '2026-10-20', warranty: '2028-10-20', note: 'Thiết bị mới, chưa bàn giao.', history: 'Tạo hồ sơ thiết bị mới · 20/10/2026' },
    { id: 'TS-012', name: 'Ghế hội trường GT-02', category: 'Bàn ghế', room: 'C301', unit: 'HC', status: 'good', price: 850000, bought: '2025-05-10', warranty: '2027-05-10', note: 'Ghế hàng 1, vị trí 02.', history: 'Bàn giao cho phòng C301 · 10/05/2025' }
  ];

  const defaultTransfers = [
    {
      id: 'DC-001',
      asset: 'TS-006',
      from: 'B201',
      to: 'B202',
      fromUnit: 'CNTT',
      toUnit: 'CNTT',
      receiver: 'Lê Văn Nam',
      reason: 'Bổ sung thiết bị cho phòng thực hành.',
      status: 'confirmed',
      creatorRole: 'manager',
      creatorScope: 'TRUONG',
      confirmedBy: 'Cán bộ quản lý toàn trường',
      confirmedById: 'u_manager',
      confirmedAt: '2026-10-18T10:00:00.000Z',
      createdAt: '2026-10-18T09:00:00.000Z'
    }
  ];

  const defaultTickets = [
    {
      id: 'SC-001',
      asset: 'TS-003',
      room: 'A102',
      unit: 'KT',
      description: 'Điều hòa không làm mát, có tiếng ồn khi hoạt động.',
      senderName: 'Nguyễn Minh Anh (Giảng viên)',
      senderId: 'u_lecturer',
      ownerRole: 'lecturer',
      creatorScope: 'CNPM',
      status: 'progress',
      techName: 'Trần Văn Kỹ (Kỹ thuật viên)',
      techId: 'u_technician',
      cost: 0,
      result: '',
      date: '2026-10-20'
    },
    {
      id: 'SC-002',
      asset: 'TS-004',
      room: 'C301',
      unit: 'HC',
      description: 'Máy chiếu không lên hình khi kết nối với máy tính.',
      senderName: 'Nguyễn Minh Anh (Giảng viên)',
      senderId: 'u_lecturer',
      ownerRole: 'lecturer',
      creatorScope: 'CNPM',
      status: 'new',
      techName: null,
      techId: null,
      cost: 0,
      result: '',
      date: '2026-10-21'
    }
  ];

  const now = new Date().toISOString();

  // 1. Users & Assignments
  for (const u of defaultUsers) {
    const hash = hashPassword(u.password);
    const existing = await db.prepare('SELECT id FROM Users WHERE email = ?').get(u.email);
    let userId;
    if (existing) {
      userId = existing.id;
      await db.prepare('UPDATE Users SET full_name = ?, password_hash = ?, status = \'active\', updated_at = ? WHERE id = ?').run(u.name, hash, now, userId);
      console.log(`- Cập nhật user: ${u.email} (${u.role})`);
    } else {
      userId = u.id;
      await db.prepare('INSERT INTO Users (id, full_name, email, password_hash, status, created_at, updated_at) VALUES (?, ?, ?, ?, \'active\', ?, ?)').run(userId, u.name, u.email, hash, now, now);
      console.log(`- Tạo mới user: ${u.email} (${u.role})`);
    }

    const role = await db.prepare('SELECT id FROM Roles WHERE code = ?').get(u.role);
    if (role) {
      const hasAssign = await db.prepare('SELECT id FROM UserRoleAssignments WHERE user_id = ? AND role_id = ?').get(userId, role.id);
      if (!hasAssign) {
        const assignId = 'ura_' + crypto.randomUUID();
        const unitId = u.scopeType === 'all' ? null : u.unit;
        await db.prepare('INSERT INTO UserRoleAssignments (id, user_id, role_id, unit_id, scope_type, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(assignId, userId, role.id, unitId, u.scopeType, now);
      }
    }
  }

  // 2. Rooms
  for (const r of defaultRooms) {
    const existing = await db.prepare('SELECT id FROM Rooms WHERE id = ?').get(r.id);
    if (!existing) {
      await db.prepare('INSERT INTO Rooms (id, name, building, type, capacity, unit_id, active) VALUES (?, ?, ?, ?, ?, ?, 1)').run(r.id, r.name, r.building, r.type, r.capacity, r.unit_id);
      console.log(`- Thêm phòng: ${r.id} - ${r.name}`);
    }
  }

  // 3. Assets
  for (const a of defaultAssets) {
    const existing = await db.prepare('SELECT id FROM Assets WHERE id = ?').get(a.id);
    if (!existing) {
      await db.prepare('INSERT INTO Assets (id, name, category, room_id, unit_id, status, price, bought, warranty, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
        a.id, a.name, a.category, a.room, a.unit, a.status, a.price, a.bought, a.warranty, a.note, now, now
      );
      if (a.history) {
        const ahId = 'ah_' + a.id;
        const existingH = await db.prepare('SELECT id FROM AssetHistory WHERE id = ?').get(ahId);
        if (!existingH) {
          await db.prepare('INSERT INTO AssetHistory (id, asset_id, action, performed_by, created_at) VALUES (?, ?, ?, ?, ?)').run(ahId, a.id, a.history, 'Hệ thống', now);
        }
      }
      console.log(`- Thêm thiết bị: ${a.id} - ${a.name}`);
    }
  }

  // 4. Transfers
  for (const t of defaultTransfers) {
    const existing = await db.prepare('SELECT id FROM Transfers WHERE id = ?').get(t.id);
    if (!existing) {
      await db.prepare(`
        INSERT INTO Transfers (
          id, asset_id, from_room, to_room, from_unit, to_unit,
          receiver, reason, status, creator_id, creator_role, creator_scope,
          confirmed_by, confirmed_by_id, confirmed_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'u_manager', ?, ?, ?, ?, ?, ?, ?)
      `).run(
        t.id, t.asset, t.from, t.to, t.fromUnit, t.toUnit,
        t.receiver, t.reason, t.status, t.creatorRole, t.creatorScope,
        t.confirmedBy, t.confirmedById, t.confirmedAt, t.createdAt, t.confirmedAt
      );
      console.log(`- Thêm phiếu chuyển: ${t.id}`);
    }
  }

  // 5. Tickets
  for (const t of defaultTickets) {
    const existing = await db.prepare('SELECT id FROM Tickets WHERE id = ?').get(t.id);
    if (!existing) {
      await db.prepare(`
        INSERT INTO Tickets (
          id, asset_id, room_id, unit_id, description, sender_name, sender_id,
          owner_role, creator_scope, status, tech_name, tech_id, cost, result,
          [date], created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        t.id, t.asset, t.room, t.unit, t.description, t.senderName, t.senderId,
        t.ownerRole, t.creatorScope, t.status, t.techName, t.techId, t.cost, t.result,
        t.date, now, now
      );
      console.log(`- Thêm phiếu sửa chữa: ${t.id}`);
    }
  }

  console.log('\n✅ Nạp dữ liệu vào SQL Server hoàn tất!');
}

withDatabaseContext(() => seedSqlServer())
  .then(() => closeDatabase())
  .catch(err => {
    console.error('Lỗi khi nạp dữ liệu:', err);
    process.exit(1);
  });
