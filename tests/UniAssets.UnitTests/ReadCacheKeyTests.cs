using UniAssets.Application.Authorization;
using UniAssets.Application.Caching;
using UniAssets.Domain.Authorization;

namespace UniAssets.UnitTests;

public sealed class ReadCacheKeyTests
{
    private static CurrentAccess Actor(string user, bool all, params string[] units) => new(user, "", "", Guid.Empty, [], [new("reports.read", all, units)]);

    [Fact]
    public void ScopeOrderingIsStableAndDifferentPrincipalsScopesFiltersAndGenerationsCannotShareAKey()
    {
        var generation = Guid.NewGuid();
        string Key(CurrentAccess actor, Guid? version = null, string search = "") => ReadCacheKey.Create("summary", version ?? generation, actor, "reports.read", new { search });
        var original = Key(Actor("one", false, "B", "A"));
        Assert.Equal(original, Key(Actor("one", false, "A", "B", "A")));
        Assert.NotEqual(original, Key(Actor("two", false, "A", "B")));
        Assert.NotEqual(original, Key(Actor("one", false, "A")));
        Assert.NotEqual(original, Key(Actor("one", true, "A", "B")));
        Assert.NotEqual(original, Key(Actor("one", false, "A", "B"), Guid.NewGuid()));
        Assert.NotEqual(original, Key(Actor("one", false, "A", "B"), search: "Máy tính"));
        Assert.DoesNotContain("Máy tính", Key(Actor("one", false, "A"), search: "Máy tính"));
    }
}
