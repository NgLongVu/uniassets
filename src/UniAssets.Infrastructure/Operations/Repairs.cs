using UniAssets.Application.Caching;
using UniAssets.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Application.Operations;
using UniAssets.Domain.Operations;

namespace UniAssets.Infrastructure.Operations;
public sealed partial class RepairOperations(UniAssetsDbContext db, IReadCache cache) : OperationModule(db, cache), IRepairOperations
{
    private IQueryable<RepairTicket> TicketQuery(CurrentAccess a, string permission)
    {
        var scope = Scope(a, permission);
        var unit = a.RecordScope(permission, "unit");
        var owner = a.RecordScope(permission, "owner");
        var assigned = a.RecordScope(permission, "assigned");
        return db.RepairTickets.AsNoTracking().Where(x => (scope.AllUnits || scope.UnitIds.Contains(x.UnitId)) && (unit.AllUnits || unit.UnitIds.Contains(x.UnitId) || x.CreatorId == a.UserId && (owner.AllUnits || owner.UnitIds.Contains(x.UnitId)) || (x.TechnicianId == a.UserId || x.TechnicianId == null && x.Status == "new" && x.VerifiedAt != null) && (assigned.AllUnits || assigned.UnitIds.Contains(x.UnitId))));
    }

    public async Task<PageResult<TicketRow>> Tickets(CurrentAccess a, int page, int size, Guid? assetId, CancellationToken ct)
    {
        var query = TicketQuery(a, "tickets.read");
        if (assetId is { } filter)
            query = query.Where(x => x.AssetId == filter);
        var result = await Page(query.OrderByDescending(x => x.CreatedAt).Select(x => new TicketRow(x.Id, x.Version, x.CreatedAt, x.UpdatedAt, x.UnitId, x.AssetId, x.RoomId, x.Description, x.CreatorId, x.TechnicianId, x.Status, x.Cost, x.Result, db.Assets.Where(asset => asset.Id == x.AssetId).Select(asset => asset.Code + " · " + asset.Name).FirstOrDefault(), db.Rooms.Where(room => room.Id == x.RoomId).Select(room => room.Code + " · " + room.Name).FirstOrDefault(), db.Units.Where(unit => unit.Id == x.UnitId).Select(unit => unit.Name).FirstOrDefault(), db.Users.Where(user => user.Id == x.TechnicianId).Select(user => user.FullName).FirstOrDefault(), db.Assets.Where(asset => asset.Id == x.AssetId).Select(asset => asset.Status).FirstOrDefault(), db.Assets.Where(asset => asset.Id == x.AssetId).Select(asset => (Guid?)asset.Version).FirstOrDefault(), x.RequiresHandover, x.SentAt, x.ReturnedAt, db.Users.Where(user => user.Id == x.CreatorId).Select(user => user.FullName).FirstOrDefault(), x.VerifiedAt, x.SentBy, null, db.Assets.Where(asset => asset.Id == x.AssetId).Select(asset => asset.Code).FirstOrDefault(), db.Assets.Where(asset => asset.Id == x.AssetId).Select(asset => (decimal?)asset.Price).FirstOrDefault(), db.Users.Where(user => user.Id == x.SentBy).Select(user => user.FullName).FirstOrDefault(), db.Users.Where(user => user.Id == x.ReturnedTo).Select(user => user.FullName).FirstOrDefault(), x.RepairOutcome, x.Review)), page, size, ct);
        return await WithNextStep(result, ct);
    }

