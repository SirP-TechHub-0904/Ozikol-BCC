using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <summary>
    /// Adds <c>EnablePosCashChangeCalculator</c> (default true) on <c>BcpTenantDeliverySettings</c>
    /// so Store Admins can enable or disable the Cash Tendered &amp; Change Given calculator in Walk-In Counter POS.
    /// </summary>
    public partial class AddPosCashChangeToggle : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "EnablePosCashChangeCalculator",
                table: "BcpTenantDeliverySettings",
                type: "bit",
                nullable: false,
                defaultValue: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "EnablePosCashChangeCalculator",
                table: "BcpTenantDeliverySettings");
        }
    }
}
