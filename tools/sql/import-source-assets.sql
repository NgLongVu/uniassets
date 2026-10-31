SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;
SET XACT_ABORT ON;
IF UNICODE(N'Đ')<>272 THROW 51010,'Dung UTF-8 sqlcmd -f 65001.',1;
IF DB_NAME()<>N'UniAssets' AND NOT(DB_NAME() LIKE N'uniassets_test[_]%' AND LEN(DB_NAME())=47) THROW 51010,'Chi dung DB local hoac kiem thu.',1;
IF DB_NAME()=N'UniAssets' AND CONVERT(int,SERVERPROPERTY('IsLocalDB'))<>1 THROW 51010,'Can LocalDB.',1;
IF NOT EXISTS(SELECT 1 FROM sys.check_constraints WHERE parent_object_id=OBJECT_ID('dbo.Assets') AND name='CK_Asset_Status' AND definition LIKE '%unverified%') THROW 51010,'Chay migration UnverifiedImportedAssets truoc.',1;
BEGIN TRANSACTION;
DECLARE @lock int;
EXEC @lock=sys.sp_getapplock @Resource=N'UniAssets:operations',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=15000;
IF @lock<0 THROW 51010,'Khong lay duoc khoa.',1;
DECLARE @expected int=4402;
IF DB_NAME() LIKE N'uniassets_test[_]%' SET @expected=COALESCE(TRY_CONVERT(int,SESSION_CONTEXT(N'import_expected_rows')),4402);
IF NOT EXISTS(SELECT 1 FROM dbo.Units WHERE Id='TTN_PUBLIC_2025')
BEGIN
 IF EXISTS(SELECT 1 FROM dbo.AuditEntries WHERE EntityType='Maintenance' AND EntityId='ttn-source-to-assets-v1' AND Action='complete_import') BEGIN COMMIT;RETURN;END;
 THROW 51010,'Khong co don vi nguon va dau vet chuyen doi.',1;
END;
IF (SELECT COUNT(*) FROM dbo.PublishedAssets WHERE UnitId='TTN_PUBLIC_2025')<>@expected THROW 51010,'So dong nguon khong khop.',1;
IF EXISTS(SELECT 1 FROM dbo.PublishedAssetIntakes i JOIN dbo.PublishedAssets p ON p.Id=i.PublishedAssetId WHERE p.UnitId='TTN_PUBLIC_2025') THROW 51010,'Nguon da co tiep nhan; can doi chieu truoc.',1;
IF EXISTS(SELECT 1 FROM dbo.PublishedAssets WHERE UnitId='TTN_PUBLIC_2025' AND LTRIM(RTRIM(QuantityRaw))<>'1') THROW 51010,'Co dong khong phai mot tai san.',1;
IF EXISTS(SELECT 1 FROM (VALUES('BM_HTTT'),('BM_CNPM'),('BM_MMT'),('K_KYTHUAT'),('T_THIETBI')) needed(Id) WHERE NOT EXISTS(SELECT 1 FROM dbo.Units WHERE Units.Id=needed.Id)) THROW 51010,'Thieu don vi dich.',1;
SELECT p.Id,Code=CONVERT(nvarchar(80),'TS-'+CONVERT(varchar(20),100000+p.Ordinal)),Name=CONVERT(nvarchar(200),LEFT(p.Name,200)),Category=CONVERT(nvarchar(100),p.Section),
 UnitId=CONVERT(nvarchar(80),CASE WHEN p.Section<>N'Máy móc thiết bị' THEN 'T_THIETBI'
 WHEN p.Name LIKE N'%máy tính%' OR p.Name LIKE '%PC %' OR p.Name LIKE '%Laptop%' THEN 'BM_HTTT'
 WHEN p.Name LIKE N'%máy chiếu%' OR p.Name LIKE N'%phần mềm%' THEN 'BM_CNPM'
 WHEN p.Name LIKE '%Switch%' OR p.Name LIKE N'%mạng%' OR p.Name LIKE '%Router%' OR p.Name LIKE '%Wifi%' OR p.Name LIKE '%Camera%' THEN 'BM_MMT'
 ELSE 'K_KYTHUAT' END),
 Note=CONVERT(nvarchar(max),CONCAT(N'Chuyển từ hồ sơ nguồn 2025, dòng ',p.Ordinal,N', trang ',p.SourcePage,N'. Chưa đối soát hiện trạng, nguyên giá và đơn vị quản lý. Đơn vị đích được phân nhóm để thử hệ thống. Nguyên giá gốc: ',p.OriginalValueRaw,N'; giá trị còn lại gốc: ',p.RemainingValueRaw,N'. Tên đầy đủ: ',p.Name,N'. Nguồn: ',p.SourceUrl,N'; SHA256: ',p.SourceSha256)),
 RawJson=(SELECT p.* FOR JSON PATH,WITHOUT_ARRAY_WRAPPER)
INTO #Import FROM dbo.PublishedAssets p WHERE p.UnitId='TTN_PUBLIC_2025';
IF EXISTS(SELECT Code FROM #Import GROUP BY Code HAVING COUNT(*)>1) THROW 51010,'Ma nguon trung.',1;
IF EXISTS(SELECT 1 FROM #Import i JOIN dbo.Assets a ON a.Id=i.Id OR a.Code=i.Code) THROW 51010,'ID hoac ma tai san dich trung.',1;
IF EXISTS(SELECT 1 FROM #Import WHERE LEN(Note)>2000 OR LEN(Category)=0 OR LEN(Name)<2 OR LEN(RawJson)>32768) THROW 51010,'Noi dung vuot gioi han; khong cat du lieu goc.',1;
INSERT dbo.Assets(Id,Version,CreatedAt,UpdatedAt,Code,Name,Category,UnitId,RoomId,Status,Price,Bought,Warranty,Note)
SELECT Id,NEWID(),SYSUTCDATETIME(),SYSUTCDATETIME(),Code,Name,Category,UnitId,NULL,'unverified',0,NULL,NULL,Note FROM #Import;
INSERT dbo.AuditEntries(Id,ActorId,EntityType,EntityId,Action,Detail,CreatedAt)
SELECT NEWID(),'local-maintenance','Asset',CONVERT(nvarchar(36),Id),'import_source_unverified',RawJson,SYSUTCDATETIME() FROM #Import;
IF (SELECT COUNT(*) FROM dbo.Assets a JOIN #Import i ON i.Id=a.Id WHERE a.Code=i.Code AND a.UnitId=i.UnitId AND a.Status='unverified' AND a.RoomId IS NULL AND a.Price=0)<>@expected THROW 51010,'Doi chieu chuyen doi khong khop.',1;
IF (SELECT COUNT(*) FROM dbo.AuditEntries a JOIN #Import i ON a.EntityId=CONVERT(nvarchar(36),i.Id) WHERE a.Action='import_source_unverified' AND a.Detail=i.RawJson)<>@expected THROW 51010,'Chua luu du nguon audit.',1;
DELETE dbo.PublishedAssets WHERE UnitId='TTN_PUBLIC_2025';
DELETE dbo.Units WHERE Id='TTN_PUBLIC_2025';
INSERT dbo.AuditEntries(Id,ActorId,EntityType,EntityId,Action,Detail,CreatedAt)
SELECT NEWID(),'local-maintenance','Maintenance','ttn-source-to-assets-v1','complete_import',CONCAT('{"rows":',@expected,',"status":"unverified","sourceArchivedInAssetAudit":true}'),SYSUTCDATETIME();
COMMIT;
