SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
SET ANSI_PADDING ON;
SET ANSI_WARNINGS ON;
SET ARITHABORT ON;
SET CONCAT_NULL_YIELDS_NULL ON;
SET NUMERIC_ROUNDABORT OFF;
SET XACT_ABORT ON;
IF DB_NAME()<>N'UniAssets' AND NOT(DB_NAME() LIKE N'uniassets_test[_]%' AND LEN(DB_NAME())=47) THROW 51010,'Chi dung DB local hoac kiem thu.',1;
IF DB_NAME()=N'UniAssets' AND CONVERT(int,SERVERPROPERTY('IsLocalDB'))<>1 THROW 51010,'Can LocalDB.',1;
BEGIN TRANSACTION;
DECLARE @lock int;
EXEC @lock=sys.sp_getapplock @Resource=N'UniAssets:operations',@LockMode='Exclusive',@LockOwner='Transaction',@LockTimeout=15000;
IF @lock<0 THROW 51010,'Khong lay duoc khoa.',1;
DECLARE @map TABLE(OldId nvarchar(80) PRIMARY KEY,NewId nvarchar(80) UNIQUE);
INSERT @map VALUES(N'KHOA_DEMO',N'K_CNTT'),(N'BM_DEMO',N'BM_HTTT'),(N'WEB_CNPM',N'BM_CNPM'),(N'WEB_MMT',N'BM_MMT'),(N'WEB_THIETBI',N'T_THIETBI'),(N'WEB_KT',N'K_KYTHUAT'),(N'WEB_COKHI',N'BM_COKHI');
DELETE m FROM @map m WHERE NOT EXISTS(SELECT 1 FROM dbo.Units u WHERE u.Id=m.OldId);
IF EXISTS(SELECT 1 FROM @map m JOIN dbo.Units u ON u.Id=m.NewId) THROW 51010,'Ma don vi dich da ton tai; khong gop tu dong.',1;
DECLARE @codes TABLE(AssetId uniqueidentifier PRIMARY KEY,OldCode nvarchar(80),NewCode nvarchar(80));
INSERT @codes SELECT Id,Code,
 CASE WHEN Code LIKE 'WEB-TN-%' THEN 'TS-'+RIGHT('000'+CONVERT(varchar(10),60+TRY_CONVERT(int,RIGHT(Code,3))),3) ELSE 'TS-'+RIGHT(Code,3) END
 FROM dbo.Assets WHERE Code LIKE 'WEB-TS-[0-9][0-9][0-9]' OR Code LIKE 'WEB-TN-[0-9][0-9][0-9]';
