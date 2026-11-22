using System.IO.Compression;
using System.Net;
using System.Net.Http.Json;
using System.Xml.Linq;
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
    private static async Task<T> Created<T>(HttpClient client, string path, object input)
    { var response = await client.PostAsJsonAsync("/api/v1/" + path, input); Assert.Equal(HttpStatusCode.Created, response.StatusCode); return (await response.Content.ReadFromJsonAsync<T>())!; }
    private static async Task<T> Posted<T>(HttpClient client, string path, object input)
    { var response = await client.PostAsJsonAsync("/api/v1/" + path, input); Assert.Equal(HttpStatusCode.OK, response.StatusCode); return (await response.Content.ReadFromJsonAsync<T>())!; }
    private static async Task<(Unit Unit, Room Room, Asset Asset)> SetupAssets(HttpClient admin)
    {
        var code = "U" + Guid.NewGuid().ToString("N");
        var unit = await Created<Unit>(admin, "units", new UnitInput(code, "Đơn vị kiểm thử", "faculty", "TRUONG", Guid.Empty));
        var room = await Created<Room>(admin, "rooms", new RoomInput("P" + code, "Phòng kiểm thử", unit.Id, Guid.Empty));
        var asset = await Created<Asset>(admin, "assets", new AssetInput("A" + code, "Máy tính", "Thiết bị", unit.Id, null, 12000000, new DateOnly(2025, 1, 1), null, "", Guid.Empty));
        return (unit, room, asset);
    }
    private static async Task<Asset> Place(HttpClient admin, Asset asset, Room room)
    {
        var transfer = await Created<Transfer>(admin, "transfers", new TransferInput(asset.Id, room.UnitId, room.Id, "Người nhận", "Bố trí phòng", Guid.Empty));
        await Posted<Transfer>(admin, $"transfers/{transfer.Id}/confirm", new VersionInput(transfer.Version));
        return (await admin.GetFromJsonAsync<PageResult<Asset>>($"/api/v1/assets?search={asset.Code}"))!.Items.Single();
    }
    [Fact]
    public async Task StructureRejectsCyclesAndLinkedDeletesAndAssetScopeIsIndependentOfRoom()
    {
        using var admin = await LoginAs(); var (unit, room, asset) = await SetupAssets(admin);
        var child = await Created<Unit>(admin, "units", new UnitInput("C" + Guid.NewGuid().ToString("N"), "Bộ môn", "department", unit.Id, Guid.Empty));
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PutAsJsonAsync("/api/v1/units/" + unit.Id, new UnitInput(unit.Id, unit.Name, unit.Type, child.Id, unit.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.DeleteAsync($"/api/v1/units/{unit.Id}?version={unit.Version}")).StatusCode);
        var faculty = await fixture.CreateUserAsync("faculty", child.Id, ScopeType.Self); using var scoped = fixture.Client(); var tokens = await fixture.LoginAsync(scoped, faculty.Email, faculty.Password); OidcFixture.Bearer(scoped, tokens.GetProperty("access_token").GetString()!);
        Assert.Empty((await scoped.GetFromJsonAsync<PageResult<Asset>>($"/api/v1/assets?search={asset.Code}"))!.Items);
        Assert.Equal(HttpStatusCode.Forbidden, (await scoped.PostAsJsonAsync($"/api/v1/assets/{asset.Id}/status", new StatusInput("broken", "Báo hỏng", asset.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PutAsJsonAsync($"/api/v1/assets/{asset.Id}", new AssetInput(asset.Code, asset.Name, asset.Category, asset.UnitId, room.Id, asset.Price, null, null, "", asset.Version))).StatusCode);
    }
    [Fact]
    public async Task ConcurrentConfirmAndCancelTransferHaveOneWinnerAndConsistentAsset()
    {
        using var admin = await LoginAs(); var (_, room, asset) = await SetupAssets(admin);
        var transfer = await Created<Transfer>(admin, "transfers", new TransferInput(asset.Id, room.UnitId, room.Id, "Người nhận", "Bố trí phòng", Guid.Empty));
        var responses = await Task.WhenAll(admin.PostAsJsonAsync($"/api/v1/transfers/{transfer.Id}/confirm", new VersionInput(transfer.Version)), admin.PostAsJsonAsync($"/api/v1/transfers/{transfer.Id}/cancel", new VersionInput(transfer.Version)));
        Assert.Single(responses, x => x.StatusCode == HttpStatusCode.OK); Assert.Single(responses, x => x.StatusCode == HttpStatusCode.Conflict);
        var stored = (await admin.GetFromJsonAsync<PageResult<Transfer>>("/api/v1/transfers?pageSize=100"))!.Items.Single(x => x.Id == transfer.Id);
        var current = (await admin.GetFromJsonAsync<PageResult<Asset>>($"/api/v1/assets?search={asset.Code}"))!.Items.Single();
        Assert.Equal(stored.Status == "confirmed" ? room.Id : null, current.RoomId);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync($"/api/v1/transfers/{transfer.Id}/confirm", new VersionInput(stored.Version))).StatusCode);
    }
    [Fact]
    public async Task OnlyDestinationCanReceiveAndDuplicatePendingTransferIsRejected()
    {
        using var admin = await LoginAs(); var (unit, _, asset) = await SetupAssets(admin); var target = await SetupAssets(admin);
        var sender = await fixture.CreateUserAsync("department", unit.Id, ScopeType.Self); using var client = fixture.Client(); var tokens = await fixture.LoginAsync(client, sender.Email, sender.Password); OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!);
        var transfer = await Created<Transfer>(client, "transfers", new TransferInput(asset.Id, target.Unit.Id, target.Room.Id, "Người nhận", "Chuyển đơn vị", Guid.Empty));
        using var recipient = await LoginUser(await fixture.CreateUserAsync("department", target.Unit.Id, ScopeType.Self));
        var incomingPath = $"/api/v1/transfers?incoming=true&assetId={asset.Id}";
        Assert.Empty((await client.GetFromJsonAsync<PageResult<TransferRow>>(incomingPath))!.Items);
        Assert.Equal(transfer.Id, Assert.Single((await recipient.GetFromJsonAsync<PageResult<TransferRow>>(incomingPath))!.Items).Id);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/api/v1/transfers/{transfer.Id}/confirm", new VersionInput(transfer.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostAsJsonAsync("/api/v1/transfers", new TransferInput(asset.Id, target.Unit.Id, target.Room.Id, "Người nhận", "Chuyển lần hai", Guid.Empty))).StatusCode);
        await Posted<Transfer>(recipient, $"transfers/{transfer.Id}/confirm", new VersionInput(transfer.Version));
        Assert.Empty((await recipient.GetFromJsonAsync<PageResult<TransferRow>>(incomingPath))!.Items);
    }
    [Fact]
    public async Task RetiredEquipmentCanOnlyBeTransferredIntoAWarehouse()
    {
        using var admin = await LoginAs();
        var (unit, room, asset) = await SetupAssets(admin);
        var warehouse = await Created<Room>(admin, "rooms", new RoomInput("K" + Guid.NewGuid().ToString("N"), "Kho chờ xử lý", unit.Id, Guid.Empty, Kind: "warehouse"));
        asset = await Posted<Asset>(admin, $"assets/{asset.Id}/status", new StatusInput("retired", "Dừng sử dụng", asset.Version));
        var input = new TransferInput(asset.Id, unit.Id, room.Id, "Người nhận", "Đưa về kho", Guid.Empty);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync("/api/v1/transfers", input)).StatusCode);
        var transfer = await Created<Transfer>(admin, "transfers", input with { ToRoomId = warehouse.Id });
        await Posted<Transfer>(admin, $"transfers/{transfer.Id}/confirm", new VersionInput(transfer.Version));
        var saved = Assert.Single((await admin.GetFromJsonAsync<PageResult<Asset>>($"/api/v1/assets?search={asset.Code}"))!.Items);
        Assert.Equal(warehouse.Id, saved.RoomId);
        Assert.Equal("retired", saved.Status);
    }

    [Fact]
    public async Task RepairOwnershipAssignmentAndFinalStatesAreEnforced()
    {
        using var admin = await LoginAs(); var (unit, room, asset) = await SetupAssets(admin); asset = await Place(admin, asset, room);
        var reporter = await fixture.CreateUserAsync("lecturer", unit.Id, ScopeType.Self); using var client = fixture.Client(); var tokens = await fixture.LoginAsync(client, reporter.Email, reporter.Password); OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!);
        var ticket = await Created<RepairTicket>(client, "tickets", new TicketInput(asset.Id, room.Id, "Máy tính không khởi động", Guid.Empty));
        var tech = await fixture.CreateUserAsync("technician", unit.Id, ScopeType.Self); using var technician = fixture.Client(); var t = await fixture.LoginAsync(technician, tech.Email, tech.Password); OidcFixture.Bearer(technician, t.GetProperty("access_token").GetString()!);
        Assert.Equal(HttpStatusCode.Forbidden, (await technician.PostAsJsonAsync($"/api/v1/tickets/{ticket.Id}/progress", new ProgressInput("progress", "", 0, ticket.Version))).StatusCode);
        var unassigned = await technician.GetFromJsonAsync<PageResult<TicketRow>>($"/api/v1/tickets?assetId={asset.Id}");
        Assert.Contains(unassigned!.Items, x => x.Id == ticket.Id);
        ticket = await Posted<RepairTicket>(admin, $"tickets/{ticket.Id}/assign", new AssignmentInput(tech.UserId, ticket.Version));
        var assigned = await technician.GetFromJsonAsync<PageResult<TicketRow>>($"/api/v1/tickets?assetId={asset.Id}");
        var display = Assert.Single(assigned!.Items);
        Assert.Equal(asset.Code + " · " + asset.Name, display.AssetName);
        Assert.Equal(room.Code + " · " + room.Name, display.RoomName);
        Assert.Equal(unit.Name, display.UnitName);
        Assert.False(string.IsNullOrWhiteSpace(display.TechnicianName));
        Assert.Equal(HttpStatusCode.Forbidden, (await technician.GetAsync("/api/v1/assets")).StatusCode);
        Assert.Empty((await technician.GetFromJsonAsync<PageResult<TicketRow>>($"/api/v1/tickets?assetId={Guid.NewGuid()}"))!.Items);

        Assert.Equal(HttpStatusCode.Conflict, (await technician.PostAsJsonAsync($"/api/v1/tickets/{ticket.Id}/progress", new ProgressInput("progress", "Thiếu PDF", 0, ticket.Version))).StatusCode);
        ticket = await RecordRepairDocument(admin, ticket, "dispatch");
        ticket = await Posted<RepairTicket>(technician, $"tickets/{ticket.Id}/progress", new ProgressInput("progress", "Đang sửa", 0, ticket.Version));
        ticket = await Posted<RepairTicket>(technician, $"tickets/{ticket.Id}/progress", new ProgressInput("waiting", "Đã thay nguồn", 500000, ticket.Version));
        Assert.Equal(HttpStatusCode.Forbidden, (await technician.PostAsJsonAsync($"/api/v1/tickets/{ticket.Id}/progress", new ProgressInput("done", "Đã xong", 500000, ticket.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync($"/api/v1/tickets/{ticket.Id}/progress", new ProgressInput("done", "Thiếu PDF trả", 500000, ticket.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await SendRepairDocument(technician, ticket, "return")).StatusCode);
        ticket = await RecordRepairDocument(admin, ticket, "return");
        Assert.Equal(room.Id, ticket.RoomId);
        Assert.NotNull(ticket.ReturnedAt);
        Assert.Equal(HttpStatusCode.OK, (await technician.GetAsync($"/api/v1/tickets/{ticket.Id}/handover/return")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync($"/api/v1/tickets/{ticket.Id}/progress", new ProgressInput("progress", "Mở lại", 0, ticket.Version))).StatusCode);
        Assert.Equal("good", (await admin.GetFromJsonAsync<PageResult<Asset>>($"/api/v1/assets?search={asset.Code}"))!.Items.Single().Status);
    }
    [Fact]
    public async Task LecturerCannotEditAnotherReportEvenWithinSameUnit()
    {
        using var admin = await LoginAs(); var (unit, room, _) = await SetupAssets(admin);
        var ticket = await Created<RepairTicket>(admin, "tickets", new TicketInput(null, room.Id, "Sự cố điện trong phòng", Guid.Empty));
        var lecturer = await fixture.CreateUserAsync("lecturer", unit.Id, ScopeType.Self); using var client = fixture.Client(); var tokens = await fixture.LoginAsync(client, lecturer.Email, lecturer.Password); OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!);
        Assert.Empty((await client.GetFromJsonAsync<PageResult<RepairTicket>>("/api/v1/tickets"))!.Items);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PutAsJsonAsync($"/api/v1/tickets/{ticket.Id}", new TicketInput(null, room.Id, "Đổi nội dung người khác", ticket.Version))).StatusCode);
    }
    [Fact]
    public async Task AssetsAreIntakenCentrallyThenAllocatedToDepartment()
    {
        using var admin = await LoginAs(); var central = await SetupAssets(admin); var department = await SetupAssets(admin);
        using var staff = await LoginUser(await fixture.CreateUserAsync("department", department.Unit.Id, ScopeType.Self));
        var input = new AssetInput("D" + Guid.NewGuid().ToString("N"), "Máy tính bộ môn tự nhập", "Thiết bị", department.Unit.Id, null, 1000000, new DateOnly(2026, 1, 1), null, "", Guid.Empty);
        Assert.Equal(HttpStatusCode.Forbidden, (await staff.PostAsJsonAsync("/api/v1/assets", input)).StatusCode);
        Assert.Empty((await staff.GetFromJsonAsync<PageResult<Asset>>($"/api/v1/assets?search={central.Asset.Code}"))!.Items);
        // Phòng quản trị nhập tài sản ở đơn vị của mình rồi bàn giao; chỉ bộ môn nhận mới xác nhận.
        var transfer = await Created<Transfer>(admin, "transfers", new TransferInput(central.Asset.Id, department.Unit.Id, department.Room.Id, "Cán bộ bộ môn", "Cấp thiết bị cho bộ môn", Guid.Empty));
        await Posted<Transfer>(staff, $"transfers/{transfer.Id}/confirm", new VersionInput(transfer.Version));
        var asset = (await staff.GetFromJsonAsync<PageResult<Asset>>($"/api/v1/assets?search={central.Asset.Code}"))!.Items.Single();
        Assert.Equal((department.Unit.Id, (Guid?)department.Room.Id), (asset.UnitId, asset.RoomId));
        Assert.Equal(HttpStatusCode.Forbidden, (await staff.PutAsJsonAsync($"/api/v1/assets/{asset.Id}", input with { Code = asset.Code, Version = asset.Version })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await staff.DeleteAsync($"/api/v1/assets/{asset.Id}?version={asset.Version}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await staff.PostAsJsonAsync($"/api/v1/assets/{asset.Id}/status", new StatusInput("broken", "Bộ môn báo hiện trạng hỏng", asset.Version))).StatusCode);
        // Bộ môn báo hỏng được, nhưng kết thúc phiếu và nhận lại thiết bị là việc của người phân công (cán bộ quản lý).
        var ticket = await Created<RepairTicket>(staff, "tickets", new TicketInput(null, department.Room.Id, "Ổ điện trong phòng bị hỏng", Guid.Empty));
        Assert.Equal(HttpStatusCode.Forbidden, (await staff.PostAsJsonAsync($"/api/v1/tickets/{ticket.Id}/progress", new ProgressInput("rejected", "Báo nhầm phòng", 0, ticket.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync($"/api/v1/tickets/{ticket.Id}/progress", new ProgressInput("rejected", "Báo nhầm phòng", 0, ticket.Version))).StatusCode);
    }
    [Fact]
    public async Task TransfersGoDownTheStructureOneLevelAtATime()
    {
        using var admin = await LoginAs(); var central = await SetupAssets(admin);
        var faculty = await Created<Unit>(admin, "units", new UnitInput("K" + Guid.NewGuid().ToString("N"), "Khoa kiểm thử", "faculty", "TRUONG", Guid.Empty));
        var department = await Created<Unit>(admin, "units", new UnitInput("B" + Guid.NewGuid().ToString("N"), "Bộ môn kiểm thử", "department", faculty.Id, Guid.Empty));
        var room = await Created<Room>(admin, "rooms", new RoomInput("R" + Guid.NewGuid().ToString("N"), "Phòng bộ môn", department.Id, Guid.Empty));
        // Không giao thẳng từ cấp trường xuống bộ môn.
        var skip = await admin.PostAsJsonAsync("/api/v1/transfers", new TransferInput(central.Asset.Id, department.Id, room.Id, "Bộ môn", "Giao vượt cấp", Guid.Empty));
        Assert.Equal(HttpStatusCode.Conflict, skip.StatusCode);
        Assert.Contains("Khoa kiểm thử", await skip.Content.ReadAsStringAsync());
        using var dean = await LoginUser(await fixture.CreateUserAsync("faculty", faculty.Id, ScopeType.Subtree));
        using var staff = await LoginUser(await fixture.CreateUserAsync("department", department.Id, ScopeType.Self));
        // Trường giao cho khoa, khoa xác nhận.
        var toFaculty = await Created<Transfer>(admin, "transfers", new TransferInput(central.Asset.Id, faculty.Id, null, "Khoa", "Cấp cho khoa", Guid.Empty));
        await Posted<Transfer>(dean, $"transfers/{toFaculty.Id}/confirm", new VersionInput(toFaculty.Version));
        Assert.Contains(await dean.GetFromJsonAsync<UnitOption[]>($"/api/v1/lookups/transfer-units?fromUnitId={faculty.Id}") ?? [], x => x.Id == department.Id);
        // Khoa giao cho bộ môn vào phòng của bộ môn, bộ môn xác nhận.
        var toDepartment = await Created<Transfer>(dean, "transfers", new TransferInput(central.Asset.Id, department.Id, room.Id, "Bộ môn", "Khoa cấp cho bộ môn", Guid.Empty));
        await Posted<Transfer>(staff, $"transfers/{toDepartment.Id}/confirm", new VersionInput(toDepartment.Version));
        var asset = (await staff.GetFromJsonAsync<PageResult<Asset>>($"/api/v1/assets?search={central.Asset.Code}"))!.Items.Single();
        Assert.Equal((department.Id, (Guid?)room.Id), (asset.UnitId, asset.RoomId));
        // Bộ môn được trả lên khoa; gợi ý đơn vị nhận của bộ môn không có bộ môn khoa khác.
        var other = await Created<Unit>(admin, "units", new UnitInput("O" + Guid.NewGuid().ToString("N"), "Bộ môn khoa khác", "department", central.Unit.Id, Guid.Empty));
        Assert.DoesNotContain(await staff.GetFromJsonAsync<UnitOption[]>($"/api/v1/lookups/transfer-units?fromUnitId={department.Id}") ?? [], x => x.Id == other.Id);
        Assert.Equal(HttpStatusCode.Created, (await staff.PostAsJsonAsync("/api/v1/transfers", new TransferInput(asset.Id, faculty.Id, null, "Khoa", "Trả về khoa", Guid.Empty))).StatusCode);
    }
    [Fact]
    public async Task SenderCanPickRoomOfDestinationUnitOutsideOwnRoomScope()
    {
        using var admin = await LoginAs(); var (unit, _, asset) = await SetupAssets(admin); var target = await SetupAssets(admin);
        var sender = await fixture.CreateUserAsync("department", unit.Id, ScopeType.Self); using var client = fixture.Client(); var tokens = await fixture.LoginAsync(client, sender.Email, sender.Password); OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!);
        Assert.Equal(0, (await client.GetFromJsonAsync<PageResult<LookupOption>>($"/api/v1/lookups/rooms?unitId={target.Unit.Id}"))!.Total);
        var rooms = (await client.GetFromJsonAsync<PageResult<LookupOption>>($"/api/v1/lookups/transfer-rooms?unitId={target.Unit.Id}"))!;
        var room = Assert.Single(rooms.Items);
        Assert.Equal(target.Room.Id.ToString(), room.Id, ignoreCase: true);
        Assert.Equal(target.Unit.Id, room.UnitId);
        // Chưa nhập đơn vị nhận: tìm theo mã phòng trong mọi đơn vị, kèm đơn vị của phòng để giao diện tự điền.
        var byCode = Assert.Single((await client.GetFromJsonAsync<PageResult<LookupOption>>($"/api/v1/lookups/transfer-rooms?search={target.Room.Code}"))!.Items);
        Assert.Equal(target.Unit.Id, byCode.UnitId);
        // Gợi ý mã đơn vị nhận gồm cả đơn vị ngoài phạm vi của bên giao.
        Assert.Contains((await client.GetFromJsonAsync<UnitOption[]>("/api/v1/lookups/transfer-units"))!, x => x.Id == target.Unit.Id && x.ParentId == "TRUONG");
        // Đưa vào kho chỉ liệt kê phòng loại kho; phòng thường của đơn vị nhận bị loại khỏi danh sách.
        Assert.Empty((await client.GetFromJsonAsync<PageResult<LookupOption>>($"/api/v1/lookups/transfer-rooms?unitId={target.Unit.Id}&roomKind=warehouse"))!.Items);
        var transfer = await Created<Transfer>(client, "transfers", new TransferInput(asset.Id, target.Unit.Id, target.Room.Id, "Người nhận", "Bàn giao vào phòng đích", Guid.Empty));
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/api/v1/transfers/{transfer.Id}/confirm", new VersionInput(transfer.Version))).StatusCode);
        await Posted<Transfer>(admin, $"transfers/{transfer.Id}/confirm", new VersionInput(transfer.Version));
        var moved = (await admin.GetFromJsonAsync<PageResult<Asset>>($"/api/v1/assets?search={asset.Code}"))!.Items.Single();
        Assert.Equal((target.Unit.Id, (Guid?)target.Room.Id), (moved.UnitId, moved.RoomId));
        var lecturer = await fixture.CreateUserAsync("lecturer", unit.Id, ScopeType.Self); using var other = fixture.Client(); var lt = await fixture.LoginAsync(other, lecturer.Email, lecturer.Password); OidcFixture.Bearer(other, lt.GetProperty("access_token").GetString()!);
        Assert.Equal(HttpStatusCode.Forbidden, (await other.GetAsync($"/api/v1/lookups/transfer-rooms?unitId={target.Unit.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await other.GetAsync("/api/v1/lookups/transfer-units")).StatusCode);
    }
    [Fact]
    public async Task LecturerHasNoTransferPermissions()
    {
        using var admin = await LoginAs(); var (unit, _, asset) = await SetupAssets(admin); var target = await SetupAssets(admin);
        var lecturer = await fixture.CreateUserAsync("lecturer", unit.Id, ScopeType.Self); using var client = fixture.Client(); var tokens = await fixture.LoginAsync(client, lecturer.Email, lecturer.Password); OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!);
        var input = new TransferInput(asset.Id, target.Unit.Id, target.Room.Id, "Người nhận", "Giảng viên tự bàn giao", Guid.Empty);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync("/api/v1/transfers", input)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/v1/transfers")).StatusCode);
        var transfer = await Created<Transfer>(admin, "transfers", input);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PutAsJsonAsync($"/api/v1/transfers/{transfer.Id}", input with { Version = transfer.Version })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync($"/api/v1/transfers/{transfer.Id}?version={transfer.Version}")).StatusCode);
        var me = (await client.GetFromJsonAsync<System.Text.Json.JsonElement>("/api/v1/auth/me")).ToString();
        Assert.DoesNotContain("transfers.", me);
    }
    [Fact]
    public async Task InventoryRejectsOverlapStaleSnapshotAndWritesAfterFinalization()
    {
        using var admin = await LoginAs(); var (unit, room, asset) = await SetupAssets(admin); asset = await Place(admin, asset, room);
        var inv = await Created<Inventory>(admin, "inventories", new InventoryInput("Kiểm kê phòng", room.Id, unit.Id, Guid.Empty));
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync("/api/v1/inventories", new InventoryInput("Đợt trùng", room.Id, unit.Id, Guid.Empty))).StatusCode);
        var detail = (await admin.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inv.Id}"))!; var item = Assert.Single(detail.Items);
        inv = await Posted<Inventory>(admin, $"inventories/{inv.Id}/record", new InventoryRecordInput(inv.Version, [new(item.Id, "present", "good", room.Id, "")]));
        asset = await Posted<Asset>(admin, $"assets/{asset.Id}/status", new StatusInput("broken", "Phát hiện hỏng", asset.Version));
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync($"/api/v1/inventories/{inv.Id}/finalize", new VersionInput(inv.Version))).StatusCode);
        inv = await Posted<Inventory>(admin, $"inventories/{inv.Id}/sync", new VersionInput(inv.Version));
        inv = await Posted<Inventory>(admin, $"inventories/{inv.Id}/record", new InventoryRecordInput(inv.Version, [new(item.Id, "broken", "broken", room.Id, "Đã đối chiếu hồ sơ")]));
        inv = await Created<Inventory>(admin, $"inventories/{inv.Id}/extras", new ExtraInput(inv.Version, "Một máy chiếu chưa có trong danh sách"));
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync($"/api/v1/inventories/{inv.Id}/finalize", new VersionInput(inv.Version))).StatusCode);
        var extra = (await admin.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inv.Id}"))!.Extras.Single();
        inv = await Posted<Inventory>(admin, $"inventories/{inv.Id}/extras/{extra.Id}/resolve", new ExtraInput(inv.Version, "Đã bàn giao trả về đơn vị quản lý và kiểm tra phòng"));
        inv = await Posted<Inventory>(admin, $"inventories/{inv.Id}/finalize", new VersionInput(inv.Version));
        Assert.Equal("finalized", inv.Status);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync($"/api/v1/inventories/{inv.Id}/record", new InventoryRecordInput(inv.Version, [new(item.Id, "present", "good", room.Id, "")]))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync($"/api/v1/inventories/{inv.Id}/extras", new ExtraInput(inv.Version, "Thêm sai sau khi chốt"))).StatusCode);
    }
    [Fact]
    public async Task InventorySelfScopeDoesNotExpandIntoChildUnitsAndInvalidBatchRollsBack()
    {
        using var admin = await LoginAs(); var (unit, room, asset) = await SetupAssets(admin); await Place(admin, asset, room);
        var child = await Created<Unit>(admin, "units", new UnitInput("C" + Guid.NewGuid().ToString("N"), "Bộ môn con", "department", unit.Id, Guid.Empty));
        var childAsset = await Created<Asset>(admin, "assets", new AssetInput("AC" + Guid.NewGuid().ToString("N"), "Tài sản bộ môn con", "Thiết bị", child.Id, null, 0, null, null, "", Guid.Empty));
        var sharedTransfer = await Created<Transfer>(admin, "transfers", new TransferInput(childAsset.Id, child.Id, room.Id, "Bộ môn nhận", "Đặt tại phòng dùng chung", Guid.Empty));
        await Posted<Transfer>(admin, $"transfers/{sharedTransfer.Id}/confirm", new VersionInput(sharedTransfer.Version));
        var user = await fixture.CreateUserAsync("inventory", unit.Id, ScopeType.Self); using var client = fixture.Client(); var tokens = await fixture.LoginAsync(client, user.Email, user.Password); OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!);
        var inv = await Created<Inventory>(client, "inventories", new InventoryInput("Kiểm kê self", room.Id, unit.Id, Guid.Empty));
        Assert.Equal(new[] { unit.Id }, inv.UnitIds);
        var detail = (await client.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inv.Id}"))!; var item = Assert.Single(detail.Items);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsync($"/api/v1/inventories/{inv.Id}/record", new InventoryRecordInput(inv.Version, [new(item.Id, "present", "good", room.Id, ""), new(Guid.NewGuid(), "present", "good", room.Id, "")]))).StatusCode);
        Assert.Null((await client.GetFromJsonAsync<InventoryDetail>($"/api/v1/inventories/{inv.Id}"))!.Items.Single().Result);
    }
    [Fact]
    public async Task ReportIncludesRoomIncidentsAndWorkbookMatchesFilteredDatabaseTotals()
    {
        using var admin = await LoginAs(); var (unit, room, asset) = await SetupAssets(admin);
        await Created<RepairTicket>(admin, "tickets", new TicketInput(null, room.Id, "Sự cố chiếu sáng phòng", Guid.Empty));
        var summary = (await admin.GetFromJsonAsync<ReportSummary>("/api/v1/reports/summary?unitId=" + unit.Id))!;
        Assert.Equal(1, summary.Assets); Assert.Equal(asset.Price, summary.AssetValue); Assert.Equal(1, summary.OpenTickets);
        var export = await admin.GetAsync("/api/v1/reports/export?unitId=" + unit.Id); Assert.Equal(HttpStatusCode.OK, export.StatusCode);
        using var stream = new MemoryStream(await export.Content.ReadAsByteArrayAsync()); using var zip = new ZipArchive(stream);
        XNamespace ns = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
        using var sheet = zip.GetEntry("xl/worksheets/sheet2.xml")!.Open(); var xml = XDocument.Load(sheet);
        Assert.Equal(2, xml.Descendants(ns + "row").Count()); Assert.Contains(asset.Code, xml.Descendants(ns + "t").Select(x => x.Value)); Assert.Empty(xml.Descendants(ns + "f"));
    }
}
