namespace UniAssets.Domain.Operations;

public sealed class AssetDisposal : VersionedEntity
{
    public Guid AssetId { get; set; }
    public string UnitId { get; set; } = "";
    public Guid ExpectedAssetVersion { get; set; }
    public string Reason { get; set; } = "";
    public string DecisionNumber { get; set; } = "";
    public decimal Proceeds { get; set; }
    public string Status { get; set; } = "pending";
    public string RequestedBy { get; set; } = "";
    public string? ProcessedBy { get; set; }
    public DateTimeOffset? ProcessedAt { get; set; }
}
