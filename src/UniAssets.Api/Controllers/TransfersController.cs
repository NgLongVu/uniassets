using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using UniAssets.Api.Auth;
using UniAssets.Application.Operations;

namespace UniAssets.Api.Controllers;
[ApiController, Authorize, Route("api/v1")]
public sealed class TransfersController(ITransferOperations service) : ControllerBase
{
    [HttpGet("transfers"), Authorize(Policy = "permission:transfers.read")]
    public async Task<IActionResult> Transfers(int page = 1, int pageSize = 20, Guid? assetId = null, bool incoming = false, CancellationToken ct = default) => Ok(await service.Transfers(CurrentActor.Get(HttpContext), page, pageSize, assetId, ct, incoming));
    [HttpGet("lookups/transfer-units"), Authorize(Policy = "permission:transfers.read")]
    public async Task<IActionResult> DestinationUnits(string? fromUnitId = null, CancellationToken ct = default) => Ok(await service.DestinationUnits(CurrentActor.Get(HttpContext), ct, fromUnitId));
    [HttpGet("lookups/transfer-rooms"), Authorize(Policy = "permission:transfers.read")]
    public async Task<IActionResult> DestinationRooms(string? unitId = null, string? search = null, Guid? id = null, string? roomKind = null, string? fromUnitId = null, int page = 1, int pageSize = 20, CancellationToken ct = default) => Ok(await service.DestinationRooms(CurrentActor.Get(HttpContext), unitId, search, id, page, pageSize, ct, roomKind, fromUnitId));
    [HttpPost("transfers"), Authorize(Policy = "permission:transfers.create")]
    public async Task<IActionResult> CreateTransfer(TransferInput input, CancellationToken ct) => StatusCode(201, await service.SaveTransfer(CurrentActor.Get(HttpContext), null, input, ct));
    [HttpPut("transfers/{id:guid}"), Authorize(Policy = "permission:transfers.update")]
    public async Task<IActionResult> UpdateTransfer(Guid id, TransferInput input, CancellationToken ct) => Ok(await service.SaveTransfer(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpPost("transfers/{id:guid}/confirm"), Authorize(Policy = "permission:transfers.confirm")]
    public async Task<IActionResult> Confirm(Guid id, VersionInput input, CancellationToken ct) => Ok(await service.ProcessTransfer(CurrentActor.Get(HttpContext), id, input, true, ct));
    [HttpPost("transfers/{id:guid}/cancel"), Authorize(Policy = "permission:transfers.cancel")]
    public async Task<IActionResult> Cancel(Guid id, VersionInput input, CancellationToken ct) => Ok(await service.ProcessTransfer(CurrentActor.Get(HttpContext), id, input, false, ct));
    [HttpPost("transfers/{id:guid}/correction"), Authorize(Policy = "permission:transfers.confirm")]
    public async Task<IActionResult> CorrectTransfer(Guid id, TransferCorrectionInput input, CancellationToken ct) => Ok(await service.CorrectTransfer(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpDelete("transfers/{id:guid}"), Authorize(Policy = "permission:transfers.delete")]
    public async Task<IActionResult> DeleteTransfer(Guid id, Guid version, CancellationToken ct)
    {
        await service.DeleteTransfer(CurrentActor.Get(HttpContext), id, version, ct);
        return NoContent();
    }
}
