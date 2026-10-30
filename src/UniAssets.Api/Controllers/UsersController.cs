using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using UniAssets.Api.Auth;
using UniAssets.Application.Authorization;

namespace UniAssets.Api.Controllers;

[ApiController, Route("api/v1/users"), Authorize]
public sealed class UsersController(IUserAdministration users) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List(string? search, int page = 1, int pageSize = 20, CancellationToken ct = default) => Ok(await users.ListAsync(CurrentActor.Get(HttpContext), search, page, pageSize, ct));
    [HttpPost]
    public async Task<IActionResult> Create(UserCreateInput input, CancellationToken ct) => StatusCode(201, await users.CreateAsync(CurrentActor.Get(HttpContext), input, ct));
    [HttpPut("{id}/profile")]
    public async Task<IActionResult> Profile(string id, UserProfileInput input, CancellationToken ct) => Ok(await users.ProfileAsync(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpPut("{id}/active")]
    public async Task<IActionResult> Active(string id, UserActiveInput input, CancellationToken ct) => Ok(await users.ActiveAsync(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpPut("{id}/password")]
    public async Task<IActionResult> Password(string id, UserPasswordInput input, CancellationToken ct) { await users.PasswordAsync(CurrentActor.Get(HttpContext), id, input, ct); return NoContent(); }
    [HttpPut("{id}/grants")]
    public async Task<IActionResult> Grants(string id, UserGrantsInput input, CancellationToken ct) => Ok(await users.GrantsAsync(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpDelete("{id}")]
    public async Task<IActionResult> Delete(string id, [FromQuery] string version, CancellationToken ct) { await users.DeleteAsync(CurrentActor.Get(HttpContext), id, version, ct); return NoContent(); }
}

[ApiController, Route("api/v1/roles"), Authorize]
public sealed class RolesController(IUserAdministration users) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List(CancellationToken ct) => Ok(await users.RolesAsync(CurrentActor.Get(HttpContext), ct));
    [HttpPut("{code}/permissions")]
    public async Task<IActionResult> Permissions(string code, RolePermissionsInput input, CancellationToken ct) => Ok(await users.PermissionsAsync(CurrentActor.Get(HttpContext), code, input, ct));
}
