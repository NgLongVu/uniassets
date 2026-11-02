param([switch]$NoBrowser)
$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'use-dev-tools.ps1')
Push-Location $taskRoot
$taskApiProcess = $null
$taskWebProcess = $null
$taskStartupLock = $null
$taskWebUrl = 'http://127.0.0.1:4200/'

function Get-UniAssetsListener([int]$Port) {
    $listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $listener) { return $false }
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
    $insideProject = ($process.ExecutablePath -and $process.ExecutablePath.StartsWith($taskRoot + '\', [StringComparison]::OrdinalIgnoreCase)) -or
        ($process.CommandLine -and $process.CommandLine.Contains($taskRoot, [StringComparison]::OrdinalIgnoreCase))
    $expected = if ($Port -eq 5180) { $process.Name -eq 'UniAssets.Api.exe' } else {
        $process.Name -eq 'node.exe' -and $process.CommandLine -match '(@angular[\\/]cli[\\/]bin[\\/]ng\.js|serve-preview\.cjs)'
    }
    if (-not ($insideProject -and $expected)) { throw "Cổng $Port đang được chương trình khác sử dụng. Hãy dừng chương trình đó rồi chạy lại; UniAssets không tự tắt tiến trình khác." }
    return $true
}
function Wait-UniAssetsReady([string]$Url, [System.Diagnostics.Process]$Process, [string]$Name) {
    $until = [DateTime]::UtcNow.AddMinutes(3)
    do {
        if ($Process -and $Process.HasExited) { throw "$Name đã dừng. Xem log trong .local." }
        try {
            $response = Invoke-WebRequest $Url -TimeoutSec 2 -UseBasicParsing
            if ($response.StatusCode -eq 200 -and ($Name -ne 'API' -or ($response.Content | ConvertFrom-Json).status -eq 'ready')) { return }
        } catch { }
        Start-Sleep -Milliseconds 500
    } while ([DateTime]::UtcNow -lt $until)
    throw "$Name chưa sẵn sàng sau 3 phút. Xem .local/api.stderr.log hoặc .local/web.stderr.log."
}
try {
    $taskExistingApi = Get-UniAssetsListener 5180
    $taskExistingWeb = Get-UniAssetsListener 4200
    if (-not ($taskExistingApi -and $taskExistingWeb)) {
        New-Item -ItemType Directory -Force (Join-Path $taskRoot '.local') | Out-Null
        try { $taskStartupLock = [System.IO.File]::Open((Join-Path $taskRoot '.local/startup.lock'), [System.IO.FileMode]::OpenOrCreate, [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None) }
        catch [System.IO.IOException] { Write-Output 'Một phiên UniAssets đang khởi động. Chờ cửa sổ đó báo sẵn sàng; không cần chạy thêm npm start.'; return }
    }
    & (Join-Path $PSScriptRoot 'start-sqlserver.ps1')
    try { & (Join-Path $PSScriptRoot 'start-redis.ps1') }
    catch {
        # Redis stores optional read caches; SQL Server remains authoritative.
        $env:Redis__Enabled = 'false'
        Write-Warning 'Redis chưa khởi động được. Phiên local tiếp tục dùng SQL Server trực tiếp và tạm tắt cache. Xem .local/redis/redis.log.'
    }
    . (Join-Path $PSScriptRoot 'load-local-config.ps1')
    if (-not $taskExistingApi) {
        if (-not (Test-Path 'src/UniAssets.Api/obj/project.assets.json')) {
            dotnet restore UniAssets.sln --locked-mode
            if ($LASTEXITCODE -ne 0) { throw 'Không khôi phục được thư viện .NET.' }
        }
        Write-Output 'Đang build API...'
        dotnet build src/UniAssets.Api --no-restore -m:1 -nr:false -p:UseSharedCompilation=false --tl:off --verbosity quiet
        if ($LASTEXITCODE -ne 0) { throw 'Build API thất bại. Xem lỗi phía trên.' }
        dotnet run --project src/UniAssets.Api --no-launch-profile --no-build -- --migrate
        if ($LASTEXITCODE -ne 0) { throw 'Migration thất bại.' }
        $taskApiProcess = Start-Process -FilePath (Get-Command dotnet).Source -ArgumentList @('run','--project','src/UniAssets.Api','--no-launch-profile','--no-build') -WorkingDirectory $taskRoot -WindowStyle Hidden -PassThru -RedirectStandardOutput '.local/api.stdout.log' -RedirectStandardError '.local/api.stderr.log'
    }
    Wait-UniAssetsReady 'http://127.0.0.1:5180/health/ready' $taskApiProcess 'API'
    if (-not $taskExistingWeb) {
        if (-not (Test-Path 'web/node_modules/@angular/cli/bin/ng.js')) {
            npm.cmd --prefix web ci
            if ($LASTEXITCODE -ne 0) { throw 'Không cài được thư viện giao diện Angular.' }
        }
        Write-Output 'Đang khởi động giao diện Angular...'
        # Quote the CLI path because the project folder contains spaces.
        $taskNgCli = Join-Path $taskRoot 'web/node_modules/@angular/cli/bin/ng.js'
        $taskWebProcess = Start-Process -FilePath (Get-Command node).Source -ArgumentList @(('"' + $taskNgCli + '"'),'serve','--host','127.0.0.1','--port','4200','--proxy-config','proxy.conf.json') -WorkingDirectory (Join-Path $taskRoot 'web') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $taskRoot '.local/web.stdout.log') -RedirectStandardError (Join-Path $taskRoot '.local/web.stderr.log')
    }
    Wait-UniAssetsReady $taskWebUrl $taskWebProcess 'Giao diện'
    Write-Output "UniAssets sẵn sàng: $taskWebUrl"
    if (-not $NoBrowser) {
        try { Start-Process $taskWebUrl }
        catch { Write-Warning "Không tự mở được trình duyệt. Ứng dụng vẫn chạy tại $taskWebUrl" }
    }
    if ($taskExistingApi -and $taskExistingWeb) {
        Write-Output 'Đã mở lại phiên UniAssets đang chạy.'
        return
    }
    Write-Output 'Giữ cửa sổ này khi sử dụng. Nhấn Ctrl+C để dừng API/giao diện do phiên này khởi động. Log ở .local/api.stdout.log và .local/web.stdout.log.'
    while ($true) {
        if (($taskApiProcess -and $taskApiProcess.HasExited) -or ($taskWebProcess -and $taskWebProcess.HasExited)) { throw 'API hoặc giao diện đã dừng. Xem log trong .local rồi chạy lại npm start.' }
        Start-Sleep -Seconds 1
    }
} finally {
    foreach ($taskOwnedProcess in @($taskWebProcess, $taskApiProcess)) {
        if ($taskOwnedProcess -and -not $taskOwnedProcess.HasExited) { $taskOwnedProcess.Kill($true); $taskOwnedProcess.WaitForExit() }
    }
    if ($taskStartupLock) { $taskStartupLock.Dispose() }
    Pop-Location
}
