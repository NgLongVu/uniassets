$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
$dataDir = Join-Path $taskRoot '.local\postgresql'
$pgCtl = Join-Path $taskRoot '.tools\postgresql\pgsql\bin\pg_ctl.exe'
if (-not (Test-Path (Join-Path $dataDir 'PG_VERSION'))) { throw 'Không tìm thấy PostgreSQL portable của dự án.' }
& $pgCtl -D $dataDir -m fast -w stop
if ($LASTEXITCODE -ne 0) { throw 'Không dừng được PostgreSQL portable.' }
