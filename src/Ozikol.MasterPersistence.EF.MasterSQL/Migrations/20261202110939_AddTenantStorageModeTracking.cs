using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Ozikol.MasterPersistence.EF.MasterSQL.Migrations
{
    /// <inheritdoc />
    public partial class AddTenantStorageModeTracking : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CustomStorageLabel",
                table: "MasterTenantCatalogs",
                type: "nvarchar(150)",
                maxLength: 150,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CustomStorageProvider",
                table: "MasterTenantCatalogs",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<long>(
                name: "StorageUsedBytes",
                table: "MasterTenantCatalogs",
                type: "bigint",
                nullable: false,
                defaultValue: 0L);

            migrationBuilder.AddColumn<bool>(
                name: "UsesCustomStorage",
                table: "MasterTenantCatalogs",
                type: "bit",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CustomStorageLabel",
                table: "MasterTenantCatalogs");

            migrationBuilder.DropColumn(
                name: "CustomStorageProvider",
                table: "MasterTenantCatalogs");

            migrationBuilder.DropColumn(
                name: "StorageUsedBytes",
                table: "MasterTenantCatalogs");

            migrationBuilder.DropColumn(
                name: "UsesCustomStorage",
                table: "MasterTenantCatalogs");
        }
    }
}
