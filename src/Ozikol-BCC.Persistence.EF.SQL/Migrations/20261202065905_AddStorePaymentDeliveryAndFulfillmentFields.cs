using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <inheritdoc />
    public partial class AddStorePaymentDeliveryAndFulfillmentFields : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "AvailableForDelivery",
                table: "BcpProducts",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "AvailableForPickup",
                table: "BcpProducts",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "AvailableForPos",
                table: "BcpProducts",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "ProductAttributesJson",
                table: "BcpProducts",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ProductOptionsJson",
                table: "BcpProducts",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "TaxCategory",
                table: "BcpProducts",
                type: "nvarchar(30)",
                maxLength: 30,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "CourierProvider",
                table: "BcpProductOrders",
                type: "nvarchar(30)",
                maxLength: 30,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "CourierQuotedFee",
                table: "BcpProductOrders",
                type: "decimal(18,2)",
                precision: 18,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CourierStatus",
                table: "BcpProductOrders",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CourierTrackingUrl",
                table: "BcpProductOrders",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CustomerOrderNotes",
                table: "BcpProductOrders",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ExternalCourierJobId",
                table: "BcpProductOrders",
                type: "nvarchar(120)",
                maxLength: 120,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ExternalPaymentIntentId",
                table: "BcpProductOrders",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ExternalRefundId",
                table: "BcpProductOrders",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "FulfillmentType",
                table: "BcpProductOrders",
                type: "nvarchar(40)",
                maxLength: 40,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "OrderChannel",
                table: "BcpProductOrders",
                type: "nvarchar(30)",
                maxLength: 30,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<string>(
                name: "PaymentProvider",
                table: "BcpProductOrders",
                type: "nvarchar(40)",
                maxLength: 40,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PickupCode",
                table: "BcpProductOrders",
                type: "nvarchar(16)",
                maxLength: 16,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RefundReason",
                table: "BcpProductOrders",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "RefundedAmount",
                table: "BcpProductOrders",
                type: "decimal(18,2)",
                precision: 18,
                scale: 2,
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<DateTime>(
                name: "RefundedAtUtc",
                table: "BcpProductOrders",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ScheduledForUtc",
                table: "BcpProductOrders",
                type: "datetime2",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "BcpTenantDeliverySettings",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    StorefrontEnabled = table.Column<bool>(type: "bit", nullable: false),
                    StoreOperatingMode = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    HasCompletedModeSetup = table.Column<bool>(type: "bit", nullable: false),
                    StoreDisplayName = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    ShowInNavbar = table.Column<bool>(type: "bit", nullable: false),
                    ShowInFooter = table.Column<bool>(type: "bit", nullable: false),
                    AveragePrepTimeMinutes = table.Column<int>(type: "int", nullable: false),
                    TemporarilyPaused = table.Column<bool>(type: "bit", nullable: false),
                    PauseNoticeMessage = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    OpeningHoursJson = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    EnableClickAndCollect = table.Column<bool>(type: "bit", nullable: false),
                    PickupAddressLine1 = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: true),
                    PickupCity = table.Column<string>(type: "nvarchar(100)", maxLength: 100, nullable: true),
                    PickupPostalCode = table.Column<string>(type: "nvarchar(25)", maxLength: 25, nullable: true),
                    PickupCountry = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: true),
                    PickupContactPhone = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: true),
                    PickupInstructions = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    EnableInHouseDelivery = table.Column<bool>(type: "bit", nullable: false),
                    InHouseAllowedPostalCodes = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    InHouseFlatFee = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    InHouseMinOrderAmount = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    FreeDeliveryThreshold = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: true),
                    EnableThirdPartyDelivery = table.Column<bool>(type: "bit", nullable: false),
                    ActiveCourierProvider = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    StuartClientId = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    StuartClientSecret = table.Column<string>(type: "nvarchar(512)", maxLength: 512, nullable: true),
                    StuartEnvironment = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    GophrApiKey = table.Column<string>(type: "nvarchar(512)", maxLength: 512, nullable: true),
                    GophrEnvironment = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    CourierFeeRule = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    CourierCustomerFeeAdjustment = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    AutoDispatchCourier = table.Column<bool>(type: "bit", nullable: false),
                    TaxEnabled = table.Column<bool>(type: "bit", nullable: false),
                    TaxLabel = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    TaxRegistrationNumber = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: true),
                    DefaultTaxRatePercent = table.Column<decimal>(type: "decimal(5,2)", precision: 18, scale: 2, nullable: false),
                    PricesIncludeTax = table.Column<bool>(type: "bit", nullable: false),
                    RefundWindowDays = table.Column<int>(type: "int", nullable: false),
                    RefundPolicyText = table.Column<string>(type: "nvarchar(1500)", maxLength: 1500, nullable: true),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpTenantDeliverySettings", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "BcpTenantPaymentSettings",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    StripeEnabled = table.Column<bool>(type: "bit", nullable: false),
                    StripePublishableKey = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    StripeSecretKey = table.Column<string>(type: "nvarchar(512)", maxLength: 512, nullable: true),
                    StripeWebhookSecret = table.Column<string>(type: "nvarchar(512)", maxLength: 512, nullable: true),
                    StripeMode = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    PayPalEnabled = table.Column<bool>(type: "bit", nullable: false),
                    PayPalClientId = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    PayPalClientSecret = table.Column<string>(type: "nvarchar(512)", maxLength: 512, nullable: true),
                    PayPalEnvironment = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    PaystackEnabled = table.Column<bool>(type: "bit", nullable: false),
                    PaystackPublicKey = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    PaystackSecretKey = table.Column<string>(type: "nvarchar(512)", maxLength: 512, nullable: true),
                    FlutterwaveEnabled = table.Column<bool>(type: "bit", nullable: false),
                    FlutterwavePublicKey = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: true),
                    FlutterwaveSecretKey = table.Column<string>(type: "nvarchar(512)", maxLength: 512, nullable: true),
                    FlutterwaveEncryptionKey = table.Column<string>(type: "nvarchar(512)", maxLength: 512, nullable: true),
                    EnablePayAtCounter = table.Column<bool>(type: "bit", nullable: false),
                    EnableBankTransfer = table.Column<bool>(type: "bit", nullable: false),
                    BankTransferInstructions = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: true),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpTenantPaymentSettings", x => x.Id);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "BcpTenantDeliverySettings");

            migrationBuilder.DropTable(
                name: "BcpTenantPaymentSettings");

            migrationBuilder.DropColumn(
                name: "AvailableForDelivery",
                table: "BcpProducts");

            migrationBuilder.DropColumn(
                name: "AvailableForPickup",
                table: "BcpProducts");

            migrationBuilder.DropColumn(
                name: "AvailableForPos",
                table: "BcpProducts");

            migrationBuilder.DropColumn(
                name: "ProductAttributesJson",
                table: "BcpProducts");

            migrationBuilder.DropColumn(
                name: "ProductOptionsJson",
                table: "BcpProducts");

            migrationBuilder.DropColumn(
                name: "TaxCategory",
                table: "BcpProducts");

            migrationBuilder.DropColumn(
                name: "CourierProvider",
                table: "BcpProductOrders");

            migrationBuilder.DropColumn(
                name: "CourierQuotedFee",
                table: "BcpProductOrders");

            migrationBuilder.DropColumn(
                name: "CourierStatus",
                table: "BcpProductOrders");

            migrationBuilder.DropColumn(
                name: "CourierTrackingUrl",
                table: "BcpProductOrders");

            migrationBuilder.DropColumn(
                name: "CustomerOrderNotes",
                table: "BcpProductOrders");

            migrationBuilder.DropColumn(
                name: "ExternalCourierJobId",
                table: "BcpProductOrders");

            migrationBuilder.DropColumn(
                name: "ExternalPaymentIntentId",
                table: "BcpProductOrders");

            migrationBuilder.DropColumn(
                name: "ExternalRefundId",
                table: "BcpProductOrders");

            migrationBuilder.DropColumn(
                name: "FulfillmentType",
                table: "BcpProductOrders");

            migrationBuilder.DropColumn(
                name: "OrderChannel",
                table: "BcpProductOrders");

            migrationBuilder.DropColumn(
                name: "PaymentProvider",
                table: "BcpProductOrders");

            migrationBuilder.DropColumn(
                name: "PickupCode",
                table: "BcpProductOrders");

            migrationBuilder.DropColumn(
                name: "RefundReason",
                table: "BcpProductOrders");

            migrationBuilder.DropColumn(
                name: "RefundedAmount",
                table: "BcpProductOrders");

            migrationBuilder.DropColumn(
                name: "RefundedAtUtc",
                table: "BcpProductOrders");

            migrationBuilder.DropColumn(
                name: "ScheduledForUtc",
                table: "BcpProductOrders");
        }
    }
}
