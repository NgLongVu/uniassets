using UniAssets.Application.Caching;
using UniAssets.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Application.Operations;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;

namespace UniAssets.Infrastructure.Operations;

public sealed class TransferOperations(UniAssetsDbContext db, IReadCache cache) : OperationModule(db, cache), ITransferOperations
{
    public async Task<PageResult<TransferRow>> Transfers(CurrentAccess a, int page, int size, Guid? assetId, CancellationToken ct, bool incoming = false)
    {
        var scope = Scope(a, "transfers.read");
        var unit = a.RecordScope("transfers.read", "unit");
        var owner = a.RecordScope("transfers.read", "owner");
        var query = db.Transfers.AsNoTracking().Where(x => (scope.AllUnits || scope.UnitIds.Contains(x.FromUnitId) || scope.UnitIds.Contains(x.ToUnitId)) && (unit.AllUnits || unit.UnitIds.Contains(x.FromUnitId) || unit.UnitIds.Contains(x.ToUnitId) || x.CreatorId == a.UserId && (owner.AllUnits || owner.UnitIds.Contains(x.FromUnitId) || owner.UnitIds.Contains(x.ToUnitId))));
        if (assetId is { } filter)
            query = query.Where(x => x.AssetId == filter);
        if (incoming)
        {
            var recipient = Scope(a, "transfers.confirm");
            var recipientUnit = a.RecordScope("transfers.confirm", "unit");
            var recipientOwner = a.RecordScope("transfers.confirm", "owner");
            query = query.Where(x => x.Status == "pending"
                && (recipient.AllUnits || recipient.UnitIds.Contains(x.ToUnitId))
                && (recipientUnit.AllUnits || recipientUnit.UnitIds.Contains(x.ToUnitId)
                    || x.CreatorId == a.UserId && (recipientOwner.AllUnits || recipientOwner.UnitIds.Contains(x.ToUnitId))));
        }
        var result = await Page(query.OrderByDescending(x => x.CreatedAt).Select(x => new TransferRow(x.Id, x.Version, x.CreatedAt, x.UpdatedAt, x.AssetId, x.FromUnitId, x.FromRoomId, x.ToUnitId, x.ToRoomId, x.Receiver, x.Reason, x.Status, x.CreatorId, x.ProcessedBy, x.ProcessedAt, db.Assets.Where(asset => asset.Id == x.AssetId).Select(asset => asset.Code + " · " + asset.Name).FirstOrDefault(), db.Units.Where(unit => unit.Id == x.FromUnitId).Select(unit => unit.Name).FirstOrDefault(), db.Rooms.Where(room => room.Id == x.FromRoomId).Select(room => room.Code + " · " + room.Name).FirstOrDefault(), db.Units.Where(unit => unit.Id == x.ToUnitId).Select(unit => unit.Name).FirstOrDefault(), db.Rooms.Where(room => room.Id == x.ToRoomId).Select(room => room.Code + " · " + room.Name).FirstOrDefault(), db.Users.Where(u => u.Id == x.CreatorId).Select(u => u.FullName).FirstOrDefault(), db.Users.Where(u => u.Id == x.ProcessedBy).Select(u => u.FullName).FirstOrDefault(), null, db.Assets.Where(asset => asset.Id == x.AssetId).Select(asset => asset.Code).FirstOrDefault(), db.Assets.Where(asset => asset.Id == x.AssetId).Select(asset => asset.Category).FirstOrDefault(), db.Assets.Where(asset => asset.Id == x.AssetId).Select(asset => (decimal?)asset.Price).FirstOrDefault(), db.Assets.Where(asset => asset.Id == x.AssetId).Select(asset => asset.Status).FirstOrDefault())), page, size, ct);
        return await WithRecipients(result, ct);
    }

    // Bên giao được đề xuất phòng của đơn vị nhận (kể cả ngoài phạm vi xem phòng của mình);
    // chưa nhập đơn vị nhận thì tìm trong mọi phòng để giao diện tự điền đơn vị theo phòng.
    // Chỉ trả mã/tên phòng để chọn, vị trí chỉ đổi khi bên nhận xác nhận.
    // Bên giao được chọn đơn vị nhận ngoài phạm vi của mình, nên gợi ý toàn bộ danh mục đơn vị (chỉ mã, tên, cấp cha).
    // Có fromUnitId thì chỉ gợi ý đơn vị được nhận theo cơ cấu (xuống một cấp, cùng cấp hoặc cấp trên).
    public async Task<UnitOption[]> DestinationUnits(CurrentAccess a, CancellationToken ct, string? fromUnitId = null)
    {
        RequireTransferRole(a);
        var units = await db.Units.AsNoTracking().OrderBy(x => x.Id).Select(x => new UnitOption(x.Id, x.Name, x.Type, x.ParentId)).ToArrayAsync(ct);
        if (string.IsNullOrWhiteSpace(fromUnitId)) return units;
        var tree = units.ToDictionary(x => x.Id, x => x.ParentId, StringComparer.Ordinal);
        return units.Where(x => TransferHierarchy.Allows(tree, fromUnitId.Trim(), x.Id)).ToArray();
    }

