using UniAssets.Application.Caching;
using UniAssets.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Domain.Operations;
using UniAssets.Application.Operations;

namespace UniAssets.Infrastructure.Operations;
public sealed partial class PublicationOperations(UniAssetsDbContext db, IReadCache cache) : OperationModule(db, cache), IPublicationOperations
{
    private IQueryable<PublishedAsset> PublishedQuery(CurrentAccess actor)
    {
        var scope = Scope(actor, "assets.read");
        return db.PublishedAssets.AsNoTracking().Where(row => scope.AllUnits || scope.UnitIds.Contains(row.UnitId));
    }

    public Task<PageResult<PublishedAsset>> PublishedAssets(CurrentAccess actor, string? search, int page, int size, CancellationToken ct)
    {
        var query = PublishedQuery(actor);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = Text(search, 0, 150, "Từ khóa").ToUpperInvariant();
            query = query.Where(row => EF.Functions.Collate(row.Name, SearchCollation).ToUpper().Contains(term) || EF.Functions.Collate(row.Section, SearchCollation).ToUpper().Contains(term));
        }

        page = Math.Clamp(page, 1, 100000);
        size = Math.Clamp(size, 1, 100);
        return CachedRead(actor, "assets.read", "published-assets", new { search = search?.Trim().ToUpperInvariant() ?? "", page, size }, TimeSpan.FromMinutes(2), () => PageByIds(query, q => q.OrderBy(row => row.SourceSha256).ThenBy(row => row.Ordinal), q => q, row => row.Id, page, size, ct), ct);
    }

    public async Task<PublishedAsset> PublishedAsset(CurrentAccess actor, Guid id, CancellationToken ct) => await PublishedQuery(actor).SingleOrDefaultAsync(row => row.Id == id, ct) ?? throw new BusinessError(404, "Không tìm thấy hồ sơ công khai trong phạm vi được xem.");
}
