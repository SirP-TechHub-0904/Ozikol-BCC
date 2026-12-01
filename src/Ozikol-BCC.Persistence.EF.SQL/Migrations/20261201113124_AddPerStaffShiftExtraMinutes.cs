using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <inheritdoc />
    public partial class AddPerStaffShiftExtraMinutes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "ExtraMinutesApproved",
                table: "BcpShiftAssignments",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ExtraMinutesNote",
                table: "BcpShiftAssignments",
                type: "nvarchar(1000)",
                maxLength: 1000,
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "ExtraMinutesRequested",
                table: "BcpShiftAssignments",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<DateTime>(
                name: "ExtraMinutesRequestedAtUtc",
                table: "BcpShiftAssignments",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ExtraMinutesReviewedAtUtc",
                table: "BcpShiftAssignments",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ExtraMinutesReviewedBy",
                table: "BcpShiftAssignments",
                type: "nvarchar(150)",
                maxLength: 150,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ExtraMinutesStatus",
                table: "BcpShiftAssignments",
                type: "nvarchar(30)",
                maxLength: 30,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ExtraMinutesApproved",
                table: "BcpShiftAssignments");

            migrationBuilder.DropColumn(
                name: "ExtraMinutesNote",
                table: "BcpShiftAssignments");

            migrationBuilder.DropColumn(
                name: "ExtraMinutesRequested",
                table: "BcpShiftAssignments");

            migrationBuilder.DropColumn(
                name: "ExtraMinutesRequestedAtUtc",
                table: "BcpShiftAssignments");

            migrationBuilder.DropColumn(
                name: "ExtraMinutesReviewedAtUtc",
                table: "BcpShiftAssignments");

            migrationBuilder.DropColumn(
                name: "ExtraMinutesReviewedBy",
                table: "BcpShiftAssignments");

            migrationBuilder.DropColumn(
                name: "ExtraMinutesStatus",
                table: "BcpShiftAssignments");
        }
    }
}
