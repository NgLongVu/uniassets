using UniAssets.Application.Caching;
using UniAssets.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Application.Operations;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;

namespace UniAssets.Infrastructure.Operations;
public sealed class InventoryOperations(UniAssetsDbContext db, IReadCache cache) : OperationModule(db, cache), IInventoryOperations
{
    public Task<PageResult<InventoryRow>> Inventories(CurrentAccess a, int page, int size, CancellationToken ct)
    {
        var scope = Scope(a, "inventories.read");
        return Page(db.Inventories.AsNoTracking().Where(x => scope.AllUnits || scope.UnitIds.Contains(x.UnitId)).OrderByDescending(x => x.CreatedAt).Select(x => new InventoryRow(x.Id, x.Version, x.CreatedAt, x.UpdatedAt, x.UnitIds, x.Name, x.RoomId, x.UnitId, x.Status, x.CreatorId, x.FinalizedBy, x.FinalizedAt, db.Rooms.Where(room => room.Id == x.RoomId).Select(room => room.Code + " · " + room.Name).FirstOrDefault(), x.Review)), page, size, ct);
    }

    private async Task<Inventory> InventoryExists(CurrentAccess a, Guid id, string permission, CancellationToken ct)
    {
        var inv = await db.Inventories.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy đợt kiểm kê.");
        Permit(a, permission, inv.UnitId);
        return inv;
    }

    private static void Open(Inventory inv)
    {
        RequireReview(inv);
        if (inv.Status != "open")
            throw new BusinessError(409, "Đợt kiểm kê đã chốt. Không được sửa kết quả hoặc ảnh.");
    }

    private static void InventoryScope(CurrentAccess a, Inventory inv, string permission)
    {
        if (inv.UnitIds.Any(unit => !Scope(a, permission).Allows(unit)))
            throw new BusinessError(403, "Bạn không đủ phạm vi để thao tác toàn bộ đợt kiểm kê.");
    }

    public async Task<InventoryDetail> InventoryDetail(CurrentAccess a, Guid id, CancellationToken ct)
    {
        var inv = await InventoryExists(a, id, "inventories.read", ct);
        var scope = Scope(a, "inventories.read");
        var items = await db.InventoryItems.AsNoTracking().Where(x => x.InventoryId == id && (scope.AllUnits || scope.UnitIds.Contains(x.UnitId))).OrderByDescending(x => x.IsActive).ThenBy(x => x.Name).Select(x => new ItemView(x.Id, x.AssetId, x.UnitId, x.Name, x.ExpectedStatus, x.IsActive, x.Result, x.ActualStatus, x.ObservedRoomId, x.Note, db.InventoryAttachments.Where(f => f.ItemId == x.Id).Select(f => f.Id).ToArray(), db.Rooms.Where(room => room.Id == x.ObservedRoomId).Select(room => room.Code + " · " + room.Name).FirstOrDefault(), db.Assets.Where(a => a.Id == x.AssetId).Select(a => a.Code).FirstOrDefault(), db.Assets.Where(a => a.Id == x.AssetId).Select(a => a.Price).FirstOrDefault())).ToArrayAsync(ct);
        var extras = await db.InventoryExtras.AsNoTracking().Where(x => x.InventoryId == id).OrderBy(x => x.CreatedAt).ToArrayAsync(ct);
        var roomName = await db.Rooms.Where(room => room.Id == inv.RoomId).Select(room => room.Code + " · " + room.Name).FirstOrDefaultAsync(ct);
        var creatorName = await db.Users.Where(u => u.Id == inv.CreatorId).Select(u => u.FullName).FirstOrDefaultAsync(ct);
        var finalizedByName = inv.FinalizedBy is null ? null : await db.Users.Where(u => u.Id == inv.FinalizedBy).Select(u => u.FullName).FirstOrDefaultAsync(ct);
        return new(inv, items, extras, roomName, creatorName, finalizedByName);
    }

    public async Task<Inventory> SaveInventory(CurrentAccess a, Guid? id, InventoryInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => InventoryLocks(id, input.RoomId, ct));
        if (id is not null)
        {
            var existing = await InventoryExists(a, id.Value, "inventories.update", ct);
            Version(existing, input.Version);
            Open(existing);
            InventoryScope(a, existing, "inventories.update");
            if (input.RoomId != existing.RoomId || input.UnitId != existing.UnitId)
                throw new BusinessError(409, "Không đổi phòng hoặc phạm vi của đợt đã tạo.");
            existing.Name = Text(input.Name, 2, 200, "Tên đợt");
            Touch(existing);
            Audit(a, "Inventory", existing.Id, "update", new { existing.Name });
            return await Finish(tx, existing, ct);
        }

