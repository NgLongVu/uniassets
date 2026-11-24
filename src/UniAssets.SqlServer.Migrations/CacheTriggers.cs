using Microsoft.EntityFrameworkCore.Migrations;

namespace UniAssets.SqlServer.Migrations;

internal static class CacheTriggers
{
    internal static void Create(MigrationBuilder migration)
    {
        migration.Sql("ALTER DATABASE CURRENT SET ALLOW_SNAPSHOT_ISOLATION ON", suppressTransaction: true);
        foreach (var table in new[] { "Assets", "Rooms", "Transfers", "RepairTickets", "Inventories", "InventoryItems", "InventoryAttachments", "InventoryExtras", "Units", "PublishedAssets" })
            migration.Sql($"""
                CREATE TRIGGER [dbo].[TR_{table}_ReadCache] ON [dbo].[{table}]
                AFTER INSERT, UPDATE, DELETE AS
                BEGIN
                    SET NOCOUNT ON;
                    UPDATE [dbo].[CacheGenerations] SET [Token]=NEWID() WHERE [Id]=1;
                    IF @@ROWCOUNT <> 1 THROW 51002, 'Cache generation missing.', 1;
                END
                """);
    }
}
