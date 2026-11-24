using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using UniAssets.Infrastructure.Persistence;

#nullable disable

namespace UniAssets.SqlServer.Migrations.Migrations
{
    /// <summary>
    /// Bàn giao đi từng cấp Trường → Khoa → Bộ môn → Phòng: cấp khoa (vai trò Trưởng khoa) được lập, sửa, xóa,
    /// xác nhận và hủy phiếu bàn giao trong phạm vi khoa. Chỉ đổi dữ liệu quyền.
    /// </summary>
    [DbContext(typeof(UniAssetsDbContext))]
    [Migration("20261122090000_FacultyHierarchicalTransfers")]
    public partial class FacultyHierarchicalTransfers : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                INSERT INTO dbo.RolePermission (RoleCode,Permission)
                SELECT r.Code,p.Permission FROM dbo.Roles r
                CROSS JOIN (VALUES ('transfers.create'),('transfers.update'),('transfers.delete'),('transfers.confirm'),('transfers.cancel')) p(Permission)
                WHERE r.Code='faculty'
                AND NOT EXISTS(SELECT 1 FROM dbo.RolePermission old WHERE old.RoleCode=r.Code AND old.Permission=p.Permission);
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM dbo.RolePermission WHERE RoleCode='faculty' AND Permission IN('transfers.create','transfers.update','transfers.delete','transfers.confirm','transfers.cancel');");
        }
    }
}
