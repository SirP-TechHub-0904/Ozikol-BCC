using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <inheritdoc />
    public partial class AddAlertSoundPreferences : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "BcpAlertSoundPreferences",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EventKey = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    MasterAlertToneId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    IsEnabled = table.Column<bool>(type: "bit", nullable: false),
                    RepeatMode = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    RepeatIntervalSeconds = table.Column<int>(type: "int", nullable: false),
                    VolumePercent = table.Column<int>(type: "int", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpAlertSoundPreferences", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_BcpAlertSoundPreferences_EventKey",
                table: "BcpAlertSoundPreferences",
                column: "EventKey",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "BcpAlertSoundPreferences");
        }
    }
}
