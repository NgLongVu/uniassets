using Microsoft.EntityFrameworkCore;

namespace UniAssets.Infrastructure.Persistence;

public static class DatabaseProvider
{
    public static void Configure(DbContextOptionsBuilder options, string connection, string? provider)
    {
        if (provider == "PostgreSQL") options.UseNpgsql(connection);
        else if (provider is null or "SqlServer") options.UseSqlServer(connection,
            sql => sql.MigrationsAssembly("UniAssets.SqlServer.Migrations"));
        else throw new InvalidOperationException("Database:Provider không hợp lệ.");
        options.UseOpenIddict();
    }

    public static string TransactionLock(string resource) => $"""
        DECLARE @result int;
        EXEC @result = sys.sp_getapplock @Resource=N'UniAssets:{resource}',
            @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=15000;
        IF @result < 0 THROW 51001, 'Khong lay duoc khoa giao dich.', 1;
        """;
}
