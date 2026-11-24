using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using UniAssets.Infrastructure.Persistence;

#nullable disable

namespace UniAssets.SqlServer.Migrations.Migrations
{
    /// <summary>
    /// Chỉ mục ngày tạo cho bảng Transfers: danh sách phiếu bàn giao sắp theo ngày tạo không phải sắp xếp cả bảng,
    /// tránh chờ cấp bộ nhớ (RESOURCE_SEMAPHORE) làm trang Bàn giao tải chậm hàng chục giây.
    /// </summary>
    [DbContext(typeof(UniAssetsDbContext))]
    [Migration("20261204120000_TransferCreatedAtIndex")]
    public partial class TransferCreatedAtIndex : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateIndex(name: "IX_Transfers_CreatedAt", table: "Transfers", column: "CreatedAt");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(name: "IX_Transfers_CreatedAt", table: "Transfers");
        }
    }
}
