using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Ozikol.MasterPersistence.EF.MasterSQL.Migrations
{
    /// <inheritdoc />
    public partial class AddTenantUserTerminology : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CustomerTermPlural",
                table: "MasterTenantCatalogs",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "CustomerTermSingular",
                table: "MasterTenantCatalogs",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "InternalUserTermPlural",
                table: "MasterTenantCatalogs",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "InternalUserTermSingular",
                table: "MasterTenantCatalogs",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: false,
                defaultValue: "");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CustomerTermPlural",
                table: "MasterTenantCatalogs");

            migrationBuilder.DropColumn(
                name: "CustomerTermSingular",
                table: "MasterTenantCatalogs");

            migrationBuilder.DropColumn(
                name: "InternalUserTermPlural",
                table: "MasterTenantCatalogs");

            migrationBuilder.DropColumn(
                name: "InternalUserTermSingular",
                table: "MasterTenantCatalogs");
        }
    }
}
