using System.Net;
using System.Net.Http.Json;
using UniAssets.Application;
using UniAssets.Application.Operations;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;

namespace UniAssets.IntegrationTests;

public sealed partial class AuthenticationTests
{
    [Theory]
    [InlineData("good", "waiting")]
    [InlineData("broken", "received")]
    [InlineData("repair", "progress")]
    [InlineData("retired", "waiting")]
    public async Task AssignedTechnicianCanSetFourAssetStatesWithoutGlobalAssetPermission(string state, string ticketState)
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin);
        var user = await fixture.CreateUserAsync("technician", own.Unit.Id, ScopeType.Self);
        using var technician = await LoginUser(user);
        var ticket = await Created<RepairTicket>(admin, "tickets", new TicketInput(own.Asset.Id, null, "Thiết bị cần kiểm tra tình trạng", Guid.Empty));
        ticket = await Posted<RepairTicket>(admin, $"tickets/{ticket.Id}/assign", new AssignmentInput(user.UserId, ticket.Version));
        ticket = await RecordRepairDocument(admin, ticket, "dispatch");
        var row = (await technician.GetFromJsonAsync<PageResult<TicketRow>>($"/api/v1/tickets?assetId={own.Asset.Id}"))!.Items.Single();
        Assert.NotNull(row.AssetVersion);
        var saved = await Posted<RepairTicket>(technician, $"tickets/{ticket.Id}/asset-status", new RepairAssetStatusInput(state, "Đã kiểm tra và xác định hiện trạng", ticket.Version, row.AssetVersion.Value));
        Assert.Equal(ticketState, saved.Status);
        var asset = (await admin.GetFromJsonAsync<PageResult<Asset>>($"/api/v1/assets?search={own.Asset.Code}"))!.Items.Single();
        Assert.Equal(state, asset.Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await technician.PostAsJsonAsync($"/api/v1/assets/{asset.Id}/status", new StatusInput("good", "Không cấp quyền toàn bộ tài sản", asset.Version))).StatusCode);
        if (saved.Status == "waiting")
        {
            saved = await RecordRepairDocument(admin, saved, "return");
            Assert.Equal(HttpStatusCode.Conflict, (await technician.PostAsJsonAsync($"/api/v1/tickets/{ticket.Id}/asset-status", new RepairAssetStatusInput("repair", "Không được mở lại việc đã kết thúc", saved.Version, asset.Version))).StatusCode);
        }
    }

    [Fact]
    public async Task TechnicianAssetStateRejectsWrongAssigneeStaleVersionsAndInvalidData()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin);
        var assigned = await fixture.CreateUserAsync("technician", own.Unit.Id, ScopeType.Self);
        using var technician = await LoginUser(assigned);
        using var stranger = await LoginUser(await fixture.CreateUserAsync("technician", own.Unit.Id, ScopeType.Self));
        var ticket = await Created<RepairTicket>(admin, "tickets", new TicketInput(own.Asset.Id, null, "Thiết bị có lỗi cần kiểm tra", Guid.Empty));
        ticket = await Posted<RepairTicket>(admin, $"tickets/{ticket.Id}/assign", new AssignmentInput(assigned.UserId, ticket.Version));
        ticket = await RecordRepairDocument(admin, ticket, "dispatch");
        var row = (await technician.GetFromJsonAsync<PageResult<TicketRow>>($"/api/v1/tickets?assetId={own.Asset.Id}"))!.Items.Single();
        var valid = new RepairAssetStatusInput("good", "Kiểm tra xong thiết bị hoạt động tốt", ticket.Version, row.AssetVersion!.Value);
        var url = $"/api/v1/tickets/{ticket.Id}/asset-status";
        Assert.Equal(HttpStatusCode.Forbidden, (await stranger.PostAsJsonAsync(url, valid)).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await technician.PostAsJsonAsync(url, valid with { AssetVersion = own.Asset.Version })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await technician.PostAsJsonAsync(url, valid with { TicketVersion = Guid.NewGuid() })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await technician.PostAsJsonAsync(url, valid with { Status = "liquidated" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await technician.PostAsJsonAsync(url, valid with { Reason = "     " })).StatusCode);
        var unchanged = (await technician.GetFromJsonAsync<PageResult<TicketRow>>($"/api/v1/tickets?assetId={own.Asset.Id}"))!.Items.Single();
        Assert.Equal(row.Version, unchanged.Version); Assert.Equal(row.AssetVersion, unchanged.AssetVersion);
        Assert.Equal("repair", unchanged.AssetStatus);
    }

    [Fact]
    public async Task TechnicianCannotHideAnotherOpenRepairOrPendingTransfer()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin);
        var user = await fixture.CreateUserAsync("technician", own.Unit.Id, ScopeType.Self);
        using var technician = await LoginUser(user);
        var first = await Created<RepairTicket>(admin, "tickets", new TicketInput(own.Asset.Id, null, "Sự cố nguồn cần sửa chữa", Guid.Empty));
        first = await Posted<RepairTicket>(admin, $"tickets/{first.Id}/assign", new AssignmentInput(user.UserId, first.Version));
        var second = await Created<RepairTicket>(admin, "tickets", new TicketInput(own.Asset.Id, null, "Sự cố màn hình chưa xử lý", Guid.Empty));
        second = await Posted<RepairTicket>(admin, $"tickets/{second.Id}/assign", new AssignmentInput(user.UserId, second.Version));
        var row = (await technician.GetFromJsonAsync<PageResult<TicketRow>>($"/api/v1/tickets?assetId={own.Asset.Id}"))!.Items.Single(x => x.Id == first.Id);
        foreach (var state in new[] { "good", "retired", "broken" })
            Assert.Equal(HttpStatusCode.Conflict, (await technician.PostAsJsonAsync($"/api/v1/tickets/{first.Id}/asset-status", new RepairAssetStatusInput(state, "Không được bỏ qua sự cố khác", first.Version, row.AssetVersion!.Value))).StatusCode);
        var other = await SetupAssets(admin);
        await Created<Transfer>(admin, "transfers", new TransferInput(other.Asset.Id, own.Unit.Id, null, "Người nhận", "Bàn giao còn chờ nhận", Guid.Empty));
        var pending = await Created<RepairTicket>(admin, "tickets", new TicketInput(other.Asset.Id, null, "Báo hỏng khi còn bàn giao", Guid.Empty));
        pending = await Posted<RepairTicket>(admin, $"tickets/{pending.Id}/assign", new AssignmentInput((await fixture.CreateUserAsync("technician", other.Unit.Id, ScopeType.Self)).UserId, pending.Version));
        var pendingRow = (await admin.GetFromJsonAsync<PageResult<TicketRow>>($"/api/v1/tickets?assetId={other.Asset.Id}"))!.Items.Single();
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync($"/api/v1/tickets/{pending.Id}/asset-status", new RepairAssetStatusInput("good", "Cần chờ xử lý bàn giao trước", pending.Version, pendingRow.AssetVersion!.Value))).StatusCode);
    }
}
