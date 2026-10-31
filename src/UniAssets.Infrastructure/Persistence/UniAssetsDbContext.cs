using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using UniAssets.Domain.Authorization;
using UniAssets.Infrastructure.Identity;
using UniAssets.Domain.Operations;

namespace UniAssets.Infrastructure.Persistence;

public sealed class UniAssetsDbContext(DbContextOptions<UniAssetsDbContext> options) : IdentityUserContext<AppUser>(options)
{
    public DbSet<PublishedAssetIntake> PublishedAssetIntakes => Set<PublishedAssetIntake>();
    public DbSet<CacheGeneration> CacheGenerations => Set<CacheGeneration>();
    public DbSet<Unit> Units => Set<Unit>();
    public DbSet<RoleDefinition> Roles => Set<RoleDefinition>();
    public DbSet<RoleGrant> RoleGrants => Set<RoleGrant>();
    public DbSet<AuthSession> AuthSessions => Set<AuthSession>();
    public DbSet<AuditEntry> AuditEntries => Set<AuditEntry>();
    public DbSet<Room> Rooms => Set<Room>();
    public DbSet<PublishedAsset> PublishedAssets => Set<PublishedAsset>();
    public DbSet<Asset> Assets => Set<Asset>();
    public DbSet<Transfer> Transfers => Set<Transfer>();
    public DbSet<RepairTicket> RepairTickets => Set<RepairTicket>();
    public DbSet<Inventory> Inventories => Set<Inventory>();
    public DbSet<InventoryItem> InventoryItems => Set<InventoryItem>();
    public DbSet<InventoryAttachment> InventoryAttachments => Set<InventoryAttachment>();
    public DbSet<InventoryExtra> InventoryExtras => Set<InventoryExtra>();

