using System.Data;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using OpenIddict.Abstractions;
using UniAssets.Api.Auth;
using UniAssets.Domain.Authorization;
using UniAssets.Infrastructure.Identity;
using UniAssets.Infrastructure.Persistence;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace UniAssets.Api.Setup;

public static class DatabaseSetup
{
    private sealed record CatalogRole(string Code, string Name, string[] Permissions);

    public static async Task RunAsync(IServiceProvider services, IConfiguration config, IWebHostEnvironment env, bool initializeAdmin, bool seedDemo = false)
    {
        await using (var scope = services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
            await db.Database.MigrateAsync();
            await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable);
            if (!await db.Units.AnyAsync(x => x.Id == "TRUONG")) db.Units.Add(new() { Id = "TRUONG", Name = "Trường đại học", Type = "school" });
            var assembly = typeof(UniAssetsDbContext).Assembly;
            using var stream = assembly.GetManifestResourceStream("UniAssets.Infrastructure.Authorization.role-catalog.json")!;
            var roles = await JsonSerializer.DeserializeAsync<CatalogRole[]>(stream, new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
            foreach (var role in roles!)
                if (!await db.Roles.AnyAsync(x => x.Code == role.Code))
                    db.Roles.Add(new() { Code = role.Code, Name = role.Name,
                        Permissions = role.Permissions.Select(p => new RolePermission { RoleCode = role.Code, Permission = p }).ToList() });
            await db.SaveChangesAsync();

            var settings = scope.ServiceProvider.GetRequiredService<AuthSettings>();
            var manager = scope.ServiceProvider.GetRequiredService<IOpenIddictApplicationManager>();
            if (await manager.FindByClientIdAsync(settings.ClientId) is null)
                await manager.CreateAsync(new OpenIddictApplicationDescriptor
                {
                    ClientId = settings.ClientId, ClientType = ClientTypes.Public, ConsentType = ConsentTypes.Implicit,
                    DisplayName = "UniAssets Angular", RedirectUris = { new Uri(settings.WebOrigin + "/callback") },
                    Permissions =
                    {
                        Permissions.Endpoints.Authorization, Permissions.Endpoints.Token,
                        Permissions.GrantTypes.AuthorizationCode, Permissions.GrantTypes.RefreshToken,
                        Permissions.ResponseTypes.Code, Permissions.Scopes.Profile,
                        Permissions.Prefixes.Scope + "uniassets_api"
                    },
                    Requirements = { Requirements.Features.ProofKeyForCodeExchange }
                });
            if (initializeAdmin)
            {
                if (await db.Users.AnyAsync()) throw new InvalidOperationException("Database đã có tài khoản; không khởi tạo lại hoặc reset mật khẩu.");
                var email = config["Bootstrap:Email"]?.Trim().ToLowerInvariant() ?? throw new InvalidOperationException("Thiếu Bootstrap__Email.");
                var password = config["Bootstrap:Password"] ?? throw new InvalidOperationException("Thiếu Bootstrap__Password.");
                var name = config["Bootstrap:Name"]?.Trim() ?? "Quản trị viên";
                if (string.IsNullOrWhiteSpace(name) || name.Length > 150) throw new InvalidOperationException("Họ tên không hợp lệ.");
                var user = new AppUser { UserName = email, Email = email, FullName = name };
                var result = await scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>().CreateAsync(user, password);
                if (!result.Succeeded) throw new InvalidOperationException(string.Join("; ", result.Errors.Select(x => x.Description)));
                db.RoleGrants.Add(new() { UserId = user.Id, RoleCode = "admin", Scope = ScopeType.All });
                await db.SaveChangesAsync();
            }
            await transaction.CommitAsync();
            Console.WriteLine(initializeAdmin ? "Đã khởi tạo quản trị viên đầu tiên." : "Đã cập nhật schema, danh mục quyền và OIDC client.");
        }

        if (seedDemo)
            await DemoDatasetSeeder.SeedAsync(services, config, env);
    }
}
