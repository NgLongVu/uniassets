$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'use-dev-tools.ps1')
Push-Location $taskRoot
$taskApiProcess = $null
try {
    foreach ($taskPort in @(5180,4200)) {
        if (Get-NetTCPConnection -LocalPort $taskPort -State Listen -ErrorAction SilentlyContinue) {
            throw "Cổng $taskPort đang được sử dụng. Dừng phiên chạy trước khi npm start."
        }
    }
    & (Join-Path $PSScriptRoot 'start-sqlserver.ps1')
    & (Join-Path $PSScriptRoot 'start-redis.ps1')
    dotnet build UniAssets.sln --no-restore -m:1 -nr:false -p:UseSharedCompilation=false --verbosity quiet
    if ($LASTEXITCODE -ne 0) { throw 'Build thất bại; chạy dotnet restore UniAssets.sln nếu chưa khôi phục package.' }
    . (Join-Path $PSScriptRoot 'load-local-config.ps1')
    dotnet run --project src/UniAssets.Api --no-launch-profile --no-build -- --migrate
    if ($LASTEXITCODE -ne 0) { throw 'Migration thất bại.' }
    $taskApiProcess = Start-Process -FilePath (Get-Command dotnet).Source -ArgumentList @('run','--project','src/UniAssets.Api','--no-launch-profile','--no-build') -WorkingDirectory $taskRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $taskRoot '.local/api.stdout.log') -RedirectStandardError (Join-Path $taskRoot '.local/api.stderr.log')
    $taskReady = $false
    for ($taskAttempt = 0; $taskAttempt -lt 30; $taskAttempt++) {
        if ($taskApiProcess.HasExited) { throw 'API đã dừng; xem .local/api.stderr.log.' }
        try { $taskReady = (Invoke-RestMethod 'http://127.0.0.1:5180/health/ready' -TimeoutSec 1).status -eq 'ready' } catch { }
        if ($taskReady) { break }
        Start-Sleep -Milliseconds 500
    }
    if (-not $taskReady) { throw 'API chưa sẵn sàng; xem .local/api.stdout.log.' }
    Write-Output 'API dùng SQL Server đã sẵn sàng. Mở http://127.0.0.1:4200/ sau khi Angular khởi động. Ctrl+C để dừng phiên.'
    npm.cmd --prefix web start
    $taskCode = $LASTEXITCODE
} finally {
    if ($taskApiProcess -and -not $taskApiProcess.HasExited) { $taskApiProcess.Kill($true); $taskApiProcess.WaitForExit() }
    Pop-Location
}
exit $taskCode
