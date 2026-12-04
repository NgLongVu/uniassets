# Đọc SQL Server đã cấu hình cho máy này; mặc định LocalDB như start-sqlserver.ps1.
$taskTargetFile = Join-Path (Split-Path -Parent $PSScriptRoot) '.local/sqlserver-development.json'
$taskTargetConnection = 'Server=(localdb)\MSSQLLocalDB;Database=UniAssets;Integrated Security=true;TrustServerCertificate=true'
if ($env:UNIASSETS_SQL_CONNECTION) { $taskTargetConnection = $env:UNIASSETS_SQL_CONNECTION }
elseif (Test-Path -LiteralPath $taskTargetFile) {
    $taskTargetConnection = (Get-Content -LiteralPath $taskTargetFile -Raw | ConvertFrom-Json).connectionString
}
$taskTargetBuilder = [System.Data.SqlClient.SqlConnectionStringBuilder]::new($taskTargetConnection)
$taskSqlServerName = $taskTargetBuilder.DataSource
$taskSqlDatabaseName = if ($taskTargetBuilder.InitialCatalog) { $taskTargetBuilder.InitialCatalog } else { 'UniAssets' }
if ($taskSqlDatabaseName -notmatch '^[A-Za-z0-9_]+$') { throw "Tên database không an toàn: $taskSqlDatabaseName" }
# Tham số sqlcmd; mật khẩu SQL đi qua biến môi trường, không nằm trên dòng lệnh.
$taskSqlcmdArgs = @('-S', $taskSqlServerName, '-b', '-C')
if ($taskTargetBuilder.IntegratedSecurity) { $taskSqlcmdArgs += '-E' }
else {
    $taskSqlcmdArgs += @('-U', $taskTargetBuilder.UserID)
    $env:SQLCMDPASSWORD = $taskTargetBuilder.Password
}
