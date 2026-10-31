using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using UniAssets.Api.Auth;
using UniAssets.Application.Operations;

namespace UniAssets.Api.Controllers;
[ApiController, Authorize, Route("api/v1")]
public sealed class AssetsController(IAssetOperations service) : ControllerBase
{
    [HttpGet("lookups/assets"), Authorize(Policy = "permission:assets.read")]
    public async Task<IActionResult> AssetLookup([FromQuery] ReportFilter filter, Guid? id = null, int page = 1, int pageSize = 20, CancellationToken ct = default) => Ok(await service.AssetLookup(CurrentActor.Get(HttpContext), filter, id, page, pageSize, ct));
    [HttpGet("assets"), Authorize(Policy = "permission:assets.read")]
    public async Task<IActionResult> Assets([FromQuery] ReportFilter filter, int page = 1, int pageSize = 20, CancellationToken ct = default) => Ok(await service.Assets(CurrentActor.Get(HttpContext), filter, page, pageSize, ct));
    [HttpPost("assets"), Authorize(Policy = "permission:assets.create")]
    public async Task<IActionResult> CreateAsset(AssetInput input, CancellationToken ct) => StatusCode(201, await service.SaveAsset(CurrentActor.Get(HttpContext), null, input, ct));
    [HttpPut("assets/{id:guid}"), Authorize(Policy = "permission:assets.update")]
    public async Task<IActionResult> UpdateAsset(Guid id, AssetInput input, CancellationToken ct) => Ok(await service.SaveAsset(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpPost("assets/{id:guid}/status"), Authorize(Policy = "permission:assets.update_status")]
    public async Task<IActionResult> Status(Guid id, StatusInput input, CancellationToken ct) => Ok(await service.AssetStatus(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpDelete("assets/{id:guid}"), Authorize(Policy = "permission:assets.delete")]
    public async Task<IActionResult> DeleteAsset(Guid id, Guid version, CancellationToken ct)
    {
        await service.DeleteAsset(CurrentActor.Get(HttpContext), id, version, ct);
        return NoContent();
    }

    [HttpGet("assets/{id:guid}/history"), Authorize(Policy = "permission:assets.read")]
    public async Task<IActionResult> History(Guid id, CancellationToken ct) => Ok(await service.History(CurrentActor.Get(HttpContext), "Asset", id.ToString(), ct));
}
