using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <inheritdoc />
    public partial class AddStoreDistanceDeliveryFields : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "DistanceUnit",
                table: "BcpTenantDeliverySettings",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: false,
                defaultValue: "km");

            migrationBuilder.AddColumn<decimal>(
                name: "InHouseMaxDeliveryDistance",
                table: "BcpTenantDeliverySettings",
                type: "decimal(10,2)",
                precision: 18,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "InHousePerDistanceUnitFee",
                table: "BcpTenantDeliverySettings",
                type: "decimal(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<double>(
                name: "StoreLatitude",
                table: "BcpTenantDeliverySettings",
                type: "float",
                nullable: true);

            migrationBuilder.AddColumn<double>(
                name: "StoreLongitude",
                table: "BcpTenantDeliverySettings",
                type: "float",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "DistanceUnit",
                table: "BcpTenantDeliverySettings");

            migrationBuilder.DropColumn(
                name: "InHouseMaxDeliveryDistance",
                table: "BcpTenantDeliverySettings");

            migrationBuilder.DropColumn(
                name: "InHousePerDistanceUnitFee",
                table: "BcpTenantDeliverySettings");

            migrationBuilder.DropColumn(
                name: "StoreLatitude",
                table: "BcpTenantDeliverySettings");

            migrationBuilder.DropColumn(
                name: "StoreLongitude",
                table: "BcpTenantDeliverySettings");
        }
    }
}
