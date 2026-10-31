using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using UniAssets.Api.Auth;
using UniAssets.Application.Operations;

namespace UniAssets.Api.Controllers;

[ApiController, Authorize, Route("api/v1")]
public sealed class ReportsController(IReportOperations service) : ControllerBase
{
    [HttpGet("reports/summary"), Authorize(Policy = "permission:reports.read")]
    public async Task<IActionResult> Summary([FromQuery] ReportFilter filter, CancellationToken ct) => Ok(await service.Summary(CurrentActor.Get(HttpContext), filter, ct));
    [HttpGet("reports/export"), Authorize(Policy = "permission:reports.export")]
    public async Task<IActionResult> Export([FromQuery] ReportFilter filter, CancellationToken ct) => File(await service.Export(CurrentActor.Get(HttpContext), filter, ct), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "UniAssets.xlsx");
}
