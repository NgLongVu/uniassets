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

public sealed partial class StructureOperations(UniAssetsDbContext db, IReadCache cache) : OperationModule(db, cache), IStructureOperations
{
    public async Task<Unit> SaveUnit(CurrentAccess a, string? id, UnitInput input, CancellationToken ct)
    {
        Global(a, id is null ? "units.create" : "units.update");
        await using var tx = await Begin(ct);
        var entity = id is null ? new Unit
        {
            Id = Code(input.Id)
        }

        : await db.Units.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy đơn vị.");
        if (id is not null && (entity.Version != input.Version || input.Id != id))
            throw new BusinessError(409, "Mã đơn vị cố định hoặc dữ liệu đã thay đổi.");
        if (input.ParentId is { } parent)
        {
            await UnitExists(parent, ct);
            var tree = await db.Units.AsNoTracking().Select(x => new UnitNode(x.Id, x.ParentId)).ToArrayAsync(ct);
            var seen = new HashSet<string>
            {
                entity.Id
            };
            string? cursor = parent;
            while (cursor is not null)
            {
                if (!seen.Add(cursor))
                    throw new BusinessError(409, "Đơn vị cha tạo thành chu trình.");
                cursor = tree.Single(x => x.Id == cursor).ParentId;
            }
        }

        if (id == "TRUONG" && input.ParentId is not null)
            throw new BusinessError(409, "Đơn vị trường phải là gốc.");
        if (input.Type is not ("school" or "faculty" or "department" or "group" or "center" or "office"))
            throw new BusinessError(400, "Loại đơn vị không hợp lệ.");
        if (input.Type == "center" && !await db.Units.AnyAsync(x => x.Id == input.ParentId && x.Type == "faculty", ct))
            throw new BusinessError(400, "Trung tâm trực thuộc phải chọn khoa làm đơn vị cha.");
        if (input.Type == "office" && input.ParentId is null)
            throw new BusinessError(400, "Phòng ban phải có đơn vị cấp trên.");
        if (id is not null && input.Type != "faculty" && await db.Units.AnyAsync(x => x.ParentId == id && x.Type == "center", ct))
            throw new BusinessError(409, "Chuyển các trung tâm trực thuộc sang khoa khác trước khi đổi loại đơn vị.");
        entity.Name = Text(input.Name, 2, 200, "Tên đơn vị");
        entity.Type = input.Type;
        entity.ParentId = input.ParentId;
        entity.Version = Guid.NewGuid();
        if (id is null)
            db.Units.Add(entity);
        Audit(a, "Unit", entity.Id, id is null ? "create" : "update", new { entity.Name, entity.ParentId });
        return await Finish(tx, entity, ct);
    }

    public async Task DeleteUnit(CurrentAccess a, string id, Guid version, CancellationToken ct)
    {
        Global(a, "units.delete");
        await using var tx = await Begin(ct);
        var entity = await db.Units.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy đơn vị.");
        if (id == "TRUONG" || entity.Version != version)
            throw new BusinessError(409, "Không thể xóa đơn vị gốc hoặc dữ liệu đã đổi.");
        if (await db.Units.AnyAsync(x => x.ParentId == id, ct))
            throw new BusinessError(409, "Đơn vị còn đơn vị trực thuộc. Hãy chuyển hoặc xóa đơn vị con trước.");
        if (await db.Rooms.AnyAsync(x => x.UnitId == id, ct)
            || await db.Buildings.AnyAsync(x => x.UnitId == id, ct)
            || await db.StaffMembers.AnyAsync(x => x.UnitId == id, ct))
            throw new BusinessError(409, "Đơn vị còn tòa nhà, phòng hoặc nhân sự phụ trách trực thuộc.");
        if (await db.Assets.AnyAsync(x => x.UnitId == id, ct)
            || await db.PublishedAssets.AnyAsync(x => x.UnitId == id, ct))
            throw new BusinessError(409, "Đơn vị còn hồ sơ tài sản liên kết, không thể xóa.");
        if (await db.RoleGrants.AnyAsync(x => x.UnitId == id, ct))
            throw new BusinessError(409, "Đơn vị đang được gán phạm vi quyền cho tài khoản người dùng.");
        if (await db.Transfers.AnyAsync(x => x.FromUnitId == id || x.ToUnitId == id, ct)
            || await db.RepairTickets.AnyAsync(x => x.UnitId == id, ct)
            || await db.Inventories.AnyAsync(x => x.UnitId == id, ct)
            || await db.InventoryItems.AnyAsync(x => x.UnitId == id, ct)
            || await db.AssetDisposals.AnyAsync(x => x.UnitId == id, ct))
            throw new BusinessError(409, "Đơn vị đã phát sinh hồ sơ nghiệp vụ (bàn giao, sửa chữa, kiểm kê, thanh lý), không thể xóa.");
        db.Units.Remove(entity);
        Audit(a, "Unit", id, "delete", new { entity.Name });
        await Finish(tx, true, ct);
    }

