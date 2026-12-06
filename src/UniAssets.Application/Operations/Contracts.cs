using System.ComponentModel.DataAnnotations;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;

namespace UniAssets.Application.Operations;

public sealed record UnitInput([Required, StringLength(80, MinimumLength = 1)] string Id, [Required, StringLength(200, MinimumLength = 2)] string Name,
    [Required, MaxLength(30)] string Type, string? ParentId, Guid Version);
public sealed record RoomInput([Required, MaxLength(80)] string Code, [Required, StringLength(200, MinimumLength = 2)] string Name, [Required] string UnitId, Guid Version, Guid? BuildingId = null, Guid? ResponsibleStaffId = null, string Kind = "classroom", int Capacity = 150);
public sealed record AssetInput([Required, MaxLength(80)] string Code, [Required, StringLength(200, MinimumLength = 2)] string Name,
    [Required, MaxLength(100)] string Category, [Required] string UnitId, Guid? RoomId, [Range(typeof(decimal), "0", "9999999999999999.99")] decimal Price,
    DateOnly? Bought, DateOnly? Warranty, [MaxLength(2000)] string Note, Guid Version, string Kind = "equipment",
    DateOnly? ReceivedOn = null, [MaxLength(150)] string? SerialNumber = null, [MaxLength(200)] string? ReceiptReference = null);
public sealed record IntakeInput(Guid RequestId, [Required] AssetInput Asset, [Required] string Status,
    [Required, StringLength(2000, MinimumLength = 5)] string ReviewNote, bool ConfirmedIndividual);
public sealed record IntakeResult(Guid AssetId, string Code, bool AlreadyCreated);
public sealed record IntakeView(Guid AssetId, string Code, string Name, string ReviewNote, DateTimeOffset CreatedAt);
public sealed record StatusInput([Required] string Status, [Required, StringLength(2000, MinimumLength = 3)] string Reason, Guid Version);
public sealed record VersionInput(Guid Version);
public sealed record TransferCorrectionInput([Required] string ToUnitId, Guid? ToRoomId, [Required, StringLength(2000, MinimumLength = 5)] string Reason, Guid Version);
public sealed record TransferInput(Guid AssetId, [Required] string ToUnitId, Guid? ToRoomId,
    [Required, StringLength(150, MinimumLength = 2)] string Receiver, [Required, StringLength(2000, MinimumLength = 3)] string Reason, Guid Version);
public sealed record TicketInput(Guid? AssetId, Guid? RoomId, [Required, StringLength(2000, MinimumLength = 5)] string Description, Guid Version);
public sealed record AssignmentInput([Required] string TechnicianId, Guid Version);
public sealed record ProgressInput([Required] string Status, [MaxLength(2000)] string Result, [Range(typeof(decimal), "0", "9999999999999999.99")] decimal Cost, Guid Version);
public sealed record RepairAssetStatusInput([Required] string Status, [Required, StringLength(2000, MinimumLength = 5)] string Reason, Guid TicketVersion, Guid AssetVersion, [Range(typeof(decimal), "0", "9999999999999999.99")] decimal? Cost = null);
public sealed record InventoryInput([Required, StringLength(200, MinimumLength = 2)] string Name, Guid RoomId, [Required] string UnitId, Guid Version);
public sealed record ItemInput(Guid Id, string? Result, string? ActualStatus, Guid? ObservedRoomId, [MaxLength(2000)] string Note);
public sealed record InventoryRecordInput(Guid Version, [Required, MaxLength(1000)] ItemInput[] Items);
public sealed record ItemView(Guid Id, Guid AssetId, string UnitId, string Name, string ExpectedStatus, bool IsActive, string? Result, string? ActualStatus, Guid? ObservedRoomId, string Note, Guid[] Attachments, string? ObservedRoomName = null, string? AssetCode = null, decimal Price = 0);
public sealed record InventoryDetail(Inventory Header, ItemView[] Items, InventoryExtra[] Extras, string? RoomName = null, string? CreatorName = null, string? FinalizedByName = null);
public sealed record ExtraInput(Guid Version, [Required, StringLength(2000, MinimumLength = 5)] string Description);
public sealed record ReportFilter(string? UnitId = null, [MaxLength(150)] string? Search = null, string? Status = null, Guid? RoomId = null, bool IncludeDescendants = false);
public sealed record ReportSummary(int Assets, decimal AssetValue, int Broken, int Repair, int Retired, int OpenTickets, decimal EstimatedRepairCost, decimal ConfirmedRepairCost, int PendingTransfers, int OpenInventories, int Liquidated = 0, int Good = 0, int Unverified = 0);

