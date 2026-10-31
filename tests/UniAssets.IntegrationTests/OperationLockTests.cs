using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using Microsoft.Data.SqlClient;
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
    private static async Task HoldAsset(SqlConnection connection, SqlTransaction tx, Guid id)
    {
        await using var command = new SqlCommand("""
            DECLARE @result int;
            EXEC @result=sys.sp_getapplock @Resource=N'UniAssets:operations', @LockMode='Shared', @LockOwner='Transaction', @LockTimeout=1000;
            IF @result < 0 THROW 51001, 'Gate unavailable', 1;
            EXEC @result=sys.sp_getapplock @Resource=@asset, @LockMode='Exclusive', @LockOwner='Transaction', @LockTimeout=1000;
            IF @result < 0 THROW 51001, 'Asset unavailable', 1;
            """, connection, tx);
        command.Parameters.AddWithValue("asset", "UniAssets:asset:" + id.ToString("N"));
        await command.ExecuteNonQueryAsync();
    }

    [Fact]
    public async Task LockedAssetDoesNotBlockIndependentAssetButSerializesItsOwnWrites()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin); var other = await SetupAssets(admin);
        await using var holder = new SqlConnection(fixture.Connection); await holder.OpenAsync();
        await using var tx = (SqlTransaction)await holder.BeginTransactionAsync(); await HoldAsset(holder, tx, own.Asset.Id);
        var waiting = admin.PostAsJsonAsync($"/api/v1/assets/{own.Asset.Id}/status", new StatusInput("broken", "Tài sản đang được khóa", own.Asset.Version));
        try
        {
            var unrelated = await admin.PostAsJsonAsync($"/api/v1/assets/{other.Asset.Id}/status", new StatusInput("broken", "Tài sản độc lập", other.Asset.Version)).WaitAsync(TimeSpan.FromSeconds(10));
            Assert.Equal(HttpStatusCode.OK, unrelated.StatusCode);
            Assert.False(waiting.IsCompleted);
        }
        finally { await tx.RollbackAsync(); }
        Assert.Equal(HttpStatusCode.OK, (await waiting.WaitAsync(TimeSpan.FromSeconds(10))).StatusCode);
    }

    private sealed class AssetLockAttempt(Guid asset) : DbCommandInterceptor
    {
        public TaskCompletionSource Started { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData,
            InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (command.Parameters.Cast<DbParameter>().Any(p => Equals(p.Value, "UniAssets:asset:" + asset.ToString("N")))) Started.TrySetResult();
            return ValueTask.FromResult(result);
        }
    }

    [Fact]
    public async Task AssetMovingWhileRequestWaitsCannotBypassItsNewRoomLock()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin); var other = await SetupAssets(admin);
        var placed = await Place(admin, own.Asset, own.Room);
        await using var holder = new SqlConnection(fixture.Connection); await holder.OpenAsync();
        await using var tx = (SqlTransaction)await holder.BeginTransactionAsync(); await HoldAsset(holder, tx, placed.Id);
        var attempt = new AssetLockAttempt(placed.Id);
        var options = new DbContextOptionsBuilder<UniAssetsDbContext>(); DatabaseProvider.Configure(options, fixture.Connection, "SqlServer"); options.AddInterceptors(attempt);
        await using var db = new UniAssetsDbContext(options.Options);
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var service = new OperationsService(db, scope.ServiceProvider.GetRequiredService<RedisReadCache>());
        var actor = new CurrentAccess(Guid.NewGuid().ToString(), "", "", Guid.NewGuid(), [], [new("assets.update_status", true, [])]);
        var writing = service.AssetStatus(actor, placed.Id, new StatusInput("broken", "Không sửa sau khi đổi phòng", placed.Version), default);
        await attempt.Started.Task.WaitAsync(TimeSpan.FromSeconds(10));
        await using (var move = new SqlCommand("UPDATE dbo.Assets SET RoomId=@room, Version=NEWID() WHERE Id=@asset", holder, tx))
        {
            move.Parameters.AddWithValue("room", other.Room.Id); move.Parameters.AddWithValue("asset", placed.Id); await move.ExecuteNonQueryAsync();
        }
        await tx.CommitAsync();
        var error = await Assert.ThrowsAsync<BusinessError>(() => writing);
        Assert.Equal(409, error.Status); Assert.Contains("Phạm vi", error.Message);
        var stored = await scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>().Assets.AsNoTracking().SingleAsync(x => x.Id == placed.Id);
        Assert.Equal(other.Room.Id, stored.RoomId); Assert.Equal("good", stored.Status);
    }

    [Fact]
    public async Task ConcurrentInventoryCreationInSameRoomHasOneWinner()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin); await Place(admin, own.Asset, own.Room);
        var responses = await Task.WhenAll(Enumerable.Range(0, 2).Select(i => admin.PostAsJsonAsync("/api/v1/inventories",
            new InventoryInput("Kiểm kê đồng thời " + i, own.Room.Id, own.Unit.Id, Guid.Empty))));
        Assert.Single(responses, x => x.StatusCode == HttpStatusCode.Created);
        Assert.Single(responses, x => x.StatusCode == HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task FinalizingInventoryAndMovingAssetHaveAConsistentOrder()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin); var destination = await SetupAssets(admin);
        var asset = await Place(admin, own.Asset, own.Room);
        var inventory = await Created<Inventory>(admin, "inventories", new InventoryInput("Chốt cùng lúc chuyển phòng", own.Room.Id, own.Unit.Id, Guid.Empty));
        var detail = (await admin.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inventory.Id}"))!;
        inventory = await Posted<Inventory>(admin, $"inventories/{inventory.Id}/record", new InventoryRecordInput(inventory.Version,
            [new(detail.Items.Single().Id, "present", "good", own.Room.Id, "Đã đối chiếu")]));
        var transfer = await Created<Transfer>(admin, "transfers", new TransferInput(asset.Id, own.Unit.Id, destination.Room.Id, "Bên nhận", "Đổi phòng trong lúc chốt", Guid.Empty));
        var finalized = admin.PostAsJsonAsync($"/api/v1/inventories/{inventory.Id}/finalize", new VersionInput(inventory.Version));
        var confirmed = admin.PostAsJsonAsync($"/api/v1/transfers/{transfer.Id}/confirm", new VersionInput(transfer.Version));
        await Task.WhenAll(finalized, confirmed);
        var finalizedResponse = await finalized; var confirmedResponse = await confirmed;
        Assert.Equal(HttpStatusCode.OK, confirmedResponse.StatusCode);
        Assert.Contains(finalizedResponse.StatusCode, new[] { HttpStatusCode.OK, HttpStatusCode.Conflict });
        await using var scope = fixture.Factory.Services.CreateAsyncScope(); var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
        var inv = await db.Inventories.AsNoTracking().SingleAsync(x => x.Id == inventory.Id);
        var moved = await db.Transfers.AsNoTracking().SingleAsync(x => x.Id == transfer.Id);
        if (finalizedResponse.IsSuccessStatusCode) { Assert.Equal("finalized", inv.Status); Assert.True(inv.FinalizedAt <= moved.ProcessedAt); }
        else Assert.Equal("open", inv.Status);
    }
}
