using System.Diagnostics;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using UniAssets.Application;
using UniAssets.Application.Operations;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.IntegrationTests;

public sealed partial class AuthenticationTests
{
    [Fact]
    public async Task LookupsFilterScopeBeforePagingAndSelectedIdCannotBypassIt()
    {
        using var admin = await LoginAs();
        var own = await SetupAssets(admin); var other = await SetupAssets(admin);
        var user = await fixture.CreateUserAsync("faculty", own.Unit.Id, ScopeType.Self);
        using var client = fixture.Client();
        var tokens = await fixture.LoginAsync(client, user.Email, user.Password);
        OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!);
        foreach (var kind in new[] { "assets", "rooms" })
        {
            var ownId = kind == "assets" ? own.Asset.Id : own.Room.Id;
            var foreignId = kind == "assets" ? other.Asset.Id : other.Room.Id;
            var page = (await client.GetFromJsonAsync<PageResult<LookupOption>>($"/api/v1/lookups/{kind}?pageSize=1"))!;
            Assert.Equal(1, page.Total); Assert.Equal(ownId.ToString(), Assert.Single(page.Items).Id);
            Assert.Empty((await client.GetFromJsonAsync<PageResult<LookupOption>>($"/api/v1/lookups/{kind}?id={foreignId}"))!.Items);
            Assert.Empty((await client.GetFromJsonAsync<PageResult<LookupOption>>($"/api/v1/lookups/{kind}?unitId={other.Unit.Id}"))!.Items);
            Assert.Equal(ownId.ToString(), Assert.Single((await client.GetFromJsonAsync<PageResult<LookupOption>>($"/api/v1/lookups/{kind}?id={ownId}"))!.Items).Id);
            Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync($"/api/v1/lookups/{kind}?search={new string('x', 151)}")).StatusCode);
        }
        var tech = await fixture.CreateUserAsync("technician", own.Unit.Id, ScopeType.Self);
        using var restricted = fixture.Client();
        var t = await fixture.LoginAsync(restricted, tech.Email, tech.Password);
        OidcFixture.Bearer(restricted, t.GetProperty("access_token").GetString()!);
        Assert.Equal(HttpStatusCode.Forbidden, (await restricted.GetAsync("/api/v1/lookups/assets")).StatusCode);
    }

    [Fact]
    public async Task RoomPagingAndSearchKeepExactUnitAndCaseInsensitiveNames()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin);
        var rooms = (await admin.GetFromJsonAsync<PageResult<Room>>($"/api/v1/rooms?unitId={own.Unit.Id}&search={Uri.EscapeDataString("phòng KIỂM")}"))!;
        Assert.Equal(own.Room.Id, Assert.Single(rooms.Items).Id);
        Assert.Empty((await admin.GetFromJsonAsync<PageResult<LookupOption>>($"/api/v1/lookups/assets?unitId={own.Unit.Id}&status=broken"))!.Items);
        Assert.Single((await admin.GetFromJsonAsync<PageResult<LookupOption>>($"/api/v1/lookups/assets?unitId={own.Unit.Id}&search={Uri.EscapeDataString("máy TÍNH")}&status=good"))!.Items);
    }

    [Fact]
    public async Task CatalogOver5000RemainsSearchableAndLookupPayloadIsBounded()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin);
        const int count = 5001;
        var prefix = "LOAD" + Guid.NewGuid().ToString("N")[..8].ToUpperInvariant();
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
            db.Rooms.AddRange(Enumerable.Range(0, count).Select(i => new Room { UnitId = own.Unit.Id, Code = $"{prefix}{i:D5}", Name = $"Phòng tải {i:D5}" }));
            db.Assets.AddRange(Enumerable.Range(0, count).Select(i => new Asset { UnitId = own.Unit.Id, Code = $"{prefix}{i:D5}", Name = $"Thiết bị tải {i:D5}", Category = "Kiểm thử" }));
            await db.SaveChangesAsync();
        }
        var samples = new List<double>();
        foreach (var kind in new[] { "assets", "rooms" })
        {
            var path = $"/api/v1/lookups/{kind}?unitId={own.Unit.Id}&search={prefix}";
            var first = (await admin.GetFromJsonAsync<PageResult<LookupOption>>(path + "&pageSize=999"))!;
            Assert.Equal(count, first.Total); Assert.Equal(50, first.Items.Length); Assert.Equal(50, first.PageSize);
            var second = (await admin.GetFromJsonAsync<PageResult<LookupOption>>(path + "&page=2&pageSize=50"))!;
            Assert.Empty(first.Items.Select(x => x.Id).Intersect(second.Items.Select(x => x.Id)));
            var last = (await admin.GetFromJsonAsync<PageResult<LookupOption>>($"/api/v1/lookups/{kind}?search={prefix}05000"))!;
            Assert.Contains("05000", Assert.Single(last.Items).Label);
            for (var i = 0; i < 10; i++)
            {
                var watch = Stopwatch.StartNew();
                var response = await admin.GetAsync(path + "&pageSize=20");
                response.EnsureSuccessStatusCode(); await response.Content.ReadAsByteArrayAsync();
                samples.Add(watch.Elapsed.TotalMilliseconds);
            }
            var concurrent = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => admin.GetAsync(path + "&pageSize=20")));
            foreach (var response in concurrent) { Assert.Equal(HttpStatusCode.OK, response.StatusCode); response.Dispose(); }
        }
        samples.Sort();
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root is not null && !File.Exists(Path.Combine(root.FullName, "UniAssets.sln"))) root = root.Parent;
        var target = Path.Combine(root!.FullName, ".local", "verification"); Directory.CreateDirectory(target);
        await File.WriteAllTextAsync(Path.Combine(target, "lookup-benchmark.json"), JsonSerializer.Serialize(new {
            measuredAt = DateTimeOffset.UtcNow, environment = "Local PostgreSQL isolated integration database, warmed API, not production capacity",
            assets = count, rooms = count, sequentialRequests = samples.Count, concurrentReadsPerCatalog = 8,
            p50Ms = samples[samples.Count / 2], p95Ms = samples[(int)Math.Ceiling(samples.Count * .95) - 1], maxMs = samples[^1]
        }, new JsonSerializerOptions { WriteIndented = true }));
    }
}
