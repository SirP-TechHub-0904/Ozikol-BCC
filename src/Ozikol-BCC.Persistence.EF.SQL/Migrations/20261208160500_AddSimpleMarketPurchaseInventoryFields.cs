using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <summary>
    /// Makes <c>BcpInventoryMovements.BcpProductId</c> nullable for general market/supply purchases and adds
    /// <c>ReferenceCode</c>, <c>UnitOfMeasure</c>, and <c>PurchasedAtUtc</c>.
    /// </summary>
    public partial class AddSimpleMarketPurchaseInventoryFields : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_BcpInventoryMovements_ProductDate' AND object_id = OBJECT_ID(N'[dbo].[BcpInventoryMovements]'))
    DROP INDEX [IX_BcpInventoryMovements_ProductDate] ON [dbo].[BcpInventoryMovements];
");

            migrationBuilder.AlterColumn<Guid>(
                name: "BcpProductId",
                table: "BcpInventoryMovements",
                type: "uniqueidentifier",
                nullable: true,
                oldClrType: typeof(Guid),
                oldType: "uniqueidentifier");

            migrationBuilder.AddColumn<DateTime>(
                name: "PurchasedAtUtc",
                table: "BcpInventoryMovements",
                type: "datetime2",
                nullable: false,
                defaultValueSql: "SYSUTCDATETIME()");

            migrationBuilder.AddColumn<string>(
                name: "ReferenceCode",
                table: "BcpInventoryMovements",
                type: "nvarchar(40)",
                maxLength: 40,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "UnitOfMeasure",
                table: "BcpInventoryMovements",
                type: "nvarchar(40)",
                maxLength: 40,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "LastEditedBy",
                table: "BcpInventoryMovements",
                type: "nvarchar(150)",
                maxLength: 150,
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "LastEditedAtUtc",
                table: "BcpInventoryMovements",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "EditHistoryJson",
                table: "BcpInventoryMovements",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_BcpInventoryMovements_ProductDate",
                table: "BcpInventoryMovements",
                columns: new[] { "BcpProductId", "CreatedAtUtc" });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "EditHistoryJson", table: "BcpInventoryMovements");
            migrationBuilder.DropColumn(name: "LastEditedAtUtc", table: "BcpInventoryMovements");
            migrationBuilder.DropColumn(name: "LastEditedBy", table: "BcpInventoryMovements");
            migrationBuilder.DropColumn(name: "UnitOfMeasure", table: "BcpInventoryMovements");
            migrationBuilder.DropColumn(name: "ReferenceCode", table: "BcpInventoryMovements");
            migrationBuilder.DropColumn(name: "PurchasedAtUtc", table: "BcpInventoryMovements");
        }
    }
}
