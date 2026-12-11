using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <inheritdoc />
    public partial class RemoveBroadcastSmsFromTenant : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ByoSmsApiKey",
                table: "BcpBroadcastSettings");

            migrationBuilder.DropColumn(
                name: "ByoSmsProvider",
                table: "BcpBroadcastSettings");

            migrationBuilder.DropColumn(
                name: "ByoSmsSenderId",
                table: "BcpBroadcastSettings");

            migrationBuilder.DropColumn(
                name: "PlatformSenderId",
                table: "BcpBroadcastSettings");

            migrationBuilder.DropColumn(
                name: "PlatformSenderIdNote",
                table: "BcpBroadcastSettings");

            migrationBuilder.DropColumn(
                name: "PlatformSenderIdStatus",
                table: "BcpBroadcastSettings");

            migrationBuilder.DropColumn(
                name: "SmsMode",
                table: "BcpBroadcastSettings");

            migrationBuilder.DropColumn(
                name: "SmsUnitBalance",
                table: "BcpBroadcastSettings");

            migrationBuilder.DropColumn(
                name: "SmsOptOut",
                table: "BcpBroadcastContacts");

            migrationBuilder.AddColumn<bool>(
                name: "EnableProductExpiryDate",
                table: "BcpTenantDeliverySettings",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "ExpiryAlertEmail",
                table: "BcpTenantDeliverySettings",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "ExpiryAlertInApp",
                table: "BcpTenantDeliverySettings",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "ExpiryAlertMonthsBefore",
                table: "BcpTenantDeliverySettings",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<bool>(
                name: "ExpiryAlertPush",
                table: "BcpTenantDeliverySettings",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "StoreBusinessCategory",
                table: "BcpTenantDeliverySettings",
                type: "nvarchar(60)",
                maxLength: 60,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<DateTime>(
                name: "ExpiryAlertSentAtUtc",
                table: "BcpProducts",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ExpiryDate",
                table: "BcpProducts",
                type: "datetime2",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "EnableProductExpiryDate",
                table: "BcpTenantDeliverySettings");

            migrationBuilder.DropColumn(
                name: "ExpiryAlertEmail",
                table: "BcpTenantDeliverySettings");

            migrationBuilder.DropColumn(
                name: "ExpiryAlertInApp",
                table: "BcpTenantDeliverySettings");

            migrationBuilder.DropColumn(
                name: "ExpiryAlertMonthsBefore",
                table: "BcpTenantDeliverySettings");

            migrationBuilder.DropColumn(
                name: "ExpiryAlertPush",
                table: "BcpTenantDeliverySettings");

            migrationBuilder.DropColumn(
                name: "StoreBusinessCategory",
                table: "BcpTenantDeliverySettings");

            migrationBuilder.DropColumn(
                name: "ExpiryAlertSentAtUtc",
                table: "BcpProducts");

            migrationBuilder.DropColumn(
                name: "ExpiryDate",
                table: "BcpProducts");

            migrationBuilder.AddColumn<string>(
                name: "ByoSmsApiKey",
                table: "BcpBroadcastSettings",
                type: "nvarchar(1000)",
                maxLength: 1000,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ByoSmsProvider",
                table: "BcpBroadcastSettings",
                type: "nvarchar(40)",
                maxLength: 40,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "ByoSmsSenderId",
                table: "BcpBroadcastSettings",
                type: "nvarchar(15)",
                maxLength: 15,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PlatformSenderId",
                table: "BcpBroadcastSettings",
                type: "nvarchar(11)",
                maxLength: 11,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PlatformSenderIdNote",
                table: "BcpBroadcastSettings",
                type: "nvarchar(400)",
                maxLength: 400,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PlatformSenderIdStatus",
                table: "BcpBroadcastSettings",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "SmsMode",
                table: "BcpBroadcastSettings",
                type: "nvarchar(40)",
                maxLength: 40,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<int>(
                name: "SmsUnitBalance",
                table: "BcpBroadcastSettings",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<bool>(
                name: "SmsOptOut",
                table: "BcpBroadcastContacts",
                type: "bit",
                nullable: false,
                defaultValue: false);
        }
    }
}
