using UniAssets.Domain.Authorization;

namespace UniAssets.Application.Authorization;

public sealed record RoleAssignment(string RoleCode, string RoleName, string? UnitId, string ScopeType);
public sealed record CurrentAccess(string UserId, string FullName, string Email, Guid SessionId,
    RoleAssignment[] Roles, PermissionScope[] Permissions)
{
    // Preserve role attribution: read-only roles must never broaden another role's writes.
    public RolePermissionScope[] RecordScopes { get; init; } = [];

    public PermissionScope RecordScope(string permission, string mode) =>
        AccessPolicy.Merge(permission, RecordScopes.Where(x => x.Mode == mode).Select(x => x.Scope));

    public bool CanAccessRecord(string permission, string unitId, string creatorId, string? technicianId = null) =>
        HasPermission(permission, unitId) &&
        (RecordScope(permission, "unit").Allows(unitId) ||
         creatorId == UserId && RecordScope(permission, "owner").Allows(unitId) ||
         technicianId == UserId && RecordScope(permission, "assigned").Allows(unitId));

    public bool HasPermission(string permission, string? unitId = null) =>
        Permissions.Any(x => x.Permission == permission &&
            (unitId is null ? x.AllUnits || x.UnitIds.Length > 0 : x.Allows(unitId)));
}

public interface IAccessService
{
    Task<CurrentAccess?> GetCurrentAsync(string userId, Guid sessionId, CancellationToken cancellationToken);
    Task RevokeSessionAsync(string userId, Guid sessionId, CancellationToken cancellationToken);
}
