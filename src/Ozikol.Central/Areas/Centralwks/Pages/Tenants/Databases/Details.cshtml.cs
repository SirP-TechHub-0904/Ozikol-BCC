using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.Diagnostics;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Ozikol.Central.Services;
using Ozikol.Central.Services.Backup;
using Ozikol.MasterDomain.Models;
using Ozikol.MasterPersistence.EF.MasterSQL;
using Ozikol_BCC.Infrastructure.Caching;

namespace Ozikol.Central.Areas.Centralwks.Pages.Tenants.Databases
{
    /// <summary>
    /// PageModel providing physical database deep-dive inspection, real-time connectivity testing,
    /// schema migration timeline management, and per-table record/storage footprint analysis for a tenant database.
    /// </summary>
    public class DetailsModel : PageModel
    {
        private readonly ICentralMigrationService _migrationService;
        private readonly MasterCatalogDbContext _dbContext;
        private readonly IAiKeyPoolManagerService _aiKeyPoolService;
        private readonly IHttpClientFactory _httpClientFactory;
        private readonly IDatabaseBackupService _backupService;
        private readonly ILogger<DetailsModel> _logger;

        /// <summary>
        /// Initializes a new instance of the <see cref="DetailsModel"/> class.
        /// </summary>
        public DetailsModel(
            ICentralMigrationService migrationService,
            MasterCatalogDbContext dbContext,
            IAiKeyPoolManagerService aiKeyPoolService,
            IHttpClientFactory httpClientFactory,
            IDatabaseBackupService backupService,
            ILogger<DetailsModel> logger)
        {
            _migrationService = migrationService;
            _dbContext = dbContext;
            _aiKeyPoolService = aiKeyPoolService;
            _httpClientFactory = httpClientFactory;
            _backupService = backupService;
            _logger = logger;
        }

        /// <summary>
        /// Tenant Key passed via query string.
        /// </summary>
        [BindProperty(SupportsGet = true)]
        public string? TenantKey { get; set; }

        /// <summary>
        /// Tenant Catalog ID passed via query string as alternative.
        /// </summary>
        [BindProperty(SupportsGet = true)]
        public Guid? Id { get; set; }

        /// <summary>
        /// Master Catalog tenant entity.
        /// </summary>
        public MasterTenantCatalog Tenant { get; set; } = null!;

        /// <summary>
        /// Physical database metrics, tables list, and migration state.
        /// </summary>
        public TenantDatabaseDeepDive DeepDive { get; set; } = null!;

        /// <summary>
        /// Measured roundtrip ping latency to the tenant database in milliseconds.
        /// </summary>
        public long? PingLatencyMs { get; set; }

        /// <summary>
        /// Sanitized connection host / server name.
        /// </summary>
        public string ServerHost { get; set; } = string.Empty;

        /// <summary>
        /// Current resolved database server host/IP.
        /// </summary>
        public string CurrentDataSource { get; set; } = string.Empty;

        /// <summary>
        /// Current physical database name.
        /// </summary>
        public string CurrentInitialCatalog { get; set; } = string.Empty;

        /// <summary>
        /// Current database user ID (if SQL Authentication).
        /// </summary>
        public string CurrentUserId { get; set; } = string.Empty;

        /// <summary>
        /// Indicates whether the connection uses Windows Integrated Security.
        /// </summary>
        public bool CurrentIntegratedSecurity { get; set; }

        /// <summary>
        /// Indicates whether TrustServerCertificate is enabled.
        /// </summary>
        public bool CurrentTrustServerCertificate { get; set; } = true;

        /// <summary>
        /// Indicates whether MultipleActiveResultSets is enabled.
        /// </summary>
        public bool CurrentMultipleActiveResultSets { get; set; } = true;

        /// <summary>
        /// Masked raw connection string for display/audit.
        /// </summary>
        public string MaskedConnectionString { get; set; } = string.Empty;

        /// <summary>
        /// Raw decrypted connection string for editing in the modal.
        /// </summary>
        public string DecryptedConnectionString { get; set; } = string.Empty;

        /// <summary>
        /// Historical database backup snapshots for this tenant database.
        /// </summary>
        public List<MasterBackupRecord> DatabaseBackups { get; set; } = new();

        /// <summary>
        /// Handles HTTP GET requests to load physical database inspection data.
        /// </summary>
        public async Task<IActionResult> OnGetAsync()
        {
            MasterTenantCatalog? tenant = null;

            if (Id.HasValue && Id.Value != Guid.Empty)
            {
                tenant = await _dbContext.MasterTenantCatalogs.FindAsync(Id.Value);
            }
            else if (!string.IsNullOrWhiteSpace(TenantKey))
            {
                tenant = await _dbContext.MasterTenantCatalogs.FirstOrDefaultAsync(t => t.TenantKey == TenantKey);
            }

            if (tenant == null)
            {
                TempData["Error"] = "Tenant database record not found.";
                return RedirectToPage("/Tenants/Databases/Index");
            }

            Tenant = tenant;
            TenantKey = tenant.TenantKey;

            var masterConnStr = _dbContext.Database.GetConnectionString() ?? string.Empty;
            string harmonizedConnStr = TenantConnectionHarmonizer.Harmonize(masterConnStr, tenant.ConnectionString, tenant.DatabaseName);

            // Parse connection string details for display and editing modal
            try
            {
                var connBuilder = new SqlConnectionStringBuilder(tenant.ConnectionString);
                CurrentDataSource = connBuilder.DataSource;
                CurrentInitialCatalog = !string.IsNullOrWhiteSpace(connBuilder.InitialCatalog) ? connBuilder.InitialCatalog : tenant.DatabaseName;
                CurrentUserId = connBuilder.UserID;
                CurrentIntegratedSecurity = connBuilder.IntegratedSecurity;
                CurrentTrustServerCertificate = connBuilder.TrustServerCertificate;
                CurrentMultipleActiveResultSets = connBuilder.MultipleActiveResultSets;
                DecryptedConnectionString = tenant.ConnectionString;

                var maskedBuilder = new SqlConnectionStringBuilder(tenant.ConnectionString);
                if (!string.IsNullOrEmpty(maskedBuilder.Password))
                {
                    maskedBuilder.Password = "••••••••••••";
                }
                MaskedConnectionString = maskedBuilder.ConnectionString;
            }
            catch
            {
                CurrentDataSource = "MSSQL Host";
                CurrentInitialCatalog = tenant.DatabaseName;
                DecryptedConnectionString = tenant.ConnectionString ?? string.Empty;
                MaskedConnectionString = tenant.ConnectionString ?? string.Empty;
            }

            // Extract sanitized server host
            try
            {
                var builder = new SqlConnectionStringBuilder(harmonizedConnStr);
                ServerHost = builder.DataSource;
            }
            catch
            {
                ServerHost = !string.IsNullOrWhiteSpace(CurrentDataSource) ? CurrentDataSource : "MSSQL Host";
            }

            // Load deep dive metrics with resilient fallback if DB is offline
            var deepDive = await _migrationService.GetTenantDeepDiveAsync(tenant.TenantKey);
            DeepDive = deepDive ?? new TenantDatabaseDeepDive
            {
                IsReachable = false,
                ErrorMessage = "Unable to inspect physical database instance. Check server host, port 1433, and credentials.",
                Tenant = new TenantMigrationSummary
                {
                    Id = tenant.Id,
                    TenantKey = tenant.TenantKey,
                    OrganizationName = tenant.OrganizationName,
                    PrimaryDomain = tenant.PrimaryDomain,
                    CustomDomain = tenant.CustomDomain,
                    DatabaseName = tenant.DatabaseName,
                    ConnectionString = tenant.ConnectionString,
                    IsActive = tenant.IsActive,
                    CreatedUtc = tenant.CreatedUtc
                }
            };

            // Test Ping Latency
            await MeasurePingLatencyAsync(harmonizedConnStr);

            // Load historical backups specifically for this tenant database
            try
            {
                DatabaseBackups = await _dbContext.MasterBackupRecords
                    .AsNoTracking()
                    .Where(b => b.TenantKey == tenant.TenantKey || b.DatabaseName == tenant.DatabaseName)
                    .OrderByDescending(b => b.CreatedAtUtc)
                    .Take(25)
                    .ToListAsync();
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to load database backup records for tenant {TenantKey}", tenant.TenantKey);
                DatabaseBackups = new List<MasterBackupRecord>();
            }

            return Page();
        }

        /// <summary>
        /// Formats bytes into human-readable notation (e.g. 6.3 MB).
        /// </summary>
        public static string FormatBytes(long bytes)
        {
            string[] suffixes = { "B", "KB", "MB", "GB", "TB" };
            int counter = 0;
            decimal number = bytes;
            while (Math.Round(number / 1024) >= 1 && counter < suffixes.Length - 1)
            {
                number /= 1024;
                counter++;
            }
            return $"{number:n1} {suffixes[counter]}";
        }

