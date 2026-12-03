using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <inheritdoc />
    public partial class AddStoreVisitorSessions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "BcpStoreVisitorSessions",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    SessionId = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    VisitDateUtc = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    VisitorLabel = table.Column<string>(type: "nvarchar(160)", maxLength: 160, nullable: false),
                    IsAuthenticated = table.Column<bool>(type: "bit", nullable: false),
                    CurrentPath = table.Column<string>(type: "nvarchar(240)", maxLength: 240, nullable: false),
                    PageTitle = table.Column<string>(type: "nvarchar(160)", maxLength: 160, nullable: false),
                    Stage = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    LocationLabel = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    CountryCode = table.Column<string>(type: "nvarchar(8)", maxLength: 8, nullable: false),
                    TimeZone = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    MaskedIp = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    DeviceSummary = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    DeviceType = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    DeviceIcon = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    TrafficSource = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    CartItemCount = table.Column<int>(type: "int", nullable: false),
                    CartValue = table.Column<decimal>(type: "decimal(18,2)", precision: 18, scale: 2, nullable: false),
                    CartSummary = table.Column<string>(type: "nvarchar(240)", maxLength: 240, nullable: false),
                    ReachedCart = table.Column<bool>(type: "bit", nullable: false),
                    ReachedCheckout = table.Column<bool>(type: "bit", nullable: false),
                    CompletedOrderNumber = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: true),
                    PageViewsCount = table.Column<int>(type: "int", nullable: false),
                    RecentPagesJson = table.Column<string>(type: "nvarchar(600)", maxLength: 600, nullable: true),
                    FirstSeenUtc = table.Column<DateTime>(type: "datetime2", nullable: false),
                    LastSeenUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpStoreVisitorSessions", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_BcpStoreVisitorSessions_LastSeenUtc",
                table: "BcpStoreVisitorSessions",
                column: "LastSeenUtc");

            migrationBuilder.CreateIndex(
                name: "IX_BcpStoreVisitorSessions_SessionId_VisitDateUtc",
                table: "BcpStoreVisitorSessions",
                columns: new[] { "SessionId", "VisitDateUtc" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_BcpStoreVisitorSessions_VisitDateUtc",
                table: "BcpStoreVisitorSessions",
                column: "VisitDateUtc");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "BcpStoreVisitorSessions");
        }
    }
}