IF EXISTS(SELECT 1 FROM @codes c JOIN dbo.Assets a ON a.Code=c.NewCode AND a.Id<>c.AssetId) THROW 51010,'Ma tai san dich da ton tai.',1;
IF EXISTS(SELECT 1 FROM dbo.Rooms a JOIN dbo.Rooms b ON b.Code=REPLACE(a.Code,'WEB-P','P-') AND b.Id<>a.Id WHERE a.Code LIKE 'WEB-P%') THROW 51010,'Ma phong dich da ton tai.',1;
DECLARE @versions TABLE(Id uniqueidentifier PRIMARY KEY,OldVersion uniqueidentifier,NewVersion uniqueidentifier);
INSERT @versions SELECT a.Id,a.Version,NEWID() FROM dbo.Assets a WHERE EXISTS(SELECT 1 FROM @map m WHERE m.OldId=a.UnitId) OR EXISTS(SELECT 1 FROM @codes c WHERE c.AssetId=a.Id);
-- Create replacement keys before repointing references; constraints stay enabled throughout.
INSERT dbo.Units(Id,Name,Type,ParentId,Version) SELECT m.NewId,u.Name,u.Type,NULL,NEWID() FROM dbo.Units u JOIN @map m ON m.OldId=u.Id;
UPDATE n SET ParentId=COALESCE(parent.NewId,o.ParentId) FROM dbo.Units n JOIN @map m ON m.NewId=n.Id JOIN dbo.Units o ON o.Id=m.OldId LEFT JOIN @map parent ON parent.OldId=o.ParentId;
UPDATE u SET ParentId=m.NewId,Version=NEWID() FROM dbo.Units u JOIN @map m ON m.OldId=u.ParentId;
UPDATE g SET UnitId=m.NewId FROM dbo.RoleGrants g JOIN @map m ON m.OldId=g.UnitId;
UPDATE p SET UnitId=m.NewId FROM dbo.PublishedAssets p JOIN @map m ON m.OldId=p.UnitId;
UPDATE r SET UnitId=COALESCE(m.NewId,r.UnitId),Code=REPLACE(r.Code,'WEB-P','P-'),Version=NEWID(),UpdatedAt=SYSUTCDATETIME() FROM dbo.Rooms r LEFT JOIN @map m ON m.OldId=r.UnitId WHERE m.OldId IS NOT NULL OR r.Code LIKE 'WEB-P%';
UPDATE a SET UnitId=COALESCE(m.NewId,a.UnitId),Code=COALESCE(c.NewCode,a.Code),Version=v.NewVersion,UpdatedAt=SYSUTCDATETIME() FROM dbo.Assets a JOIN @versions v ON v.Id=a.Id LEFT JOIN @map m ON m.OldId=a.UnitId LEFT JOIN @codes c ON c.AssetId=a.Id;
UPDATE t SET FromUnitId=COALESCE(f.NewId,t.FromUnitId),ToUnitId=COALESCE(d.NewId,t.ToUnitId),Receiver=REPLACE(t.Receiver,'WEB-P','P-'),Version=NEWID(),UpdatedAt=SYSUTCDATETIME() FROM dbo.Transfers t LEFT JOIN @map f ON f.OldId=t.FromUnitId LEFT JOIN @map d ON d.OldId=t.ToUnitId WHERE f.OldId IS NOT NULL OR d.OldId IS NOT NULL OR t.Receiver LIKE '%WEB-P%';
UPDATE t SET UnitId=m.NewId,Version=NEWID(),UpdatedAt=SYSUTCDATETIME() FROM dbo.RepairTickets t JOIN @map m ON m.OldId=t.UnitId;
-- Refresh only snapshots which matched the asset version before this metadata-only change.
UPDATE i SET UnitId=COALESCE(m.NewId,i.UnitId),ExpectedVersion=CASE WHEN i.ExpectedVersion=v.OldVersion THEN v.NewVersion ELSE i.ExpectedVersion END FROM dbo.InventoryItems i LEFT JOIN @map m ON m.OldId=i.UnitId LEFT JOIN @versions v ON v.Id=i.AssetId WHERE m.OldId IS NOT NULL OR i.ExpectedVersion=v.OldVersion;
UPDATE h SET UnitId=m.NewId,Version=NEWID(),UpdatedAt=SYSUTCDATETIME() FROM dbo.Inventories h JOIN @map m ON m.OldId=h.UnitId;
DECLARE @old nvarchar(80),@new nvarchar(80);
DECLARE unit_map CURSOR LOCAL FAST_FORWARD FOR SELECT OldId,NewId FROM @map;
OPEN unit_map;FETCH NEXT FROM unit_map INTO @old,@new;
WHILE @@FETCH_STATUS=0 BEGIN
 UPDATE dbo.Inventories SET UnitIds=REPLACE(UnitIds,N'"'+@old+N'"',N'"'+@new+N'"'),Version=NEWID(),UpdatedAt=SYSUTCDATETIME() WHERE CHARINDEX(N'"'+@old+N'"',UnitIds)>0;
 FETCH NEXT FROM unit_map INTO @old,@new;
END;
CLOSE unit_map;DEALLOCATE unit_map;
DELETE u FROM dbo.Units u JOIN @map m ON m.OldId=u.Id;
IF EXISTS(SELECT 1 FROM @map) OR EXISTS(SELECT 1 FROM @codes)
 INSERT dbo.AuditEntries(Id,ActorId,EntityType,EntityId,Action,Detail,CreatedAt)
 SELECT NEWID(),N'local-maintenance',N'Maintenance',N'uniassets-web-test-v2',N'normalize_business_codes',
 (SELECT JSON_QUERY((SELECT * FROM @map FOR JSON PATH)) AS units,JSON_QUERY((SELECT * FROM @codes FOR JSON PATH)) AS assets FOR JSON PATH,WITHOUT_ARRAY_WRAPPER),SYSUTCDATETIME();
COMMIT;
