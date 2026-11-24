using Microsoft.EntityFrameworkCore;

namespace UniAssets.Infrastructure.Persistence;

public static class DatabaseProvider
{
    public static void Configure(DbContextOptionsBuilder options, string connection, string? provider)
    {
        if (provider is not (null or "SqlServer"))
            throw new InvalidOperationException("UniAssets chỉ hỗ trợ Database:Provider=SqlServer.");
        options.UseSqlServer(connection, sql => sql.MigrationsAssembly("UniAssets.SqlServer.Migrations"));
        options.UseOpenIddict();
    }

    public static string TransactionLock(string resource) => $"""
        DECLARE @result int;
        EXEC @result = sys.sp_getapplock @Resource=N'UniAssets:{resource}',
            @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=15000;
        IF @result < 0 THROW 51001, 'Khong lay duoc khoa giao dich.', 1;
        """;
}
