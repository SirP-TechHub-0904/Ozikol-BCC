using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Ozikol.MasterPersistence.EF.MasterSQL.Migrations
{
    /// <summary>
    /// Adds per-tenant <c>MaxImageFileSizeMb</c> (default 10 MB) and <c>MaxVideoFileSizeMb</c> (default 50 MB)
    /// media upload limits on <c>MasterTenantCatalogs</c>, configurable from Ozikol Central.
    /// </summary>
    public partial class AddTenantMediaFileSizeLimits : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "MaxImageFileSizeMb",
                table: "MasterTenantCatalogs",
                type: "int",
                nullable: false,
                defaultValue: 10);

            migrationBuilder.AddColumn<int>(
                name: "MaxVideoFileSizeMb",
                table: "MasterTenantCatalogs",
                type: "int",
                nullable: false,
                defaultValue: 50);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "MaxImageFileSizeMb",
                table: "MasterTenantCatalogs");

            migrationBuilder.DropColumn(
                name: "MaxVideoFileSizeMb",
                table: "MasterTenantCatalogs");
        }
    }
}
