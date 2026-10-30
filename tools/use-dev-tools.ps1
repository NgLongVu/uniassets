# Dot-source this script: . ./tools/use-dev-tools.ps1
$taskRoot = Split-Path -Parent $PSScriptRoot
$taskDotnet = Join-Path $taskRoot '.tools\dotnet'
$taskNode = Join-Path $taskRoot '.tools\node-v24.22.2-win-x64'
if (Test-Path (Join-Path $taskDotnet 'dotnet.exe')) {
    $env:DOTNET_ROOT = $taskDotnet
    $env:PATH = $taskDotnet + ';' + $env:PATH
}
if (Test-Path (Join-Path $taskNode 'node.exe')) { $env:PATH = $taskNode + ';' + $env:PATH }
$env:DOTNET_CLI_HOME = Join-Path $taskRoot '.tools\dotnet-home'
$env:NUGET_PACKAGES = Join-Path $taskRoot '.tools\nuget-packages'
$env:npm_config_cache = Join-Path $taskRoot '.tools\npm-cache'
$env:DOTNET_CLI_TELEMETRY_OPTOUT = '1'
$env:DOTNET_SKIP_FIRST_TIME_EXPERIENCE = '1'
$env:MSBuildEnableWorkloadResolver = 'false'
