using System.ComponentModel.DataAnnotations;
using UniAssets.Application.Authorization;

namespace UniAssets.Application.Operations;

public sealed record WorkflowReviewInput(Guid Version, bool Approve, [MaxLength(2000)] string? Reason);
public sealed record WorkflowResubmitInput(Guid Version, [Required, StringLength(2000, MinimumLength = 5)] string Revision);
public interface IWorkflowOperations
{
    Task<object> Review(CurrentAccess actor, string kind, Guid id, WorkflowReviewInput input, CancellationToken ct);
    Task<object> Resubmit(CurrentAccess actor, string kind, Guid id, WorkflowResubmitInput input, CancellationToken ct);
}
