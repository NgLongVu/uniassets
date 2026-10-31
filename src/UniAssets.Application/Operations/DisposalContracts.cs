using System.ComponentModel.DataAnnotations;
using UniAssets.Application.Authorization;
using UniAssets.Domain.Operations;

namespace UniAssets.Application.Operations;

public sealed record DisposalInput(Guid AssetId, Guid AssetVersion, [Required, StringLength(2000, MinimumLength = 5)] string Reason);
public sealed record DisposalCompletion(Guid Version, [Required, StringLength(100, MinimumLength = 2)] string DecisionNumber,
    [Range(typeof(decimal), "0", "9999999999999999.99")] decimal Proceeds);
public sealed record DisposalRow(Guid Id, Guid Version, Guid AssetId, string AssetCode, string AssetName, string UnitId,
    string Reason, string Status, string DecisionNumber, decimal Proceeds, string RequestedByName, string? ProcessedByName,
    DateTimeOffset CreatedAt, DateTimeOffset? ProcessedAt);
public interface IDisposalOperations
{
    Task<PageResult<DisposalRow>> List(CurrentAccess actor, int page, int size, CancellationToken ct);
    Task<AssetDisposal> Create(CurrentAccess actor, DisposalInput input, CancellationToken ct);
    Task<AssetDisposal> Complete(CurrentAccess actor, Guid id, DisposalCompletion input, CancellationToken ct);
    Task<AssetDisposal> Cancel(CurrentAccess actor, Guid id, VersionInput input, CancellationToken ct);
}
