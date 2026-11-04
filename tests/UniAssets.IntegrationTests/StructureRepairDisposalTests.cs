using System.Net;
using System.Net.Http.Json;
using UniAssets.Application;
using UniAssets.Application.Operations;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;

namespace UniAssets.IntegrationTests;

public sealed partial class AuthenticationTests
{
    [Fact]
    public async Task FacultyCenterRoomsShowContentsAndResponsiblePersonWithinScope()
    {
        using var admin = await LoginAs();
        var own = await SetupAssets(admin);
        var other = await SetupAssets(admin);
        var center = await Created<Unit>(admin, "units", new UnitInput("CT" + Guid.NewGuid().ToString("N"), "Trung tâm thực hành", "center", own.Unit.Id, Guid.Empty));
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync("/api/v1/units", new UnitInput("BAD" + Guid.NewGuid().ToString("N"), "Trung tâm sai cấp", "center", "TRUONG", Guid.Empty))).StatusCode);
        var office = await Created<Unit>(admin, "units", new UnitInput("PB" + Guid.NewGuid().ToString("N"), "Phòng công tác sinh viên", "office", "TRUONG", Guid.Empty));
        Assert.Equal("office", office.Type);
        var person = await Created<StaffMember>(admin, "staff", new StaffInput("NS" + Guid.NewGuid().ToString("N"), "Nguyễn An", center.Id, "Phụ trách phòng thực hành", null, Guid.Empty));
        var room = await Created<Room>(admin, "rooms", new RoomInput("PC" + Guid.NewGuid().ToString("N"), "Phòng trung tâm", center.Id, Guid.Empty, ResponsibleStaffId: person.Id));
        var asset = await Place(admin, own.Asset, room);
        var exact = (await admin.GetFromJsonAsync<PageResult<Room>>("/api/v1/rooms?unitId=" + own.Unit.Id))!;
        Assert.DoesNotContain(exact.Items, x => x.Id == room.Id);
        var subtree = (await admin.GetFromJsonAsync<PageResult<Room>>("/api/v1/rooms?includeDescendants=true&unitId=" + own.Unit.Id))!;
        Assert.Contains(subtree.Items, x => x.Id == room.Id);
        var contents = (await admin.GetFromJsonAsync<RoomContents>($"/api/v1/rooms/{room.Id}/contents"))!;
        Assert.Equal(person.FullName, contents.ResponsiblePerson!.FullName);
        Assert.Equal(person.JobTitle, contents.ResponsiblePerson.JobTitle);
        Assert.Contains(contents.Assets.Items, x => x.Id == asset.Id);
        using var outside = await LoginUser(await fixture.CreateUserAsync("department", other.Unit.Id, ScopeType.Self));
        Assert.Equal(HttpStatusCode.Forbidden, (await outside.GetAsync($"/api/v1/rooms/{room.Id}/contents")).StatusCode);
        var restricted = (await outside.GetFromJsonAsync<PageResult<Room>>("/api/v1/rooms?includeDescendants=true&unitId=" + own.Unit.Id))!;
        Assert.Empty(restricted.Items);
        // Room access does not grant visibility of assets managed by another unit.
        using var centerOnly = await LoginUser(await fixture.CreateUserAsync("department", center.Id, ScopeType.Self));
        var foreignAsset = await Created<Asset>(admin, "assets", new AssetInput("OUT" + Guid.NewGuid().ToString("N"), "Thiết bị của đơn vị khác", "Thiết bị", other.Unit.Id, null, 1000, null, null, "", Guid.Empty));
        var transfer = await Created<Transfer>(admin, "transfers", new TransferInput(foreignAsset.Id, other.Unit.Id, room.Id, "Người nhận", "Đặt chung phòng", Guid.Empty));
        await Posted<Transfer>(admin, $"transfers/{transfer.Id}/confirm", new VersionInput(transfer.Version));
        var scopedContents = (await centerOnly.GetFromJsonAsync<RoomContents>($"/api/v1/rooms/{room.Id}/contents"))!;
        Assert.DoesNotContain(scopedContents.Assets.Items, x => x.Id == foreignAsset.Id);
        var tree = (await centerOnly.GetFromJsonAsync<StructureUnit[]>("/api/v1/structure/tree"))!;
        Assert.Contains(tree, x => x.Id == own.Unit.Id && x.IsContext && x.SubtreeRooms == 1);
        Assert.Contains(tree, x => x.Id == center.Id && !x.IsContext && x.DirectRooms == 1);
        Assert.DoesNotContain(tree, x => x.Id == other.Unit.Id);
        var directory = (await centerOnly.GetFromJsonAsync<PageResult<RoomDirectoryRow>>("/api/v1/structure/rooms?unitId=" + center.Id))!;
        var row = Assert.Single(directory.Items);
        Assert.Equal(person.FullName, row.ResponsiblePerson!.FullName);
        Assert.Equal(1, row.AssetCount);
        var restrictedDirectory = (await outside.GetFromJsonAsync<PageResult<RoomDirectoryRow>>("/api/v1/structure/rooms?includeDescendants=true&unitId=" + own.Unit.Id))!;
        Assert.Empty(restrictedDirectory.Items);
    }

    [Fact]
    public async Task TechnicianClaimRaceAndRepairCompletionKeepAssetConsistent()
    {
        using var admin = await LoginAs();
        var own = await SetupAssets(admin);
        using var first = await LoginUser(await fixture.CreateUserAsync("technician", own.Unit.Id, ScopeType.Self));
        using var second = await LoginUser(await fixture.CreateUserAsync("technician", own.Unit.Id, ScopeType.Self));
        var ticket = await Created<RepairTicket>(admin, "tickets", new TicketInput(own.Asset.Id, null, "Máy tính không khởi động", Guid.Empty));
        var queue = (await first.GetFromJsonAsync<PageResult<TicketRow>>("/api/v1/tickets?pageSize=100"))!;
        Assert.Contains(queue.Items, x => x.Id == ticket.Id && x.AssetStatus == "broken");
        var results = await Task.WhenAll(first.PostAsJsonAsync($"/api/v1/tickets/{ticket.Id}/claim", new VersionInput(ticket.Version)), second.PostAsJsonAsync($"/api/v1/tickets/{ticket.Id}/claim", new VersionInput(ticket.Version)));
        Assert.Single(results, x => x.StatusCode == HttpStatusCode.OK);
        Assert.Single(results, x => x.StatusCode == HttpStatusCode.Conflict);
        var winner = results[0].StatusCode == HttpStatusCode.OK ? first : second;
        var loser = winner == first ? second : first;
        ticket = (await results.Single(x => x.StatusCode == HttpStatusCode.OK).Content.ReadFromJsonAsync<RepairTicket>())!;
        Assert.Equal(HttpStatusCode.Forbidden, (await loser.PostAsJsonAsync($"/api/v1/tickets/{ticket.Id}/progress", new ProgressInput("progress", "Sai người", 0, ticket.Version))).StatusCode);
        ticket = await RecordRepairDocument(admin, ticket, "dispatch");
        ticket = await Posted<RepairTicket>(winner, $"tickets/{ticket.Id}/progress", new ProgressInput("progress", "Đang kiểm tra nguồn", 0, ticket.Version));
        ticket = await Posted<RepairTicket>(winner, $"tickets/{ticket.Id}/progress", new ProgressInput("waiting", "Đã thay bộ nguồn", 500000, ticket.Version));
        Assert.Equal(HttpStatusCode.Forbidden, (await winner.PostAsJsonAsync($"/api/v1/tickets/{ticket.Id}/progress", new ProgressInput("done", "Tự xác nhận", 500000, ticket.Version))).StatusCode);
        Assert.Equal("good", (await admin.GetFromJsonAsync<PageResult<Asset>>($"/api/v1/assets?search={own.Asset.Code}"))!.Items.Single().Status);
        await RecordRepairDocument(admin, ticket, "return");
        Assert.Equal("good", (await admin.GetFromJsonAsync<PageResult<Asset>>($"/api/v1/assets?search={own.Asset.Code}"))!.Items.Single().Status);
    }

    [Fact]
    public async Task TechnicianCannotClaimOutsideScopeOrAlreadyAssignedWork()
    {
        using var admin = await LoginAs();
        var own = await SetupAssets(admin); var outside = await SetupAssets(admin);
        using var technician = await LoginUser(await fixture.CreateUserAsync("technician", own.Unit.Id, ScopeType.Self));
        var ticket = await Created<RepairTicket>(admin, "tickets", new TicketInput(outside.Asset.Id, null, "Sự cố ngoài đơn vị", Guid.Empty));
        Assert.Equal(HttpStatusCode.Forbidden, (await technician.PostAsJsonAsync($"/api/v1/tickets/{ticket.Id}/claim", new VersionInput(ticket.Version))).StatusCode);
    }

    [Fact]
    public async Task DisposalHasScopedApprovalAndCannotReopenLiquidatedAsset()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin);
        var asset = await Place(admin, own.Asset, own.Room);
        using var department = await LoginUser(await fixture.CreateUserAsync("department", own.Unit.Id, ScopeType.Self));
        var proposal = await Created<AssetDisposal>(department, "disposals", new DisposalInput(asset.Id, asset.Version, "Thiết bị cũ hết nhu cầu sử dụng", "Đã kiểm tra hiện trạng thiết bị"));
        Assert.Equal(HttpStatusCode.Forbidden, (await department.PostAsJsonAsync($"/api/v1/disposals/{proposal.Id}/complete", new DisposalCompletion(proposal.Version, "QD-01", 100000))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync("/api/v1/tickets", new TicketInput(asset.Id, null, "Không được báo hỏng khi chờ thanh lý", Guid.Empty))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync("/api/v1/transfers", new TransferInput(asset.Id, own.Unit.Id, null, "Người nhận", "Không được chuyển khi chờ thanh lý", Guid.Empty))).StatusCode);
        proposal = await Posted<AssetDisposal>(admin, $"disposals/{proposal.Id}/complete", new DisposalCompletion(proposal.Version, "QD-2026-01", 100000, "HD-01"));
        Assert.Equal("completed", proposal.Status);
        asset = (await admin.GetFromJsonAsync<PageResult<Asset>>($"/api/v1/assets?search={asset.Code}"))!.Items.Single();
        Assert.Equal("liquidated", asset.Status); Assert.Null(asset.RoomId);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync($"/api/v1/assets/{asset.Id}/status", new StatusInput("good", "Mở lại không hợp lệ", asset.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync("/api/v1/tickets", new TicketInput(asset.Id, null, "Không được sửa tài sản đã thanh lý", Guid.Empty))).StatusCode);
        var rows = (await department.GetFromJsonAsync<PageResult<DisposalRow>>("/api/v1/disposals"))!;
        Assert.Contains(rows.Items, x => x.Id == proposal.Id && x.DecisionNumber == "QD-2026-01" && x.ContractNumber == "HD-01" && x.InspectedAt != null && x.InspectedStatus == "good");
    }

    [Fact]
    public async Task DisposalRejectsStaleAssetAndOpenInventoryAndDuplicateRequests()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin);
        var proposal = await Created<AssetDisposal>(admin, "disposals", new DisposalInput(own.Asset.Id, own.Asset.Version, "Thanh lý thiết bị hỏng cũ", "Đã kiểm tra hiện trạng thiết bị"));
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync("/api/v1/disposals", new DisposalInput(own.Asset.Id, own.Asset.Version, "Đề nghị trùng một thiết bị"))).StatusCode);
        var asset = own.Asset;
        var changed = await admin.PutAsJsonAsync($"/api/v1/assets/{asset.Id}", new AssetInput(asset.Code, "Tên đã được cập nhật", asset.Category, asset.UnitId, asset.RoomId, asset.Price, asset.Bought, asset.Warranty, asset.Note, asset.Version));
        Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync($"/api/v1/disposals/{proposal.Id}/complete", new DisposalCompletion(proposal.Version, "QD-STALE", 0))).StatusCode);
        await Posted<AssetDisposal>(admin, $"disposals/{proposal.Id}/cancel", new VersionInput(proposal.Version));
        asset = (await changed.Content.ReadFromJsonAsync<Asset>())!;
        asset = await Place(admin, asset, own.Room);
        var inventory = await Created<Inventory>(admin, "inventories", new InventoryInput("Kiểm kê trước thanh lý", own.Room.Id, own.Unit.Id, Guid.Empty));
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync("/api/v1/disposals", new DisposalInput(asset.Id, asset.Version, "Không được thanh lý khi kiểm kê"))).StatusCode);
        Assert.Equal("open", inventory.Status);
    }

    [Fact]
    public async Task ConcurrentDisposalCompletionAndCancellationHaveOneWinner()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin);
        var proposal = await Created<AssetDisposal>(admin, "disposals", new DisposalInput(own.Asset.Id, own.Asset.Version, "Thanh lý thiết bị không sử dụng", "Đã kiểm tra hiện trạng thiết bị"));
        var results = await Task.WhenAll(admin.PostAsJsonAsync($"/api/v1/disposals/{proposal.Id}/complete", new DisposalCompletion(proposal.Version, "QD-RACE", 0)),
            admin.PostAsJsonAsync($"/api/v1/disposals/{proposal.Id}/cancel", new VersionInput(proposal.Version)));
        Assert.Single(results, x => x.StatusCode == HttpStatusCode.OK);
        Assert.Single(results, x => x.StatusCode == HttpStatusCode.Conflict);
        var state = (await results.Single(x => x.StatusCode == HttpStatusCode.OK).Content.ReadFromJsonAsync<AssetDisposal>())!;
        var asset = (await admin.GetFromJsonAsync<PageResult<Asset>>($"/api/v1/assets?search={own.Asset.Code}"))!.Items.Single();
        Assert.Equal(state.Status == "completed" ? "liquidated" : "good", asset.Status);
    }
}
