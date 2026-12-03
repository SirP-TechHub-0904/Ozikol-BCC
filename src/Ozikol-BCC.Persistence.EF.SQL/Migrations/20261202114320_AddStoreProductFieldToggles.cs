using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <inheritdoc />
    public partial class AddStoreProductFieldToggles : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "EnableProductSkuAndBarcode",
                table: "BcpTenantDeliverySettings",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "EnableProductWeight",
                table: "BcpTenantDeliverySettings",
                type: "bit",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "EnableProductSkuAndBarcode",
                table: "BcpTenantDeliverySettings");

            migrationBuilder.DropColumn(
                name: "EnableProductWeight",
                table: "BcpTenantDeliverySettings");
        }
    }
}
