namespace UniAssets.Domain.Authorization;

public enum ScopeType { Unspecified, All, Self, Subtree }
public sealed record UnitNode(string Id, string? ParentId);
public sealed record AccessGrant(string RoleCode, string? UnitId, ScopeType Scope, IReadOnlyCollection<string> Permissions);
public sealed record PermissionScope(string Permission, bool AllUnits, string[] UnitIds)
{
    public bool Allows(string unitId) => AllUnits || UnitIds.Contains(unitId, StringComparer.Ordinal);
}

public sealed record RolePermissionScope(string Mode, PermissionScope Scope);

public static class AccessPolicy
{
    public static PermissionScope Merge(string permission, IEnumerable<PermissionScope> scopes)
    {
        var matching = scopes.Where(x => x.Permission == permission).ToArray();
        return new(permission, matching.Any(x => x.AllUnits), matching.SelectMany(x => x.UnitIds).Distinct(StringComparer.Ordinal).Order(StringComparer.Ordinal).ToArray());
    }

    public static RolePermissionScope[] ResolveRecords(IEnumerable<AccessGrant> grants, IReadOnlyCollection<UnitNode> units) =>
        grants.GroupBy(x => x.RoleCode switch { "lecturer" => "owner", "technician" => "assigned", _ => "unit" })
            .SelectMany(group => Resolve(group, units).Select(scope => new RolePermissionScope(group.Key, scope))).ToArray();

    public static PermissionScope[] Resolve(IEnumerable<AccessGrant> grants, IReadOnlyCollection<UnitNode> units)
    {
        var result = new Dictionary<string, (bool All, HashSet<string> Units)>(StringComparer.Ordinal);
        var ids = units.Select(x => x.Id).ToHashSet(StringComparer.Ordinal);
        foreach (var grant in grants)
        {
            // Malformed grants fail closed; a missing unit never becomes global access.
            if (grant.Scope is not (ScopeType.All or ScopeType.Self or ScopeType.Subtree) ||
                (grant.Scope == ScopeType.All ? grant.UnitId is not null : grant.UnitId is null || !ids.Contains(grant.UnitId)))
                continue;

            var covered = new HashSet<string>(StringComparer.Ordinal);
            if (grant.UnitId is { } root)
            {
                covered.Add(root);
                if (grant.Scope == ScopeType.Subtree)
                {
                    var queue = new Queue<string>();
                    queue.Enqueue(root);
                    while (queue.TryDequeue(out var parent))
                        foreach (var child in units.Where(x => x.ParentId == parent))
                            if (covered.Add(child.Id)) queue.Enqueue(child.Id);
                }
            }

            foreach (var permission in grant.Permissions.Where(x => !string.IsNullOrWhiteSpace(x)))
            {
                if (!result.TryGetValue(permission, out var scope)) scope = (false, new(StringComparer.Ordinal));
                scope.All |= grant.Scope == ScopeType.All;
                scope.Units.UnionWith(covered);
                result[permission] = scope;
            }
        }
        return result.OrderBy(x => x.Key, StringComparer.Ordinal)
            .Select(x => new PermissionScope(x.Key, x.Value.All, x.Value.Units.Order(StringComparer.Ordinal).ToArray())).ToArray();
    }
}
