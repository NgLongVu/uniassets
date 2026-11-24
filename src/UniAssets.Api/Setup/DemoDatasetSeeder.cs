using System.IO.Compression;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;
using UniAssets.Infrastructure.Identity;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.Api.Setup;

public static class DemoDatasetSeeder
{
    public const string DefaultDemoPassword = "UniAssets@2026";

    private sealed record DemoUserDto(string Id, string Email, string FullName, bool IsActive, DateTimeOffset CreatedAt);
    private sealed record DemoGrantDto(Guid Id, string UserId, string RoleCode, string? UnitId, string Scope);

    private sealed record DemoDataset(
        DemoUserDto[] Users,
        Unit[] Units,
        DemoGrantDto[] RoleGrants,
        Building[] Buildings,
        StaffMember[] StaffMembers,
        Room[] Rooms,
        Asset[] Assets,
        Transfer[] Transfers,
        RepairTicket[] RepairTickets,
        Inventory[] Inventories,
        InventoryItem[] InventoryItems,
        InventoryAttachment[] InventoryAttachments,
        InventoryExtra[] InventoryExtras,
        AuditEntry[] AuditEntries);

    public static async Task SeedAsync(IServiceProvider services, IConfiguration config, IWebHostEnvironment env)
    {
        await using var scope = services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
        db.Database.SetCommandTimeout(180);

        if (await db.Users.AnyAsync() || await db.Assets.AnyAsync())
        {
            Console.WriteLine("Database đã có tài khoản hoặc tài sản; bỏ qua bước nạp dữ liệu mẫu để giữ nguyên dữ liệu hiện có.");
            return;
        }

        var datasetPath = Path.Combine(env.ContentRootPath, "Setup", "demo-dataset.json.gz");
        if (!File.Exists(datasetPath))
            datasetPath = Path.Combine(AppContext.BaseDirectory, "Setup", "demo-dataset.json.gz");
        if (!File.Exists(datasetPath))
            throw new FileNotFoundException("Không tìm thấy gói dữ liệu mẫu Setup/demo-dataset.json.gz.", datasetPath);

        DemoDataset dataset;
        await using (var fileStream = File.OpenRead(datasetPath))
        await using (var gzipStream = new GZipStream(fileStream, CompressionMode.Decompress))
        {
            dataset = await JsonSerializer.DeserializeAsync<DemoDataset>(gzipStream,
                new JsonSerializerOptions { PropertyNameCaseInsensitive = true })
                ?? throw new InvalidOperationException("Dữ liệu mẫu không hợp lệ.");
        }

        var password = config["Demo:Password"] ?? DefaultDemoPassword;
        var userManager = scope.ServiceProvider.GetRequiredService<UserManager<AppUser>>();

        await using var tx = await db.Database.BeginTransactionAsync();

        // 1. Units (topological order already preserved in dataset)
        foreach (var unit in dataset.Units)
        {
            var existing = await db.Units.SingleOrDefaultAsync(x => x.Id == unit.Id);
            if (existing is null)
            {
                db.Units.Add(unit);
            }
            else
            {
                existing.Name = unit.Name;
                existing.Type = unit.Type;
                existing.ParentId = unit.ParentId;
                existing.Version = unit.Version;
            }
            await db.SaveChangesAsync();
        }

        // 2. Demo Accounts with public password
        foreach (var u in dataset.Users)
        {
            var user = new AppUser
            {
                Id = u.Id,
                UserName = u.Email,
                Email = u.Email,
                EmailConfirmed = true,
                FullName = u.FullName,
                IsActive = u.IsActive,
                CreatedAt = u.CreatedAt
            };
            var result = await userManager.CreateAsync(user, password);
            if (!result.Succeeded)
                throw new InvalidOperationException($"Không tạo được tài khoản demo {u.Email}: " + string.Join("; ", result.Errors.Select(e => e.Description)));
        }

        // 3. RoleGrants, Buildings, StaffMembers, Rooms
        db.RoleGrants.AddRange(dataset.RoleGrants.Select(g => new RoleGrant
        {
            Id = g.Id,
            UserId = g.UserId,
            RoleCode = g.RoleCode,
            UnitId = g.UnitId,
            Scope = Enum.Parse<ScopeType>(g.Scope, ignoreCase: true)
        }));
        await db.SaveChangesAsync();

        db.Buildings.AddRange(dataset.Buildings);
        await db.SaveChangesAsync();

        db.StaffMembers.AddRange(dataset.StaffMembers);
        await db.SaveChangesAsync();

        db.Rooms.AddRange(dataset.Rooms);
        await db.SaveChangesAsync();

        db.ChangeTracker.Clear();
        db.ChangeTracker.AutoDetectChangesEnabled = false;

        // 4. Bulk operational records
        await InsertBatchesAsync(db, db.Assets, dataset.Assets, 500);
        await InsertBatchesAsync(db, db.Transfers, dataset.Transfers, 500);
        await InsertBatchesAsync(db, db.RepairTickets, dataset.RepairTickets, 500);
        await InsertBatchesAsync(db, db.Inventories, dataset.Inventories, 100);
        await InsertBatchesAsync(db, db.InventoryItems, dataset.InventoryItems, 500);
        await InsertBatchesAsync(db, db.InventoryAttachments, dataset.InventoryAttachments, 25);
        await InsertBatchesAsync(db, db.InventoryExtras, dataset.InventoryExtras, 100);
        await InsertBatchesAsync(db, db.AuditEntries, dataset.AuditEntries, 1000);

        await tx.CommitAsync();
        Console.WriteLine($"Đã nạp thành công dữ liệu mẫu: {dataset.Units.Length} đơn vị, {dataset.Rooms.Length} phòng, {dataset.Assets.Length} tài sản, {dataset.Transfers.Length} bàn giao, {dataset.RepairTickets.Length} phiếu sửa chữa, {dataset.Inventories.Length} đợt kiểm kê và {dataset.Users.Length} tài khoản demo (mật khẩu mặc định: {password}).");
    }

    private static async Task InsertBatchesAsync<T>(UniAssetsDbContext db, DbSet<T> set, T[] items, int batchSize) where T : class
    {
        for (var i = 0; i < items.Length; i += batchSize)
        {
            var chunk = items.Skip(i).Take(batchSize);
            set.AddRange(chunk);
            await db.SaveChangesAsync();
            db.ChangeTracker.Clear();
        }
    }
}
