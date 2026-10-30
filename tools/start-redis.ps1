$ErrorActionPreference = 'Stop'
$redisRoot = Split-Path -Parent $PSScriptRoot
$redisVersion = '8.2.10'
$redisFolder = Join-Path $redisRoot ".tools/redis-$redisVersion/Redis-$redisVersion-Windows-x64-msys2"
$redisServer = Join-Path $redisFolder 'redis-server.exe'
if (-not (Test-Path -LiteralPath $redisServer)) {
    $redisArchive = Join-Path $redisRoot ".tools/downloads/Redis-$redisVersion-Windows-x64-msys2.zip"
    New-Item -ItemType Directory -Force (Split-Path $redisArchive) | Out-Null
    Invoke-WebRequest "https://github.com/redis-windows/redis-windows/releases/download/$redisVersion/Redis-$redisVersion-Windows-x64-msys2.zip" -OutFile $redisArchive
    if ((Get-FileHash -LiteralPath $redisArchive -Algorithm SHA256).Hash.ToLowerInvariant() -ne '281f180eaba420f43eb18d655197d55bf804eb692bc55209264bfb284da3850f') {
        throw 'Redis archive SHA-256 does not match the pinned release.'
    }
    Expand-Archive -LiteralPath $redisArchive -DestinationPath (Join-Path $redisRoot ".tools/redis-$redisVersion") -Force
}
$redisLocal = Join-Path $redisRoot '.local/redis'
New-Item -ItemType Directory -Force $redisLocal | Out-Null
$redisSettingsPath = Join-Path $redisRoot '.local/redis-development.json'
if (-not (Test-Path -LiteralPath $redisSettingsPath)) {
    @{ port = 56379; password = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)); version = $redisVersion } |
        ConvertTo-Json | Set-Content -LiteralPath $redisSettingsPath -Encoding utf8
}
$redisSettings = Get-Content -LiteralPath $redisSettingsPath -Raw | ConvertFrom-Json
if ($redisSettings.port -ne 56379 -or $redisSettings.password -notmatch '^[A-Fa-f0-9]{64}$') { throw 'Unexpected local Redis configuration.' }
$redisPreviousAuth = $env:REDISCLI_AUTH
try {
    $env:REDISCLI_AUTH = $redisSettings.password
    $redisCli = Join-Path $redisFolder 'redis-cli.exe'
    $redisPong = & $redisCli -h 127.0.0.1 -p $redisSettings.port PING 2>$null
    if ($redisPong -ne 'PONG') {
        @"
bind 127.0.0.1
protected-mode yes
port 56379
requirepass $($redisSettings.password)
save ""
appendonly no
maxmemory 128mb
maxmemory-policy allkeys-lru
daemonize no
logfile "redis.log"
"@ | Set-Content -LiteralPath (Join-Path $redisLocal 'redis.conf') -Encoding utf8NoBOM
        $redisProcess = Start-Process -FilePath $redisServer -ArgumentList 'redis.conf' -WorkingDirectory $redisLocal -WindowStyle Hidden -PassThru
        $redisUntil = [DateTime]::UtcNow.AddSeconds(12)
        do {
            Start-Sleep -Milliseconds 150
            $redisPong = & $redisCli -h 127.0.0.1 -p $redisSettings.port PING 2>$null
        } while ($redisPong -ne 'PONG' -and [DateTime]::UtcNow -lt $redisUntil -and -not $redisProcess.HasExited)
        if ($redisPong -ne 'PONG') { throw 'Redis did not start. Inspect .local/redis/redis.log; no system service was installed.' }
    }
    Write-Output 'Redis 8.2.10 ready on 127.0.0.1:56379 (authenticated, cache-only, maxmemory 128 MB).'
} finally { $env:REDISCLI_AUTH = $redisPreviousAuth }
