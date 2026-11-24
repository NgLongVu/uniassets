using System.Reflection;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using UniAssets.Infrastructure.Persistence;

#nullable disable

namespace UniAssets.SqlServer.Migrations.Migrations
{
    /// <summary>
    /// Bỏ sổ thu chi: xóa bảng CashflowEntries và các quyền finance.record, finance.cancel.
    /// Dữ liệu thu chi bị xóa cùng bảng; sao lưu database trước khi áp dụng nếu cần giữ lại.
    /// </summary>
    [DbContext(typeof(UniAssetsDbContext))]
    [Migration("20261204090000_RemoveCashflowLedger")]
    public partial class RemoveCashflowLedger : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("DELETE FROM dbo.RolePermission WHERE Permission IN('finance.record','finance.cancel');");
            migrationBuilder.DropTable(name: "CashflowEntries");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Tạo lại bảng rỗng và quyền đúng như migration CashflowLedger ban đầu (không khôi phục dữ liệu đã xóa).
            typeof(CashflowLedger).GetMethod("Up", BindingFlags.Instance | BindingFlags.NonPublic)!
                .Invoke(new CashflowLedger(), [migrationBuilder]);
        }
    }
}
