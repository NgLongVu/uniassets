using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using UniAssets.Api.Auth;
using UniAssets.Application.Operations;

namespace UniAssets.Api.Controllers;

[ApiController, Authorize, Route("api/v1")]
public sealed class OperationsController(IOperations service) : ControllerBase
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
    [HttpPost("units"), Authorize(Policy = "permission:units.create")]
    public async Task<IActionResult> CreateUnit(UnitInput input, CancellationToken ct) => StatusCode(201, await service.SaveUnit(CurrentActor.Get(HttpContext), null, input, ct));
    [HttpPut("units/{id}"), Authorize(Policy = "permission:units.update")]
    public async Task<IActionResult> UpdateUnit(string id, UnitInput input, CancellationToken ct) => Ok(await service.SaveUnit(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpDelete("units/{id}"), Authorize(Policy = "permission:units.delete")]
    public async Task<IActionResult> DeleteUnit(string id, Guid version, CancellationToken ct) { await service.DeleteUnit(CurrentActor.Get(HttpContext), id, version, ct); return NoContent(); }
    [HttpGet("rooms"), Authorize(Policy = "permission:rooms.read")]
    public async Task<IActionResult> Rooms([FromQuery] ReportFilter filter, int page = 1, int pageSize = 20, CancellationToken ct = default) => Ok(await service.Rooms(CurrentActor.Get(HttpContext), filter, page, pageSize, ct));
    [HttpGet("lookups/assets"), Authorize(Policy = "permission:assets.read")]
    public async Task<IActionResult> AssetLookup([FromQuery] ReportFilter filter, Guid? id = null, int page = 1, int pageSize = 20, CancellationToken ct = default)
        => Ok(await service.AssetLookup(CurrentActor.Get(HttpContext), filter, id, page, pageSize, ct));
    [HttpGet("lookups/rooms"), Authorize(Policy = "permission:rooms.read")]
    public async Task<IActionResult> RoomLookup([FromQuery] ReportFilter filter, Guid? id = null, int page = 1, int pageSize = 20, CancellationToken ct = default)
        => Ok(await service.RoomLookup(CurrentActor.Get(HttpContext), filter, id, page, pageSize, ct));
    [HttpPost("rooms"), Authorize(Policy = "permission:rooms.create")]
    public async Task<IActionResult> CreateRoom(RoomInput input, CancellationToken ct) => StatusCode(201, await service.SaveRoom(CurrentActor.Get(HttpContext), null, input, ct));
    [HttpPut("rooms/{id:guid}"), Authorize(Policy = "permission:rooms.update")]
    public async Task<IActionResult> UpdateRoom(Guid id, RoomInput input, CancellationToken ct) => Ok(await service.SaveRoom(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpDelete("rooms/{id:guid}"), Authorize(Policy = "permission:rooms.delete")]
    public async Task<IActionResult> DeleteRoom(Guid id, Guid version, CancellationToken ct) { await service.DeleteRoom(CurrentActor.Get(HttpContext), id, version, ct); return NoContent(); }
    [HttpGet("assets"), Authorize(Policy = "permission:assets.read")]
    public async Task<IActionResult> Assets([FromQuery] ReportFilter filter, int page = 1, int pageSize = 20, CancellationToken ct = default) => Ok(await service.Assets(CurrentActor.Get(HttpContext), filter, page, pageSize, ct));
    [HttpPost("assets"), Authorize(Policy = "permission:assets.create")]
    public async Task<IActionResult> CreateAsset(AssetInput input, CancellationToken ct) => StatusCode(201, await service.SaveAsset(CurrentActor.Get(HttpContext), null, input, ct));
    [HttpPut("assets/{id:guid}"), Authorize(Policy = "permission:assets.update")]
    public async Task<IActionResult> UpdateAsset(Guid id, AssetInput input, CancellationToken ct) => Ok(await service.SaveAsset(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpPost("assets/{id:guid}/status"), Authorize(Policy = "permission:assets.update_status")]
    public async Task<IActionResult> Status(Guid id, StatusInput input, CancellationToken ct) => Ok(await service.AssetStatus(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpDelete("assets/{id:guid}"), Authorize(Policy = "permission:assets.delete")]
    public async Task<IActionResult> DeleteAsset(Guid id, Guid version, CancellationToken ct) { await service.DeleteAsset(CurrentActor.Get(HttpContext), id, version, ct); return NoContent(); }
    [HttpGet("assets/{id:guid}/history"), Authorize(Policy = "permission:assets.read")]
    public async Task<IActionResult> History(Guid id, CancellationToken ct) => Ok(await service.History(CurrentActor.Get(HttpContext), "Asset", id.ToString(), ct));
    [HttpGet("transfers"), Authorize(Policy = "permission:transfers.read")]
    public async Task<IActionResult> Transfers(int page = 1, int pageSize = 20, Guid? assetId = null, CancellationToken ct = default) => Ok(await service.Transfers(CurrentActor.Get(HttpContext), page, pageSize, assetId, ct));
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
    public async Task<IActionResult> DeleteTransfer(Guid id, Guid version, CancellationToken ct) { await service.DeleteTransfer(CurrentActor.Get(HttpContext), id, version, ct); return NoContent(); }
    [HttpGet("tickets"), Authorize(Policy = "permission:tickets.read")]
    public async Task<IActionResult> Tickets(int page = 1, int pageSize = 20, Guid? assetId = null, CancellationToken ct = default) => Ok(await service.Tickets(CurrentActor.Get(HttpContext), page, pageSize, assetId, ct));
    [HttpPost("tickets"), Authorize(Policy = "permission:tickets.create")]
    public async Task<IActionResult> CreateTicket(TicketInput input, CancellationToken ct) => StatusCode(201, await service.SaveTicket(CurrentActor.Get(HttpContext), null, input, ct));
    [HttpPut("tickets/{id:guid}"), Authorize(Policy = "permission:tickets.update")]
    public async Task<IActionResult> UpdateTicket(Guid id, TicketInput input, CancellationToken ct) => Ok(await service.SaveTicket(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpGet("technicians"), Authorize(Policy = "permission:repairs.assign")]
    public async Task<IActionResult> Technicians([FromQuery] string unitId, CancellationToken ct) => Ok(await service.Technicians(CurrentActor.Get(HttpContext), unitId, ct));
    [HttpPost("tickets/{id:guid}/assign"), Authorize(Policy = "permission:repairs.assign")]
    public async Task<IActionResult> Assign(Guid id, AssignmentInput input, CancellationToken ct) => Ok(await service.AssignTicket(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpPost("tickets/{id:guid}/progress")]
    public async Task<IActionResult> Progress(Guid id, ProgressInput input, CancellationToken ct) => Ok(await service.ProgressTicket(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpDelete("tickets/{id:guid}"), Authorize(Policy = "permission:tickets.delete")]
    public async Task<IActionResult> DeleteTicket(Guid id, Guid version, CancellationToken ct) { await service.DeleteTicket(CurrentActor.Get(HttpContext), id, version, ct); return NoContent(); }
    [HttpGet("inventories"), Authorize(Policy = "permission:inventories.read")]
    public async Task<IActionResult> Inventories(int page = 1, int pageSize = 20, CancellationToken ct = default) => Ok(await service.Inventories(CurrentActor.Get(HttpContext), page, pageSize, ct));
    [HttpGet("inventories/{id:guid}"), Authorize(Policy = "permission:inventories.read")]
    public async Task<IActionResult> Inventory(Guid id, CancellationToken ct) => Ok(await service.InventoryDetail(CurrentActor.Get(HttpContext), id, ct));
    [HttpPost("inventories"), Authorize(Policy = "permission:inventories.create")]
    public async Task<IActionResult> CreateInventory(InventoryInput input, CancellationToken ct) => StatusCode(201, await service.SaveInventory(CurrentActor.Get(HttpContext), null, input, ct));
    [HttpPut("inventories/{id:guid}"), Authorize(Policy = "permission:inventories.update")]
    public async Task<IActionResult> UpdateInventory(Guid id, InventoryInput input, CancellationToken ct) => Ok(await service.SaveInventory(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpPost("inventories/{id:guid}/record"), Authorize(Policy = "permission:inventories.record")]
    public async Task<IActionResult> Record(Guid id, InventoryRecordInput input, CancellationToken ct) => Ok(await service.RecordInventory(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpPost("inventories/{id:guid}/sync"), Authorize(Policy = "permission:inventories.update")]
    public async Task<IActionResult> Sync(Guid id, VersionInput input, CancellationToken ct) => Ok(await service.SyncInventory(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpPost("inventories/{id:guid}/finalize"), Authorize(Policy = "permission:inventories.finalize")]
    public async Task<IActionResult> Finalize(Guid id, VersionInput input, CancellationToken ct) => Ok(await service.FinalizeInventory(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpDelete("inventories/{id:guid}"), Authorize(Policy = "permission:inventories.delete")]
    public async Task<IActionResult> DeleteInventory(Guid id, Guid version, CancellationToken ct) { await service.DeleteInventory(CurrentActor.Get(HttpContext), id, version, ct); return NoContent(); }
    [HttpPost("inventory-items/{id:guid}/attachments"), Authorize(Policy = "permission:inventories.record"), RequestSizeLimit(6 * 1024 * 1024)]
    public async Task<IActionResult> Attach(Guid id, [FromForm] IFormFile file, [FromForm] Guid version, CancellationToken ct)
    { if (file.Length > 5 * 1024 * 1024) return Problem(statusCode: 400, title: "Ảnh vượt quá 5 MB."); using var stream = new MemoryStream(); await file.CopyToAsync(stream, ct); return StatusCode(201, new { id = await service.Attach(CurrentActor.Get(HttpContext), id, version, file.ContentType, stream.ToArray(), ct) }); }
    [HttpPost("inventories/{id:guid}/extras"), Authorize(Policy = "permission:inventories.record")]
    public async Task<IActionResult> Extra(Guid id, ExtraInput input, CancellationToken ct) => StatusCode(201, await service.RecordExtra(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpPost("inventories/{id:guid}/extras/{extraId:guid}/resolve"), Authorize(Policy = "permission:inventories.record")]
    public async Task<IActionResult> ResolveExtra(Guid id, Guid extraId, ExtraInput input, CancellationToken ct) => Ok(await service.ResolveExtra(CurrentActor.Get(HttpContext), id, extraId, input, ct));
    [HttpGet("attachments/{id:guid}"), Authorize(Policy = "permission:inventories.read")]
    public async Task<IActionResult> Attachment(Guid id, CancellationToken ct) { var file = await service.Attachment(CurrentActor.Get(HttpContext), id, ct); return File(file.Content, file.ContentType, $"{file.Id}.{(file.ContentType == "image/png" ? "png" : "jpg")}"); }
    [HttpDelete("attachments/{id:guid}"), Authorize(Policy = "permission:inventories.record")]
    public async Task<IActionResult> RemoveAttachment(Guid id, Guid version, CancellationToken ct) { await service.RemoveAttachment(CurrentActor.Get(HttpContext), id, version, ct); return NoContent(); }
    [HttpGet("reports/summary"), Authorize(Policy = "permission:reports.read")]
    public async Task<IActionResult> Summary([FromQuery] ReportFilter filter, CancellationToken ct) => Ok(await service.Summary(CurrentActor.Get(HttpContext), filter, ct));
    [HttpGet("reports/export"), Authorize(Policy = "permission:reports.export")]
    public async Task<IActionResult> Export([FromQuery] ReportFilter filter, CancellationToken ct) => File(await service.Export(CurrentActor.Get(HttpContext), filter, ct), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "UniAssets.xlsx");
}
