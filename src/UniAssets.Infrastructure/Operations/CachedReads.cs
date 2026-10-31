using System.Data;
using Microsoft.EntityFrameworkCore;
using UniAssets.Application.Authorization;
using UniAssets.Application.Caching;

namespace UniAssets.Infrastructure.Operations;

public sealed partial class OperationsService
{
    private async Task<T> CachedRead<T>(CurrentAccess actor, string permission, string kind, object filter,
        TimeSpan ttl, Func<Task<T>> load, CancellationToken ct) where T : class
    {
        if (!actor.HasPermission(permission)) throw new UniAssets.Application.BusinessError(403, "Chưa có quyền xem dữ liệu.");
        await using var tx = await db.Database.BeginTransactionAsync(db.Database.IsSqlServer() ? IsolationLevel.Snapshot : IsolationLevel.RepeatableRead, ct);
        var committed = false;
        async Task<T> LoadSnapshot()
        {
            var value = await load();
            await tx.CommitAsync(ct);
            committed = true;
            return value;
        }
        T result;
        if (cache.Enabled)
        {
            // The generation and data share one snapshot. A late fill after a write only
            // populates an old key; every later request reads the new committed generation.
            var generation = await db.CacheGenerations.AsNoTracking().Where(x => x.Id == 1).Select(x => x.Token).SingleAsync(ct);
            result = await cache.GetOrCreate(ReadCacheKey.Create(kind, generation, actor, permission, filter), ttl, LoadSnapshot, ct);
        }
        else result = await LoadSnapshot();
        if (!committed) await tx.CommitAsync(ct);
        return result;
    }
}
