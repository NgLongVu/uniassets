$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
if (-not (Get-Command SqlLocalDB.exe -ErrorAction SilentlyContinue)) { throw 'Cần cài SQL Server Express LocalDB hoặc cấu hình SQL Server riêng.' }
& SqlLocalDB.exe start MSSQLLocalDB
if ($LASTEXITCODE -ne 0) { throw 'Không khởi động được LocalDB.' }
$taskConfig = Join-Path $taskRoot '.local/sqlserver-development.json'
if (-not (Test-Path -LiteralPath $taskConfig)) {
    New-Item -ItemType Directory -Path (Split-Path -Parent $taskConfig) -Force | Out-Null
    @{ connectionString='Server=(localdb)\MSSQLLocalDB;Database=UniAssets;Integrated Security=true;TrustServerCertificate=true' } |
        ConvertTo-Json | Set-Content -LiteralPath $taskConfig -Encoding utf8
}
Write-Output 'SQL Server LocalDB đã chạy. SSMS: (localdb)\MSSQLLocalDB, Windows Authentication, database UniAssets.'