    public async Task<RepairTicket> ClaimTicket(CurrentAccess actor, Guid id, VersionInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => TicketLocks(id, null, null, ct));
        var ticket = await db.RepairTickets.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy phiếu sửa chữa.");
        Permit(actor, "repairs.update", ticket.UnitId);
        Permit(actor, "tickets.read", ticket.UnitId);
        if (!actor.RecordScope("repairs.update", "assigned").Allows(ticket.UnitId) && !Scope(actor, "repairs.assign").Allows(ticket.UnitId))
            throw new BusinessError(403, "Chỉ kỹ thuật viên trong phạm vi hoặc người phân công được tiếp nhận công việc.");
        Version(ticket, input.Version);
        if (ticket.Status != "new" || ticket.TechnicianId is not null)
            throw new BusinessError(409, "Phiếu đã được tiếp nhận hoặc phân công. Hãy tải lại.");
        RequireVerified(ticket);
        RequireReview(ticket);
        await ValidateTechnician(actor.UserId, ticket.UnitId, ct);
        ticket.TechnicianId = actor.UserId;
        ticket.Status = "received";
        Touch(ticket);
        if (ticket.AssetId is { } assetId)
        {
            var asset = await AssetExists(assetId, ct);
            asset.Status = "repair";
            Touch(asset);
            Audit(actor, "Asset", asset.Id, "repair_assigned", new { ticket.Id, ticket.TechnicianId });
        }
        Audit(actor, "Ticket", id, "claim", new { ticket.TechnicianId });
        return await Finish(tx, ticket, ct);
    }

    public async Task<RepairTicket> SetAssetStatus(CurrentAccess actor, Guid id, RepairAssetStatusInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => TicketLocks(id, null, null, ct));
        var ticket = await TicketExists(actor, id, "repairs.update", ct);
        if (ticket.TechnicianId != actor.UserId && !Scope(actor, "repairs.assign").Allows(ticket.UnitId))
            throw new BusinessError(403, "Chỉ kỹ thuật viên được giao hoặc người phân công được đổi tình trạng thiết bị.");
        Version(ticket, input.TicketVersion);
        RequireReview(ticket);
        if (ticket.RequiresHandover && ticket.SentAt is null)
            throw new BusinessError(409, "Cần biên bản giao đi sửa đã ký trước khi cập nhật thiết bị.");
        if (ticket.Status is not ("received" or "progress" or "waiting"))
            throw new BusinessError(409, "Chỉ cập nhật thiết bị của phiếu đã tiếp nhận và chưa kết thúc.");
        if (ticket.AssetId is not { } assetId)
            throw new BusinessError(400, "Phiếu sự cố phòng không gắn thiết bị.");
        var asset = await AssetExists(assetId, ct);
        Permit(actor, "repairs.update", asset.UnitId);
        Version(asset, input.AssetVersion);
        if (input.Status is not ("good" or "broken" or "repair" or "retired"))
            throw new BusinessError(400, "Tình trạng thiết bị không hợp lệ.");
        if (asset.Status is "unverified" or "liquidated" or "retired")
            throw new BusinessError(409, "Thiết bị chưa đối soát, đã ngừng sử dụng hoặc đã thanh lý không thể cập nhật qua phiếu này.");
        var reason = Text(input.Reason, 5, 2000, "Lý do thay đổi tình trạng");
        if (input.Cost is { } cost && (cost < 0 || cost > 9999999999999999.99m || decimal.Round(cost, 2) != cost))
            throw new BusinessError(400, "Chi phí phải không âm và có tối đa 2 chữ số thập phân.");
        if (await db.Transfers.AnyAsync(x => x.AssetId == assetId && x.Status == "pending", ct)
            || await db.AssetDisposals.AnyAsync(x => x.AssetId == assetId && x.Status == "pending", ct))
            throw new BusinessError(409, "Thiết bị còn bàn giao hoặc thanh lý đang chờ xử lý.");
        var others = await db.RepairTickets.Where(x => x.AssetId == assetId && x.Id != id && x.Status != "done" && x.Status != "rejected")
            .Select(x => x.Status).ToArrayAsync(ct);
        if ((input.Status is "good" or "retired") && others.Length > 0)
            throw new BusinessError(409, "Xử lý các phiếu sửa chữa còn mở khác trước khi cho thiết bị hoạt động tốt hoặc ngừng sử dụng.");
        if (input.Status == "broken" && others.Any(x => x != "new"))
            throw new BusinessError(409, "Thiết bị vẫn đang được xử lý ở phiếu khác; tình trạng phải giữ Đang sửa chữa.");
        var previous = new { AssetStatus = asset.Status, TicketStatus = ticket.Status, ticket.Result, ticket.Cost };
        var finished = input.Status is "good" or "retired";
        asset.Status = finished && ticket.RequiresHandover ? "repair" : input.Status;
        ticket.Status = finished ? (ticket.RequiresHandover ? "waiting" : "done") : input.Status == "repair" || ticket.Status == "waiting" ? "progress" : ticket.Status;
        ticket.RepairOutcome = finished && ticket.RequiresHandover ? input.Status : null;
        ticket.Result = reason;
        if (input.Cost is { } repairCost) ticket.Cost = repairCost;
        Touch(asset); Touch(ticket);
        Audit(actor, "Asset", assetId, "repair_asset_status", new { ticket.Id, previous.AssetStatus, asset.Status, reason });
        Audit(actor, "Ticket", id, "asset_status", new { previous, TicketStatus = ticket.Status, AssetStatus = asset.Status, reason, ticket.Cost });
        return await Finish(tx, ticket, ct);
    }

    private async Task<RepairTicket> TicketExists(CurrentAccess a, Guid id, string permission, CancellationToken ct)
    {
        var ticket = await db.RepairTickets.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy phiếu sửa chữa.");
        Permit(a, permission, ticket.UnitId);
        if (!a.CanAccessRecord(permission, ticket.UnitId, ticket.CreatorId, ticket.TechnicianId))
            throw new BusinessError(403, "Chỉ được truy cập phiếu của mình hoặc công việc được giao.");
        return ticket;
    }

    public async Task<RepairTicket> SaveTicket(CurrentAccess a, Guid? id, TicketInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => TicketLocks(id, input.AssetId, input.RoomId, ct));
        if (id is not null)
        {
            var existing = await TicketExists(a, id.Value, "tickets.update", ct);
            Version(existing, input.Version);
            if (existing.Status != "new" || existing.AssetId != input.AssetId || existing.RoomId != input.RoomId)
                throw new BusinessError(409, "Chỉ sửa mô tả phiếu mới; không đổi đối tượng báo hỏng.");
            existing.Description = Text(input.Description, 5, 2000, "Mô tả sự cố");
            existing.Review = await NewReview(existing.UnitId, ct);
            Touch(existing);
            Audit(a, "Ticket", existing.Id, "update", new { existing.Description });
            return await Finish(tx, existing, ct);
        }

        if (input.AssetId is null && input.RoomId is null)
            throw new BusinessError(400, "Chọn tài sản hoặc phòng có sự cố.");
        Asset? asset = input.AssetId is { } assetId ? await AssetExists(assetId, ct) : null;
        Room? room = input.RoomId is { } roomId ? await RoomExists(roomId, ct) : null;
        if (asset is not null && room is not null && asset.RoomId != room.Id)
            throw new BusinessError(400, "Phòng không khớp vị trí tài sản.");
        var unit = asset?.UnitId ?? room!.UnitId;
        Permit(a, "tickets.create", unit);
        if (asset?.Status == "unverified")
            throw new BusinessError(409, "Tài sản chưa đối soát; xác minh hồ sơ và hiện trạng trước khi báo hỏng.");
        if (asset?.Status == "liquidated")
            throw new BusinessError(409, "Tài sản đã thanh lý không được mở yêu cầu sửa chữa.");
        if (asset?.Status == "retired")
            throw new BusinessError(409, "Tài sản ngừng sử dụng không được mở yêu cầu sửa chữa.");
        if (asset is not null && await db.AssetDisposals.AnyAsync(x => x.AssetId == asset.Id && x.Status == "pending", ct))
            throw new BusinessError(409, "Tài sản đang có hồ sơ thanh lý chờ xác nhận.");
        if (asset is not null && await db.RepairTickets.AnyAsync(x => x.AssetId == asset.Id && x.SentAt != null && x.Status != "done" && x.Status != "rejected", ct))
            throw new BusinessError(409, "Thiết bị đang được giữ để sửa chữa hoặc chờ trả.");
        var ticket = new RepairTicket
        {
            UnitId = unit,
            AssetId = asset?.Id,
            RequiresHandover = asset is not null,
            RoomId = room?.Id ?? asset?.RoomId,
            CreatorId = a.UserId,
            Description = Text(input.Description, 5, 2000, "Mô tả sự cố")
        };
        if (Scope(a, "tickets.verify").Allows(unit))
        {
            ticket.VerifiedAt = DateTimeOffset.UtcNow;
            ticket.VerifiedBy = a.UserId;
        }
        ticket.Review = await NewReview(ticket.UnitId, ct);
        db.RepairTickets.Add(ticket);
        if (asset is not null && ticket.VerifiedAt is not null)
        {
            asset.Status = await db.RepairTickets.AnyAsync(x => x.AssetId == asset.Id && x.Status != "new" && x.Status != "done" && x.Status != "rejected", ct) ? "repair" : "broken";
            Touch(asset);
            Audit(a, "Asset", asset.Id, "reported_broken", new { ticket.Id });
        }

        Audit(a, "Ticket", ticket.Id, "create", new { ticket.AssetId, ticket.RoomId, ticket.Description });
        return await Finish(tx, ticket, ct);
    }

    public async Task<object[]> Technicians(CurrentAccess a, string unitId, CancellationToken ct)
    {
        Permit(a, "repairs.assign", unitId);
        var units = await db.Units.AsNoTracking().Select(x => new Domain.Authorization.UnitNode(x.Id, x.ParentId)).ToArrayAsync(ct);
        var grants = await db.RoleGrants.AsNoTracking().Include(x => x.Role).ThenInclude(x => x.Permissions).Where(x => x.Role.Permissions.Any(p => p.Permission == "repairs.update")).ToArrayAsync(ct);
        var ids = grants.GroupBy(x => x.UserId).Where(g => Domain.Authorization.AccessPolicy.Resolve(g.Select(x => new Domain.Authorization.AccessGrant(x.RoleCode, x.UnitId, x.Scope, x.Role.Permissions.Select(p => p.Permission).ToArray())), units).Any(s => s.Permission == "repairs.update" && s.Allows(unitId))).Select(g => g.Key).ToArray();
        return await db.Users.AsNoTracking().Where(x => x.IsActive && ids.Contains(x.Id)).OrderBy(x => x.FullName).Select(x => (object)new { x.Id, x.FullName, x.Email }).ToArrayAsync(ct);
    }

    private async Task ValidateTechnician(string id, string unit, CancellationToken ct)
    {
        if (!await db.Users.AnyAsync(x => x.Id == id && x.IsActive, ct))
            throw new BusinessError(400, "Kỹ thuật viên không hoạt động.");
        var grants = await db.RoleGrants.AsNoTracking().Include(x => x.Role).ThenInclude(x => x.Permissions).Where(x => x.UserId == id).ToArrayAsync(ct);
        var units = await db.Units.AsNoTracking().Select(x => new Domain.Authorization.UnitNode(x.Id, x.ParentId)).ToArrayAsync(ct);
        if (!Domain.Authorization.AccessPolicy.Resolve(grants.Select(x => new Domain.Authorization.AccessGrant(x.RoleCode, x.UnitId, x.Scope, x.Role.Permissions.Select(p => p.Permission).ToArray())), units).Any(s => s.Permission == "repairs.update" && s.Allows(unit)))
            throw new BusinessError(400, "Người được giao chưa có quyền sửa chữa trong đơn vị.");
    }

    private static void RequireVerified(RepairTicket ticket)
    {
        if (ticket.VerifiedAt is null)
            throw new BusinessError(409, "Báo hỏng đang chờ đơn vị sử dụng xác nhận; chưa phân công được.");
    }

    // Đơn vị sử dụng xác nhận báo hỏng của giảng viên (thiết bị chuyển sang Hỏng) hoặc từ chối khi báo nhầm (thiết bị giữ nguyên).
    public async Task<RepairTicket> VerifyTicket(CurrentAccess a, Guid id, TicketVerifyInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => TicketLocks(id, null, null, ct));
        var ticket = await TicketExists(a, id, "tickets.verify", ct);
        Version(ticket, input.Version);
        if (ticket.Status != "new" || ticket.VerifiedAt is not null)
            throw new BusinessError(409, "Phiếu không còn chờ đơn vị xác nhận.");
        if (input.Approve)
        {
            ticket.VerifiedAt = DateTimeOffset.UtcNow;
            ticket.VerifiedBy = a.UserId;
            if (ticket.AssetId is { } assetId)
            {
                var asset = await AssetExists(assetId, ct);
                if (asset.Status == "good")
                {
                    asset.Status = "broken";
                    Touch(asset);
                    Audit(a, "Asset", asset.Id, "reported_broken", new { ticket.Id });
                }
            }
        }
        else
        {
            ticket.Status = "rejected";
            ticket.Result = Text(input.Reason ?? "", 3, 2000, "Lý do từ chối");
        }
        Touch(ticket);
        Audit(a, "Ticket", id, input.Approve ? "verify" : "verify_reject", new { ticket.Result });
        return await Finish(tx, ticket, ct);
    }

    // Dòng "chờ ai xử lý": tài khoản cần làm bước tiếp theo của phiếu.
    private async Task<PageResult<TicketRow>> WithNextStep(PageResult<TicketRow> page, CancellationToken ct)
    {
        var open = page.Items.Where(x => x.Status is not ("done" or "rejected")).ToArray();
        if (open.Length == 0) return page;
        var tree = await db.Units.AsNoTracking().ToDictionaryAsync(x => x.Id, x => x.ParentId, StringComparer.Ordinal, ct);
        var grants = await (from g in db.RoleGrants.AsNoTracking()
                            join u in db.Users.AsNoTracking() on g.UserId equals u.Id
                            where u.IsActive && g.Scope != Domain.Authorization.ScopeType.All && g.UnitId != null
                                && db.Roles.Any(r => r.Code == g.RoleCode && r.Permissions.Any(p => p.Permission == "tickets.verify"))
                            select new { g.UnitId, g.Scope, u.FullName, u.Email }).ToListAsync(ct);
        var senders = open.Where(x => x.SentById != null).Select(x => x.SentById!).Distinct().ToArray();
        var names = await db.Users.AsNoTracking().Where(u => senders.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, ct);
        string Verifiers(string unit)
        {
            var depth = 0;
            var seen = new HashSet<string>(StringComparer.Ordinal);
            for (string? current = unit; current is not null && seen.Add(current); current = tree.GetValueOrDefault(current), depth++)
            {
                var level = current;
                var found = grants.Where(g => g.UnitId == level && (depth == 0 || g.Scope == Domain.Authorization.ScopeType.Subtree))
                    .Select(g => g.FullName + " (" + g.Email + ")").Distinct().Order(StringComparer.Ordinal).ToArray();
                if (found.Length > 0) return string.Join(", ", found);
            }
            return "Quản lý toàn trường";
        }
        string? Next(TicketRow x) => x switch
        {
            { Status: "new", VerifiedAt: null } => "Chờ xác nhận báo hỏng bởi: " + Verifiers(x.UnitId),
            { Status: "new", Review.Stage: "faculty_pending" } => "Chờ trưởng khoa duyệt chuyển cấp trường",
            { Status: "new", Review.Stage: "school_pending" } => "Chờ cấp trường phê duyệt sửa chữa",
            { Status: "new", Review.Stage: "returned" } => "Hồ sơ bị trả lại; đơn vị cần chỉnh sửa và gửi duyệt lại",
            { Status: "new" } => "Chờ phân công kỹ thuật viên bởi: Quản lý toàn trường",
            { Status: "received", RequiresHandover: true, SentAt: null } => "Chờ giao thiết bị đi sửa bởi: Quản lý toàn trường",
            { Status: "received" } => "Chờ kỹ thuật viên bắt đầu sửa: " + (x.TechnicianName ?? "kỹ thuật viên được giao"),
            { Status: "progress" } => "Đang sửa: " + (x.TechnicianName ?? "kỹ thuật viên được giao"),
            { Status: "waiting", RequiresHandover: true } => "Chờ nhận lại thiết bị bởi: " + (x.SentById is { } s && names.TryGetValue(s, out var n) ? n : "Quản lý toàn trường") + " (người đã giao đi sửa)",
            { Status: "waiting" } => "Chờ xác nhận hoàn tất bởi: Quản lý toàn trường",
            _ => null
        };
        return page with { Items = page.Items.Select(x => x with { NextStep = Next(x) }).ToArray() };
    }

    public async Task<RepairTicket> AssignTicket(CurrentAccess a, Guid id, AssignmentInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => TicketLocks(id, null, null, ct));
        var ticket = await TicketExists(a, id, "repairs.assign", ct);
        Version(ticket, input.Version);
        if (ticket.SentAt is not null || ticket.Status is "done" or "rejected" or "waiting")
            throw new BusinessError(409, "Không thể phân công phiếu đã kết thúc hoặc đang chờ xác nhận.");
        RequireVerified(ticket);
        RequireReview(ticket);
        await ValidateTechnician(input.TechnicianId, ticket.UnitId, ct);
        ticket.TechnicianId = input.TechnicianId;
        if (ticket.Status == "new")
            ticket.Status = "received";
        Touch(ticket);
        if (ticket.AssetId is { } assetId)
        {
            var asset = await AssetExists(assetId, ct);
            asset.Status = "repair";
            Touch(asset);
            Audit(a, "Asset", asset.Id, "repair_assigned", new { ticket.Id });
        }

        Audit(a, "Ticket", id, "assign", new { ticket.TechnicianId });
        return await Finish(tx, ticket, ct);
    }

    public async Task<RepairTicket> ProgressTicket(CurrentAccess a, Guid id, ProgressInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => TicketLocks(id, null, null, ct));
        var confirmation = input.Status is "done" or "rejected";
        var ticket = await TicketExists(a, id, confirmation ? "repairs.confirm" : "repairs.update", ct);
        Version(ticket, input.Version);
        RequireReview(ticket);
        if (ticket.RequiresHandover && (input.Status == "done" || input.Status == "rejected" && ticket.SentAt is not null
            || !confirmation && ticket.SentAt is null))
            throw new BusinessError(409, "Thao tác cần biên bản giao hoặc trả thiết bị đã ký.");
        if (ticket.Status is "done" or "rejected")
            throw new BusinessError(409, "Phiếu đã kết thúc, không được mở lại.");
        if (!confirmation && ticket.TechnicianId != a.UserId && !Scope(a, "repairs.assign").Allows(ticket.UnitId))
            throw new BusinessError(403, "Chỉ kỹ thuật viên được giao hoặc người phân công được cập nhật.");
        var allowed = (ticket.Status, input.Status) switch
        {
            ("received", "progress") => true,
            ("progress", "waiting") => true,
            ("waiting", "progress") => true,
            ("waiting", "done") => true,
            ("new", "rejected") => true,
            ("received", "rejected") => true,
            _ => false
        };
        if (!allowed)
            throw new BusinessError(409, "Chuyển trạng thái sửa chữa không hợp lệ.");
        var result = Text(input.Result, input.Status is "waiting" or "done" or "rejected" || ticket.Status == "waiting" ? 3 : 0, 2000, "Kết quả/lý do");
        if (input.Cost < 0 || input.Cost > 9999999999999999.99m || decimal.Round(input.Cost, 2) != input.Cost)
            throw new BusinessError(400, "Chi phí không hợp lệ.");
        var previous = ticket.Status;
        ticket.Status = input.Status;
        ticket.Result = result;
        ticket.Cost = input.Cost;
        ticket.RepairOutcome = ticket.RequiresHandover && input.Status == "waiting" ? "good" : null;
        Touch(ticket);
        if (ticket.AssetId is { } assetId)
        {
            var asset = await AssetExists(assetId, ct);
            var others = await db.RepairTickets.Where(x => x.AssetId == assetId && x.Id != id && x.Status != "done" && x.Status != "rejected").Select(x => x.Status).ToArrayAsync(ct);
            asset.Status = others.Any(x => x != "new") ? "repair" : others.Length > 0 ? "broken" : input.Status == "done" ? "good" : input.Status == "rejected" ? "broken" : "repair";
            Touch(asset);
            Audit(a, "Asset", asset.Id, "repair_progress", new { ticket.Id, asset.Status });
        }

        Audit(a, "Ticket", id, "progress", new { previous, ticket.Status, ticket.Cost, ticket.Result });
        return await Finish(tx, ticket, ct);
    }

    public async Task DeleteTicket(CurrentAccess a, Guid id, Guid version, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => TicketLocks(id, null, null, ct));
        var ticket = await TicketExists(a, id, "tickets.delete", ct);
        Version(ticket, version);
        if (ticket.Status != "new")
            throw new BusinessError(409, "Chỉ xóa phiếu chưa tiếp nhận.");
        db.RepairTickets.Remove(ticket);
        Audit(a, "Ticket", id, "delete", new { ticket.Description });
        await Finish(tx, true, ct);
    }
}
