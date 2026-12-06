using Microsoft.EntityFrameworkCore;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Domain.Operations;

namespace UniAssets.Infrastructure.Operations;

public sealed partial class RepairOperations
{
    public async Task<RepairTicket> RecordHandover(CurrentAccess actor, Guid id, string stage, Guid version, byte[] pdf, CancellationToken ct)
    {
        if (stage is not ("dispatch" or "return"))
            throw new BusinessError(400, "Loại biên bản không hợp lệ.");
        if (pdf.Length < 12 || pdf.Length > 5 * 1024 * 1024 || !pdf.AsSpan().StartsWith("%PDF-"u8)
            || pdf.AsSpan(Math.Max(0, pdf.Length - 1024)).IndexOf("%%EOF"u8) < 0)
            throw new BusinessError(400, "Chọn bản PDF đã ký, tối đa 5 MB.");

        await using var tx = await Begin(ct, () => TicketLocks(id, null, null, ct));
        var ticket = await TicketExists(actor, id, stage == "dispatch" ? "repairs.assign" : "repairs.confirm", ct);
        Version(ticket, version);
        RequireReview(ticket);
        if (!ticket.RequiresHandover || ticket.AssetId is not { } assetId)
            throw new BusinessError(409, "Phiếu này không có quy trình giao nhận thiết bị.");
        var asset = await AssetExists(assetId, ct);
        if (asset.UnitId != ticket.UnitId)
            throw new BusinessError(409, "Thiết bị đã chuyển đơn vị.");

        if (stage == "dispatch")
        {
            if (ticket.Status != "received" || ticket.SentAt is not null || ticket.TechnicianId is null)
                throw new BusinessError(409, "Chỉ lập biên bản giao cho phiếu đã phân công và chưa giao.");
            if (await db.Transfers.AnyAsync(x => x.AssetId == assetId && x.Status == "pending", ct)
                || await db.RepairTickets.AnyAsync(x => x.Id != id && x.AssetId == assetId && x.Status != "done" && x.Status != "rejected", ct))
                throw new BusinessError(409, "Xử lý các phiếu bàn giao hoặc sửa chữa khác đang mở của thiết bị trước.");
            await ValidateTechnician(ticket.TechnicianId, ticket.UnitId, ct);
            ticket.RoomId = asset.RoomId;
            ticket.SentBy = actor.UserId;
            ticket.SentAt = DateTimeOffset.UtcNow;
        }
        else
        {
            if (ticket.SentBy != actor.UserId)
                throw new BusinessError(403, "Chỉ đúng tài khoản đã giao thiết bị đi sửa được xác nhận nhận lại thiết bị.");
            if (ticket.Status != "waiting" || ticket.SentAt is null || ticket.RepairOutcome is not ("good" or "retired"))
                throw new BusinessError(409, "Chỉ xác nhận trả khi thiết bị đã giao đi và có kết quả sửa chữa.");
            if (asset.RoomId != ticket.RoomId)
                throw new BusinessError(409, "Vị trí của thiết bị đã thay đổi so với lúc giao đi sửa.");
            ticket.ReturnedAt = DateTimeOffset.UtcNow;
            ticket.ReturnedTo = actor.UserId;
            ticket.Status = "done";
            asset.Status = ticket.RepairOutcome;
            Touch(asset);
            Audit(actor, "Asset", asset.Id, "repair_return", new { ticket.Id, ticket.RoomId, asset.Status });
        }

        db.RepairDocuments.Add(new RepairDocument { TicketId = id, Stage = stage, Content = pdf });
        Touch(ticket);
        Audit(actor, "Ticket", id, stage == "dispatch" ? "repair_dispatch" : "repair_return",
            new { ticket.AssetId, ticket.RoomId, ticket.TechnicianId, ticket.SentBy, ticket.SentAt, ticket.ReturnedTo, ticket.ReturnedAt });
        return await Finish(tx, ticket, ct);
    }

    public async Task<byte[]> HandoverDocument(CurrentAccess actor, Guid id, string stage, CancellationToken ct)
    {
        await TicketExists(actor, id, "tickets.read", ct);
        return await db.RepairDocuments.AsNoTracking().Where(x => x.TicketId == id && x.Stage == stage)
            .Select(x => x.Content).SingleOrDefaultAsync(ct)
            ?? throw new BusinessError(404, "Không tìm thấy biên bản giao nhận.");
    }
}
