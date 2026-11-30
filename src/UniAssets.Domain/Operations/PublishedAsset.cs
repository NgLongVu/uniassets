namespace UniAssets.Domain.Operations;

// A row in a third-party publication, which may describe a lot rather than one asset.
// Raw values deliberately do not become accounting amounts or operational asset states.
public sealed class PublishedAsset
{
    public Guid Id { get; set; }
    public string UnitId { get; set; } = "";
    public string SourceUrl { get; set; } = "";
    public string SourceSha256 { get; set; } = "";
    public string Organization { get; set; } = "";
    public int ReportYear { get; set; }
    public int SourcePage { get; set; }
    public int Ordinal { get; set; }
    public string SourceRow { get; set; } = "";
    public string Section { get; set; } = "";
    public string Name { get; set; } = "";
    public string QuantityRaw { get; set; } = "";
    public string AreaRaw { get; set; } = "";
    public string OriginalValueRaw { get; set; } = "";
    public string RemainingValueRaw { get; set; } = "";
    public string UsedCorrectPurposeRaw { get; set; } = "";
    public string UsedWrongPurposeRaw { get; set; } = "";
    public string UnusedRaw { get; set; } = "";
    public string BrokenRaw { get; set; } = "";
    public string NoteRaw { get; set; } = "";
    public DateTimeOffset ImportedAt { get; set; }
}
