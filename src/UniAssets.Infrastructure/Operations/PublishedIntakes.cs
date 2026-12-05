using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Application.Operations;
using UniAssets.Domain.Operations;

namespace UniAssets.Infrastructure.Operations;
public sealed partial class PublicationOperations
{
    public async Task<IntakeResult> IntakePublication(CurrentAccess actor, Guid publicationId, IntakeInput input, CancellationToken ct)
    {
        if (!actor.HasPermission("assets.read"))
            throw new BusinessError(403, "Chưa có quyền đọc hồ sơ nguồn.");
        if (!input.ConfirmedIndividual || input.RequestId == Guid.Empty)
            throw new BusinessError(400, "Phải xác nhận đã đối soát một tài sản cụ thể và có mã yêu cầu.");
        var assetInput = input.Asset;
        Permit(actor, "assets.create", assetInput.UnitId);
        Permit(actor, "assets.read", assetInput.UnitId);
        if (assetInput.RoomId is not null || assetInput.Version != Guid.Empty)
            throw new BusinessError(400, "Tài sản tiếp nhận chưa bố trí phòng; dùng bàn giao sau khi tiếp nhận.");
        if (input.Status is not ("good" or "broken" or "retired"))
            throw new BusinessError(400, "Chọn tình trạng đã kiểm chứng.");
        var reviewNote = Text(input.ReviewNote, 5, 2000, "Kết quả đối soát");
        var hash = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new { publicationId, input })));
        await using var tx = await Begin(ct, () => NewAssetLocks(assetInput.Code, input.RequestId));
        var source = await PublishedAsset(actor, publicationId, ct);
        await UnitExists(assetInput.UnitId, ct);
        var previous = await db.PublishedAssetIntakes.AsNoTracking().SingleOrDefaultAsync(x => x.Id == input.RequestId, ct);
        if (previous is not null)
        {
            if (previous.ReviewedBy != actor.UserId || previous.RequestHash != hash)
                throw new BusinessError(409, "Mã yêu cầu đã được dùng cho nội dung khác.");
            var stored = await db.Assets.AsNoTracking().SingleAsync(x => x.Id == previous.AssetId, ct);
            Permit(actor, "assets.read", stored.UnitId);
            await tx.CommitAsync(ct);
            return new(stored.Id, stored.Code, true);
        }

        var asset = new Asset
        {
            UnitId = assetInput.UnitId,
            Status = input.Status
        };
        ApplyAssetInput(asset, assetInput);
        db.Assets.Add(asset);
        db.PublishedAssetIntakes.Add(new() { Id = input.RequestId, PublishedAssetId = source.Id, AssetId = asset.Id, ReviewedBy = actor.UserId, ReviewNote = reviewNote, RequestHash = hash });
        Audit(actor, "Asset", asset.Id, "intake_publication", new { sourceId = source.Id, source.SourceSha256, source.SourcePage, input.RequestId, reviewNote, asset.Code, asset.Name, asset.Category, asset.UnitId, asset.Status, asset.Price });
        return await Finish(tx, new IntakeResult(asset.Id, asset.Code, false), ct);
    }

    public async Task<IntakeView[]> PublicationIntakes(CurrentAccess actor, Guid publicationId, CancellationToken ct)
    {
        await PublishedAsset(actor, publicationId, ct);
        var scope = Scope(actor, "assets.read");
        return await (
            from intake in db.PublishedAssetIntakes.AsNoTracking()join asset in db.Assets.AsNoTracking()on intake.AssetId equals asset.Id
            where intake.PublishedAssetId == publicationId && (scope.AllUnits || scope.UnitIds.Contains(asset.UnitId))orderby intake.CreatedAt
            select new IntakeView(asset.Id, asset.Code, asset.Name, intake.ReviewNote, intake.CreatedAt)).ToArrayAsync(ct);
    }
}