    // Phiếu đang chờ: ghi kèm tài khoản cần xác nhận ở cấp gần nhất của đơn vị nhận (vai trò có quyền xác nhận bàn giao
    // tại đúng đơn vị đó hoặc cấp trên quản lý cả đơn vị con), không tính tài khoản có quyền toàn trường.
    private async Task<PageResult<TransferRow>> WithRecipients(PageResult<TransferRow> page, CancellationToken ct)
    {
        if (!page.Items.Any(x => x.Status == "pending")) return page;
        var tree = await UnitTree(ct);
        var grants = await (from g in db.RoleGrants.AsNoTracking()
                            join u in db.Users.AsNoTracking() on g.UserId equals u.Id
                            where u.IsActive && g.Scope != ScopeType.All && g.UnitId != null
                                && db.Roles.Any(r => r.Code == g.RoleCode && r.Permissions.Any(p => p.Permission == "transfers.confirm"))
                            select new { g.UnitId, g.Scope, u.FullName, u.Email }).ToListAsync(ct);
        string[] For(string unit)
        {
            var depth = 0;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (string? current = unit; current is not null && seen.Add(current); current = tree.GetValueOrDefault(current), depth++)
            {
                var level = current;
                var found = grants.Where(g => g.UnitId == level && (depth == 0 || g.Scope == ScopeType.Subtree))
                    .Select(g => g.FullName + " (" + g.Email + ")").Distinct().Order(StringComparer.Ordinal).ToArray();
                if (found.Length > 0) return found;
            }
            return [];
        }
        return page with { Items = page.Items.Select(x => x.Status == "pending" ? x with { Recipients = For(x.ToUnitId) } : x).ToArray() };
    }

    private async Task<Dictionary<string, string?>> UnitTree(CancellationToken ct) =>
        await db.Units.AsNoTracking().ToDictionaryAsync(x => x.Id, x => x.ParentId, StringComparer.Ordinal, ct);

    // Đơn vị quản lý chỉ được giao xuống từng cấp. Phòng nhận vẫn có thể là phòng dùng chung của đơn vị khác.
    private async Task EnsureHierarchy(string from, string to, CancellationToken ct)
    {
        var tree = await UnitTree(ct);
        if (!TransferHierarchy.Allows(tree, from, to))
        {
            var names = await db.Units.AsNoTracking().ToDictionaryAsync(x => x.Id, x => x.Name, StringComparer.Ordinal, ct);
            var next = TransferHierarchy.NextStep(tree, from, to);
            throw new BusinessError(409, next is not null
                ? $"Bàn giao phải đi từng cấp: giao cho {names[next]} trước, {names[next]} sẽ giao tiếp xuống {names[to]}."
                : $"Không giao vượt cấp xuống {names[to]}: trả tài sản về đơn vị cấp trên trước để cấp trên giao xuống.");
        }
    }

    private static void RequireTransferRole(CurrentAccess a)
    {
        if (!new[] { "transfers.create", "transfers.update", "transfers.confirm" }.Select(p => Scope(a, p)).Any(x => x.AllUnits || x.UnitIds.Length > 0))
            throw new BusinessError(403, "Không có quyền lập phiếu bàn giao.");
    }

