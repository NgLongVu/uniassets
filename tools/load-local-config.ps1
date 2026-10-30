. (Join-Path $PSScriptRoot 'use-dev-tools.ps1')
$taskConfigFile = Join-Path (Split-Path -Parent $PSScriptRoot) '.local\development.json'
if (-not (Test-Path $taskConfigFile)) { throw 'Chạy tools/start-postgres.ps1 hoặc đặt ConnectionStrings__Main cho PostgreSQL riêng.' }
$taskConfig = Get-Content -LiteralPath $taskConfigFile -Raw | ConvertFrom-Json
$env:ConnectionStrings__Main = 'Host=127.0.0.1;Port=' + $taskConfig.port + ';Database=' + $taskConfig.database + ';Username=' + $taskConfig.username + ';Password=' + $taskConfig.password
$env:ASPNETCORE_ENVIRONMENT = 'Development'
$env:ASPNETCORE_URLS = 'http://127.0.0.1:5180'
