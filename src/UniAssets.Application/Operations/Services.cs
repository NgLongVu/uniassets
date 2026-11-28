using UniAssets.Application.Authorization;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;

namespace UniAssets.Application.Operations;

public interface IAssetOperations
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
    Task<PageResult<TransferRow>> Transfers(CurrentAccess actor, int page, int size, Guid? assetId, CancellationToken ct, bool incoming = false);
    Task<Transfer> SaveTransfer(CurrentAccess actor, Guid? id, TransferInput input, CancellationToken ct);
    Task<Transfer> ProcessTransfer(CurrentAccess actor, Guid id, VersionInput input, bool confirm, CancellationToken ct);
    Task DeleteTransfer(CurrentAccess actor, Guid id, Guid version, CancellationToken ct);
    Task<Transfer> CorrectTransfer(CurrentAccess actor, Guid id, TransferCorrectionInput input, CancellationToken ct);
    Task<UnitOption[]> DestinationUnits(CurrentAccess actor, CancellationToken ct, string? fromUnitId = null);
    Task<PageResult<LookupOption>> DestinationRooms(CurrentAccess actor, string? unitId, string? search, Guid? id, int page, int size, CancellationToken ct, string? roomKind = null, string? fromUnitId = null);
}

public interface IRepairOperations
{
    Task<RepairTicket> RecordHandover(CurrentAccess actor, Guid id, string stage, Guid version, byte[] pdf, CancellationToken ct);
    Task<byte[]> HandoverDocument(CurrentAccess actor, Guid id, string stage, CancellationToken ct);
    Task<RepairTicket> SetAssetStatus(CurrentAccess actor, Guid id, RepairAssetStatusInput input, CancellationToken ct);
    Task<RepairTicket> ClaimTicket(CurrentAccess actor, Guid id, VersionInput input, CancellationToken ct);
    Task<PageResult<TicketRow>> Tickets(CurrentAccess actor, int page, int size, Guid? assetId, CancellationToken ct);
    Task<RepairTicket> SaveTicket(CurrentAccess actor, Guid? id, TicketInput input, CancellationToken ct);
    Task<RepairTicket> AssignTicket(CurrentAccess actor, Guid id, AssignmentInput input, CancellationToken ct);
    Task<RepairTicket> VerifyTicket(CurrentAccess actor, Guid id, TicketVerifyInput input, CancellationToken ct);
    Task<RepairTicket> ProgressTicket(CurrentAccess actor, Guid id, ProgressInput input, CancellationToken ct);
    Task DeleteTicket(CurrentAccess actor, Guid id, Guid version, CancellationToken ct);
    Task<object[]> Technicians(CurrentAccess actor, string unitId, CancellationToken ct);
}

public interface IStructureOperations
{
    Task<StructureUnit[]> Tree(CurrentAccess actor, CancellationToken ct);
    Task<PageResult<RoomDirectoryRow>> Directory(CurrentAccess actor, ReportFilter filter, int page, int size, CancellationToken ct);
    Task<RoomContents> RoomContents(CurrentAccess actor, Guid id, int page, int size, CancellationToken ct);
    Task<Building[]> Buildings(CurrentAccess actor, CancellationToken ct);
    Task<StaffMember[]> Staff(CurrentAccess actor, CancellationToken ct);
    Task<Building> SaveBuilding(CurrentAccess actor, Guid? id, BuildingInput input, CancellationToken ct);
    Task<StaffMember> SaveStaff(CurrentAccess actor, Guid? id, StaffInput input, CancellationToken ct);
    Task<Unit> SaveUnit(CurrentAccess actor, string? id, UnitInput input, CancellationToken ct);
    Task DeleteUnit(CurrentAccess actor, string id, Guid version, CancellationToken ct);
    Task<PageResult<Room>> Rooms(CurrentAccess actor, ReportFilter filter, int page, int size, CancellationToken ct);
    Task<PageResult<LookupOption>> RoomLookup(CurrentAccess actor, ReportFilter filter, Guid? id, int page, int size, CancellationToken ct);
    Task<Room> SaveRoom(CurrentAccess actor, Guid? id, RoomInput input, CancellationToken ct);
    Task DeleteRoom(CurrentAccess actor, Guid id, Guid version, CancellationToken ct);
}