    public async Task<PageResult<LookupOption>> DestinationRooms(CurrentAccess a, string? unitId, string? search, Guid? id, int page, int size, CancellationToken ct, string? roomKind = null, string? fromUnitId = null)
    {
        RequireTransferRole(a);
        var query = db.Rooms.AsNoTracking();
        if (id is { } key)
            query = query.Where(x => x.Id == key);
        else
        {
            var tree = await UnitTree(ct);
            if (!string.IsNullOrWhiteSpace(unitId))
            {
                // Phòng của đơn vị nhận và phòng dùng chung của các cấp trên.
                var units = new List<string>();
                for (string? unit = unitId.Trim(); unit is not null && !units.Contains(unit); unit = tree.GetValueOrDefault(unit)) units.Add(unit);
                query = query.Where(x => units.Contains(x.UnitId));
            }
            else if (!string.IsNullOrWhiteSpace(fromUnitId))
            {
                // Chưa chọn đơn vị nhận: chỉ liệt kê phòng của các đơn vị được nhận theo cơ cấu.
                var allowed = tree.Keys.Where(x => TransferHierarchy.Allows(tree, fromUnitId.Trim(), x)).ToArray();
                query = query.Where(x => allowed.Contains(x.UnitId));
            }
        }
        if (!string.IsNullOrWhiteSpace(roomKind))
            query = query.Where(x => x.Kind == roomKind);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToUpperInvariant();
            query = query.Where(x => x.Code.Contains(term) || EF.Functions.Collate(x.Name, SearchCollation).ToUpper().Contains(term));
        }
        return await Page(query.OrderBy(x => x.Code).ThenBy(x => x.Id).Select(x => new LookupOption(x.Id.ToString().ToLower(), x.Code + " · " + x.Name + " — " + db.Units.Where(u => u.Id == x.UnitId).Select(u => u.Name).FirstOrDefault(), x.UnitId, null, null)), page, Math.Clamp(size, 1, 50), ct);
    }

    private async Task<Transfer> TransferExists(Guid id, CancellationToken ct) => await db.Transfers.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy phiếu bàn giao.");
    private static bool CanMove(Asset asset, Room? target) => asset.Status == "good"
        || asset.Status == "retired" && target?.Kind == "warehouse";
    public async Task<Transfer> SaveTransfer(CurrentAccess a, Guid? id, TransferInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => TransferLocks(id, input.AssetId, input.ToRoomId, ct));
        var permission = id is null ? "transfers.create" : "transfers.update";
        if (id is { } existingId)
        {
            var processed = await TransferExists(existingId, ct);
            Version(processed, input.Version);
            Permit(a, permission, processed.FromUnitId);
            if (!a.CanAccessRecord(permission, processed.FromUnitId, processed.CreatorId))
                throw new BusinessError(403, "Chỉ được sửa phiếu do mình lập.");
            if (processed.Status == "confirmed")
            {
                if (input.AssetId != processed.AssetId || input.ToUnitId != processed.ToUnitId || input.ToRoomId != processed.ToRoomId)
                    throw new BusinessError(409, "Đổi đích phiếu đã nhận phải dùng thao tác điều chỉnh có quyền xác nhận.");
                var previous = new
                {
                    processed.Receiver,
                    processed.Reason
                };
                processed.Receiver = Text(input.Receiver, 2, 150, "Người nhận");
                processed.Reason = Text(input.Reason, 3, 2000, "Lý do");
                Touch(processed);
                Audit(a, "Transfer", processed.Id, "metadata", new { previous, processed.Receiver, processed.Reason });
                return await Finish(tx, processed, ct);
            }
        }

        var asset = await AssetExists(input.AssetId, ct);
        if (await db.AssetDisposals.AnyAsync(x => x.AssetId == asset.Id && x.Status == "pending", ct))
            throw new BusinessError(409, "Tài sản đang có hồ sơ thanh lý chờ xác nhận.");
        if (id is null && await db.Transfers.AnyAsync(x => x.AssetId == asset.Id && x.Status == "pending", ct))
            throw new BusinessError(409, "Tài sản đã có phiếu bàn giao đang chờ xác nhận.");
        if (asset.Kind is not ("equipment" or "furniture") && input.ToRoomId is not null) throw new BusinessError(400, "Loại tài sản này không bố trí vào phòng.");
        Permit(a, permission, asset.UnitId);
        await UnitExists(input.ToUnitId, ct);
        // A sender may propose a destination outside its scope; only the recipient can confirm it.
        var target = input.ToRoomId is { } roomId ? await RoomExists(roomId, ct) : null;
        await EnsureHierarchy(asset.UnitId, input.ToUnitId, ct);
        if (!CanMove(asset, target) || await db.RepairTickets.AnyAsync(x => x.AssetId == asset.Id && x.Status != "done" && x.Status != "rejected", ct))
            throw new BusinessError(409, "Tài sản phải hoạt động tốt hoặc đã ngừng sử dụng và chuyển vào kho, đồng thời không còn phiếu sửa chữa mở.");
        if (asset.UnitId == input.ToUnitId && asset.RoomId == input.ToRoomId)
            throw new BusinessError(400, "Vị trí nhận trùng vị trí hiện tại.");
        var transfer = id is null ? new Transfer
        {
            AssetId = asset.Id,
            FromUnitId = asset.UnitId,
            FromRoomId = asset.RoomId,
            CreatorId = a.UserId
        }

        : await TransferExists(id.Value, ct);
        if (id is not null)
        {
            Version(transfer, input.Version);
            Permit(a, permission, transfer.FromUnitId);
            if (!a.CanAccessRecord(permission, transfer.FromUnitId, transfer.CreatorId))
                throw new BusinessError(403, "Chỉ được sửa phiếu do mình lập.");
            if (transfer.Status != "pending" || transfer.AssetId != input.AssetId)
                throw new BusinessError(409, "Chỉ sửa phiếu chờ xử lý và không đổi tài sản.");
        }

        transfer.ToUnitId = input.ToUnitId;
        transfer.ToRoomId = input.ToRoomId;
        transfer.Receiver = Text(input.Receiver, 2, 150, "Người nhận");
        transfer.Reason = Text(input.Reason, 3, 2000, "Lý do");
        Touch(transfer);
        if (id is null)
            db.Transfers.Add(transfer);
        Audit(a, "Transfer", transfer.Id, id is null ? "create" : "update", new { transfer.AssetId, transfer.FromUnitId, transfer.FromRoomId, transfer.ToUnitId, transfer.ToRoomId, transfer.Receiver, transfer.Reason });
        return await Finish(tx, transfer, ct);
    }

    public async Task<Transfer> ProcessTransfer(CurrentAccess a, Guid id, VersionInput input, bool confirm, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => TransferLocks(id, null, null, ct));
        var transfer = await TransferExists(id, ct);
        Version(transfer, input.Version);
        Permit(a, confirm ? "transfers.confirm" : "transfers.cancel", confirm ? transfer.ToUnitId : transfer.FromUnitId);
        if (!a.CanAccessRecord(confirm ? "transfers.confirm" : "transfers.cancel", confirm ? transfer.ToUnitId : transfer.FromUnitId, transfer.CreatorId))
            throw new BusinessError(403, "Không được xử lý phiếu của người khác.");
        if (transfer.Status != "pending")
            throw new BusinessError(409, "Phiếu đã được xử lý.");
        if (confirm)
        {
            var asset = await AssetExists(transfer.AssetId, ct);
            var target = transfer.ToRoomId is { } roomId ? await RoomExists(roomId, ct) : null;
            if (asset.UnitId != transfer.FromUnitId || asset.RoomId != transfer.FromRoomId || !CanMove(asset, target) || await db.RepairTickets.AnyAsync(x => x.AssetId == asset.Id && x.Status != "done" && x.Status != "rejected", ct))
                throw new BusinessError(409, "Tài sản đã đổi vị trí/tình trạng hoặc còn sửa chữa đang mở.");
            if (target is not null)
            {
                if (asset.Kind is not ("equipment" or "furniture")) throw new BusinessError(400, "Loại tài sản này không bố trí vào phòng.");
                if (asset.RoomId != target.Id && await db.Assets.CountAsync(x => x.RoomId == target.Id, ct) >= target.Capacity) throw new BusinessError(409, "Phòng đã đủ sức chứa tài sản.");
            }
            asset.UnitId = transfer.ToUnitId;
            asset.RoomId = transfer.ToRoomId;
            Touch(asset);
            Audit(a, "Asset", asset.Id, "transfer", new { transfer.Id, transfer.FromUnitId, transfer.FromRoomId, transfer.ToUnitId, transfer.ToRoomId });
        }

        transfer.Status = confirm ? "confirmed" : "cancelled";
        transfer.ProcessedBy = a.UserId;
        transfer.ProcessedAt = DateTimeOffset.UtcNow;
        Touch(transfer);
        Audit(a, "Transfer", id, transfer.Status, new { transfer.AssetId });
        return await Finish(tx, transfer, ct);
    }

    public async Task DeleteTransfer(CurrentAccess a, Guid id, Guid version, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => TransferLocks(id, null, null, ct));
        var transfer = await TransferExists(id, ct);
        Permit(a, "transfers.delete", transfer.FromUnitId);
        Version(transfer, version);
        if (transfer.Status != "pending")
            throw new BusinessError(409, "Phiếu đã xử lý phải giữ lịch sử.");
        if (!a.CanAccessRecord("transfers.delete", transfer.FromUnitId, transfer.CreatorId))
            throw new BusinessError(403, "Không được xóa phiếu của người khác.");
        db.Transfers.Remove(transfer);
        Audit(a, "Transfer", id, "delete", new { transfer.AssetId });
        await Finish(tx, true, ct);
    }

    public async Task<Transfer> CorrectTransfer(CurrentAccess a, Guid id, TransferCorrectionInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => TransferLocks(id, null, input.ToRoomId, ct));
        var transfer = await TransferExists(id, ct);
        Version(transfer, input.Version);
        Permit(a, "transfers.update", transfer.FromUnitId);
        Permit(a, "transfers.confirm", transfer.ToUnitId);
        Permit(a, "transfers.confirm", input.ToUnitId);
        if (!a.CanAccessRecord("transfers.update", transfer.FromUnitId, transfer.CreatorId) || !a.CanAccessRecord("transfers.confirm", transfer.ToUnitId, transfer.CreatorId) || !a.CanAccessRecord("transfers.confirm", input.ToUnitId, transfer.CreatorId))
            throw new BusinessError(403, "Không được điều chỉnh phiếu của người khác.");
        if (transfer.Status != "confirmed")
            throw new BusinessError(409, "Chỉ điều chỉnh đích phiếu đã nhận.");
        var asset = await AssetExists(transfer.AssetId, ct);
        if (await db.AssetDisposals.AnyAsync(x => x.AssetId == asset.Id && x.Status == "pending", ct))
            throw new BusinessError(409, "Tài sản đang có hồ sơ thanh lý chờ xác nhận.");
        if (await db.InventoryItems.AnyAsync(x => x.AssetId == asset.Id && x.IsActive && db.Inventories.Any(i => i.Id == x.InventoryId && i.Status == "open"), ct))
            throw new BusinessError(409, "Tài sản đang nằm trong đợt kiểm kê mở, không được điều chỉnh đích bàn giao.");
        if (asset.UnitId != transfer.ToUnitId || asset.RoomId != transfer.ToRoomId || asset.Status != "good" || await db.Transfers.AnyAsync(x => x.AssetId == asset.Id && x.Id != id && (x.Status == "pending" || x.Status == "confirmed" && x.ProcessedAt >= transfer.ProcessedAt), ct) || await db.RepairTickets.AnyAsync(x => x.AssetId == asset.Id && x.Status != "done" && x.Status != "rejected", ct))
            throw new BusinessError(409, "Tài sản đã thay đổi hoặc có nghiệp vụ tiếp theo. Không được sửa đích của phiếu cũ.");
        await UnitExists(input.ToUnitId, ct);
        await EnsureHierarchy(transfer.FromUnitId, input.ToUnitId, ct);
        if (input.ToRoomId is { } room)
        {
            var target = await RoomExists(room, ct);
            if (asset.Kind is not ("equipment" or "furniture"))
                throw new BusinessError(400, "Loại tài sản này không bố trí vào phòng.");
            if (asset.RoomId != room && await db.Assets.CountAsync(x => x.RoomId == room, ct) >= target.Capacity)
                throw new BusinessError(409, "Phòng đã đủ sức chứa tài sản.");
        }
        if (input.ToUnitId == transfer.ToUnitId && input.ToRoomId == transfer.ToRoomId || input.ToUnitId == transfer.FromUnitId && input.ToRoomId == transfer.FromRoomId)
            throw new BusinessError(400, "Đích điều chỉnh phải khác đích hiện tại và nơi giao ban đầu.");
        var reason = Text(input.Reason, 5, 2000, "Lý do điều chỉnh");
        var previous = new
        {
            transfer.ToUnitId,
            transfer.ToRoomId
        };
        transfer.ToUnitId = input.ToUnitId;
        transfer.ToRoomId = input.ToRoomId;
        Touch(transfer);
        asset.UnitId = input.ToUnitId;
        asset.RoomId = input.ToRoomId;
        Touch(asset);
        Audit(a, "Transfer", id, "correct_destination", new { previous, transfer.ToUnitId, transfer.ToRoomId, reason });
        Audit(a, "Asset", asset.Id, "correct_transfer", new { transfer.Id, previous, transfer.ToUnitId, transfer.ToRoomId, reason });
        return await Finish(tx, transfer, ct);
    }
}
