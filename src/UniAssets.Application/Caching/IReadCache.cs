using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using UniAssets.Application.Authorization;

namespace UniAssets.Application.Caching;

public interface IReadCache
{
    bool Enabled { get; }
    Task<T> GetOrCreate<T>(string key, TimeSpan ttl, Func<Task<T>> load, CancellationToken ct) where T : class;
}

public static class ReadCacheKey
{
    public static string Create(string kind, Guid generation, CurrentAccess actor, string permission, object filter)
    {
        var scope = actor.Permissions.Single(p => p.Permission == permission);
        var identity = JsonSerializer.Serialize(new { actor.UserId, permission, scope.AllUnits,
            units = scope.UnitIds.Distinct().Order(StringComparer.Ordinal).ToArray(), filter });
        return $"{kind}:{generation:N}:{Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(identity)))}";
    }
}
