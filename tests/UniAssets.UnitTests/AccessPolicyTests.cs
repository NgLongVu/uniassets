using UniAssets.Domain.Authorization;

namespace UniAssets.UnitTests;

public sealed class AccessPolicyTests
{
    private static readonly UnitNode[] Units = [new("SCHOOL", null), new("FACULTY", "SCHOOL"), new("DEPARTMENT", "FACULTY"), new("OTHER", "SCHOOL")];

    [Fact]
    public void ReadScopeCannotExpandWriteScopeOfAnotherRole()
    {
        AccessGrant[] grants = [new("reader", "FACULTY", ScopeType.Subtree, ["assets.read"]), new("editor", "OTHER", ScopeType.Self, ["assets.update"])];
        var scopes = AccessPolicy.Resolve(grants, Units);
        Assert.True(scopes.Single(x => x.Permission == "assets.read").Allows("DEPARTMENT"));
        Assert.False(scopes.Single(x => x.Permission == "assets.update").Allows("DEPARTMENT"));
        Assert.True(scopes.Single(x => x.Permission == "assets.update").Allows("OTHER"));
    }

    [Fact]
    public void SelfDoesNotIncludeDescendants()
    {
        var scope = Assert.Single(AccessPolicy.Resolve([new("inventory", "FACULTY", ScopeType.Self, ["inventories.record"])], Units));
        Assert.True(scope.Allows("FACULTY")); Assert.False(scope.Allows("DEPARTMENT"));
    }

    [Theory]
    [InlineData(ScopeType.Self, null)]
    [InlineData(ScopeType.Subtree, null)]
    [InlineData(ScopeType.Self, "MISSING")]
    [InlineData(ScopeType.All, "FACULTY")]
    [InlineData((ScopeType)99, "FACULTY")]
    [InlineData(ScopeType.Unspecified, "FACULTY")]
    [InlineData(ScopeType.Unspecified, null)]
    public void MalformedGrantNeverBecomesGlobalAccess(ScopeType type, string? unit) =>
        Assert.Empty(AccessPolicy.Resolve([new("bad", unit, type, ["users.assign_role"])], Units));

    [Fact]
    public void AllScopeCanAccessUnitsCreatedAfterTheGrant()
    {
        var scope = Assert.Single(AccessPolicy.Resolve([new("manager", null, ScopeType.All, ["assets.read"])], Units));
        Assert.True(scope.AllUnits); Assert.True(scope.Allows("NEW_UNIT"));
    }

    [Fact]
    public void CyclicLegacyTreeTerminatesWithoutLeakingOtherBranches()
    {
        UnitNode[] cyclic = [new("A", "B"), new("B", "A"), new("C", null)];
        var scope = Assert.Single(AccessPolicy.Resolve([new("reader", "A", ScopeType.Subtree, ["assets.read"])], cyclic));
        Assert.Equal(["A", "B"], scope.UnitIds); Assert.False(scope.Allows("C"));
    }

    [Fact]
    public void NoGrantMeansNoPermissions() => Assert.Empty(AccessPolicy.Resolve([], Units));
}
