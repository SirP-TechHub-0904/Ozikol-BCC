using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <inheritdoc />
    public partial class RemoveBcpCustomerCreditEntries : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_BcpUserGroupMemberships_AspNetUsers_ProfileId",
                table: "BcpUserGroupMemberships");

            migrationBuilder.DropForeignKey(
                name: "FK_BcpUserGroupMemberships_BcpUserGroups_BcpUserGroupId",
                table: "BcpUserGroupMemberships");

            migrationBuilder.DropTable(
                name: "BcpCustomerCreditEntries");

            migrationBuilder.AddColumn<string>(
                name: "CouponCode",
                table: "BcpProductOrders",
                type: "nvarchar(60)",
                maxLength: 60,
                nullable: true);

            migrationBuilder.AddColumn<Guid>(
                name: "CouponId",
                table: "BcpProductOrders",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CouponScope",
                table: "BcpProductOrders",
                type: "nvarchar(30)",
                maxLength: 30,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "BcpStoreCoupons",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Code = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false),
                    Title = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    CouponScope = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    DiscountType = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    DiscountValue = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    MaxDiscountCap = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: true),
                    MinimumOrderAmount = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: true),
                    MaxTotalUses = table.Column<int>(type: "int", nullable: true),
                    MaxUsesPerCustomer = table.Column<int>(type: "int", nullable: true),
                    UsedCount = table.Column<int>(type: "int", nullable: false),
                    TotalDiscountGranted = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    StartsAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    ExpiresAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    UpdatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpStoreCoupons", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "BcpStoreCouponRedemptions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BcpStoreCouponId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BcpProductOrderId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    OrderNumber = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false),
                    CouponCode = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false),
                    CouponScope = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    CustomerName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    CustomerEmail = table.Column<string>(type: "nvarchar(255)", maxLength: 255, nullable: false),
                    OrderSubtotal = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    ShippingFee = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    DiscountApplied = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    RedeemedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpStoreCouponRedemptions", x => x.Id);
                    table.ForeignKey(
                        name: "FK_BcpStoreCouponRedemptions_BcpStoreCoupons_BcpStoreCouponId",
                        column: x => x.BcpStoreCouponId,
                        principalTable: "BcpStoreCoupons",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_BcpStoreCouponRedemptions_BcpStoreCouponId_CustomerEmail",
                table: "BcpStoreCouponRedemptions",
                columns: new[] { "BcpStoreCouponId", "CustomerEmail" });

            migrationBuilder.CreateIndex(
                name: "IX_BcpStoreCoupons_Code",
                table: "BcpStoreCoupons",
                column: "Code",
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_BcpUserGroupMemberships_AspNetUsers_ProfileId",
                table: "BcpUserGroupMemberships",
                column: "ProfileId",
                principalTable: "AspNetUsers",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);

            migrationBuilder.AddForeignKey(
                name: "FK_BcpUserGroupMemberships_BcpUserGroups_BcpUserGroupId",
                table: "BcpUserGroupMemberships",
                column: "BcpUserGroupId",
                principalTable: "BcpUserGroups",
                principalColumn: "Id",
                onDelete: ReferentialAction.Restrict);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_BcpUserGroupMemberships_AspNetUsers_ProfileId",
                table: "BcpUserGroupMemberships");

            migrationBuilder.DropForeignKey(
                name: "FK_BcpUserGroupMemberships_BcpUserGroups_BcpUserGroupId",
                table: "BcpUserGroupMemberships");

            migrationBuilder.DropTable(
                name: "BcpStoreCouponRedemptions");

            migrationBuilder.DropTable(
                name: "BcpStoreCoupons");

            migrationBuilder.DropColumn(
                name: "CouponCode",
                table: "BcpProductOrders");

            migrationBuilder.DropColumn(
                name: "CouponId",
                table: "BcpProductOrders");

            migrationBuilder.DropColumn(
                name: "CouponScope",
                table: "BcpProductOrders");

            migrationBuilder.CreateTable(
                name: "BcpCustomerCreditEntries",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    BcpProductOrderId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CustomerEmail = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    CustomerName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    CustomerPhone = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: true),
                    CustomerUserId = table.Column<string>(type: "nvarchar(450)", maxLength: 450, nullable: true),
                    EntryType = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    FundingAccount = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: true),
                    Notes = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    OrderNumber = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: true),
                    PaymentMethod = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    ReceiptImageUrl = table.Column<string>(type: "nvarchar(800)", maxLength: 800, nullable: true),
                    RecordedBy = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: true),
                    ReferenceCode = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    ReviewedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    ReviewedBy = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: true),
                    Status = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpCustomerCreditEntries", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_BcpCreditEntries_EmailDate",
                table: "BcpCustomerCreditEntries",
                columns: new[] { "CustomerEmail", "CreatedAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_BcpCreditEntries_StatusDate",
                table: "BcpCustomerCreditEntries",
                columns: new[] { "Status", "CreatedAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_BcpCreditEntries_UserDate",
                table: "BcpCustomerCreditEntries",
                columns: new[] { "CustomerUserId", "CreatedAtUtc" });

            migrationBuilder.AddForeignKey(
                name: "FK_BcpUserGroupMemberships_AspNetUsers_ProfileId",
                table: "BcpUserGroupMemberships",
                column: "ProfileId",
                principalTable: "AspNetUsers",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_BcpUserGroupMemberships_BcpUserGroups_BcpUserGroupId",
                table: "BcpUserGroupMemberships",
                column: "BcpUserGroupId",
                principalTable: "BcpUserGroups",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }
    }
}
