using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <summary>
    /// Adds optional <c>InvoiceImageUrl</c> to <c>BcpInventoryMovements</c> for attaching purchase receipts/invoices.
    /// </summary>
    public partial class AddInventoryInvoiceImageUrl : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "InvoiceImageUrl",
                table: "BcpInventoryMovements",
                type: "nvarchar(800)",
                maxLength: 800,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(name: "InvoiceImageUrl", table: "BcpInventoryMovements");
        }
    }
}