    protected override void OnModelCreating(ModelBuilder model)
    {
        base.OnModelCreating(model);
        model.UseOpenIddict();
        OperationsModel.Configure(model);
        model.Entity<CacheGeneration>(b => {
            b.HasKey(x => x.Id);
            b.HasData(new CacheGeneration { Id = 1, Token = Guid.Empty });
            b.ToTable("CacheGenerations", t => t.HasCheckConstraint("CK_CacheGeneration_Singleton", "\"Id\" = 1"));
        });
        model.Entity<PublishedAssetIntake>(b => {
            b.HasKey(x => x.Id);
            b.HasOne<PublishedAsset>().WithMany().HasForeignKey(x => x.PublishedAssetId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Asset>().WithMany().HasForeignKey(x => x.AssetId).OnDelete(DeleteBehavior.Restrict);
            b.HasIndex(x => x.AssetId).IsUnique();
            b.Property(x => x.ReviewedBy).HasMaxLength(450).IsRequired();
            b.Property(x => x.ReviewNote).HasMaxLength(2000).IsRequired();
            b.Property(x => x.RequestHash).HasMaxLength(64).IsRequired();
        });
        model.Entity<PublishedAsset>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasOne<Unit>().WithMany().HasForeignKey(x => x.UnitId).OnDelete(DeleteBehavior.Restrict);
            b.Property(x => x.SourceSha256).HasMaxLength(64).IsRequired();
            b.HasIndex(x => new { x.SourceSha256, x.Ordinal }).IsUnique();
            b.HasIndex(x => new { x.UnitId, x.ReportYear });
            b.ToTable("PublishedAssets", t => {
                t.HasCheckConstraint("CK_PublishedAsset_Source", "\"SourcePage\" > 0 AND \"Ordinal\" > 0 AND \"ReportYear\" BETWEEN 1900 AND 2200 AND \"SourceSha256\" ~ '^[0-9a-f]{64}$'");
            });
        });
        model.Entity<AuditEntry>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.ActorId).HasMaxLength(450).IsRequired();
            b.Property(x => x.Action).HasMaxLength(100).IsRequired();
            b.Property(x => x.EntityType).HasMaxLength(80).IsRequired();
            b.Property(x => x.EntityId).HasMaxLength(450).IsRequired();
            b.Property(x => x.Detail).HasMaxLength(32768).IsRequired();
            b.HasIndex(x => new { x.EntityType, x.EntityId, x.CreatedAt });
        });
        model.Entity<AppUser>(b =>
        {
            b.Property(x => x.FullName).HasMaxLength(150).IsRequired();
            b.Property(x => x.Email).IsRequired();
            b.HasIndex(x => x.NormalizedEmail).IsUnique();
        });
        model.Entity<Unit>(b =>
        {
            b.Property(x => x.Version).IsConcurrencyToken();
            b.HasKey(x => x.Id);
            b.Property(x => x.Id).HasMaxLength(80);
            b.Property(x => x.Name).HasMaxLength(200).IsRequired();
            b.Property(x => x.Type).HasMaxLength(30).IsRequired();
            b.HasOne<Unit>().WithMany().HasForeignKey(x => x.ParentId).OnDelete(DeleteBehavior.Restrict);
            b.ToTable("Units", table => table.HasCheckConstraint("CK_Unit_Parent", "\"ParentId\" IS NULL OR \"ParentId\" <> \"Id\""));
        });
        model.Entity<RoleDefinition>(b =>
        {
            b.HasKey(x => x.Code);
            b.Property(x => x.Code).HasMaxLength(60);
            b.Property(x => x.Name).HasMaxLength(150).IsRequired();
            b.HasMany(x => x.Permissions).WithOne().HasForeignKey(x => x.RoleCode).OnDelete(DeleteBehavior.Cascade);
        });
        model.Entity<RolePermission>(b =>
        {
            b.HasKey(x => new { x.RoleCode, x.Permission });
            b.Property(x => x.Permission).HasMaxLength(100);
        });
        model.Entity<RoleGrant>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Scope).HasConversion<string>().HasMaxLength(20);
            b.HasOne(x => x.Role).WithMany().HasForeignKey(x => x.RoleCode).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<AppUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            b.HasOne<Unit>().WithMany().HasForeignKey(x => x.UnitId).OnDelete(DeleteBehavior.Restrict);
            var grantIndex = b.HasIndex(x => new { x.UserId, x.RoleCode, x.UnitId, x.Scope }).IsUnique();
            if (Database.IsSqlServer()) grantIndex.HasFilter(null); else grantIndex.AreNullsDistinct(false);
            b.ToTable("RoleGrants", table => table.HasCheckConstraint("CK_Grant_Scope",
                "(\"Scope\" = 'All' AND \"UnitId\" IS NULL) OR (\"Scope\" IN ('Self', 'Subtree') AND \"UnitId\" IS NOT NULL)"));
        });
        model.Entity<AuthSession>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasOne<AppUser>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
            b.Property(x => x.SecurityStamp).HasMaxLength(256).IsRequired();
            b.HasIndex(x => new { x.UserId, x.ExpiresAt });
            b.ToTable("AuthSessions", table => table.HasCheckConstraint("CK_Session_Expiry", "\"ExpiresAt\" > \"CreatedAt\""));
        });
        if (Database.IsSqlServer())
        {
            model.UseCollation("Latin1_General_100_BIN2");
            model.Entity<CacheGeneration>().Property(x => x.Id).ValueGeneratedNever();
            model.Entity<PublishedAsset>().ToTable("PublishedAssets", t =>
                t.HasCheckConstraint("CK_PublishedAsset_Source", "[SourcePage] > 0 AND [Ordinal] > 0 AND [ReportYear] BETWEEN 1900 AND 2200 AND LEN([SourceSha256]) = 64 AND [SourceSha256] NOT LIKE '%[^0-9a-f]%' COLLATE Latin1_General_100_BIN2"));
            model.Entity<InventoryAttachment>().ToTable("InventoryAttachments", t =>
                t.HasCheckConstraint("CK_Attachment_Size", "DATALENGTH([Content]) > 0 AND DATALENGTH([Content]) <= 5242880"));
            foreach (var table in new[] { "Assets", "Rooms", "Transfers", "RepairTickets", "Inventories", "InventoryItems", "InventoryAttachments", "InventoryExtras", "Units", "PublishedAssets" })
                foreach (var entity in model.Model.GetEntityTypes().Where(e => e.GetTableName() == table))
                    model.Entity(entity.ClrType).ToTable(table, t => t.UseSqlOutputClause(false));
        }

    }
}