// Read models include only names needed to identify an already-authorized operation.
public sealed record TicketRow(Guid Id, Guid Version, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt,
    string UnitId, Guid? AssetId, Guid? RoomId, string Description, string CreatorId, string? TechnicianId,
    string Status, decimal Cost, string Result, string? AssetName, string? RoomName, string? UnitName, string? TechnicianName, string? AssetStatus = null, Guid? AssetVersion = null,
    bool RequiresHandover = false, DateTimeOffset? SentAt = null, DateTimeOffset? ReturnedAt = null, string? CreatorName = null,
    DateTimeOffset? VerifiedAt = null, string? SentById = null, string? NextStep = null,
    string? AssetCode = null, decimal? AssetPrice = null, string? SentByName = null, string? ReturnedToName = null, string? RepairOutcome = null, WorkflowReview? Review = null);
// Đơn vị sử dụng xác nhận hoặc từ chối báo hỏng của giảng viên; từ chối phải ghi lý do.
public sealed record TicketVerifyInput(bool Approve, [MaxLength(2000)] string? Reason, Guid Version);
public sealed record TransferRow(Guid Id, Guid Version, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt,
    Guid AssetId, string FromUnitId, Guid? FromRoomId, string ToUnitId, Guid? ToRoomId, string Receiver,
    string Reason, string Status, string CreatorId, string? ProcessedBy, DateTimeOffset? ProcessedAt,
    string? AssetName, string? FromUnitName, string? FromRoomName, string? ToUnitName, string? ToRoomName,
    string? CreatorName = null, string? ProcessedByName = null, string[]? Recipients = null,
    string? AssetCode = null, string? AssetCategory = null, decimal? AssetPrice = null, string? AssetStatus = null);

// Đơn vị nhận gợi ý trên phiếu bàn giao: chỉ mã, tên và cấp cha để hiển thị đường dẫn.
public sealed record UnitOption(string Id, string Name, string Type, string? ParentId);
public sealed record LookupOption(string Id, string Label, string UnitId, Guid? RoomId = null, string? Status = null, Guid? Version = null);
public sealed record AssetRow(Guid Id, Guid Version, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, string Code, string Name,
    string Category, string UnitId, Guid? RoomId, string Status, decimal Price, DateOnly? Bought, DateOnly? Warranty, string Note, string? RoomName, string Kind = "equipment",
    DateOnly? ReceivedOn = null, string? SerialNumber = null, string? ReceiptReference = null);
public sealed record InventoryRow(Guid Id, Guid Version, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, string[] UnitIds, string Name,
    Guid RoomId, string UnitId, string Status, string CreatorId, string? FinalizedBy, DateTimeOffset? FinalizedAt, string? RoomName, WorkflowReview? Review = null);

public sealed record BuildingInput([Required, MaxLength(80)] string Code, [Required, StringLength(200, MinimumLength = 2)] string Name, [Required] string UnitId, [MaxLength(300)] string Address, Guid Version);
public sealed record StaffInput([Required, MaxLength(80)] string Code, [Required, StringLength(150, MinimumLength = 2)] string FullName, [Required] string UnitId, [Required, StringLength(150, MinimumLength = 2)] string JobTitle, string? UserId, Guid Version);
public sealed record RoomContact(string Code, string FullName, string JobTitle, string? Email);
public sealed record RoomContents(Room Room, RoomContact? ResponsiblePerson, bool CanViewAssets, PageResult<AssetRow> Assets);
public sealed record StructureUnit(string Id, string Name, string Type, string? ParentId, Guid Version, bool IsContext, int DirectRooms, int SubtreeRooms);
public sealed record RoomDirectoryRow(Room Room, RoomContact? ResponsiblePerson, int? AssetCount);
