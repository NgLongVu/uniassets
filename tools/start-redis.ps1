$ErrorActionPreference = 'Stop'
$redisRoot = Split-Path -Parent $PSScriptRoot
$redisVersion = '8.2.10'
$redisFolder = Join-Path $redisRoot ".tools/redis-$redisVersion/Redis-$redisVersion-Windows-x64-msys2"
$redisServer = Join-Path $redisFolder 'redis-server.exe'
if (-not (Test-Path -LiteralPath $redisServer)) {
    $redisArchive = Join-Path $redisRoot ".tools/downloads/Redis-$redisVersion-Windows-x64-msys2.zip"
    New-Item -ItemType Directory -Force (Split-Path $redisArchive) | Out-Null
    Write-Output 'Đang tải Redis portable...'
    Invoke-WebRequest "https://github.com/redis-windows/redis-windows/releases/download/$redisVersion/Redis-$redisVersion-Windows-x64-msys2.zip" -OutFile $redisArchive -TimeoutSec 60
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
function Test-UniAssetsRedis {
    $client = [System.Net.Sockets.TcpClient]::new()
    try {
        if (-not $client.ConnectAsync('127.0.0.1', [int]$redisSettings.port).Wait(1000)) { return $false }
        $stream = $client.GetStream()
        $stream.ReadTimeout = 1000
        $stream.WriteTimeout = 1000
        $reader = [System.IO.StreamReader]::new($stream, [System.Text.Encoding]::ASCII)
        try {
            # Password is validated as hex above; inline Redis commands are safe here.
            $auth = [System.Text.Encoding]::ASCII.GetBytes("AUTH $($redisSettings.password)`r`n")
            $stream.Write($auth, 0, $auth.Length)
            if ($reader.ReadLine() -ne '+OK') { return $false }
            $ping = [System.Text.Encoding]::ASCII.GetBytes("PING`r`n")
            $stream.Write($ping, 0, $ping.Length)
            return $reader.ReadLine() -eq '+PONG'
        } finally { $reader.Dispose() }
    } catch { return $false }
    finally { $client.Dispose() }
}
Write-Output 'Đang kiểm tra Redis local...'
if (-not (Test-UniAssetsRedis)) {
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
        $redisStart = [System.Diagnostics.ProcessStartInfo]::new()
        $redisStart.FileName = $redisServer
        $redisStart.ArgumentList.Add('redis.conf')
        $redisStart.WorkingDirectory = $redisLocal
        $redisStart.UseShellExecute = $false
        $redisStart.CreateNoWindow = $true
        $redisProcess = [System.Diagnostics.Process]::Start($redisStart)
        $redisUntil = [DateTime]::UtcNow.AddSeconds(12)
        do {
            Start-Sleep -Milliseconds 150
            $redisReady = Test-UniAssetsRedis
        } while (-not $redisReady -and [DateTime]::UtcNow -lt $redisUntil -and -not $redisProcess.HasExited)
        if (-not $redisReady) { throw 'Redis không khởi động được. Xem .local/redis/redis.log; kiểm tra cổng 56379 và cấu hình .local/redis-development.json.' }
}
Write-Output 'Redis 8.2.10 ready on 127.0.0.1:56379 (authenticated, cache-only, maxmemory 128 MB).'
