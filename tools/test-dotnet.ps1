param([switch]$BrowserOnly)
$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'use-dev-tools.ps1')
$taskRoot = Split-Path -Parent $PSScriptRoot
Push-Location $taskRoot
try {
    npm.cmd --prefix web run build
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    if ($BrowserOnly) {
        dotnet test tests/UniAssets.IntegrationTests --no-restore -m:1 -nr:false -p:UseSharedCompilation=false --filter 'FullyQualifiedName~BrowserLoginAndLogout' --verbosity minimal
    } else {
        npm.cmd --prefix web test
        if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
        dotnet test UniAssets.sln --no-restore -m:1 -nr:false -p:UseSharedCompilation=false --verbosity minimal
    }
    $taskExitCode = $LASTEXITCODE
} finally { Pop-Location }
exit $taskExitCode
