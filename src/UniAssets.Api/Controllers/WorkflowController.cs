using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using UniAssets.Api.Auth;
using UniAssets.Application.Operations;

namespace UniAssets.Api.Controllers;
[ApiController, Authorize, Route("api/v1/workflows/{kind}/{id:guid}")]
public sealed class WorkflowController(IWorkflowOperations service) : ControllerBase
{
    [HttpPost("review")]
    public async Task<IActionResult> Review(string kind, Guid id, WorkflowReviewInput input, CancellationToken ct) =>
        Ok(await service.Review(CurrentActor.Get(HttpContext), kind, id, input, ct));
    [HttpPost("resubmit")]
    public async Task<IActionResult> Resubmit(string kind, Guid id, WorkflowResubmitInput input, CancellationToken ct) =>
        Ok(await service.Resubmit(CurrentActor.Get(HttpContext), kind, id, input, ct));
}
