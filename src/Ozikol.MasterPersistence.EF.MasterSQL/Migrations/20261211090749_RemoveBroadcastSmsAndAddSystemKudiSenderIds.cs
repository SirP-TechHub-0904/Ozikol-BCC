using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Ozikol.MasterPersistence.EF.MasterSQL.Migrations
{
    /// <inheritdoc />
    public partial class RemoveBroadcastSmsAndAddSystemKudiSenderIds : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "PlatformKudiDomesticSenderId",
                table: "MasterPlatformSettings",
                type: "nvarchar(15)",
                maxLength: 15,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PlatformKudiInternationalSenderId",
                table: "MasterPlatformSettings",
                type: "nvarchar(15)",
                maxLength: 15,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PlatformKudiSmsToken",
                table: "MasterPlatformSettings",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PlatformKudiDomesticSenderId",
                table: "MasterPlatformSettings");

            migrationBuilder.DropColumn(
                name: "PlatformKudiInternationalSenderId",
                table: "MasterPlatformSettings");

            migrationBuilder.DropColumn(
                name: "PlatformKudiSmsToken",
                table: "MasterPlatformSettings");
        }
    }
}
