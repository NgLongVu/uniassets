param([switch]$Apply)
$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'use-dev-tools.ps1')
Set-Location $taskRoot
$taskServer = '(localdb)\MSSQLLocalDB'
$taskClone = 'uniassets_test_' + [Guid]::NewGuid().ToString('N')
$taskDirectory = Join-Path $taskRoot ('.local/verification/university-' + [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Path $taskDirectory -Force | Out-Null
function Invoke-CampusSql([string]$Database, [string]$Sql, [switch]$Scalar) {
    $campusConnection = [System.Data.SqlClient.SqlConnection]::new("Server=$taskServer;Database=$Database;Integrated Security=true;TrustServerCertificate=true")
    try {
        $campusConnection.Open(); $campusCommand = $campusConnection.CreateCommand()
        $campusCommand.CommandTimeout = 240; $campusCommand.CommandText = $Sql
        if ($Scalar) { return $campusCommand.ExecuteScalar() }
        [void]$campusCommand.ExecuteNonQuery()
    } finally { $campusConnection.Dispose() }
}
function Get-CampusJson([string]$Database, [string]$Sql) {
    $campusConnection = [System.Data.SqlClient.SqlConnection]::new("Server=$taskServer;Database=$Database;Integrated Security=true;TrustServerCertificate=true")
    try {
        $campusConnection.Open(); $campusCommand = $campusConnection.CreateCommand(); $campusCommand.CommandText = $Sql
        $campusReader = $campusCommand.ExecuteReader(); $campusText = [System.Text.StringBuilder]::new()
        while ($campusReader.Read()) { [void]$campusText.Append($campusReader.GetString(0)) }
        $campusReader.Close(); return $campusText.ToString()
    } finally { $campusConnection.Dispose() }
}
function Get-CampusCredentialsDigest([string]$Database) {
    $campusJson = Get-CampusJson $Database 'SELECT Id,Email,PasswordHash,SecurityStamp FROM dbo.AspNetUsers ORDER BY Id FOR JSON PATH'
    return [Convert]::ToHexString([System.Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($campusJson)))
}
function Invoke-CampusMigration([string]$Database) {
    $campusOldConnection = $env:ConnectionStrings__Main; $campusOldProvider = $env:Database__Provider
    $campusOldEnvironment = $env:ASPNETCORE_ENVIRONMENT
    try {
        $env:ConnectionStrings__Main = "Server=$taskServer;Database=$Database;Integrated Security=true;TrustServerCertificate=true"
        $env:Database__Provider = 'SqlServer'; $env:ASPNETCORE_ENVIRONMENT = 'Development'
        & dotnet run --project src/UniAssets.Api --no-launch-profile --no-build -- --migrate *> (Join-Path $taskDirectory ($Database + '-migration.log'))
        if ($LASTEXITCODE) { throw "Migration failed: $Database; xem log tại $taskDirectory" }
    } finally {
        $env:ConnectionStrings__Main = $campusOldConnection; $env:Database__Provider = $campusOldProvider
        $env:ASPNETCORE_ENVIRONMENT = $campusOldEnvironment
    }
}
if ($Apply -and (Get-NetTCPConnection -LocalPort 5180 -State Listen -ErrorAction SilentlyContinue)) { throw 'Dừng API cổng 5180 trước khi thay dữ liệu.' }
if (1 -ne (Invoke-CampusSql UniAssets "SELECT CONVERT(int,SERVERPROPERTY('IsLocalDB'))" -Scalar)) { throw 'Chỉ được dùng LocalDB phát triển.' }
$taskBeforeDigest = Get-CampusCredentialsDigest UniAssets
$taskSourceAuditSql = "SELECT Id,Detail FROM dbo.AuditEntries WHERE Action='import_source_unverified' ORDER BY Id FOR JSON PATH"
$taskBeforeSources = Get-CampusJson UniAssets $taskSourceAuditSql
$taskBackup = Join-Path $taskRoot ('.local/backups/university-before-' + [DateTime]::UtcNow.ToString('yyyyMMdd-HHmmss') + '.bak')
$taskBackupSql = $taskBackup.Replace("'", "''")
Invoke-CampusSql master "BACKUP DATABASE [UniAssets] TO DISK=N'$taskBackupSql' WITH COPY_ONLY,CHECKSUM; RESTORE VERIFYONLY FROM DISK=N'$taskBackupSql' WITH CHECKSUM;"
try {
    $taskData = (Join-Path $taskDirectory 'rehearsal.mdf').Replace("'", "''")
    $taskLog = (Join-Path $taskDirectory 'rehearsal_log.ldf').Replace("'", "''")
    Invoke-CampusSql master @"
DECLARE @data sysname,@log sysname,@sql nvarchar(max);
SELECT @data=name FROM sys.master_files WHERE database_id=DB_ID('UniAssets') AND type=0;
SELECT @log=name FROM sys.master_files WHERE database_id=DB_ID('UniAssets') AND type=1;
SET @sql=N'RESTORE DATABASE [$taskClone] FROM DISK=N''$taskBackupSql'' WITH MOVE '+QUOTENAME(@data,'''')+N' TO N''$taskData'',MOVE '+QUOTENAME(@log,'''')+N' TO N''$taskLog'',CHECKSUM'; EXEC(@sql);
"@
    Invoke-CampusMigration $taskClone
    $taskInput = Get-CampusJson $taskClone @"
SELECT CONVERT(varchar(33),SYSDATETIMEOFFSET(),127) asOfUtc,
JSON_QUERY((SELECT Id,Code,Name,Category,Version FROM dbo.Assets ORDER BY Code FOR JSON PATH)) assets,
JSON_QUERY((SELECT UserId Id,RoleCode FROM dbo.RoleGrants GROUP BY UserId,RoleCode FOR JSON PATH)) users,
JSON_QUERY((SELECT Id FROM dbo.Rooms WHERE Code LIKE 'P-1%' FOR JSON PATH)) oldRooms
FOR JSON PATH,WITHOUT_ARRAY_WRAPPER
"@ | ConvertFrom-Json
    $taskInput | Add-Member -NotePropertyName replaceRoomIds -NotePropertyValue @($taskInput.oldRooms | ForEach-Object Id)
    $taskInputFile = Join-Path $taskDirectory 'input.json'; $taskSqlFile = Join-Path $taskDirectory 'scenario.sql'
    $taskInput | ConvertTo-Json -Depth 15 | Set-Content -Encoding utf8 $taskInputFile
    & python -X utf8 tools/build-university-simulation.py --input $taskInputFile --output $taskSqlFile
    if ($LASTEXITCODE) { throw 'Không dựng được kịch bản.' }
    $taskSql = Get-Content -LiteralPath $taskSqlFile -Raw -Encoding utf8
    $taskAlreadyPrepared = 0 -lt (Invoke-CampusSql $taskClone "SELECT COUNT(*) FROM dbo.AuditEntries WHERE EntityType='Maintenance' AND EntityId='university-simulation-v1' AND Action='complete_simulation'" -Scalar)
    if (-not $taskAlreadyPrepared) {
        $taskAssetsBefore = Get-CampusJson $taskClone 'SELECT Id,Version,UnitId,RoomId,Status FROM dbo.Assets ORDER BY Id FOR JSON PATH'
        $taskRollbackSql = $taskSql.Substring(0, $taskSql.LastIndexOf('COMMIT;')) + "THROW 51012,'Intentional rollback verification.',1;"
        $taskRollbackVerified = $false
        try { Invoke-CampusSql $taskClone $taskRollbackSql }
        catch {
            if ($_.Exception.ToString() -notlike '*Intentional rollback verification*') { throw }
            $taskRollbackVerified = $true
        }
        if (-not $taskRollbackVerified -or $taskAssetsBefore -cne (Get-CampusJson $taskClone 'SELECT Id,Version,UnitId,RoomId,Status FROM dbo.Assets ORDER BY Id FOR JSON PATH')) { throw 'Rollback không bảo toàn tài sản.' }
    }
    Invoke-CampusSql $taskClone $taskSql
    Invoke-CampusSql $taskClone (Get-Content tools/sql/verify-university-simulation.sql -Raw -Encoding utf8)
    $taskFingerprintSql = "SELECT COUNT_BIG(*) FROM dbo.AuditEntries"
    $taskCount = Invoke-CampusSql $taskClone $taskFingerprintSql -Scalar
    Invoke-CampusSql $taskClone $taskSql
    if ($taskCount -ne (Invoke-CampusSql $taskClone $taskFingerprintSql -Scalar)) { throw 'Chạy lại tạo dữ liệu trùng.' }
    if ($taskBeforeDigest -ne (Get-CampusCredentialsDigest $taskClone)) { throw 'Tài khoản bị thay đổi.' }
    if ($taskBeforeSources -cne (Get-CampusJson $taskClone $taskSourceAuditSql)) { throw 'Lịch sử nguồn bị thay đổi.' }
    Invoke-CampusSql master "DBCC CHECKDB (N'$taskClone') WITH NO_INFOMSGS;"
    Write-Output 'PASS: khôi phục, migration, bất biến dữ liệu, chạy lặp, bảo toàn tài khoản và nguồn, CHECKDB.'
    if ($taskAlreadyPrepared) { Write-Output 'Đã có bộ dữ liệu; kiểm tra chạy lặp, không ghi đè.' }
    else { Write-Output 'PASS: lỗi cố ý cuối transaction đã rollback toàn bộ.' }
    if ($Apply) {
        if ($taskBeforeDigest -ne (Get-CampusCredentialsDigest UniAssets)) { throw 'Tài khoản thay đổi trong khi kiểm tra; dừng áp dụng.' }
        Invoke-CampusMigration UniAssets
        Invoke-CampusSql UniAssets $taskSql
        if ($taskBeforeDigest -ne (Get-CampusCredentialsDigest UniAssets)) { throw 'Tài khoản hiện hành không khớp.' }
        if ($taskBeforeSources -cne (Get-CampusJson UniAssets $taskSourceAuditSql)) { throw 'Nguồn hiện hành không khớp.' }
        Write-Output 'Đã áp dụng vào UniAssets; giữ nguyên tài khoản và lịch sử nguồn.'
    } else { Write-Output 'Chỉ chạy thử trên bản sao; UniAssets chưa thay đổi.' }
    Write-Output "Backup: $taskBackup"
    Write-Output "Báo cáo: $taskSqlFile.summary.json"
} finally {
    if ($taskClone -notmatch '^uniassets_test_[a-f0-9]{32}$') { throw 'Tên bản sao không hợp lệ.' }
    Invoke-CampusSql master "IF DB_ID(N'$taskClone') IS NOT NULL BEGIN ALTER DATABASE [$taskClone] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [$taskClone]; END;"
}
