using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Logging;
using Ozikol.Central.Services.Backup;
using Ozikol.MasterDomain.Models;

namespace Ozikol.Central.Services.Jobs.Handlers
{
    /// <summary>
    /// Background job handler executing automated daily 2:00 AM UTC database backups for the Central Master Catalog
    /// and all active sovereign tenant databases, verifying cryptographic SHA-256 checksums, offsite vaulting to Cloudflare R2,
    /// and enforcing Sacred Anchor retention pruning.
    /// </summary>
    public class DatabaseBackupJobHandler : IBackgroundJobHandler
    {
        private readonly IDatabaseBackupService _backupService;
        private readonly ILogger<DatabaseBackupJobHandler> _logger;

        /// <summary>
        /// Initializes a new instance of the <see cref="DatabaseBackupJobHandler"/> class.
        /// </summary>
        /// <param name="backupService">Database backup and disaster recovery service.</param>
        /// <param name="logger">Structured logger instance.</param>
        public DatabaseBackupJobHandler(
            IDatabaseBackupService backupService,
            ILogger<DatabaseBackupJobHandler> logger)
        {
            _backupService = backupService;
            _logger = logger;
        }

        /// <inheritdoc />
        public string JobKey => "central.database-backup-daily";

        /// <inheritdoc />
        public string DisplayName => "Automated Daily 2:00 AM Database Backup & Cloudflare R2 Vault";

        /// <inheritdoc />
        public string Category => "System Maintenance";

        /// <inheritdoc />
        public BackgroundJobScope Scope => BackgroundJobScope.Central;

        /// <inheritdoc />
        public string Description => "Executes scheduled 2:00 AM UTC native compressed backups of Master Catalog and all active sovereign tenant databases, validates SHA-256 checksums, vaults snapshots offsite to Cloudflare R2, and enforces Sacred Anchor retention pruning.";

        /// <inheritdoc />
        public int DefaultIntervalSeconds => 86400; // 24 hours (executed daily at 2:00 AM UTC)

        /// <summary>
        /// Executes the 2:00 AM UTC platform backup workflow across Master and active sovereign tenants.
        /// </summary>
        /// <param name="context">The execution context provided by the Central background orchestrator.</param>
        /// <param name="cancellationToken">Cancellation token for async operations.</param>
        /// <returns>Execution result summarizing success counts, failed counts, duration, and detailed telemetry lines.</returns>
        public async Task<JobExecutionResult> ExecuteAsync(JobExecutionContext context, CancellationToken cancellationToken = default)
        {
            _logger.LogInformation("🕒 [DatabaseBackupJob] Starting scheduled daily 2:00 AM UTC multi-tenant database backup cycle...");

            try
            {
                var (successCount, failedCount, logs) = await _backupService.ExecuteBackupAllAsync(
                    backupType: "ScheduledDaily2Am",
                    cancellationToken: cancellationToken);

                var total = successCount + failedCount;
                var summary = failedCount == 0
                    ? $"Daily 2:00 AM backup cycle completed successfully: {successCount}/{total} databases vaulted."
                    : $"Daily 2:00 AM backup cycle completed with warnings: {successCount}/{total} succeeded, {failedCount} failed.";

                if (failedCount > 0 && successCount == 0)
                {
                    return JobExecutionResult.Failed(
                        errorMessage: $"All {total} database snapshots failed during backup execution.",
                        summary: summary,
                        logs: logs);
                }

                return JobExecutionResult.Succeeded(
                    itemsCount: successCount,
                    summary: summary,
                    logs: logs);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "❌ [DatabaseBackupJob] Unhandled exception occurred during automated daily database backup execution.");
                return JobExecutionResult.Failed(
                    errorMessage: ex.ToString(),
                    summary: $"Automated daily backup encountered unhandled exception: {ex.Message}");
            }
        }
    }
}
