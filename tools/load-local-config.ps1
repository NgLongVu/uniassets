. (Join-Path $PSScriptRoot 'use-dev-tools.ps1')
$taskConfigFile = Join-Path (Split-Path -Parent $PSScriptRoot) '.local\development.json'
if (-not (Test-Path $taskConfigFile)) { throw 'Chạy tools/start-postgres.ps1 hoặc đặt ConnectionStrings__Main cho PostgreSQL riêng.' }
$taskConfig = Get-Content -LiteralPath $taskConfigFile -Raw | ConvertFrom-Json
$env:ConnectionStrings__Main = 'Host=127.0.0.1;Port=' + $taskConfig.port + ';Database=' + $taskConfig.database + ';Username=' + $taskConfig.username + ';Password=' + $taskConfig.password
$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:ASPNETCORE_URLS = 'http://127.0.0.1:5180'

$taskRedisFile = Join-Path (Split-Path -Parent $PSScriptRoot) '.local/redis-development.json'
if ((Test-Path -LiteralPath $taskRedisFile) -and -not $env:Redis__Connection -and $env:Redis__Enabled -ne 'false') {
    $taskRedis = Get-Content -LiteralPath $taskRedisFile -Raw | ConvertFrom-Json
    $env:Redis__Enabled = 'true'
    $env:Redis__Connection = '127.0.0.1:' + $taskRedis.port + ',password=' + $taskRedis.password
}
