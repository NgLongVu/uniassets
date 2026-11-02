using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using UniAssets.Api.Auth;
using UniAssets.Application.Operations;

namespace UniAssets.Api.Controllers;

[ApiController, Authorize, Route("api/v1/reports/cashflow")]
public sealed class CashflowController(ICashflowOperations service) : ControllerBase
{
    [HttpGet, Authorize(Policy = "permission:reports.read")]
    public async Task<IActionResult> Report([FromQuery] CashflowFilter filter, int page = 1, int pageSize = 20, CancellationToken ct = default) =>
        Ok(await service.Report(CurrentActor.Get(HttpContext), filter, page, pageSize, ct));
    [HttpGet("export"), Authorize(Policy = "permission:reports.export")]
    public async Task<IActionResult> Export([FromQuery] CashflowFilter filter, CancellationToken ct) =>
        File(await service.Export(CurrentActor.Get(HttpContext), filter, ct), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "ThuChi.xlsx");
    [HttpPost, Authorize(Policy = "permission:finance.record")]
    public async Task<IActionResult> Record(CashflowInput input, CancellationToken ct) =>
        StatusCode(201, await service.Record(CurrentActor.Get(HttpContext), input, ct));
    [HttpPost("{id:guid}/cancel"), Authorize(Policy = "permission:finance.cancel")]
    public async Task<IActionResult> Cancel(Guid id, CashflowCancellation input, CancellationToken ct) =>
        Ok(await service.Cancel(CurrentActor.Get(HttpContext), id, input, ct));
}
