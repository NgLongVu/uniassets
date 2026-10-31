'use strict';

const { getDb } = require('./db.cjs');

const PERMISSIONS = [
  { code: 'assets.read', name: 'Xem thiết bị', description: 'Xem danh sách và chi tiết tài sản trong phạm vi' },
  { code: 'assets.create', name: 'Thêm thiết bị', description: 'Tạo mới hồ sơ tài sản' },
  { code: 'assets.update', name: 'Sửa thiết bị', description: 'Cập nhật thông tin hồ sơ tài sản' },
  { code: 'assets.delete', name: 'Xóa thiết bị', description: 'Xóa hồ sơ tài sản chưa có liên kết' },
  { code: 'assets.update_status', name: 'Cập nhật trạng thái', description: 'Thay đổi trạng thái tài sản có lưu lý do' },

  { code: 'units.read', name: 'Xem cơ cấu đơn vị', description: 'Xem cây cơ cấu đơn vị' },
  { code: 'units.create', name: 'Thêm đơn vị', description: 'Tạo đơn vị mới trong cơ cấu' },
  { code: 'units.update', name: 'Sửa đơn vị', description: 'Sửa thông tin đơn vị' },
  { code: 'units.delete', name: 'Xóa đơn vị', description: 'Xóa đơn vị khi không có liên kết' },

  { code: 'rooms.read', name: 'Xem phòng', description: 'Xem danh sách và chi tiết phòng' },
  { code: 'rooms.create', name: 'Thêm phòng', description: 'Thêm phòng mới trong cơ cấu' },
  { code: 'rooms.update', name: 'Sửa phòng', description: 'Sửa thông tin phòng' },
  { code: 'rooms.delete', name: 'Xóa phòng', description: 'Xóa phòng khi chưa có thiết bị/lịch sử' },

  { code: 'transfers.read', name: 'Xem bàn giao', description: 'Xem danh sách phiếu bàn giao trong phạm vi' },
  { code: 'transfers.create', name: 'Tạo phiếu bàn giao', description: 'Lập phiếu bàn giao mới' },
  { code: 'transfers.update', name: 'Sửa phiếu bàn giao', description: 'Sửa phiếu bàn giao ở tất cả trạng thái trong phạm vi được cấp' },
  { code: 'transfers.delete', name: 'Xóa phiếu bàn giao', description: 'Xóa phiếu bàn giao ở tất cả trạng thái, giữ lịch sử và vị trí thiết bị' },
  { code: 'transfers.confirm', name: 'Xác nhận bàn giao', description: 'Xác nhận và cập nhật vị trí thiết bị' },
  { code: 'transfers.cancel', name: 'Hủy phiếu bàn giao', description: 'Hủy phiếu bàn giao đang chờ' },

  { code: 'tickets.read', name: 'Xem báo hỏng', description: 'Xem danh sách báo hỏng trong phạm vi' },
  { code: 'tickets.create', name: 'Gửi báo hỏng', description: 'Gửi yêu cầu báo hỏng sự cố' },
  { code: 'tickets.update', name: 'Sửa báo hỏng', description: 'Sửa nội dung báo hỏng mới gửi' },
  { code: 'tickets.delete', name: 'Xóa báo hỏng', description: 'Xóa báo hỏng chưa tiếp nhận' },

  { code: 'repairs.assign', name: 'Phân công sửa chữa', description: 'Phân công kỹ thuật viên xử lý báo hỏng' },
  { code: 'repairs.update', name: 'Cập nhật tiến độ', description: 'Kỹ thuật viên cập nhật tiến độ, kết quả' },
  { code: 'repairs.confirm', name: 'Xác nhận hoàn tất', description: 'Xác nhận kết quả sửa chữa và cập nhật tài sản' },

  { code: 'inventories.read', name: 'Xem kiểm kê', description: 'Xem đợt và kết quả kiểm kê trong phạm vi' },
  { code: 'inventories.create', name: 'Tạo đợt kiểm kê', description: 'Lập đợt kiểm kê theo phòng' },
  { code: 'inventories.update', name: 'Sửa đợt kiểm kê', description: 'Sửa thông tin đợt kiểm kê chưa chốt' },
  { code: 'inventories.delete', name: 'Xóa đợt kiểm kê', description: 'Xóa đợt kiểm kê chưa có ghi nhận' },
  { code: 'inventories.record', name: 'Ghi nhận kiểm kê', description: 'Ghi nhận thực tế kiểm kê từng thiết bị' },
  { code: 'inventories.finalize', name: 'Chốt kiểm kê', description: 'Xác nhận hoàn tất kiểm kê khi khớp chính xác' },

  { code: 'reports.read', name: 'Xem báo cáo', description: 'Xem thống kê và số liệu tổng hợp trong phạm vi' },
  { code: 'reports.export', name: 'Xuất báo cáo', description: 'Xuất Excel và CSV báo cáo tài sản và sửa chữa' },

  { code: 'users.read', name: 'Xem tài khoản', description: 'Xem danh sách người dùng hệ thống' },
  { code: 'users.create', name: 'Thêm tài khoản', description: 'Tạo tài khoản người dùng mới' },
  { code: 'users.update', name: 'Sửa tài khoản', description: 'Cập nhật thông tin tài khoản' },
  { code: 'users.disable', name: 'Khóa tài khoản', description: 'Khóa hoặc mở khóa tài khoản' },
  { code: 'users.delete', name: 'Xóa tài khoản', description: 'Xóa tài khoản người dùng' },
  { code: 'users.assign_role', name: 'Cấp vai trò', description: 'Gán vai trò và phạm vi cho tài khoản' },

  { code: 'roles.manage', name: 'Quản lý vai trò', description: 'Tạo, sửa vai trò và phân quyền' },
  { code: 'permissions.manage', name: 'Quản lý quyền', description: 'Cấu hình danh mục quyền hệ thống' }
];

