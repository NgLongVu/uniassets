. (Join-Path $PSScriptRoot 'use-dev-tools.ps1')
$taskConfigFile = Join-Path (Split-Path -Parent $PSScriptRoot) '.local/sqlserver-development.json'
if (-not (Test-Path $taskConfigFile)) { throw 'Chạy tools/start-sqlserver.ps1 để chuẩn bị SQL Server.' }
$taskConfig = Get-Content -LiteralPath $taskConfigFile -Raw | ConvertFrom-Json
$env:Database__Provider = 'SqlServer'
$env:ConnectionStrings__Main = $taskConfig.connectionString
$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:ASPNETCORE_URLS = 'http://127.0.0.1:5180'

$taskRedisFile = Join-Path (Split-Path -Parent $PSScriptRoot) '.local/redis-development.json'
if ((Test-Path -LiteralPath $taskRedisFile) -and -not $env:Redis__Connection -and $env:Redis__Enabled -ne 'false') {
    $taskRedis = Get-Content -LiteralPath $taskRedisFile -Raw | ConvertFrom-Json
    $env:Redis__Enabled = 'true'
    $env:Redis__Connection = '127.0.0.1:' + $taskRedis.port + ',password=' + $taskRedis.password
}
