using UniAssets.Domain.Authorization;

namespace UniAssets.Application.Authorization;

public sealed record RoleAssignment(string RoleCode, string RoleName, string? UnitId, string ScopeType);
public sealed record CurrentAccess(string UserId, string FullName, string Email, Guid SessionId,
    RoleAssignment[] Roles, PermissionScope[] Permissions)
{
    public bool HasPermission(string permission, string? unitId = null) =>
        Permissions.Any(x => x.Permission == permission &&
            (unitId is null ? x.AllUnits || x.UnitIds.Length > 0 : x.Allows(unitId)));
}

public interface IAccessService
{
    Task<CurrentAccess?> GetCurrentAsync(string userId, Guid sessionId, CancellationToken cancellationToken);
    Task RevokeSessionAsync(string userId, Guid sessionId, CancellationToken cancellationToken);
}
