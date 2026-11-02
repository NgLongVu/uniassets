namespace UniAssets.Domain.Operations;

public sealed class CashflowEntry : VersionedEntity
{
    public DateOnly OccurredOn { get; set; }
    public string Direction { get; set; } = "expense";
    public string Category { get; set; } = "other";
    public string UnitId { get; set; } = "";
    public Guid? RoomId { get; set; }
    public decimal Amount { get; set; }
    public string DocumentNumber { get; set; } = "";
    public string Description { get; set; } = "";
    public string Reference { get; set; } = "";
    public string Counterparty { get; set; } = "";
    public string CreatorId { get; set; } = "";
    public string RequestHash { get; set; } = "";
    public bool Cancelled { get; set; }
    public string CancellationReason { get; set; } = "";
    public string? CancelledBy { get; set; }
    public DateTimeOffset? CancelledAt { get; set; }
}
