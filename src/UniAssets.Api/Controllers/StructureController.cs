using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using UniAssets.Api.Auth;
using UniAssets.Application.Operations;

namespace UniAssets.Api.Controllers;
[ApiController, Authorize, Route("api/v1")]
public sealed class StructureController(IStructureOperations service) : ControllerBase
{
    [HttpPost("units"), Authorize(Policy = "permission:units.create")]
    public async Task<IActionResult> CreateUnit(UnitInput input, CancellationToken ct) => StatusCode(201, await service.SaveUnit(CurrentActor.Get(HttpContext), null, input, ct));
    [HttpPut("units/{id}"), Authorize(Policy = "permission:units.update")]
    public async Task<IActionResult> UpdateUnit(string id, UnitInput input, CancellationToken ct) => Ok(await service.SaveUnit(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpDelete("units/{id}"), Authorize(Policy = "permission:units.delete")]
    public async Task<IActionResult> DeleteUnit(string id, Guid version, CancellationToken ct)
    {
        await service.DeleteUnit(CurrentActor.Get(HttpContext), id, version, ct);
        return NoContent();
    }

    [HttpGet("rooms"), Authorize(Policy = "permission:rooms.read")]
    public async Task<IActionResult> Rooms([FromQuery] ReportFilter filter, int page = 1, int pageSize = 20, CancellationToken ct = default) => Ok(await service.Rooms(CurrentActor.Get(HttpContext), filter, page, pageSize, ct));
    [HttpGet("lookups/rooms"), Authorize(Policy = "permission:rooms.read")]
    public async Task<IActionResult> RoomLookup([FromQuery] ReportFilter filter, Guid? id = null, int page = 1, int pageSize = 20, CancellationToken ct = default) => Ok(await service.RoomLookup(CurrentActor.Get(HttpContext), filter, id, page, pageSize, ct));
    [HttpPost("rooms"), Authorize(Policy = "permission:rooms.create")]
    public async Task<IActionResult> CreateRoom(RoomInput input, CancellationToken ct) => StatusCode(201, await service.SaveRoom(CurrentActor.Get(HttpContext), null, input, ct));
    [HttpPut("rooms/{id:guid}"), Authorize(Policy = "permission:rooms.update")]
    public async Task<IActionResult> UpdateRoom(Guid id, RoomInput input, CancellationToken ct) => Ok(await service.SaveRoom(CurrentActor.Get(HttpContext), id, input, ct));
    [HttpDelete("rooms/{id:guid}"), Authorize(Policy = "permission:rooms.delete")]
    public async Task<IActionResult> DeleteRoom(Guid id, Guid version, CancellationToken ct)
    {
        await service.DeleteRoom(CurrentActor.Get(HttpContext), id, version, ct);
        return NoContent();
    }
}
