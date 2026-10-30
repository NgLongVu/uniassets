param([string]$OutputDirectory = '.local/backups')
$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
$taskConfig = Get-Content -LiteralPath (Join-Path $taskRoot '.local/development.json') -Raw | ConvertFrom-Json
$taskDirectory = [IO.Path]::GetFullPath((Join-Path $taskRoot $OutputDirectory))
$taskAllowed = [IO.Path]::GetFullPath((Join-Path $taskRoot '.local')) + [IO.Path]::DirectorySeparatorChar
if (-not $taskDirectory.StartsWith($taskAllowed, [StringComparison]::OrdinalIgnoreCase)) { throw 'Backup local phải lưu bên trong .local đã được Git ignore.' }
New-Item -ItemType Directory -Path $taskDirectory -Force | Out-Null
$taskBackup = Join-Path $taskDirectory ('uniassets_' + [DateTime]::UtcNow.ToString('yyyyMMdd_HHmmss_fff') + '.dump')
$taskTool = Join-Path $taskRoot '.tools/postgresql/pgsql/bin/pg_dump.exe'
$taskPreviousPassword = $env:PGPASSWORD
try {
    $env:PGPASSWORD = $taskConfig.password
    & $taskTool -h 127.0.0.1 -p $taskConfig.port -U $taskConfig.username -d $taskConfig.database -Fc --no-owner --no-acl -f $taskBackup
    if ($LASTEXITCODE -ne 0) { throw 'pg_dump không hoàn thành.' }
    Write-Output $taskBackup
} finally { $env:PGPASSWORD = $taskPreviousPassword }
