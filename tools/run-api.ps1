$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'use-dev-tools.ps1')
if (-not $env:ConnectionStrings__Main) { . (Join-Path $PSScriptRoot 'load-local-config.ps1') }
if (-not $env:ASPNETCORE_ENVIRONMENT) { $env:ASPNETCORE_ENVIRONMENT = 'Development' }
if (-not $env:ASPNETCORE_URLS) { $env:ASPNETCORE_URLS = 'http://127.0.0.1:5180' }
dotnet run --project (Join-Path $PSScriptRoot '..\src\UniAssets.Api') --no-launch-profile --no-build
exit $LASTEXITCODE
