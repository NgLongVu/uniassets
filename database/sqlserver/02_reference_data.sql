-- Du lieu danh muc: 7 vai tro, 42 quyen, 9 don vi.
-- Khong tao tai khoan, mat khau, phien dang nhap hoac thiet bi gia.
-- Chay lai khong ghi de ten/quyen da tuy chinh cua vai tro hien co.
USE [UniAssets];
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRY
  BEGIN TRANSACTION;
  DECLARE @NewRoles TABLE(id nvarchar(64) PRIMARY KEY);

  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'assets.read')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_assets.read',N'assets.read',N'Xem thiết bị',N'Xem danh sách và chi tiết tài sản trong phạm vi');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'assets.create')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_assets.create',N'assets.create',N'Thêm thiết bị',N'Tạo mới hồ sơ tài sản');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'assets.update')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_assets.update',N'assets.update',N'Sửa thiết bị',N'Cập nhật thông tin hồ sơ tài sản');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'assets.delete')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_assets.delete',N'assets.delete',N'Xóa thiết bị',N'Xóa hồ sơ tài sản chưa có liên kết');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'assets.update_status')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_assets.update_status',N'assets.update_status',N'Cập nhật trạng thái',N'Thay đổi trạng thái tài sản có lưu lý do');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'units.read')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_units.read',N'units.read',N'Xem cơ cấu đơn vị',N'Xem cây cơ cấu đơn vị');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'units.create')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_units.create',N'units.create',N'Thêm đơn vị',N'Tạo đơn vị mới trong cơ cấu');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'units.update')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_units.update',N'units.update',N'Sửa đơn vị',N'Sửa thông tin đơn vị');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'units.delete')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_units.delete',N'units.delete',N'Xóa đơn vị',N'Xóa đơn vị khi không có liên kết');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'rooms.read')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_rooms.read',N'rooms.read',N'Xem phòng',N'Xem danh sách và chi tiết phòng');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'rooms.create')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_rooms.create',N'rooms.create',N'Thêm phòng',N'Thêm phòng vật lý mới');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'rooms.update')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_rooms.update',N'rooms.update',N'Sửa phòng',N'Sửa thông tin phòng');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'rooms.delete')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_rooms.delete',N'rooms.delete',N'Xóa phòng',N'Xóa phòng khi chưa có thiết bị/lịch sử');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'transfers.read')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_transfers.read',N'transfers.read',N'Xem bàn giao',N'Xem danh sách phiếu bàn giao trong phạm vi');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'transfers.create')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_transfers.create',N'transfers.create',N'Tạo phiếu bàn giao',N'Lập phiếu bàn giao mới');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'transfers.update')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_transfers.update',N'transfers.update',N'Sửa phiếu bàn giao',N'Sửa phiếu bàn giao chờ xác nhận');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'transfers.delete')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_transfers.delete',N'transfers.delete',N'Xóa phiếu bàn giao',N'Xóa phiếu bàn giao chờ xác nhận');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'transfers.confirm')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_transfers.confirm',N'transfers.confirm',N'Xác nhận bàn giao',N'Xác nhận và cập nhật vị trí thiết bị');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'transfers.cancel')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_transfers.cancel',N'transfers.cancel',N'Hủy phiếu bàn giao',N'Hủy phiếu bàn giao đang chờ');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'tickets.read')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_tickets.read',N'tickets.read',N'Xem báo hỏng',N'Xem danh sách báo hỏng trong phạm vi');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'tickets.create')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_tickets.create',N'tickets.create',N'Gửi báo hỏng',N'Gửi yêu cầu báo hỏng sự cố');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'tickets.update')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_tickets.update',N'tickets.update',N'Sửa báo hỏng',N'Sửa nội dung báo hỏng mới gửi');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'tickets.delete')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_tickets.delete',N'tickets.delete',N'Xóa báo hỏng',N'Xóa báo hỏng chưa tiếp nhận');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'repairs.assign')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_repairs.assign',N'repairs.assign',N'Phân công sửa chữa',N'Phân công kỹ thuật viên xử lý báo hỏng');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'repairs.update')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_repairs.update',N'repairs.update',N'Cập nhật tiến độ',N'Kỹ thuật viên cập nhật tiến độ, kết quả');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'repairs.confirm')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_repairs.confirm',N'repairs.confirm',N'Xác nhận hoàn tất',N'Xác nhận kết quả sửa chữa và cập nhật tài sản');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'inventories.read')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_inventories.read',N'inventories.read',N'Xem kiểm kê',N'Xem đợt và kết quả kiểm kê trong phạm vi');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'inventories.create')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_inventories.create',N'inventories.create',N'Tạo đợt kiểm kê',N'Lập đợt kiểm kê theo phòng');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'inventories.update')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_inventories.update',N'inventories.update',N'Sửa đợt kiểm kê',N'Sửa thông tin đợt kiểm kê chưa chốt');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'inventories.delete')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_inventories.delete',N'inventories.delete',N'Xóa đợt kiểm kê',N'Xóa đợt kiểm kê chưa có ghi nhận');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'inventories.record')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_inventories.record',N'inventories.record',N'Ghi nhận kiểm kê',N'Ghi nhận thực tế kiểm kê từng thiết bị');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'inventories.finalize')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_inventories.finalize',N'inventories.finalize',N'Chốt kiểm kê',N'Xác nhận hoàn tất kiểm kê khi khớp chính xác');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'reports.read')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_reports.read',N'reports.read',N'Xem báo cáo',N'Xem thống kê và số liệu tổng hợp trong phạm vi');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'reports.export')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_reports.export',N'reports.export',N'Xuất báo cáo',N'Xuất CSV báo cáo tài sản và sửa chữa');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'users.read')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_users.read',N'users.read',N'Xem tài khoản',N'Xem danh sách người dùng hệ thống');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'users.create')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_users.create',N'users.create',N'Thêm tài khoản',N'Tạo tài khoản người dùng mới');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'users.update')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_users.update',N'users.update',N'Sửa tài khoản',N'Cập nhật thông tin tài khoản');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'users.disable')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_users.disable',N'users.disable',N'Khóa tài khoản',N'Khóa hoặc mở khóa tài khoản');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'users.delete')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_users.delete',N'users.delete',N'Xóa tài khoản',N'Xóa tài khoản người dùng');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'users.assign_role')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_users.assign_role',N'users.assign_role',N'Cấp vai trò',N'Gán vai trò và phạm vi cho tài khoản');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'roles.manage')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_roles.manage',N'roles.manage',N'Quản lý vai trò',N'Tạo, sửa vai trò và phân quyền');
  IF NOT EXISTS(SELECT 1 FROM dbo.Permissions WHERE code=N'permissions.manage')
    INSERT dbo.Permissions(id,code,name,description) VALUES(N'perm_permissions.manage',N'permissions.manage',N'Quản lý quyền',N'Cấu hình danh mục quyền hệ thống');
  IF NOT EXISTS(SELECT 1 FROM dbo.Roles WHERE code=N'admin')
    INSERT dbo.Roles(id,code,name,description) OUTPUT inserted.id INTO @NewRoles(id)
    VALUES(N'role_admin',N'admin',N'Quản trị viên',N'Quản trị hệ thống, tài khoản, vai trò và phân quyền');
  IF NOT EXISTS(SELECT 1 FROM dbo.Roles WHERE code=N'manager')
    INSERT dbo.Roles(id,code,name,description) OUTPUT inserted.id INTO @NewRoles(id)
    VALUES(N'role_manager',N'manager',N'Cán bộ quản lý toàn trường',N'Quản lý tài sản, đơn vị, phòng, luân chuyển, sửa chữa, kiểm kê và báo cáo toàn trường');
  IF NOT EXISTS(SELECT 1 FROM dbo.Roles WHERE code=N'faculty')
    INSERT dbo.Roles(id,code,name,description) OUTPUT inserted.id INTO @NewRoles(id)
    VALUES(N'role_faculty',N'faculty',N'Trưởng khoa',N'Xem toàn bộ tài sản của khoa và cây đơn vị trực thuộc; xem và xuất báo cáo');
  IF NOT EXISTS(SELECT 1 FROM dbo.Roles WHERE code=N'department')
    INSERT dbo.Roles(id,code,name,description) OUTPUT inserted.id INTO @NewRoles(id)
    VALUES(N'role_department',N'department',N'Cán bộ bộ môn',N'Quản lý tài sản trong phạm vi đơn vị được giao');
  IF NOT EXISTS(SELECT 1 FROM dbo.Roles WHERE code=N'inventory')
    INSERT dbo.Roles(id,code,name,description) OUTPUT inserted.id INTO @NewRoles(id)
    VALUES(N'role_inventory',N'inventory',N'Người kiểm kê khoa',N'Xem và lập đợt kiểm kê, ghi nhận và chốt theo quy định đối chiếu');
  IF NOT EXISTS(SELECT 1 FROM dbo.Roles WHERE code=N'lecturer')
    INSERT dbo.Roles(id,code,name,description) OUTPUT inserted.id INTO @NewRoles(id)
    VALUES(N'role_lecturer',N'lecturer',N'Giảng viên',N'Xem tài sản trong đơn vị, gửi và theo dõi báo hỏng, lập phiếu bàn giao');
  IF NOT EXISTS(SELECT 1 FROM dbo.Roles WHERE code=N'technician')
    INSERT dbo.Roles(id,code,name,description) OUTPUT inserted.id INTO @NewRoles(id)
    VALUES(N'role_technician',N'technician',N'Nhân viên kỹ thuật',N'Xem và cập nhật các công việc sửa chữa được phân công');
  DECLARE @Mapping TABLE(role_code varchar(40),permission_code varchar(80));
  INSERT @Mapping(role_code,permission_code) VALUES
    (N'admin',N'assets.read'),
    (N'admin',N'assets.create'),
    (N'admin',N'assets.update'),
    (N'admin',N'assets.delete'),
    (N'admin',N'assets.update_status'),
    (N'admin',N'units.read'),
    (N'admin',N'units.create'),
    (N'admin',N'units.update'),
    (N'admin',N'units.delete'),
    (N'admin',N'rooms.read'),
    (N'admin',N'rooms.create'),
    (N'admin',N'rooms.update'),
    (N'admin',N'rooms.delete'),
    (N'admin',N'transfers.read'),
    (N'admin',N'transfers.create'),
    (N'admin',N'transfers.update'),
    (N'admin',N'transfers.delete'),
    (N'admin',N'transfers.confirm'),
    (N'admin',N'transfers.cancel'),
    (N'admin',N'tickets.read'),
    (N'admin',N'tickets.create'),
    (N'admin',N'tickets.update'),
    (N'admin',N'tickets.delete'),
    (N'admin',N'repairs.assign'),
    (N'admin',N'repairs.update'),
    (N'admin',N'repairs.confirm'),
    (N'admin',N'inventories.read'),
    (N'admin',N'inventories.create'),
    (N'admin',N'inventories.update'),
    (N'admin',N'inventories.delete'),
    (N'admin',N'inventories.record'),
    (N'admin',N'inventories.finalize'),
    (N'admin',N'reports.read'),
    (N'admin',N'reports.export'),
    (N'admin',N'users.read'),
    (N'admin',N'users.create'),
    (N'admin',N'users.update'),
    (N'admin',N'users.disable'),
    (N'admin',N'users.delete'),
    (N'admin',N'users.assign_role'),
    (N'admin',N'roles.manage'),
    (N'admin',N'permissions.manage'),
    (N'manager',N'assets.read'),
    (N'manager',N'assets.create'),
    (N'manager',N'assets.update'),
    (N'manager',N'assets.delete'),
    (N'manager',N'assets.update_status'),
    (N'manager',N'units.read'),
    (N'manager',N'units.create'),
    (N'manager',N'units.update'),
    (N'manager',N'units.delete'),
    (N'manager',N'rooms.read'),
    (N'manager',N'rooms.create'),
    (N'manager',N'rooms.update'),
    (N'manager',N'rooms.delete'),
    (N'manager',N'transfers.read'),
    (N'manager',N'transfers.create'),
    (N'manager',N'transfers.update'),
    (N'manager',N'transfers.delete'),
    (N'manager',N'transfers.confirm'),
    (N'manager',N'transfers.cancel'),
    (N'manager',N'tickets.read'),
    (N'manager',N'tickets.create'),
    (N'manager',N'tickets.update'),
    (N'manager',N'tickets.delete'),
    (N'manager',N'repairs.assign'),
    (N'manager',N'repairs.update'),
    (N'manager',N'repairs.confirm'),
    (N'manager',N'inventories.read'),
    (N'manager',N'inventories.create'),
    (N'manager',N'inventories.update'),
    (N'manager',N'inventories.delete'),
    (N'manager',N'inventories.record'),
    (N'manager',N'inventories.finalize'),
    (N'manager',N'reports.read'),
    (N'manager',N'reports.export'),
    (N'manager',N'users.read'),
    (N'manager',N'users.create'),
    (N'manager',N'users.update'),
    (N'manager',N'users.disable'),
    (N'faculty',N'assets.read'),
    (N'faculty',N'units.read'),
    (N'faculty',N'rooms.read'),
    (N'faculty',N'transfers.read'),
    (N'faculty',N'tickets.read'),
    (N'faculty',N'inventories.read'),
    (N'faculty',N'reports.read'),
    (N'faculty',N'reports.export'),
    (N'department',N'assets.read'),
    (N'department',N'assets.create'),
    (N'department',N'assets.update'),
    (N'department',N'assets.delete'),
    (N'department',N'assets.update_status'),
    (N'department',N'units.read'),
    (N'department',N'rooms.read'),
    (N'department',N'transfers.read'),
    (N'department',N'transfers.create'),
    (N'department',N'transfers.update'),
    (N'department',N'transfers.delete'),
    (N'department',N'transfers.confirm'),
    (N'department',N'transfers.cancel'),
    (N'department',N'tickets.read'),
    (N'department',N'tickets.create'),
    (N'department',N'tickets.update'),
    (N'department',N'tickets.delete'),
    (N'department',N'reports.read'),
    (N'department',N'reports.export'),
    (N'inventory',N'assets.read'),
    (N'inventory',N'rooms.read'),
    (N'inventory',N'inventories.read'),
    (N'inventory',N'inventories.create'),
    (N'inventory',N'inventories.update'),
    (N'inventory',N'inventories.delete'),
    (N'inventory',N'inventories.record'),
    (N'inventory',N'inventories.finalize'),
    (N'lecturer',N'assets.read'),
    (N'lecturer',N'rooms.read'),
    (N'lecturer',N'transfers.read'),
    (N'lecturer',N'transfers.create'),
    (N'lecturer',N'transfers.update'),
    (N'lecturer',N'transfers.delete'),
    (N'lecturer',N'tickets.read'),
    (N'lecturer',N'tickets.create'),
    (N'lecturer',N'tickets.update'),
    (N'lecturer',N'tickets.delete'),
    (N'technician',N'tickets.read'),
    (N'technician',N'repairs.update');
  INSERT dbo.RolePermissions(role_id,permission_id)
  SELECT r.id,p.id FROM @Mapping m
  JOIN dbo.Roles r ON r.code=m.role_code
  JOIN @NewRoles nr ON nr.id=r.id
  JOIN dbo.Permissions p ON p.code=m.permission_code
  WHERE NOT EXISTS(SELECT 1 FROM dbo.RolePermissions rp WHERE rp.role_id=r.id AND rp.permission_id=p.id);
  IF NOT EXISTS(SELECT 1 FROM dbo.Units WHERE id=N'TRUONG')
    INSERT dbo.Units(id,name,type,parent_id) VALUES(N'TRUONG',N'Trường Đại học',N'school',NULL);
  IF NOT EXISTS(SELECT 1 FROM dbo.Units WHERE id=N'CNTT')
    INSERT dbo.Units(id,name,type,parent_id) VALUES(N'CNTT',N'Khoa Công nghệ thông tin',N'faculty',N'TRUONG');
  IF NOT EXISTS(SELECT 1 FROM dbo.Units WHERE id=N'CNPM')
    INSERT dbo.Units(id,name,type,parent_id) VALUES(N'CNPM',N'Bộ môn Công nghệ phần mềm',N'department',N'CNTT');
  IF NOT EXISTS(SELECT 1 FROM dbo.Units WHERE id=N'HTTT')
    INSERT dbo.Units(id,name,type,parent_id) VALUES(N'HTTT',N'Bộ môn Hệ thống thông tin',N'department',N'CNTT');
  IF NOT EXISTS(SELECT 1 FROM dbo.Units WHERE id=N'TTTH')
    INSERT dbo.Units(id,name,type,parent_id) VALUES(N'TTTH',N'Trung tâm thực hành CNTT',N'center',N'CNTT');
  IF NOT EXISTS(SELECT 1 FROM dbo.Units WHERE id=N'KT')
    INSERT dbo.Units(id,name,type,parent_id) VALUES(N'KT',N'Khoa Kinh tế',N'faculty',N'TRUONG');
  IF NOT EXISTS(SELECT 1 FROM dbo.Units WHERE id=N'QTKD')
    INSERT dbo.Units(id,name,type,parent_id) VALUES(N'QTKD',N'Bộ môn Quản trị kinh doanh',N'department',N'KT');
  IF NOT EXISTS(SELECT 1 FROM dbo.Units WHERE id=N'HC')
    INSERT dbo.Units(id,name,type,parent_id) VALUES(N'HC',N'Phòng Tổ chức Hành chính',N'office',N'TRUONG');
  IF NOT EXISTS(SELECT 1 FROM dbo.Units WHERE id=N'TV')
    INSERT dbo.Units(id,name,type,parent_id) VALUES(N'TV',N'Trung tâm Thông tin Thư viện',N'center',N'TRUONG');
  COMMIT TRANSACTION;
  PRINT N'Da nap danh muc. Khong tao tai khoan/mat khau mac dinh.';
END TRY
BEGIN CATCH
  IF XACT_STATE()<>0 ROLLBACK TRANSACTION;
  THROW;
END CATCH;
GO
SELECT code,name FROM dbo.Roles ORDER BY code;
SELECT COUNT(*) AS permission_count FROM dbo.Permissions;
SELECT COUNT(*) AS role_permission_count FROM dbo.RolePermissions;
GO
