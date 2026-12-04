using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using UniAssets.Api.Auth;
using UniAssets.Application.Operations;

namespace UniAssets.Api.Controllers;
[ApiController, Authorize, Route("api/v1")]
public sealed class RepairsController(IRepairOperations service) : ControllerBase
{
    [HttpPost("tickets/{id:guid}/handover/{stage}"), RequestSizeLimit(6 * 1024 * 1024)]
    public async Task<IActionResult> Handover(Guid id, string stage, [FromForm] IFormFile file, [FromForm] Guid version, CancellationToken ct)
    {
        if (file.Length > 5 * 1024 * 1024)
            return Problem(statusCode: 400, title: "PDF vượt quá 5 MB.");
        using var stream = new MemoryStream();
        await file.CopyToAsync(stream, ct);
        return Ok(await service.RecordHandover(CurrentActor.Get(HttpContext), id, stage, version, stream.ToArray(), ct));
    }

    [HttpGet("tickets/{id:guid}/handover/{stage}"), Authorize(Policy = "permission:tickets.read")]
    public async Task<IActionResult> Document(Guid id, string stage, CancellationToken ct) =>
        File(await service.HandoverDocument(CurrentActor.Get(HttpContext), id, stage, ct), "application/pdf", $"{id}-{stage}.pdf");

    [HttpPost("tickets/{id:guid}/asset-status"), Authorize(Policy = "permission:repairs.update")]
    public async Task<IActionResult> AssetStatus(Guid id, RepairAssetStatusInput input, CancellationToken ct) => Ok(await service.SetAssetStatus(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpPost("tickets/{id:guid}/claim"), Authorize(Policy = "permission:repairs.update")]
    public async Task<IActionResult> Claim(Guid id, VersionInput input, CancellationToken ct) => Ok(await service.ClaimTicket(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpGet("tickets"), Authorize(Policy = "permission:tickets.read")]
    public async Task<IActionResult> Tickets(int page = 1, int pageSize = 20, Guid? assetId = null, CancellationToken ct = default) => Ok(await service.Tickets(CurrentActor.Get(HttpContext), page, pageSize, assetId, ct));
    [HttpPost("tickets"), Authorize(Policy = "permission:tickets.create")]
    public async Task<IActionResult> CreateTicket(TicketInput input, CancellationToken ct) => StatusCode(201, await service.SaveTicket(CurrentActor.Get(HttpContext), null, input, ct));
    [HttpPut("tickets/{id:guid}"), Authorize(Policy = "permission:tickets.update")]
    public async Task<IActionResult> UpdateTicket(Guid id, TicketInput input, CancellationToken ct) => Ok(await service.SaveTicket(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpGet("technicians"), Authorize(Policy = "permission:repairs.assign")]
    public async Task<IActionResult> Technicians([FromQuery] string unitId, CancellationToken ct) => Ok(await service.Technicians(CurrentActor.Get(HttpContext), unitId, ct));
    [HttpPost("tickets/{id:guid}/verify"), Authorize(Policy = "permission:tickets.verify")]
    public async Task<IActionResult> Verify(Guid id, TicketVerifyInput input, CancellationToken ct) => Ok(await service.VerifyTicket(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpPost("tickets/{id:guid}/assign"), Authorize(Policy = "permission:repairs.assign")]
    public async Task<IActionResult> Assign(Guid id, AssignmentInput input, CancellationToken ct) => Ok(await service.AssignTicket(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpPost("tickets/{id:guid}/progress")]
    public async Task<IActionResult> Progress(Guid id, ProgressInput input, CancellationToken ct) => Ok(await service.ProgressTicket(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpDelete("tickets/{id:guid}"), Authorize(Policy = "permission:tickets.delete")]
    public async Task<IActionResult> DeleteTicket(Guid id, Guid version, CancellationToken ct)
    {
        await service.DeleteTicket(CurrentActor.Get(HttpContext), id, version, ct);
        return NoContent();
    }
}
