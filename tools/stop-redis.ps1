$ErrorActionPreference = 'Stop'
$redisRoot = Split-Path -Parent $PSScriptRoot
$redisSettingsPath = Join-Path $redisRoot '.local/redis-development.json'
if (-not (Test-Path -LiteralPath $redisSettingsPath)) { throw 'No local Redis configuration; refusing to stop an unknown server.' }
$redisSettings = Get-Content -LiteralPath $redisSettingsPath -Raw | ConvertFrom-Json
if ($redisSettings.port -ne 56379) { throw 'Unexpected local Redis port.' }
$redisPreviousAuth = $env:REDISCLI_AUTH
try {
    $env:REDISCLI_AUTH = $redisSettings.password
    & (Join-Path $redisRoot '.tools/redis-8.2.10/Redis-8.2.10-Windows-x64-msys2/redis-cli.exe') -h 127.0.0.1 -p $redisSettings.port SHUTDOWN NOSAVE
    if ($LASTEXITCODE -ne 0) { throw 'Redis shutdown was not successful.' }
    Write-Output 'Stopped the local development Redis instance.'
} finally { $env:REDISCLI_AUTH = $redisPreviousAuth }
