using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace UniAssets.SqlServer.Migrations.Migrations
{
    /// <inheritdoc />
    public partial class UnverifiedImportedAssets : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Asset_Status",
                table: "Assets");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Asset_Status",
                table: "Assets",
                sql: "\"Status\" IN ('unverified','good','broken','repair','retired')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_Asset_Status",
                table: "Assets");

            migrationBuilder.AddCheckConstraint(
                name: "CK_Asset_Status",
                table: "Assets",
                sql: "\"Status\" IN ('good','broken','repair','retired')");
        }
    }
}
