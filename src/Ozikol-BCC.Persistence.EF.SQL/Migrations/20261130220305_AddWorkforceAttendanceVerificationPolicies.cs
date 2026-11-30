using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <inheritdoc />
    public partial class AddWorkforceAttendanceVerificationPolicies : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "EnforceGeofenceClockInOut",
                table: "BcpWorkforcePolicySettings",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "RequireBiometricClockIn",
                table: "BcpWorkforcePolicySettings",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "RequireFacialSnapshotClockIn",
                table: "BcpWorkforcePolicySettings",
                type: "bit",
                nullable: false,
                defaultValue: false);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "EnforceGeofenceClockInOut",
                table: "BcpWorkforcePolicySettings");

            migrationBuilder.DropColumn(
                name: "RequireBiometricClockIn",
                table: "BcpWorkforcePolicySettings");

            migrationBuilder.DropColumn(
                name: "RequireFacialSnapshotClockIn",
                table: "BcpWorkforcePolicySettings");
        }
    }
}
