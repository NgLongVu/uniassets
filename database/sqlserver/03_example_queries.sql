-- Truy van chi doc. Chay sau 01 va 02.
USE [UniAssets];
GO
-- A. Kiem tra 16 bang, khoa ngoai va danh muc da tao.
SELECT s.name AS schema_name,t.name AS table_name
FROM sys.tables t JOIN sys.schemas s ON s.schema_id=t.schema_id
WHERE s.name=N'dbo' ORDER BY t.name;
SELECT name AS foreign_key FROM sys.foreign_keys ORDER BY name;
GO

-- B. Vi du cau truc: khoa CNTT + cac bo mon, trung tam truc thuoc.
-- DAY CHI LA TRUY VAN NGHIEP VU cho nguoi quan tri trong SSMS.
-- API thuc te phai dung danh tinh da xac thuc nhu vi du C, khong tin @Faculty tu frontend.
DECLARE @Faculty nvarchar(64)=N'CNTT';
DECLARE @Room nvarchar(64)=NULL; -- N'B201' de loc theo phong, NULL de xem tat ca.
;WITH FacultyTree AS (
  SELECT id,parent_id,name FROM dbo.Units WHERE id=@Faculty
  UNION ALL
  SELECT u.id,u.parent_id,u.name FROM dbo.Units u JOIN FacultyTree f ON u.parent_id=f.id
)
SELECT a.id,a.name,a.category,u.name AS managing_unit,a.room_id,r.name AS room_name,a.status,a.price
FROM dbo.Assets a
JOIN FacultyTree f ON f.id=a.unit_id
JOIN dbo.Units u ON u.id=a.unit_id
LEFT JOIN dbo.Rooms r ON r.id=a.room_id
WHERE @Room IS NULL OR a.room_id=@Room
ORDER BY u.name,a.id
OPTION(MAXRECURSION 100);
GO

-- C. Mau ap dung QUYEN + PHAM VI tren cung lan cap vai tro.
-- @AuthenticatedUserId PHẢI lay tu phien dang nhap da xac thuc, khong nhan ID tuy y tu nguoi dung.
-- Thay ID mau bang ID tai khoan that sau khi tao tai khoan qua backend.
DECLARE @AuthenticatedUserId nvarchar(64)=N'ID_TAI_KHOAN_DA_XAC_THUC';
DECLARE @Room nvarchar(64)=NULL;
DECLARE @OnlyUnplaced bit=0;
;WITH Grants AS (
  SELECT g.id,g.unit_id,g.scope_type
  FROM dbo.UserRoleAssignments g
  JOIN dbo.Users usr ON usr.id=g.user_id AND usr.status='active'
  JOIN dbo.RolePermissions rp ON rp.role_id=g.role_id
  JOIN dbo.Permissions p ON p.id=rp.permission_id AND p.code='assets.read'
  WHERE g.user_id=@AuthenticatedUserId
), AllowedUnits AS (
  SELECT g.id AS grant_id,u.id AS unit_id,CONVERT(bit,CASE WHEN g.scope_type='subtree' THEN 1 ELSE 0 END) AS expand_tree
  FROM Grants g JOIN dbo.Units u ON g.scope_type='all' OR u.id=g.unit_id
  UNION ALL
  SELECT a.grant_id,u.id,a.expand_tree
  FROM AllowedUnits a JOIN dbo.Units u ON u.parent_id=a.unit_id
  WHERE a.expand_tree=1
)
SELECT a.id,a.name,a.unit_id,u.name AS managing_unit,a.room_id,r.name AS room_name,a.status
FROM dbo.Assets a
JOIN dbo.Units u ON u.id=a.unit_id
LEFT JOIN dbo.Rooms r ON r.id=a.room_id
WHERE EXISTS(SELECT 1 FROM AllowedUnits au WHERE au.unit_id=a.unit_id)
  AND (@Room IS NULL OR a.room_id=@Room)
  AND (@OnlyUnplaced=0 OR a.room_id IS NULL)
ORDER BY a.id
OPTION(MAXRECURSION 100);
GO

-- D. Chi tiet cac quyen trong tung lan cap vai tro; khong ket hop cheo pham vi.
SELECT usr.email,r.code AS role_code,p.code AS permission_code,g.scope_type,g.unit_id,u.name AS unit_name
FROM dbo.Users usr
JOIN dbo.UserRoleAssignments g ON g.user_id=usr.id
JOIN dbo.Roles r ON r.id=g.role_id
JOIN dbo.RolePermissions rp ON rp.role_id=r.id
JOIN dbo.Permissions p ON p.id=rp.permission_id
LEFT JOIN dbo.Units u ON u.id=g.unit_id
WHERE usr.status='active'
ORDER BY usr.email,r.code,p.code;
GO

-- E. Phat hien cac dong kiem ke chua du / chua khop. Chi chan doan; KHONG tu chot dot.
SELECT i.id AS inventory_id,x.asset_id,x.result,x.actual_status,a.status AS current_status,
       x.observed_room,a.room_id AS current_room,x.unit_id AS snapshot_unit,a.unit_id AS current_unit
FROM dbo.Inventories i
JOIN dbo.InventoryItems x ON x.inventory_id=i.id
JOIN dbo.Assets a ON a.id=x.asset_id
WHERE i.done=0 AND (
  x.result IS NULL OR x.result NOT IN ('present','broken') OR
  x.actual_status IS NULL OR x.actual_status<>a.status OR
  x.observed_room IS NULL OR x.observed_room<>i.room_id OR
  a.room_id IS NULL OR a.room_id<>i.room_id OR x.unit_id<>a.unit_id OR
  LEN(LTRIM(RTRIM(ISNULL(x.note,N''))))=0 OR LEN(LTRIM(RTRIM(ISNULL(x.evidence,N''))))=0
);
GO