        Permit(a, "inventories.create", input.UnitId);
        await UnitExists(input.UnitId, ct);
        await RoomExists(input.RoomId, ct);
        var tree = await db.Units.AsNoTracking().Select(x => new UnitNode(x.Id, x.ParentId)).ToArrayAsync(ct);
        var descendants = AccessPolicy.Resolve([new("snapshot", input.UnitId, ScopeType.Subtree, ["snapshot"])], tree).Single().UnitIds;
        var scope = Scope(a, "inventories.create");
        var units = descendants.Where(scope.Allows).ToArray();
        var inv = new Inventory
        {
            Name = Text(input.Name, 2, 200, "Tên đợt"),
            RoomId = input.RoomId,
            UnitId = input.UnitId,
            UnitIds = units,
            CreatorId = a.UserId
        };
        var assets = await db.Assets.Where(x => x.RoomId == input.RoomId && x.Status != "unverified" && units.Contains(x.UnitId)).OrderBy(x => x.Id).ToArrayAsync(ct);
        if (assets.Length == 0)
            throw new BusinessError(400, "Phòng không có tài sản trong phạm vi kiểm kê.");
        if (assets.Length > 1000)
            throw new BusinessError(400, "Đợt kiểm kê vượt 1.000 tài sản. Hãy chia theo đơn vị nhỏ hơn.");
        await NoOverlap(assets.Select(x => x.Id).ToArray(), null, ct);
        inv.Review = await NewReview(inv.UnitId, ct);
        db.Inventories.Add(inv);
        db.InventoryItems.AddRange(assets.Select(x => Snapshot(inv.Id, x)));
        Audit(a, "Inventory", inv.Id, "create", new { inv.RoomId, inv.UnitId, inv.UnitIds, count = assets.Length });
        return await Finish(tx, inv, ct);
    }

    private static InventoryItem Snapshot(Guid id, Asset asset) => new()
    {
        InventoryId = id,
        AssetId = asset.Id,
        UnitId = asset.UnitId,
        Name = asset.Name,
        ExpectedStatus = asset.Status,
        ExpectedVersion = asset.Version
    };
    private async Task NoOverlap(Guid[] assets, Guid? excluding, CancellationToken ct)
    {
        if (await db.InventoryItems.AnyAsync(x => x.IsActive && assets.Contains(x.AssetId) && x.InventoryId != excluding && db.Inventories.Any(i => i.Id == x.InventoryId && i.Status == "open"), ct))
            throw new BusinessError(409, "Có tài sản đang nằm trong một đợt kiểm kê mở khác.");
    }

    public async Task<Inventory> RecordInventory(CurrentAccess a, Guid id, InventoryRecordInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => InventoryLocks(id, null, ct));
        var inv = await InventoryExists(a, id, "inventories.record", ct);
        Version(inv, input.Version);
        Open(inv);
        if (input.Items is null || input.Items.Length == 0 || input.Items.Length > 1000 || input.Items.Select(x => x.Id).Distinct().Count() != input.Items.Length)
            throw new BusinessError(400, "Danh sách ghi nhận trống, quá lớn hoặc trùng dòng.");
        var ids = input.Items.Select(x => x.Id).ToArray();
        var items = await db.InventoryItems.Where(x => x.InventoryId == id && x.IsActive && ids.Contains(x.Id)).ToArrayAsync(ct);
        if (items.Length != ids.Length)
            throw new BusinessError(400, "Dòng ghi nhận không thuộc danh sách đang hoạt động của đợt.");
        foreach (var update in input.Items)
        {
            var item = items.Single(x => x.Id == update.Id);
            Permit(a, "inventories.record", item.UnitId);
            if (update.Result is not (null or "present" or "missing" or "broken" or "extra") || update.ActualStatus is not (null or "good" or "broken" or "repair" or "retired"))
                throw new BusinessError(400, "Kết quả hoặc tình trạng ghi nhận không hợp lệ.");
            if (update.ObservedRoomId is { } room)
                await RoomExists(room, ct);
            Audit(a, "Inventory", id, "record_line", new { item.Id, previous = new { item.Result, item.ActualStatus, item.ObservedRoomId, item.Note }, next = update });
            item.Result = update.Result;
            item.ActualStatus = update.Result == "missing" ? null : update.ActualStatus;
            item.ObservedRoomId = update.Result == "missing" ? null : update.ObservedRoomId;
            item.Note = Text(update.Note, 0, 2000, "Ghi chú");
        }

        Touch(inv);
        return await Finish(tx, inv, ct);
    }

    public async Task<Inventory> SyncInventory(CurrentAccess a, Guid id, VersionInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => InventoryLocks(id, null, ct));
        var inv = await InventoryExists(a, id, "inventories.update", ct);
        Version(inv, input.Version);
        Open(inv);
        InventoryScope(a, inv, "inventories.update");
        var assets = await db.Assets.Where(x => x.RoomId == inv.RoomId && x.Status != "unverified" && inv.UnitIds.Contains(x.UnitId)).ToArrayAsync(ct);
        if (assets.Length > 1000)
            throw new BusinessError(400, "Đợt kiểm kê vượt 1.000 tài sản. Hãy chia theo đơn vị nhỏ hơn; kết quả cũ được giữ nguyên.");
        await NoOverlap(assets.Select(x => x.Id).ToArray(), id, ct);
        var items = await db.InventoryItems.Where(x => x.InventoryId == id).ToArrayAsync(ct);
        var ids = assets.Select(x => x.Id).ToHashSet();
        foreach (var item in items)
        {
            var active = ids.Contains(item.AssetId);
            if (item.IsActive != active)
                Audit(a, "Inventory", id, "archive_line", new { item.Id, previous = item.IsActive, next = active });
            item.IsActive = active;
        }

        foreach (var asset in assets)
        {
            var item = items.SingleOrDefault(x => x.AssetId == asset.Id);
            if (item is null)
                db.InventoryItems.Add(Snapshot(id, asset));
            else
            {
                Audit(a, "Inventory", id, "sync_line", new { item.Id, previous = new { item.Name, item.UnitId, item.ExpectedStatus, item.ExpectedVersion }, next = new { asset.Name, asset.UnitId, ExpectedStatus = asset.Status, ExpectedVersion = asset.Version } });
                item.IsActive = true;
                item.Name = asset.Name;
                item.UnitId = asset.UnitId;
                item.ExpectedStatus = asset.Status;
                item.ExpectedVersion = asset.Version;
            }
        }

        Touch(inv);
        Audit(a, "Inventory", id, "sync", new { count = assets.Length, archived = items.Count(x => !x.IsActive) });
        return await Finish(tx, inv, ct);
    }

    public async Task<Inventory> FinalizeInventory(CurrentAccess a, Guid id, VersionInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => InventoryLocks(id, null, ct));
        var inv = await InventoryExists(a, id, "inventories.finalize", ct);
        Version(inv, input.Version);
        Open(inv);
        InventoryScope(a, inv, "inventories.finalize");
        var assets = await db.Assets.Where(x => x.RoomId == inv.RoomId && x.Status != "unverified" && inv.UnitIds.Contains(x.UnitId)).ToArrayAsync(ct);
        var items = await db.InventoryItems.Where(x => x.InventoryId == id && x.IsActive).ToArrayAsync(ct);
        if (await db.InventoryExtras.AnyAsync(x => x.InventoryId == id && !x.Resolved, ct))
            throw new BusinessError(409, "Còn thiết bị thừa chưa xử lý. Hãy ghi lại kết quả xử lý trước khi chốt.");
        if (items.Length == 0 || assets.Length != items.Length || items.Any(item => !assets.Any(asset =>
                asset.Id == item.AssetId &&
                asset.UnitId == item.UnitId &&
                asset.Version == item.ExpectedVersion &&
                asset.Status == item.ExpectedStatus &&
                ((item.ActualStatus == asset.Status && item.ObservedRoomId == inv.RoomId && (item.Result == "present" || item.Result == "broken" && item.ActualStatus == "broken"))
                 || (item.Result == "missing" && item.Note.Trim().Length >= 5)))))
            throw new BusinessError(409, "Chưa đủ kết quả, còn chênh lệch chưa đồng bộ hoặc tài sản thiếu chưa ghi giải trình (tối thiểu 5 ký tự).");
        inv.Status = "finalized";
        inv.FinalizedBy = a.UserId;
        inv.FinalizedAt = DateTimeOffset.UtcNow;
        Touch(inv);
        Audit(a, "Inventory", id, "finalize", new { count = items.Length });
        return await Finish(tx, inv, ct);
    }

    public async Task DeleteInventory(CurrentAccess a, Guid id, Guid version, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => InventoryLocks(id, null, ct));
        var inv = await InventoryExists(a, id, "inventories.delete", ct);
        Version(inv, version);
        Open(inv);
        InventoryScope(a, inv, "inventories.delete");
        var ids = await db.InventoryItems.Where(x => x.InventoryId == id).Select(x => x.Id).ToArrayAsync(ct);
        await db.InventoryAttachments.Where(x => ids.Contains(x.ItemId)).ExecuteDeleteAsync(ct);
        await db.InventoryItems.Where(x => x.InventoryId == id).ExecuteDeleteAsync(ct);
        await db.InventoryExtras.Where(x => x.InventoryId == id).ExecuteDeleteAsync(ct);
        db.Inventories.Remove(inv);
        Audit(a, "Inventory", id, "delete", new { inv.Name });
        await Finish(tx, true, ct);
    }

    private async Task<(InventoryItem Item, Inventory Header)> AttachmentParent(CurrentAccess a, Guid itemId, string permission, CancellationToken ct)
    {
        var item = await db.InventoryItems.SingleOrDefaultAsync(x => x.Id == itemId, ct) ?? throw new BusinessError(404, "Không tìm thấy dòng kiểm kê.");
        var inv = await InventoryExists(a, item.InventoryId, permission, ct);
        Permit(a, permission, item.UnitId);
        return (item, inv);
    }

    public async Task<Guid> Attach(CurrentAccess a, Guid itemId, Guid version, string contentType, byte[] data, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => ItemLocks(itemId, ct));
        var(item, inv) = await AttachmentParent(a, itemId, "inventories.record", ct);
        Version(inv, version);
        Open(inv);
        if (!item.IsActive)
            throw new BusinessError(409, "Không thêm ảnh vào dòng đã lưu trữ.");
        await InventoryImageValidator.Validate(data, contentType, ct);
        if (await db.InventoryAttachments.CountAsync(x => x.ItemId == itemId, ct) >= 5)
            throw new BusinessError(409, "Mỗi dòng tối đa 5 ảnh.");
        var file = new InventoryAttachment
        {
            ItemId = itemId,
            ContentType = contentType,
            Content = data
        };
        db.InventoryAttachments.Add(file);
        Touch(inv);
        Audit(a, "Inventory", inv.Id, "attach", new { file.Id, itemId });
        return await Finish(tx, file.Id, ct);
    }

    public async Task<InventoryAttachment> Attachment(CurrentAccess a, Guid id, CancellationToken ct)
    {
        var meta = await db.InventoryAttachments.AsNoTracking().Where(x => x.Id == id).Select(x => new { x.ItemId }).SingleOrDefaultAsync(ct) ?? throw new BusinessError(404, "Không tìm thấy ảnh.");
        await AttachmentParent(a, meta.ItemId, "inventories.read", ct);
        return await db.InventoryAttachments.AsNoTracking().SingleAsync(x => x.Id == id, ct);
    }

    public async Task RemoveAttachment(CurrentAccess a, Guid id, Guid version, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => AttachmentLocks(id, ct));
        var file = await db.InventoryAttachments.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy ảnh.");
        var(_, inv) = await AttachmentParent(a, file.ItemId, "inventories.record", ct);
        Version(inv, version);
        Open(inv);
        db.InventoryAttachments.Remove(file);
        Touch(inv);
        Audit(a, "Inventory", inv.Id, "detach", new { id });
        await Finish(tx, true, ct);
    }

    public async Task<Inventory> RecordExtra(CurrentAccess a, Guid id, ExtraInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => InventoryLocks(id, null, ct));
        var inv = await InventoryExists(a, id, "inventories.record", ct);
        Version(inv, input.Version);
        Open(inv);
        if (await db.InventoryExtras.CountAsync(x => x.InventoryId == id, ct) >= 100)
            throw new BusinessError(409, "Mỗi đợt tối đa 100 ghi nhận thiết bị thừa.");
        var extra = new InventoryExtra
        {
            InventoryId = id,
            Description = Text(input.Description, 5, 2000, "Mô tả thiết bị thừa")
        };
        db.InventoryExtras.Add(extra);
        Touch(inv);
        Audit(a, "Inventory", id, "extra", new { extra.Id, extra.Description });
        return await Finish(tx, inv, ct);
    }

    public async Task<Inventory> ResolveExtra(CurrentAccess a, Guid id, Guid extraId, ExtraInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => InventoryLocks(id, null, ct));
        var inv = await InventoryExists(a, id, "inventories.record", ct);
        Version(inv, input.Version);
        Open(inv);
        var extra = await db.InventoryExtras.SingleOrDefaultAsync(x => x.InventoryId == id && x.Id == extraId, ct) ?? throw new BusinessError(404, "Không tìm thấy ghi nhận thiết bị thừa.");
        if (extra.Resolved)
            throw new BusinessError(409, "Ghi nhận đã được xử lý.");
        extra.Resolution = Text(input.Description, 5, 2000, "Kết quả xử lý");
        extra.Resolved = true;
        Touch(inv);
        Audit(a, "Inventory", id, "resolve_extra", new { extra.Id, extra.Resolution });
        return await Finish(tx, inv, ct);
    }
}
