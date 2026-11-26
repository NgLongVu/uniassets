using Microsoft.EntityFrameworkCore;
using UniAssets.Application.Authorization;
using UniAssets.Domain.Authorization;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.Infrastructure.Authorization;

public sealed class AccessService(UniAssetsDbContext db, TimeProvider clock) : IAccessService
{
    public async Task<CurrentAccess?> GetCurrentAsync(string userId, Guid sessionId, CancellationToken ct)
    {
        var session = await db.AuthSessions.AsNoTracking().SingleOrDefaultAsync(x => x.Id == sessionId && x.UserId == userId, ct);
        if (session is null || session.RevokedAt is not null || session.ExpiresAt <= clock.GetUtcNow()) return null;
        var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(x => x.Id == userId, ct);
        if (user is null || !user.IsActive || user.SecurityStamp != session.SecurityStamp ||
            user.LockoutEnd > clock.GetUtcNow()) return null;

        var grants = await db.RoleGrants.AsNoTracking().Include(x => x.Role).ThenInclude(x => x.Permissions)
            .Where(x => x.UserId == userId).ToArrayAsync(ct);
        var units = await db.Units.AsNoTracking().Select(x => new UnitNode(x.Id, x.ParentId)).ToArrayAsync(ct);
        var attributedGrants = grants.Select(x => new AccessGrant(x.RoleCode, x.UnitId, x.Scope,
            x.Role.Permissions.Select(p => p.Permission).ToArray())).ToArray();
        var permissions = AccessPolicy.Resolve(attributedGrants, units);
        return new(user.Id, user.FullName, user.Email!, session.Id,
            grants.Select(x => new RoleAssignment(x.RoleCode, x.Role.Name, x.UnitId, x.Scope.ToString().ToLowerInvariant())).ToArray(), permissions) { RecordScopes = AccessPolicy.ResolveRecords(attributedGrants, units) };
    }

    public async Task RevokeSessionAsync(string userId, Guid sessionId, CancellationToken ct) =>
        _ = await db.AuthSessions.Where(x => x.Id == sessionId && x.UserId == userId && x.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAt, clock.GetUtcNow()), ct);
}
