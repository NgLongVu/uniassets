using Microsoft.EntityFrameworkCore;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Application.Operations;
using UniAssets.Domain.Operations;

namespace UniAssets.Infrastructure.Operations;

public sealed partial class StructureOperations
{
    public async Task<Building[]> Buildings(CurrentAccess actor, CancellationToken ct)
    {
        var scope = Scope(actor, "rooms.read");
        return await db.Buildings.AsNoTracking().Where(x => scope.AllUnits || scope.UnitIds.Contains(x.UnitId) || db.Rooms.Any(r => r.BuildingId == x.Id && scope.UnitIds.Contains(r.UnitId))).OrderBy(x => x.Code).Take(2000).ToArrayAsync(ct);
    }
    public async Task<StaffMember[]> Staff(CurrentAccess actor, CancellationToken ct)
    {
        var scope = Scope(actor, "rooms.read");
        return await db.StaffMembers.AsNoTracking().Where(x => scope.AllUnits || scope.UnitIds.Contains(x.UnitId)).OrderBy(x => x.Code).Take(2000).ToArrayAsync(ct);
    }
    public async Task<Building> SaveBuilding(CurrentAccess actor, Guid? id, BuildingInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct);
        var permission = id is null ? "rooms.create" : "rooms.update"; Permit(actor, permission, input.UnitId); await UnitExists(input.UnitId, ct);
        var row = id is null ? new Building() : await db.Buildings.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy tòa nhà.");
        if (id is not null) { Permit(actor, permission, row.UnitId); Version(row, input.Version); }
        row.Code = Code(input.Code); row.Name = Text(input.Name, 2, 200, "Tên tòa nhà"); row.UnitId = input.UnitId; row.Address = Text(input.Address, 0, 300, "Địa chỉ"); Touch(row);
        if (id is null) db.Buildings.Add(row); Audit(actor, "Building", row.Id, id is null ? "create" : "update", new { row.Code, row.Name, row.UnitId, row.Address }); return await Finish(tx, row, ct);
    }
    public async Task<StaffMember> SaveStaff(CurrentAccess actor, Guid? id, StaffInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct);
        var permission = id is null ? "rooms.create" : "rooms.update"; Permit(actor, permission, input.UnitId); await UnitExists(input.UnitId, ct);
        var row = id is null ? new StaffMember() : await db.StaffMembers.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy người phụ trách.");
        if (id is not null) { Permit(actor, permission, row.UnitId); Version(row, input.Version); if (row.UnitId != input.UnitId && await db.Rooms.AnyAsync(x => x.ResponsibleStaffId == row.Id, ct)) throw new BusinessError(409, "Cần đổi người phụ trách phòng trước khi chuyển đơn vị nhân sự."); }
        if (input.UserId != row.UserId && !Scope(actor, "users.read").AllUnits) throw new BusinessError(403, "Liên kết tài khoản cần quyền quản lý tài khoản toàn trường.");
        if (input.UserId is not null && !await db.Users.AnyAsync(x => x.Id == input.UserId && x.IsActive, ct)) throw new BusinessError(400, "Tài khoản không hoạt động.");
        row.Code = Code(input.Code); row.FullName = Text(input.FullName, 2, 150, "Họ tên"); row.UnitId = input.UnitId; row.JobTitle = Text(input.JobTitle, 2, 150, "Chức trách"); row.UserId = input.UserId; Touch(row);
        if (id is null) db.StaffMembers.Add(row); Audit(actor, "StaffMember", row.Id, id is null ? "create" : "update", new { row.Code, row.FullName, row.UnitId, row.JobTitle, row.UserId }); return await Finish(tx, row, ct);
    }
}
