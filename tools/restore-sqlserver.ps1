param(
    [Parameter(Mandatory = $true)][string]$BackupFile,
    [string]$Database,
    [switch]$Replace
)
# Phục hồi file .bak (từ backup-sqlserver.ps1) vào SQL Server đã cấu hình cho máy này.
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'sqlserver-target.ps1')
if ($Database) { $taskSqlDatabaseName = $Database }
if ($taskSqlDatabaseName -notmatch '^[A-Za-z0-9_]+$') { throw "Tên database không an toàn: $taskSqlDatabaseName" }
$taskBackup = (Resolve-Path -LiteralPath $BackupFile).Path
$taskEscapedBackup = $taskBackup.Replace("'", "''")

$taskExists = (& sqlcmd @taskSqlcmdArgs -h -1 -W -Q "SET NOCOUNT ON; SELECT CASE WHEN DB_ID(N'$taskSqlDatabaseName') IS NULL THEN 0 ELSE 1 END")
if ($LASTEXITCODE -ne 0) { throw "Không kết nối được SQL Server $taskSqlServerName." }
if (($taskExists | Select-Object -Last 1).Trim() -eq '1' -and -not $Replace) {
    throw "Database [$taskSqlDatabaseName] đã có trên $taskSqlServerName. Thêm -Replace nếu chắc chắn muốn ghi đè (dữ liệu hiện tại sẽ mất)."
}

# Lấy tên logic của file data/log trong bản backup để MOVE về thư mục mặc định của server.
$taskFiles = & sqlcmd @taskSqlcmdArgs -h -1 -W -s '|' -Q "SET NOCOUNT ON; RESTORE FILELISTONLY FROM DISK=N'$taskEscapedBackup'"
if ($LASTEXITCODE -ne 0) { throw 'Không đọc được file backup (sai file, hỏng, hoặc SQL Server cũ hơn máy tạo backup).' }
$taskDataDir = (& sqlcmd @taskSqlcmdArgs -h -1 -W -Q "SET NOCOUNT ON; SELECT CONVERT(nvarchar(400), SERVERPROPERTY('InstanceDefaultDataPath'))" | Select-Object -Last 1).Trim().Replace("'", "''")
if ($LASTEXITCODE -ne 0 -or -not $taskDataDir) { throw 'Không xác định được thư mục dữ liệu của SQL Server.' }
$taskMoves = @()
foreach ($taskLine in $taskFiles) {
    $taskCols = $taskLine -split '\|'
    if ($taskCols.Count -lt 3 -or $taskCols[2] -notin @('D', 'L')) { continue }
    $taskSuffix = if ($taskCols[2] -eq 'D') { '.mdf' } else { '_log.ldf' }
    $taskLogical = $taskCols[0].Replace("'", "''")
    $taskMoves += "MOVE N'$taskLogical' TO N'$taskDataDir$taskSqlDatabaseName$taskSuffix'"
}
if ($taskMoves.Count -lt 2) { throw 'File backup không có đủ file data/log.' }

$taskSql = @"
IF DB_ID(N'$taskSqlDatabaseName') IS NOT NULL ALTER DATABASE [$taskSqlDatabaseName] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
RESTORE DATABASE [$taskSqlDatabaseName] FROM DISK=N'$taskEscapedBackup' WITH REPLACE, $($taskMoves -join ', ');
ALTER DATABASE [$taskSqlDatabaseName] SET MULTI_USER;
SELECT (SELECT COUNT(*) FROM [$taskSqlDatabaseName].dbo.PublishedAssets) AS PublishedRows,
       (SELECT COUNT(*) FROM [$taskSqlDatabaseName].dbo.AspNetUsers) AS Accounts;
"@
Write-Output "Phục hồi $taskBackup vào [$taskSqlDatabaseName] trên $taskSqlServerName"
& sqlcmd @taskSqlcmdArgs -Q $taskSql
if ($LASTEXITCODE -ne 0) { throw 'Phục hồi thất bại.' }
Write-Output 'Xong. Chạy npm start để cập nhật schema nếu backup cũ hơn code.'
