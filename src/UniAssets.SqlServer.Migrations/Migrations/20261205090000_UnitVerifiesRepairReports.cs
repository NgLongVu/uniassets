using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using UniAssets.Infrastructure.Persistence;

#nullable disable

namespace UniAssets.SqlServer.Migrations.Migrations
{
    /// <summary>
    /// Báo hỏng của giảng viên phải được đơn vị sử dụng (cán bộ bộ môn/đơn vị) xác nhận trước khi phân công.
    /// Phiếu đã có coi như đã xác nhận để không chặn việc đang xử lý. Quyền tickets.verify cấp cho quản trị, quản lý và cán bộ đơn vị.
    /// </summary>
    [DbContext(typeof(UniAssetsDbContext))]
    [Migration("20261205090000_UnitVerifiesRepairReports")]
    public partial class UnitVerifiesRepairReports : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTimeOffset>(name: "VerifiedAt", table: "RepairTickets", type: "datetimeoffset", nullable: true);
            migrationBuilder.AddColumn<string>(name: "VerifiedBy", table: "RepairTickets", type: "nvarchar(450)", maxLength: 450, nullable: true);
            migrationBuilder.Sql("UPDATE dbo.RepairTickets SET VerifiedAt = CreatedAt, VerifiedBy = CreatorId WHERE VerifiedAt IS NULL;");
            migrationBuilder.Sql("""
                INSERT INTO dbo.RolePermission (RoleCode,Permission)
                SELECT r.Code,'tickets.verify' FROM dbo.Roles r
                WHERE r.Code IN ('admin','manager','department')
                AND NOT EXISTS(SELECT 1 FROM dbo.RolePermission old WHERE old.RoleCode=r.Code AND old.Permission='tickets.verify');
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM dbo.RolePermission WHERE Permission='tickets.verify';");
            migrationBuilder.DropColumn(name: "VerifiedBy", table: "RepairTickets");
            migrationBuilder.DropColumn(name: "VerifiedAt", table: "RepairTickets");
        }
    }
}
