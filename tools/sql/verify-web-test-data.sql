SET NOCOUNT ON;
DECLARE @errors TABLE (Issue nvarchar(200), CountRows bigint);
INSERT @errors SELECT N'Tai san dang sua khong khop phieu',COUNT_BIG(*) FROM dbo.Assets a
WHERE (a.Code LIKE 'WEB-%' OR a.Code LIKE 'TS-%') AND a.Status <> CASE
 WHEN EXISTS(SELECT 1 FROM dbo.RepairTickets t WHERE t.AssetId=a.Id AND t.Status='waiting' AND t.RepairOutcome IS NOT NULL)
 THEN (SELECT TOP (1) t.RepairOutcome FROM dbo.RepairTickets t WHERE t.AssetId=a.Id AND t.Status='waiting' AND t.RepairOutcome IS NOT NULL ORDER BY t.UpdatedAt DESC)
 WHEN EXISTS(SELECT 1 FROM dbo.RepairTickets t WHERE t.AssetId=a.Id AND t.Status IN('received','progress','waiting')) THEN 'repair'
 WHEN EXISTS(SELECT 1 FROM dbo.RepairTickets t WHERE t.AssetId=a.Id AND t.Status='new') THEN 'broken'
 ELSE a.Status END;
INSERT @errors SELECT N'Ban giao cho khong khop vi tri goc',COUNT_BIG(*) FROM dbo.Transfers t JOIN dbo.Assets a ON a.Id=t.AssetId
WHERE (a.Code LIKE 'WEB-%' OR a.Code LIKE 'TS-%') AND t.Status='pending' AND ((a.Status<>'good' AND NOT (a.Status='retired' AND EXISTS(SELECT 1 FROM dbo.Rooms r WHERE r.Id=t.ToRoomId AND r.Kind='warehouse'))) OR a.UnitId<>t.FromUnitId OR ISNULL(CONVERT(varchar(36),a.RoomId),'')<>ISNULL(CONVERT(varchar(36),t.FromRoomId),''));
INSERT @errors SELECT N'Phieu da xu ly thieu nguoi hoac thoi diem',COUNT_BIG(*) FROM dbo.Transfers t JOIN dbo.Assets a ON a.Id=t.AssetId WHERE (a.Code LIKE 'WEB-%' OR a.Code LIKE 'TS-%') AND t.Status<>'pending' AND (t.ProcessedBy IS NULL OR t.ProcessedAt IS NULL);
INSERT @errors SELECT N'Phieu dang sua thieu ky thuat vien',COUNT_BIG(*) FROM dbo.RepairTickets WHERE (Description LIKE N'[[]KIỂM THỬ WEB]%' OR Description LIKE 'TS-%' OR Description LIKE 'PHONG-%' OR Description LIKE 'NHIEU-PHIEU-%') AND Status IN('received','progress','waiting','done') AND TechnicianId IS NULL;
INSERT @errors SELECT N'Kiem ke da chot con dong chenh lech',COUNT_BIG(*) FROM dbo.InventoryItems i JOIN dbo.Inventories h ON h.Id=i.InventoryId JOIN dbo.Assets a ON a.Id=i.AssetId WHERE h.RoomId IN(SELECT Id FROM dbo.Rooms WHERE Code LIKE 'WEB-%' OR Code LIKE 'P-%') AND h.Status='finalized' AND i.IsActive=1 AND (i.Result IS NULL OR i.Result NOT IN('present','broken') OR i.ActualStatus IS NULL OR i.ObservedRoomId IS NULL OR i.ActualStatus<>i.ExpectedStatus OR i.ExpectedStatus<>a.Status OR i.ExpectedVersion<>a.Version OR i.ObservedRoomId<>h.RoomId OR a.RoomId<>h.RoomId);
INSERT @errors SELECT N'Kiem ke da chot con thiet bi thua',COUNT_BIG(*) FROM dbo.InventoryExtras e JOIN dbo.Inventories h ON h.Id=e.InventoryId WHERE h.RoomId IN(SELECT Id FROM dbo.Rooms WHERE Code LIKE 'WEB-%' OR Code LIKE 'P-%') AND h.Status='finalized' AND e.Resolved=0;
SELECT * FROM @errors;
IF EXISTS(SELECT 1 FROM @errors WHERE CountRows<>0) THROW 51011,'Bo du lieu khong khop logic nghiep vu.',1;
SELECT 'Assets' AS TableName,COUNT_BIG(*) AS RowsCount FROM dbo.Assets UNION ALL SELECT 'Rooms',COUNT_BIG(*) FROM dbo.Rooms UNION ALL SELECT 'Units',COUNT_BIG(*) FROM dbo.Units UNION ALL SELECT 'Transfers',COUNT_BIG(*) FROM dbo.Transfers UNION ALL SELECT 'RepairTickets',COUNT_BIG(*) FROM dbo.RepairTickets UNION ALL SELECT 'Inventories',COUNT_BIG(*) FROM dbo.Inventories UNION ALL SELECT 'InventoryItems',COUNT_BIG(*) FROM dbo.InventoryItems UNION ALL SELECT 'InventoryAttachments',COUNT_BIG(*) FROM dbo.InventoryAttachments UNION ALL SELECT 'InventoryExtras',COUNT_BIG(*) FROM dbo.InventoryExtras UNION ALL SELECT 'PublishedAssetIntakes',COUNT_BIG(*) FROM dbo.PublishedAssetIntakes UNION ALL SELECT 'PublishedAssets',COUNT_BIG(*) FROM dbo.PublishedAssets UNION ALL SELECT 'AuditEntries',COUNT_BIG(*) FROM dbo.AuditEntries;
SELECT Status, COUNT_BIG(*) AS Total FROM dbo.Assets GROUP BY Status;
SELECT Status, COUNT_BIG(*) AS Total FROM dbo.Transfers GROUP BY Status;
SELECT Status, COUNT_BIG(*) AS Total FROM dbo.RepairTickets GROUP BY Status;
DBCC CHECKCONSTRAINTS WITH ALL_CONSTRAINTS;
