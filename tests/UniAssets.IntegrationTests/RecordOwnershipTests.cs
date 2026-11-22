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
    private async Task AddGrant(string user, string role, string unit)
    {
        await using var scope = fixture.Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<UniAssetsDbContext>();
        db.RoleGrants.Add(new() { UserId = user, RoleCode = role, UnitId = unit, Scope = ScopeType.Self });
        await db.SaveChangesAsync();
    }

    private async Task<HttpClient> LoginUser((string UserId, string Email, string Password) user)
    {
        var client = fixture.Client();
        var tokens = await fixture.LoginAsync(client, user.Email, user.Password);
        OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!);
        return client;
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ReadOnlyFacultyGrantNeverBroadensLecturerWrites(bool sameUnit)
    {
        using var admin = await LoginAs();
        var own = await SetupAssets(admin); var other = await SetupAssets(admin);
        var person = await fixture.CreateUserAsync("lecturer", own.Unit.Id, ScopeType.Self);
        await AddGrant(person.UserId, "faculty", sameUnit ? own.Unit.Id : other.Unit.Id);
        using var client = await LoginUser(person);
        var transfer = await Created<Transfer>(admin, "transfers", new TransferInput(own.Asset.Id, own.Unit.Id, own.Room.Id, "Người nhận", "Chuyển đơn vị", Guid.Empty));
        var path = $"/api/v1/transfers/{transfer.Id}";
        // Cấp khoa được bàn giao trong phạm vi khoa; quyền khoa ở đơn vị khác không mở quyền ghi phiếu của đơn vị này.
        if (!sameUnit)
        {
            Assert.Equal(HttpStatusCode.Forbidden, (await client.PutAsJsonAsync(path, new TransferInput(transfer.AssetId, transfer.ToUnitId, null, "Người sửa", "Sửa trái phép", transfer.Version))).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync(path + "?version=" + transfer.Version)).StatusCode);
        }
        var visible = (await client.GetFromJsonAsync<PageResult<TransferRow>>($"/api/v1/transfers?assetId={own.Asset.Id}"))!;
        Assert.Equal(sameUnit ? 1 : 0, visible.Items.Length);
        var ticket = await Created<RepairTicket>(admin, "tickets", new TicketInput(null, own.Room.Id, "Hỏng điện trong phòng", Guid.Empty));
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PutAsJsonAsync($"/api/v1/tickets/{ticket.Id}", new TicketInput(null, own.Room.Id, "Nội dung không được sửa", ticket.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.DeleteAsync($"/api/v1/tickets/{ticket.Id}?version={ticket.Version}")).StatusCode);
        Assert.Equal(sameUnit, (await client.GetFromJsonAsync<PageResult<TicketRow>>("/api/v1/tickets?pageSize=100"))!.Items.Any(x => x.Id == ticket.Id));
        var mine = await Created<RepairTicket>(client, "tickets", new TicketInput(null, own.Room.Id, "Phiếu do mình lập", Guid.Empty));
        mine = (await (await client.PutAsJsonAsync($"/api/v1/tickets/{mine.Id}", new TicketInput(null, own.Room.Id, "Được sửa phiếu của mình", mine.Version))).Content.ReadFromJsonAsync<RepairTicket>())!;
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/v1/tickets/{mine.Id}?version={mine.Version}")).StatusCode);
        // Granting real write permission in A takes effect on the next request with the existing token.
        await AddGrant(person.UserId, "department", own.Unit.Id);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync(path + "?version=" + transfer.Version)).StatusCode);
    }

    [Fact]
    public async Task TechnicianCanSeeUnassignedQueueButCannotUpdateBeforeClaiming()
    {
        using var admin = await LoginAs(); var own = await SetupAssets(admin); var other = await SetupAssets(admin);
        var person = await fixture.CreateUserAsync("technician", own.Unit.Id, ScopeType.Self);
        await AddGrant(person.UserId, "department", other.Unit.Id);
        // Department has no repair assignment permission: use an actual manager grant for that unit.
        await AddGrant(person.UserId, "manager", other.Unit.Id);
        using var client = await LoginUser(person);
        var hidden = await Created<RepairTicket>(admin, "tickets", new TicketInput(null, own.Room.Id, "Công việc chưa được giao", Guid.Empty));
        var assigned = await Created<RepairTicket>(admin, "tickets", new TicketInput(null, own.Room.Id, "Công việc được giao cho tôi", Guid.Empty));
        assigned = await Posted<RepairTicket>(admin, $"tickets/{assigned.Id}/assign", new AssignmentInput(person.UserId, assigned.Version));
        var visible = (await client.GetFromJsonAsync<PageResult<TicketRow>>("/api/v1/tickets?pageSize=100"))!;
        Assert.Contains(visible.Items, x => x.Id == hidden.Id);
        Assert.Contains(visible.Items, x => x.Id == assigned.Id);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.PostAsJsonAsync($"/api/v1/tickets/{hidden.Id}/progress", new ProgressInput("progress", "Không được cập nhật", 0, hidden.Version))).StatusCode);
        await Posted<RepairTicket>(client, $"tickets/{assigned.Id}/progress", new ProgressInput("progress", "Đang sửa công việc được giao", 0, assigned.Version));
    }
}
