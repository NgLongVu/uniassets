using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using UniAssets.Api.Auth;
using UniAssets.Application.Operations;

namespace UniAssets.Api.Controllers;

[ApiController, Authorize, Route("api/v1")]
public sealed class PublicationsController(IPublicationOperations service) : ControllerBase
{
    [HttpGet("published-assets"), Authorize(Policy = "permission:assets.read")]
    public async Task<IActionResult> PublishedAssets([System.ComponentModel.DataAnnotations.MaxLength(150)] string? search = null, int page = 1, int pageSize = 20, CancellationToken ct = default)
        => Ok(await service.PublishedAssets(CurrentActor.Get(HttpContext), search, page, pageSize, ct));
    [HttpGet("published-assets/{id:guid}"), Authorize(Policy = "permission:assets.read")]
    public async Task<IActionResult> PublishedAsset(Guid id, CancellationToken ct)
        => Ok(await service.PublishedAsset(CurrentActor.Get(HttpContext), id, ct));
    [HttpPost("published-assets/{id:guid}/intakes"), Authorize(Policy = "permission:assets.create")]
    public async Task<IActionResult> IntakePublication(Guid id, IntakeInput input, CancellationToken ct)
    { var result = await service.IntakePublication(CurrentActor.Get(HttpContext), id, input, ct); return StatusCode(result.AlreadyCreated ? 200 : 201, result); }
    [HttpGet("published-assets/{id:guid}/intakes"), Authorize(Policy = "permission:assets.read")]
    public async Task<IActionResult> PublicationIntakes(Guid id, CancellationToken ct)
        => Ok(await service.PublicationIntakes(CurrentActor.Get(HttpContext), id, ct));
}