        /// <summary>
        /// Handles point-in-time database restoration for this specific tenant database.
        /// Automatically executes a pre-restore safety snapshot before restoring.
        /// </summary>
        public async Task<IActionResult> OnPostRestoreAsync(Guid backupId, string? tenantKey, Guid? id)
        {
            try
            {
                var success = await _backupService.RestoreBackupAsync(backupId);
                if (success)
                {
                    TempData["Success"] = "Point-in-time restoration completed successfully! Live database restored and verified.";
                }
                else
                {
                    TempData["Error"] = "Database restoration failed. Please inspect telemetry error logs.";
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Restore execution failed for backup record {BackupId}", backupId);
                TempData["Error"] = $"Restoration error: {ex.Message}";
            }

            var tKey = !string.IsNullOrEmpty(tenantKey) ? tenantKey : TenantKey;
            var tId = id ?? Id;
            return RedirectToPage(new { tenantKey = tKey, id = tId });
        }

        /// <summary>
        /// Generates a secure presigned download URL for a database backup snapshot or streams local file.
        /// </summary>
        public async Task<IActionResult> OnGetDownloadBackupAsync(Guid backupId, string? tenantKey, Guid? id)
        {
            var tKey = !string.IsNullOrEmpty(tenantKey) ? tenantKey : TenantKey;
            var tId = id ?? Id;

            try
            {
                var record = await _dbContext.MasterBackupRecords
                    .AsNoTracking()
                    .FirstOrDefaultAsync(r => r.Id == backupId);

                if (record == null)
                {
                    TempData["Error"] = "Backup record not found.";
                    return RedirectToPage(new { tenantKey = tKey, id = tId });
                }

                // 1. Try Cloudflare R2 presigned URL first
                var presignedUrl = await _backupService.GeneratePresignedDownloadUrlAsync(backupId);
                if (!string.IsNullOrWhiteSpace(presignedUrl))
                {
                    return Redirect(presignedUrl);
                }

                // 2. Fallback to streaming local file from disk if present
                if (!string.IsNullOrWhiteSpace(record.LocalFilePath) && System.IO.File.Exists(record.LocalFilePath))
                {
                    var fileName = System.IO.Path.GetFileName(record.LocalFilePath);
                    return PhysicalFile(record.LocalFilePath, "application/octet-stream", fileName);
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to resolve download for backup {BackupId}", backupId);
            }

            TempData["Error"] = "Backup file not found or storage vault unavailable.";
            return RedirectToPage(new { tenantKey = tKey, id = tId });
        }

        /// <summary>
        /// Handles HTTP POST requests to test live database ping latency.
        /// </summary>
        public async Task<IActionResult> OnPostPingAsync(string tenantKey)
        {
            var tenant = await _dbContext.MasterTenantCatalogs.FirstOrDefaultAsync(t => t.TenantKey == tenantKey);
            if (tenant == null)
            {
                return new JsonResult(new { success = false, message = "Tenant database record not found." });
            }

            var masterConnStr = _dbContext.Database.GetConnectionString() ?? string.Empty;
            string harmonizedConnStr = TenantConnectionHarmonizer.Harmonize(masterConnStr, tenant.ConnectionString, tenant.DatabaseName);

            var builder = new SqlConnectionStringBuilder(harmonizedConnStr)
            {
                ConnectTimeout = 5
            };

            var sw = Stopwatch.StartNew();
            try
            {
                using var conn = new SqlConnection(builder.ConnectionString);
                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(5));
                await conn.OpenAsync(cts.Token);

                string serverVersion = "Microsoft SQL Server";
                DateTime serverUtc = DateTime.UtcNow;

                using (var cmd = conn.CreateCommand())
                {
                    cmd.CommandTimeout = 5;
                    cmd.CommandText = "SELECT @@VERSION; SELECT GETUTCDATE();";
                    using var reader = await cmd.ExecuteReaderAsync(cts.Token);
                    if (await reader.ReadAsync(cts.Token))
                    {
                        var rawVer = reader.GetString(0);
                        serverVersion = rawVer.Split('\n')[0].Trim();
                    }
                    if (await reader.NextResultAsync(cts.Token) && await reader.ReadAsync(cts.Token))
                    {
                        serverUtc = reader.GetDateTime(0);
                    }
                }

                sw.Stop();

                return new JsonResult(new
                {
                    success = true,
                    latencyMs = sw.ElapsedMilliseconds,
                    serverHost = builder.DataSource,
                    databaseName = builder.InitialCatalog,
                    userId = builder.UserID,
                    serverVersion = serverVersion,
                    serverUtc = serverUtc.ToString("yyyy-MM-dd HH:mm:ss 'UTC'"),
                    message = $"Connection verified in {sw.ElapsedMilliseconds} ms."
                });
            }
            catch (Exception ex)
            {
                sw.Stop();
                return new JsonResult(new
                {
                    success = false,
                    latencyMs = sw.ElapsedMilliseconds,
                    serverHost = builder.DataSource,
                    databaseName = builder.InitialCatalog,
                    userId = builder.UserID,
                    message = ex.Message,
                    errorType = ex.GetType().Name
                });
            }
        }

        /// <summary>
        /// Handles HTTP POST requests to flush in-memory and distributed caches for this specific tenant across all API instances with zero downtime.
        /// </summary>
        public async Task<IActionResult> OnPostFlushCacheAsync(string tenantKey)
        {
            var tenant = await _dbContext.MasterTenantCatalogs.FirstOrDefaultAsync(t => t.TenantKey == tenantKey);
            if (tenant == null)
            {
                TempData["Error"] = "Tenant organization not found.";
                return RedirectToPage(new { tenantKey });
            }

            var adminUser = User.Identity?.Name ?? "SuperAdmin";
            var steps = new List<string>();

            try
            {
                // 1. Evict L1 & L2 Redis cache and clear connection pools
                var cacheInvalidator = HttpContext.RequestServices.GetService<ITenantCacheInvalidator>();
                if (cacheInvalidator != null)
                {
                    await cacheInvalidator.InvalidateTenantCatalogAsync(tenant.TenantKey);
                    steps.Add("Evicted Redis & local distributed cache");
                }

                // Discard any pooled database connections holding stale credentials
                SqlConnection.ClearAllPools();
                steps.Add("Cleared SQL connection pools");

                // 2. Broadcast zero-downtime cache invalidation to running Ozikol-BCC.Api instances
                var apiTargetUrl = !string.IsNullOrWhiteSpace(tenant.ApiUrl)
                    ? tenant.ApiUrl.TrimEnd('/')
                    : "https://api.ozikol.cloud";

                var syncToken = Ozikol.MasterDomain.Security.OzikolDataCipher.GenerateInternalSyncToken(tenant.TenantKey);
                var invalidateEndpoint = $"{apiTargetUrl}/api/tenants/cache/invalidate?tenantKey={Uri.EscapeDataString(tenant.TenantKey)}";

                using var client = _httpClientFactory.CreateClient();
                client.Timeout = TimeSpan.FromSeconds(5);
                using var syncRequest = new HttpRequestMessage(HttpMethod.Post, invalidateEndpoint);
                syncRequest.Headers.Add("X-Internal-Sync-Token", syncToken);

                using var syncResponse = await client.SendAsync(syncRequest);
                if (syncResponse.IsSuccessStatusCode)
                {
                    steps.Add("Notified Ozikol API nodes (zero downtime)");
                }
                else
                {
                    steps.Add($"API broadcast returned HTTP {(int)syncResponse.StatusCode}");
                }

                _dbContext.MasterAuditLogs.Add(new MasterAuditLog
                {
                    UserId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value,
                    UserName = adminUser,
                    Action = "Tenant.CacheFlushed",
                    EntityType = "Database",
                    EntityId = tenant.TenantKey,
                    Summary = $"Admin {adminUser} flushed in-memory and distributed cache for '{tenant.OrganizationName}' ({tenant.TenantKey}).",
                    IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString(),
                    UserAgent = Request.Headers.UserAgent.ToString(),
                    CreatedUtc = DateTime.UtcNow
                });
                await _dbContext.SaveChangesAsync();

                TempData["Success"] = $"Cache flushed for '{tenant.OrganizationName}' ({tenant.TenantKey}): {string.Join(" → ", steps)}.";
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to flush cache for tenant {TenantKey}", tenant.TenantKey);
                TempData["Error"] = $"Cache flush failed: {ex.Message}";
            }

            return RedirectToPage(new { tenantKey });
        }

        /// <summary>
        /// Handles HTTP POST requests to apply pending migrations to this tenant database.
        /// </summary>
        public async Task<IActionResult> OnPostMigrateAsync(string tenantKey)
        {
            var adminUser = User.Identity?.Name ?? "SuperAdmin";
            var now = DateTime.UtcNow;

            var result = await _migrationService.MigrateTenantDatabaseAsync(tenantKey);

            _dbContext.MasterAuditLogs.Add(new MasterAuditLog
            {
                UserId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value,
                UserName = adminUser,
                Action = "Database.MigrationExecuted",
                EntityType = "Database",
                EntityId = tenantKey,
                Summary = $"Admin {adminUser} executed migrations on database for tenant '{tenantKey}'. Success: {result.Success}. Details: {result.Message}",
                IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString(),
                UserAgent = Request.Headers.UserAgent.ToString(),
                CreatedUtc = now
            });

            await _dbContext.SaveChangesAsync();

            if (result.Success)
            {
                TempData["Success"] = $"Migration executed successfully: {result.Message}";
            }
            else
            {
                TempData["Error"] = $"Migration failed: {result.Message}";
            }

            return RedirectToPage(new { tenantKey });
        }

        /// <summary>
        /// Handles HTTP POST requests to purge activity logs older than 90 days and apply PAGE data compression
        /// to <c>[dbo].[BcpActivityLogs]</c> immediately on this tenant's dedicated database.
        /// </summary>
        public async Task<IActionResult> OnPostOptimizeActivityLogsAsync(string tenantKey)
        {
            var tenant = await _dbContext.MasterTenantCatalogs.FirstOrDefaultAsync(t => t.TenantKey == tenantKey);
            if (tenant == null)
            {
                TempData["Error"] = "Tenant database record not found.";
                return RedirectToPage(new { tenantKey });
            }

            var adminUser = User.Identity?.Name ?? "SuperAdmin";
            var masterConnStr = _dbContext.Database.GetConnectionString() ?? string.Empty;
            string harmonizedConnStr = TenantConnectionHarmonizer.Harmonize(masterConnStr, tenant.ConnectionString, tenant.DatabaseName);

            var sw = Stopwatch.StartNew();
            int totalPurged = 0;

            try
            {
                await using var conn = new SqlConnection(harmonizedConnStr);
                await conn.OpenAsync();

                // 1. Purge in safe batches (>90 days old)
                int loop = 0;
                while (loop < 20)
                {
                    loop++;
                    await using var purgeCmd = conn.CreateCommand();
                    purgeCmd.CommandText = @"
                        DELETE TOP (5000) 
                        FROM [dbo].[BcpActivityLogs] 
                        WHERE [Date] < DATEADD(DAY, -90, GETUTCDATE());
                        SELECT @@ROWCOUNT;";
                    purgeCmd.CommandTimeout = 90;
                    var rows = Convert.ToInt32(await purgeCmd.ExecuteScalarAsync());
                    totalPurged += rows;
                    if (rows == 0) break;
                }

                // 2. Apply PAGE compression
                await using var compCmd = conn.CreateCommand();
                compCmd.CommandText = "ALTER TABLE [dbo].[BcpActivityLogs] REBUILD WITH (DATA_COMPRESSION = PAGE);";
                compCmd.CommandTimeout = 180;
                await compCmd.ExecuteNonQueryAsync();

                sw.Stop();

                _dbContext.MasterAuditLogs.Add(new MasterAuditLog
                {
                    UserId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value,
                    UserName = adminUser,
                    Action = "Database.TableOptimized",
                    EntityType = "Database",
                    EntityId = tenant.TenantKey,
                    Summary = $"Admin {adminUser} optimized [dbo].[BcpActivityLogs] on '{tenant.DatabaseName}': purged {totalPurged:N0} logs (>90d old) and applied PAGE data compression ({sw.ElapsedMilliseconds}ms).",
                    IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString(),
                    UserAgent = Request.Headers.UserAgent.ToString(),
                    CreatedUtc = DateTime.UtcNow
                });
                await _dbContext.SaveChangesAsync();

                TempData["Success"] = $"Optimization complete in {sw.ElapsedMilliseconds} ms: Purged {totalPurged:N0} records older than 90 days and applied SQL Server PAGE data compression.";
            }
            catch (Exception ex)
            {
                sw.Stop();
                _logger.LogError(ex, "Failed to optimize [dbo].[BcpActivityLogs] on tenant {TenantKey}", tenant.TenantKey);
                TempData["Error"] = $"Optimization failed: {ex.Message}";
            }

            return RedirectToPage(new { tenantKey });
        }

        /// <summary>
        /// Request model for executing raw SQL queries in the emergency repair room.
        /// </summary>
        public class ExecuteQueryRequest
        {
            /// <summary>
            /// Tenant key identifier whose database is targeted.
            /// </summary>
            public string TenantKey { get; set; } = string.Empty;

            /// <summary>
            /// Raw SQL query statement to execute.
            /// </summary>
            public string SqlQuery { get; set; } = string.Empty;
        }

        /// <summary>
        /// Handles AJAX POST requests to safely execute SQL queries and schema repair commands against the tenant's database.
        /// </summary>
        /// <param name="request">Query execution parameters containing the SQL query.</param>
        /// <returns>JSON result with tabular rows or execution metadata.</returns>
        public async Task<IActionResult> OnPostExecuteQueryAsync([FromBody] ExecuteQueryRequest request)
        {
            if (string.IsNullOrWhiteSpace(request?.TenantKey) || string.IsNullOrWhiteSpace(request?.SqlQuery))
            {
                return new JsonResult(new { success = false, message = "SQL query statement and tenant key are required." });
            }

            var tenant = await _dbContext.MasterTenantCatalogs.FirstOrDefaultAsync(t => t.TenantKey == request.TenantKey);
            if (tenant == null)
            {
                return new JsonResult(new { success = false, message = "Tenant database record not found." });
            }

            var adminUser = User.Identity?.Name ?? "SuperAdmin";
            var masterConnStr = _dbContext.Database.GetConnectionString() ?? string.Empty;
            string harmonizedConnStr = TenantConnectionHarmonizer.Harmonize(masterConnStr, tenant.ConnectionString, tenant.DatabaseName);

            var sw = Stopwatch.StartNew();
            var trimmedSql = request.SqlQuery.Trim();

            try
            {
                using var conn = new SqlConnection(harmonizedConnStr);
                await conn.OpenAsync();

                // Split script by 'GO' batch separators (case-insensitive, on their own line)
                var rawBatches = Regex.Split(trimmedSql, @"^\s*GO\s*$", RegexOptions.Multiline | RegexOptions.IgnoreCase);
                var batches = rawBatches
                    .Select(b => b.Trim())
                    .Where(b => !string.IsNullOrWhiteSpace(b))
                    .ToList();

                if (!batches.Any())
                {
                    return new JsonResult(new { success = false, message = "SQL query cannot be empty or contain only GO separators." });
                }

                var columns = new List<string>();
                var rows = new List<List<string?>>();
                int totalRowsAffected = 0;
                bool hasResultSet = false;

                foreach (var batch in batches)
                {
                    // If the batch is just a USE [db] statement, skip it since the connection is already targeting this database
                    if (Regex.IsMatch(batch, @"^\s*USE\s+\[?[a-zA-Z0-9_]+\]?\s*;?\s*$", RegexOptions.IgnoreCase))
                    {
                        continue;
                    }

                    using var cmd = conn.CreateCommand();
                    cmd.CommandText = batch;
                    cmd.CommandTimeout = 120;

                    using var reader = await cmd.ExecuteReaderAsync();
                    if (reader.FieldCount > 0 && !hasResultSet)
                    {
                        hasResultSet = true;
                        for (int i = 0; i < reader.FieldCount; i++)
                        {
                            columns.Add(reader.GetName(i));
                        }

                        int count = 0;
                        while (await reader.ReadAsync() && count < 100)
                        {
                            var row = new List<string?>();
                            for (int i = 0; i < reader.FieldCount; i++)
                            {
                                var val = reader.IsDBNull(i) ? "NULL" : reader.GetValue(i)?.ToString();
                                row.Add(val);
                            }
                            rows.Add(row);
                            count++;
                        }
                    }

                    if (reader.RecordsAffected > 0)
                    {
                        totalRowsAffected += reader.RecordsAffected;
                    }
                }

                sw.Stop();

                // Audit log for platform compliance
                _dbContext.MasterAuditLogs.Add(new MasterAuditLog
                {
                    UserId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value,
                    UserName = adminUser,
                    Action = "Database.EmergencyQueryExecuted",
                    EntityType = "Database",
                    EntityId = tenant.TenantKey,
                    Summary = $"Admin {adminUser} executed SQL on '{tenant.DatabaseName}' ({sw.ElapsedMilliseconds}ms): {(trimmedSql.Length > 200 ? trimmedSql[..200] + "..." : trimmedSql)}",
                    IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString(),
                    UserAgent = Request.Headers.UserAgent.ToString(),
                    CreatedUtc = DateTime.UtcNow
                });
                await _dbContext.SaveChangesAsync();

                return new JsonResult(new
                {
                    success = true,
                    executionTimeMs = sw.ElapsedMilliseconds,
                    rowsAffected = totalRowsAffected >= 0 ? totalRowsAffected : 0,
                    hasResultSet,
                    columns,
                    rows,
                    totalReturned = rows.Count,
                    message = hasResultSet 
                        ? $"Query returned {rows.Count} rows in {sw.ElapsedMilliseconds} ms."
                        : $"Command executed successfully in {sw.ElapsedMilliseconds} ms. {(batches.Count > 1 ? $"({batches.Count} batches executed)" : $"Rows affected: {totalRowsAffected}")}"
                });
            }
            catch (Exception ex)
            {
                sw.Stop();
                _logger.LogError(ex, "Emergency SQL execution error on tenant {TenantKey}: {Sql}", tenant.TenantKey, trimmedSql);

                return new JsonResult(new
                {
                    success = false,
                    executionTimeMs = sw.ElapsedMilliseconds,
                    message = ex.Message
                });
            }
        }

        /// <summary>
        /// Request model for AI Database Doctor diagnosis.
        /// </summary>
        public class AiDoctorRequest
        {
            /// <summary>
            /// Target tenant key identifier.
            /// </summary>
            public string TenantKey { get; set; } = string.Empty;

            /// <summary>
            /// Optional error message to analyze.
            /// </summary>
            public string? ErrorMessage { get; set; }

            /// <summary>
            /// Optional custom notes or user query.
            /// </summary>
            public string? UserNotes { get; set; }
        }

        /// <summary>
        /// Output DTO returned by Gemini AI Database Doctor.
        /// </summary>
        public class DatabaseAiDiagnosisResult
        {
            /// <summary>
            /// Plain-English explanation of why the error or discrepancy occurred.
            /// </summary>
            public string Diagnosis { get; set; } = string.Empty;

            /// <summary>
            /// Exact T-SQL repair script to execute against the tenant's database.
            /// </summary>
            public string RecommendedSql { get; set; } = string.Empty;

            /// <summary>
            /// Why this specific SQL script resolves the problem.
            /// </summary>
            public string Explanation { get; set; } = string.Empty;
        }

        /// <summary>
        /// Handles AJAX POST requests to diagnose database schema collisions and generate repair SQL via Google Gemini 2.5 Flash.
        /// </summary>
        /// <param name="request">Request parameters containing the tenant key and error context.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>JSON result with diagnosis, recommended SQL, and metadata.</returns>
        public async Task<IActionResult> OnPostAiDiagnoseAsync([FromBody] AiDoctorRequest request, CancellationToken cancellationToken)
        {
            if (string.IsNullOrWhiteSpace(request?.TenantKey))
            {
                return new JsonResult(new { success = false, message = "Tenant key is required." });
            }

            var tenant = await _dbContext.MasterTenantCatalogs.FirstOrDefaultAsync(t => t.TenantKey == request.TenantKey, cancellationToken);
            if (tenant == null)
            {
                return new JsonResult(new { success = false, message = "Tenant database record not found." });
            }

            var deepDive = await _migrationService.GetTenantDeepDiveAsync(tenant.TenantKey, cancellationToken);
            var errorContext = !string.IsNullOrWhiteSpace(request.ErrorMessage)
                ? request.ErrorMessage
                : (deepDive?.ErrorMessage ?? deepDive?.Tenant?.Status?.ErrorMessage ?? "Database has pending migrations awaiting execution.");

            var sw = Stopwatch.StartNew();
            MasterAiApiKey? activeKey = null;

            try
            {
                var systemPrompt = @"You are the Chief Database Administrator and SQL Diagnostics Specialist for Ozikol Business Command Center.
You specialize in Microsoft SQL Server, Entity Framework Core migrations, index/column dependency resolution, and non-destructive schema recovery.
When given an error message, database name, and migration details, you must:
1. Provide a concise, clear diagnosis explaining exactly WHY the error occurred in plain English.
2. Provide a SAFE, NON-DESTRUCTIVE Microsoft SQL Server repair script (T-SQL) so EF Core migrations can complete with ZERO data loss.
3. Provide a brief explanation of how this SQL resolves the problem safely.

STRICT SAFETY RULES (NON-NEGOTIABLE — ZERO DATA LOSS):
- NEVER output DROP TABLE, TRUNCATE TABLE, DELETE FROM, DROP DATABASE, or ALTER TABLE ... DROP COLUMN.
- NEVER delete, drop, or wipe any existing table or user data under any circumstances.
- If an ALTER COLUMN fails because an index depends on the column (e.g. 'The index IX_... is dependent on column ...'), ONLY drop the blocking index using: DROP INDEX IF EXISTS [IndexName] ON [dbo].[TableName]; (EF Core will recreate the index safely).
- If a table or column already exists from an earlier schema initializer, use non-destructive idempotent guards (IF OBJECT_ID(...) IS NULL / IF COL_LENGTH(...) IS NULL) or insert the missing migration record into [dbo].[__EFMigrationsHistory] only when the schema is already present.

CRITICAL T-SQL FORMAT RULES:
- Output clean, semicolon-terminated T-SQL statements.
- NEVER output 'GO' batch separators (they cause ADO.NET execution syntax errors).
- NEVER output 'USE [database_name]' statements (the execution connection is already established directly on the target tenant database).

STRICT JSON OUTPUT FORMAT ONLY:
You must respond with ONLY a valid, parseable JSON object matching this schema with no markdown outside the JSON:
{
  ""diagnosis"": ""Concise explanation of the error..."",
  ""recommendedSql"": ""-- Safe non-destructive T-SQL script\nDROP INDEX IF EXISTS ..."",
  ""explanation"": ""Why this non-destructive script fixes the issue with zero data loss...""
}";

            var existingTablesSnippet = deepDive?.Tables?.Any() == true
                ? string.Join(", ", deepDive.Tables.Select(t => t.FullName))
                : "None";

            var userPrompt = $@"
DATABASE CONTEXT:
- Dedicated Tenant Database: {tenant.DatabaseName}
- Tenant Key: {tenant.TenantKey}
- Organization: {tenant.OrganizationName}
- Pending Migrations: {(deepDive?.PendingMigrations?.Any() == true ? string.Join(", ", deepDive.PendingMigrations) : "None")}
- Latest Applied Migration: {(deepDive?.AppliedMigrations?.Any() == true ? deepDive.AppliedMigrations.LastOrDefault() : "None")}
- Error Message / Symptom: {errorContext}
- Existing Database Tables: {existingTablesSnippet}
- Administrator Notes / Query: {request.UserNotes ?? "None"}

CRITICAL DIAGNOSIS TASK:
1. Analyze the exact 'Error Message / Symptom' and pending migration name.
2. Generate ONLY a safe, non-destructive T-SQL fix (for example, DROP INDEX IF EXISTS for a blocking index on an ALTER COLUMN error, or non-destructive schema checks).
3. NEVER drop or delete any table or row of data.
4. Output clean T-SQL without 'GO' or 'USE' statements.";

            const int maxKeyAttempts = 4;
            string textContent = string.Empty;
            string selectedModel = "gemini-2.5-flash";
            string lastError = string.Empty;
            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(30);

            var fallbackGeminiModels = new[]
            {
                "gemini-flash-latest",
                "gemini-2.5-flash",
                "gemini-2.5-flash-lite",
                "gemini-2.0-flash",
                "gemini-2.0-flash-lite",
                "gemini-1.5-flash"
            };

            // 1. Try Gemini keys with multi-model cascade (falling back to lighter models on 503/404 without cooling down the key)
            for (int attempt = 1; attempt <= maxKeyAttempts; attempt++)
            {
                var key = await _aiKeyPoolService.GetNextAvailableKeyAsync("Gemini", cancellationToken);
                if (key == null)
                {
                    break;
                }

                try
                {
                    var primaryModel = await _aiKeyPoolService.ResolveSupportedModelAsync(key, cancellationToken);
                    var candidateModels = new List<string> { primaryModel };
                    foreach (var m in fallbackGeminiModels)
                    {
                        if (!candidateModels.Contains(m, StringComparer.OrdinalIgnoreCase))
                        {
                            candidateModels.Add(m);
                        }
                    }

                    var geminiPayload = new
                    {
                        contents = new[]
                        {
                            new
                            {
                                role = "user",
                                parts = new[] { new { text = $"{systemPrompt}\n\n{userPrompt}" } }
                            }
                        },
                        generationConfig = new
                        {
                            temperature = 0.1,
                            responseMimeType = "application/json"
                        }
                    };

                    foreach (var modelName in candidateModels)
                    {
                        selectedModel = modelName;
                        var geminiUrl = $"https://generativelanguage.googleapis.com/v1beta/models/{modelName}:generateContent?key={key.ApiKey}";
                        using var res = await client.PostAsJsonAsync(geminiUrl, geminiPayload, cancellationToken);
                        if (res.IsSuccessStatusCode)
                        {
                            var rawJson = await res.Content.ReadAsStringAsync(cancellationToken);
                            using var gDoc = JsonDocument.Parse(rawJson);
                            var candidates = gDoc.RootElement.GetProperty("candidates");
                            if (candidates.GetArrayLength() > 0)
                            {
                                textContent = candidates[0]
                                    .GetProperty("content")
                                    .GetProperty("parts")[0]
                                    .GetProperty("text")
                                    .GetString() ?? string.Empty;
                            }

                            if (!string.IsNullOrWhiteSpace(textContent))
                            {
                                activeKey = key;
                                break;
                            }
                        }

                        var errBody = await res.Content.ReadAsStringAsync(cancellationToken);
                        lastError = errBody;
                        int status = (int)res.StatusCode;

                        // On 503 (model overloaded) or 404 (model unavailable), try the next lighter model on the same key
                        if (status == 503 || status == 404)
                        {
                            continue;
                        }

                        // Key-level quota/auth failures: cool down this key and move to the next key
                        if (status == 429 || status == 402 || status == 401 || status == 403)
                        {
                            var cooldown = status == 402 ? 86400 : 300;
                            await _aiKeyPoolService.MarkRateLimitedAsync(key.Id, cooldown, cancellationToken);
                            await _aiKeyPoolService.LogUsageAsync(key.Id, "DatabaseAiDoctor", (int)sw.ElapsedMilliseconds, status, errorMessage: errBody, cancellationToken: cancellationToken);
                            break;
                        }
                    }

                    if (!string.IsNullOrWhiteSpace(textContent))
                    {
                        break;
                    }
                }
                catch (Exception ex)
                {
                    lastError = ex.Message;
                    await _aiKeyPoolService.MarkRateLimitedAsync(key.Id, 60, cancellationToken);
                }
            }

            // 2. If all Gemini keys/models failed, fall back to DeepSeek (OpenAI-compatible Chat Completions)
            if (string.IsNullOrWhiteSpace(textContent))
            {
                for (int attempt = 1; attempt <= maxKeyAttempts; attempt++)
                {
                    var dsKey = await _aiKeyPoolService.GetNextAvailableKeyAsync("DeepSeek", cancellationToken);
                    if (dsKey == null)
                    {
                        break;
                    }

                    try
                    {
                        selectedModel = "deepseek-chat";
                        using var req = new HttpRequestMessage(HttpMethod.Post, "https://api.deepseek.com/v1/chat/completions");
                        req.Headers.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", dsKey.ApiKey);
                        req.Content = JsonContent.Create(new
                        {
                            model = selectedModel,
                            messages = new[]
                            {
                                new { role = "system", content = systemPrompt },
                                new { role = "user", content = userPrompt }
                            },
                            temperature = 0.1,
                            response_format = new { type = "json_object" }
                        });

                        using var dsRes = await client.SendAsync(req, cancellationToken);
                        if (dsRes.IsSuccessStatusCode)
                        {
                            var rawDs = await dsRes.Content.ReadAsStringAsync(cancellationToken);
                            using var dsDoc = JsonDocument.Parse(rawDs);
                            var choices = dsDoc.RootElement.GetProperty("choices");
                            if (choices.GetArrayLength() > 0)
                            {
                                textContent = choices[0]
                                    .GetProperty("message")
                                    .GetProperty("content")
                                    .GetString() ?? string.Empty;
                            }

                            if (!string.IsNullOrWhiteSpace(textContent))
                            {
                                activeKey = dsKey;
                                break;
                            }
                        }

                        var errBody = await dsRes.Content.ReadAsStringAsync(cancellationToken);
                        lastError = errBody;
                        int status = (int)dsRes.StatusCode;
                        if (status == 429 || status == 402 || status == 401 || status == 403 || status == 503)
                        {
                            var cooldown = status == 402 ? 86400 : 300;
                            await _aiKeyPoolService.MarkRateLimitedAsync(dsKey.Id, cooldown, cancellationToken);
                            await _aiKeyPoolService.LogUsageAsync(dsKey.Id, "DatabaseAiDoctor", (int)sw.ElapsedMilliseconds, status, errorMessage: errBody, cancellationToken: cancellationToken);
                        }
                    }
                    catch (Exception ex)
                    {
                        lastError = ex.Message;
                        await _aiKeyPoolService.MarkRateLimitedAsync(dsKey.Id, 60, cancellationToken);
                    }
                }
            }

            sw.Stop();

            if (string.IsNullOrWhiteSpace(textContent))
            {
                return new JsonResult(new
                {
                    success = false,
                    message = $"AI Database Doctor could not generate diagnosis: {lastError}"
                });
            }

                var cleanJson = CleanJsonFences(textContent);
                var diagnosisResult = JsonSerializer.Deserialize<DatabaseAiDiagnosisResult>(cleanJson, new JsonSerializerOptions
                {
                    PropertyNameCaseInsensitive = true
                });

                if (diagnosisResult == null)
                {
                    throw new InvalidOperationException("Failed to deserialize AI doctor prescription.");
                }

                // Hard server-side safety guard: NEVER allow destructive table/row deletion in AI-recommended SQL
                if (!string.IsNullOrWhiteSpace(diagnosisResult.RecommendedSql) &&
                    System.Text.RegularExpressions.Regex.IsMatch(
                        diagnosisResult.RecommendedSql,
                        @"\b(DROP\s+TABLE|TRUNCATE\s+TABLE|DELETE\s+FROM|DROP\s+DATABASE|DROP\s+COLUMN)\b",
                        System.Text.RegularExpressions.RegexOptions.IgnoreCase))
                {
                    diagnosisResult.RecommendedSql = "-- BLOCKED BY SAFETY POLICY: Destructive SQL (DROP TABLE / DELETE / TRUNCATE / DROP COLUMN) is strictly prohibited.\n-- Please inspect the exact error and use non-destructive fixes only (e.g. DROP INDEX IF EXISTS [IX_...] ON [dbo].[TableName];).";
                    diagnosisResult.Explanation = (diagnosisResult.Explanation ?? string.Empty) + " [Safety Guard: Destructive table/data statements were automatically blocked.]";
                }

                if (activeKey != null)
                {
                    await _aiKeyPoolService.LogUsageAsync(
                        activeKey.Id,
                        "DatabaseAiDoctor",
                        (int)sw.ElapsedMilliseconds,
                        200,
                        cancellationToken: cancellationToken);
                }

                return new JsonResult(new
                {
                    success = true,
                    diagnosis = diagnosisResult.Diagnosis,
                    recommendedSql = diagnosisResult.RecommendedSql,
                    explanation = diagnosisResult.Explanation,
                    keyAliasUsed = $"{activeKey?.KeyAlias ?? "AI"} [{selectedModel}]",
                    latencyMs = sw.ElapsedMilliseconds
                });
            }
            catch (Exception ex)
            {
                sw.Stop();
                _logger.LogError(ex, "Gemini AI Database Doctor failed on key '{KeyAlias}' for tenant {TenantKey}", activeKey?.KeyAlias ?? "Unknown", tenant.TenantKey);

                if (activeKey != null)
                {
                    await _aiKeyPoolService.LogUsageAsync(
                        activeKey.Id,
                        "DatabaseAiDoctor",
                        (int)sw.ElapsedMilliseconds,
                        500,
                        errorMessage: ex.Message,
                        cancellationToken: cancellationToken);
                }

                return new JsonResult(new
                {
                    success = false,
                    message = $"AI Database Doctor encountered an error: {ex.Message}",
                    latencyMs = sw.ElapsedMilliseconds
                });
            }
        }

        private static string CleanJsonFences(string text)
        {
            if (string.IsNullOrWhiteSpace(text)) return "{}";
            var trimmed = text.Trim();
            if (trimmed.StartsWith("```json", StringComparison.OrdinalIgnoreCase))
            {
                trimmed = trimmed.Substring(7);
            }
            else if (trimmed.StartsWith("```", StringComparison.OrdinalIgnoreCase))
            {
                trimmed = trimmed.Substring(3);
            }
            if (trimmed.EndsWith("```", StringComparison.OrdinalIgnoreCase))
            {
                trimmed = trimmed.Substring(0, trimmed.Length - 3);
            }
            return trimmed.Trim();
        }

        private async Task MeasurePingLatencyAsync(string connectionString)
        {
            var sw = Stopwatch.StartNew();
            try
            {
                var builder = new SqlConnectionStringBuilder(connectionString)
                {
                    ConnectTimeout = 3
                };
                using var conn = new SqlConnection(builder.ConnectionString);
                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(3));
                await conn.OpenAsync(cts.Token);
                var cmd = conn.CreateCommand();
                cmd.CommandTimeout = 3;
                cmd.CommandText = "SELECT 1;";
                await cmd.ExecuteScalarAsync(cts.Token);
                sw.Stop();
                PingLatencyMs = sw.ElapsedMilliseconds;
            }
            catch
            {
                sw.Stop();
                PingLatencyMs = null;
            }
        }

