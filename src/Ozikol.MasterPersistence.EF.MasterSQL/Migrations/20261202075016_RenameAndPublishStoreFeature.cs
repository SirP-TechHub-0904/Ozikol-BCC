using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Ozikol.MasterPersistence.EF.MasterSQL.Migrations
{
    /// <inheritdoc />
    public partial class RenameAndPublishStoreFeature : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"
UPDATE MasterFeatureCatalogs
SET Name = N'Store',
    MenuTitle = N'Store',
    Icon = N'storefront',
    Description = N'Online storefront, counter POS, plug-and-play payment gateways, click & collect, and local courier delivery with inventory tracking.',
    IsActive = 1,
    IsPublished = 1,
    IsAvailableForUse = 1
WHERE FeatureCode = N'bcp-store-ecommerce';
");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(@"
UPDATE MasterFeatureCatalogs
SET Name = N'Store & E-Commerce Catalog',
    MenuTitle = N'Commerce Studio',
    Icon = N'shopping_bag',
    Description = N'Online storefront for merchandise, digital resources, publications, and uniform orders with inventory tracking.'
WHERE FeatureCode = N'bcp-store-ecommerce';
");
        }
    }
}
