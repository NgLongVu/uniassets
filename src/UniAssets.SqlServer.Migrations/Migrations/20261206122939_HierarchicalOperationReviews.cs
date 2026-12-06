using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace UniAssets.SqlServer.Migrations.Migrations
{
    /// <inheritdoc />
    public partial class HierarchicalOperationReviews : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "Review_FacultyAt",
                table: "RepairTickets",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_FacultyBy",
                table: "RepairTickets",
                type: "nvarchar(450)",
                maxLength: 450,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_FacultyName",
                table: "RepairTickets",
                type: "nvarchar(150)",
                maxLength: 150,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_FacultyUnitId",
                table: "RepairTickets",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_ReturnReason",
                table: "RepairTickets",
                type: "nvarchar(2000)",
                maxLength: 2000,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "Review_ReturnedAt",
                table: "RepairTickets",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_ReturnedBy",
                table: "RepairTickets",
                type: "nvarchar(450)",
                maxLength: 450,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "Review_SchoolAt",
                table: "RepairTickets",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_SchoolBy",
                table: "RepairTickets",
                type: "nvarchar(450)",
                maxLength: 450,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_SchoolName",
                table: "RepairTickets",
                type: "nvarchar(150)",
                maxLength: 150,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_Stage",
                table: "RepairTickets",
                type: "nvarchar(30)",
                maxLength: 30,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "Review_FacultyAt",
                table: "Inventories",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_FacultyBy",
                table: "Inventories",
                type: "nvarchar(450)",
                maxLength: 450,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_FacultyName",
                table: "Inventories",
                type: "nvarchar(150)",
                maxLength: 150,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_FacultyUnitId",
                table: "Inventories",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_ReturnReason",
                table: "Inventories",
                type: "nvarchar(2000)",
                maxLength: 2000,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "Review_ReturnedAt",
                table: "Inventories",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_ReturnedBy",
                table: "Inventories",
                type: "nvarchar(450)",
                maxLength: 450,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "Review_SchoolAt",
                table: "Inventories",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_SchoolBy",
                table: "Inventories",
                type: "nvarchar(450)",
                maxLength: 450,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_SchoolName",
                table: "Inventories",
                type: "nvarchar(150)",
                maxLength: 150,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_Stage",
                table: "Inventories",
                type: "nvarchar(30)",
                maxLength: 30,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "Review_FacultyAt",
                table: "AssetDisposals",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_FacultyBy",
                table: "AssetDisposals",
                type: "nvarchar(450)",
                maxLength: 450,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_FacultyName",
                table: "AssetDisposals",
                type: "nvarchar(150)",
                maxLength: 150,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_FacultyUnitId",
                table: "AssetDisposals",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_ReturnReason",
                table: "AssetDisposals",
                type: "nvarchar(2000)",
                maxLength: 2000,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "Review_ReturnedAt",
                table: "AssetDisposals",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_ReturnedBy",
                table: "AssetDisposals",
                type: "nvarchar(450)",
                maxLength: 450,
                nullable: true);

            migrationBuilder.AddColumn<DateTimeOffset>(
                name: "Review_SchoolAt",
                table: "AssetDisposals",
                type: "datetimeoffset",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_SchoolBy",
                table: "AssetDisposals",
                type: "nvarchar(450)",
                maxLength: 450,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_SchoolName",
                table: "AssetDisposals",
                type: "nvarchar(150)",
                maxLength: 150,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Review_Stage",
                table: "AssetDisposals",
                type: "nvarchar(30)",
                maxLength: 30,
                nullable: false,
                defaultValue: "");

            foreach (var table in new[] { "AssetDisposals", "Inventories", "RepairTickets" })
            {
                migrationBuilder.Sql($"""
                    ;WITH Ancestors AS (
                        SELECT Id AS Origin, Id, ParentId, Type, 0 AS Depth FROM dbo.Units
                        UNION ALL
                        SELECT a.Origin,u.Id,u.ParentId,u.Type,a.Depth+1
                        FROM Ancestors a JOIN dbo.Units u ON u.Id=a.ParentId WHERE a.Depth<100
                    ), Faculty AS (
                        SELECT Origin,Id,ROW_NUMBER() OVER(PARTITION BY Origin ORDER BY Depth) AS rn
                        FROM Ancestors WHERE Type='faculty'
                    )
                    UPDATE target SET Review_FacultyUnitId=f.Id
                    FROM dbo.[{table}] target LEFT JOIN Faculty f ON f.Origin=target.UnitId AND f.rn=1
                    OPTION(MAXRECURSION 200);
                    UPDATE dbo.[{table}] SET Review_Stage=CASE WHEN Review_FacultyUnitId IS NULL THEN 'school_pending' ELSE 'faculty_pending' END;
                    """);
            }
            migrationBuilder.Sql("""
                UPDATE dbo.AssetDisposals SET Review_Stage='legacy' WHERE Status<>'pending';
                UPDATE dbo.Inventories SET Review_Stage='legacy' WHERE Status='finalized';
                UPDATE dbo.RepairTickets SET Review_Stage='legacy'
                    WHERE Status<>'new' AND NOT(Status='received' AND RequiresHandover=1 AND SentAt IS NULL);
                UPDATE dbo.RepairTickets SET Status='new',TechnicianId=NULL,Version=NEWID()
                    WHERE Status='received' AND RequiresHandover=1 AND SentAt IS NULL;
                INSERT INTO dbo.RolePermission(RoleCode,Permission)
                SELECT r.Code,p.Permission FROM dbo.Roles r
                CROSS JOIN (VALUES ('disposals.reviewfaculty'),('inventories.reviewfaculty'),('repairs.reviewfaculty')) p(Permission)
                WHERE r.Code IN ('admin','faculty') AND NOT EXISTS(SELECT 1 FROM dbo.RolePermission x WHERE x.RoleCode=r.Code AND x.Permission=p.Permission);
                INSERT INTO dbo.RolePermission(RoleCode,Permission)
                SELECT r.Code,p.Permission FROM dbo.Roles r
                CROSS JOIN (VALUES ('disposals.reviewschool'),('inventories.reviewschool'),('repairs.reviewschool')) p(Permission)
                WHERE r.Code IN ('admin','manager') AND NOT EXISTS(SELECT 1 FROM dbo.RolePermission x WHERE x.RoleCode=r.Code AND x.Permission=p.Permission);
                INSERT INTO dbo.RolePermission(RoleCode,Permission)
                SELECT r.Code,p.Permission FROM dbo.Roles r
                CROSS JOIN (VALUES ('inventories.read'),('tickets.read'),('disposals.read')) p(Permission)
                WHERE r.Code='faculty' AND NOT EXISTS(SELECT 1 FROM dbo.RolePermission x WHERE x.RoleCode=r.Code AND x.Permission=p.Permission);
                INSERT INTO dbo.RolePermission(RoleCode,Permission)
                SELECT r.Code,p.Permission FROM dbo.Roles r
                CROSS JOIN (VALUES ('inventories.read'),('inventories.create'),('inventories.record'),('inventories.update'),('inventories.delete')) p(Permission)
                WHERE r.Code='department' AND NOT EXISTS(SELECT 1 FROM dbo.RolePermission x WHERE x.RoleCode=r.Code AND x.Permission=p.Permission);
                """);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM dbo.RolePermission WHERE Permission LIKE '%.reviewfaculty' OR Permission LIKE '%.reviewschool';");
            migrationBuilder.DropColumn(
                name: "Review_FacultyAt",
                table: "RepairTickets");

            migrationBuilder.DropColumn(
                name: "Review_FacultyBy",
                table: "RepairTickets");

            migrationBuilder.DropColumn(
                name: "Review_FacultyName",
                table: "RepairTickets");

            migrationBuilder.DropColumn(
                name: "Review_FacultyUnitId",
                table: "RepairTickets");

            migrationBuilder.DropColumn(
                name: "Review_ReturnReason",
                table: "RepairTickets");

            migrationBuilder.DropColumn(
                name: "Review_ReturnedAt",
                table: "RepairTickets");

            migrationBuilder.DropColumn(
                name: "Review_ReturnedBy",
                table: "RepairTickets");

            migrationBuilder.DropColumn(
                name: "Review_SchoolAt",
                table: "RepairTickets");

            migrationBuilder.DropColumn(
                name: "Review_SchoolBy",
                table: "RepairTickets");

            migrationBuilder.DropColumn(
                name: "Review_SchoolName",
                table: "RepairTickets");

            migrationBuilder.DropColumn(
                name: "Review_Stage",
                table: "RepairTickets");

            migrationBuilder.DropColumn(
                name: "Review_FacultyAt",
                table: "Inventories");

            migrationBuilder.DropColumn(
                name: "Review_FacultyBy",
                table: "Inventories");

            migrationBuilder.DropColumn(
                name: "Review_FacultyName",
                table: "Inventories");

            migrationBuilder.DropColumn(
                name: "Review_FacultyUnitId",
                table: "Inventories");

            migrationBuilder.DropColumn(
                name: "Review_ReturnReason",
                table: "Inventories");

            migrationBuilder.DropColumn(
                name: "Review_ReturnedAt",
                table: "Inventories");

            migrationBuilder.DropColumn(
                name: "Review_ReturnedBy",
                table: "Inventories");

            migrationBuilder.DropColumn(
                name: "Review_SchoolAt",
                table: "Inventories");

            migrationBuilder.DropColumn(
                name: "Review_SchoolBy",
                table: "Inventories");

            migrationBuilder.DropColumn(
                name: "Review_SchoolName",
                table: "Inventories");

            migrationBuilder.DropColumn(
                name: "Review_Stage",
                table: "Inventories");

            migrationBuilder.DropColumn(
                name: "Review_FacultyAt",
                table: "AssetDisposals");

            migrationBuilder.DropColumn(
                name: "Review_FacultyBy",
                table: "AssetDisposals");

            migrationBuilder.DropColumn(
                name: "Review_FacultyName",
                table: "AssetDisposals");

            migrationBuilder.DropColumn(
                name: "Review_FacultyUnitId",
                table: "AssetDisposals");

            migrationBuilder.DropColumn(
                name: "Review_ReturnReason",
                table: "AssetDisposals");

            migrationBuilder.DropColumn(
                name: "Review_ReturnedAt",
                table: "AssetDisposals");

            migrationBuilder.DropColumn(
                name: "Review_ReturnedBy",
                table: "AssetDisposals");

            migrationBuilder.DropColumn(
                name: "Review_SchoolAt",
                table: "AssetDisposals");

            migrationBuilder.DropColumn(
                name: "Review_SchoolBy",
                table: "AssetDisposals");

            migrationBuilder.DropColumn(
                name: "Review_SchoolName",
                table: "AssetDisposals");

            migrationBuilder.DropColumn(
                name: "Review_Stage",
                table: "AssetDisposals");
        }
    }
}
