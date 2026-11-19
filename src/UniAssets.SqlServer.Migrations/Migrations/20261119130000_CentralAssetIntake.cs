using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using UniAssets.Infrastructure.Persistence;

#nullable disable

namespace UniAssets.SqlServer.Migrations.Migrations
{
    /// <summary>
    /// Tài sản được nhập ở cấp trường rồi bàn giao xuống bộ môn: cán bộ bộ môn không còn quyền thêm, sửa hồ sơ hoặc xóa tài sản,
    /// nhưng được xác nhận nhận lại thiết bị của đơn vị mình sau sửa chữa. Chỉ đổi dữ liệu quyền.
    /// </summary>
    [DbContext(typeof(UniAssetsDbContext))]
    [Migration("20261119130000_CentralAssetIntake")]
    public partial class CentralAssetIntake : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM dbo.RolePermission WHERE RoleCode='department' AND Permission IN('assets.create','assets.update','assets.delete');");
            migrationBuilder.Sql("""
                INSERT INTO dbo.RolePermission (RoleCode,Permission)
                SELECT r.Code,'repairs.confirm' FROM dbo.Roles r
                WHERE r.Code='department'
                AND NOT EXISTS(SELECT 1 FROM dbo.RolePermission old WHERE old.RoleCode=r.Code AND old.Permission='repairs.confirm');
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM dbo.RolePermission WHERE RoleCode='department' AND Permission='repairs.confirm';");
            migrationBuilder.Sql("""
                INSERT INTO dbo.RolePermission (RoleCode,Permission)
                SELECT r.Code,p.Permission FROM dbo.Roles r
                CROSS JOIN (VALUES ('assets.create'),('assets.update'),('assets.delete')) p(Permission)
                WHERE r.Code='department'
                AND NOT EXISTS(SELECT 1 FROM dbo.RolePermission old WHERE old.RoleCode=r.Code AND old.Permission=p.Permission);
                """);
        }
    }
}
