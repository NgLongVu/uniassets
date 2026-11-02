$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
$taskConfigPath = Join-Path $taskRoot '.local/sqlserver-development.json'
if (-not (Test-Path -LiteralPath $taskConfigPath)) {
    New-Item -ItemType Directory -Path (Split-Path -Parent $taskConfigPath) -Force | Out-Null
    @{ connectionString = 'Server=(localdb)\MSSQLLocalDB;Database=UniAssets;Integrated Security=true;TrustServerCertificate=true' } |
        ConvertTo-Json | Set-Content -LiteralPath $taskConfigPath -Encoding utf8
}
$taskSqlConfig = Get-Content -LiteralPath $taskConfigPath -Raw | ConvertFrom-Json
$taskSqlBuilder = [System.Data.SqlClient.SqlConnectionStringBuilder]::new($taskSqlConfig.connectionString)
$taskSqlServer = $taskSqlBuilder.DataSource
if ($taskSqlServer -match '^\(localdb\)\\(.+)$') {
    if (-not (Get-Command SqlLocalDB.exe -ErrorAction SilentlyContinue)) { throw 'Chưa có SQL Server LocalDB. Cài LocalDB hoặc cấu hình SQL Express trong .local/sqlserver-development.json.' }
    & SqlLocalDB.exe start $Matches[1]
    if ($LASTEXITCODE -ne 0) { throw 'Không khởi động được LocalDB đã cấu hình.' }
} elseif ($taskSqlServer -match ('^(\.|localhost|127\.0\.0\.1|' + [regex]::Escape($env:COMPUTERNAME) + ')(\\([^,]+))?$')) {
    $taskSqlServiceName = if ($Matches[3]) { 'MSSQL$' + $Matches[3] } else { 'MSSQLSERVER' }
    $taskSqlService = Get-Service -Name $taskSqlServiceName -ErrorAction SilentlyContinue
    if ($taskSqlService -and $taskSqlService.Status -ne 'Running') {
        try { Start-Service -Name $taskSqlServiceName -ErrorAction Stop }
        catch { throw "SQL Server đang dừng. Mở Services và Start dịch vụ $taskSqlServiceName, rồi chạy lại." }
    }
}
# Check the server without requiring the application database to exist yet.
$taskSqlDatabase = $taskSqlBuilder.InitialCatalog
$taskSqlBuilder['Initial Catalog'] = 'master'
$taskSqlBuilder['Connect Timeout'] = 10
$taskSqlConnection = [System.Data.SqlClient.SqlConnection]::new($taskSqlBuilder.ConnectionString)
try { $taskSqlConnection.Open() }
catch { throw "Không kết nối được SQL Server $taskSqlServer. Kiểm tra dịch vụ và cấu hình trong .local/sqlserver-development.json." }
finally { $taskSqlConnection.Dispose() }
Write-Output "SQL Server sẵn sàng: $taskSqlServer; database: $taskSqlDatabase."
