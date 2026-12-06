using Microsoft.EntityFrameworkCore;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Application.Caching;
using UniAssets.Application.Operations;
using UniAssets.Domain.Operations;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.Infrastructure.Operations;

public abstract partial class OperationModule
{
    protected async Task<WorkflowReview> NewReview(string unitId, CancellationToken ct)
    {
        var units = await db.Units.AsNoTracking().ToDictionaryAsync(x => x.Id, ct);
        var seen = new HashSet<string>();
        string? current = unitId;
        while (current is not null && seen.Add(current) && units.TryGetValue(current, out var unit))
        {
            if (unit.Type == "faculty") return new() { FacultyUnitId = unit.Id };
            current = unit.ParentId;
        }
        return new() { Stage = "school_pending" };
    }
    protected static void RequireReview(IReviewedOperation operation)
    {
        if (operation.Review.Stage is not ("approved" or "legacy"))
            throw new BusinessError(409, "Hồ sơ phải được khoa duyệt chuyển cấp trường và cấp trường phê duyệt trước khi thực hiện.");
    }
}

public sealed class WorkflowOperations(UniAssetsDbContext db, IReadCache cache) : OperationModule(db, cache), IWorkflowOperations
{
    private async Task<VersionedEntity> Load(string kind, Guid id, CancellationToken ct) => kind switch {
        "disposals" => await db.AssetDisposals.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy hồ sơ."),
        "inventories" => await db.Inventories.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy hồ sơ."),
        "tickets" => await db.RepairTickets.SingleOrDefaultAsync(x => x.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy hồ sơ."),
        _ => throw new BusinessError(400, "Loại hồ sơ không hợp lệ.")
    };
    private async Task<string[]> Locks(string kind, Guid id, CancellationToken ct)
    {
        if (kind == "tickets") return await TicketLocks(id, null, null, ct);
        if (kind == "inventories") return await InventoryLocks(id, null, ct);
        if (kind != "disposals") throw new BusinessError(400, "Loại hồ sơ không hợp lệ.");
        var assetId = await db.AssetDisposals.Where(x => x.Id == id).Select(x => (Guid?)x.AssetId).SingleOrDefaultAsync(ct)
            ?? throw new BusinessError(404, "Không tìm thấy hồ sơ.");
        return (await AssetLocks(assetId, ct)).Append("disposal:" + id.ToString("N")).ToArray();
    }
    private static void Editable(VersionedEntity entity)
    {
        if (entity is AssetDisposal { Status: not "pending" } || entity is Inventory { Status: not "open" }
            || entity is RepairTicket { Status: not "new" })
            throw new BusinessError(409, "Hồ sơ đã thực hiện hoặc đã kết thúc, không được xét duyệt lại.");
        if (entity is RepairTicket { VerifiedAt: null })
            throw new BusinessError(409, "Bộ môn phải xác nhận báo hỏng trước khi gửi khoa xét duyệt.");
    }
    public async Task<object> Review(CurrentAccess actor, string kind, Guid id, WorkflowReviewInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => Locks(kind, id, ct));
        var entity = await Load(kind, id, ct);
        var operation = (IReviewedOperation)entity;
        Version(entity, input.Version); Editable(entity);
        var review = operation.Review;
        var permission = kind == "tickets" ? "repairs" : kind;
        var faculty = review.Stage == "faculty_pending";
        if (!faculty && review.Stage != "school_pending") throw new BusinessError(409, "Hồ sơ không đang chờ duyệt.");
        Permit(actor, permission + (faculty ? ".reviewfaculty" : ".reviewschool"), faculty ? review.FacultyUnitId ?? operation.UnitId : operation.UnitId);
        if (!input.Approve)
        {
            review.ReturnReason = Text(input.Reason, 5, 2000, "Lý do trả lại");
            review.ReturnedBy = actor.UserId; review.ReturnedAt = DateTimeOffset.UtcNow;
            review.Stage = "returned";
        }
        else if (faculty)
        {
            review.FacultyBy = actor.UserId; review.FacultyName = actor.FullName; review.FacultyAt = DateTimeOffset.UtcNow;
            review.Stage = "school_pending";
        }
        else
        {
            review.SchoolBy = actor.UserId; review.SchoolName = actor.FullName; review.SchoolAt = DateTimeOffset.UtcNow;
            review.Stage = "approved";
        }
        Touch(entity);
        Audit(actor, kind, id, input.Approve ? faculty ? "faculty_approve" : "school_approve" : "return", review);
        return await Finish(tx, (object)entity, ct);
    }
    public async Task<object> Resubmit(CurrentAccess actor, string kind, Guid id, WorkflowResubmitInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => Locks(kind, id, ct));
        var entity = await Load(kind, id, ct);
        var operation = (IReviewedOperation)entity;
        Version(entity, input.Version); Editable(entity);
        if (operation.Review.Stage != "returned") throw new BusinessError(409, "Chỉ gửi lại hồ sơ đã bị trả lại.");
        Permit(actor, kind + ".create", operation.UnitId);
        if (entity is RepairTicket ticket && !actor.CanAccessRecord("tickets.update", ticket.UnitId, ticket.CreatorId, ticket.TechnicianId))
            throw new BusinessError(403, "Chỉ người lập hoặc cán bộ đơn vị được sửa và gửi lại báo hỏng.");
        var revision = Text(input.Revision, 5, kind == "inventories" ? 200 : 2000, "Nội dung chỉnh sửa");
        if (entity is AssetDisposal disposal) disposal.Reason = revision;
        if (entity is RepairTicket repair) repair.Description = revision;
        if (entity is Inventory inventory) inventory.Name = revision;
        var previous = operation.Review;
        operation.Review = await NewReview(operation.UnitId, ct);
        Touch(entity);
        Audit(actor, kind, id, "resubmit", new { previous, revision });
        return await Finish(tx, (object)entity, ct);
    }
}