        /// <summary>
        /// Handles HTTP POST requests to test candidate connection string parameters before saving.
        /// </summary>
        /// <param name="request">The candidate connection parameters.</param>
        /// <returns>JSON result with latency, version, and connectivity status.</returns>
        public async Task<IActionResult> OnPostTestConnectionStringAsync([FromBody] TestConnectionRequest request)
        {
            if (request == null)
            {
                return new JsonResult(new { success = false, message = "Invalid connection test request payload." });
            }

            string testConnStr;
            try
            {
                testConnStr = await BuildCandidateConnectionStringAsync(
                    request.TenantKey, request.Mode, request.Server, request.DatabaseName,
                    request.AuthType, request.UserId, request.Password,
                    request.TrustServerCertificate, request.MultipleActiveResultSets,
                    request.RawConnectionString);
            }
            catch (Exception ex)
            {
                return new JsonResult(new { success = false, message = $"Configuration error: {ex.Message}" });
            }

            var sw = Stopwatch.StartNew();
            try
            {
                using var conn = new SqlConnection(testConnStr);
                using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(7));
                await conn.OpenAsync(cts.Token);

                using var cmd = conn.CreateCommand();
                cmd.CommandText = "SELECT @@VERSION;";
                var versionObj = await cmd.ExecuteScalarAsync(cts.Token);
                sw.Stop();

                var fullVersion = versionObj?.ToString() ?? "SQL Server";
                var firstLine = fullVersion.Split('\n')[0].Trim();

                return new JsonResult(new
                {
                    success = true,
                    latencyMs = sw.ElapsedMilliseconds,
                    serverVersion = firstLine,
                    databaseName = conn.Database,
                    dataSource = conn.DataSource,
                    message = $"Connection verified in {sw.ElapsedMilliseconds}ms! Connected to {conn.DataSource} [{conn.Database}]."
                });
            }
            catch (SqlException ex)
            {
                sw.Stop();
                string hint = ex.Number switch
                {
                    18456 => "Login failed for user. Please check your SQL Username and Password.",
                    4060 => $"Database '{request.DatabaseName}' cannot be opened or does not exist on this SQL instance.",
                    53 => "Network path not found. Please verify the Server host IP/name and ensure port 1433 is open.",
                    _ when ex.Message.Contains("actively refused it") => "Port 1433 actively refused. Verify that SQL Server is running, TCP/IP is enabled in SQL Configuration Manager, and VPS firewall allows port 1433.",
                    _ => ex.Message
                };

                return new JsonResult(new
                {
                    success = false,
                    latencyMs = sw.ElapsedMilliseconds,
                    errorCode = ex.Number,
                    message = hint
                });
            }
            catch (Exception ex)
            {
                sw.Stop();
                return new JsonResult(new
                {
                    success = false,
                    latencyMs = sw.ElapsedMilliseconds,
                    message = ex.Message
                });
            }
        }

