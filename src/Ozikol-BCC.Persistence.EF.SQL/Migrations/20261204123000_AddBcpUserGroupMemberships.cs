using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <summary>
    /// Creates the <c>BcpUserGroupMemberships</c> join table to enable multi-group membership
    /// per workspace user, and backfills existing <c>AspNetUsers.BcpUserGroupId</c> assignments
    /// without altering existing groups or roles.
    /// </summary>
    public partial class AddBcpUserGroupMemberships : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "BcpUserGroupMemberships",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ProfileId = table.Column<string>(type: "nvarchar(450)", maxLength: 450, nullable: false),
                    BcpUserGroupId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    AssignedUtc = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_BcpUserGroupMemberships", x => x.Id);
                    table.ForeignKey(
                        name: "FK_BcpUserGroupMemberships_AspNetUsers_ProfileId",
                        column: x => x.ProfileId,
                        principalTable: "AspNetUsers",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "FK_BcpUserGroupMemberships_BcpUserGroups_BcpUserGroupId",
                        column: x => x.BcpUserGroupId,
                        principalTable: "BcpUserGroups",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_BcpUserGroupMemberships_BcpUserGroupId",
                table: "BcpUserGroupMemberships",
                column: "BcpUserGroupId");

            migrationBuilder.CreateIndex(
                name: "IX_BcpUserGroupMemberships_ProfileId_BcpUserGroupId",
                table: "BcpUserGroupMemberships",
                columns: new[] { "ProfileId", "BcpUserGroupId" },
                unique: true);

            // Backfill existing primary BcpUserGroupId assignments into BcpUserGroupMemberships
            migrationBuilder.Sql(@"
                INSERT INTO BcpUserGroupMemberships (Id, ProfileId, BcpUserGroupId, AssignedUtc)
                SELECT NEWID(), u.Id, u.BcpUserGroupId, GETUTCDATE()
                FROM AspNetUsers u
                INNER JOIN BcpUserGroups g ON g.Id = u.BcpUserGroupId
                WHERE u.BcpUserGroupId IS NOT NULL
                  AND NOT EXISTS (
                      SELECT 1 FROM BcpUserGroupMemberships m
                      WHERE m.ProfileId = u.Id AND m.BcpUserGroupId = u.BcpUserGroupId
                  );
            ");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "BcpUserGroupMemberships");
        }
    }
}
