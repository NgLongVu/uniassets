namespace UniAssets.Domain.Authorization;

public sealed class Unit
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Type { get; set; } = "group";
    public string? ParentId { get; set; }
    public Guid Version { get; set; } = Guid.NewGuid();
}

public sealed class RoleDefinition
{
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public List<RolePermission> Permissions { get; set; } = [];
}

public sealed class RolePermission
{
    public string RoleCode { get; set; } = "";
    public string Permission { get; set; } = "";
}

public sealed class RoleGrant
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string UserId { get; set; } = "";
    public string RoleCode { get; set; } = "";
    public string? UnitId { get; set; }
    public ScopeType Scope { get; set; }
    public RoleDefinition Role { get; set; } = null!;
}

public sealed class AuthSession
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public string UserId { get; set; } = "";
    public string SecurityStamp { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
}
