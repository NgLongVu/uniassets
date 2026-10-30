using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.Api.Setup;

public sealed class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<UniAssetsDbContext>
{
    public UniAssetsDbContext CreateDbContext(string[] args)
    {
        var options = new DbContextOptionsBuilder<UniAssetsDbContext>();
        options.UseNpgsql(Environment.GetEnvironmentVariable("ConnectionStrings__Main") ??
            "Host=127.0.0.1;Port=55432;Database=uniassets_dev;Username=uniassets_dev");
        options.UseOpenIddict();
        return new(options.Options);
    }
}
