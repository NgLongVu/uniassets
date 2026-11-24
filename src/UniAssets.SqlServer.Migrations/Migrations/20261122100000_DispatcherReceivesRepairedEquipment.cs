using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using UniAssets.Infrastructure.Persistence;

#nullable disable

namespace UniAssets.SqlServer.Migrations.Migrations
{
    /// <summary>
    /// Ai giao thiết bị đi sửa thì người đó nhận lại: cán bộ quản lý (người phân công, ký biên bản giao) nộp biên bản trả
    /// và xác nhận nhận lại; cán bộ bộ môn không còn quyền xác nhận kết thúc sửa chữa. Chỉ đổi dữ liệu quyền.
    /// </summary>
    [DbContext(typeof(UniAssetsDbContext))]
    [Migration("20261122100000_DispatcherReceivesRepairedEquipment")]
    public partial class DispatcherReceivesRepairedEquipment : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM dbo.RolePermission WHERE RoleCode='department' AND Permission='repairs.confirm';");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                INSERT INTO dbo.RolePermission (RoleCode,Permission)
                SELECT r.Code,'repairs.confirm' FROM dbo.Roles r
                WHERE r.Code='department'
                AND NOT EXISTS(SELECT 1 FROM dbo.RolePermission old WHERE old.RoleCode=r.Code AND old.Permission='repairs.confirm');
                """);
        }
    }
}
