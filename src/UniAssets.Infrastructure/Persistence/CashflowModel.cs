using Microsoft.EntityFrameworkCore;
using UniAssets.Domain.Authorization;
using UniAssets.Domain.Operations;
using UniAssets.Infrastructure.Identity;

namespace UniAssets.Infrastructure.Persistence;

internal static class CashflowModel
{
    public static void Configure(ModelBuilder model)
    {
        model.Entity<CashflowEntry>(b =>
        {
            b.ToTable("CashflowEntries", t =>
            {
                t.HasCheckConstraint("CK_Cashflow_Amount", "[Amount] > 0");
                t.HasCheckConstraint("CK_Cashflow_Direction", "[Direction] IN ('income','expense')");
                t.HasCheckConstraint("CK_Cashflow_Category", "[Category]='other' OR ([Direction]='income' AND [Category] IN ('disposal','funding')) OR ([Direction]='expense' AND [Category] IN ('purchase','repair','maintenance'))");
                t.HasCheckConstraint("CK_Cashflow_Date", "[OccurredOn] BETWEEN '19000101' AND '22001231'");
                t.HasCheckConstraint("CK_Cashflow_Cancellation", "([Cancelled]=0 AND [CancelledAt] IS NULL AND [CancelledBy] IS NULL) OR ([Cancelled]=1 AND [CancelledAt] IS NOT NULL AND [CancelledBy] IS NOT NULL AND LEN([CancellationReason])>=5)");
            });
            b.HasKey(x => x.Id);
            b.Property(x => x.Version).IsConcurrencyToken();
            b.Property(x => x.Direction).HasMaxLength(10).IsRequired();
            b.Property(x => x.Category).HasMaxLength(20).IsRequired();
            b.Property(x => x.UnitId).HasMaxLength(80).IsRequired();
            b.Property(x => x.Amount).HasPrecision(18, 2);
            b.Property(x => x.DocumentNumber).HasMaxLength(80).IsRequired();
            b.Property(x => x.Description).HasMaxLength(2000).IsRequired();
            b.Property(x => x.Counterparty).HasMaxLength(150).IsRequired();
            b.Property(x => x.Reference).HasMaxLength(200).IsRequired();
            b.Property(x => x.CreatorId).HasMaxLength(450).IsRequired();
            b.Property(x => x.RequestHash).HasMaxLength(64).IsRequired();
            b.Property(x => x.CancellationReason).HasMaxLength(2000).IsRequired();
            b.Property(x => x.CancelledBy).HasMaxLength(450);
            b.HasOne<Unit>().WithMany().HasForeignKey(x => x.UnitId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<Room>().WithMany().HasForeignKey(x => x.RoomId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<AppUser>().WithMany().HasForeignKey(x => x.CreatorId).OnDelete(DeleteBehavior.Restrict);
            b.HasOne<AppUser>().WithMany().HasForeignKey(x => x.CancelledBy).OnDelete(DeleteBehavior.Restrict);
            b.HasIndex(x => new { x.UnitId, x.OccurredOn });
            b.HasIndex(x => new { x.OccurredOn, x.Direction });
            b.HasIndex(x => new { x.UnitId, x.Direction, x.DocumentNumber }).IsUnique().HasFilter("[Cancelled]=0");
        });
    }
}
