using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using UniAssets.Api.Auth;
using UniAssets.Application.Operations;

namespace UniAssets.Api.Controllers;
[ApiController, Authorize, Route("api/v1")]
public sealed class InventoriesController(IInventoryOperations service) : ControllerBase
{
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
    public async Task<IActionResult> DeleteInventory(Guid id, Guid version, CancellationToken ct)
    {
        await service.DeleteInventory(CurrentActor.Get(HttpContext), id, version, ct);
        return NoContent();
    }

    [HttpPost("inventory-items/{id:guid}/attachments"), Authorize(Policy = "permission:inventories.record"), RequestSizeLimit(6 * 1024 * 1024)]
    public async Task<IActionResult> Attach(Guid id, [FromForm] IFormFile file, [FromForm] Guid version, CancellationToken ct)
    {
        if (file.Length > 5 * 1024 * 1024)
            return Problem(statusCode: 400, title: "Ảnh vượt quá 5 MB.");
        using var stream = new MemoryStream();
        await file.CopyToAsync(stream, ct);
        return StatusCode(201, new { id = await service.Attach(CurrentActor.Get(HttpContext), id, version, file.ContentType, stream.ToArray(), ct) });
    }

    [HttpPost("inventories/{id:guid}/extras"), Authorize(Policy = "permission:inventories.record")]
    public async Task<IActionResult> Extra(Guid id, ExtraInput input, CancellationToken ct) => StatusCode(201, await service.RecordExtra(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpPost("inventories/{id:guid}/extras/{extraId:guid}/resolve"), Authorize(Policy = "permission:inventories.record")]
    public async Task<IActionResult> ResolveExtra(Guid id, Guid extraId, ExtraInput input, CancellationToken ct) => Ok(await service.ResolveExtra(CurrentActor.Get(HttpContext), id, extraId, input, ct));
    [HttpGet("attachments/{id:guid}"), Authorize(Policy = "permission:inventories.read")]
    public async Task<IActionResult> Attachment(Guid id, CancellationToken ct)
    {
        var file = await service.Attachment(CurrentActor.Get(HttpContext), id, ct);
        return File(file.Content, file.ContentType, $"{file.Id}.{(file.ContentType == "image/png" ? "png" : "jpg")}");
    }

    [HttpDelete("attachments/{id:guid}"), Authorize(Policy = "permission:inventories.record")]
    public async Task<IActionResult> RemoveAttachment(Guid id, Guid version, CancellationToken ct)
    {
        await service.RemoveAttachment(CurrentActor.Get(HttpContext), id, version, ct);
        return NoContent();
    }
}
