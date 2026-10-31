using Microsoft.EntityFrameworkCore;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Application.Operations;
using UniAssets.Domain.Operations;

namespace UniAssets.Infrastructure.Operations;

public sealed partial class OperationsService
{
    public Task<PageResult<TransferRow>> Transfers(CurrentAccess a, int page, int size, Guid? assetId, CancellationToken ct)
    {
        var scope = Scope(a,"transfers.read");
        var unit = a.RecordScope("transfers.read", "unit");
        var owner = a.RecordScope("transfers.read", "owner");
        var query = db.Transfers.AsNoTracking().Where(x => (scope.AllUnits || scope.UnitIds.Contains(x.FromUnitId) || scope.UnitIds.Contains(x.ToUnitId)) && (unit.AllUnits || unit.UnitIds.Contains(x.FromUnitId) || unit.UnitIds.Contains(x.ToUnitId) || x.CreatorId == a.UserId && (owner.AllUnits || owner.UnitIds.Contains(x.FromUnitId) || owner.UnitIds.Contains(x.ToUnitId))));
        if (assetId is { } filter) query = query.Where(x => x.AssetId == filter);
        return Page(query.OrderByDescending(x=>x.CreatedAt).Select(x => new TransferRow(x.Id,x.Version,x.CreatedAt,x.UpdatedAt,x.AssetId,x.FromUnitId,x.FromRoomId,x.ToUnitId,x.ToRoomId,x.Receiver,x.Reason,x.Status,x.CreatorId,x.ProcessedBy,x.ProcessedAt,
            db.Assets.Where(asset=>asset.Id==x.AssetId).Select(asset=>asset.Code+" · "+asset.Name).FirstOrDefault(),
            db.Units.Where(unit=>unit.Id==x.FromUnitId).Select(unit=>unit.Name).FirstOrDefault(),
            db.Rooms.Where(room=>room.Id==x.FromRoomId).Select(room=>room.Code+" · "+room.Name).FirstOrDefault(),
            db.Units.Where(unit=>unit.Id==x.ToUnitId).Select(unit=>unit.Name).FirstOrDefault(),
            db.Rooms.Where(room=>room.Id==x.ToRoomId).Select(room=>room.Code+" · "+room.Name).FirstOrDefault())),page,size,ct);
    }
    private async Task<Transfer> TransferExists(Guid id, CancellationToken ct) => await db.Transfers.SingleOrDefaultAsync(x=>x.Id==id,ct) ?? throw new BusinessError(404,"Không tìm thấy phiếu bàn giao.");
    public async Task<Transfer> SaveTransfer(CurrentAccess a, Guid? id, TransferInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => TransferLocks(id, input.AssetId, input.ToRoomId, ct)); var permission = id is null?"transfers.create":"transfers.update";
        if (id is { } existingId)
        {
            var processed = await TransferExists(existingId, ct);
            Version(processed, input.Version); Permit(a, permission, processed.FromUnitId);
            if (!a.CanAccessRecord(permission, processed.FromUnitId, processed.CreatorId)) throw new BusinessError(403, "Chỉ được sửa phiếu do mình lập.");
            if (processed.Status == "confirmed")
            {
                if (input.AssetId != processed.AssetId || input.ToUnitId != processed.ToUnitId || input.ToRoomId != processed.ToRoomId)
                    throw new BusinessError(409, "Đổi đích phiếu đã nhận phải dùng thao tác điều chỉnh có quyền xác nhận.");
                var previous = new { processed.Receiver, processed.Reason };
                processed.Receiver = Text(input.Receiver, 2, 150, "Người nhận"); processed.Reason = Text(input.Reason, 3, 2000, "Lý do"); Touch(processed);
                Audit(a, "Transfer", processed.Id, "metadata", new { previous, processed.Receiver, processed.Reason });
                return await Finish(tx, processed, ct);
            }
        }
        var asset = await AssetExists(input.AssetId,ct); Permit(a,permission,asset.UnitId);
        if (asset.Status!="good" || await db.RepairTickets.AnyAsync(x=>x.AssetId==asset.Id && x.Status!="done" && x.Status!="rejected",ct)) throw new BusinessError(409,"Chỉ bàn giao tài sản hoạt động tốt, không có sửa chữa đang mở.");
        await UnitExists(input.ToUnitId,ct);
        // A sender may propose a destination outside its scope; only the recipient can confirm it.
        if (input.ToRoomId is { } roomId) await RoomExists(roomId,ct);
        if (asset.UnitId==input.ToUnitId && asset.RoomId==input.ToRoomId) throw new BusinessError(400,"Vị trí nhận trùng vị trí hiện tại.");
        var transfer = id is null ? new Transfer { AssetId=asset.Id, FromUnitId=asset.UnitId, FromRoomId=asset.RoomId, CreatorId=a.UserId } : await TransferExists(id.Value,ct);
        if (id is not null)
        {
            Version(transfer,input.Version); Permit(a,permission,transfer.FromUnitId);
            if (!a.CanAccessRecord(permission, transfer.FromUnitId, transfer.CreatorId)) throw new BusinessError(403,"Chỉ được sửa phiếu do mình lập.");
            if (transfer.Status!="pending" || transfer.AssetId!=input.AssetId) throw new BusinessError(409,"Chỉ sửa phiếu chờ xử lý và không đổi tài sản.");
        }
        transfer.ToUnitId=input.ToUnitId; transfer.ToRoomId=input.ToRoomId; transfer.Receiver=Text(input.Receiver,2,150,"Người nhận"); transfer.Reason=Text(input.Reason,3,2000,"Lý do"); Touch(transfer);
        if (id is null) db.Transfers.Add(transfer); Audit(a,"Transfer",transfer.Id,id is null?"create":"update",new {transfer.AssetId,transfer.FromUnitId,transfer.FromRoomId,transfer.ToUnitId,transfer.ToRoomId,transfer.Receiver,transfer.Reason});
        return await Finish(tx,transfer,ct);
    }
    public async Task<Transfer> ProcessTransfer(CurrentAccess a, Guid id, VersionInput input, bool confirm, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => TransferLocks(id, null, null, ct)); var transfer=await TransferExists(id,ct); Version(transfer,input.Version);
        Permit(a,confirm?"transfers.confirm":"transfers.cancel",confirm?transfer.ToUnitId:transfer.FromUnitId);
        if (!a.CanAccessRecord(confirm ? "transfers.confirm" : "transfers.cancel", confirm ? transfer.ToUnitId : transfer.FromUnitId, transfer.CreatorId)) throw new BusinessError(403,"Không được xử lý phiếu của người khác.");
        if (transfer.Status!="pending") throw new BusinessError(409,"Phiếu đã được xử lý.");
        if (confirm)
        {
            var asset=await AssetExists(transfer.AssetId,ct);
            if (asset.UnitId!=transfer.FromUnitId || asset.RoomId!=transfer.FromRoomId || asset.Status!="good" || await db.RepairTickets.AnyAsync(x=>x.AssetId==asset.Id && x.Status!="done" && x.Status!="rejected",ct)) throw new BusinessError(409,"Tài sản đã đổi vị trí/tình trạng hoặc còn sửa chữa đang mở.");
            if (transfer.ToRoomId is { } roomId) await RoomExists(roomId,ct);
            asset.UnitId=transfer.ToUnitId; asset.RoomId=transfer.ToRoomId; Touch(asset);
            Audit(a,"Asset",asset.Id,"transfer",new {transfer.Id,transfer.FromUnitId,transfer.FromRoomId,transfer.ToUnitId,transfer.ToRoomId});
        }
        transfer.Status=confirm?"confirmed":"cancelled"; transfer.ProcessedBy=a.UserId; transfer.ProcessedAt=DateTimeOffset.UtcNow; Touch(transfer);
        Audit(a,"Transfer",id,transfer.Status,new {transfer.AssetId}); return await Finish(tx,transfer,ct);
    }
    public async Task DeleteTransfer(CurrentAccess a, Guid id, Guid version, CancellationToken ct)
    {
        await using var tx=await Begin(ct, () => TransferLocks(id, null, null, ct)); var transfer=await TransferExists(id,ct); Permit(a,"transfers.delete",transfer.FromUnitId); Version(transfer,version);
        if (transfer.Status!="pending") throw new BusinessError(409,"Phiếu đã xử lý phải giữ lịch sử.");
        if (!a.CanAccessRecord("transfers.delete", transfer.FromUnitId, transfer.CreatorId)) throw new BusinessError(403,"Không được xóa phiếu của người khác.");
        db.Transfers.Remove(transfer); Audit(a,"Transfer",id,"delete",new {transfer.AssetId}); await Finish(tx,true,ct);
    }
    public async Task<Transfer> CorrectTransfer(CurrentAccess a, Guid id, TransferCorrectionInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => TransferLocks(id, null, input.ToRoomId, ct)); var transfer = await TransferExists(id, ct); Version(transfer, input.Version);
        Permit(a, "transfers.update", transfer.FromUnitId); Permit(a, "transfers.confirm", transfer.ToUnitId); Permit(a, "transfers.confirm", input.ToUnitId);
        if (!a.CanAccessRecord("transfers.update", transfer.FromUnitId, transfer.CreatorId) ||
            !a.CanAccessRecord("transfers.confirm", transfer.ToUnitId, transfer.CreatorId) ||
            !a.CanAccessRecord("transfers.confirm", input.ToUnitId, transfer.CreatorId))
            throw new BusinessError(403, "Không được điều chỉnh phiếu của người khác.");
        if (transfer.Status != "confirmed") throw new BusinessError(409, "Chỉ điều chỉnh đích phiếu đã nhận.");
        var asset = await AssetExists(transfer.AssetId, ct);
        if (asset.UnitId != transfer.ToUnitId || asset.RoomId != transfer.ToRoomId || asset.Status != "good" ||
            await db.Transfers.AnyAsync(x => x.AssetId == asset.Id && x.Id != id && (x.Status == "pending" || x.Status == "confirmed" && x.ProcessedAt >= transfer.ProcessedAt), ct) ||
            await db.RepairTickets.AnyAsync(x => x.AssetId == asset.Id && x.Status != "done" && x.Status != "rejected", ct))
            throw new BusinessError(409, "Tài sản đã thay đổi hoặc có nghiệp vụ tiếp theo. Không được sửa đích của phiếu cũ.");
        await UnitExists(input.ToUnitId, ct); if (input.ToRoomId is { } room) await RoomExists(room, ct);
        if (input.ToUnitId == transfer.ToUnitId && input.ToRoomId == transfer.ToRoomId || input.ToUnitId == transfer.FromUnitId && input.ToRoomId == transfer.FromRoomId)
            throw new BusinessError(400, "Đích điều chỉnh phải khác đích hiện tại và nơi giao ban đầu.");
        var reason = Text(input.Reason, 5, 2000, "Lý do điều chỉnh");
        var previous = new { transfer.ToUnitId, transfer.ToRoomId };
        transfer.ToUnitId = input.ToUnitId; transfer.ToRoomId = input.ToRoomId; Touch(transfer);
        asset.UnitId = input.ToUnitId; asset.RoomId = input.ToRoomId; Touch(asset);
        Audit(a, "Transfer", id, "correct_destination", new { previous, transfer.ToUnitId, transfer.ToRoomId, reason });
        Audit(a, "Asset", asset.Id, "correct_transfer", new { transfer.Id, previous, transfer.ToUnitId, transfer.ToRoomId, reason });
        return await Finish(tx, transfer, ct);
    }
    private IQueryable<RepairTicket> TicketQuery(CurrentAccess a, string permission)
    {
        var scope=Scope(a,permission);
        var unit = a.RecordScope(permission, "unit");
        var owner = a.RecordScope(permission, "owner");
        var assigned = a.RecordScope(permission, "assigned");
        return db.RepairTickets.AsNoTracking().Where(x=>(scope.AllUnits||scope.UnitIds.Contains(x.UnitId)) && (unit.AllUnits || unit.UnitIds.Contains(x.UnitId) || x.CreatorId == a.UserId && (owner.AllUnits || owner.UnitIds.Contains(x.UnitId)) || x.TechnicianId == a.UserId && (assigned.AllUnits || assigned.UnitIds.Contains(x.UnitId))));
    }
    public Task<PageResult<TicketRow>> Tickets(CurrentAccess a,int page,int size,Guid? assetId,CancellationToken ct)
    {
        var query=TicketQuery(a,"tickets.read");
        if(assetId is { } filter) query=query.Where(x=>x.AssetId==filter);
        return Page(query.OrderByDescending(x=>x.CreatedAt).Select(x=>new TicketRow(x.Id,x.Version,x.CreatedAt,x.UpdatedAt,x.UnitId,x.AssetId,x.RoomId,x.Description,x.CreatorId,x.TechnicianId,x.Status,x.Cost,x.Result,
            db.Assets.Where(asset=>asset.Id==x.AssetId).Select(asset=>asset.Code+" · "+asset.Name).FirstOrDefault(),
            db.Rooms.Where(room=>room.Id==x.RoomId).Select(room=>room.Code+" · "+room.Name).FirstOrDefault(),
            db.Units.Where(unit=>unit.Id==x.UnitId).Select(unit=>unit.Name).FirstOrDefault(),
            db.Users.Where(user=>user.Id==x.TechnicianId).Select(user=>user.FullName).FirstOrDefault())),page,size,ct);
    }
    private async Task<RepairTicket> TicketExists(CurrentAccess a, Guid id, string permission, CancellationToken ct)
    {
        var ticket=await db.RepairTickets.SingleOrDefaultAsync(x=>x.Id==id,ct)??throw new BusinessError(404,"Không tìm thấy phiếu sửa chữa.");
        Permit(a,permission,ticket.UnitId);
        if (!a.CanAccessRecord(permission, ticket.UnitId, ticket.CreatorId, ticket.TechnicianId)) throw new BusinessError(403,"Chỉ được truy cập phiếu của mình hoặc công việc được giao.");
        return ticket;
    }
    public async Task<RepairTicket> SaveTicket(CurrentAccess a,Guid? id,TicketInput input,CancellationToken ct)
    {
        await using var tx=await Begin(ct, () => TicketLocks(id, input.AssetId, input.RoomId, ct));
        if (id is not null)
        {
            var existing=await TicketExists(a,id.Value,"tickets.update",ct); Version(existing,input.Version);
            if(existing.Status!="new"||existing.AssetId!=input.AssetId||existing.RoomId!=input.RoomId) throw new BusinessError(409,"Chỉ sửa mô tả phiếu mới; không đổi đối tượng báo hỏng.");
            existing.Description=Text(input.Description,5,2000,"Mô tả sự cố"); Touch(existing); Audit(a,"Ticket",existing.Id,"update",new{existing.Description}); return await Finish(tx,existing,ct);
        }
        if(input.AssetId is null && input.RoomId is null) throw new BusinessError(400,"Chọn tài sản hoặc phòng có sự cố.");
        Asset? asset=input.AssetId is {} assetId?await AssetExists(assetId,ct):null;
        Room? room=input.RoomId is {} roomId?await RoomExists(roomId,ct):null;
        if(asset is not null && room is not null && asset.RoomId!=room.Id) throw new BusinessError(400,"Phòng không khớp vị trí tài sản.");
        var unit=asset?.UnitId??room!.UnitId; Permit(a,"tickets.create",unit);
        if(asset?.Status=="retired") throw new BusinessError(409,"Tài sản ngừng sử dụng không được mở yêu cầu sửa chữa.");
        var ticket=new RepairTicket{UnitId=unit,AssetId=asset?.Id,RoomId=room?.Id??asset?.RoomId,CreatorId=a.UserId,Description=Text(input.Description,5,2000,"Mô tả sự cố")};
        db.RepairTickets.Add(ticket);
        if(asset is not null){asset.Status=await db.RepairTickets.AnyAsync(x=>x.AssetId==asset.Id&&x.Status!="new"&&x.Status!="done"&&x.Status!="rejected",ct)?"repair":"broken";Touch(asset);Audit(a,"Asset",asset.Id,"reported_broken",new{ticket.Id});}
        Audit(a,"Ticket",ticket.Id,"create",new{ticket.AssetId,ticket.RoomId,ticket.Description}); return await Finish(tx,ticket,ct);
    }
    public async Task<object[]> Technicians(CurrentAccess a,string unitId,CancellationToken ct)
    {
        Permit(a,"repairs.assign",unitId);
        var units=await db.Units.AsNoTracking().Select(x=>new Domain.Authorization.UnitNode(x.Id,x.ParentId)).ToArrayAsync(ct);
        var grants=await db.RoleGrants.AsNoTracking().Include(x=>x.Role).ThenInclude(x=>x.Permissions).Where(x=>x.Role.Permissions.Any(p=>p.Permission=="repairs.update")).ToArrayAsync(ct);
        var ids=grants.GroupBy(x=>x.UserId).Where(g=>Domain.Authorization.AccessPolicy.Resolve(g.Select(x=>new Domain.Authorization.AccessGrant(x.RoleCode,x.UnitId,x.Scope,x.Role.Permissions.Select(p=>p.Permission).ToArray())),units).Any(s=>s.Permission=="repairs.update"&&s.Allows(unitId))).Select(g=>g.Key).ToArray();
        return await db.Users.AsNoTracking().Where(x=>x.IsActive&&ids.Contains(x.Id)).OrderBy(x=>x.FullName).Select(x=>(object)new{x.Id,x.FullName,x.Email}).ToArrayAsync(ct);
    }
    private async Task ValidateTechnician(string id,string unit,CancellationToken ct)
    {
        if(!await db.Users.AnyAsync(x=>x.Id==id&&x.IsActive,ct))throw new BusinessError(400,"Kỹ thuật viên không hoạt động.");
        var grants=await db.RoleGrants.AsNoTracking().Include(x=>x.Role).ThenInclude(x=>x.Permissions).Where(x=>x.UserId==id).ToArrayAsync(ct);
        var units=await db.Units.AsNoTracking().Select(x=>new Domain.Authorization.UnitNode(x.Id,x.ParentId)).ToArrayAsync(ct);
        if(!Domain.Authorization.AccessPolicy.Resolve(grants.Select(x=>new Domain.Authorization.AccessGrant(x.RoleCode,x.UnitId,x.Scope,x.Role.Permissions.Select(p=>p.Permission).ToArray())),units).Any(s=>s.Permission=="repairs.update"&&s.Allows(unit)))throw new BusinessError(400,"Người được giao chưa có quyền sửa chữa trong đơn vị.");
    }
    public async Task<RepairTicket> AssignTicket(CurrentAccess a,Guid id,AssignmentInput input,CancellationToken ct)
    {
        await using var tx=await Begin(ct, () => TicketLocks(id, null, null, ct));var ticket=await TicketExists(a,id,"repairs.assign",ct);Version(ticket,input.Version);
        if(ticket.Status is "done" or "rejected" or "waiting")throw new BusinessError(409,"Không thể phân công phiếu đã kết thúc hoặc đang chờ xác nhận.");
        await ValidateTechnician(input.TechnicianId,ticket.UnitId,ct);ticket.TechnicianId=input.TechnicianId;if(ticket.Status=="new")ticket.Status="received";Touch(ticket);
        if(ticket.AssetId is {} assetId){var asset=await AssetExists(assetId,ct);asset.Status="repair";Touch(asset);Audit(a,"Asset",asset.Id,"repair_assigned",new{ticket.Id});}
        Audit(a,"Ticket",id,"assign",new{ticket.TechnicianId});return await Finish(tx,ticket,ct);
    }
    public async Task<RepairTicket> ProgressTicket(CurrentAccess a,Guid id,ProgressInput input,CancellationToken ct)
    {
        await using var tx=await Begin(ct, () => TicketLocks(id, null, null, ct));var confirmation=input.Status is "done" or "rejected";var ticket=await TicketExists(a,id,confirmation?"repairs.confirm":"repairs.update",ct);Version(ticket,input.Version);
        if(ticket.Status is "done" or "rejected")throw new BusinessError(409,"Phiếu đã kết thúc, không được mở lại.");
        if(!confirmation && ticket.TechnicianId!=a.UserId && !Scope(a,"repairs.assign").Allows(ticket.UnitId))throw new BusinessError(403,"Chỉ kỹ thuật viên được giao hoặc người phân công được cập nhật.");
        var allowed=(ticket.Status,input.Status) switch{("received","progress")=>true,("progress","waiting")=>true,("waiting","progress")=>true,("waiting","done")=>true,("new","rejected")=>true,("received","rejected")=>true,_=>false};
        if(!allowed)throw new BusinessError(409,"Chuyển trạng thái sửa chữa không hợp lệ.");
        var result=Text(input.Result,input.Status is "waiting" or "done" or "rejected" || ticket.Status=="waiting"?3:0,2000,"Kết quả/lý do");
        if(input.Cost<0||input.Cost>9999999999999999.99m||decimal.Round(input.Cost,2)!=input.Cost)throw new BusinessError(400,"Chi phí không hợp lệ.");
        var previous=ticket.Status;ticket.Status=input.Status;ticket.Result=result;ticket.Cost=input.Cost;Touch(ticket);
        if(ticket.AssetId is {} assetId)
        {
            var asset=await AssetExists(assetId,ct);
            var others=await db.RepairTickets.Where(x=>x.AssetId==assetId&&x.Id!=id&&x.Status!="done"&&x.Status!="rejected").Select(x=>x.Status).ToArrayAsync(ct);
            asset.Status=others.Any(x=>x!="new")?"repair":others.Length>0?"broken":input.Status=="done"?"good":input.Status=="rejected"?"broken":"repair";
            Touch(asset);Audit(a,"Asset",asset.Id,"repair_progress",new{ticket.Id,asset.Status});
        }
        Audit(a,"Ticket",id,"progress",new{previous,ticket.Status,ticket.Cost,ticket.Result});return await Finish(tx,ticket,ct);
    }
    public async Task DeleteTicket(CurrentAccess a,Guid id,Guid version,CancellationToken ct)
    {await using var tx=await Begin(ct, () => TicketLocks(id, null, null, ct));var ticket=await TicketExists(a,id,"tickets.delete",ct);Version(ticket,version);if(ticket.Status!="new")throw new BusinessError(409,"Chỉ xóa phiếu chưa tiếp nhận.");db.RepairTickets.Remove(ticket);Audit(a,"Ticket",id,"delete",new{ticket.Description});await Finish(tx,true,ct);}
}
