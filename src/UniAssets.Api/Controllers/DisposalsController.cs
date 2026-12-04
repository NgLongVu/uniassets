using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using UniAssets.Api.Auth;
using UniAssets.Application.Operations;

namespace UniAssets.Api.Controllers;

[ApiController, Authorize, Route("api/v1/disposals")]
public sealed class DisposalsController(IDisposalOperations service) : ControllerBase
{
    [HttpGet, Authorize(Policy = "permission:disposals.read")]
    public async Task<IActionResult> List(int page = 1, int pageSize = 20, CancellationToken ct = default) => Ok(await service.List(CurrentActor.Get(HttpContext), page, pageSize, ct));
    [HttpPost, Authorize(Policy = "permission:disposals.create")]
    public async Task<IActionResult> Create(DisposalInput input, CancellationToken ct) => StatusCode(201, await service.Create(CurrentActor.Get(HttpContext), input, ct));
    [HttpPost("{id:guid}/complete"), Authorize(Policy = "permission:disposals.confirm")]
    public async Task<IActionResult> Complete(Guid id, DisposalCompletion input, CancellationToken ct) => Ok(await service.Complete(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpPost("{id:guid}/cancel"), Authorize(Policy = "permission:disposals.cancel")]
    public async Task<IActionResult> Cancel(Guid id, VersionInput input, CancellationToken ct) => Ok(await service.Cancel(CurrentActor.Get(HttpContext), id, input, ct));
}
