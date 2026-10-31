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

public sealed partial class OperationsService(UniAssetsDbContext db, UniAssets.Application.Caching.IReadCache cache) : OperationModule(db, cache), IOperations
{
    public async Task<Unit> SaveUnit(CurrentAccess a, string? id, UnitInput input, CancellationToken ct)
    {
        Global(a, id is null ? "units.create" : "units.update");
        await using var tx = await Begin(ct);
        var entity = id is null ? new Unit { Id = Code(input.Id) } : await db.Units.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy đơn vị.");
        if (id is not null && (entity.Version != input.Version || input.Id != id)) throw new BusinessError(409, "Mã đơn vị cố định hoặc dữ liệu đã thay đổi.");
        if (input.ParentId is { } parent)
        {
            await UnitExists(parent, ct);
            var tree = await db.Units.AsNoTracking().Select(x => new UnitNode(x.Id, x.ParentId)).ToArrayAsync(ct);
            var seen = new HashSet<string> { entity.Id }; string? cursor = parent;
            while (cursor is not null) { if (!seen.Add(cursor)) throw new BusinessError(409, "Đơn vị cha tạo thành chu trình."); cursor = tree.Single(x => x.Id == cursor).ParentId; }
        }
        if (id == "TRUONG" && input.ParentId is not null) throw new BusinessError(409, "Đơn vị trường phải là gốc.");
        if (input.Type is not ("school" or "faculty" or "department" or "group")) throw new BusinessError(400, "Loại đơn vị không hợp lệ.");
        entity.Name = Text(input.Name, 2, 200, "Tên đơn vị"); entity.Type = input.Type; entity.ParentId = input.ParentId; entity.Version = Guid.NewGuid();
        if (id is null) db.Units.Add(entity); Audit(a, "Unit", entity.Id, id is null ? "create" : "update", new { entity.Name, entity.ParentId });
        return await Finish(tx, entity, ct);
    }
    public async Task DeleteUnit(CurrentAccess a, string id, Guid version, CancellationToken ct)
    {
        Global(a, "units.delete"); await using var tx = await Begin(ct);
        var entity = await db.Units.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy đơn vị.");
        if (id == "TRUONG" || entity.Version != version) throw new BusinessError(409, "Không thể xóa đơn vị gốc hoặc dữ liệu đã đổi.");
        db.Units.Remove(entity); Audit(a, "Unit", id, "delete", new { entity.Name }); await Finish(tx, true, ct);
    }
    private IQueryable<Room> RoomQuery(CurrentAccess a, ReportFilter filter)
    {
        var scope=Scope(a,"rooms.read");var query=db.Rooms.AsNoTracking().Where(x=>scope.AllUnits||scope.UnitIds.Contains(x.UnitId));
        if(!string.IsNullOrEmpty(filter.UnitId))query=query.Where(x=>x.UnitId==filter.UnitId);
        if(!string.IsNullOrWhiteSpace(filter.Search)){var term=filter.Search.Trim().ToUpperInvariant();query=query.Where(x=>x.Code.Contains(term)||EF.Functions.Collate(x.Name, SearchCollation).ToUpper().Contains(term));}
        return query;
    }
    public Task<PageResult<Room>> Rooms(CurrentAccess a, ReportFilter filter, int page, int size, CancellationToken ct)
        =>Page(RoomQuery(a,filter).OrderBy(x=>x.Code).ThenBy(x=>x.Id),page,size,ct);
    public Task<PageResult<LookupOption>> AssetLookup(CurrentAccess a,ReportFilter filter,Guid? id,int page,int size,CancellationToken ct)
    {
        var query=AssetQuery(a,"assets.read",filter);if(id is {} key)query=query.Where(x=>x.Id==key);
        return Page(query.OrderBy(x=>x.Code).ThenBy(x=>x.Id).Select(x=>new LookupOption(x.Id.ToString().ToLower(),x.Code+" · "+x.Name,x.UnitId,x.RoomId,x.Status)),page,Math.Clamp(size,1,50),ct);
    }
    public Task<PageResult<LookupOption>> RoomLookup(CurrentAccess a,ReportFilter filter,Guid? id,int page,int size,CancellationToken ct)
    {
        var query=RoomQuery(a,filter);if(id is {} key)query=query.Where(x=>x.Id==key);
        return Page(query.OrderBy(x=>x.Code).ThenBy(x=>x.Id).Select(x=>new LookupOption(x.Id.ToString().ToLower(),x.Code+" · "+x.Name,x.UnitId,null,null)),page,Math.Clamp(size,1,50),ct);
    }
    public async Task<Room> SaveRoom(CurrentAccess a, Guid? id, RoomInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => Task.FromResult(new[] { id is { } key ? RoomKey(key) : "room-code:" + Code(input.Code) })); Permit(a, id is null ? "rooms.create" : "rooms.update", input.UnitId); await UnitExists(input.UnitId, ct);
        var room = id is null ? new Room() : await RoomExists(id.Value, ct);
        if (id is not null) { Permit(a, "rooms.update", room.UnitId); Version(room, input.Version); }
        room.Code = Code(input.Code); room.Name = Text(input.Name,2,200,"Tên phòng"); room.UnitId = input.UnitId; Touch(room);
        if (id is null) db.Rooms.Add(room); Audit(a, "Room", room.Id, id is null ? "create" : "update", new { room.Code, room.UnitId }); return await Finish(tx, room, ct);
    }
    public async Task DeleteRoom(CurrentAccess a, Guid id, Guid version, CancellationToken ct)
    { await using var tx = await Begin(ct, () => Task.FromResult(new[] { RoomKey(id) })); var room = await RoomExists(id,ct); Permit(a,"rooms.delete",room.UnitId); Version(room,version); db.Rooms.Remove(room); Audit(a,"Room",id,"delete",new {room.Code}); await Finish(tx,true,ct); }
    public Task<PageResult<AssetRow>> Assets(CurrentAccess a, ReportFilter filter, int page, int size, CancellationToken ct)
        => Page(AssetQuery(a,"assets.read",filter).OrderBy(x=>x.Code).Select(x=>new AssetRow(x.Id,x.Version,x.CreatedAt,x.UpdatedAt,x.Code,x.Name,x.Category,x.UnitId,x.RoomId,x.Status,x.Price,x.Bought,x.Warranty,x.Note,
            db.Rooms.Where(room=>room.Id==x.RoomId).Select(room=>room.Code+" · "+room.Name).FirstOrDefault())),page,size,ct);
    public async Task<Asset> SaveAsset(CurrentAccess a, Guid? id, AssetInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => id is { } key ? AssetLocks(key, ct) : NewAssetLocks(input.Code)); var permission = id is null ? "assets.create" : "assets.update"; Permit(a,permission,input.UnitId); await UnitExists(input.UnitId,ct);
        var asset = id is null ? new Asset { UnitId = input.UnitId } : await AssetExists(id.Value,ct);
        if (id is not null) { Permit(a,permission,asset.UnitId); Version(asset,input.Version); if (asset.UnitId != input.UnitId || asset.RoomId != input.RoomId) throw new BusinessError(409,"Đổi đơn vị hoặc vị trí tài sản phải qua phiếu bàn giao."); }
        else if (input.RoomId is not null) throw new BusinessError(400,"Tài sản mới chưa bố trí phòng. Hãy lập bàn giao để đưa vào phòng.");
        ApplyAssetInput(asset, input);
        if (id is null) db.Assets.Add(asset); Audit(a,"Asset",asset.Id,id is null?"create":"update",new {asset.Code,asset.Name,asset.Price,asset.Category,asset.Bought,asset.Warranty,asset.Note}); return await Finish(tx,asset,ct);
    }
    private static void ApplyAssetInput(Asset asset, AssetInput input)
    {
        if (input.Price < 0 || input.Price > 9999999999999999.99m || decimal.Round(input.Price,2) != input.Price || input.Bought is { } bought && input.Warranty < bought) throw new BusinessError(400,"Giá hoặc thời hạn bảo hành không hợp lệ.");
        asset.Code = Code(input.Code); asset.Name = Text(input.Name,2,200,"Tên tài sản"); asset.Category = Text(input.Category,1,100,"Loại tài sản");
        asset.Price = input.Price; asset.Bought = input.Bought; asset.Warranty = input.Warranty; asset.Note = Text(input.Note,0,2000,"Ghi chú"); Touch(asset);
    }
    public async Task<Asset> AssetStatus(CurrentAccess a, Guid id, StatusInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => AssetLocks(id, ct)); var asset = await AssetExists(id,ct); Permit(a,"assets.update_status",asset.UnitId); Version(asset,input.Version);
        if (input.Status is not ("good" or "broken" or "retired")) throw new BusinessError(400,"Trạng thái không hợp lệ; trạng thái đang sửa được quản lý qua phiếu sửa chữa.");
        var reason = Text(input.Reason,3,2000,"Lý do");
        if (await db.RepairTickets.AnyAsync(x=>x.AssetId==id && x.Status!="done" && x.Status!="rejected",ct) || await db.Transfers.AnyAsync(x=>x.AssetId==id && x.Status=="pending",ct)) throw new BusinessError(409,"Tài sản còn phiếu sửa chữa hoặc bàn giao đang mở.");
        var previous = asset.Status; asset.Status = input.Status; Touch(asset); Audit(a,"Asset",id,"status",new {previous,asset.Status,reason}); return await Finish(tx,asset,ct);
    }
    public async Task DeleteAsset(CurrentAccess a, Guid id, Guid version, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => AssetLocks(id, ct)); var asset = await AssetExists(id,ct); Permit(a,"assets.delete",asset.UnitId); Version(asset,version);
        if (await db.AuditEntries.AnyAsync(x=>x.EntityType=="Asset" && x.EntityId==id.ToString() && x.Action!="create",ct)) throw new BusinessError(409,"Tài sản có lịch sử. Hãy chuyển sang ngừng sử dụng.");
        db.Assets.Remove(asset); Audit(a,"Asset",id,"delete",new {asset.Code}); await Finish(tx,true,ct);
    }
    public async Task<AuditEntry[]> History(CurrentAccess a, string type, string id, CancellationToken ct)
    {
        if (type != "Asset" || !Guid.TryParse(id,out var key)) throw new BusinessError(400,"Loại lịch sử không được hỗ trợ.");
        var asset = await AssetExists(key,ct); Permit(a,"assets.read",asset.UnitId);
        return await db.AuditEntries.AsNoTracking().Where(x=>x.EntityType==type && x.EntityId==id).OrderByDescending(x=>x.CreatedAt).Take(200).ToArrayAsync(ct);
    }
}