const ROLES = [
  {
    code: 'admin',
    name: 'Quản trị viên',
    description: 'Quản trị hệ thống, tài khoản, vai trò và phân quyền',
    permissions: PERMISSIONS.map(p => p.code)
  },
  {
    code: 'manager',
    name: 'Cán bộ quản lý toàn trường',
    description: 'Quản lý tài sản, đơn vị, phòng, luân chuyển, sửa chữa, kiểm kê và báo cáo toàn trường',
    permissions: [
      'assets.read', 'assets.create', 'assets.update', 'assets.delete', 'assets.update_status',
      'units.read', 'units.create', 'units.update', 'units.delete',
      'rooms.read', 'rooms.create', 'rooms.update', 'rooms.delete',
      'transfers.read', 'transfers.create', 'transfers.update', 'transfers.delete', 'transfers.confirm', 'transfers.cancel',
      'tickets.read', 'tickets.create', 'tickets.update', 'tickets.delete',
      'repairs.assign', 'repairs.update', 'repairs.confirm',
      'inventories.read', 'inventories.create', 'inventories.update', 'inventories.delete', 'inventories.record', 'inventories.finalize',
      'reports.read', 'reports.export',
      'users.read', 'users.create', 'users.update', 'users.disable'
    ]
  },
  {
    code: 'faculty',
    name: 'Trưởng khoa',
    description: 'Xem toàn bộ tài sản của khoa và cây đơn vị trực thuộc; xem và xuất báo cáo',
    permissions: [
      'assets.read',
      'units.read',
      'rooms.read',
      'transfers.read',
      'tickets.read',
      'inventories.read',
      'reports.read', 'reports.export'
    ]
  },
  {
    code: 'department',
    name: 'Cán bộ bộ môn',
    description: 'Quản lý tài sản trong phạm vi đơn vị được giao',
    permissions: [
      'assets.read', 'assets.create', 'assets.update', 'assets.delete', 'assets.update_status',
      'units.read',
      'rooms.read',
      'transfers.read', 'transfers.create', 'transfers.update', 'transfers.delete', 'transfers.confirm', 'transfers.cancel',
      'tickets.read', 'tickets.create', 'tickets.update', 'tickets.delete',
      'reports.read', 'reports.export'
    ]
  },
  {
    code: 'inventory',
    name: 'Người kiểm kê khoa',
    description: 'Xem và lập đợt kiểm kê, ghi nhận và chốt theo quy định đối chiếu',
    permissions: [
      'assets.read',
      'rooms.read',
      'inventories.read', 'inventories.create', 'inventories.update', 'inventories.delete', 'inventories.record', 'inventories.finalize'
    ]
  },
  {
    code: 'lecturer',
    name: 'Giảng viên',
    description: 'Xem tài sản trong đơn vị, gửi và theo dõi báo hỏng, lập phiếu bàn giao',
    permissions: [
      'assets.read',
      'rooms.read',
      'transfers.read', 'transfers.create', 'transfers.update', 'transfers.delete',
      'tickets.read', 'tickets.create', 'tickets.update', 'tickets.delete'
    ]
  },
  {
    code: 'technician',
    name: 'Nhân viên kỹ thuật',
    description: 'Xem và cập nhật các công việc sửa chữa được phân công',
    permissions: [
      'tickets.read',
      'repairs.update'
    ]
  }
];

