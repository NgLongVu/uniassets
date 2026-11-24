using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace UniAssets.SqlServer.Migrations.Migrations
{
    /// <inheritdoc />
    public partial class EquipmentLifecycle : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "RepairOutcome",
                table: "RepairTickets",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "RequiresHandover",
                table: "RepairTickets",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "ReturnedAt",
                table: "RepairTickets",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ReturnedTo",
                table: "RepairTickets",
                type: "nvarchar(450)",
                maxLength: 450,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "SentAt",
                table: "RepairTickets",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SentBy",
                table: "RepairTickets",
                type: "nvarchar(450)",
                maxLength: 450,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ReceiptReference",
                table: "Assets",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<DateOnly>(
                name: "ReceivedOn",
                table: "Assets",
                type: "date",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SerialNumber",
                table: "Assets",
                type: "nvarchar(150)",
                maxLength: 150,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ContractNumber",
                table: "AssetDisposals",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "InspectedAt",
                table: "AssetDisposals",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "InspectedStatus",
                table: "AssetDisposals",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "InspectionResult",
                table: "AssetDisposals",
                type: "nvarchar(2000)",
                maxLength: 2000,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "RepairDocuments",
                columns: table => new
                {
                    TicketId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Stage = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    Content = table.Column<byte[]>(type: "varbinary(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RepairDocuments", x => new { x.TicketId, x.Stage });
                    table.ForeignKey(
                        name: "FK_RepairDocuments_RepairTickets_TicketId",
                        column: x => x.TicketId,
                        principalTable: "RepairTickets",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "RepairDocuments");

            migrationBuilder.DropColumn(
                name: "RepairOutcome",
                table: "RepairTickets");

            migrationBuilder.DropColumn(
                name: "RequiresHandover",
                table: "RepairTickets");

            migrationBuilder.DropColumn(
                name: "ReturnedAt",
                table: "RepairTickets");

            migrationBuilder.DropColumn(
                name: "ReturnedTo",
                table: "RepairTickets");

            migrationBuilder.DropColumn(
                name: "SentAt",
                table: "RepairTickets");

            migrationBuilder.DropColumn(
                name: "SentBy",
                table: "RepairTickets");

            migrationBuilder.DropColumn(
                name: "ReceiptReference",
                table: "Assets");

            migrationBuilder.DropColumn(
                name: "ReceivedOn",
                table: "Assets");

            migrationBuilder.DropColumn(
                name: "SerialNumber",
                table: "Assets");

            migrationBuilder.DropColumn(
                name: "ContractNumber",
                table: "AssetDisposals");

            migrationBuilder.DropColumn(
                name: "InspectedAt",
                table: "AssetDisposals");

            migrationBuilder.DropColumn(
                name: "InspectedStatus",
                table: "AssetDisposals");

            migrationBuilder.DropColumn(
                name: "InspectionResult",
                table: "AssetDisposals");
        }
    }
}
