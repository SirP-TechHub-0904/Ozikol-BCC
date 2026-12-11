using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <summary>
    /// Adds <c>BcpInventoryCategories</c> and links <c>BcpInventoryMovements</c> via
    /// <c>BcpInventoryCategoryId</c> and <c>CategoryName</c>.
    /// </summary>
    public partial class AddInventoryCategories : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "BcpInventoryCategoryId",
                table: "BcpInventoryMovements",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "CategoryName",
                table: "BcpInventoryMovements",
                type: "nvarchar(120)",
                maxLength: 120,
                nullable: true);

            migrationBuilder.CreateTable(
                name: "BcpInventoryCategories",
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
                    table.PrimaryKey("PK_BcpInventoryCategories", x => x.Id);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(name: "BcpInventoryCategories");
            migrationBuilder.DropColumn(name: "CategoryName", table: "BcpInventoryMovements");
            migrationBuilder.DropColumn(name: "BcpInventoryCategoryId", table: "BcpInventoryMovements");
        }
    }
}