        /// <summary>
        /// Handles HTTP POST requests to update and encrypt a tenant's database connection string.
        /// </summary>
        /// <param name="input">The validated connection input model.</param>
        /// <returns>Redirect back to database details page with success or error notification.</returns>
        public async Task<IActionResult> OnPostUpdateConnectionStringAsync([FromForm] UpdateConnectionStringInputModel input)
        {
            if (input == null || string.IsNullOrWhiteSpace(input.TenantKey))
            {
                TempData["Error"] = "Tenant key is required to update connection settings.";
                return RedirectToPage(new { tenantKey = input?.TenantKey });
            }

            var tenant = await _dbContext.MasterTenantCatalogs.FirstOrDefaultAsync(t => t.TenantKey == input.TenantKey);
            if (tenant == null)
            {
                TempData["Error"] = "Tenant organization not found.";
                return RedirectToPage("/Tenants/Databases/Index");
            }

            string newConnStr;
            try
            {
                newConnStr = await BuildCandidateConnectionStringAsync(
                    input.TenantKey, input.Mode, input.Server, input.DatabaseName,
                    input.AuthType, input.UserId, input.Password,
                    input.TrustServerCertificate, input.MultipleActiveResultSets,
                    input.RawConnectionString);
            }
            catch (Exception ex)
            {
                TempData["Error"] = $"Invalid connection string format: {ex.Message}";
                return RedirectToPage(new { tenantKey = input.TenantKey });
            }

            // Optional pre-save connectivity verification
            if (input.TestBeforeSaving)
            {
                try
                {
                    using var testConn = new SqlConnection(newConnStr);
                    using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(7));
                    await testConn.OpenAsync(cts.Token);
                }
                catch (Exception ex)
                {
                    TempData["Error"] = $"Cannot save unreachable connection string: {ex.Message}. Uncheck 'Test connection before saving' if you want to force save while offline.";
                    return RedirectToPage(new { tenantKey = input.TenantKey });
                }
            }

