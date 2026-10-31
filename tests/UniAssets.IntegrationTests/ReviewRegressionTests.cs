using System.Data.Common;
using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Xml.Linq;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Application.Operations;
using UniAssets.Domain.Operations;
using UniAssets.Infrastructure.Caching;
using UniAssets.Infrastructure.Operations;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.IntegrationTests;

public sealed partial class AuthenticationTests
{
    [Fact]
    public async Task InventorySyncRejectsOverflowAndPreservesRecordedSnapshot()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin);
        await Place(admin, own.Asset, own.Room);
        var inventory = await Created<Inventory>(admin, "inventories", new InventoryInput("Đợt giữ bản nháp", own.Room.Id, own.Unit.Id, Guid.Empty));
        var before = (await admin.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inventory.Id}"))!;
        inventory = await Posted<Inventory>(admin, $"inventories/{inventory.Id}/record", new InventoryRecordInput(inventory.Version,
            [new(before.Items.Single().Id, "present", "good", own.Room.Id, "Ghi nhận cần giữ")]));
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
            db.Assets.AddRange(Enumerable.Range(0, 1000).Select(i => new Asset { Code = "OVER" + Guid.NewGuid().ToString("N"), Name = "Thiết bị bổ sung", Category = "Test", UnitId = own.Unit.Id, RoomId = own.Room.Id }));
            await db.SaveChangesAsync();
        }
        var response = await admin.PostAsJsonAsync($"/api/v1/inventories/{inventory.Id}/sync", new VersionInput(inventory.Version));
        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        var after = (await admin.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inventory.Id}"))!;
        Assert.Equal(inventory.Version, after.Header.Version);
        Assert.Equal("Ghi nhận cần giữ", Assert.Single(after.Items).Note);
    }

    private sealed class BeforeAssetList(Func<Task> write) : DbCommandInterceptor
    {
        public bool Fired { get; private set; }
        public override async ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command,
            CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default)
        {
            if (!Fired && command.CommandText.Contains("FROM [Assets]") && command.CommandText.Contains("ORDER BY"))
            { Fired = true; await write(); }
            return result;
        }
    }

    [Fact]
    public async Task ExcelSummaryAndDetailUseOneSnapshotDuringConcurrentInsert()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin);
        var interceptor = new BeforeAssetList(async () => {
            await using var scope = fixture.Factory.Services.CreateAsyncScope();
            var writer = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
            writer.Assets.Add(new Asset { Code = "EX" + Guid.NewGuid().ToString("N"), Name = "Thêm trong lúc xuất", Category = "Test", UnitId = own.Unit.Id });
            await writer.SaveChangesAsync();
        });
        var options = new DbContextOptionsBuilder<UniAssetsDbContext>();
        DatabaseProvider.Configure(options, fixture.Connection, "SqlServer"); options.AddInterceptors(interceptor);
        await using var db = new UniAssetsDbContext(options.Options);
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var service = new OperationsService(db, scope.ServiceProvider.GetRequiredService<RedisReadCache>());
        var actor = new CurrentAccess(Guid.NewGuid().ToString(), "", "", Guid.NewGuid(), [], [new("reports.export", false, [own.Unit.Id])]);
        var bytes = await service.Export(actor, new ReportFilter(own.Unit.Id), default);
        Assert.True(interceptor.Fired);
        using var archive = new ZipArchive(new MemoryStream(bytes));
        XDocument Sheet(int i) { using var stream = archive.GetEntry($"xl/worksheets/sheet{i}.xml")!.Open(); return XDocument.Load(stream); }
        XNamespace ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
        var rows = Sheet(2).Descendants(ns + "row").ToArray();
        Assert.Equal(2, rows.Length); // header and the one asset visible at snapshot start
        var summary = Sheet(1).Descendants(ns + "row").Single(r => r.Value.StartsWith("Tài sản", StringComparison.Ordinal));
        Assert.Equal("1", summary.Elements(ns + "c").Last().Value);
        Assert.Equal(2, await scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>().Assets.CountAsync(x => x.UnitId == own.Unit.Id));
    }
}
