using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using UniAssets.Api.Auth;
using UniAssets.Infrastructure.Caching;

namespace UniAssets.Api.Controllers;

[ApiController, Authorize(Policy = "permission:roles.manage"), Route("api/v1/cache")]
public sealed class CacheController(RedisReadCache cache) : ControllerBase
{
    [HttpGet("status")]
    public IActionResult Status()
    {
        if (!CurrentActor.Get(HttpContext).Permissions.Any(p => p.Permission == "roles.manage" && p.AllUnits)) return Forbid();
        return Ok(cache.Status);
    }
}