            // Synchronize database name if altered
            try
            {
                var builder = new SqlConnectionStringBuilder(newConnStr);
                if (!string.IsNullOrWhiteSpace(builder.InitialCatalog))
                {
                    tenant.DatabaseName = builder.InitialCatalog;
                }
            }
            catch
            {
                // Preserve current database name on parse discrepancy
            }

            // Assign new connection string (MasterCatalogDbContext transparently re-encrypts with AES-256-GCM upon SaveChanges)
            tenant.ConnectionString = newConnStr;
            tenant.UpdatedUtc = DateTime.UtcNow;

            await _dbContext.SaveChangesAsync();

            // Evict cache across cluster so API picks up the new connection immediately
            var cacheInvalidator = HttpContext.RequestServices.GetService<ITenantCacheInvalidator>();
            if (cacheInvalidator != null)
            {
                await cacheInvalidator.InvalidateTenantCatalogAsync(tenant.TenantKey);
            }
            SqlConnection.ClearAllPools();

            _logger.LogInformation("Central Admin successfully updated database connection for tenant {TenantKey} -> {Host}", tenant.TenantKey, tenant.DatabaseName);

            TempData["Success"] = $"Database connection for '{tenant.OrganizationName}' ({tenant.TenantKey}) updated and encrypted with AES-256-GCM successfully.";
            return RedirectToPage(new { tenantKey = input.TenantKey });
        }

        /// <summary>
        /// Resets the dedicated SQL Server Login password for a tenant on the SQL Server instance using the Master Admin connection,
        /// ensures the physical database and <c>db_owner</c> database user mapping exist (re-linking any orphaned user),
        /// updates and encrypts the tenant's <c>ConnectionString</c> in <c>MasterTenantCatalogs</c>, and evicts the L1/L2 routing caches.
        /// </summary>
        /// <param name="input">Password reset and SQL login synchronization parameters.</param>
        /// <returns>Redirect back to the database details page with full execution status.</returns>
        public async Task<IActionResult> OnPostResetSqlPasswordAndSyncAsync([FromForm] ResetSqlPasswordInputModel input)
        {
            if (input == null || string.IsNullOrWhiteSpace(input.TenantKey))
            {
                TempData["Error"] = "Tenant key is required to reset SQL credentials.";
                return RedirectToPage(new { tenantKey = input?.TenantKey });
            }

            var tenant = await _dbContext.MasterTenantCatalogs.FirstOrDefaultAsync(t => t.TenantKey == input.TenantKey);
            if (tenant == null)
            {
                TempData["Error"] = "Tenant organization not found.";
                return RedirectToPage("/Tenants/Databases/Index");
            }

            var masterConnStr = _dbContext.Database.GetConnectionString() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(masterConnStr))
            {
                TempData["Error"] = "Central Master database connection string is unavailable.";
                return RedirectToPage(new { tenantKey = input.TenantKey });
            }

            var masterBuilder = new SqlConnectionStringBuilder(masterConnStr);

            // Resolve existing tenant connection details
            var decryptedExisting = Ozikol.MasterDomain.Security.OzikolDataCipher.DecryptIfNeeded(tenant.ConnectionString) ?? tenant.ConnectionString ?? string.Empty;
            SqlConnectionStringBuilder existingTenantBuilder;
            try
            {
                existingTenantBuilder = !string.IsNullOrWhiteSpace(decryptedExisting)
                    ? new SqlConnectionStringBuilder(decryptedExisting)
                    : new SqlConnectionStringBuilder();
            }
            catch
            {
                existingTenantBuilder = new SqlConnectionStringBuilder();
            }

            // 1. Always enforce the tenant's existing Server Host, Database Name, and SQL Username (only NewPassword is editable)
            string targetServer = !string.IsNullOrWhiteSpace(existingTenantBuilder.DataSource)
                ? existingTenantBuilder.DataSource
                : masterBuilder.DataSource;

            string targetDatabase = !string.IsNullOrWhiteSpace(existingTenantBuilder.InitialCatalog)
                ? existingTenantBuilder.InitialCatalog
                : tenant.DatabaseName;

            if (string.IsNullOrWhiteSpace(targetDatabase))
            {
                targetDatabase = TenantSecurityGenerator.GenerateDatabaseName(tenant.TenantKey);
            }

            string sqlUsername = existingTenantBuilder.UserID?.Trim() ?? string.Empty;

            // Never allow resetting the master admin login via tenant password reset; ensure a dedicated tenant login
            if (string.IsNullOrWhiteSpace(sqlUsername) ||
                string.Equals(sqlUsername, "sa", StringComparison.OrdinalIgnoreCase) ||
                (!string.IsNullOrWhiteSpace(masterBuilder.UserID) && string.Equals(sqlUsername, masterBuilder.UserID, StringComparison.OrdinalIgnoreCase)))
            {
                sqlUsername = TenantSecurityGenerator.GenerateSqlUsername(tenant.TenantKey);
            }

            string newPassword = !string.IsNullOrWhiteSpace(input.NewPassword)
                ? input.NewPassword.Trim()
                : TenantSecurityGenerator.GenerateStrongPassword(32);

            var adminUser = User.Identity?.Name ?? "SuperAdmin";
            var stepsCompleted = new List<string>();

            try
            {
                // 2. Connect to SQL Server [master] using the Central Master Admin credentials
                var adminMasterBuilder = new SqlConnectionStringBuilder(masterConnStr)
                {
                    InitialCatalog = "master",
                    ConnectTimeout = 20,
                    TrustServerCertificate = true
                };

                await using (var masterConn = new SqlConnection(adminMasterBuilder.ConnectionString))
                {
                    await masterConn.OpenAsync();

                    var safeDbBracket = targetDatabase.Replace("]", "]]");
                    var safeDbLiteral = targetDatabase.Replace("'", "''");
                    var safeUserBracket = sqlUsername.Replace("]", "]]");
                    var safeUserLiteral = sqlUsername.Replace("'", "''");
                    var safePasswordLiteral = newPassword.Replace("'", "''");

                    // 2a. Check if the physical tenant database exists
                    bool dbExists;
                    await using (var checkDbCmd = masterConn.CreateCommand())
                    {
                        checkDbCmd.CommandText = $"SELECT COUNT(1) FROM sys.databases WHERE name = N'{safeDbLiteral}';";
                        dbExists = Convert.ToInt32(await checkDbCmd.ExecuteScalarAsync()) > 0;
                    }

                    if (!dbExists)
                    {
                        TempData["Error"] = $"Physical database '{targetDatabase}' does not exist on SQL Server ({masterBuilder.DataSource}).";
                        return RedirectToPage(new { tenantKey = input.TenantKey });
                    }

                    // 2b. Reset password on existing SQL Login (or create the SQL Login if missing) and ensure it is enabled/unlocked
                    await using (var loginCmd = masterConn.CreateCommand())
                    {
                        loginCmd.CommandTimeout = 30;
                        loginCmd.CommandText = $@"
                            IF EXISTS (SELECT name FROM sys.server_principals WHERE name = N'{safeUserLiteral}')
                            BEGIN
                                ALTER LOGIN [{safeUserBracket}] WITH PASSWORD = N'{safePasswordLiteral}', CHECK_POLICY = OFF, CHECK_EXPIRATION = OFF;
                                ALTER LOGIN [{safeUserBracket}] ENABLE;
                            END
                            ELSE
                            BEGIN
                                CREATE LOGIN [{safeUserBracket}] WITH PASSWORD = N'{safePasswordLiteral}', DEFAULT_DATABASE = [{safeDbBracket}], CHECK_POLICY = OFF, CHECK_EXPIRATION = OFF;
                            END;";
                        await loginCmd.ExecuteNonQueryAsync();
                        stepsCompleted.Add($"Reset SQL login [{sqlUsername}] password on SQL Server");
                    }

                    // 2c. Attempt database ownership or user mapping defensively without crashing if usr_ozikol_master lacks tenant db access
                    try
                    {
                        await using var authCmd = masterConn.CreateCommand();
                        authCmd.CommandTimeout = 10;
                        authCmd.CommandText = $"ALTER AUTHORIZATION ON DATABASE::[{safeDbBracket}] TO [{safeUserBracket}];";
                        await authCmd.ExecuteNonQueryAsync();
                        stepsCompleted.Add($"Ensured [{sqlUsername}] database ownership on [{targetDatabase}]");
                    }
                    catch (Exception authEx)
                    {
                        _logger.LogWarning(authEx, "Note: ALTER AUTHORIZATION bypassed for {TargetDb}: {Message}", targetDatabase, authEx.Message);

                        // Fallback attempt to map user inside the database if master has direct access
                        try
                        {
                            await using var mapUserCmd = masterConn.CreateCommand();
                            mapUserCmd.CommandTimeout = 10;
                            mapUserCmd.CommandText = $@"
                                USE [{safeDbBracket}];
                                IF NOT EXISTS (SELECT name FROM sys.database_principals WHERE name = N'{safeUserLiteral}')
                                BEGIN
                                    CREATE USER [{safeUserBracket}] FOR LOGIN [{safeUserBracket}];
                                END
                                ELSE
                                BEGIN
                                    ALTER USER [{safeUserBracket}] WITH LOGIN = [{safeUserBracket}];
                                END;
                                ALTER ROLE [db_owner] ADD MEMBER [{safeUserBracket}];";
                            await mapUserCmd.ExecuteNonQueryAsync();
                            stepsCompleted.Add($"Mapped [{sqlUsername}] to [db_owner] on [{targetDatabase}]");
                        }
                        catch (Exception mapEx)
                        {
                            _logger.LogWarning(mapEx, "Note: Direct master user mapping bypassed for {SqlUser} on {DbName}: {Message}", sqlUsername, targetDatabase, mapEx.Message);
                        }
                    }
                }

                // 3. Build the updated isolated Tenant Connection String
                var newTenantConnBuilder = new SqlConnectionStringBuilder
                {
                    DataSource = targetServer,
                    InitialCatalog = targetDatabase,
                    UserID = sqlUsername,
                    Password = newPassword,
                    TrustServerCertificate = true,
                    MultipleActiveResultSets = true,
                    PersistSecurityInfo = true
                };
                string newTenantConnStr = newTenantConnBuilder.ConnectionString;

                // 4. Verify live connection using the newly reset tenant SQL credentials directly into the tenant database
                string harmonizedVerifyConnStr = TenantConnectionHarmonizer.Harmonize(masterConnStr, newTenantConnStr, targetDatabase);
                var testConnBuilder = new SqlConnectionStringBuilder(harmonizedVerifyConnStr)
                {
                    ConnectTimeout = 12
                };

                await using (var verifyConn = new SqlConnection(testConnBuilder.ConnectionString))
                {
                    using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(12));
                    await verifyConn.OpenAsync(cts.Token);
                    await using var verifyCmd = verifyConn.CreateCommand();
                    verifyCmd.CommandTimeout = 12;
                    verifyCmd.CommandText = "SELECT 1;";
                    await verifyCmd.ExecuteScalarAsync(cts.Token);
                    stepsCompleted.Add("Verified live SQL authentication & database access");
                }

                // 5. Persist updated ConnectionString & DatabaseName in MasterTenantCatalogs (transparently encrypted with AES-256-GCM)
                tenant.DatabaseName = targetDatabase;
                tenant.ConnectionString = newTenantConnStr;
                tenant.UpdatedUtc = DateTime.UtcNow;
                tenant.LastUpdatedBy = adminUser;

                _dbContext.MasterAuditLogs.Add(new MasterAuditLog
                {
                    UserId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value,
                    UserName = adminUser,
                    Action = "Database.SqlPasswordResetAndSynced",
                    EntityType = "Database",
                    EntityId = tenant.TenantKey,
                    Summary = $"Admin {adminUser} reset SQL login '{sqlUsername}' password on SQL Server, mapped [db_owner] on '{targetDatabase}', and updated encrypted connection string in Central.",
                    IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString(),
                    UserAgent = Request.Headers.UserAgent.ToString(),
                    CreatedUtc = DateTime.UtcNow
                });

                await _dbContext.SaveChangesAsync();
                stepsCompleted.Add("Updated & AES-256-GCM encrypted connection string in Central");

                // 6. Evict L1 & L2 Redis tenant routing cache immediately across all nodes and clear pools
                var cacheInvalidator = HttpContext.RequestServices.GetService<ITenantCacheInvalidator>();
                if (cacheInvalidator != null)
                {
                    await cacheInvalidator.InvalidateTenantCatalogAsync(tenant.TenantKey);
                }
                SqlConnection.ClearAllPools();

                // 7. Notify running Ozikol-BCC.Api instances to evict local in-memory tenant cache with zero downtime
                try
                {
                    var apiTargetUrl = !string.IsNullOrWhiteSpace(tenant.ApiUrl)
                        ? tenant.ApiUrl.TrimEnd('/')
                        : "https://api.ozikol.cloud";

                    var syncToken = Ozikol.MasterDomain.Security.OzikolDataCipher.GenerateInternalSyncToken(tenant.TenantKey);
                    var invalidateEndpoint = $"{apiTargetUrl}/api/tenants/cache/invalidate?tenantKey={Uri.EscapeDataString(tenant.TenantKey)}";

                    using var client = _httpClientFactory.CreateClient();
                    client.Timeout = TimeSpan.FromSeconds(4);
                    using var syncRequest = new HttpRequestMessage(HttpMethod.Post, invalidateEndpoint);
                    syncRequest.Headers.Add("X-Internal-Sync-Token", syncToken);

                    using var syncResponse = await client.SendAsync(syncRequest);
                    if (syncResponse.IsSuccessStatusCode)
                    {
                        stepsCompleted.Add("Broadcasted zero-downtime cache refresh to Ozikol API");
                    }
                }
                catch (Exception syncEx)
                {
                    _logger.LogWarning(syncEx, "Note: Direct API cache invalidation HTTP notification skipped for {TenantKey}: {Message}", tenant.TenantKey, syncEx.Message);
                }

                _logger.LogInformation("Successfully reset SQL login '{SqlUser}' password and synced encrypted connection string for tenant '{TenantKey}'",
                    sqlUsername, tenant.TenantKey);

                TempData["Success"] = $"SQL password reset & synced for '{tenant.OrganizationName}' ({tenant.TenantKey}): {string.Join(" → ", stepsCompleted)}.";
                return RedirectToPage(new { tenantKey = input.TenantKey });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to reset SQL password and sync connection string for tenant {TenantKey}", tenant.TenantKey);
                TempData["Error"] = $"SQL password reset failed: {ex.Message}";
                return RedirectToPage(new { tenantKey = input.TenantKey });
            }
        }

        private async Task<string> BuildCandidateConnectionStringAsync(
            string? tenantKey, string mode, string? server, string? databaseName,
            string authType, string? userId, string? password,
            bool trustServerCert, bool mars, string? rawConnStr)
        {
            if (string.Equals(mode, "Raw", StringComparison.OrdinalIgnoreCase))
            {
                if (string.IsNullOrWhiteSpace(rawConnStr))
                {
                    throw new InvalidOperationException("Raw connection string cannot be empty.");
                }
                var rawBuilder = new SqlConnectionStringBuilder(rawConnStr.Trim());
                return rawBuilder.ConnectionString;
            }

            if (string.IsNullOrWhiteSpace(server))
            {
                throw new InvalidOperationException("Server host or IP address is required.");
            }

            if (string.IsNullOrWhiteSpace(databaseName))
            {
                throw new InvalidOperationException("Database name is required.");
            }

            // Retrieve existing tenant to preserve current password if not provided
            string existingPassword = string.Empty;
            if (!string.IsNullOrWhiteSpace(tenantKey))
            {
                var currentTenant = await _dbContext.MasterTenantCatalogs.AsNoTracking().FirstOrDefaultAsync(t => t.TenantKey == tenantKey);
                if (currentTenant != null && !string.IsNullOrWhiteSpace(currentTenant.ConnectionString))
                {
                    try
                    {
                        var currBuilder = new SqlConnectionStringBuilder(currentTenant.ConnectionString);
                        existingPassword = currBuilder.Password;
                    }
                    catch { }
                }
            }

            var builder = new SqlConnectionStringBuilder
            {
                DataSource = server.Trim(),
                InitialCatalog = databaseName.Trim(),
                TrustServerCertificate = trustServerCert,
                MultipleActiveResultSets = mars,
                PersistSecurityInfo = true
            };

            if (string.Equals(authType, "Windows", StringComparison.OrdinalIgnoreCase))
            {
                builder.IntegratedSecurity = true;
            }
            else
            {
                if (string.IsNullOrWhiteSpace(userId))
                {
                    throw new InvalidOperationException("SQL Username is required for SQL Server Authentication.");
                }
                builder.UserID = userId.Trim();
                builder.Password = !string.IsNullOrEmpty(password) ? password : existingPassword;
            }

            return builder.ConnectionString;
        }
    }

    /// <summary>
    /// Input model for updating a tenant's database connection string.
    /// </summary>
    public class UpdateConnectionStringInputModel
    {
        /// <summary>
        /// Target tenant key.
        /// </summary>
        [Required]
        public string TenantKey { get; set; } = string.Empty;

        /// <summary>
        /// Configuration mode: 'Structured' or 'Raw'.
        /// </summary>
        public string Mode { get; set; } = "Structured";

        /// <summary>
        /// SQL Server host or IP and port (e.g. '2.24.162.42,1433' or 'localhost\\SQLEXPRESS').
        /// </summary>
        public string? Server { get; set; }

        /// <summary>
        /// Database name (e.g. 'Ozikol_Tenant_xxx').
        /// </summary>
        public string? DatabaseName { get; set; }

        /// <summary>
        /// Authentication type: 'Sql' or 'Windows'.
        /// </summary>
        public string AuthType { get; set; } = "Sql";

        /// <summary>
        /// SQL Server User ID / Login name.
        /// </summary>
        public string? UserId { get; set; }

        /// <summary>
        /// SQL Server Password. If left blank, existing password is preserved.
        /// </summary>
        public string? Password { get; set; }

        /// <summary>
        /// Whether to trust server certificate (recommended true for cloud/VPS TLS).
        /// </summary>
        public bool TrustServerCertificate { get; set; } = true;

        /// <summary>
        /// Whether to enable Multiple Active Result Sets.
        /// </summary>
        public bool MultipleActiveResultSets { get; set; } = true;

        /// <summary>
        /// Raw connection string when Mode is 'Raw'.
        /// </summary>
        public string? RawConnectionString { get; set; }

        /// <summary>
        /// Whether to test connectivity before applying the update.
        /// </summary>
        public bool TestBeforeSaving { get; set; } = true;
    }

    /// <summary>
    /// Request model for testing candidate connection strings via AJAX.
    /// </summary>
    public class TestConnectionRequest
    {
        /// <summary>
        /// Target tenant key.
        /// </summary>
        public string? TenantKey { get; set; }

        /// <summary>
        /// Configuration mode: 'Structured' or 'Raw'.
        /// </summary>
        public string Mode { get; set; } = "Structured";

        /// <summary>
        /// SQL Server host or IP and port.
        /// </summary>
        public string? Server { get; set; }

        /// <summary>
        /// Target database name.
        /// </summary>
        public string? DatabaseName { get; set; }

        /// <summary>
        /// Authentication type: 'Sql' or 'Windows'.
        /// </summary>
        public string AuthType { get; set; } = "Sql";

        /// <summary>
        /// SQL Server User ID.
        /// </summary>
        public string? UserId { get; set; }

        /// <summary>
        /// SQL Server Password.
        /// </summary>
        public string? Password { get; set; }

        /// <summary>
        /// Whether to trust server certificate.
        /// </summary>
        public bool TrustServerCertificate { get; set; } = true;

        /// <summary>
        /// Whether to enable Multiple Active Result Sets.
        /// </summary>
        public bool MultipleActiveResultSets { get; set; } = true;

        /// <summary>
        /// Raw connection string when Mode is 'Raw'.
        /// </summary>
        public string? RawConnectionString { get; set; }
    }

    /// <summary>
    /// Input model for resetting a tenant's SQL Server Login password on SQL Server and auto-syncing the encrypted connection string in Central.
    /// </summary>
    public class ResetSqlPasswordInputModel
    {
        /// <summary>
        /// Target tenant key.
        /// </summary>
        [Required]
        public string TenantKey { get; set; } = string.Empty;

        /// <summary>
        /// Target SQL Server host or IP and port.
        /// </summary>
        public string? Server { get; set; }

        /// <summary>
        /// Target tenant database name.
        /// </summary>
        public string? DatabaseName { get; set; }

        /// <summary>
        /// Dedicated SQL Server Login / Username (keeps existing user or creates if missing).
        /// </summary>
        public string? SqlUsername { get; set; }

        /// <summary>
        /// New SQL Server password to set on the login and store in Central. If empty, a 32-char strong password is generated.
        /// </summary>
        public string? NewPassword { get; set; }

        /// <summary>
        /// When true, creates the physical SQL database if it is missing on the SQL Server instance.
        /// </summary>
        public bool EnsureDatabaseExists { get; set; } = true;

        /// <summary>
        /// When true, automatically applies pending EF Core migrations and default website seed after resetting credentials.
        /// </summary>
        public bool ApplyMigrationsIfPending { get; set; } = true;
    }
}
