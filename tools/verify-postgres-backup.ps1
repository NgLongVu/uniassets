param([Parameter(Mandatory)][string]$BackupFile)
$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
$taskConfig = Get-Content -LiteralPath (Join-Path $taskRoot '.local/development.json') -Raw | ConvertFrom-Json
$taskBackup = (Resolve-Path -LiteralPath $BackupFile).Path
$taskAllowed = [IO.Path]::GetFullPath((Join-Path $taskRoot '.local')) + [IO.Path]::DirectorySeparatorChar
if (-not $taskBackup.StartsWith($taskAllowed, [StringComparison]::OrdinalIgnoreCase)) { throw 'Chỉ xác minh dump phát triển trong .local.' }
$taskDatabase = 'uniassets_restore_' + [Guid]::NewGuid().ToString('N')
if ($taskDatabase -notmatch '^uniassets_restore_[a-f0-9]{32}$' -or $taskDatabase -eq $taskConfig.database) { throw 'Tên DB khôi phục không an toàn.' }
$taskBin = Join-Path $taskRoot '.tools/postgresql/pgsql/bin'
$taskPreviousPassword = $env:PGPASSWORD
$taskCreated = $false
try {
    $env:PGPASSWORD = $taskConfig.password
    & (Join-Path $taskBin 'createdb.exe') -h 127.0.0.1 -p $taskConfig.port -U $taskConfig.username $taskDatabase
    if ($LASTEXITCODE -ne 0) { throw 'Không tạo được DB khôi phục riêng.' }
    $taskCreated = $true
    & (Join-Path $taskBin 'pg_restore.exe') -h 127.0.0.1 -p $taskConfig.port -U $taskConfig.username -d $taskDatabase --no-owner --no-acl --exit-on-error $taskBackup
    if ($LASTEXITCODE -ne 0) { throw 'Không khôi phục được dump.' }
    $taskSql = 'SELECT (SELECT COUNT(*) FROM "AspNetUsers") AS saved_users, (SELECT COUNT(*) FROM "__EFMigrationsHistory") AS applied_migrations;'
    & (Join-Path $taskBin 'psql.exe') -h 127.0.0.1 -p $taskConfig.port -U $taskConfig.username -d $taskDatabase -X -v ON_ERROR_STOP=1 -c $taskSql
    if ($LASTEXITCODE -ne 0) { throw 'Không đọc được DB đã khôi phục.' }
    Write-Output 'PASS: dump đã khôi phục và đọc được trên DB riêng; không ghi đè DB đang dùng.'
} finally {
    if ($taskCreated) {
        & (Join-Path $taskBin 'dropdb.exe') -h 127.0.0.1 -p $taskConfig.port -U $taskConfig.username $taskDatabase
        if ($LASTEXITCODE -ne 0) { Write-Warning ('Cần kiểm tra và dọn DB khôi phục: ' + $taskDatabase) }
    }
    $env:PGPASSWORD = $taskPreviousPassword
}
