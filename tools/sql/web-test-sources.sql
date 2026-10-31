SET XACT_ABORT ON;
IF DB_NAME() <> N'UniAssets' AND NOT (DB_NAME() LIKE N'uniassets_test[_]%' AND LEN(DB_NAME()) = 47)
    THROW 51010, 'Chi chay tren UniAssets local hoac DB kiem thu rieng.', 1;
IF NOT EXISTS (SELECT 1 FROM dbo.Units WHERE Id=N'BM_DEMO')
    THROW 51010, 'Thieu don vi BM_DEMO; khong tao ho so nguon.', 1;
IF DB_NAME() = N'UniAssets' AND CONVERT(int, SERVERPROPERTY('IsLocalDB')) <> 1
    THROW 51010, 'DB UniAssets phai la LocalDB tren may hien tai.', 1;
BEGIN TRANSACTION;
DECLARE @hash varchar(64)=LOWER(CONVERT(varchar(64), HASHBYTES('SHA2_256', 'uniassets-web-test-v2'), 2));
INSERT dbo.PublishedAssets (Id,UnitId,SourceUrl,SourceSha256,Organization,ReportYear,SourcePage,Ordinal,SourceRow,Section,Name,QuantityRaw,AreaRaw,OriginalValueRaw,RemainingValueRaw,UsedCorrectPurposeRaw,UsedWrongPurposeRaw,UnusedRaw,BrokenRaw,NoteRaw,ImportedAt)
SELECT NEWID(),N'BM_DEMO',N'',@hash,N'Bộ dữ liệu kiểm thử web',2026,1,n,CONVERT(nvarchar(10),n),N'Tiếp nhận mô phỏng',
       N'[KIỂM THỬ WEB] Thiết bị tiếp nhận '+RIGHT('0'+CONVERT(varchar(2),n),2),N'1',N'',CONVERT(nvarchar(30),10000000+n*500000),N'',N'',N'',N'',N'',
       N'Dữ liệu tổng hợp để kiểm thử luồng tiếp nhận, không phải chứng từ hoặc hồ sơ thực tế.',SYSUTCDATETIME()
FROM (VALUES(1),(2),(3),(4),(5),(6)) AS source(n)
WHERE NOT EXISTS (SELECT 1 FROM dbo.PublishedAssets p WITH (UPDLOCK,HOLDLOCK) WHERE p.SourceSha256=@hash AND p.Ordinal=n);
COMMIT;
