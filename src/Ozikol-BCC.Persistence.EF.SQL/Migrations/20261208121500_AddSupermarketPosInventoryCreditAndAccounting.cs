using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <summary>
    /// Adds 200k-scale Product indexing (<c>CostPrice</c>, <c>SortOrder</c>, <c>Barcode</c>/<c>Sku</c> indexes),
    /// <c>BcpProductOrderItems.UnitCostPrice</c>, <c>BcpInventoryMovements</c>, <c>BcpCustomerCreditEntries</c>,
    /// <c>BcpExpenseCategories</c>, <c>BcpExpenses</c>, and <c>BcpCashBankTransactions</c>.
    /// </summary>
    public partial class AddSupermarketPosInventoryCreditAndAccounting : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            // Drop pre-existing indexes if StoreSchemaInitializer created them before this EF migration ran
            migrationBuilder.Sql(@"
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_BcpProducts_Sku' AND object_id = OBJECT_ID(N'[dbo].[BcpProducts]'))
    DROP INDEX [IX_BcpProducts_Sku] ON [dbo].[BcpProducts];
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_BcpProducts_Barcode' AND object_id = OBJECT_ID(N'[dbo].[BcpProducts]'))
    DROP INDEX [IX_BcpProducts_Barcode] ON [dbo].[BcpProducts];
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_BcpProducts_CatalogSort' AND object_id = OBJECT_ID(N'[dbo].[BcpProducts]'))
    DROP INDEX [IX_BcpProducts_CatalogSort] ON [dbo].[BcpProducts];
");

            migrationBuilder.AddColumn<decimal>(
                name: "CostPrice",
                table: "BcpProducts",
                type: "decimal(18,2)",
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.AddColumn<int>(
                name: "SortOrder",
                table: "BcpProducts",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AlterColumn<string>(
                name: "Sku",
                table: "BcpProducts",
                type: "nvarchar(120)",
                maxLength: 120,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(max)",
                oldNullable: true);

            migrationBuilder.AlterColumn<string>(
                name: "Barcode",
                table: "BcpProducts",
                type: "nvarchar(120)",
                maxLength: 120,
                nullable: true,
                oldClrType: typeof(string),
                oldType: "nvarchar(max)",
                oldNullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "UnitCostPrice",
                table: "BcpProductOrderItems",
                type: "decimal(18,2)",
                nullable: false,
                defaultValue: 0m);

            migrationBuilder.CreateTable(
                name: "BcpInventoryMovements",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BcpProductId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProductTitle = table.Column<string>(type: "nvarchar(250)", maxLength: 250, nullable: false),
                    MovementType = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    QuantityDelta = table.Column<int>(type: "int", nullable: false),
                    StockAfter = table.Column<int>(type: "int", nullable: false),
                    UnitCostPrice = table.Column<decimal>(type: "decimal(18,2)", nullable: false),
                    TotalCost = table.Column<decimal>(type: "decimal(18,2)", nullable: false),
                    FundingSource = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: true),
                    ReferenceOrderId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    ReferenceOrderNumber = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: true),
                    Notes = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    RecordedBy = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpInventoryMovements", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "BcpCustomerCreditEntries",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    EntryType = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    BcpProductOrderId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    OrderNumber = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: true),
                    CustomerUserId = table.Column<string>(type: "nvarchar(450)", maxLength: 450, nullable: true),
                    CustomerName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    CustomerEmail = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    CustomerPhone = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: true),
                    Amount = table.Column<decimal>(type: "decimal(18,2)", nullable: false),
                    PaymentMethod = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    FundingAccount = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: true),
                    ReceiptImageUrl = table.Column<string>(type: "nvarchar(800)", maxLength: 800, nullable: true),
                    ReferenceCode = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    Notes = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    RecordedBy = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: true),
                    ReviewedBy = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: true),
                    ReviewedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpCustomerCreditEntries", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "BcpExpenseCategories",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    Description = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    IsActive = table.Column<bool>(type: "bit", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpExpenseCategories", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "BcpExpenses",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    BcpExpenseCategoryId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    CategoryName = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    Title = table.Column<string>(type: "nvarchar(220)", maxLength: 220, nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(18,2)", nullable: false),
                    ExpenseType = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    RecurrenceInterval = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    NextDueUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    PaidFrom = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    VendorOrPayee = table.Column<string>(type: "nvarchar(180)", maxLength: 180, nullable: true),
                    Notes = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    ExpenseDateUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    RecordedBy = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: true),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpExpenses", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "BcpCashBankTransactions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    TransactionType = table.Column<string>(type: "nvarchar(50)", maxLength: 50, nullable: false),
                    Account = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    Direction = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    Amount = table.Column<decimal>(type: "decimal(18,2)", nullable: false),
                    PartyName = table.Column<string>(type: "nvarchar(180)", maxLength: 180, nullable: true),
                    Notes = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true),
                    RecordedBy = table.Column<string>(type: "nvarchar(150)", maxLength: 150, nullable: true),
                    TransactionDateUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CreatedAtUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpCashBankTransactions", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_BcpProducts_CatalogSort",
                table: "BcpProducts",
                columns: new[] { "PublishStatus", "IsFeatured", "SortOrder", "CreatedAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_BcpProducts_Barcode",
                table: "BcpProducts",
                column: "Barcode");

            migrationBuilder.CreateIndex(
                name: "IX_BcpProducts_Sku",
                table: "BcpProducts",
                column: "Sku");

            migrationBuilder.CreateIndex(
                name: "IX_BcpInventoryMovements_ProductDate",
                table: "BcpInventoryMovements",
                columns: new[] { "BcpProductId", "CreatedAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_BcpInventoryMovements_TypeDate",
                table: "BcpInventoryMovements",
                columns: new[] { "MovementType", "CreatedAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_BcpCreditEntries_UserDate",
                table: "BcpCustomerCreditEntries",
                columns: new[] { "CustomerUserId", "CreatedAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_BcpCreditEntries_EmailDate",
                table: "BcpCustomerCreditEntries",
                columns: new[] { "CustomerEmail", "CreatedAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_BcpCreditEntries_StatusDate",
                table: "BcpCustomerCreditEntries",
                columns: new[] { "Status", "CreatedAtUtc" });

            migrationBuilder.CreateIndex(
                name: "IX_BcpExpenses_Date",
                table: "BcpExpenses",
                column: "ExpenseDateUtc");

            migrationBuilder.CreateIndex(
                name: "IX_BcpCashBankTx_Date",
                table: "BcpCashBankTransactions",
                column: "TransactionDateUtc");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(name: "BcpCashBankTransactions");
            migrationBuilder.DropTable(name: "BcpExpenses");
            migrationBuilder.DropTable(name: "BcpExpenseCategories");
            migrationBuilder.DropTable(name: "BcpCustomerCreditEntries");
            migrationBuilder.DropTable(name: "BcpInventoryMovements");

            migrationBuilder.DropIndex(name: "IX_BcpProducts_CatalogSort", table: "BcpProducts");
            migrationBuilder.DropIndex(name: "IX_BcpProducts_Barcode", table: "BcpProducts");
            migrationBuilder.DropIndex(name: "IX_BcpProducts_Sku", table: "BcpProducts");

            migrationBuilder.DropColumn(name: "UnitCostPrice", table: "BcpProductOrderItems");
            migrationBuilder.DropColumn(name: "SortOrder", table: "BcpProducts");
            migrationBuilder.DropColumn(name: "CostPrice", table: "BcpProducts");
        }
    }
}
