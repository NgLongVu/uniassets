using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace UniAssets.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class PublishedAssetCatalog : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "PublishedAssets",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    UnitId = table.Column<string>(type: "character varying(80)", nullable: false),
                    SourceUrl = table.Column<string>(type: "text", nullable: false),
                    SourceSha256 = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    Organization = table.Column<string>(type: "text", nullable: false),
                    ReportYear = table.Column<int>(type: "integer", nullable: false),
                    SourcePage = table.Column<int>(type: "integer", nullable: false),
                    Ordinal = table.Column<int>(type: "integer", nullable: false),
                    SourceRow = table.Column<string>(type: "text", nullable: false),
                    Section = table.Column<string>(type: "text", nullable: false),
                    Name = table.Column<string>(type: "text", nullable: false),
                    QuantityRaw = table.Column<string>(type: "text", nullable: false),
                    AreaRaw = table.Column<string>(type: "text", nullable: false),
                    OriginalValueRaw = table.Column<string>(type: "text", nullable: false),
                    RemainingValueRaw = table.Column<string>(type: "text", nullable: false),
                    UsedCorrectPurposeRaw = table.Column<string>(type: "text", nullable: false),
                    UsedWrongPurposeRaw = table.Column<string>(type: "text", nullable: false),
                    UnusedRaw = table.Column<string>(type: "text", nullable: false),
                    BrokenRaw = table.Column<string>(type: "text", nullable: false),
                    NoteRaw = table.Column<string>(type: "text", nullable: false),
                    ImportedAt = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_PublishedAssets", x => x.Id);
                    table.CheckConstraint("CK_PublishedAsset_Source", "\"SourcePage\" > 0 AND \"Ordinal\" > 0 AND \"ReportYear\" BETWEEN 1900 AND 2200 AND \"SourceSha256\" ~ '^[0-9a-f]{64}$'");
                    table.ForeignKey(
                        name: "FK_PublishedAssets_Units_UnitId",
                        column: x => x.UnitId,
                        principalTable: "Units",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_PublishedAssets_SourceSha256_Ordinal",
                table: "PublishedAssets",
                columns: new[] { "SourceSha256", "Ordinal" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_PublishedAssets_UnitId_ReportYear",
                table: "PublishedAssets",
                columns: new[] { "UnitId", "ReportYear" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "PublishedAssets");
        }
    }
}
