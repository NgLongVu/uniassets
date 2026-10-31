SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;
SET XACT_ABORT ON;
IF UNICODE(N'Đ') <> 272 THROW 51010,'Doc file UTF-8 bang sqlcmd -f 65001.',1;
IF DB_NAME() <> N'UniAssets' AND NOT (DB_NAME() LIKE N'uniassets_test[_]%' AND LEN(DB_NAME())=47)
    THROW 51010,'Chi dung DB local hoac DB kiem thu.',1;
IF DB_NAME()=N'UniAssets' AND CONVERT(int,SERVERPROPERTY('IsLocalDB'))<>1
    THROW 51010,'UniAssets phai la LocalDB.',1;
BEGIN TRANSACTION;
DECLARE @lock int;
EXEC @lock=sys.sp_getapplock @Resource=N'UniAssets:operations',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=15000;
IF @lock<0 THROW 51010,'Khong lay duoc khoa.',1;
DECLARE @before nvarchar(max)=(SELECT Id,FullName FROM dbo.AspNetUsers WHERE FullName LIKE N'%dùng thử%' FOR JSON PATH);
UPDATE dbo.AspNetUsers SET FullName=REPLACE(FullName,N' dùng thử',N''),ConcurrencyStamp=CONVERT(nvarchar(36),NEWID())
WHERE Email LIKE '%.demo@uniassets.local' AND FullName LIKE N'% dùng thử%';
UPDATE dbo.Units SET Name=REPLACE(Name,N' (kiểm thử)',N''),Version=NEWID()
WHERE Id IN('KHOA_DEMO','BM_DEMO','WEB_CNPM','WEB_MMT','WEB_THIETBI','WEB_KT','WEB_COKHI') AND Name LIKE N'% (kiểm thử)';
UPDATE dbo.Rooms SET Name=REPLACE(Name,N' (kiểm thử)',N''),Version=NEWID(),UpdatedAt=SYSUTCDATETIME()
WHERE Code LIKE 'WEB-%' AND Name LIKE N'% (kiểm thử)';
UPDATE dbo.Inventories SET Name=REPLACE(Name,N'[KIỂM THỬ WEB] ',N''),Version=NEWID(),UpdatedAt=SYSUTCDATETIME()
WHERE LEFT(Name,LEN(N'[KIỂM THỬ WEB] '))=N'[KIỂM THỬ WEB] ';
DECLARE @names TABLE(Code varchar(20),Name nvarchar(200));
INSERT @names VALUES('WEB-TN-001',N'Máy tính để bàn Dell 061'),('WEB-TN-002',N'Laptop Lenovo 062'),('WEB-TN-003',N'Máy chiếu Epson 063'),('WEB-TN-004',N'Máy in HP 064'),('WEB-TN-005',N'Màn hình Samsung 065'),('WEB-TN-006',N'Bộ chuyển mạch Cisco 066');
-- These six intake assets are unplaced and have no inventory snapshots in this dataset.
IF EXISTS(SELECT 1 FROM dbo.InventoryItems i JOIN dbo.Assets a ON a.Id=i.AssetId JOIN @names n ON n.Code=a.Code WHERE a.Name LIKE N'Thiết bị tiếp nhận mô phỏng %')
    THROW 51010,'Tai san da kiem ke; can doi ten qua luong nghiep vu.',1;
UPDATE a SET Name=n.Name,Version=NEWID(),UpdatedAt=SYSUTCDATETIME()
FROM dbo.Assets a JOIN @names n ON n.Code=a.Code WHERE a.Name LIKE N'Thiết bị tiếp nhận mô phỏng %';
UPDATE dbo.RepairTickets SET Description=REPLACE(Description,N'[KIỂM THỬ WEB] ',N''),Version=NEWID(),UpdatedAt=SYSUTCDATETIME()
WHERE LEFT(Description,LEN(N'[KIỂM THỬ WEB] '))=N'[KIỂM THỬ WEB] ';
UPDATE t SET Reason=REPLACE(t.Reason,N'[KIỂM THỬ WEB] ',N''),Version=NEWID(),UpdatedAt=SYSUTCDATETIME()
FROM dbo.Transfers t JOIN dbo.Assets a ON a.Id=t.AssetId WHERE a.Code LIKE 'WEB-%' AND LEFT(t.Reason,LEN(N'[KIỂM THỬ WEB] '))=N'[KIỂM THỬ WEB] ';
-- Keep original source documents, audit details, notes identifying synthetic data, login emails and passwords.
IF @before<>N'[]' AND @before IS NOT NULL
    INSERT dbo.AuditEntries(Id,ActorId,EntityType,EntityId,Action,Detail,CreatedAt)
    VALUES(NEWID(),N'local-maintenance',N'Maintenance',N'uniassets-web-test-v2',N'normalize_display_names',@before,SYSUTCDATETIME());
COMMIT;