function getUnitSubtree(allUnits, rootId) {
  if (!allUnits.some(u => u.id === rootId)) return new Set();
  const result = new Set([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const u of allUnits) {
      if (u.parent_id && result.has(u.parent_id) && !result.has(u.id)) {
        result.add(u.id);
        changed = true;
      }
    }
  }
  return result;
}

async function getUserAssignments(userId) {
  const db = getDb();
  return (await db.prepare(`
    SELECT ura.id, ura.user_id, ura.role_id, ura.unit_id, ura.scope_type,
           r.code as role_code, r.name as role_name,
           u.name as unit_name
    FROM UserRoleAssignments ura
    JOIN Roles r ON r.id = ura.role_id
    LEFT JOIN Units u ON u.id = ura.unit_id
    WHERE ura.user_id = ?
  `).all(userId));
}

async function getUserEffectivePermissions(userId) {
  const db = getDb();
  const allUnits = (await db.prepare('SELECT id, parent_id FROM Units').all());
  const assignments = (await getUserAssignments(userId));

  // Map of permissionCode -> Set of allowed unit IDs ('*' means all units)
  const permMap = new Map();
  const allUnitIds = new Set(allUnits.map(u => u.id));

  for (const assign of assignments) {
    const rolePerms = (await db.prepare(`
      SELECT p.code
      FROM RolePermissions rp
      JOIN Permissions p ON p.id = rp.permission_id
      WHERE rp.role_id = ?
    `).all(assign.role_id));

    let coveredUnits;
    if (assign.scope_type === 'all' || !assign.unit_id) {
      coveredUnits = allUnitIds;
    } else if (assign.scope_type === 'self') {
      coveredUnits = new Set([assign.unit_id]);
    } else {
      // subtree
      coveredUnits = getUnitSubtree(allUnits, assign.unit_id);
    }

    for (const rp of rolePerms) {
      const pCode = rp.code;
      if (!permMap.has(pCode)) {
        permMap.set(pCode, new Set());
      }
      const existing = permMap.get(pCode);
      if (coveredUnits === allUnitIds) {
        existing.add('*');
      } else {
        for (const uid of coveredUnits) {
          existing.add(uid);
        }
      }
    }
  }

  return {
    assignments,
    permMap,
    allUnitIds
  };
}

function hasPermission(userPerms, permCode, unitId = null) {
  const allowedUnits = userPerms.permMap.get(permCode);
  if (!allowedUnits) return false;
  if (!unitId) return true;
  if (allowedUnits.has('*')) return true;
  return allowedUnits.has(unitId);
}

function getAllowedUnitsForPermission(userPerms, permCode) {
  const allowed = userPerms.permMap.get(permCode);
  if (!allowed) return new Set();
  if (allowed.has('*')) return userPerms.allUnitIds;
  return allowed;
}

module.exports = {
  PERMISSIONS,
  ROLES,
  getUnitSubtree,
  getUserAssignments,
  getUserEffectivePermissions,
  hasPermission,
  getAllowedUnitsForPermission
};
