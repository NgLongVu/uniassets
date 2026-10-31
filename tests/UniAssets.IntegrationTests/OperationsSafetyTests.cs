using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Application.Operations;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;
using UniAssets.Infrastructure.Persistence;

namespace UniAssets.IntegrationTests;

public sealed partial class AuthenticationTests
{
    [Fact]
    public async Task RecipientReportCountsInboundTransferBeforeAssetOwnershipChanges()
    {
        using var admin = await LoginAs(); var source = await SetupAssets(admin); var target = await SetupAssets(admin);
        await Created<Transfer>(admin, "transfers", new TransferInput(source.Asset.Id, target.Unit.Id, target.Room.Id, "Bên nhận", "Bàn giao liên đơn vị", Guid.Empty));
        var recipient = await fixture.CreateUserAsync("faculty", target.Unit.Id, ScopeType.Self); using var client = fixture.Client();
        var tokens = await fixture.LoginAsync(client, recipient.Email, recipient.Password); OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!);
        var report = (await client.GetFromJsonAsync<ReportSummary>("/api/v1/reports/summary?unitId=" + target.Unit.Id))!;
        Assert.Equal(1, report.PendingTransfers); Assert.Equal(1, report.Assets);
        Assert.Empty((await client.GetFromJsonAsync<PageResult<Asset>>("/api/v1/assets?search=" + source.Asset.Code))!.Items);
    }
    [Fact]
    public async Task ConfirmedTransferCorrectionRequiresExplicitCommandAndNoFollowingTransfer()
    {
        using var admin = await LoginAs(); var (unit, room, asset) = await SetupAssets(admin);
        var transfer = await Created<Transfer>(admin, "transfers", new TransferInput(asset.Id, unit.Id, room.Id, "Người nhận", "Bố trí phòng", Guid.Empty));
        transfer = await Posted<Transfer>(admin, $"transfers/{transfer.Id}/confirm", new VersionInput(transfer.Version));
        var secondRoom = await Created<Room>(admin, "rooms", new RoomInput("PC" + Guid.NewGuid().ToString("N"), "Phòng điều chỉnh", unit.Id, Guid.Empty));
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PutAsJsonAsync($"/api/v1/transfers/{transfer.Id}", new TransferInput(asset.Id, unit.Id, secondRoom.Id, "Người nhận", "Sửa qua PUT thường", transfer.Version))).StatusCode);
        var metadata = await admin.PutAsJsonAsync($"/api/v1/transfers/{transfer.Id}", new TransferInput(asset.Id, unit.Id, room.Id, "Người nhận chính xác", "Đính chính người nhận", transfer.Version));
        Assert.Equal(HttpStatusCode.OK, metadata.StatusCode); transfer = (await metadata.Content.ReadFromJsonAsync<Transfer>())!;
        transfer = await Posted<Transfer>(admin, $"transfers/{transfer.Id}/correction", new TransferCorrectionInput(unit.Id, secondRoom.Id, "Ghi sai phòng nhận ban đầu", transfer.Version));
        var current = (await admin.GetFromJsonAsync<PageResult<Asset>>($"/api/v1/assets?search={asset.Code}"))!.Items.Single();
        Assert.Equal(secondRoom.Id, current.RoomId);
        await Created<Transfer>(admin, "transfers", new TransferInput(asset.Id, unit.Id, room.Id, "Người nhận", "Bàn giao tiếp theo", Guid.Empty));
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync($"/api/v1/transfers/{transfer.Id}/correction", new TransferCorrectionInput(unit.Id, room.Id, "Không được sửa đè phiếu tiếp theo", transfer.Version))).StatusCode);
        current = (await admin.GetFromJsonAsync<PageResult<Asset>>($"/api/v1/assets?search={asset.Code}"))!.Items.Single(); Assert.Equal(secondRoom.Id, current.RoomId);
    }
    [Fact]
    public async Task InventoryBatchRollsBackEarlierLineWhenLaterLineExceedsWriteScope()
    {
        using var admin = await LoginAs(); var (unit, room, asset) = await SetupAssets(admin); await Place(admin, asset, room);
        var child = await Created<Unit>(admin, "units", new UnitInput("CB" + Guid.NewGuid().ToString("N"), "Đơn vị con", "department", unit.Id, Guid.Empty));
        var childAsset = await Created<Asset>(admin, "assets", new AssetInput("AB" + Guid.NewGuid().ToString("N"), "Tài sản con", "Thiết bị", child.Id, null, 0, null, null, "", Guid.Empty));
        var transfer = await Created<Transfer>(admin, "transfers", new TransferInput(childAsset.Id, child.Id, room.Id, "Người nhận", "Phòng dùng chung", Guid.Empty));
        await Posted<Transfer>(admin, $"transfers/{transfer.Id}/confirm", new VersionInput(transfer.Version));
        var inv = await Created<Inventory>(admin, "inventories", new InventoryInput("Kiểm kê toàn cây", room.Id, unit.Id, Guid.Empty));
        var detail = (await admin.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inv.Id}"))!;
        var parentItem = detail.Items.Single(x => x.UnitId == unit.Id); var childItem = detail.Items.Single(x => x.UnitId == child.Id);
        var user = await fixture.CreateUserAsync("inventory", unit.Id, ScopeType.Self); using var client = fixture.Client();
        var tokens = await fixture.LoginAsync(client, user.Email, user.Password); OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/api/v1/inventories/{inv.Id}/record", new InventoryRecordInput(inv.Version, [new(parentItem.Id, "present", "good", room.Id, "Không được lưu dở"), new(childItem.Id, "present", "good", room.Id, "Ngoài phạm vi")]))).StatusCode);
        detail = (await admin.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inv.Id}"))!;
        Assert.All(detail.Items, x => Assert.Null(x.Result)); Assert.Equal(inv.Version, detail.Header.Version);
    }
    private static MultipartFormDataContent Photo(Guid version, bool valid = true)
    {
        var form = new MultipartFormDataContent(); form.Add(new StringContent(version.ToString()), "version");
        var bytes = valid ? Convert.FromBase64String("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=") : new byte[] { 1, 2, 3, 4 };
        var file = new ByteArrayContent(bytes); file.Headers.ContentType = new("image/png"); form.Add(file, "file", "anh.png"); return form;
    }
    [Fact]
    public async Task InventoryImagesCheckSignatureScopeAndFreezeAfterFinalization()
    {
        using var admin = await LoginAs(); var (unit, room, asset) = await SetupAssets(admin); await Place(admin, asset, room);
        var inv = await Created<Inventory>(admin, "inventories", new InventoryInput("Ảnh kiểm kê", room.Id, unit.Id, Guid.Empty));
        var detail = (await admin.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inv.Id}"))!; var item = detail.Items.Single();
        using (var invalid = Photo(inv.Version, false)) Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsync($"/api/v1/inventory-items/{item.Id}/attachments", invalid)).StatusCode);
        using var upload = Photo(inv.Version); var added = await admin.PostAsync($"/api/v1/inventory-items/{item.Id}/attachments", upload); Assert.Equal(HttpStatusCode.Created, added.StatusCode);
        var attachment = (await added.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("id").GetGuid();
        Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync($"/api/v1/attachments/{attachment}")).StatusCode);
        var stranger = await fixture.CreateUserAsync("inventory", "TRUONG", ScopeType.Self); using var outsider = fixture.Client(); var t = await fixture.LoginAsync(outsider, stranger.Email, stranger.Password); OidcFixture.Bearer(outsider, t.GetProperty("access_token").GetString()!);
        Assert.Equal(HttpStatusCode.Forbidden, (await outsider.GetAsync($"/api/v1/attachments/{attachment}")).StatusCode);
        detail = (await admin.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inv.Id}"))!;
        inv = await Posted<Inventory>(admin, $"inventories/{inv.Id}/record", new InventoryRecordInput(detail.Header.Version, [new(item.Id, "present", "good", room.Id, "")]));
        inv = await Posted<Inventory>(admin, $"inventories/{inv.Id}/finalize", new VersionInput(inv.Version));
        Assert.Equal(HttpStatusCode.Conflict, (await admin.DeleteAsync($"/api/v1/attachments/{attachment}?version={inv.Version}")).StatusCode);
        using var after = Photo(inv.Version); Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsync($"/api/v1/inventory-items/{item.Id}/attachments", after)).StatusCode);
    }
    [Fact]
    public async Task InventorySyncArchivesAndRestoresStableItemWithoutLosingEvidence()
    {
        using var admin = await LoginAs(); var (unit, room, asset) = await SetupAssets(admin); asset = await Place(admin, asset, room);
        var room2 = await Created<Room>(admin, "rooms", new RoomInput("P2" + Guid.NewGuid().ToString("N"), "Phòng thứ hai", unit.Id, Guid.Empty));
        var inv = await Created<Inventory>(admin, "inventories", new InventoryInput("Kiểm kê giữ lịch sử", room.Id, unit.Id, Guid.Empty));
        var detail = (await admin.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inv.Id}"))!; var item = detail.Items.Single();
        inv = await Posted<Inventory>(admin, $"inventories/{inv.Id}/record", new InventoryRecordInput(inv.Version, [new(item.Id, "present", "good", room.Id, "Ghi nhận gốc")]));
        using (var photo = Photo(inv.Version)) { Assert.Equal(HttpStatusCode.Created, (await admin.PostAsync($"/api/v1/inventory-items/{item.Id}/attachments", photo)).StatusCode); }
        detail = (await admin.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inv.Id}"))!; inv = detail.Header;
        asset = await Place(admin, asset, room2);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync($"/api/v1/inventories/{inv.Id}/finalize", new VersionInput(inv.Version))).StatusCode);
        inv = await Posted<Inventory>(admin, $"inventories/{inv.Id}/sync", new VersionInput(inv.Version));
        detail = (await admin.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inv.Id}"))!; Assert.False(detail.Items.Single().IsActive); Assert.Single(detail.Items.Single().Attachments);
        await Place(admin, asset, room); inv = await Posted<Inventory>(admin, $"inventories/{inv.Id}/sync", new VersionInput(inv.Version));
        detail = (await admin.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inv.Id}"))!;
        Assert.Equal(item.Id, detail.Items.Single().Id); Assert.Equal("Ghi nhận gốc", detail.Items.Single().Note); Assert.True(detail.Items.Single().IsActive); Assert.Single(detail.Items.Single().Attachments);
    }
    [Fact]
    public async Task CannotRemoveLastActiveAdministrator()
    {
        using var admin = await LoginAs(); var me = (await admin.GetFromJsonAsync<CurrentAccess>("/api/v1/auth/me"))!;
        var own = (await admin.GetFromJsonAsync<PageResult<UserView>>("/api/v1/users?search=" + Uri.EscapeDataString(me.Email)))!.Items.Single();
        await using var scope = fixture.Factory.Services.CreateAsyncScope(); var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
        var otherIds = await db.Users.Where(u => u.Id != me.UserId && u.IsActive && db.RoleGrants.Any(g => g.UserId == u.Id && g.RoleCode == "admin" && g.Scope == ScopeType.All)).Select(x => x.Id).ToArrayAsync();
        await db.Users.Where(x => otherIds.Contains(x.Id)).ExecuteUpdateAsync(s => s.SetProperty(x => x.IsActive, false));
        try { Assert.Equal(HttpStatusCode.Conflict, (await admin.PutAsJsonAsync($"/api/v1/users/{me.UserId}/grants", new UserGrantsInput([], own.Version))).StatusCode); }
        finally { await db.Users.Where(x => otherIds.Contains(x.Id)).ExecuteUpdateAsync(s => s.SetProperty(x => x.IsActive, true)); }
    }
}
