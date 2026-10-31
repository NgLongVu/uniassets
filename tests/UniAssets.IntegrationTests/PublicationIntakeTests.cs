using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using UniAssets.Application;
using UniAssets.Application.Operations;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.IntegrationTests;

public sealed partial class AuthenticationTests
{
    private async Task<PublishedAsset> IntakeSource(string unit)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
        var source = new PublishedAsset { Id = Guid.NewGuid(), UnitId = unit, SourceSha256 = new string('b', 64),
            Ordinal = Random.Shared.Next(10000, int.MaxValue), SourcePage = 1, ReportYear = 2025,
            Name = "Nguồn đối soát " + Guid.NewGuid().ToString("N"), QuantityRaw = "Nhóm 10", OriginalValueRaw = "1.000.000", ImportedAt = DateTimeOffset.UtcNow };
        db.PublishedAssets.Add(source); await db.SaveChangesAsync(); return source;
    }
    private static IntakeInput IntakeFor(string unit) => new(Guid.NewGuid(),
        new("TN" + Guid.NewGuid().ToString("N"), "Một máy đã kiểm tra", "Máy tính", unit, null, 100000, null, null, "Đã kiểm tra chứng từ", Guid.Empty),
        "broken", "Đối chiếu một máy thuộc nhóm; kiểm tra nguyên giá và hiện trạng.", true);

    [Fact]
    public async Task IntakeRequiresTargetReadBeforeWritingAndRechecksAccessOnRetry()
    {
        using var admin = await LoginAs(); var sourceUnit = await SetupAssets(admin); var target = await SetupAssets(admin);
        var source = await IntakeSource(sourceUnit.Unit.Id);
        var user = await fixture.CreateUserAsync("faculty", sourceUnit.Unit.Id, ScopeType.Self);
        var roleCode = "create_" + Guid.NewGuid().ToString("N");
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
            db.Roles.Add(new() { Code = roleCode, Name = "Quyền tạo kiểm thử", Permissions = [new() { RoleCode = roleCode, Permission = "assets.create" }] });
            await db.SaveChangesAsync();
        }
        await AddGrant(user.UserId, roleCode, target.Unit.Id);
        using var client = await LoginUser(user);
        var input = IntakeFor(target.Unit.Id); var path = $"/api/v1/published-assets/{source.Id}/intakes";
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync(path, input)).StatusCode);
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
            Assert.False(await db.PublishedAssetIntakes.AnyAsync(x => x.Id == input.RequestId));
            Assert.False(await db.Assets.AnyAsync(x => x.Code == input.Asset.Code));
        }
        await AddGrant(user.UserId, "faculty", target.Unit.Id);
        var created = await Created<IntakeResult>(client, $"published-assets/{source.Id}/intakes", input);
        var retry = await Posted<IntakeResult>(client, $"published-assets/{source.Id}/intakes", input);
        Assert.True(retry.AlreadyCreated); Assert.Equal(created.AssetId, retry.AssetId);
        await using (var scope = fixture.Factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
            await db.RoleGrants.Where(x => x.UserId == user.UserId && x.UnitId == target.Unit.Id && x.RoleCode == "faculty").ExecuteDeleteAsync();
        }
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync(path, input)).StatusCode);
    }

    [Fact]
    public async Task PublicationIntakeIsScopedAtomicAndReplaySafeWithoutChangingSource()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin); var source = await IntakeSource(own.Unit.Id);
        var input = IntakeFor(own.Unit.Id); var path = $"/api/v1/published-assets/{source.Id}/intakes";
        var before = (await admin.GetFromJsonAsync<ReportSummary>("/api/v1/reports/summary?unitId=" + own.Unit.Id))!;
        var responses = await Task.WhenAll(admin.PostAsJsonAsync(path, input), admin.PostAsJsonAsync(path, input));
        Assert.Single(responses, x => x.StatusCode == HttpStatusCode.Created);
        Assert.Single(responses, x => x.StatusCode == HttpStatusCode.OK);
        var first = (await responses[0].Content.ReadFromJsonAsync<IntakeResult>())!;
        Assert.Equal(first.AssetId, (await responses[1].Content.ReadFromJsonAsync<IntakeResult>())!.AssetId);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync(path, input with { ReviewNote = "Nội dung khác dùng cùng mã yêu cầu" })).StatusCode);
        var after = (await admin.GetFromJsonAsync<ReportSummary>("/api/v1/reports/summary?unitId=" + own.Unit.Id))!;
        Assert.Equal(before.Assets + 1, after.Assets); Assert.Equal(before.AssetValue + input.Asset.Price, after.AssetValue);
        await using var scope = fixture.Factory.Services.CreateAsyncScope(); var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
        var asset = await db.Assets.SingleAsync(x => x.Id == first.AssetId);
        Assert.Equal("broken", asset.Status); Assert.Null(asset.RoomId); Assert.Null(asset.Bought);
        Assert.Equal("Nhóm 10", (await db.PublishedAssets.SingleAsync(x => x.Id == source.Id)).QuantityRaw);
        Assert.Single(await db.PublishedAssetIntakes.Where(x => x.Id == input.RequestId).ToArrayAsync());
        Assert.Single(await db.AuditEntries.Where(x => x.EntityId == asset.Id.ToString() && x.Action == "intake_publication").ToArrayAsync());
        Assert.Single((await admin.GetFromJsonAsync<IntakeView[]>(path))!);
        // The same source lot can produce another distinct, individually reviewed asset.
        Assert.Equal(HttpStatusCode.Created, (await admin.PostAsJsonAsync(path, IntakeFor(own.Unit.Id))).StatusCode);
    }

    [Fact]
    public async Task PublicationIntakeRejectsHiddenSourcesInvalidDataAndDuplicateCodesWithoutPartialWrites()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin); var foreign = await SetupAssets(admin);
        var visible = await IntakeSource(own.Unit.Id); var hidden = await IntakeSource(foreign.Unit.Id);
        var person = await fixture.CreateUserAsync("department", own.Unit.Id, ScopeType.Self);
        using var client = fixture.Client(); var tokens = await fixture.LoginAsync(client, person.Email, person.Password);
        OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!);
        var input = IntakeFor(own.Unit.Id); var path = $"/api/v1/published-assets/{visible.Id}/intakes";
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostAsJsonAsync($"/api/v1/published-assets/{hidden.Id}/intakes", input)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync(path, input with { Asset = input.Asset with { UnitId = foreign.Unit.Id } })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync(path, input with { ConfirmedIndividual = false })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync(path, input with { Asset = input.Asset with { Price = -1 } })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync(path, input with { Asset = input.Asset with { Code = own.Asset.Code } })).StatusCode);
        await using var scope = fixture.Factory.Services.CreateAsyncScope(); var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
        Assert.False(await db.PublishedAssetIntakes.AnyAsync(x => x.Id == input.RequestId));
        Assert.False(await db.Assets.AnyAsync(x => x.Code == input.Asset.Code));
        Assert.False(await db.AuditEntries.AnyAsync(x => x.Action == "intake_publication" && x.Detail.Contains(input.RequestId.ToString())));
    }
}
