using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Ozikol.MasterPersistence.EF.MasterSQL.Migrations
{
    /// <inheritdoc />
    public partial class AddKudiBalanceToMasterPlatformSettings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "PlatformKudiSmsBalance",
                table: "MasterPlatformSettings",
                type: "nvarchar(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "PlatformKudiSmsBalanceUpdatedUtc",
                table: "MasterPlatformSettings",
                type: "datetime2",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PlatformKudiSmsBalance",
                table: "MasterPlatformSettings");

            migrationBuilder.DropColumn(
                name: "PlatformKudiSmsBalanceUpdatedUtc",
                table: "MasterPlatformSettings");
        }
    }
}
