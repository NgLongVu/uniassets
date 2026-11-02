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
    public async Task RoomCanUseVisibleStaffFromAnotherUnitButCannotAssignHiddenStaff()
    {
        using var admin = await LoginAs();
        var own = await SetupAssets(admin);
        var other = await SetupAssets(admin);
        var staff = await Created<StaffMember>(admin, "staff", new StaffInput("NS" + Guid.NewGuid().ToString("N"), "Người phụ trách liên đơn vị", other.Unit.Id, "Phụ trách phòng", null, Guid.Empty));
        Assert.Contains((await admin.GetFromJsonAsync<StaffMember[]>("/api/v1/staff"))!, x => x.Id == staff.Id);
        using var scoped = await LoginUser(await fixture.CreateUserAsync("manager", own.Unit.Id, ScopeType.Self));
        Assert.DoesNotContain((await scoped.GetFromJsonAsync<StaffMember[]>("/api/v1/staff"))!, x => x.Id == staff.Id);
        var input = new RoomInput(own.Room.Code, own.Room.Name, own.Unit.Id, own.Room.Version, ResponsibleStaffId: staff.Id);
        Assert.Equal(HttpStatusCode.Forbidden, (await scoped.PutAsJsonAsync($"/api/v1/rooms/{own.Room.Id}", input)).StatusCode);
        var changed = await admin.PutAsJsonAsync($"/api/v1/rooms/{own.Room.Id}", input);
        Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
        var room = (await changed.Content.ReadFromJsonAsync<Room>())!;
        Assert.Equal(staff.Id, room.ResponsibleStaffId);
        var contents = (await admin.GetFromJsonAsync<RoomContents>($"/api/v1/rooms/{room.Id}/contents"))!;
        Assert.Equal(staff.FullName, contents.ResponsiblePerson!.FullName);
        var created = await Created<Room>(admin, "rooms", new RoomInput("R" + Guid.NewGuid().ToString("N"), "Phòng mới có người phụ trách", own.Unit.Id, Guid.Empty, ResponsibleStaffId: staff.Id));
        Assert.Equal(staff.Id, created.ResponsibleStaffId);
        Assert.Equal(HttpStatusCode.Forbidden, (await scoped.PostAsJsonAsync("/api/v1/rooms", new RoomInput("R" + Guid.NewGuid().ToString("N"), "Phòng ngoài quyền nhân sự", own.Unit.Id, Guid.Empty, ResponsibleStaffId: staff.Id))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PutAsJsonAsync($"/api/v1/rooms/{room.Id}", input)).StatusCode);
    }

    [Fact]
    public async Task ScopedManagerCanEditResponsiblePersonButCannotChangeAccountLink()
    {
        using var admin = await LoginAs();
        var (unit, _, _) = await SetupAssets(admin);
        var user = await fixture.CreateUserAsync("manager", unit.Id, ScopeType.Self);
        var person = await Created<StaffMember>(admin, "staff", new StaffInput("NS" + Guid.NewGuid().ToString("N"), "Trần Minh Anh", unit.Id, "Phụ trách thiết bị", user.UserId, Guid.Empty));
        using var scoped = fixture.Client();
        var tokens = await fixture.LoginAsync(scoped, user.Email, user.Password);
        OidcFixture.Bearer(scoped, tokens.GetProperty("access_token").GetString()!);
        var saved = await scoped.PutAsJsonAsync($"/api/v1/staff/{person.Id}", new StaffInput(person.Code, person.FullName, unit.Id, "Kỹ thuật viên", user.UserId, person.Version));
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        person = (await saved.Content.ReadFromJsonAsync<StaffMember>())!;
        Assert.Equal(HttpStatusCode.Forbidden, (await scoped.PutAsJsonAsync($"/api/v1/staff/{person.Id}", new StaffInput(person.Code, person.FullName, unit.Id, person.JobTitle, null, person.Version))).StatusCode);
        Assert.Equal(user.UserId, (await scoped.GetFromJsonAsync<StaffMember[]>("/api/v1/staff"))!.Single(x => x.Id == person.Id).UserId);
    }
    [Fact]
    public async Task CampusStructureValidatesResponsibilityCapacityAndScope()
    {
        using var admin = await LoginAs();
        var (unit, room, asset) = await SetupAssets(admin);
        var outside = await SetupAssets(admin);
        var code = Guid.NewGuid().ToString("N");
        var building = await Created<Building>(admin, "buildings", new BuildingInput("B" + code, "Khối giảng đường", unit.Id, "Khu A", Guid.Empty));
        var staff = await Created<StaffMember>(admin, "staff", new StaffInput("N" + code, "Nguyễn Minh Anh", unit.Id, "Phụ trách thiết bị", null, Guid.Empty));
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync($"/api/v1/rooms/{outside.Room.Id}", new RoomInput(outside.Room.Code, outside.Room.Name, outside.Unit.Id, outside.Room.Version, building.Id, Guid.NewGuid()))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync($"/api/v1/rooms/{room.Id}", new RoomInput(room.Code, room.Name, unit.Id, room.Version, building.Id, staff.Id, "office", 0))).StatusCode);
        var changed = await admin.PutAsJsonAsync($"/api/v1/rooms/{room.Id}", new RoomInput(room.Code, room.Name, unit.Id, room.Version, building.Id, staff.Id, "computer_lab", 1));
        Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
        room = (await changed.Content.ReadFromJsonAsync<Room>())!;
        await Place(admin, asset, room);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PutAsJsonAsync($"/api/v1/staff/{staff.Id}", new StaffInput(staff.Code, staff.FullName, outside.Unit.Id, staff.JobTitle, null, staff.Version))).StatusCode);
        var user = await fixture.CreateUserAsync("department", outside.Unit.Id, ScopeType.Self);
        using var scoped = fixture.Client();
        var tokens = await fixture.LoginAsync(scoped, user.Email, user.Password);
        OidcFixture.Bearer(scoped, tokens.GetProperty("access_token").GetString()!);
        Assert.DoesNotContain((await scoped.GetFromJsonAsync<Building[]>("/api/v1/buildings"))!, x => x.Id == building.Id);
        Assert.DoesNotContain((await scoped.GetFromJsonAsync<StaffMember[]>("/api/v1/staff"))!, x => x.Id == staff.Id);
        Assert.Equal(HttpStatusCode.Forbidden, (await scoped.PutAsJsonAsync($"/api/v1/staff/{staff.Id}", new StaffInput(staff.Code, staff.FullName, outside.Unit.Id, staff.JobTitle, null, staff.Version))).StatusCode);
    }

    [Fact]
    public async Task TransferCapacityIsCheckedOnConfirmAndCorrectionAndNonPhysicalAssetsStayUnplaced()
    {
        using var admin = await LoginAs();
        var (unit, room, asset) = await SetupAssets(admin);
        var small = await Created<Room>(admin, "rooms", new RoomInput("SM" + Guid.NewGuid().ToString("N"), "Kho một thiết bị", unit.Id, Guid.Empty, Capacity: 1));
        var second = await Created<Asset>(admin, "assets", new AssetInput("A2" + Guid.NewGuid().ToString("N"), "Máy tính thứ hai", "Máy tính", unit.Id, null, 10000000, null, null, "", Guid.Empty));
        var one = await Created<Transfer>(admin, "transfers", new TransferInput(asset.Id, unit.Id, small.Id, "Người nhận", "Bố trí thiết bị đầu", Guid.Empty));
        var two = await Created<Transfer>(admin, "transfers", new TransferInput(second.Id, unit.Id, small.Id, "Người nhận", "Bố trí thiết bị sau", Guid.Empty));
        var results = await Task.WhenAll(admin.PostAsJsonAsync($"/api/v1/transfers/{one.Id}/confirm", new VersionInput(one.Version)), admin.PostAsJsonAsync($"/api/v1/transfers/{two.Id}/confirm", new VersionInput(two.Version)));
        Assert.Single(results, x => x.StatusCode == HttpStatusCode.OK);
        Assert.Single(results, x => x.StatusCode == HttpStatusCode.Conflict);
        var loser = results[0].StatusCode == HttpStatusCode.OK ? two : one;
        var loserAsset = loser.AssetId == asset.Id ? asset : second;
        await Posted<Transfer>(admin, $"transfers/{loser.Id}/cancel", new VersionInput(loser.Version));
        var other = await Created<Transfer>(admin, "transfers", new TransferInput(loserAsset.Id, unit.Id, room.Id, "Người nhận", "Bố trí phòng khác", Guid.Empty));
        other = await Posted<Transfer>(admin, $"transfers/{other.Id}/confirm", new VersionInput(other.Version));
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostAsJsonAsync($"/api/v1/transfers/{other.Id}/correction", new TransferCorrectionInput(unit.Id, small.Id, "Điều chỉnh vào kho đã đầy", other.Version))).StatusCode);
        var software = await Created<Asset>(admin, "assets", new AssetInput("SW" + Guid.NewGuid().ToString("N"), "Bản quyền phần mềm", "Phần mềm", unit.Id, null, 1000000, null, null, "", Guid.Empty, Kind: "software"));
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsJsonAsync("/api/v1/transfers", new TransferInput(software.Id, unit.Id, room.Id, "Người nhận", "Không được bố trí phần mềm vào phòng", Guid.Empty))).StatusCode);
    }
}
