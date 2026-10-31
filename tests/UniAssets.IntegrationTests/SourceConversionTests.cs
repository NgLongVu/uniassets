using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Data.SqlClient;
using UniAssets.Application;
using UniAssets.Application.Operations;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.IntegrationTests;

public sealed partial class AuthenticationTests
{
    [Fact]
    public async Task SourceConversionIsAtomicArchivesRawDataAndRequiresVerificationBeforeOperations()
    {
        using var admin = await LoginAs();
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root is not null && !File.Exists(Path.Combine(root.FullName,"UniAssets.sln"))) root=root.Parent;
        var sql = await File.ReadAllTextAsync(Path.Combine(root!.FullName,"tools","sql","import-source-assets.sql"));
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
        foreach (var unit in new[]{"BM_HTTT","BM_CNPM","BM_MMT","K_KYTHUAT","T_THIETBI","TTN_PUBLIC_2025"})
            if (!await db.Units.AnyAsync(x=>x.Id==unit)) db.Units.Add(new(){Id=unit,Name="Đơn vị "+unit,Type="department",ParentId="TRUONG"});
        await db.SaveChangesAsync();
        var first=await IntakeSource("TTN_PUBLIC_2025"); var second=await IntakeSource("TTN_PUBLIC_2025");
        first.QuantityRaw="1"; first.Name=new string('A',250); first.Section="Máy móc thiết bị";
        second.QuantityRaw="2"; second.Section="Nhà";
        db.Update(first);db.Update(second);await db.SaveChangesAsync();
        await db.Database.OpenConnectionAsync();
        async Task RunImport()
        {
            await using var command=db.Database.GetDbConnection().CreateCommand();
            command.CommandText=sql;
            await command.ExecuteNonQueryAsync();
        }
        await db.Database.ExecuteSqlRawAsync("EXEC sys.sp_set_session_context @key=N'import_expected_rows',@value=2");
        var error=await Assert.ThrowsAsync<SqlException>(()=>RunImport());
        Assert.Equal(51010,error.Number);
        Assert.False(await db.Assets.AnyAsync(x=>x.Id==first.Id));
        Assert.True(await db.PublishedAssets.AnyAsync(x=>x.Id==first.Id));
        second.QuantityRaw="1";await db.SaveChangesAsync();
        var sourceCount=await db.PublishedAssets.CountAsync();
        await RunImport();
        Assert.Equal(sourceCount-2,await db.PublishedAssets.CountAsync());
        Assert.False(await db.Units.AsNoTracking().AnyAsync(x=>x.Id=="TTN_PUBLIC_2025"));
        var imported=await db.Assets.AsNoTracking().SingleAsync(x=>x.Id==first.Id);
        Assert.Equal("unverified",imported.Status);Assert.Null(imported.RoomId);Assert.Equal(0,imported.Price);
        Assert.Equal(200,imported.Name.Length);Assert.Contains(first.Name,imported.Note);
        Assert.Contains(first.Name,(await db.AuditEntries.SingleAsync(x=>x.EntityId==first.Id.ToString()&&x.Action=="import_source_unverified")).Detail);
        Assert.Equal(HttpStatusCode.Conflict,(await admin.PostAsJsonAsync("/api/v1/tickets",new TicketInput(imported.Id,null,"Báo hỏng khi chưa đối soát",Guid.Empty))).StatusCode);
        var target=await Created<Room>(admin,"rooms",new RoomInput("REVIEW"+Guid.NewGuid().ToString("N"),"Phòng tiếp nhận",imported.UnitId,Guid.Empty));
        Assert.Equal(HttpStatusCode.Conflict,(await admin.PostAsJsonAsync("/api/v1/transfers",new TransferInput(imported.Id,imported.UnitId,target.Id,"Người nhận","Chưa đủ điều kiện",Guid.Empty))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict,(await admin.DeleteAsync($"/api/v1/assets/{imported.Id}?version={imported.Version}")).StatusCode);
        var list=await admin.GetFromJsonAsync<PageResult<AssetRow>>("/api/v1/assets?status=unverified&search="+imported.Code);
        Assert.Single(list!.Items);
        imported=await Posted<Asset>(admin,$"assets/{imported.Id}/status",new StatusInput("good","Đã đối chiếu hồ sơ và kiểm tra hiện trạng",imported.Version));
        await Place(admin,imported,target);
        var version=await db.Assets.AsNoTracking().Where(x=>x.Id==first.Id).Select(x=>x.Version).SingleAsync();
        await RunImport();
        Assert.Equal(version,await db.Assets.AsNoTracking().Where(x=>x.Id==first.Id).Select(x=>x.Version).SingleAsync());
    }
}
