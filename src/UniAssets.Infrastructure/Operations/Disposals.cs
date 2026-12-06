using Microsoft.EntityFrameworkCore;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Application.Caching;
using UniAssets.Application.Operations;
using UniAssets.Domain.Operations;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.Infrastructure.Operations;

public sealed class DisposalOperations(UniAssetsDbContext db, IReadCache cache) : OperationModule(db, cache), IDisposalOperations
{
    public Task<PageResult<DisposalRow>> List(CurrentAccess actor, int page, int size, CancellationToken ct)
    {
        var scope = Scope(actor, "disposals.read");
        return Page(db.AssetDisposals.AsNoTracking().Where(x => scope.AllUnits || scope.UnitIds.Contains(x.UnitId))
            .OrderByDescending(x => x.CreatedAt).ThenBy(x => x.Id)
            .Select(x => new DisposalRow(x.Id, x.Version, x.AssetId, db.Assets.Where(a => a.Id == x.AssetId).Select(a => a.Code).First(),
                db.Assets.Where(a => a.Id == x.AssetId).Select(a => a.Name).First(), x.UnitId, x.Reason, x.Status, x.DecisionNumber,
                x.Proceeds, db.Users.Where(u => u.Id == x.RequestedBy).Select(u => u.FullName).FirstOrDefault() ?? "Người lập",
                db.Users.Where(u => u.Id == x.ProcessedBy).Select(u => u.FullName).FirstOrDefault(), x.CreatedAt, x.ProcessedAt,
                x.ContractNumber, x.InspectionResult, x.InspectedStatus, x.InspectedAt,
                db.Assets.Where(a => a.Id == x.AssetId).Select(a => a.Category).FirstOrDefault(),
                db.Assets.Where(a => a.Id == x.AssetId).Select(a => a.Price).FirstOrDefault(), x.Review)), page, size, ct);
    }

    private async Task Eligible(Asset asset, CancellationToken ct)
    {
        if (asset.Status is not ("good" or "broken" or "retired"))
            throw new BusinessError(409, "Chỉ thanh lý tài sản đã đối soát, không đang sửa hoặc đã thanh lý.");
        if (await db.RepairTickets.AnyAsync(x => x.AssetId == asset.Id && x.Status != "done" && x.Status != "rejected", ct)
            || await db.Transfers.AnyAsync(x => x.AssetId == asset.Id && x.Status == "pending", ct)
            || await db.InventoryItems.AnyAsync(x => x.AssetId == asset.Id && x.IsActive && db.Inventories.Any(i => i.Id == x.InventoryId && i.Status == "open"), ct))
            throw new BusinessError(409, "Tài sản còn sửa chữa, bàn giao hoặc kiểm kê đang mở. Xử lý các nghiệp vụ này trước khi thanh lý.");
    }

    public async Task<AssetDisposal> Create(CurrentAccess actor, DisposalInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => AssetLocks(input.AssetId, ct));
        var asset = await AssetExists(input.AssetId, ct);
        Permit(actor, "disposals.create", asset.UnitId);
        Version(asset, input.AssetVersion);
        await Eligible(asset, ct);
        if (await db.AssetDisposals.AnyAsync(x => x.AssetId == asset.Id && x.Status == "pending", ct))
            throw new BusinessError(409, "Tài sản đã có đề nghị thanh lý chờ xác nhận.");
        var row = new AssetDisposal { AssetId = asset.Id, UnitId = asset.UnitId, ExpectedAssetVersion = asset.Version,
            Reason = Text(input.Reason, 5, 2000, "Lý do thanh lý"), RequestedBy = actor.UserId,
            InspectionResult = Text(input.InspectionResult ?? "", 5, 2000, "Kết quả kiểm tra"),
            InspectedStatus = asset.Status, InspectedAt = DateTimeOffset.UtcNow };
        row.Review = await NewReview(row.UnitId, ct);
        db.AssetDisposals.Add(row);
        Audit(actor, "AssetDisposal", row.Id, "create", new { row.AssetId, row.UnitId, row.Reason, row.InspectionResult, row.InspectedStatus, row.InspectedAt });
        return await Finish(tx, row, ct);
    }

    private async Task<string[]> Locks(Guid id, CancellationToken ct)
    {
        var assetId = await db.AssetDisposals.AsNoTracking().Where(x => x.Id == id).Select(x => (Guid?)x.AssetId).SingleOrDefaultAsync(ct)
            ?? throw new BusinessError(404, "Không tìm thấy hồ sơ thanh lý.");
        return (await AssetLocks(assetId, ct)).Append("disposal:" + id.ToString("N")).ToArray();
    }

    public async Task<AssetDisposal> Complete(CurrentAccess actor, Guid id, DisposalCompletion input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => Locks(id, ct));
        var row = await db.AssetDisposals.SingleAsync(x => x.Id == id, ct);
        Permit(actor, "disposals.confirm", row.UnitId);
        Version(row, input.Version);
        RequireReview(row);
        if (row.Status != "pending") throw new BusinessError(409, "Hồ sơ đã được xử lý.");
        var asset = await AssetExists(row.AssetId, ct);
        Permit(actor, "disposals.confirm", asset.UnitId);
        Version(asset, row.ExpectedAssetVersion);
        await Eligible(asset, ct);
        if (input.Proceeds < 0 || input.Proceeds > 9999999999999999.99m || decimal.Round(input.Proceeds, 2) != input.Proceeds)
            throw new BusinessError(400, "Giá trị thu hồi không hợp lệ.");
        row.DecisionNumber = Text(input.DecisionNumber, 2, 100, "Số quyết định");
        row.ContractNumber = string.IsNullOrWhiteSpace(input.ContractNumber) ? null : Text(input.ContractNumber, 1, 100, "Số hợp đồng");
        row.Proceeds = input.Proceeds;
        row.Status = "completed";
        row.ProcessedBy = actor.UserId;
        row.ProcessedAt = DateTimeOffset.UtcNow;
        var previous = new { asset.Status, asset.RoomId };
        asset.Status = "liquidated";
        asset.RoomId = null;
        Touch(asset); Touch(row);
        Audit(actor, "Asset", asset.Id, "liquidate", new { row.Id, previous, row.DecisionNumber, row.Proceeds, row.Reason });
        Audit(actor, "AssetDisposal", row.Id, "complete", new { row.AssetId, row.DecisionNumber, row.ContractNumber, row.Proceeds });
        return await Finish(tx, row, ct);
    }

    public async Task<AssetDisposal> Cancel(CurrentAccess actor, Guid id, VersionInput input, CancellationToken ct)
    {
        await using var tx = await Begin(ct, () => Locks(id, ct));
        var row = await db.AssetDisposals.SingleAsync(x => x.Id == id, ct);
        Permit(actor, "disposals.cancel", row.UnitId);
        Version(row, input.Version);
        if (row.Status != "pending") throw new BusinessError(409, "Chỉ hủy hồ sơ đang chờ xác nhận.");
        row.Status = "cancelled"; row.ProcessedBy = actor.UserId; row.ProcessedAt = DateTimeOffset.UtcNow;
        Touch(row);
        Audit(actor, "AssetDisposal", row.Id, "cancel", new { row.AssetId });
        return await Finish(tx, row, ct);
    }
}
