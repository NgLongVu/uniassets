using System;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql.EntityFrameworkCore.PostgreSQL.Metadata;

#nullable disable

namespace UniAssets.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class TransactionalReadCacheGeneration : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "CacheGenerations",
                columns: table => new
                {
                    Id = table.Column<int>(type: "integer", nullable: false)
                        .Annotation("Npgsql:ValueGenerationStrategy", NpgsqlValueGenerationStrategy.IdentityByDefaultColumn),
                    Token = table.Column<Guid>(type: "uuid", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CacheGenerations", x => x.Id);
                    table.CheckConstraint("CK_CacheGeneration_Singleton", "\"Id\" = 1");
                });

            migrationBuilder.InsertData(
                table: "CacheGenerations",
                columns: new[] { "Id", "Token" },
                values: new object[] { 1, new Guid("00000000-0000-0000-0000-000000000000") });

            // PostgreSQL changes the generation inside the same transaction, including
            // direct SQL/import writes. Rollbacks also roll back the generation.
            migrationBuilder.Sql("""
                CREATE FUNCTION uniassets_bump_cache_generation() RETURNS trigger
                LANGUAGE plpgsql AS $$
                BEGIN
                    UPDATE "CacheGenerations" SET "Token"=gen_random_uuid() WHERE "Id"=1;
                    IF NOT FOUND THEN RAISE EXCEPTION 'Missing read cache generation'; END IF;
                    RETURN NULL;
                END $$;
                """);
            foreach (var table in new[] { "Assets", "Rooms", "Transfers", "RepairTickets", "Inventories", "InventoryItems", "InventoryAttachments", "InventoryExtras", "Units", "PublishedAssets" })
                migrationBuilder.Sql($"CREATE TRIGGER \"InvalidateReadCache\" AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON \"{table}\" FOR EACH STATEMENT EXECUTE FUNCTION uniassets_bump_cache_generation();");

        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            foreach (var table in new[] { "Assets", "Rooms", "Transfers", "RepairTickets", "Inventories", "InventoryItems", "InventoryAttachments", "InventoryExtras", "Units", "PublishedAssets" })
                migrationBuilder.Sql($"DROP TRIGGER \"InvalidateReadCache\" ON \"{table}\";");
            migrationBuilder.Sql("DROP FUNCTION uniassets_bump_cache_generation();");
            migrationBuilder.DropTable(
                name: "CacheGenerations");
        }
    }
}
