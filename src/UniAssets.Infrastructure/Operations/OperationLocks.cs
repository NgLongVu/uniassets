using System.Data;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using UniAssets.Application;

namespace UniAssets.Infrastructure.Operations;

public sealed partial class OperationsService
{
    // Structure changes take the exclusive gate. Routine writes share the gate,
    // then take only their affected asset/room/document locks in a stable order.
    private async Task<IDbContextTransaction> Begin(CancellationToken ct, Func<Task<string[]>>? resolve = null)
    {
        var tx = await db.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, ct);
        try
        {
            if (!db.Database.IsSqlServer())
                await db.Database.ExecuteSqlRawAsync("SELECT pg_advisory_xact_lock(724002)", ct);
            else
            {
                await Lock("operations", resolve is null ? "Exclusive" : "Shared", ct);
                if (resolve is not null)
                {
                    var keys = NormalizeLocks(await resolve());
                    foreach (var key in keys) await Lock(key, "Exclusive", ct);
                    // A transfer may have moved an asset while this request waited.
                    // Never act with an incomplete set of room/document locks.
                    var currentKeys = NormalizeLocks(await resolve());
                    if (!keys.SequenceEqual(currentKeys))
                        throw new BusinessError(409, "Phạm vi tài sản hoặc phòng đã thay đổi. Hãy tải lại và thử lại.");
                }
            }
            return tx;
        }
        catch { await tx.DisposeAsync(); throw; }
    }

    private Task Lock(string key, string mode, CancellationToken ct)
    {
        var resource = "UniAssets:" + key;
        return db.Database.ExecuteSqlInterpolatedAsync($"""
            DECLARE @result int;
            EXEC @result = sys.sp_getapplock @Resource={resource}, @LockMode={mode}, @LockOwner='Transaction', @LockTimeout=15000;
            IF @result < 0 THROW 51001, 'Khong lay duoc khoa giao dich.', 1;
            """, ct);
    }
    private static string[] NormalizeLocks(IEnumerable<string> keys) => keys.Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToArray();
    private static string RoomKey(Guid id) => "room:" + id.ToString("N");
    private static string AssetKey(Guid id) => "asset:" + id.ToString("N");
    private static void AddRoom(List<string> keys, Guid? id) { if (id is { } value) keys.Add(RoomKey(value)); }
    private static Task<string[]> NewAssetLocks(string code, Guid? request = null) => Task.FromResult(
        request is { } id ? new[] { "asset-code:" + Code(code), "intake:" + id.ToString("N") } : ["asset-code:" + Code(code)]);

    private async Task<string[]> AssetLocks(Guid id, CancellationToken ct)
    {
        var room = await db.Assets.AsNoTracking().Where(x => x.Id == id).Select(x => x.RoomId).SingleOrDefaultAsync(ct);
        var keys = new List<string> { AssetKey(id) }; AddRoom(keys, room); return keys.ToArray();
    }
    private async Task<string[]> TransferLocks(Guid? id, Guid? assetId, Guid? destination, CancellationToken ct)
    {
        var keys = new List<string>();
        if (id is { } value)
        {
            var row = await db.Transfers.AsNoTracking().Where(x => x.Id == value).Select(x => new { x.AssetId, x.FromRoomId, x.ToRoomId }).SingleOrDefaultAsync(ct)
                ?? throw new BusinessError(404, "Không tìm thấy phiếu bàn giao.");
            assetId = row.AssetId; AddRoom(keys, row.FromRoomId); AddRoom(keys, row.ToRoomId); keys.Add("transfer:" + value.ToString("N"));
        }
        if (assetId is { } asset) keys.AddRange(await AssetLocks(asset, ct));
        AddRoom(keys, destination); return keys.ToArray();
    }
    private async Task<string[]> TicketLocks(Guid? id, Guid? assetId, Guid? roomId, CancellationToken ct)
    {
        var keys = new List<string>();
        if (id is { } value)
        {
            var row = await db.RepairTickets.AsNoTracking().Where(x => x.Id == value).Select(x => new { x.AssetId, x.RoomId }).SingleOrDefaultAsync(ct)
                ?? throw new BusinessError(404, "Không tìm thấy phiếu sửa chữa.");
            assetId = row.AssetId; roomId = row.RoomId; keys.Add("ticket:" + value.ToString("N"));
        }
        if (assetId is { } asset) keys.AddRange(await AssetLocks(asset, ct));
        AddRoom(keys, roomId); return keys.ToArray();
    }
    private async Task<string[]> InventoryLocks(Guid? id, Guid? room, CancellationToken ct)
    {
        var keys = new List<string>();
        if (id is { } value)
        {
            room = await db.Inventories.AsNoTracking().Where(x => x.Id == value).Select(x => (Guid?)x.RoomId).SingleOrDefaultAsync(ct)
                ?? throw new BusinessError(404, "Không tìm thấy đợt kiểm kê.");
            keys.Add("inventory:" + value.ToString("N"));
        }
        AddRoom(keys, room); return keys.ToArray();
    }
    private async Task<string[]> ItemLocks(Guid id, CancellationToken ct)
    {
        var inventory = await db.InventoryItems.AsNoTracking().Where(x => x.Id == id).Select(x => (Guid?)x.InventoryId).SingleOrDefaultAsync(ct)
            ?? throw new BusinessError(404, "Không tìm thấy dòng kiểm kê.");
        return await InventoryLocks(inventory, null, ct);
    }
    private async Task<string[]> AttachmentLocks(Guid id, CancellationToken ct)
    {
        var item = await db.InventoryAttachments.AsNoTracking().Where(x => x.Id == id).Select(x => (Guid?)x.ItemId).SingleOrDefaultAsync(ct)
            ?? throw new BusinessError(404, "Không tìm thấy ảnh.");
        return await ItemLocks(item, ct);
    }
}