    private async Task<IQueryable<Room>> RoomQuery(CurrentAccess a, ReportFilter filter, CancellationToken ct)
    {
        var scope = Scope(a, "rooms.read");
        var query = db.Rooms.AsNoTracking().Where(x => scope.AllUnits || scope.UnitIds.Contains(x.UnitId));
        if (!string.IsNullOrEmpty(filter.UnitId))
        {
            var selected = new HashSet<string> { filter.UnitId };
            if (filter.IncludeDescendants)
            {
                var tree = await db.Units.AsNoTracking().Select(x => new UnitNode(x.Id, x.ParentId)).ToArrayAsync(ct);
                selected.UnionWith(AccessPolicy.Resolve([new("rooms", filter.UnitId, ScopeType.Subtree, ["rooms"])], tree).SelectMany(x => x.UnitIds));
            }
            query = query.Where(x => selected.Contains(x.UnitId));
        }
        if (!string.IsNullOrWhiteSpace(filter.Search))
        {
            var term = filter.Search.Trim().ToUpperInvariant();
            query = query.Where(x => x.Code.Contains(term) || EF.Functions.Collate(x.Name, SearchCollation).ToUpper().Contains(term));
        }

        return query;
    }

    public async Task<PageResult<Room>> Rooms(CurrentAccess a, ReportFilter filter, int page, int size, CancellationToken ct) => await Page((await RoomQuery(a, filter, ct)).OrderBy(x => x.Code).ThenBy(x => x.Id), page, size, ct);
    public async Task<PageResult<LookupOption>> RoomLookup(CurrentAccess a, ReportFilter filter, Guid? id, int page, int size, CancellationToken ct)
    {
        var query = await RoomQuery(a, filter, ct);
        if (id is { } key)
            query = query.Where(x => x.Id == key);
        return await Page(query.OrderBy(x => x.Code).ThenBy(x => x.Id).Select(x => new LookupOption(x.Id.ToString().ToLower(), x.Code + " · " + x.Name, x.UnitId, null, null)), page, Math.Clamp(size, 1, 50), ct);
    }

    public async Task<Room> SaveRoom(CurrentAccess a, Guid? id, RoomInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => Task.FromResult(new[] { id is { } key ? RoomKey(key) : "room-code:" + Code(input.Code) }));
        Permit(a, id is null ? "rooms.create" : "rooms.update", input.UnitId);
        await UnitExists(input.UnitId, ct);
        var room = id is null ? new Room() : await RoomExists(id.Value, ct);
        if (id is not null)
        {
            Permit(a, "rooms.update", room.UnitId);
            Version(room, input.Version);
        }

        if (input.Capacity is < 1 or > 2000 || input.Kind is not ("classroom" or "computer_lab" or "laboratory" or "office" or "warehouse" or "technical")) throw new BusinessError(400, "Loại phòng hoặc sức chứa không hợp lệ.");
        if (input.BuildingId is { } building && !await db.Buildings.AnyAsync(x => x.Id == building, ct)) throw new BusinessError(400, "Không tìm thấy tòa nhà.");
        if (input.ResponsibleStaffId is { } person)
        {
            var staff = await db.StaffMembers.AsNoTracking().SingleOrDefaultAsync(x => x.Id == person, ct)
                ?? throw new BusinessError(400, "Không tìm thấy người phụ trách.");
            if (id is null || room.ResponsibleStaffId != person)
                Permit(a, "rooms.read", staff.UnitId);
        }
        if (id is not null && await db.Assets.CountAsync(x => x.RoomId == room.Id, ct) > input.Capacity) throw new BusinessError(409, "Sức chứa thấp hơn số tài sản đang bố trí.");
        room.BuildingId = input.BuildingId; room.ResponsibleStaffId = input.ResponsibleStaffId; room.Kind = input.Kind; room.Capacity = input.Capacity;
        room.Code = Code(input.Code);
        room.Name = Text(input.Name, 2, 200, "Tên phòng");
        room.UnitId = input.UnitId;
        Touch(room);
        if (id is null)
            db.Rooms.Add(room);
        Audit(a, "Room", room.Id, id is null ? "create" : "update", new { room.Code, room.UnitId, room.BuildingId, room.ResponsibleStaffId, room.Kind, room.Capacity });
        return await Finish(tx, room, ct);
    }

    public async Task DeleteRoom(CurrentAccess a, Guid id, Guid version, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => Task.FromResult(new[] { RoomKey(id) }));
        var room = await RoomExists(id, ct);
        Permit(a, "rooms.delete", room.UnitId);
        Version(room, version);
        if (await db.Assets.AnyAsync(x => x.RoomId == id, ct))
            throw new BusinessError(409, "Phòng đang bố trí tài sản. Hãy bàn giao tài sản sang nơi khác trước khi xóa.");
        if (await db.Transfers.AnyAsync(x => x.FromRoomId == id || x.ToRoomId == id, ct)
            || await db.RepairTickets.AnyAsync(x => x.RoomId == id, ct)
            || await db.Inventories.AnyAsync(x => x.RoomId == id, ct)
            || await db.InventoryItems.AnyAsync(x => x.ObservedRoomId == id, ct))
            throw new BusinessError(409, "Phòng đã phát sinh lịch sử bàn giao, sửa chữa hoặc kiểm kê nên phải giữ hồ sơ.");
        db.Rooms.Remove(room);
        Audit(a, "Room", id, "delete", new { room.Code });
        await Finish(tx, true, ct);
    }
}
