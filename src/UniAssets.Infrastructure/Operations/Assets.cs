using UniAssets.Application.Caching;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using UniAssets.Infrastructure.Persistence;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Application.Operations;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;

namespace UniAssets.Infrastructure.Operations;
public sealed class AssetOperations(UniAssetsDbContext db, IReadCache cache) : OperationModule(db, cache), IAssetOperations
{
    public Task<PageResult<LookupOption>> AssetLookup(CurrentAccess a, ReportFilter filter, Guid? id, int page, int size, CancellationToken ct)
    {
        var query = AssetQuery(a, "assets.read", filter);
        if (id is { } key)
            query = query.Where(x => x.Id == key);
        return Page(query.OrderBy(x => x.Code).ThenBy(x => x.Id).Select(x => new LookupOption(x.Id.ToString().ToLower(), x.Code + " · " + x.Name, x.UnitId, x.RoomId, x.Status, x.Version)), page, Math.Clamp(size, 1, 50), ct);
    }

    public async Task<PageResult<AssetRow>> Assets(CurrentAccess a, ReportFilter filter, int page, int size, CancellationToken ct)
    {
        // Phân trang trên khóa hẹp trước: sắp xếp cả dòng rộng ở trang sâu đòi memory grant lớn
        // và có thể chờ RESOURCE_SEMAPHORE tới timeout trên máy ít RAM (LocalDB/Express).
        page = Math.Clamp(page, 1, 100000);
        size = Math.Clamp(size, 1, 100);
        var query = AssetQuery(a, "assets.read", filter);
        var total = await query.CountAsync(ct);
        var ids = await query.OrderBy(x => x.Code).ThenBy(x => x.Id).Skip((page - 1) * size).Take(size).Select(x => x.Id).ToArrayAsync(ct);
        var rows = await db.Assets.AsNoTracking().Where(x => ids.Contains(x.Id)).Select(x => new AssetRow(x.Id, x.Version, x.CreatedAt, x.UpdatedAt, x.Code, x.Name, x.Category, x.UnitId, x.RoomId, x.Status, x.Price, x.Bought, x.Warranty, x.Note, db.Rooms.Where(room => room.Id == x.RoomId).Select(room => room.Code + " · " + room.Name).FirstOrDefault(), x.Kind, x.ReceivedOn, x.SerialNumber, x.ReceiptReference)).ToArrayAsync(ct);
        var order = ids.Select((id, index) => (id, index)).ToDictionary(x => x.id, x => x.index);
        return new(rows.OrderBy(x => order[x.Id]).ToArray(), total, page, size);
    }
    public async Task<Asset> SaveAsset(CurrentAccess a, Guid? id, AssetInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => id is { } key ? AssetLocks(key, ct) : NewAssetLocks(input.Code));
        var permission = id is null ? "assets.create" : "assets.update";
        Permit(a, permission, input.UnitId);
        await UnitExists(input.UnitId, ct);
        var asset = id is null ? new Asset
        {
            UnitId = input.UnitId
        }

        : await AssetExists(id.Value, ct);
        if (id is not null)
        {
            Permit(a, permission, asset.UnitId);
            if (asset.Status == "liquidated") throw new BusinessError(409, "Tài sản đã thanh lý, hồ sơ được giữ để tra cứu.");
            Version(asset, input.Version);
            if (asset.UnitId != input.UnitId || asset.RoomId != input.RoomId)
                throw new BusinessError(409, "Đổi đơn vị hoặc vị trí tài sản phải qua phiếu bàn giao.");
        }
        else if (input.RoomId is not null)
            throw new BusinessError(400, "Tài sản mới chưa bố trí phòng. Hãy lập bàn giao để đưa vào phòng.");
        ApplyAssetInput(asset, input);
        if (id is null)
            db.Assets.Add(asset);
        Audit(a, "Asset", asset.Id, id is null ? "create" : "update", new { asset.Code, asset.Name, asset.Price, asset.Category, asset.Bought, asset.ReceivedOn, asset.SerialNumber, asset.ReceiptReference, asset.Warranty, asset.Note });
        return await Finish(tx, asset, ct);
    }

    public async Task<Asset> AssetStatus(CurrentAccess a, Guid id, StatusInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => AssetLocks(id, ct));
        var asset = await AssetExists(id, ct);
        Permit(a, "assets.update_status", asset.UnitId);
        Version(asset, input.Version);
        if (asset.Status == "liquidated") throw new BusinessError(409, "Không được mở lại tài sản đã thanh lý.");
        if (await db.AssetDisposals.AnyAsync(x => x.AssetId == id && x.Status == "pending", ct))
            throw new BusinessError(409, "Hủy hồ sơ thanh lý chờ xác nhận trước khi đổi tình trạng.");
        if (input.Status is not ("good" or "broken" or "retired"))
            throw new BusinessError(400, "Trạng thái không hợp lệ; trạng thái đang sửa được quản lý qua phiếu sửa chữa.");
        var reason = Text(input.Reason, 3, 2000, "Lý do");
        if (await db.RepairTickets.AnyAsync(x => x.AssetId == id && x.Status != "done" && x.Status != "rejected", ct) || await db.Transfers.AnyAsync(x => x.AssetId == id && x.Status == "pending", ct))
            throw new BusinessError(409, "Tài sản còn phiếu sửa chữa hoặc bàn giao đang mở.");
        var previous = asset.Status;
        asset.Status = input.Status;
        Touch(asset);
        Audit(a, "Asset", id, "status", new { previous, asset.Status, reason });
        return await Finish(tx, asset, ct);
    }

    public async Task DeleteAsset(CurrentAccess a, Guid id, Guid version, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => AssetLocks(id, ct));
        var asset = await AssetExists(id, ct);
        Permit(a, "assets.delete", asset.UnitId);
        Version(asset, version);
        if (await db.AuditEntries.AnyAsync(x => x.EntityType == "Asset" && x.EntityId == id.ToString() && x.Action != "create", ct))
            throw new BusinessError(409, "Tài sản có lịch sử. Hãy chuyển sang ngừng sử dụng.");
        db.Assets.Remove(asset);
        Audit(a, "Asset", id, "delete", new { asset.Code });
        await Finish(tx, true, ct);
    }

    public async Task<AuditEntry[]> History(CurrentAccess a, string type, string id, CancellationToken ct)
    {
        if (type != "Asset" || !Guid.TryParse(id, out var key))
            throw new BusinessError(400, "Loại lịch sử không được hỗ trợ.");
        var asset = await AssetExists(key, ct);
        Permit(a, "assets.read", asset.UnitId);
        return await db.AuditEntries.AsNoTracking().Where(x => x.EntityType == type && x.EntityId == id).OrderByDescending(x => x.CreatedAt).Take(200).ToArrayAsync(ct);
    }
}
