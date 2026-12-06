using Microsoft.EntityFrameworkCore;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;

namespace UniAssets.Infrastructure.Persistence;

internal static class OperationsModel
{
    public static void Configure(ModelBuilder model)
    {
        ConfigureReview<AssetDisposal>(model);
        ConfigureReview<RepairTicket>(model);
        ConfigureReview<Inventory>(model);
        ConfigureVersion<AssetDisposal>(model);
        model.Entity<AssetDisposal>(b =>
        {
            b.HasOne<Asset>().WithMany().HasForeignKey(x => x.AssetId).OnDelete(DeleteBehavior.Restrict);
            Unit<AssetDisposal>(model, nameof(AssetDisposal.UnitId));
            b.Property(x => x.Reason).HasMaxLength(2000).IsRequired();
            b.Property(x => x.DecisionNumber).HasMaxLength(100).IsRequired();
            b.Property(x => x.ContractNumber).HasMaxLength(100);
            b.Property(x => x.InspectionResult).HasMaxLength(2000);
            b.Property(x => x.InspectedStatus).HasMaxLength(20);
            b.Property(x => x.Proceeds).HasPrecision(18, 2);
            b.Property(x => x.Status).HasMaxLength(20).IsRequired();
            b.Property(x => x.RequestedBy).HasMaxLength(450).IsRequired();
            b.Property(x => x.ProcessedBy).HasMaxLength(450);
            b.HasIndex(x => x.AssetId).IsUnique().HasFilter("[Status] = 'pending'");
            b.HasIndex(x => new { x.UnitId, x.Status });
            b.ToTable("AssetDisposals", t => {
                t.HasCheckConstraint("CK_Disposal_Status", "[Status] IN ('pending','completed','cancelled')");
                t.HasCheckConstraint("CK_Disposal_Proceeds", "[Proceeds] >= 0");
            });
        });
        ConfigureVersion<Room>(model); ConfigureVersion<Asset>(model); ConfigureVersion<Transfer>(model);
        model.Entity<Asset>().Property(x => x.SerialNumber).HasMaxLength(150);
        model.Entity<Asset>().Property(x => x.ReceiptReference).HasMaxLength(200);
        ConfigureVersion<RepairTicket>(model); ConfigureVersion<Inventory>(model);
        model.Entity<RepairDocument>(b =>
        {
            b.HasKey(x => new { x.TicketId, x.Stage });
            b.Property(x => x.Stage).HasMaxLength(10);
            b.HasOne<RepairTicket>().WithMany().HasForeignKey(x => x.TicketId).OnDelete(DeleteBehavior.Restrict);
        });
        model.Entity<RepairTicket>(b =>
        {
            b.Property(x => x.SentBy).HasMaxLength(450);
            b.Property(x => x.ReturnedTo).HasMaxLength(450);
            b.Property(x => x.RepairOutcome).HasMaxLength(20);
            b.Property(x => x.VerifiedBy).HasMaxLength(450);
        });
        ConfigureVersion<Building>(model); ConfigureVersion<StaffMember>(model);
        model.Entity<Building>(b =>
        {
            b.Property(x => x.Code).HasMaxLength(80).IsRequired(); b.HasIndex(x => x.Code).IsUnique();
            b.Property(x => x.Name).HasMaxLength(200).IsRequired(); b.Property(x => x.Address).HasMaxLength(300).IsRequired();
            Unit<Building>(model, nameof(Building.UnitId));
        });
        model.Entity<StaffMember>(b =>
        {
            b.Property(x => x.Code).HasMaxLength(80).IsRequired(); b.HasIndex(x => x.Code).IsUnique();
            b.Property(x => x.FullName).HasMaxLength(150).IsRequired(); b.Property(x => x.JobTitle).HasMaxLength(150).IsRequired();
            Unit<StaffMember>(model, nameof(StaffMember.UnitId));
            b.HasOne<UniAssets.Infrastructure.Identity.AppUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Restrict);
            b.HasIndex(x => x.UserId).IsUnique().HasFilter("[UserId] IS NOT NULL");
        });
        model.Entity<Room>(b =>
        {
            b.Property(x => x.Code).HasMaxLength(80).IsRequired(); b.HasIndex(x => x.Code).IsUnique();
            b.HasOne<Building>().WithMany().HasForeignKey(x => x.BuildingId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<StaffMember>().WithMany().HasForeignKey(x => x.ResponsibleStaffId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Kind).HasMaxLength(30).IsRequired();
            b.ToTable("Rooms", t => { t.HasCheckConstraint("CK_Room_Capacity", "[Capacity] BETWEEN 1 AND 2000"); t.HasCheckConstraint("CK_Room_Kind", "[Kind] IN ('classroom','computer_lab','laboratory','office','warehouse','technical')"); });
            b.Property(x => x.Name).HasMaxLength(200).IsRequired(); Unit<Room>(model, nameof(Room.UnitId));
        });
        model.Entity<Asset>(b =>
        {
            b.Property(x => x.Code).HasMaxLength(80).IsRequired(); b.HasIndex(x => x.Code).IsUnique();
            b.Property(x => x.Kind).HasMaxLength(30).IsRequired();
            b.ToTable("Assets", t => { t.HasCheckConstraint("CK_Asset_Kind", "[Kind] IN ('equipment','furniture','software','vehicle','building','land')"); t.HasCheckConstraint("CK_Asset_LocationKind", "[Kind] NOT IN ('software','vehicle','building','land') OR [RoomId] IS NULL"); });
            b.Property(x => x.Name).HasMaxLength(200).IsRequired(); b.Property(x => x.Category).HasMaxLength(100).IsRequired();
            b.Property(x => x.Note).HasMaxLength(2000).IsRequired(); b.Property(x => x.Status).HasMaxLength(20).IsRequired(); b.Property(x => x.Price).HasPrecision(18, 2);
            Unit<Asset>(model, nameof(Asset.UnitId)); RoomForeignKey<Asset>(model, nameof(Asset.RoomId));
            b.HasIndex(x => new { x.UnitId, x.Status });
            b.ToTable("Assets", t => { t.HasCheckConstraint("CK_Asset_Price", "\"Price\" >= 0"); t.HasCheckConstraint("CK_Asset_Status", "\"Status\" IN ('unverified','good','broken','repair','retired','liquidated')"); t.HasCheckConstraint("CK_Asset_Dates", "\"Warranty\" IS NULL OR \"Bought\" IS NULL OR \"Warranty\" >= \"Bought\""); });
        });
        model.Entity<Transfer>(b =>
        {
            Unit<Transfer>(model, nameof(Transfer.FromUnitId)); Unit<Transfer>(model, nameof(Transfer.ToUnitId));
            RoomForeignKey<Transfer>(model, nameof(Transfer.FromRoomId)); RoomForeignKey<Transfer>(model, nameof(Transfer.ToRoomId));
            b.HasOne<Asset>().WithMany().HasForeignKey(x => x.AssetId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Receiver).HasMaxLength(150).IsRequired(); b.Property(x => x.Reason).HasMaxLength(2000).IsRequired();
            b.Property(x => x.CreatorId).HasMaxLength(450).IsRequired(); b.Property(x => x.ProcessedBy).HasMaxLength(450);
            b.Property(x => x.Status).HasMaxLength(20).IsRequired();
            b.HasIndex(x => x.AssetId).IsUnique().HasFilter("\"Status\" = 'pending'");
            // Danh sách phiếu sắp theo ngày tạo: có chỉ mục để không phải sắp xếp cả bảng (tránh chờ cấp bộ nhớ trên SQL Express).
            b.HasIndex(x => x.CreatedAt);
            b.ToTable("Transfers", t => t.HasCheckConstraint("CK_Transfer_Status", "\"Status\" IN ('pending','confirmed','cancelled')"));
        });
        model.Entity<RepairTicket>(b =>
        {
            Unit<RepairTicket>(model, nameof(RepairTicket.UnitId)); RoomForeignKey<RepairTicket>(model, nameof(RepairTicket.RoomId));
            b.HasOne<Asset>().WithMany().HasForeignKey(x => x.AssetId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Description).HasMaxLength(2000).IsRequired(); b.Property(x => x.Result).HasMaxLength(2000).IsRequired();
            b.Property(x => x.CreatorId).HasMaxLength(450).IsRequired(); b.Property(x => x.TechnicianId).HasMaxLength(450); b.Property(x => x.Cost).HasPrecision(18, 2);
            b.Property(x => x.Status).HasMaxLength(20).IsRequired(); b.HasIndex(x => new { x.UnitId, x.Status });
            b.ToTable("RepairTickets", t => { t.HasCheckConstraint("CK_Ticket_Target", "\"AssetId\" IS NOT NULL OR \"RoomId\" IS NOT NULL"); t.HasCheckConstraint("CK_Ticket_Cost", "\"Cost\" >= 0"); t.HasCheckConstraint("CK_Ticket_Status", "\"Status\" IN ('new','received','progress','waiting','done','rejected')"); });
        });
        model.Entity<Inventory>(b =>
        {
            Unit<Inventory>(model, nameof(Inventory.UnitId)); RoomForeignKey<Inventory>(model, nameof(Inventory.RoomId));
            b.Property(x => x.Name).HasMaxLength(200).IsRequired(); b.Property(x => x.CreatorId).HasMaxLength(450).IsRequired();
            b.Property(x => x.FinalizedBy).HasMaxLength(450); b.Property(x => x.Status).HasMaxLength(20).IsRequired();
            b.ToTable("Inventories", t => t.HasCheckConstraint("CK_Inventory_Status", "\"Status\" IN ('open','finalized')"));
        });
        model.Entity<InventoryItem>(b =>
        {
            b.HasKey(x => x.Id); b.HasIndex(x => new { x.InventoryId, x.AssetId }).IsUnique();
            b.HasOne<Inventory>().WithMany().HasForeignKey(x => x.InventoryId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Asset>().WithMany().HasForeignKey(x => x.AssetId).OnDelete(DeleteBehavior.Restrict);
            Unit<InventoryItem>(model, nameof(InventoryItem.UnitId)); RoomForeignKey<InventoryItem>(model, nameof(InventoryItem.ObservedRoomId));
            b.Property(x => x.Name).HasMaxLength(200).IsRequired(); b.Property(x => x.ExpectedStatus).HasMaxLength(20).IsRequired();
            b.Property(x => x.ActualStatus).HasMaxLength(20); b.Property(x => x.Result).HasMaxLength(20); b.Property(x => x.Note).HasMaxLength(2000).IsRequired();
            b.ToTable("InventoryItems", t => { t.HasCheckConstraint("CK_Item_Result", "\"Result\" IS NULL OR \"Result\" IN ('present','missing','broken','extra')"); t.HasCheckConstraint("CK_Item_Status", "\"ActualStatus\" IS NULL OR \"ActualStatus\" IN ('good','broken','repair','retired')"); });
        });
        model.Entity<InventoryAttachment>(b =>
        {
            b.HasKey(x => x.Id); b.HasOne<InventoryItem>().WithMany().HasForeignKey(x => x.ItemId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.ContentType).HasMaxLength(50).IsRequired(); b.Property(x => x.Content).IsRequired();
            b.ToTable("InventoryAttachments", t => t.HasCheckConstraint("CK_Attachment_Size", "DATALENGTH([Content]) > 0 AND DATALENGTH([Content]) <= 5242880"));
        });
        model.Entity<InventoryExtra>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasOne<Inventory>().WithMany().HasForeignKey(x => x.InventoryId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.Description).HasMaxLength(2000).IsRequired();
            b.Property(x => x.Resolution).HasMaxLength(2000).IsRequired();
        });
    }
    private static void ConfigureReview<T>(ModelBuilder model) where T : class, IReviewedOperation
    {
        model.Entity<T>().OwnsOne(x => x.Review, b => {
            b.Property(x => x.Stage).HasMaxLength(30).IsRequired();
            b.Property(x => x.FacultyUnitId).HasMaxLength(80);
            b.Property(x => x.FacultyBy).HasMaxLength(450);
            b.Property(x => x.FacultyName).HasMaxLength(150);
            b.Property(x => x.SchoolBy).HasMaxLength(450);
            b.Property(x => x.SchoolName).HasMaxLength(150);
            b.Property(x => x.ReturnedBy).HasMaxLength(450);
            b.Property(x => x.ReturnReason).HasMaxLength(2000);
        });
        model.Entity<T>().Navigation(x => x.Review).IsRequired();
    }
    private static void ConfigureVersion<T>(ModelBuilder model) where T : VersionedEntity
    { model.Entity<T>().HasKey(x => x.Id); model.Entity<T>().Property(x => x.Version).IsConcurrencyToken(); }
    private static void Unit<T>(ModelBuilder model, string property) where T : class => model.Entity<T>().HasOne<Unit>().WithMany().HasForeignKey(property).OnDelete(DeleteBehavior.Restrict);
    private static void RoomForeignKey<T>(ModelBuilder model, string property) where T : class => model.Entity<T>().HasOne<Domain.Operations.Room>().WithMany().HasForeignKey(property).OnDelete(DeleteBehavior.Restrict);
}
