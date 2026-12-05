namespace UniAssets.Domain.Operations;

// One verified physical asset, potentially split from a source row describing a lot.
public sealed class PublishedAssetIntake
{
    public Guid Id { get; set; }
    public Guid PublishedAssetId { get; set; }
    public Guid AssetId { get; set; }
    public string ReviewedBy { get; set; } = "";
    public string ReviewNote { get; set; } = "";
    public string RequestHash { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
