$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
$pgBin = Join-Path $taskRoot '.tools\postgresql\pgsql\bin'
if (-not (Test-Path (Join-Path $pgBin 'initdb.exe'))) { throw 'Thiếu PostgreSQL portable. Có thể dùng deploy/compose.yaml thay thế; xem docs/Phat_trien_dotnet.md.' }
$localDir = Join-Path $taskRoot '.local'
$dataDir = Join-Path $localDir 'postgresql'
$configFile = Join-Path $localDir 'development.json'
New-Item -ItemType Directory -Path $localDir -Force | Out-Null
if (-not (Test-Path $configFile)) {
    $password = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
    @{ username='uniassets_dev'; password=$password; port=55432; database='uniassets_dev' } |
        ConvertTo-Json | Set-Content -LiteralPath $configFile -Encoding utf8
}
$config = Get-Content -LiteralPath $configFile -Raw | ConvertFrom-Json
if (-not (Test-Path (Join-Path $dataDir 'PG_VERSION'))) {
    $passwordFile = Join-Path $localDir 'postgres-init-password.tmp'
    try {
        $config.password | Set-Content -LiteralPath $passwordFile -Encoding utf8NoBOM
        & (Join-Path $pgBin 'initdb.exe') -D $dataDir -U $config.username --pwfile=$passwordFile --auth=scram-sha-256 --encoding=UTF8 --locale=C
        if ($LASTEXITCODE -ne 0) { throw 'initdb thất bại.' }
    } finally { Remove-Item -LiteralPath $passwordFile -ErrorAction SilentlyContinue }
}
& (Join-Path $pgBin 'pg_ctl.exe') status -D $dataDir *> $null
if ($LASTEXITCODE -ne 0) {
    $arguments = '-D "' + $dataDir + '" -l "' + (Join-Path $localDir 'postgresql.log') + '" -o "-h 127.0.0.1 -p ' + $config.port + '" -w start'
    $process = Start-Process -FilePath (Join-Path $pgBin 'pg_ctl.exe') -ArgumentList $arguments -WindowStyle Hidden -PassThru
    if (-not $process.WaitForExit(30000)) { throw 'Hết thời gian chờ pg_ctl; kiểm tra .local/postgresql.log.' }
    if ($process.ExitCode -ne 0) { throw 'Không khởi động được PostgreSQL; xem .local/postgresql.log.' }
}
$previousPassword = $env:PGPASSWORD
try {
    $env:PGPASSWORD = $config.password
    $exists = & (Join-Path $pgBin 'psql.exe') -h 127.0.0.1 -p $config.port -U $config.username -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname='uniassets_dev'"
    if ($LASTEXITCODE -ne 0) { throw 'Không kết nối được PostgreSQL portable.' }
    if ($exists -ne '1') {
        & (Join-Path $pgBin 'createdb.exe') -h 127.0.0.1 -p $config.port -U $config.username uniassets_dev
        if ($LASTEXITCODE -ne 0) { throw 'Không tạo được database phát triển.' }
    }
} finally { $env:PGPASSWORD = $previousPassword }
Write-Output 'PostgreSQL phát triển sẵn sàng tại 127.0.0.1:55432. Thông tin kết nối nằm trong .local/development.json (đã ignore).'
