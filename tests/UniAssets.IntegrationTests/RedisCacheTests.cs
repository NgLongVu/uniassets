using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using StackExchange.Redis;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Application.Caching;
using UniAssets.Application.Operations;
using UniAssets.Domain.Authorization;
using UniAssets.Infrastructure.Caching;
using UniAssets.Infrastructure.Operations;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.IntegrationTests;

public sealed partial class AuthenticationTests
{
    private sealed record CachedValue(string Text);
    private static RedisReadCache Cache(string connection, string name, int maxBytes = 1048576) => new(new RedisCacheOptions {
        Enabled = true, Connection = connection, Namespace = "uniassets:test:" + name, TimeoutMs = 300, MaxPayloadBytes = maxBytes
    }, name, NullLogger<RedisReadCache>.Instance);
    private static CurrentAccess ReportingActor(string unit) => new(Guid.NewGuid().ToString(), "", "", Guid.NewGuid(), [], [new("reports.read", false, [unit])]);
    private static string TestRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "UniAssets.sln"))) dir = dir.Parent;
        return dir!.FullName;
    }

    [Fact]
    public async Task RealRedisCachesCoalescesExpiresAndRejectsCorruptOrOversizedPayloads()
    {
        await using var cache = Cache(fixture.Redis.Connection, Guid.NewGuid().ToString("N"), 1024);
        await using var redis = await ConnectionMultiplexer.ConnectAsync(fixture.Redis.Connection);
        var calls = 0;
        async Task<CachedValue> Load() { Interlocked.Increment(ref calls); await Task.Delay(20); return new("giá trị"); }
        var results = await Task.WhenAll(Enumerable.Range(0, 20).Select(_ => cache.GetOrCreate("same", TimeSpan.FromSeconds(30), Load, default)));
        Assert.All(results, value => Assert.Equal("giá trị", value.Text)); Assert.Equal(1, calls); Assert.True(cache.Status.Hits >= 19);
        await cache.GetOrCreate("ttl", TimeSpan.FromMilliseconds(50), Load, default);
        var ttl = await redis.GetDatabase().KeyTimeToLiveAsync(cache.Prefix + "ttl"); Assert.NotNull(ttl); Assert.InRange(ttl.Value.TotalMilliseconds, 0, 1050);
        var until = DateTime.UtcNow.AddSeconds(3);
        while (await redis.GetDatabase().KeyExistsAsync(cache.Prefix + "ttl") && DateTime.UtcNow < until) await Task.Delay(50);
        Assert.False(await redis.GetDatabase().KeyExistsAsync(cache.Prefix + "ttl"));
        await cache.GetOrCreate("ttl", TimeSpan.FromSeconds(30), Load, default); Assert.Equal(3, calls);
        await redis.GetDatabase().StringSetAsync(cache.Prefix + "corrupt", "not-json", TimeSpan.FromSeconds(10));
        Assert.Equal("giá trị", (await cache.GetOrCreate("corrupt", TimeSpan.FromSeconds(30), Load, default)).Text);
        await cache.GetOrCreate("oversized", TimeSpan.FromSeconds(30), () => Task.FromResult(new CachedValue(new string('x', 2048))), default);
        Assert.False(await redis.GetDatabase().KeyExistsAsync(cache.Prefix + "oversized")); Assert.True(cache.Status.Oversized > 0);
        using var cancelled = new CancellationTokenSource(); cancelled.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => cache.GetOrCreate("cancelled", TimeSpan.FromSeconds(30), Load, cancelled.Token));
        Assert.False(await redis.GetDatabase().KeyExistsAsync(cache.Prefix + "cancelled"));
    }

    [Fact]
    public async Task CommittedSqlInvalidatesSummaryButRollbackKeepsGenerationAndCachedResult()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin);
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
        var cache = scope.ServiceProvider.GetRequiredService<RedisReadCache>();
        var service = new OperationsService(db, cache); var actor = ReportingActor(own.Unit.Id); var filter = new ReportFilter(own.Unit.Id);
        var initial = await service.Summary(actor, filter, default);
        var hits = cache.Status.Hits; Assert.Equal(initial, await service.Summary(actor, filter, default)); Assert.True(cache.Status.Hits > hits);
        await service.Summary(actor, new ReportFilter(own.Unit.Id, "máy tính"), default);
        hits = cache.Status.Hits;
        await service.Summary(actor, new ReportFilter(own.Unit.Id, "  MÁY TÍNH  "), default);
        Assert.True(cache.Status.Hits > hits);
        var generation = await db.CacheGenerations.Select(x => x.Token).SingleAsync();
        await using (var tx = await db.Database.BeginTransactionAsync()) {
            await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE \"Assets\" SET \"Price\"=\"Price\"+10 WHERE \"Id\"={own.Asset.Id}");
            Assert.NotEqual(generation, await db.CacheGenerations.Select(x => x.Token).SingleAsync());
            await tx.RollbackAsync();
        }
        Assert.Equal(generation, await db.CacheGenerations.Select(x => x.Token).SingleAsync());
        Assert.Equal(initial, await service.Summary(actor, filter, default));
        await db.Database.ExecuteSqlInterpolatedAsync($"UPDATE \"Assets\" SET \"Price\"=\"Price\"+10 WHERE \"Id\"={own.Asset.Id}");
        Assert.NotEqual(generation, await db.CacheGenerations.Select(x => x.Token).SingleAsync());
        Assert.Equal(initial.AssetValue + 10, (await service.Summary(actor, filter, default)).AssetValue);
    }

    private sealed class DelayedFill(IReadCache inner, TaskCompletionSource started, TaskCompletionSource release) : IReadCache
    {
        public bool Enabled => true;
        public Task<T> GetOrCreate<T>(string key, TimeSpan ttl, Func<Task<T>> load, CancellationToken ct) where T : class
            => inner.GetOrCreate(key, ttl, async () => { var value = await load(); started.SetResult(); await release.Task.WaitAsync(ct); return value; }, ct);
    }

    [Fact]
    public async Task ReadFinishingAfterWriteCannotRepopulateTheCurrentGenerationWithStaleSummary()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin);
        await using var first = fixture.Factory.Services.CreateAsyncScope(); await using var second = fixture.Factory.Services.CreateAsyncScope();
        var cache = first.ServiceProvider.GetRequiredService<IReadCache>();
        var db1 = first.ServiceProvider.GetRequiredService<UniAssetsDbContext>(); var db2 = second.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously); var release = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var actor = ReportingActor(own.Unit.Id); var filter = new ReportFilter(own.Unit.Id);
        var old = new OperationsService(db1, new DelayedFill(cache, started, release)).Summary(actor, filter, default);
        try {
            await started.Task.WaitAsync(TimeSpan.FromSeconds(5));
            await db2.Database.ExecuteSqlInterpolatedAsync($"UPDATE \"Assets\" SET \"Price\"=\"Price\"+99 WHERE \"Id\"={own.Asset.Id}");
        } finally { release.TrySetResult(); }
        var stale = await old;
        var fresh = await new OperationsService(db2, cache).Summary(actor, filter, default);
        Assert.Equal(stale.AssetValue + 99, fresh.AssetValue);
    }

    [Fact]
    public async Task RedisOutageFallsBackAndARealRestartRecoversWithoutAnApplicationRestart()
    {
        await using var server = new RedisTestServer(TestRoot()); await server.Start();
        await using var cache = Cache(server.Connection, Guid.NewGuid().ToString("N")); var calls = 0;
        Task<CachedValue> Load() => Task.FromResult(new CachedValue((++calls).ToString()));
        await cache.GetOrCreate("before", TimeSpan.FromSeconds(10), Load, default);
        await server.Stop();
        var watch = Stopwatch.StartNew();
        Assert.Equal("2", (await cache.GetOrCreate("outage", TimeSpan.FromSeconds(10), Load, default)).Text);
        Assert.True(watch.Elapsed < TimeSpan.FromSeconds(3));
        await using var cold = Cache(server.Connection, Guid.NewGuid().ToString("N"));
        await cold.GetOrCreate("cold-start-outage", TimeSpan.FromSeconds(10), Load, default);
        await server.Start();
        var until = DateTime.UtcNow.AddSeconds(12); var recovered = false;
        while (DateTime.UtcNow < until) {
            var hits = cache.Status.Hits; var coldHits = cold.Status.Hits;
            await cold.GetOrCreate("cold-recovery", TimeSpan.FromSeconds(10), Load, default);
            await cold.GetOrCreate("cold-recovery", TimeSpan.FromSeconds(10), Load, default);
            await cache.GetOrCreate("recovery", TimeSpan.FromSeconds(10), Load, default);
            await cache.GetOrCreate("recovery", TimeSpan.FromSeconds(10), Load, default);
            if (cache.Status.Hits > hits && cold.Status.Hits > coldHits) { recovered = true; break; }
            await Task.Delay(100);
        }
        Assert.True(recovered); Assert.True(cache.Status.Connected);
    }

    [Fact]
    public async Task CurrentPermissionsAreReevaluatedBeforeServingAWarmReportCache()
    {
        using var admin = await LoginAs(); var first = await SetupAssets(admin); var second = await SetupAssets(admin);
        var user = await fixture.CreateUserAsync("faculty", first.Unit.Id, ScopeType.Self);
        using var client = fixture.Client(); var tokens = await fixture.LoginAsync(client, user.Email, user.Password);
        OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!);
        Assert.Equal(1, (await client.GetFromJsonAsync<ReportSummary>("/api/v1/reports/summary"))!.Assets);
        await client.GetFromJsonAsync<ReportSummary>("/api/v1/reports/summary");
        var target = (await admin.GetFromJsonAsync<PageResult<UserView>>("/api/v1/users?search=" + Uri.EscapeDataString(user.Email)))!.Items.Single();
        var response = await admin.PutAsJsonAsync($"/api/v1/users/{user.UserId}/grants", new UserGrantsInput([new("faculty", second.Unit.Id, ScopeType.Self)], target.Version));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode); target = (await response.Content.ReadFromJsonAsync<UserView>())!;
        Assert.Equal(0, (await client.GetFromJsonAsync<ReportSummary>("/api/v1/reports/summary?unitId=" + first.Unit.Id))!.Assets);
        Assert.Equal(1, (await client.GetFromJsonAsync<ReportSummary>("/api/v1/reports/summary?unitId=" + second.Unit.Id))!.Assets);
        response = await admin.PutAsJsonAsync($"/api/v1/users/{user.UserId}/grants", new UserGrantsInput([], target.Version));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/v1/reports/summary")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/v1/cache/status")).StatusCode);
    }

    [Fact]
    public async Task WarmCacheReducesMeasuredDatabaseCommandsForTheSameSummary()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin); var commands = 0;
        var options = new DbContextOptionsBuilder<UniAssetsDbContext>().UseSqlServer(fixture.Connection, sql => sql.MigrationsAssembly("UniAssets.SqlServer.Migrations")).UseOpenIddict()
            .LogTo(_ => commands++, [RelationalEventId.CommandExecuted]).Options;
        await using var db = new UniAssetsDbContext(options);
        await using var enabled = Cache(fixture.Redis.Connection, Guid.NewGuid().ToString("N"));
        await using var disabled = new RedisReadCache(new RedisCacheOptions(), "disabled", NullLogger<RedisReadCache>.Instance);
        var actor = ReportingActor(own.Unit.Id); var filter = new ReportFilter(own.Unit.Id);
        var uncachedService = new OperationsService(db, disabled);
        var service = new OperationsService(db, enabled);
        await uncachedService.Summary(actor, filter, default); await uncachedService.Summary(actor, filter, default);
        var expected = await service.Summary(actor, filter, default);
        var baselineTimes = new List<double>(); var cachedTimes = new List<double>();
        var baselineCommands = 0; var cachedCommands = 0;
        for (var i = 0; i < 20; i++) {
            commands = 0; var watch = Stopwatch.StartNew();
            Assert.Equal(expected, await uncachedService.Summary(actor, filter, default));
            baselineTimes.Add(watch.Elapsed.TotalMilliseconds); baselineCommands = commands;
            commands = 0; watch.Restart();
            Assert.Equal(expected, await service.Summary(actor, filter, default));
            cachedTimes.Add(watch.Elapsed.TotalMilliseconds); cachedCommands = commands;
            Assert.True(cachedCommands < baselineCommands); Assert.Equal(1, cachedCommands);
        }
        baselineTimes.Sort(); cachedTimes.Sort();
        var folder = Path.Combine(TestRoot(), ".local", "verification"); Directory.CreateDirectory(folder);
        await File.WriteAllTextAsync(Path.Combine(folder, "redis-cache-benchmark.json"), JsonSerializer.Serialize(new {
            measuredAt = DateTimeOffset.UtcNow, environment = "Isolated local PostgreSQL and Redis, direct service calls, not production capacity",
            requestsPerMode = 20, baselineCommands, cachedCommands, baselineP50Ms = baselineTimes[10], baselineP95Ms = baselineTimes[18],
            cachedP50Ms = cachedTimes[10], cachedP95Ms = cachedTimes[18], summaryMatches = true
        }, new JsonSerializerOptions { WriteIndented = true }));
    }
}
