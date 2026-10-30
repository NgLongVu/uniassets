-- UniAssets / SQL Server 2016+. Chay sau 00_create_database.sql.
-- Giu ten bang gan voi backend SQLite hien tai; khong phai migration tu SQLite.
-- Chi tao bo bang moi. Neu co bang trung ten, dung lai, khong DROP du lieu.
USE [UniAssets];
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET ARITHABORT ON;
SET NUMERIC_ROUNDABORT OFF;

BEGIN TRY
  BEGIN TRANSACTION;
  IF EXISTS (
    SELECT 1 FROM sys.tables t JOIN sys.schemas s ON t.schema_id=s.schema_id
    WHERE s.name=N'dbo' AND t.name IN (
      N'Units',N'Users',N'Roles',N'Permissions',N'RolePermissions',N'UserRoleAssignments',
      N'Sessions',N'AuditLogs',N'Rooms',N'Assets',N'AssetHistory',N'Transfers',
      N'Tickets',N'Inventories',N'InventoryItems',N'InventoryAudits')
  ) THROW 51000, N'Da co bang UniAssets trong database. Khong tao de len; hay kiem tra truoc.', 1;

  -- 1. Don vi to chuc. Khac voi phong hoc / phong may vat ly.
  CREATE TABLE dbo.Units (
    id nvarchar(64) NOT NULL CONSTRAINT PK_Units PRIMARY KEY,
    name nvarchar(200) NOT NULL,
    type varchar(20) NOT NULL,
    parent_id nvarchar(64) NULL,
    active bit NOT NULL CONSTRAINT DF_Units_active DEFAULT 1,
    CONSTRAINT FK_Units_Parent FOREIGN KEY(parent_id) REFERENCES dbo.Units(id),
    CONSTRAINT CK_Units_Type CHECK(type IN ('school','faculty','department','center','office','group')),
    CONSTRAINT CK_Units_Parent CHECK(parent_id IS NULL OR parent_id<>id),
    CONSTRAINT CK_Units_Root CHECK((type='school' AND parent_id IS NULL) OR (type<>'school' AND parent_id IS NOT NULL)),
    CONSTRAINT CK_Units_Name CHECK(LEN(LTRIM(RTRIM(name)))>0)
  );

  -- 2. Tai khoan. Chi luu hash; KHONG co cot initial_password / mat khau goc.
  CREATE TABLE dbo.Users (
    id nvarchar(64) NOT NULL CONSTRAINT PK_Users PRIMARY KEY,
    full_name nvarchar(150) NOT NULL,
    email nvarchar(254) COLLATE Latin1_General_100_CI_AS NOT NULL,
    password_hash varchar(512) NOT NULL,
    status varchar(12) NOT NULL CONSTRAINT DF_Users_status DEFAULT 'active',
    must_change_password bit NOT NULL CONSTRAINT DF_Users_change_password DEFAULT 0,
    created_at datetime2(3) NOT NULL CONSTRAINT DF_Users_created DEFAULT SYSUTCDATETIME(),
    updated_at datetime2(3) NOT NULL CONSTRAINT DF_Users_updated DEFAULT SYSUTCDATETIME(),
    CONSTRAINT UQ_Users_Email UNIQUE(email),
    CONSTRAINT CK_Users_Status CHECK(status IN ('active','disabled')),
    CONSTRAINT CK_Users_Name CHECK(LEN(LTRIM(RTRIM(full_name)))>0),
    CONSTRAINT CK_Users_Email CHECK(LEN(email)>3 AND email=LTRIM(RTRIM(email)) AND CHARINDEX('@',email)>1),
    CONSTRAINT CK_Users_Hash CHECK(LEN(password_hash)>=32)
  );

  -- 3-5. Vai tro va quyen: mot vai tro co nhieu quyen.
  CREATE TABLE dbo.Roles (
    id nvarchar(64) NOT NULL CONSTRAINT PK_Roles PRIMARY KEY,
    code varchar(40) NOT NULL CONSTRAINT UQ_Roles_Code UNIQUE,
    name nvarchar(150) NOT NULL,
    description nvarchar(500) NULL
  );
  CREATE TABLE dbo.Permissions (
    id nvarchar(100) NOT NULL CONSTRAINT PK_Permissions PRIMARY KEY,
    code varchar(80) NOT NULL CONSTRAINT UQ_Permissions_Code UNIQUE,
    name nvarchar(150) NOT NULL,
    description nvarchar(500) NULL
  );
  CREATE TABLE dbo.RolePermissions (
    role_id nvarchar(64) NOT NULL,
    permission_id nvarchar(100) NOT NULL,
    CONSTRAINT PK_RolePermissions PRIMARY KEY(role_id,permission_id),
    CONSTRAINT FK_RolePermissions_Role FOREIGN KEY(role_id) REFERENCES dbo.Roles(id),
    CONSTRAINT FK_RolePermissions_Permission FOREIGN KEY(permission_id) REFERENCES dbo.Permissions(id)
  );

  -- 6. Vai tro va pham vi phai gan tren cung mot ban ghi cap quyen.
  -- all: toan truong, unit_id=NULL; self: dung don vi; subtree: don vi va cac don vi con.
  -- self o day KHONG co nghia la "yeu cau cua chinh toi"; quyen tren ban ghi con do API kiem tra.
  CREATE TABLE dbo.UserRoleAssignments (
    id nvarchar(64) NOT NULL CONSTRAINT PK_UserRoleAssignments PRIMARY KEY,
    user_id nvarchar(64) NOT NULL,
    role_id nvarchar(64) NOT NULL,
    unit_id nvarchar(64) NULL,
    scope_type varchar(12) NOT NULL,
    created_at datetime2(3) NOT NULL CONSTRAINT DF_Assignments_created DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Assignments_User FOREIGN KEY(user_id) REFERENCES dbo.Users(id),
    CONSTRAINT FK_Assignments_Role FOREIGN KEY(role_id) REFERENCES dbo.Roles(id),
    CONSTRAINT FK_Assignments_Unit FOREIGN KEY(unit_id) REFERENCES dbo.Units(id),
    CONSTRAINT CK_Assignments_Scope CHECK(
      (scope_type='all' AND unit_id IS NULL) OR
      (scope_type IN ('self','subtree') AND unit_id IS NOT NULL)),
    CONSTRAINT UQ_Assignments_Grant UNIQUE(user_id,role_id,scope_type,unit_id)
  );

  -- 7. Phien dang nhap. Token goc khong duoc luu trong database.
  CREATE TABLE dbo.Sessions (
    id nvarchar(64) NOT NULL CONSTRAINT PK_Sessions PRIMARY KEY,
    user_id nvarchar(64) NOT NULL,
    token_hash varchar(128) NOT NULL CONSTRAINT UQ_Sessions_Token UNIQUE,
    expires_at datetime2(3) NOT NULL,
    revoked_at datetime2(3) NULL,
    created_at datetime2(3) NOT NULL CONSTRAINT DF_Sessions_created DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Sessions_User FOREIGN KEY(user_id) REFERENCES dbo.Users(id),
    CONSTRAINT CK_Sessions_Expiry CHECK(expires_at>created_at)
  );

  -- 8. Nhat ky he thong. Giu lich su; khong cascade delete.
  CREATE TABLE dbo.AuditLogs (
    id nvarchar(64) NOT NULL CONSTRAINT PK_AuditLogs PRIMARY KEY,
    user_id nvarchar(64) NULL,
    action varchar(80) NOT NULL,
    target_type varchar(50) NOT NULL,
    target_id nvarchar(100) NULL,
    details nvarchar(max) NULL,
    ip_address varchar(45) NULL,
    created_at datetime2(3) NOT NULL CONSTRAINT DF_AuditLogs_created DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_AuditLogs_User FOREIGN KEY(user_id) REFERENCES dbo.Users(id),
    CONSTRAINT CK_AuditLogs_Json CHECK(details IS NULL OR ISJSON(details)=1)
  );

  -- 9. Phong vat ly. unit_id la don vi phu trach phong.
  CREATE TABLE dbo.Rooms (
    id nvarchar(64) NOT NULL CONSTRAINT PK_Rooms PRIMARY KEY,
    name nvarchar(150) NOT NULL,
    building nvarchar(100) NOT NULL,
    type nvarchar(80) NOT NULL,
    capacity int NOT NULL CONSTRAINT DF_Rooms_capacity DEFAULT 40,
    unit_id nvarchar(64) NOT NULL,
    active bit NOT NULL CONSTRAINT DF_Rooms_active DEFAULT 1,
    CONSTRAINT FK_Rooms_Unit FOREIGN KEY(unit_id) REFERENCES dbo.Units(id),
    CONSTRAINT CK_Rooms_Capacity CHECK(capacity>0),
    CONSTRAINT CK_Rooms_Name CHECK(LEN(LTRIM(RTRIM(name)))>0)
  );

  -- 10. Moi dong la mot thiet bi rieng. unit_id DOC LAP voi Rooms.unit_id.
  CREATE TABLE dbo.Assets (
    id nvarchar(64) NOT NULL CONSTRAINT PK_Assets PRIMARY KEY,
    name nvarchar(200) NOT NULL,
    category nvarchar(100) NOT NULL,
    room_id nvarchar(64) NULL,
    unit_id nvarchar(64) NOT NULL,
    status varchar(12) NOT NULL CONSTRAINT DF_Assets_status DEFAULT 'good',
    price decimal(18,2) NOT NULL CONSTRAINT DF_Assets_price DEFAULT 0,
    bought date NULL,
    warranty date NULL,
    note nvarchar(2000) NULL,
    created_at datetime2(3) NOT NULL CONSTRAINT DF_Assets_created DEFAULT SYSUTCDATETIME(),
    updated_at datetime2(3) NOT NULL CONSTRAINT DF_Assets_updated DEFAULT SYSUTCDATETIME(),
    row_version rowversion,
    CONSTRAINT FK_Assets_Room FOREIGN KEY(room_id) REFERENCES dbo.Rooms(id),
    CONSTRAINT FK_Assets_Unit FOREIGN KEY(unit_id) REFERENCES dbo.Units(id),
    CONSTRAINT CK_Assets_Status CHECK(status IN ('good','broken','repair','stopped')),
    CONSTRAINT CK_Assets_Price CHECK(price>=0),
    CONSTRAINT CK_Assets_Dates CHECK(bought IS NULL OR warranty IS NULL OR warranty>=bought),
    CONSTRAINT CK_Assets_Name CHECK(LEN(LTRIM(RTRIM(name)))>0)
  );

  -- 11. Lich su cua tung thiet bi.
  CREATE TABLE dbo.AssetHistory (
    id nvarchar(64) NOT NULL CONSTRAINT PK_AssetHistory PRIMARY KEY,
    asset_id nvarchar(64) NOT NULL,
    action nvarchar(2000) NOT NULL,
    performed_by nvarchar(150) NULL,
    performed_by_id nvarchar(64) NULL,
    created_at datetime2(3) NOT NULL CONSTRAINT DF_AssetHistory_created DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_AssetHistory_Asset FOREIGN KEY(asset_id) REFERENCES dbo.Assets(id),
    CONSTRAINT FK_AssetHistory_User FOREIGN KEY(performed_by_id) REFERENCES dbo.Users(id)
  );

  -- 12. Mot phieu/mot thiet bi theo demo hien tai. Phong va don vi nhan rieng biet.
  CREATE TABLE dbo.Transfers (
    id nvarchar(64) NOT NULL CONSTRAINT PK_Transfers PRIMARY KEY,
    asset_id nvarchar(64) NOT NULL,
    from_room nvarchar(64) NULL,
    to_room nvarchar(64) NOT NULL,
    from_unit nvarchar(64) NOT NULL,
    to_unit nvarchar(64) NOT NULL,
    receiver nvarchar(150) NOT NULL,
    reason nvarchar(2000) NOT NULL,
    status varchar(12) NOT NULL CONSTRAINT DF_Transfers_status DEFAULT 'pending',
    creator_id nvarchar(64) NULL,
    creator_role varchar(40) NULL,
    creator_scope nvarchar(64) NULL,
    confirmed_by nvarchar(150) NULL,
    confirmed_by_id nvarchar(64) NULL,
    confirmed_at datetime2(3) NULL,
    created_at datetime2(3) NOT NULL CONSTRAINT DF_Transfers_created DEFAULT SYSUTCDATETIME(),
    updated_at datetime2(3) NOT NULL CONSTRAINT DF_Transfers_updated DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Transfers_Asset FOREIGN KEY(asset_id) REFERENCES dbo.Assets(id),
    CONSTRAINT FK_Transfers_FromRoom FOREIGN KEY(from_room) REFERENCES dbo.Rooms(id),
    CONSTRAINT FK_Transfers_ToRoom FOREIGN KEY(to_room) REFERENCES dbo.Rooms(id),
    CONSTRAINT FK_Transfers_FromUnit FOREIGN KEY(from_unit) REFERENCES dbo.Units(id),
    CONSTRAINT FK_Transfers_ToUnit FOREIGN KEY(to_unit) REFERENCES dbo.Units(id),
    CONSTRAINT FK_Transfers_Creator FOREIGN KEY(creator_id) REFERENCES dbo.Users(id),
    CONSTRAINT FK_Transfers_Scope FOREIGN KEY(creator_scope) REFERENCES dbo.Units(id),
    CONSTRAINT FK_Transfers_Confirmer FOREIGN KEY(confirmed_by_id) REFERENCES dbo.Users(id),
    CONSTRAINT CK_Transfers_Status CHECK(status IN ('pending','confirmed','cancelled')),
    CONSTRAINT CK_Transfers_Move CHECK(from_room IS NULL OR from_room<>to_room OR from_unit<>to_unit),
    CONSTRAINT CK_Transfers_Confirmed CHECK(status<>'confirmed' OR (confirmed_at IS NOT NULL AND confirmed_by_id IS NOT NULL))
  );

  -- 13. Bao hong va cong viec sua chua cung mot bang theo pham vi hien tai.
  CREATE TABLE dbo.Tickets (
    id nvarchar(64) NOT NULL CONSTRAINT PK_Tickets PRIMARY KEY,
    asset_id nvarchar(64) NULL,
    room_id nvarchar(64) NOT NULL,
    unit_id nvarchar(64) NOT NULL,
    description nvarchar(2000) NOT NULL,
    sender_name nvarchar(150) NOT NULL,
    sender_id nvarchar(64) NULL,
    owner_role varchar(40) NOT NULL,
    creator_scope nvarchar(64) NULL,
    status varchar(12) NOT NULL CONSTRAINT DF_Tickets_status DEFAULT 'new',
    tech_name nvarchar(150) NULL,
    tech_id nvarchar(64) NULL,
    cost decimal(18,2) NOT NULL CONSTRAINT DF_Tickets_cost DEFAULT 0,
    result nvarchar(2000) NULL,
    [date] date NOT NULL CONSTRAINT DF_Tickets_date DEFAULT CONVERT(date,SYSUTCDATETIME()),
    created_at datetime2(3) NOT NULL CONSTRAINT DF_Tickets_created DEFAULT SYSUTCDATETIME(),
    updated_at datetime2(3) NOT NULL CONSTRAINT DF_Tickets_updated DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Tickets_Asset FOREIGN KEY(asset_id) REFERENCES dbo.Assets(id),
    CONSTRAINT FK_Tickets_Room FOREIGN KEY(room_id) REFERENCES dbo.Rooms(id),
    CONSTRAINT FK_Tickets_Unit FOREIGN KEY(unit_id) REFERENCES dbo.Units(id),
    CONSTRAINT FK_Tickets_Sender FOREIGN KEY(sender_id) REFERENCES dbo.Users(id),
    CONSTRAINT FK_Tickets_Tech FOREIGN KEY(tech_id) REFERENCES dbo.Users(id),
    CONSTRAINT FK_Tickets_Scope FOREIGN KEY(creator_scope) REFERENCES dbo.Units(id),
    CONSTRAINT CK_Tickets_Status CHECK(status IN ('new','received','progress','waiting','done','rejected')),
    CONSTRAINT CK_Tickets_Cost CHECK(cost>=0),
    CONSTRAINT CK_Tickets_Assigned CHECK(status NOT IN ('received','progress','waiting') OR tech_id IS NOT NULL),
    CONSTRAINT CK_Tickets_Result CHECK(status NOT IN ('waiting','done','rejected') OR LEN(LTRIM(RTRIM(ISNULL(result,N''))))>0)
  );

  -- 14. Dot kiem ke theo phong va pham vi khoa/don vi.
  CREATE TABLE dbo.Inventories (
    id nvarchar(64) NOT NULL CONSTRAINT PK_Inventories PRIMARY KEY,
    name nvarchar(200) NOT NULL,
    room_id nvarchar(64) NOT NULL,
    unit_id nvarchar(64) NOT NULL,
    scope_unit nvarchar(64) NOT NULL,
    checker nvarchar(150) NOT NULL,
    checker_id nvarchar(64) NULL,
    done bit NOT NULL CONSTRAINT DF_Inventories_done DEFAULT 0,
    extras nvarchar(2000) NULL,
    confirmed_by nvarchar(150) NULL,
    confirmed_by_id nvarchar(64) NULL,
    confirmed_at datetime2(3) NULL,
    created_at datetime2(3) NOT NULL CONSTRAINT DF_Inventories_created DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_Inventories_Room FOREIGN KEY(room_id) REFERENCES dbo.Rooms(id),
    CONSTRAINT FK_Inventories_Unit FOREIGN KEY(unit_id) REFERENCES dbo.Units(id),
    CONSTRAINT FK_Inventories_Scope FOREIGN KEY(scope_unit) REFERENCES dbo.Units(id),
    CONSTRAINT FK_Inventories_Checker FOREIGN KEY(checker_id) REFERENCES dbo.Users(id),
    CONSTRAINT FK_Inventories_Confirmer FOREIGN KEY(confirmed_by_id) REFERENCES dbo.Users(id),
    CONSTRAINT CK_Inventories_Final CHECK(done=0 OR (
      confirmed_at IS NOT NULL AND confirmed_by_id IS NOT NULL AND LEN(LTRIM(RTRIM(ISNULL(extras,N''))))=0))
  );

  -- 15. Snapshot tai san luc lap dot + ket qua thuc te.
  CREATE TABLE dbo.InventoryItems (
    id nvarchar(64) NOT NULL CONSTRAINT PK_InventoryItems PRIMARY KEY,
    inventory_id nvarchar(64) NOT NULL,
    asset_id nvarchar(64) NOT NULL,
    name nvarchar(200) NOT NULL,
    unit_id nvarchar(64) NOT NULL,
    expected_status varchar(12) NOT NULL,
    result varchar(12) NULL,
    actual_status varchar(12) NULL,
    observed_room nvarchar(64) NULL,
    note nvarchar(2000) NULL,
    evidence nvarchar(1000) NULL,
    CONSTRAINT UQ_InventoryItems_Asset UNIQUE(inventory_id,asset_id),
    CONSTRAINT FK_InventoryItems_Inventory FOREIGN KEY(inventory_id) REFERENCES dbo.Inventories(id),
    CONSTRAINT FK_InventoryItems_Asset FOREIGN KEY(asset_id) REFERENCES dbo.Assets(id),
    CONSTRAINT FK_InventoryItems_Unit FOREIGN KEY(unit_id) REFERENCES dbo.Units(id),
    CONSTRAINT FK_InventoryItems_Room FOREIGN KEY(observed_room) REFERENCES dbo.Rooms(id),
    CONSTRAINT CK_InventoryItems_Expected CHECK(expected_status IN ('good','broken','repair','stopped')),
    CONSTRAINT CK_InventoryItems_Result CHECK(result IS NULL OR result IN ('present','missing','wrong','broken')),
    CONSTRAINT CK_InventoryItems_Actual CHECK(actual_status IS NULL OR actual_status IN ('good','broken','repair','stopped')),
    CONSTRAINT CK_InventoryItems_Evidence CHECK(result IS NULL OR (
      LEN(LTRIM(RTRIM(ISNULL(note,N''))))>0 AND LEN(LTRIM(RTRIM(ISNULL(evidence,N''))))>0)),
    CONSTRAINT CK_InventoryItems_Observation CHECK(result IS NULL OR result='missing' OR (actual_status IS NOT NULL AND observed_room IS NOT NULL)),
    CONSTRAINT CK_InventoryItems_Broken CHECK(result IS NULL OR result<>'broken' OR actual_status='broken')
  );

  -- 16. Moi lan ghi nhan giu nguyen snapshot JSON de khong mat ket qua cu.
  CREATE TABLE dbo.InventoryAudits (
    id nvarchar(64) NOT NULL CONSTRAINT PK_InventoryAudits PRIMARY KEY,
    inventory_id nvarchar(64) NOT NULL,
    performed_by nvarchar(150) NOT NULL,
    performed_by_id nvarchar(64) NULL,
    scope_unit nvarchar(64) NOT NULL,
    summary nvarchar(2000) NOT NULL,
    items_json nvarchar(max) NOT NULL,
    extras nvarchar(2000) NULL,
    created_at datetime2(3) NOT NULL CONSTRAINT DF_InventoryAudits_created DEFAULT SYSUTCDATETIME(),
    CONSTRAINT FK_InventoryAudits_Inventory FOREIGN KEY(inventory_id) REFERENCES dbo.Inventories(id),
    CONSTRAINT FK_InventoryAudits_User FOREIGN KEY(performed_by_id) REFERENCES dbo.Users(id),
    CONSTRAINT FK_InventoryAudits_Scope FOREIGN KEY(scope_unit) REFERENCES dbo.Units(id),
    CONSTRAINT CK_InventoryAudits_Json CHECK(ISJSON(items_json)=1)
  );

  CREATE INDEX IX_Units_Parent ON dbo.Units(parent_id);
  CREATE UNIQUE INDEX UX_Units_OneSchool ON dbo.Units(type) WHERE type='school';
  CREATE INDEX IX_Rooms_Unit ON dbo.Rooms(unit_id);
  CREATE INDEX IX_Assets_UnitRoomStatus ON dbo.Assets(unit_id,room_id,status);
  CREATE INDEX IX_Assets_Room ON dbo.Assets(room_id);
  CREATE INDEX IX_Assignments_User ON dbo.UserRoleAssignments(user_id) INCLUDE(role_id,unit_id,scope_type);
  CREATE INDEX IX_Sessions_UserExpiry ON dbo.Sessions(user_id,expires_at) INCLUDE(revoked_at);
  CREATE INDEX IX_AuditLogs_Time ON dbo.AuditLogs(created_at,user_id);
  CREATE INDEX IX_AssetHistory_AssetTime ON dbo.AssetHistory(asset_id,created_at);
  CREATE INDEX IX_Transfers_UnitStatus ON dbo.Transfers(from_unit,status);
  CREATE UNIQUE INDEX UX_Transfers_OnePending ON dbo.Transfers(asset_id) WHERE status='pending';
  CREATE INDEX IX_Tickets_UnitStatus ON dbo.Tickets(unit_id,status);
  CREATE INDEX IX_Tickets_TechStatus ON dbo.Tickets(tech_id,status);
  CREATE INDEX IX_Tickets_Asset ON dbo.Tickets(asset_id);
  CREATE INDEX IX_Inventories_ScopeRoom ON dbo.Inventories(scope_unit,room_id,done);
  CREATE INDEX IX_InventoryAudits_InventoryTime ON dbo.InventoryAudits(inventory_id,created_at);

  COMMIT TRANSACTION;
  PRINT N'Da tao 16 bang UniAssets, khoa ngoai, CHECK va index.';
END TRY
BEGIN CATCH
  IF XACT_STATE()<>0 ROLLBACK TRANSACTION;
  THROW;
END CATCH;
GO
