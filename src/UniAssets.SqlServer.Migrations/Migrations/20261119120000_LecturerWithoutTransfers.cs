using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using UniAssets.Infrastructure.Persistence;

#nullable disable

namespace UniAssets.SqlServer.Migrations.Migrations
{
    /// <summary>Giảng viên không còn quyền lập, sửa, xóa hoặc xem phiếu bàn giao. Chỉ đổi dữ liệu quyền, không đổi schema.</summary>
    [DbContext(typeof(UniAssetsDbContext))]
    [Migration("20261119120000_LecturerWithoutTransfers")]
    public partial class LecturerWithoutTransfers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM dbo.RolePermission WHERE RoleCode='lecturer' AND Permission LIKE 'transfers.%';");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                INSERT INTO dbo.RolePermission (RoleCode,Permission)
                SELECT r.Code,p.Permission FROM dbo.Roles r
                CROSS JOIN (VALUES ('transfers.read'),('transfers.create'),('transfers.update'),('transfers.delete')) p(Permission)
                WHERE r.Code='lecturer'
                AND NOT EXISTS(SELECT 1 FROM dbo.RolePermission old WHERE old.RoleCode=r.Code AND old.Permission=p.Permission);
                """);
        }
    }
}
