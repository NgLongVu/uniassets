using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using UniAssets.Application;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.IntegrationTests;

public sealed partial class AuthenticationTests
{
    [Fact]
    public async Task PublishedAssetsPreserveRawValuesAndFilterScopeBeforePagingAndDetail()
    {
        using var admin = await LoginAs();
        var own = await SetupAssets(admin); var foreign = await SetupAssets(admin);
        var sha = new string('a', 64);
        var hidden = new PublishedAsset { Id = Guid.NewGuid(), UnitId = foreign.Unit.Id, SourceSha256 = sha, Ordinal = 100, SourcePage = 25, ReportYear = 2025, Name = "Ngoài phạm vi" };
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
            db.PublishedAssets.AddRange(Enumerable.Range(1, 25).Select(i => new PublishedAsset {
                Id = Guid.NewGuid(), UnitId = own.Unit.Id, SourceSha256 = sha, Ordinal = i, SourcePage = 6, SourceRow = i.ToString(),
                ReportYear = 2025, Organization = "Đơn vị nguồn", SourceUrl = "https://www.ttn.edu.vn/source.pdf", Name = $"Thiết bị công khai {i:D2}",
                QuantityRaw = "2", OriginalValueRaw = "1.897.152", RemainingValueRaw = "", UsedCorrectPurposeRaw = "2", ImportedAt = DateTimeOffset.UtcNow
            }));
            db.PublishedAssets.Add(hidden); await db.SaveChangesAsync();
        }
        var user = await fixture.CreateUserAsync("faculty", own.Unit.Id, ScopeType.Self);
        using var client = fixture.Client(); var token = await fixture.LoginAsync(client, user.Email, user.Password);
        OidcFixture.Bearer(client, token.GetProperty("access_token").GetString()!);
        var first = (await client.GetFromJsonAsync<PageResult<PublishedAsset>>("/api/v1/published-assets?pageSize=20"))!;
        Assert.Equal(25, first.Total); Assert.Equal(20, first.Items.Length);
        var row = first.Items[0]; Assert.Equal(1, row.Ordinal); Assert.Equal("2", row.QuantityRaw);
        Assert.Equal("1.897.152", row.OriginalValueRaw); Assert.Equal("", row.RemainingValueRaw);
        var second = (await client.GetFromJsonAsync<PageResult<PublishedAsset>>("/api/v1/published-assets?page=2&pageSize=20"))!;
        Assert.Equal(5, second.Items.Length); Assert.Equal(21, second.Items[0].Ordinal);
        Assert.Empty(first.Items.Select(x => x.Id).Intersect(second.Items.Select(x => x.Id)));
        var found = (await client.GetFromJsonAsync<PageResult<PublishedAsset>>("/api/v1/published-assets?search=" + Uri.EscapeDataString("thiết BỊ công khai 25")))!;
        Assert.Equal(25, Assert.Single(found.Items).Ordinal);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/v1/published-assets/" + hidden.Id)).StatusCode);
        Assert.Equal(row.Id, (await client.GetFromJsonAsync<PublishedAsset>("/api/v1/published-assets/" + row.Id))!.Id);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.GetAsync("/api/v1/published-assets?search=" + new string('x', 151))).StatusCode);
        var capped = (await client.GetFromJsonAsync<PageResult<PublishedAsset>>("/api/v1/published-assets?pageSize=999"))!;
        Assert.Equal(100, capped.PageSize);
        // A publication is not silently promoted to an owned asset or enabled for transfers.
        Assert.Empty((await admin.GetFromJsonAsync<PageResult<Asset>>("/api/v1/assets?search=" + Uri.EscapeDataString("Thiết bị công khai")))!.Items);
        var restricted = await fixture.CreateUserAsync("technician", own.Unit.Id, ScopeType.Self);
        using var tech = fixture.Client(); var tokens = await fixture.LoginAsync(tech, restricted.Email, restricted.Password);
        OidcFixture.Bearer(tech, tokens.GetProperty("access_token").GetString()!);
        Assert.Equal(HttpStatusCode.Forbidden, (await tech.GetAsync("/api/v1/published-assets")).StatusCode);
    }
}
