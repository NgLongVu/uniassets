using System.Diagnostics;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using UniAssets.Domain.Authorization;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.IntegrationTests;

public sealed partial class AuthenticationTests
{
    [Fact]
    public async Task WebDatasetLoadsThroughApiAndCanResumeWithoutDuplicateBusinessRecords()
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root is not null && !File.Exists(Path.Combine(root.FullName, "UniAssets.sln"))) root = root.Parent;
        var folder = Path.Combine(root!.FullName, ".local", "verification", "seed-test-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
        if (!await db.Units.AnyAsync(x => x.Id == "KHOA_DEMO")) db.Units.Add(new() { Id = "KHOA_DEMO", Name = "Khoa dùng thử", Type = "faculty", ParentId = "TRUONG" });
        if (!await db.Units.AnyAsync(x => x.Id == "BM_DEMO")) db.Units.Add(new() { Id = "BM_DEMO", Name = "Bộ môn dùng thử", Type = "department", ParentId = "KHOA_DEMO" });
        await db.SaveChangesAsync();
        var admin = await fixture.CreateUserAsync("admin", null, ScopeType.All);
        var lecturer = await fixture.CreateUserAsync("lecturer", "BM_DEMO", ScopeType.Self);
        var technician = await fixture.CreateUserAsync("technician", "KHOA_DEMO", ScopeType.Subtree);
        var accounts = new[] { new { admin.Email, admin.Password, Role = "admin" }, new { lecturer.Email, lecturer.Password, Role = "lecturer" }, new { technician.Email, technician.Password, Role = "technician" } };
        var credentials = Path.Combine(folder, "accounts.json");
        await File.WriteAllTextAsync(credentials, JsonSerializer.Serialize(accounts));
        var originalSources = await db.PublishedAssets.CountAsync();
        var sql = await File.ReadAllTextAsync(Path.Combine(root.FullName, "tools", "sql", "web-test-sources.sql"));
        try
        {
            await db.Database.ExecuteSqlRawAsync(sql);
            Assert.Equal(originalSources + 6, await db.PublishedAssets.CountAsync());
            await db.Database.ExecuteSqlRawAsync(sql);
            Assert.Equal(originalSources + 6, await db.PublishedAssets.CountAsync());
            async Task Run()
            {
                var portable = Path.Combine(root.FullName, ".tools", "node-v24.22.2-win-x64", "node.exe");
                var start = new ProcessStartInfo(File.Exists(portable) ? portable : "node") { WorkingDirectory = root.FullName, UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
                start.ArgumentList.Add(Path.Combine(root.FullName, "tools", "seed-web-test-data.cjs"));
                start.Environment["UNIASSETS_SEED_ACCOUNTS"] = credentials;
                start.Environment["UNIASSETS_SEED_MANIFEST"] = Path.Combine(folder, "manifest.json");
                using var process = Process.Start(start)!;
                var stdout = process.StandardOutput.ReadToEndAsync(); var stderr = process.StandardError.ReadToEndAsync();
                try { await process.WaitForExitAsync().WaitAsync(TimeSpan.FromSeconds(150)); }
                catch { process.Kill(entireProcessTree: true); throw; }
                Assert.True(process.ExitCode == 0, await stdout + "\n" + await stderr);
            }
            await Run();
            await db.Database.ExecuteSqlRawAsync(await File.ReadAllTextAsync(Path.Combine(root.FullName, "tools", "sql", "verify-web-test-data.sql")));
            var ids = await db.Assets.Where(x => x.Code.StartsWith("WEB-")).Select(x => x.Id).ToArrayAsync();
            Assert.Equal(66, ids.Length);
            Assert.Equal(12, await db.Rooms.CountAsync(x => x.Code.StartsWith("WEB-")));
            Assert.Equal(69, await db.Transfers.CountAsync(x => ids.Contains(x.AssetId)));
            Assert.Equal(3, await db.Transfers.CountAsync(x => ids.Contains(x.AssetId) && x.Status == "pending"));
            Assert.Equal(14, await db.RepairTickets.CountAsync(x => x.Description.StartsWith("[KIỂM THỬ WEB]")));
            Assert.Equal(6, await db.PublishedAssetIntakes.CountAsync(x => ids.Contains(x.AssetId)));
            var inventories = await db.Inventories.Where(x => x.Name.StartsWith("[KIỂM THỬ WEB]")).Select(x => x.Id).ToArrayAsync();
            Assert.Equal(5, inventories.Length);
            Assert.Equal(2, await db.Inventories.CountAsync(x => inventories.Contains(x.Id) && x.Status == "finalized"));
            var items = await db.InventoryItems.Where(x => inventories.Contains(x.InventoryId)).Select(x => x.Id).ToArrayAsync();
            Assert.Equal(4, await db.InventoryAttachments.CountAsync(x => items.Contains(x.ItemId)));
            Assert.Equal(4, await db.InventoryAttachments.CountAsync(x => items.Contains(x.ItemId) && x.Content.Length > 1000));
            Assert.Equal(1, await db.InventoryItems.CountAsync(x => inventories.Contains(x.InventoryId) && !x.IsActive));
            Assert.Equal(2, await db.InventoryExtras.CountAsync(x => inventories.Contains(x.InventoryId)));
            Assert.Equal(1, await db.InventoryExtras.CountAsync(x => inventories.Contains(x.InventoryId) && !x.Resolved));
            Assert.True(await db.Assets.AnyAsync(x => ids.Contains(x.Id) && x.Status == "repair"));
            Assert.True(await db.Assets.AnyAsync(x => ids.Contains(x.Id) && x.Status == "retired"));
            await Run();
            Assert.Equal(ids.Order(), (await db.Assets.Where(x => x.Code.StartsWith("WEB-")).Select(x => x.Id).ToArrayAsync()).Order());
            Assert.Equal(69, await db.Transfers.CountAsync(x => ids.Contains(x.AssetId)));
            var displaySql = await File.ReadAllTextAsync(Path.Combine(root.FullName, "tools", "sql", "normalize-display-names.sql"));
            var credentialsBefore = await db.Users.AsNoTracking().OrderBy(x => x.Id).Select(x => new { x.Id, x.Email, x.PasswordHash, x.SecurityStamp }).ToArrayAsync();
            var assetVersions = await db.Assets.AsNoTracking().Where(x => ids.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Version);
            await db.Database.ExecuteSqlRawAsync(displaySql);
            Assert.Equal(12, await db.Rooms.CountAsync(x => x.Code.StartsWith("WEB-") && !x.Name.Contains("kiểm thử")));
            Assert.Equal(5, await db.Inventories.CountAsync(x => inventories.Contains(x.Id) && !x.Name.Contains("KIỂM THỬ")));
            Assert.Equal(6, await db.Assets.CountAsync(x => x.Code.StartsWith("WEB-TN-") && !x.Name.Contains("mô phỏng")));
            Assert.Equal(14, await db.RepairTickets.CountAsync(x => x.Description.Contains("TS-") || x.Description.StartsWith("PHONG-") || x.Description.StartsWith("NHIEU-PHIEU-")));
            Assert.Equal(credentialsBefore, await db.Users.AsNoTracking().OrderBy(x => x.Id).Select(x => new { x.Id, x.Email, x.PasswordHash, x.SecurityStamp }).ToArrayAsync());
            var awaitableSnapshotIds = await db.InventoryItems.Select(x => x.AssetId).ToArrayAsync();
            var versionsAfter = await db.Assets.AsNoTracking().Where(x => ids.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Version);
            Assert.All(ids.Where(id => assetVersions[id] != versionsAfter[id]), id => Assert.DoesNotContain(id, awaitableSnapshotIds));
            await db.Database.ExecuteSqlRawAsync(displaySql);
            Assert.Equal(versionsAfter.OrderBy(x => x.Key), (await db.Assets.AsNoTracking().Where(x => ids.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Version)).OrderBy(x => x.Key));
            var codeSql = await File.ReadAllTextAsync(Path.Combine(root.FullName, "tools", "sql", "normalize-business-codes.sql"));
            await db.Database.ExecuteSqlRawAsync(codeSql);
            Assert.Equal(66, await db.Assets.CountAsync(x => ids.Contains(x.Id) && x.Code.StartsWith("TS-")));
            Assert.Equal(12, await db.Rooms.CountAsync(x => x.Code.StartsWith("P-")));
            Assert.False(await db.Units.AnyAsync(x => x.Id == "BM_DEMO" || x.Id == "KHOA_DEMO"));
            Assert.True(await db.RoleGrants.AnyAsync(x => x.UserId == lecturer.UserId && x.UnitId == "BM_HTTT"));
            var finalizedItems = await (from item in db.InventoryItems.AsNoTracking() join header in db.Inventories.AsNoTracking() on item.InventoryId equals header.Id join asset in db.Assets.AsNoTracking() on item.AssetId equals asset.Id where inventories.Contains(header.Id) && header.Status == "finalized" && item.IsActive select new { item.ExpectedVersion, AssetVersion = asset.Version, item.UnitId, AssetUnit = asset.UnitId }).ToArrayAsync();
            Assert.NotEmpty(finalizedItems);
            Assert.All(finalizedItems, x => { Assert.Equal(x.AssetVersion, x.ExpectedVersion); Assert.Equal(x.AssetUnit, x.UnitId); });
            Assert.DoesNotContain(await db.Inventories.Select(x => x.UnitIds).ToArrayAsync(), x => x.Contains("BM_DEMO"));
            var codesAfter = await db.Assets.AsNoTracking().Where(x => ids.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Version);
            await db.Database.ExecuteSqlRawAsync(codeSql);
            Assert.Equal(codesAfter.OrderBy(x => x.Key), (await db.Assets.AsNoTracking().Where(x => ids.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Version)).OrderBy(x => x.Key));
            Assert.Equal(credentialsBefore, await db.Users.AsNoTracking().OrderBy(x => x.Id).Select(x => new { x.Id, x.Email, x.PasswordHash, x.SecurityStamp }).ToArrayAsync());
        }
        finally { File.Delete(credentials); }
    }
}
