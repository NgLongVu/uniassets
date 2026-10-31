using System.ComponentModel.DataAnnotations;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;
using UniAssets.Application.Authorization;

namespace UniAssets.Application.Operations;

public sealed record UnitInput([Required, StringLength(80, MinimumLength = 1)] string Id, [Required, StringLength(200, MinimumLength = 2)] string Name,
    [Required, MaxLength(30)] string Type, string? ParentId, Guid Version);
public sealed record RoomInput([Required, MaxLength(80)] string Code, [Required, StringLength(200, MinimumLength = 2)] string Name, [Required] string UnitId, Guid Version);
public sealed record AssetInput([Required, MaxLength(80)] string Code, [Required, StringLength(200, MinimumLength = 2)] string Name,
    [Required, MaxLength(100)] string Category, [Required] string UnitId, Guid? RoomId, [Range(typeof(decimal), "0", "9999999999999999.99")] decimal Price,
    DateOnly? Bought, DateOnly? Warranty, [MaxLength(2000)] string Note, Guid Version);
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
public sealed record InventoryInput([Required, StringLength(200, MinimumLength = 2)] string Name, Guid RoomId, [Required] string UnitId, Guid Version);
public sealed record ItemInput(Guid Id, string? Result, string? ActualStatus, Guid? ObservedRoomId, [MaxLength(2000)] string Note);
public sealed record InventoryRecordInput(Guid Version, [Required, MaxLength(1000)] ItemInput[] Items);
public sealed record ItemView(Guid Id, Guid AssetId, string UnitId, string Name, string ExpectedStatus, bool IsActive, string? Result, string? ActualStatus, Guid? ObservedRoomId, string Note, Guid[] Attachments, string? ObservedRoomName = null);
public sealed record InventoryDetail(Inventory Header, ItemView[] Items, InventoryExtra[] Extras, string? RoomName = null);
public sealed record ExtraInput(Guid Version, [Required, StringLength(2000, MinimumLength = 5)] string Description);
public sealed record ReportFilter(string? UnitId = null, [MaxLength(150)] string? Search = null, string? Status = null, Guid? RoomId = null);
public sealed record ReportSummary(int Assets, decimal AssetValue, int Broken, int Repair, int Retired, int OpenTickets, decimal EstimatedRepairCost, decimal ConfirmedRepairCost, int PendingTransfers, int OpenInventories);

// Read models include only names needed to identify an already-authorized operation.
public sealed record TicketRow(Guid Id, Guid Version, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt,
    string UnitId, Guid? AssetId, Guid? RoomId, string Description, string CreatorId, string? TechnicianId,
    string Status, decimal Cost, string Result, string? AssetName, string? RoomName, string? UnitName, string? TechnicianName);
public sealed record TransferRow(Guid Id, Guid Version, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt,
    Guid AssetId, string FromUnitId, Guid? FromRoomId, string ToUnitId, Guid? ToRoomId, string Receiver,
    string Reason, string Status, string CreatorId, string? ProcessedBy, DateTimeOffset? ProcessedAt,
    string? AssetName, string? FromUnitName, string? FromRoomName, string? ToUnitName, string? ToRoomName);

public sealed record LookupOption(string Id, string Label, string UnitId, Guid? RoomId = null, string? Status = null);
public sealed record AssetRow(Guid Id, Guid Version, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, string Code, string Name,
    string Category, string UnitId, Guid? RoomId, string Status, decimal Price, DateOnly? Bought, DateOnly? Warranty, string Note, string? RoomName);
public sealed record InventoryRow(Guid Id, Guid Version, DateTimeOffset CreatedAt, DateTimeOffset UpdatedAt, string[] UnitIds, string Name,
    Guid RoomId, string UnitId, string Status, string CreatorId, string? FinalizedBy, DateTimeOffset? FinalizedAt, string? RoomName);

public interface IOperations
{
    Task<PageResult<LookupOption>> AssetLookup(CurrentAccess actor, ReportFilter filter, Guid? id, int page, int size, CancellationToken ct);
    Task<PageResult<AssetRow>> Assets(CurrentAccess actor, ReportFilter filter, int page, int size, CancellationToken ct);
    Task<Asset> SaveAsset(CurrentAccess actor, Guid? id, AssetInput input, CancellationToken ct);
    Task<Asset> AssetStatus(CurrentAccess actor, Guid id, StatusInput input, CancellationToken ct);
    Task DeleteAsset(CurrentAccess actor, Guid id, Guid version, CancellationToken ct);
    Task<AuditEntry[]> History(CurrentAccess actor, string type, string id, CancellationToken ct);

}

