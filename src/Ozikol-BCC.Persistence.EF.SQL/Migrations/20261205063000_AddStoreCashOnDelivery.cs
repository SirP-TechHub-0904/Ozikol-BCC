using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <summary>
    /// Adds <c>EnableCashOnDelivery</c> (default false) on <c>BcpTenantPaymentSettings</c>
    /// so Store Admins can independently toggle Cash on Delivery for delivered storefront orders.
    /// </summary>
    public partial class AddStoreCashOnDelivery : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "EnableCashOnDelivery",
                table: "BcpTenantPaymentSettings",
                type: "bit",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "EnableCashOnDelivery",
                table: "BcpTenantPaymentSettings");
        }
    }
}
