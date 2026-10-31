using System.Net;
using System.Net.Http.Json;
using UniAssets.Application;
using UniAssets.Application.Authorization;
using UniAssets.Domain.Authorization;

namespace UniAssets.IntegrationTests;

public sealed partial class AuthenticationTests
{
    private async Task<HttpClient> LoginAs(string role = "admin")
    {
        var user = await fixture.CreateUserAsync(role, null, ScopeType.All);
        var client = fixture.Client(); var tokens = await fixture.LoginAsync(client, user.Email, user.Password);
        OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!); return client;
    }
    private static UserCreateInput NewUser() => new($"{Guid.NewGuid():N}@example.invalid", "Tài khoản nghiệp vụ", "Ab!" + Guid.NewGuid().ToString("N"));
    [Theory]
    [InlineData(int.MaxValue, 100, 100000, 100)]
    [InlineData(int.MinValue, int.MinValue, 1, 1)]
    [InlineData(1, int.MaxValue, 1, 100)]
    public async Task UserPaginationBoundsCannotOverflow(int requestedPage, int requestedSize, int expectedPage, int expectedSize)
    {
        using var admin = await LoginAs();
        var result = (await admin.GetFromJsonAsync<PageResult<UserView>>($"/api/v1/users?page={requestedPage}&pageSize={requestedSize}"))!;
        Assert.Equal(expectedPage, result.Page); Assert.Equal(expectedSize, result.PageSize);
        if (expectedPage == 100000) Assert.Empty(result.Items);
    }

    [Fact]
    public async Task UserCrudPersistsIdentityGrantsAndRejectsStaleVersion()
    {
        using var admin = await LoginAs(); var input = NewUser();
        var created = await admin.PostAsJsonAsync("/api/v1/users", input);
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var user = (await created.Content.ReadFromJsonAsync<UserView>())!;
        var assigned = await admin.PutAsJsonAsync($"/api/v1/users/{user.Id}/grants", new UserGrantsInput([new("faculty", "TRUONG", ScopeType.Self)], user.Version));
        Assert.Equal(HttpStatusCode.OK, assigned.StatusCode);
        var current = (await assigned.Content.ReadFromJsonAsync<UserView>())!;
        Assert.NotEqual(user.Version, current.Version);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PutAsJsonAsync($"/api/v1/users/{user.Id}/profile", new UserProfileInput("Tên cũ", user.Version))).StatusCode);
        var page = (await admin.GetFromJsonAsync<PageResult<UserView>>("/api/v1/users?search=" + Uri.EscapeDataString(input.Email)))!;
        Assert.Single(page.Items); Assert.Single(page.Items[0].Grants);
        using var saved = fixture.Client(); var tokens = await fixture.LoginAsync(saved, input.Email, input.Password);
        OidcFixture.Bearer(saved, tokens.GetProperty("access_token").GetString()!);
        Assert.Equal(HttpStatusCode.OK, (await saved.GetAsync("/api/v1/units")).StatusCode);
        var disabled = await admin.PutAsJsonAsync($"/api/v1/users/{user.Id}/active", new UserActiveInput(false, current.Version));
        Assert.Equal(HttpStatusCode.OK, disabled.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await saved.GetAsync("/api/v1/auth/me")).StatusCode);
    }
    [Fact]
    public async Task ManagerCannotChangeAdminSecurityOrAssignOwnRoles()
    {
        using var admin = await LoginAs(); using var manager = await LoginAs("manager");
        var admins = (await admin.GetFromJsonAsync<PageResult<UserView>>("/api/v1/users?pageSize=100"))!;
        var target = admins.Items.First(x => x.Grants.Any(g => g.RoleCode == "admin"));
        Assert.Equal(HttpStatusCode.Forbidden, (await manager.PutAsJsonAsync($"/api/v1/users/{target.Id}/active", new UserActiveInput(false, target.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await manager.PutAsJsonAsync($"/api/v1/users/{target.Id}/password", new UserPasswordInput("New-password123!", target.Version))).StatusCode);
        var me = (await manager.GetFromJsonAsync<CurrentAccess>("/api/v1/auth/me"))!;
        var own = (await manager.GetFromJsonAsync<PageResult<UserView>>("/api/v1/users?search=" + Uri.EscapeDataString(me.Email)))!.Items.Single();
        Assert.Equal(HttpStatusCode.Forbidden, (await manager.PutAsJsonAsync($"/api/v1/users/{own.Id}/grants", new UserGrantsInput([new("admin", null, ScopeType.All)], own.Version))).StatusCode);
    }
    [Fact]
    public async Task ResetPasswordRevokesOldSessionAndUsesIdentityValidation()
    {
        using var admin = await LoginAs(); var input = NewUser();
        var user = (await (await admin.PostAsJsonAsync("/api/v1/users", input)).Content.ReadFromJsonAsync<UserView>())!;
        using var client = fixture.Client(); var tokens = await fixture.LoginAsync(client, input.Email, input.Password);
        OidcFixture.Bearer(client, tokens.GetProperty("access_token").GetString()!);
        var newPassword = "New!" + Guid.NewGuid().ToString("N");
        Assert.Equal(HttpStatusCode.NoContent, (await admin.PutAsJsonAsync($"/api/v1/users/{user.Id}/password", new UserPasswordInput(newPassword, user.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/auth/me")).StatusCode);
        using var next = fixture.Client(); Assert.True((await fixture.LoginAsync(next, input.Email, newPassword)).TryGetProperty("access_token", out _));
    }
    [Fact]
    public async Task UsersRejectMalformedGrantAndDoNotReturnPasswordHashes()
    {
        using var admin = await LoginAs(); var input = NewUser();
        var created = await admin.PostAsJsonAsync("/api/v1/users", input); var text = await created.Content.ReadAsStringAsync();
        Assert.DoesNotContain("password", text, StringComparison.OrdinalIgnoreCase); Assert.DoesNotContain("securityStamp", text, StringComparison.OrdinalIgnoreCase);
        var user = (await created.Content.ReadFromJsonAsync<UserView>())!;
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync($"/api/v1/users/{user.Id}/grants", new UserGrantsInput([new("admin", "TRUONG", ScopeType.Self)], user.Version))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutAsJsonAsync("/api/v1/roles/faculty/permissions", new RolePermissionsInput(["users.assign_role"]))).StatusCode);
        using var faculty = await LoginAs("faculty");
        Assert.Equal(HttpStatusCode.Forbidden, (await faculty.GetAsync("/api/v1/users")).StatusCode);
    }
}
