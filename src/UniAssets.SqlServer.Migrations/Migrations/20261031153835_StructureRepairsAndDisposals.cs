using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace UniAssets.SqlServer.Migrations.Migrations
{
    /// <inheritdoc />
    public partial class StructureRepairsAndDisposals : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Asset_Status",
                table: "Assets");

            migrationBuilder.CreateTable(
                name: "AssetDisposals",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AssetId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UnitId = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    ExpectedAssetVersion = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    DecisionNumber = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: false),
                    Proceeds = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    RequestedBy = table.Column<string>(type: "nvarchar(450)", maxLength: 450, nullable: false),
                    ProcessedBy = table.Column<string>(type: "nvarchar(450)", maxLength: 450, nullable: true),
                    ProcessedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    Version = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AssetDisposals", x => x.Id);
                    table.CheckConstraint("CK_Disposal_Proceeds", "[Proceeds] >= 0");
                    table.CheckConstraint("CK_Disposal_Status", "[Status] IN ('pending','completed','cancelled')");
                    table.ForeignKey(
                        name: "FK_AssetDisposals_Assets_AssetId",
                        column: x => x.AssetId,
                        principalTable: "Assets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_AssetDisposals_Units_UnitId",
                        column: x => x.UnitId,
                        principalTable: "Units",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.AddCheckConstraint(
                name: "CK_Asset_Status",
                table: "Assets",
                sql: "\"Status\" IN ('unverified','good','broken','repair','retired','liquidated')");

            migrationBuilder.CreateIndex(
                name: "IX_AssetDisposals_AssetId",
                table: "AssetDisposals",
                column: "AssetId",
                unique: true,
                filter: "[Status] = 'pending'");

            migrationBuilder.CreateIndex(
                name: "IX_AssetDisposals_UnitId_Status",
                table: "AssetDisposals",
                columns: new[] { "UnitId", "Status" });
            migrationBuilder.Sql("""
                CREATE TRIGGER [dbo].[TR_AssetDisposals_ReadCache] ON [dbo].[AssetDisposals]
                AFTER INSERT, UPDATE, DELETE AS
                BEGIN
                    SET NOCOUNT ON;
                    UPDATE [dbo].[CacheGenerations] SET [Token]=NEWID() WHERE [Id]=1;
                    IF @@ROWCOUNT <> 1 THROW 51002, 'Cache generation missing.', 1;
                END
                """);
            // Only introduce the new permissions; preserve all existing grants and custom role permissions.
            migrationBuilder.Sql("""
                INSERT INTO dbo.RolePermission (RoleCode,Permission)
                SELECT r.Code,p.Permission FROM dbo.Roles r
                CROSS JOIN (VALUES ('disposals.read'),('disposals.create'),('disposals.confirm'),('disposals.cancel')) p(Permission)
                WHERE (r.Code IN ('admin','manager') OR r.Code='department' AND p.Permission<>'disposals.confirm'
                    OR r.Code='faculty' AND p.Permission='disposals.read')
                AND NOT EXISTS(SELECT 1 FROM dbo.RolePermission old WHERE old.RoleCode=r.Code AND old.Permission=p.Permission);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("IF EXISTS(SELECT 1 FROM dbo.Assets WHERE Status='liquidated') THROW 51001,'Cannot remove liquidation support while disposed assets exist.',1;");
            migrationBuilder.Sql("DELETE FROM dbo.RolePermission WHERE Permission IN('disposals.read','disposals.create','disposals.confirm','disposals.cancel');");
            migrationBuilder.DropTable(
                name: "AssetDisposals");

            migrationBuilder.DropCheckConstraint(
                name: "CK_Asset_Status",
                table: "Assets");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Asset_Status",
                table: "Assets",
                sql: "\"Status\" IN ('unverified','good','broken','repair','retired')");
        }
    }
}