public interface IReportOperations
{
    Task<ReportSummary> Summary(CurrentAccess actor, ReportFilter filter, CancellationToken ct);
    Task<byte[]> Export(CurrentAccess actor, ReportFilter filter, CancellationToken ct);
}

public interface IInventoryOperations
{
    Task<PageResult<InventoryRow>> Inventories(CurrentAccess actor, int page, int size, CancellationToken ct);
    Task<InventoryDetail> InventoryDetail(CurrentAccess actor, Guid id, CancellationToken ct);
    Task<Inventory> SaveInventory(CurrentAccess actor, Guid? id, InventoryInput input, CancellationToken ct);
    Task<Inventory> RecordInventory(CurrentAccess actor, Guid id, InventoryRecordInput input, CancellationToken ct);
    Task<Inventory> SyncInventory(CurrentAccess actor, Guid id, VersionInput input, CancellationToken ct);
    Task<Inventory> FinalizeInventory(CurrentAccess actor, Guid id, VersionInput input, CancellationToken ct);
    Task DeleteInventory(CurrentAccess actor, Guid id, Guid version, CancellationToken ct);
    Task<Inventory> RecordExtra(CurrentAccess actor, Guid id, ExtraInput input, CancellationToken ct);
    Task<Inventory> ResolveExtra(CurrentAccess actor, Guid id, Guid extraId, ExtraInput input, CancellationToken ct);
    Task<Guid> Attach(CurrentAccess actor, Guid itemId, Guid version, string contentType, byte[] data, CancellationToken ct);
    Task<InventoryAttachment> Attachment(CurrentAccess actor, Guid id, CancellationToken ct);
    Task RemoveAttachment(CurrentAccess actor, Guid id, Guid version, CancellationToken ct);
}

public interface IPublicationOperations
{
    Task<IntakeResult> IntakePublication(CurrentAccess actor, Guid publicationId, IntakeInput input, CancellationToken ct);
    Task<IntakeView[]> PublicationIntakes(CurrentAccess actor, Guid publicationId, CancellationToken ct);

    Task<PageResult<PublishedAsset>> PublishedAssets(CurrentAccess actor, string? search, int page, int size, CancellationToken ct);
    Task<PublishedAsset> PublishedAsset(CurrentAccess actor, Guid id, CancellationToken ct);
}

public interface ITransferOperations
{
    Task<PageResult<TransferRow>> Transfers(CurrentAccess actor, int page, int size, Guid? assetId, CancellationToken ct);
    Task<Transfer> SaveTransfer(CurrentAccess actor, Guid? id, TransferInput input, CancellationToken ct);
    Task<Transfer> ProcessTransfer(CurrentAccess actor, Guid id, VersionInput input, bool confirm, CancellationToken ct);
    Task DeleteTransfer(CurrentAccess actor, Guid id, Guid version, CancellationToken ct);
    Task<Transfer> CorrectTransfer(CurrentAccess actor, Guid id, TransferCorrectionInput input, CancellationToken ct);
}

public interface IRepairOperations
{
    Task<PageResult<TicketRow>> Tickets(CurrentAccess actor, int page, int size, Guid? assetId, CancellationToken ct);
    Task<RepairTicket> SaveTicket(CurrentAccess actor, Guid? id, TicketInput input, CancellationToken ct);
    Task<RepairTicket> AssignTicket(CurrentAccess actor, Guid id, AssignmentInput input, CancellationToken ct);
    Task<RepairTicket> ProgressTicket(CurrentAccess actor, Guid id, ProgressInput input, CancellationToken ct);
    Task DeleteTicket(CurrentAccess actor, Guid id, Guid version, CancellationToken ct);
    Task<object[]> Technicians(CurrentAccess actor, string unitId, CancellationToken ct);
}

public interface IStructureOperations
{
    Task<Unit> SaveUnit(CurrentAccess actor, string? id, UnitInput input, CancellationToken ct);
    Task DeleteUnit(CurrentAccess actor, string id, Guid version, CancellationToken ct);
    Task<PageResult<Room>> Rooms(CurrentAccess actor, ReportFilter filter, int page, int size, CancellationToken ct);
    Task<PageResult<LookupOption>> RoomLookup(CurrentAccess actor, ReportFilter filter, Guid? id, int page, int size, CancellationToken ct);
    Task<Room> SaveRoom(CurrentAccess actor, Guid? id, RoomInput input, CancellationToken ct);
    Task DeleteRoom(CurrentAccess actor, Guid id, Guid version, CancellationToken ct);
}
