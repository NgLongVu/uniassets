-- Server: DESKTOP-RT1K5NV\SQLEXPRESS
-- SQL Server 2016+ / SSMS. Chay file nay truoc.
USE [master];
GO
IF DB_ID(N'UniAssets') IS NULL
BEGIN
    EXEC(N'CREATE DATABASE [UniAssets];');
    PRINT N'Da tao database UniAssets.';
END
ELSE
    PRINT N'Database UniAssets da ton tai; khong xoa hoac thay doi du lieu.';
GO
