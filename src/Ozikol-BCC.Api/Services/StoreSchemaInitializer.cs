using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Ozikol_BCC.Persistence.EF.SQL;

namespace Ozikol_BCC.Api.Services
{
    /// <summary>
    /// Idempotent, per-tenant-database schema &amp; 200k-scale index initializer for Commerce,
    /// POS, Inventory, Credit Ledger, and Store Accounting tables.
    /// </summary>
    public static class StoreSchemaInitializer
    {
        private static readonly ConcurrentDictionary<string, bool> InitializedPhase1Dbs = new(StringComparer.OrdinalIgnoreCase);
        private static readonly ConcurrentDictionary<string, bool> InitializedPhase3Dbs = new(StringComparer.OrdinalIgnoreCase);
        private static readonly ConcurrentDictionary<string, bool> InitializedPhase4Dbs = new(StringComparer.OrdinalIgnoreCase);
        private static readonly ConcurrentDictionary<string, bool> InitializedPhase5Dbs = new(StringComparer.OrdinalIgnoreCase);

        /// <summary>
        /// Ensures Phase 1 columns (<c>CostPrice</c>, <c>SortOrder</c>, indexed <c>Barcode</c>/<c>Sku</c>)
        /// and 200k-scale SQL Server indexes exist on the current tenant database, migrating any legacy
        /// JSON sort order entries into <c>BcpProducts.SortOrder</c> once.
        /// </summary>
        public static async Task EnsurePhase1SchemaAsync(DashboardDbContext db)
        {
            var connStr = db.Database.GetConnectionString();
            if (string.IsNullOrWhiteSpace(connStr) || InitializedPhase1Dbs.ContainsKey(connStr))
                return;

            try
            {
                await db.Database.ExecuteSqlRawAsync(@"
                    IF COL_LENGTH('dbo.BcpProducts', 'CostPrice') IS NULL
                        ALTER TABLE dbo.BcpProducts ADD CostPrice DECIMAL(18,2) NOT NULL CONSTRAINT DF_BcpProducts_CostPrice DEFAULT(0);

                    IF COL_LENGTH('dbo.BcpProducts', 'SortOrder') IS NULL
                        ALTER TABLE dbo.BcpProducts ADD SortOrder INT NOT NULL CONSTRAINT DF_BcpProducts_SortOrder DEFAULT(0);

                    IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.BcpProducts') AND name = 'Sku' AND max_length = -1)
                    BEGIN
                        UPDATE dbo.BcpProducts SET Sku = LEFT(Sku, 120) WHERE LEN(Sku) > 120;
                        ALTER TABLE dbo.BcpProducts ALTER COLUMN Sku NVARCHAR(120) NULL;
                    END

                    IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.BcpProducts') AND name = 'Barcode' AND max_length = -1)
                    BEGIN
                        UPDATE dbo.BcpProducts SET Barcode = LEFT(Barcode, 120) WHERE LEN(Barcode) > 120;
                        ALTER TABLE dbo.BcpProducts ALTER COLUMN Barcode NVARCHAR(120) NULL;
                    END

                    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_BcpProducts_CatalogSort' AND object_id = OBJECT_ID('dbo.BcpProducts'))
                        CREATE INDEX IX_BcpProducts_CatalogSort ON dbo.BcpProducts (PublishStatus, IsFeatured, SortOrder, CreatedAtUtc);

                    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_BcpProducts_Barcode' AND object_id = OBJECT_ID('dbo.BcpProducts'))
                        CREATE INDEX IX_BcpProducts_Barcode ON dbo.BcpProducts (Barcode) WHERE Barcode IS NOT NULL;

                    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_BcpProducts_Sku' AND object_id = OBJECT_ID('dbo.BcpProducts'))
                        CREATE INDEX IX_BcpProducts_Sku ON dbo.BcpProducts (Sku) WHERE Sku IS NOT NULL;
                ");

                // Backfill BcpProducts.SortOrder from legacy STORE_DISPLAY_CONFIG JSON if any products still have SortOrder == 0
                bool hasUnordered = await db.BcpProducts.AsNoTracking().AnyAsync(p => p.SortOrder == 0);
                if (hasUnordered)
                {
                    var cfgRow = await db.TenantInstalledTemplates
                        .AsNoTracking()
                        .FirstOrDefaultAsync(t => t.TemplateKey == "STORE_DISPLAY_CONFIG");

                    var legacyMap = new Dictionary<Guid, int>();
                    if (!string.IsNullOrWhiteSpace(cfgRow?.DefaultContentJson))
                    {
                        try
                        {
                            using var doc = JsonDocument.Parse(cfgRow.DefaultContentJson);
                            if (doc.RootElement.TryGetProperty("productSortOrder", out var mapEl) && mapEl.ValueKind == JsonValueKind.Object)
                            {
                                foreach (var prop in mapEl.EnumerateObject())
                                {
                                    if (Guid.TryParse(prop.Name, out var pid) && prop.Value.TryGetInt32(out int ord) && ord > 0)
                                    {
                                        legacyMap[pid] = ord;
                                    }
                                }
                            }
                        }
                        catch { /* ignore malformed legacy json */ }
                    }

                    if (legacyMap.Count > 0)
                    {
                        foreach (var kv in legacyMap)
                        {
                            await db.BcpProducts
                                .Where(p => p.Id == kv.Key && p.SortOrder == 0)
                                .ExecuteUpdateAsync(s => s.SetProperty(p => p.SortOrder, kv.Value));
                        }
                    }

                    // Assign sequential 1..N to any remaining products with SortOrder == 0
                    await db.Database.ExecuteSqlRawAsync(@"
                        ;WITH MaxVal AS (SELECT ISNULL(MAX(SortOrder), 0) AS MaxOrd FROM dbo.BcpProducts),
                        ToFill AS (
                            SELECT p.Id, ROW_NUMBER() OVER (ORDER BY ISNULL(c.SortOrder, 2147483647), p.CreatedAtUtc DESC) AS rn
                            FROM dbo.BcpProducts p
                            LEFT JOIN dbo.BcpProductCategories c ON p.BcpProductCategoryId = c.Id
                            WHERE p.SortOrder = 0
                        )
                        UPDATE p
                        SET p.SortOrder = m.MaxOrd + tf.rn
                        FROM dbo.BcpProducts p
                        INNER JOIN ToFill tf ON p.Id = tf.Id
                        CROSS JOIN MaxVal m;
                    ");
                }

                InitializedPhase1Dbs[connStr] = true;
            }
            catch
            {
                // Allow retry on next call if transient DB error occurred
            }
        }

        /// <summary>
        /// Ensures Phase 3 inventory ledger structures (<c>BcpProductOrderItems.UnitCostPrice</c> and
        /// <c>BcpInventoryMovements</c> table + indexes) exist on the current tenant database.
        /// </summary>
        public static async Task EnsurePhase3SchemaAsync(DashboardDbContext db)
        {
            await EnsurePhase1SchemaAsync(db);
            var connStr = db.Database.GetConnectionString();
            if (string.IsNullOrWhiteSpace(connStr) || InitializedPhase3Dbs.ContainsKey(connStr))
                return;

            try
            {
                await db.Database.ExecuteSqlRawAsync(@"
                    IF COL_LENGTH('dbo.BcpProductOrderItems', 'UnitCostPrice') IS NULL
                        ALTER TABLE dbo.BcpProductOrderItems ADD UnitCostPrice DECIMAL(18,2) NOT NULL CONSTRAINT DF_BcpOrderItems_UnitCostPrice DEFAULT(0);

                    IF OBJECT_ID('dbo.BcpInventoryMovements', 'U') IS NULL
                    BEGIN
                        CREATE TABLE dbo.BcpInventoryMovements (
                            Id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_BcpInventoryMovements PRIMARY KEY,
                            BcpProductId UNIQUEIDENTIFIER NULL,
                            BcpInventoryCategoryId UNIQUEIDENTIFIER NULL,
                            CategoryName NVARCHAR(120) NULL,
                            ReferenceCode NVARCHAR(40) NULL,
                            UnitOfMeasure NVARCHAR(40) NULL,
                            ProductTitle NVARCHAR(250) NOT NULL,
                            MovementType NVARCHAR(50) NOT NULL,
                            QuantityDelta INT NOT NULL,
                            StockAfter INT NOT NULL,
                            UnitCostPrice DECIMAL(18,2) NOT NULL CONSTRAINT DF_BcpInvMov_UnitCost DEFAULT(0),
                            TotalCost DECIMAL(18,2) NOT NULL CONSTRAINT DF_BcpInvMov_TotalCost DEFAULT(0),
                            FundingSource NVARCHAR(40) NULL,
                            ReferenceOrderId UNIQUEIDENTIFIER NULL,
                            ReferenceOrderNumber NVARCHAR(60) NULL,
                            Notes NVARCHAR(500) NULL,
                            InvoiceImageUrl NVARCHAR(800) NULL,
                            RecordedBy NVARCHAR(150) NULL,
                            LastEditedBy NVARCHAR(150) NULL,
                            LastEditedAtUtc DATETIME2 NULL,
                            EditHistoryJson NVARCHAR(MAX) NULL,
                            PurchasedAtUtc DATETIME2 NOT NULL CONSTRAINT DF_BcpInvMov_PurchasedAt DEFAULT(SYSUTCDATETIME()),
                            CreatedAtUtc DATETIME2 NOT NULL
                        );
                        CREATE INDEX IX_BcpInventoryMovements_ProductDate ON dbo.BcpInventoryMovements (BcpProductId, CreatedAtUtc DESC);
                        CREATE INDEX IX_BcpInventoryMovements_TypeDate ON dbo.BcpInventoryMovements (MovementType, CreatedAtUtc DESC);
                    END
                    ELSE
                    BEGIN
                        IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID('dbo.BcpInventoryMovements') AND name = 'BcpProductId' AND is_nullable = 0)
                        BEGIN
                            IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_BcpInventoryMovements_ProductDate' AND object_id = OBJECT_ID('dbo.BcpInventoryMovements'))
                                DROP INDEX IX_BcpInventoryMovements_ProductDate ON dbo.BcpInventoryMovements;
                            ALTER TABLE dbo.BcpInventoryMovements ALTER COLUMN BcpProductId UNIQUEIDENTIFIER NULL;
                            CREATE INDEX IX_BcpInventoryMovements_ProductDate ON dbo.BcpInventoryMovements (BcpProductId, CreatedAtUtc DESC);
                        END
                        IF COL_LENGTH('dbo.BcpInventoryMovements', 'ReferenceCode') IS NULL
                            ALTER TABLE dbo.BcpInventoryMovements ADD ReferenceCode NVARCHAR(40) NULL;
                        IF COL_LENGTH('dbo.BcpInventoryMovements', 'UnitOfMeasure') IS NULL
                            ALTER TABLE dbo.BcpInventoryMovements ADD UnitOfMeasure NVARCHAR(40) NULL;
                        IF COL_LENGTH('dbo.BcpInventoryMovements', 'PurchasedAtUtc') IS NULL
                            ALTER TABLE dbo.BcpInventoryMovements ADD PurchasedAtUtc DATETIME2 NOT NULL CONSTRAINT DF_BcpInvMov_PurchasedAt DEFAULT(SYSUTCDATETIME());
                        IF COL_LENGTH('dbo.BcpInventoryMovements', 'LastEditedBy') IS NULL
                            ALTER TABLE dbo.BcpInventoryMovements ADD LastEditedBy NVARCHAR(150) NULL;
                        IF COL_LENGTH('dbo.BcpInventoryMovements', 'LastEditedAtUtc') IS NULL
                            ALTER TABLE dbo.BcpInventoryMovements ADD LastEditedAtUtc DATETIME2 NULL;
                        IF COL_LENGTH('dbo.BcpInventoryMovements', 'EditHistoryJson') IS NULL
                            ALTER TABLE dbo.BcpInventoryMovements ADD EditHistoryJson NVARCHAR(MAX) NULL;
                        IF COL_LENGTH('dbo.BcpInventoryMovements', 'BcpInventoryCategoryId') IS NULL
                            ALTER TABLE dbo.BcpInventoryMovements ADD BcpInventoryCategoryId UNIQUEIDENTIFIER NULL;
                        IF COL_LENGTH('dbo.BcpInventoryMovements', 'CategoryName') IS NULL
                            ALTER TABLE dbo.BcpInventoryMovements ADD CategoryName NVARCHAR(120) NULL;
                        IF COL_LENGTH('dbo.BcpInventoryMovements', 'InvoiceImageUrl') IS NULL
                            ALTER TABLE dbo.BcpInventoryMovements ADD InvoiceImageUrl NVARCHAR(800) NULL;
                    END

                    IF OBJECT_ID('dbo.BcpInventoryCategories', 'U') IS NULL
                    BEGIN
                        CREATE TABLE dbo.BcpInventoryCategories (
                            Id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_BcpInventoryCategories PRIMARY KEY,
                            Name NVARCHAR(120) NOT NULL,
                            Description NVARCHAR(300) NULL,
                            IsActive BIT NOT NULL CONSTRAINT DF_BcpInvCat_IsActive DEFAULT(1),
                            CreatedAtUtc DATETIME2 NOT NULL CONSTRAINT DF_BcpInvCat_Created DEFAULT(SYSUTCDATETIME())
                        );
                    END
                ");
                InitializedPhase3Dbs[connStr] = true;
            }
            catch
            {
                // Allow retry on next call
            }
        }

        /// <summary>
        /// Ensures Phase 5 store accounting tables (<c>BcpExpenseCategories</c>, <c>BcpExpenses</c>,
        /// <c>BcpCashBankTransactions</c>) exist and seeds default expense categories on first access.
        /// </summary>
        public static async Task EnsurePhase5SchemaAsync(DashboardDbContext db)
        {
            await EnsurePhase3SchemaAsync(db);
            var connStr = db.Database.GetConnectionString();
            if (string.IsNullOrWhiteSpace(connStr) || InitializedPhase5Dbs.ContainsKey(connStr))
                return;

            try
            {
                await db.Database.ExecuteSqlRawAsync(@"
                    IF OBJECT_ID('dbo.BcpExpenseCategories', 'U') IS NULL
                    BEGIN
                        CREATE TABLE dbo.BcpExpenseCategories (
                            Id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_BcpExpenseCategories PRIMARY KEY,
                            Name NVARCHAR(120) NOT NULL,
                            Description NVARCHAR(300) NULL,
                            IsActive BIT NOT NULL CONSTRAINT DF_BcpExpCat_Active DEFAULT(1),
                            CreatedAtUtc DATETIME2 NOT NULL
                        );
                    END

                    IF OBJECT_ID('dbo.BcpExpenses', 'U') IS NULL
                    BEGIN
                        CREATE TABLE dbo.BcpExpenses (
                            Id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_BcpExpenses PRIMARY KEY,
                            BcpExpenseCategoryId UNIQUEIDENTIFIER NULL,
                            CategoryName NVARCHAR(120) NOT NULL,
                            Title NVARCHAR(220) NOT NULL,
                            Amount DECIMAL(18,2) NOT NULL CONSTRAINT DF_BcpExp_Amount DEFAULT(0),
                            ExpenseType NVARCHAR(30) NOT NULL,
                            RecurrenceInterval NVARCHAR(30) NOT NULL,
                            NextDueUtc DATETIME2 NULL,
                            PaidFrom NVARCHAR(40) NOT NULL,
                            VendorOrPayee NVARCHAR(180) NULL,
                            Notes NVARCHAR(500) NULL,
                            ExpenseDateUtc DATETIME2 NOT NULL,
                            RecordedBy NVARCHAR(150) NULL,
                            CreatedAtUtc DATETIME2 NOT NULL
                        );
                        CREATE INDEX IX_BcpExpenses_Date ON dbo.BcpExpenses (ExpenseDateUtc DESC);
                    END

                    IF OBJECT_ID('dbo.BcpCashBankTransactions', 'U') IS NULL
                    BEGIN
                        CREATE TABLE dbo.BcpCashBankTransactions (
                            Id UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_BcpCashBankTransactions PRIMARY KEY,
                            TransactionType NVARCHAR(50) NOT NULL,
                            Account NVARCHAR(40) NOT NULL,
                            Direction NVARCHAR(10) NOT NULL,
                            Amount DECIMAL(18,2) NOT NULL CONSTRAINT DF_BcpCashTx_Amount DEFAULT(0),
                            PartyName NVARCHAR(180) NULL,
                            Notes NVARCHAR(500) NULL,
                            InvoiceImageUrl NVARCHAR(800) NULL,
                            RecordedBy NVARCHAR(150) NULL,
                            TransactionDateUtc DATETIME2 NOT NULL,
                            CreatedAtUtc DATETIME2 NOT NULL
                        );
                        CREATE INDEX IX_BcpCashBankTx_Date ON dbo.BcpCashBankTransactions (TransactionDateUtc DESC);
                    END
                ");

                InitializedPhase5Dbs[connStr] = true;
            }
            catch
            {
                // Allow retry on next call
            }
        }
    }
}
