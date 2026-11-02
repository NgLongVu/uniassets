using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace UniAssets.SqlServer.Migrations.Migrations
{
    /// <inheritdoc />
    public partial class CashflowLedger : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "CashflowEntries",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    OccurredOn = table.Column<DateOnly>(type: "date", nullable: false),
                    Direction = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    Category = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    UnitId = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    RoomId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    Amount = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    DocumentNumber = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    Reference = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Counterparty = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    CreatorId = table.Column<string>(type: "nvarchar(450)", maxLength: 450, nullable: false),
                    RequestHash = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    Cancelled = table.Column<bool>(type: "bit", nullable: false),
                    CancellationReason = table.Column<string>(type: "nvarchar(2000)", maxLength: 2000, nullable: false),
                    CancelledBy = table.Column<string>(type: "nvarchar(450)", maxLength: 450, nullable: true),
                    CancelledAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    Version = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    CreatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    UpdatedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CashflowEntries", x => x.Id);
                    table.CheckConstraint("CK_Cashflow_Amount", "[Amount] > 0");
                    table.CheckConstraint("CK_Cashflow_Cancellation", "([Cancelled]=0 AND [CancelledAt] IS NULL AND [CancelledBy] IS NULL) OR ([Cancelled]=1 AND [CancelledAt] IS NOT NULL AND [CancelledBy] IS NOT NULL AND LEN([CancellationReason])>=5)");
                    table.CheckConstraint("CK_Cashflow_Category", "[Category]='other' OR ([Direction]='income' AND [Category] IN ('disposal','funding')) OR ([Direction]='expense' AND [Category] IN ('purchase','repair','maintenance'))");
                    table.CheckConstraint("CK_Cashflow_Date", "[OccurredOn] BETWEEN '19000101' AND '22001231'");
                    table.CheckConstraint("CK_Cashflow_Direction", "[Direction] IN ('income','expense')");
                    table.ForeignKey(
                        name: "FK_CashflowEntries_AspNetUsers_CancelledBy",
                        column: x => x.CancelledBy,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CashflowEntries_AspNetUsers_CreatorId",
                        column: x => x.CreatorId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CashflowEntries_Rooms_RoomId",
                        column: x => x.RoomId,
                        principalTable: "Rooms",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_CashflowEntries_Units_UnitId",
                        column: x => x.UnitId,
                        principalTable: "Units",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_CashflowEntries_CancelledBy",
                table: "CashflowEntries",
                column: "CancelledBy");

            migrationBuilder.CreateIndex(
                name: "IX_CashflowEntries_CreatorId",
                table: "CashflowEntries",
                column: "CreatorId");

            migrationBuilder.CreateIndex(
                name: "IX_CashflowEntries_OccurredOn_Direction",
                table: "CashflowEntries",
                columns: new[] { "OccurredOn", "Direction" });

            migrationBuilder.CreateIndex(
                name: "IX_CashflowEntries_RoomId",
                table: "CashflowEntries",
                column: "RoomId");

            migrationBuilder.CreateIndex(
                name: "IX_CashflowEntries_UnitId_Direction_DocumentNumber",
                table: "CashflowEntries",
                columns: new[] { "UnitId", "Direction", "DocumentNumber" },
                unique: true,
                filter: "[Cancelled]=0");

            migrationBuilder.CreateIndex(
                name: "IX_CashflowEntries_UnitId_OccurredOn",
                table: "CashflowEntries",
                columns: new[] { "UnitId", "OccurredOn" });
            // Add only the new permissions, preserving existing grants and custom role settings.
            migrationBuilder.Sql("""
                INSERT INTO dbo.RolePermission (RoleCode,Permission)
                SELECT r.Code,p.Permission FROM dbo.Roles r
                CROSS JOIN (VALUES ('finance.record'),('finance.cancel')) p(Permission)
                WHERE r.Code='admin'
                AND NOT EXISTS(SELECT 1 FROM dbo.RolePermission old WHERE old.RoleCode=r.Code AND old.Permission=p.Permission);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("IF EXISTS(SELECT 1 FROM dbo.CashflowEntries) THROW 51001,'Cannot remove cash flow ledger while financial records exist.',1;");
            migrationBuilder.Sql("DELETE FROM dbo.RolePermission WHERE Permission IN('finance.record','finance.cancel');");
            migrationBuilder.DropTable(
                name: "CashflowEntries");
        }
    }
}
