using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace OzikolBCC.Persistence.EF.SQL.Migrations
{
    /// <summary>
    /// Adds a database-native SQL Server sequence (<c>dbo.Seq_BcpClientSiteCode</c>) and column DEFAULT
    /// on <c>dbo.BcpClientSites.SiteCode</c> so every new Client Site atomically receives a unique
    /// <c>SITE-&lt;N&gt;</c> code directly from SQL Server without client-side numbering collisions.
    /// Automatically advances the sequence past any existing <c>SITE-&lt;N&gt;</c> codes on live tenants.
    /// </summary>
    public partial class AddBcpClientSiteCodeSequence : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateSequence<int>(
                name: "Seq_BcpClientSiteCode",
                schema: "dbo",
                startValue: 101L,
                incrementBy: 1);

            // Advance sequence safely past any existing SITE-<N> rows on live tenants (e.g. SITE-105 -> restarts at 106)
            migrationBuilder.Sql(@"
DECLARE @maxNum INT = 100;
SELECT @maxNum = ISNULL(MAX(TRY_CAST(SUBSTRING(SiteCode, 6, 20) AS INT)), 100)
FROM dbo.BcpClientSites
WHERE SiteCode LIKE 'SITE-%'
  AND TRY_CAST(SUBSTRING(SiteCode, 6, 20) AS INT) IS NOT NULL;

IF @maxNum >= 101
BEGIN
    DECLARE @nextVal INT = @maxNum + 1;
    DECLARE @sql NVARCHAR(200) = N'ALTER SEQUENCE dbo.Seq_BcpClientSiteCode RESTART WITH ' + CAST(@nextVal AS NVARCHAR(20)) + N';';
    EXEC sp_executesql @sql;
END
");

            migrationBuilder.AlterColumn<string>(
                name: "SiteCode",
                table: "BcpClientSites",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: false,
                defaultValueSql: "'SITE-' + CAST(NEXT VALUE FOR dbo.Seq_BcpClientSiteCode AS NVARCHAR(20))",
                oldClrType: typeof(string),
                oldType: "nvarchar(50)",
                oldMaxLength: 50);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AlterColumn<string>(
                name: "SiteCode",
                table: "BcpClientSites",
                type: "nvarchar(50)",
                maxLength: 50,
                nullable: false,
                oldClrType: typeof(string),
                oldType: "nvarchar(50)",
                oldMaxLength: 50,
                oldDefaultValueSql: "'SITE-' + CAST(NEXT VALUE FOR dbo.Seq_BcpClientSiteCode AS NVARCHAR(20))");

            migrationBuilder.DropSequence(
                name: "Seq_BcpClientSiteCode",
                schema: "dbo");
        }
    }
}
