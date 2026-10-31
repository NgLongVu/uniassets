using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.Api.Setup;

public sealed class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<UniAssetsDbContext>
{
    public UniAssetsDbContext CreateDbContext(string[] args)
    {
        var options = new DbContextOptionsBuilder<UniAssetsDbContext>();
        DatabaseProvider.Configure(options, Environment.GetEnvironmentVariable("ConnectionStrings__Main") ??
            @"Server=(localdb)\MSSQLLocalDB;Database=UniAssets;Integrated Security=true;TrustServerCertificate=true",
            Environment.GetEnvironmentVariable("Database__Provider"));
        return new(options.Options);
    }
}
