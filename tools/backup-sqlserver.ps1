param([switch]$VerifyRestore)
$ErrorActionPreference = 'Stop'
$taskRoot = Split-Path -Parent $PSScriptRoot
$taskDirectory = Join-Path $taskRoot '.local/backups'
New-Item -ItemType Directory -Path $taskDirectory -Force | Out-Null
$taskBackup = Join-Path $taskDirectory ('uniassets_sqlserver_' + [DateTime]::UtcNow.ToString('yyyyMMdd_HHmmss_fff') + '.bak')
$taskEscapedBackup = $taskBackup.Replace("'", "''")
. (Join-Path $PSScriptRoot 'sqlserver-target.ps1')
Write-Output "Sao lưu [$taskSqlDatabaseName] trên $taskSqlServerName"
$taskSql = "BACKUP DATABASE [$taskSqlDatabaseName] TO DISK=N'$taskEscapedBackup' WITH COPY_ONLY, CHECKSUM; RESTORE VERIFYONLY FROM DISK=N'$taskEscapedBackup' WITH CHECKSUM;"
& sqlcmd @taskSqlcmdArgs -Q $taskSql
if ($LASTEXITCODE -ne 0) { throw 'Backup SQL Server hoặc VERIFYONLY thất bại.' }
if ($VerifyRestore) {
    $taskRestore = 'uniassets_restore_' + [Guid]::NewGuid().ToString('N')
    if ($taskRestore -notmatch '^uniassets_restore_[a-f0-9]{32}$') { throw 'Tên database restore không an toàn.' }
    $taskData = (Join-Path $taskDirectory ($taskRestore + '.mdf')).Replace("'", "''")
    $taskLog = (Join-Path $taskDirectory ($taskRestore + '_log.ldf')).Replace("'", "''")
    try {
        $taskSql = @"
DECLARE @data sysname, @log sysname, @sql nvarchar(max);
SELECT @data=name FROM sys.master_files WHERE database_id=DB_ID(N'$taskSqlDatabaseName') AND type=0;
SELECT @log=name FROM sys.master_files WHERE database_id=DB_ID(N'$taskSqlDatabaseName') AND type=1;
SET @sql=N'RESTORE DATABASE [$taskRestore] FROM DISK=N''$taskEscapedBackup'' WITH MOVE '+QUOTENAME(@data,'''')+N' TO N''$taskData'', MOVE '+QUOTENAME(@log,'''')+N' TO N''$taskLog'', CHECKSUM';
EXEC(@sql);
SELECT (SELECT COUNT(*) FROM [$taskRestore].dbo.PublishedAssets) AS PublishedRows,
       (SELECT COUNT(*) FROM [$taskRestore].dbo.AspNetUsers) AS Accounts,
       (SELECT COUNT(*) FROM [$taskRestore].dbo.RoleGrants) AS Grants;
DBCC CHECKDB (N'$taskRestore') WITH NO_INFOMSGS;
"@
        & sqlcmd @taskSqlcmdArgs -Q $taskSql
        if ($LASTEXITCODE -ne 0) { throw 'Phục hồi hoặc CHECKDB bản sao thất bại.' }
    } finally {
        & sqlcmd @taskSqlcmdArgs -Q "IF DB_ID(N'$taskRestore') IS NOT NULL BEGIN ALTER DATABASE [$taskRestore] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [$taskRestore]; END"
        if ($LASTEXITCODE -ne 0) { throw 'Không dọn được database restore riêng.' }
    }
}
Write-Output $taskBackup
