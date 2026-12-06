namespace UniAssets.Domain.Operations;

public sealed class AssetDisposal : VersionedEntity, IReviewedOperation
{
    public WorkflowReview Review { get; set; } = new();
    public Guid AssetId { get; set; }
    public string UnitId { get; set; } = "";
    public Guid ExpectedAssetVersion { get; set; }
    public string Reason { get; set; } = "";
    public string DecisionNumber { get; set; } = "";
    public string? ContractNumber { get; set; }
    public string? InspectionResult { get; set; }
    public string? InspectedStatus { get; set; }
    public DateTimeOffset? InspectedAt { get; set; }
    public decimal Proceeds { get; set; }
    public string Status { get; set; } = "pending";
    public string RequestedBy { get; set; } = "";
    public string? ProcessedBy { get; set; }
    public DateTimeOffset? ProcessedAt { get; set; }
}
