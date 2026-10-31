using System.Diagnostics.Metrics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using StackExchange.Redis;
using UniAssets.Application.Caching;

namespace UniAssets.Infrastructure.Caching;

public sealed class RedisCacheOptions
{
    public bool Enabled { get; set; }
    public string Connection { get; set; } = "";
    public string Namespace { get; set; } = "uniassets:development";
    public int TimeoutMs { get; set; } = 400;
    public int MaxPayloadBytes { get; set; } = 1_048_576;
}

public sealed record RedisCacheStatistics(bool Enabled, bool Connected, long Hits, long Misses, long Failures, long Oversized);

public sealed class RedisReadCache : IReadCache, IAsyncDisposable
{
    private readonly RedisCacheOptions options;
    private readonly ILogger<RedisReadCache> logger;
    private readonly Lazy<Task<ConnectionMultiplexer>> connection;
    private readonly SemaphoreSlim[] stripes = Enumerable.Range(0, 64).Select(_ => new SemaphoreSlim(1, 1)).ToArray();
    private long hits, misses, failures, oversized, lastWarning, retryAfter;
    private int disposed;
    private ConnectionMultiplexer? activeConnection;
    private static readonly Meter Meter = new("UniAssets.RedisCache");
    private static readonly Counter<long> HitCounter = Meter.CreateCounter<long>("cache.hits");
    private static readonly Counter<long> MissCounter = Meter.CreateCounter<long>("cache.misses");
    private static readonly Counter<long> FailureCounter = Meter.CreateCounter<long>("cache.failures");
    public bool Enabled => options.Enabled;
    public string Prefix { get; }
    public RedisCacheStatistics Status => new(Enabled, activeConnection?.IsConnected == true,
        Interlocked.Read(ref hits), Interlocked.Read(ref misses), Interlocked.Read(ref failures), Interlocked.Read(ref oversized));

    public RedisReadCache(RedisCacheOptions options, string databaseIdentity, ILogger<RedisReadCache> logger)
    {
        this.options = options; this.logger = logger;
        if (options.TimeoutMs is < 50 or > 5000 || options.MaxPayloadBytes is < 1024 or > 4_194_304
            || options.Namespace.Length is < 1 or > 80 || options.Namespace.Any(c => !char.IsAsciiLetterOrDigit(c) && c is not (':' or '_' or '-')))
            throw new ArgumentException("Redis cache settings are invalid.");
        if (Enabled && string.IsNullOrWhiteSpace(options.Connection)) throw new ArgumentException("Redis is enabled but its connection is missing.");
        Prefix = options.Namespace + ":v1:" + Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(databaseIdentity)))[..24] + ":";
        connection = new(async () => {
            var config = ConfigurationOptions.Parse(options.Connection);
            config.AbortOnConnectFail = false; config.ConnectRetry = 0;
            config.ConnectTimeout = options.TimeoutMs; config.AsyncTimeout = options.TimeoutMs; config.SyncTimeout = options.TimeoutMs;
            config.BacklogPolicy = BacklogPolicy.FailFast;
            config.ReconnectRetryPolicy = new ExponentialRetry(1000);
            activeConnection = await ConnectionMultiplexer.ConnectAsync(config);
            return activeConnection;
        });
    }

    private void Failed(bool outage = true)
    {
        Interlocked.Increment(ref failures); FailureCounter.Add(1);
        if (outage) Interlocked.Exchange(ref retryAfter, Environment.TickCount64 + 2000);
        var now = Environment.TickCount64;
        var prior = Interlocked.Read(ref lastWarning);
        if (now - prior > 30_000 && Interlocked.CompareExchange(ref lastWarning, now, prior) == prior)
            logger.LogWarning("Redis read cache bypassed; using SQL Server. No authorization data is cached.");
    }

    private async Task<IDatabase?> Database(CancellationToken ct)
    {
        if (!Enabled || Environment.TickCount64 < Interlocked.Read(ref retryAfter)) return null;
        try {
            var multiplexer = await connection.Value.WaitAsync(ct);
            if (!multiplexer.IsConnected) { Failed(); return null; }
            return multiplexer.GetDatabase();
        } catch (RedisException) { Failed(); return null; }
        catch (TimeoutException) { Failed(); return null; }
    }

    private async Task<T?> Read<T>(IDatabase database, string key, CancellationToken ct) where T : class
    {
        try {
            var value = await database.StringGetAsync(key).WaitAsync(ct);
            if (value.IsNull) return null;
            if (value.Length() > options.MaxPayloadBytes) { Interlocked.Increment(ref oversized); return null; }
            var item = JsonSerializer.Deserialize<T>(value.ToString());
            if (item is not null) { Interlocked.Increment(ref hits); HitCounter.Add(1); }
            return item;
        } catch (RedisException) { Failed(); return null; }
        catch (TimeoutException) { Failed(); return null; }
        catch (JsonException) { Failed(outage: false); return null; }
    }

    public async Task<T> GetOrCreate<T>(string key, TimeSpan ttl, Func<Task<T>> load, CancellationToken ct) where T : class
    {
        ct.ThrowIfCancellationRequested();
        var database = await Database(ct);
        if (database is null) return await load();
        key = Prefix + key;
        var found = await Read<T>(database, key, ct);
        if (found is not null) return found;
        var stripe = stripes[(int)((uint)StringComparer.Ordinal.GetHashCode(key) % (uint)stripes.Length)];
        await stripe.WaitAsync(ct);
        try {
            found = await Read<T>(database, key, ct);
            if (found is not null) return found;
            Interlocked.Increment(ref misses); MissCounter.Add(1);
            // Load exceptions and cancellation propagate; only optional cache I/O is suppressed.
            var result = await load();
            ct.ThrowIfCancellationRequested();
            var json = JsonSerializer.Serialize(result);
            if (Encoding.UTF8.GetByteCount(json) > options.MaxPayloadBytes) { Interlocked.Increment(ref oversized); return result; }
            try {
                var expiry = ttl + TimeSpan.FromMilliseconds(Random.Shared.Next(0, 1000));
                await database.StringSetAsync(key, json, expiry).WaitAsync(ct);
            } catch (RedisException) { Failed(); }
            catch (TimeoutException) { Failed(); }
            return result;
        } finally { stripe.Release(); }
    }

    public async ValueTask DisposeAsync()
    {
        if (Interlocked.Exchange(ref disposed, 1) != 0) return;
        if (connection.IsValueCreated) {
            try { await (await connection.Value).DisposeAsync(); } catch (RedisException) { }
        }
        foreach (var stripe in stripes) stripe.Dispose();
    }
}
