using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <summary>
    /// Creates <c>BcpPosSessions</c> for tracking POS cashier login/logout shifts and adds
    /// <c>PosSessionId</c>, <c>CashierUserId</c>, and <c>CashierName</c> to <c>BcpProductOrders</c>.
    /// </summary>
    public partial class AddPosSessionsAndOrderCashierTracking : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "BcpPosSessions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    PosCashierId = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    CashierUserId = table.Column<string>(type: "nvarchar(450)", maxLength: 450, nullable: false),
                    CashierFullName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    TimeInUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    TimeOutUtc = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    TotalOrders = table.Column<int>(type: "int", nullable: false),
                    CashTotal = table.Column<decimal>(type: "decimal(18,2)", nullable: false),
                    CardTotal = table.Column<decimal>(type: "decimal(18,2)", nullable: false),
                    TransferTotal = table.Column<decimal>(type: "decimal(18,2)", nullable: false),
                    GrandTotal = table.Column<decimal>(type: "decimal(18,2)", nullable: false),
                    ClosingNotes = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpPosSessions", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_BcpPosSessions_CashierUserId",
                table: "BcpPosSessions",
                column: "CashierUserId");

            migrationBuilder.CreateIndex(
                name: "IX_BcpPosSessions_TimeInUtc",
                table: "BcpPosSessions",
                column: "TimeInUtc");

            migrationBuilder.AddColumn<Guid>(
                name: "PosSessionId",
                table: "BcpProductOrders",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CashierUserId",
                table: "BcpProductOrders",
                type: "nvarchar(450)",
                maxLength: 450,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CashierName",
                table: "BcpProductOrders",
                type: "nvarchar(200)",
                maxLength: 200,
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_BcpProductOrders_PosSessionId",
                table: "BcpProductOrders",
                column: "PosSessionId");

            migrationBuilder.CreateIndex(
                name: "IX_BcpProductOrders_CashierUserId",
                table: "BcpProductOrders",
                column: "CashierUserId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(name: "IX_BcpProductOrders_CashierUserId", table: "BcpProductOrders");
            migrationBuilder.DropIndex(name: "IX_BcpProductOrders_PosSessionId", table: "BcpProductOrders");
            migrationBuilder.DropColumn(name: "CashierName", table: "BcpProductOrders");
            migrationBuilder.DropColumn(name: "CashierUserId", table: "BcpProductOrders");
            migrationBuilder.DropColumn(name: "PosSessionId", table: "BcpProductOrders");
            migrationBuilder.DropTable(name: "BcpPosSessions");
        }
    }
}
