namespace UniAssets.Domain.Operations;

public abstract class VersionedEntity
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid Version { get; set; } = Guid.NewGuid();
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}
public sealed class Building : VersionedEntity
{
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string UnitId { get; set; } = "";
    public string Address { get; set; } = "";
}
public sealed class StaffMember : VersionedEntity
{
    public string Code { get; set; } = "";
    public string FullName { get; set; } = "";
    public string UnitId { get; set; } = "";
    public string JobTitle { get; set; } = "";
    public string? UserId { get; set; }
}
public sealed class Room : VersionedEntity
{
    public Guid? BuildingId { get; set; }
    public Guid? ResponsibleStaffId { get; set; }
    public string Kind { get; set; } = "classroom";
    public int Capacity { get; set; } = 150;

    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string UnitId { get; set; } = "";
}
public sealed class Asset : VersionedEntity
{
    public string Kind { get; set; } = "equipment";
    public string Code { get; set; } = "";
    public string Name { get; set; } = "";
    public string Category { get; set; } = "";
    public string UnitId { get; set; } = "";
    public Guid? RoomId { get; set; }
    public string Status { get; set; } = "good";
    public decimal Price { get; set; }
    public DateOnly? Bought { get; set; }
    public DateOnly? ReceivedOn { get; set; }
    public string? SerialNumber { get; set; }
    public string? ReceiptReference { get; set; }
    public DateOnly? Warranty { get; set; }
    public string Note { get; set; } = "";
}
public sealed class Transfer : VersionedEntity
{
    public Guid AssetId { get; set; }
    public string FromUnitId { get; set; } = "";
    public Guid? FromRoomId { get; set; }
    public string ToUnitId { get; set; } = "";
    public Guid? ToRoomId { get; set; }
    public string Receiver { get; set; } = "";
    public string Reason { get; set; } = "";
    public string Status { get; set; } = "pending";
    public string CreatorId { get; set; } = "";
    public string? ProcessedBy { get; set; }
    public DateTimeOffset? ProcessedAt { get; set; }
}
public sealed class RepairTicket : VersionedEntity, IReviewedOperation
{
    public WorkflowReview Review { get; set; } = new();
    public string UnitId { get; set; } = "";
    public Guid? AssetId { get; set; }
    public Guid? RoomId { get; set; }
    public string Description { get; set; } = "";
    public string CreatorId { get; set; } = "";
    public string? TechnicianId { get; set; }
    public string Status { get; set; } = "new";
    public decimal Cost { get; set; }
    public string Result { get; set; } = "";
    public bool RequiresHandover { get; set; }
    public string? SentBy { get; set; }
    public DateTimeOffset? SentAt { get; set; }
    public string? ReturnedTo { get; set; }
    public DateTimeOffset? ReturnedAt { get; set; }
    public string? RepairOutcome { get; set; }
    // Đơn vị sử dụng xác nhận báo hỏng của giảng viên trước khi phân công; báo bởi cán bộ đơn vị thì xác nhận ngay.
    public DateTimeOffset? VerifiedAt { get; set; }
    public string? VerifiedBy { get; set; }
}
public sealed class RepairDocument
{
    public Guid TicketId { get; set; }
    public string Stage { get; set; } = "";
    public byte[] Content { get; set; } = [];
}
public sealed class Inventory : VersionedEntity, IReviewedOperation
{
    public WorkflowReview Review { get; set; } = new();
    public string[] UnitIds { get; set; } = [];
    public string Name { get; set; } = "";
    public Guid RoomId { get; set; }
    public string UnitId { get; set; } = "";
    public string Status { get; set; } = "open";
    public string CreatorId { get; set; } = "";
    public string? FinalizedBy { get; set; }
    public DateTimeOffset? FinalizedAt { get; set; }
}
public sealed class InventoryItem
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid InventoryId { get; set; }
    public Guid AssetId { get; set; }
    public string UnitId { get; set; } = "";
    public string Name { get; set; } = "";
    public string ExpectedStatus { get; set; } = "";
    public Guid ExpectedVersion { get; set; }
    public bool IsActive { get; set; } = true;
    public string? Result { get; set; }
    public string? ActualStatus { get; set; }
    public Guid? ObservedRoomId { get; set; }
    public string Note { get; set; } = "";
}
public sealed class InventoryAttachment
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ItemId { get; set; }
    public string ContentType { get; set; } = "";
    public byte[] Content { get; set; } = [];
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class InventoryExtra
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid InventoryId { get; set; }
    public string Description { get; set; } = "";
    public bool Resolved { get; set; }
    public string Resolution { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
