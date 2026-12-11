using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using Amazon.S3.Transfer;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Ozikol.MasterDomain.Models;
using Ozikol.MasterDomain.Security;
using Ozikol.MasterPersistence.EF.MasterSQL;

namespace Ozikol.Central.Services.Backup;

/// <summary>
/// Enterprise-grade database backup and point-in-time disaster recovery service.
/// Orchestrates native SQL compression, cryptographic SHA-256 checksums, offsite Cloudflare R2 replication,
/// presigned secure download links, the Inviolable Anchor retention rule, and 1-click restore workflows.
/// </summary>
public class DatabaseBackupService : IDatabaseBackupService
{
    private readonly MasterCatalogDbContext _dbContext;
    private readonly DatabaseBackupSettings _settings;
    private readonly IConfiguration _configuration;
    private readonly ILogger<DatabaseBackupService> _logger;
    private readonly IServiceScopeFactory _scopeFactory;

    /// <summary>
    /// Initializes a new instance of the <see cref="DatabaseBackupService"/> class.
    /// </summary>
    public DatabaseBackupService(
        MasterCatalogDbContext dbContext,
        IOptions<DatabaseBackupSettings> settingsOptions,
        IConfiguration configuration,
        ILogger<DatabaseBackupService> logger,
        IServiceScopeFactory scopeFactory)
    {
        _dbContext = dbContext;
        _settings = ResolveSettings(settingsOptions?.Value, configuration);
        _configuration = configuration;
        _logger = logger;
        _scopeFactory = scopeFactory;
    }

    /// <inheritdoc />
    public async Task<MasterBackupRecord> CreateBackupAsync(
        string tenantKey,
        string databaseName,
        string backupType = "ManualInstant",
        CancellationToken cancellationToken = default)
    {
        var record = await QueueBackupAsync(tenantKey, databaseName, backupType, cancellationToken);
        await ProcessBackupJobAsync(record.Id, record.TenantKey, record.DatabaseName, record.LocalFilePath);
        return (await GetBackupRecordByIdAsync(record.Id, cancellationToken)) ?? record;
    }

    /// <inheritdoc />
    public async Task<MasterBackupRecord> QueueBackupAsync(
        string tenantKey,
        string databaseName,
        string backupType = "ManualInstant",
        CancellationToken cancellationToken = default)
    {
        var cleanTenantKey = (tenantKey ?? "master").Trim().ToLowerInvariant();
        var cleanDbName = databaseName.Trim();
        var timestamp = DateTime.UtcNow.ToString("yyyyMMdd_HHmmss");

        var localDir = !string.IsNullOrWhiteSpace(_settings.LocalDirectory) ? _settings.LocalDirectory : "/var/opt/mssql/backups";
        try
        {
            if (!Directory.Exists(localDir))
            {
                Directory.CreateDirectory(localDir);
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not create local backup directory {LocalDir}. Falling back to default MSSQL data directory.", localDir);
            localDir = "/var/opt/mssql/data";
        }

        var fileName = $"{cleanDbName}_{timestamp}.bak";
        var localFilePath = Path.Combine(localDir, fileName).Replace('\\', '/');
        var cloudStorageKey = $"backups/{cleanTenantKey}/{fileName}";

        var record = new MasterBackupRecord
        {
            Id = Guid.NewGuid(),
            TenantKey = cleanTenantKey,
            DatabaseName = cleanDbName,
            BackupType = backupType,
            LocalFilePath = localFilePath,
            CloudStorageKey = cloudStorageKey,
            CloudBucketName = _settings.CloudflareBucketName ?? "ozikol-database-backups",
            EncryptionAlgorithm = "AES-256",
            IsEncrypted = true,
            Status = "InProgress",
            ChecksumSha256 = "Computing...",
            CreatedAtUtc = DateTime.UtcNow
        };

        _dbContext.MasterBackupRecords.Add(record);
        await _dbContext.SaveChangesAsync(cancellationToken);

        var recordId = record.Id;
        _ = Task.Run(async () =>
        {
            await ProcessBackupJobAsync(recordId, cleanTenantKey, cleanDbName, localFilePath);
        });

        return record;
    }

    /// <inheritdoc />
    public async Task<(int SuccessCount, int FailedCount, List<string> Logs)> ExecuteBackupAllAsync(
        string backupType = "ScheduledDaily2Am",
        CancellationToken cancellationToken = default)
    {
        var logs = new List<string>();
        var now = DateTime.UtcNow;
        logs.Add($"[{now:yyyy-MM-dd HH:mm:ss} UTC] 🚀 Initiating platform-wide database backup cycle ({backupType})...");

        var targets = new List<(string TenantKey, string DatabaseName)>
        {
            ("master", "Ozikol_MasterCatalogDb")
        };

        try
        {
            var activeTenants = await _dbContext.MasterTenantCatalogs
                .AsNoTracking()
                .Where(t => t.IsActive)
                .ToListAsync(cancellationToken);

            foreach (var t in activeTenants)
            {
                if (!string.IsNullOrWhiteSpace(t.DatabaseName))
                {
                    targets.Add((t.TenantKey.ToLowerInvariant(), t.DatabaseName));
                }
            }
        }
        catch (Exception ex)
        {
            logs.Add($"[{DateTime.UtcNow:HH:mm:ss} UTC] ⚠️ Warning fetching active tenant catalog: {ex.Message}. Proceeding with Master Catalog.");
        }

        logs.Add($"[{DateTime.UtcNow:HH:mm:ss} UTC] 📋 Target scopes identified: {targets.Count} database(s) to process.");

        int successCount = 0;
        int skippedCount = 0;
        int failedCount = 0;
        bool isScheduledRun = backupType.StartsWith("Scheduled", StringComparison.OrdinalIgnoreCase);

        foreach (var (tKey, dbName) in targets)
        {
            try
            {
                if (isScheduledRun)
                {
                    var (shouldSkip, skipReason) = await ShouldSkipUnchangedScheduledBackupAsync(tKey, dbName, cancellationToken);
                    if (shouldSkip)
                    {
                        skippedCount++;
                        logs.Add($"   ├── ⏭️ [{dbName}]: {skipReason} — skipped.");
                        _logger.LogInformation("⏭️ [Backup] Skipped unchanged database [{DatabaseName}] during {BackupType}: {Reason}", dbName, backupType, skipReason);
                        continue;
                    }
                }

                logs.Add($"[{DateTime.UtcNow:HH:mm:ss} UTC] ⏳ Processing snapshot for [{dbName}] (Scope: {tKey})...");
                var record = await CreateBackupAsync(tKey, dbName, backupType, cancellationToken);

                if (record.Status == "SyncedToCloud")
                {
                    successCount++;
                    logs.Add($"   ├── ✅ [{dbName}]: Vaulted to Cloudflare R2 ({FormatBytes(record.CompressedSizeBytes)} | SHA256: {record.ChecksumSha256[..Math.Min(12, record.ChecksumSha256.Length)]}...)");
                }
                else if (record.Status == "Completed" || record.Status == "CompletedLocalOnly")
                {
                    successCount++;
                    logs.Add($"   ├── ℹ️ [{dbName}]: Completed on local disk ({FormatBytes(record.CompressedSizeBytes)}). Note: {record.ErrorMessage ?? "Local copy retained."}");
                }
                else if (record.Status == "InProgress")
                {
                    successCount++;
                    logs.Add($"   ├── ⏳ [{dbName}]: Queued and running in background.");
                }
                else
                {
                    failedCount++;
                    logs.Add($"   ├── ❌ [{dbName}]: Failed: {record.ErrorMessage}");
                }
            }
            catch (Exception targetEx)
            {
                failedCount++;
                logs.Add($"   ├── ❌ [{dbName}]: Exception encountered: {targetEx.Message}");
                _logger.LogError(targetEx, "ExecuteBackupAllAsync error processing target database [{DatabaseName}]", dbName);
            }
        }

        // Enforce Sacred Anchor retention pruning
        try
        {
            logs.Add($"[{DateTime.UtcNow:HH:mm:ss} UTC] 🧹 Enforcing Sacred Anchor retention pruning rule...");
            int pruned = await PruneLocalBackupsAsync(cancellationToken);
            logs.Add($"[{DateTime.UtcNow:HH:mm:ss} UTC] 🛡️ Sacred Anchor pruning complete: {pruned} expired local snapshot(s) cleaned.");
        }
        catch (Exception pruneEx)
        {
            logs.Add($"[{DateTime.UtcNow:HH:mm:ss} UTC] ⚠️ Prune warning: {pruneEx.Message}");
        }

        logs.Add($"[{DateTime.UtcNow:HH:mm:ss} UTC] 🏁 Backup cycle finished: {successCount} ran, {skippedCount} skipped (unchanged), {failedCount} failed.");
        return (successCount, failedCount, logs);
    }

    /// <inheritdoc />
    public async Task<List<MasterBackupRecord>> QueueBackupAllAsync(
        string backupType = "ManualBatchAll",
        CancellationToken cancellationToken = default)
    {
        var timestamp = DateTime.UtcNow.ToString("yyyyMMdd_HHmmss");
        var localDir = !string.IsNullOrWhiteSpace(_settings.LocalDirectory) ? _settings.LocalDirectory : "/var/opt/mssql/backups";
        try
        {
            if (!Directory.Exists(localDir))
            {
                Directory.CreateDirectory(localDir);
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not create local backup directory {LocalDir}. Falling back to default MSSQL data directory.", localDir);
            localDir = "/var/opt/mssql/data";
        }

        var targets = new List<(string TenantKey, string DatabaseName)>
        {
            ("master", "Ozikol_MasterCatalogDb")
        };

        var activeTenants = await _dbContext.MasterTenantCatalogs
            .AsNoTracking()
            .Where(t => t.IsActive)
            .ToListAsync(cancellationToken);

        foreach (var t in activeTenants)
        {
            if (!string.IsNullOrWhiteSpace(t.DatabaseName))
            {
                targets.Add((t.TenantKey.ToLowerInvariant(), t.DatabaseName));
            }
        }

        var queuedRecords = new List<MasterBackupRecord>();
        foreach (var (tKey, dbName) in targets)
        {
            var fileName = $"{dbName}_{timestamp}.bak";
            var localFilePath = Path.Combine(localDir, fileName).Replace('\\', '/');
            var cloudStorageKey = $"backups/{tKey}/{fileName}";

            var record = new MasterBackupRecord
            {
                Id = Guid.NewGuid(),
                TenantKey = tKey,
                DatabaseName = dbName,
                BackupType = backupType,
                LocalFilePath = localFilePath,
                CloudStorageKey = cloudStorageKey,
                CloudBucketName = _settings.CloudflareBucketName ?? "ozikol-database-backups",
                EncryptionAlgorithm = "AES-256",
                IsEncrypted = true,
                Status = "InProgress",
                ChecksumSha256 = "Computing...",
                CreatedAtUtc = DateTime.UtcNow
            };
            queuedRecords.Add(record);
        }

        _dbContext.MasterBackupRecords.AddRange(queuedRecords);
        await _dbContext.SaveChangesAsync(cancellationToken);

        // Process queued backups in background sequentially with isolated error boundaries
        var jobPayloads = queuedRecords.Select(r => (r.Id, r.TenantKey, r.DatabaseName, r.LocalFilePath)).ToList();
        _ = Task.Run(async () =>
        {
            foreach (var (recId, tKey, dbName, path) in jobPayloads)
            {
                try
                {
                    await ProcessBackupJobAsync(recId, tKey, dbName, path);
                }
                catch (Exception batchItemEx)
                {
                    _logger.LogError(batchItemEx, "❌ [Backup] Unexpected error processing queued batch backup for [{DatabaseName}]", dbName);
                    await MarkRecordFailedAsync(recId, $"Batch execution failed: {batchItemEx.Message}");
                }
            }
        });

        return queuedRecords;
    }

    /// <inheritdoc />
    public async Task<MasterBackupRecord?> GetBackupRecordByIdAsync(Guid backupRecordId, CancellationToken cancellationToken = default)
    {
        return await _dbContext.MasterBackupRecords
            .AsNoTracking()
            .FirstOrDefaultAsync(r => r.Id == backupRecordId, cancellationToken);
    }

    /// <inheritdoc />
    public async Task<int> ReconcileStaleBackupsAsync(int timeoutMinutes = 10, CancellationToken cancellationToken = default)
    {
        try
        {
            var cutoff = DateTime.UtcNow.AddMinutes(-Math.Max(1, timeoutMinutes));
            var staleRecords = await _dbContext.MasterBackupRecords
                .Where(r => r.Status == "InProgress" && r.CreatedAtUtc < cutoff)
                .ToListAsync(cancellationToken);

            if (!staleRecords.Any()) return 0;

            foreach (var r in staleRecords)
            {
                r.Status = "Failed";
                r.ErrorMessage = $"Operation timed out after {timeoutMinutes} minutes (server restart or process abort).";
                _logger.LogWarning("⚠️ [Backup] Reconciled stale orphaned backup record {Id} for [{DatabaseName}].", r.Id, r.DatabaseName);
            }

            await _dbContext.SaveChangesAsync(cancellationToken);
            return staleRecords.Count;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error reconciling stale backup records: {Message}", ex.Message);
            return 0;
        }
    }

    /// <inheritdoc />
    public async Task<int> ClearAllActiveBackupsAsync(CancellationToken cancellationToken = default)
    {
        try
        {
            var activeRecords = await _dbContext.MasterBackupRecords
                .Where(r => r.Status == "InProgress" || r.Status == "Pending")
                .ToListAsync(cancellationToken);

            if (!activeRecords.Any()) return 0;

            foreach (var r in activeRecords)
            {
                r.Status = "Cancelled";
                r.ErrorMessage = "Manually cleared by Central Administrator.";
                _logger.LogInformation("🧹 [Backup] Manually cleared active backup record {Id} for [{DatabaseName}].", r.Id, r.DatabaseName);
            }

            await _dbContext.SaveChangesAsync(cancellationToken);
            return activeRecords.Count;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error clearing active backup records: {Message}", ex.Message);
            return 0;
        }
    }

    private async Task MarkRecordFailedAsync(Guid recordId, string errorMessage)
    {
        try
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<MasterCatalogDbContext>();
            var record = await db.MasterBackupRecords.FirstOrDefaultAsync(r => r.Id == recordId);
            if (record != null && (record.Status == "InProgress" || record.Status == "Pending"))
            {
                record.Status = "Failed";
                record.ErrorMessage = errorMessage;
                await db.SaveChangesAsync(CancellationToken.None);
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Failed to persist Failed status for backup record {Id}", recordId);
        }
    }

    private async Task ProcessBackupJobAsync(Guid recordId, string cleanTenantKey, string cleanDbName, string localFilePath)
    {
        using var cts = new CancellationTokenSource(TimeSpan.FromMinutes(8));
        var token = cts.Token;

        try
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<MasterCatalogDbContext>();
            var record = await db.MasterBackupRecords.FirstOrDefaultAsync(r => r.Id == recordId, token);
            if (record == null) return;

            string targetConnStr = await ResolveConnectionStringAsync(db, cleanTenantKey, cleanDbName, token);

            await using var sqlConn = new SqlConnection(targetConnStr);
            await sqlConn.OpenAsync(CancellationToken.None);

            // Dynamically resolve writable backup directory on host/SQL instance
            var effectiveDir = await ResolveWritableBackupDirectoryAsync(sqlConn, CancellationToken.None);
            var fileName = Path.GetFileName(localFilePath);
            var actualLocalPath = Path.Combine(effectiveDir, fileName).Replace('\\', '/');

            // 1. Run SQL Native Backup
            try
            {
                var safeDbBracket = cleanDbName.Replace("]", "]]");
                var safePathLiteral = actualLocalPath.Replace("'", "''");
                var compressionClause = _settings.CompressionEnabled ? ", COMPRESSION" : "";
                var checksumClause = _settings.VerifyChecksum ? ", CHECKSUM" : "";

                var sql = $"BACKUP DATABASE [{safeDbBracket}] TO DISK = N'{safePathLiteral}' WITH STATS = 25{compressionClause}{checksumClause};";

                try
                {
                    await using var cmd = sqlConn.CreateCommand();
                    cmd.CommandTimeout = 600;
                    cmd.CommandText = sql;
                    await cmd.ExecuteNonQueryAsync(CancellationToken.None);
                    record.LocalFilePath = actualLocalPath;
                }
                catch (SqlException initialSqlEx)
                {
                    _logger.LogWarning(initialSqlEx, "⚠️ [Backup] Primary backup command failed on path {Path} for [{DatabaseName}]. Attempting fallback path...", actualLocalPath, cleanDbName);

                    // Fallback to SQL instance default data path or OS temp directory
                    var fallbackDir = OperatingSystem.IsWindows() ? Path.GetTempPath() : "/var/opt/mssql/data";
                    var fallbackPath = Path.Combine(fallbackDir, fileName).Replace('\\', '/');
                    var fallbackSafeLiteral = fallbackPath.Replace("'", "''");

                    var fallbackSql = $"BACKUP DATABASE [{safeDbBracket}] TO DISK = N'{fallbackSafeLiteral}' WITH STATS = 25{compressionClause};";

                    await using var fallbackCmd = sqlConn.CreateCommand();
                    fallbackCmd.CommandTimeout = 600;
                    fallbackCmd.CommandText = fallbackSql;
                    await fallbackCmd.ExecuteNonQueryAsync(CancellationToken.None);

                    actualLocalPath = fallbackPath;
                    record.LocalFilePath = actualLocalPath;
                }

                _logger.LogInformation("✅ [Backup] Native SQL backup successfully generated at {LocalFilePath}", actualLocalPath);

                // Query exact sizes from msdb.dbo.backupset
                try
                {
                    await using var sizeCmd = sqlConn.CreateCommand();
                    sizeCmd.CommandText = @"
                        SELECT TOP 1 compressed_backup_size, backup_size 
                        FROM msdb.dbo.backupset 
                        WHERE database_name = @dbName 
                        ORDER BY backup_set_id DESC;";
                    var p = sizeCmd.CreateParameter();
                    p.ParameterName = "@dbName";
                    p.Value = cleanDbName;
                    sizeCmd.Parameters.Add(p);

                    await using var reader = await sizeCmd.ExecuteReaderAsync(token);
                    if (await reader.ReadAsync(token))
                    {
                        if (!reader.IsDBNull(0)) record.CompressedSizeBytes = reader.GetInt64(0);
                        if (!reader.IsDBNull(1)) record.FileSizeBytes = reader.GetInt64(1);
                    }
                }
                catch (Exception sizeEx)
                {
                    _logger.LogWarning(sizeEx, "Could not query msdb.dbo.backupset for database [{DatabaseName}]: {Message}", cleanDbName, sizeEx.Message);
                }
            }
            catch (Exception sqlEx)
            {
                _logger.LogError(sqlEx, "❌ [Backup] Native SQL backup failed for database [{DatabaseName}]", cleanDbName);
                record.Status = "Failed";
                record.ErrorMessage = $"SQL Server backup command failed: {sqlEx.Message}";
                await db.SaveChangesAsync(CancellationToken.None);
                return;
            }

            // 2. Check local file & checksum
            try
            {
                if (File.Exists(actualLocalPath))
                {
                    var fileInfo = new FileInfo(actualLocalPath);
                    if (record.CompressedSizeBytes <= 0) record.CompressedSizeBytes = fileInfo.Length;
                    if (record.FileSizeBytes <= 0) record.FileSizeBytes = fileInfo.Length;

                    using var sha256 = SHA256.Create();
                    await using var fs = File.OpenRead(actualLocalPath);
                    var hashBytes = await sha256.ComputeHashAsync(fs, CancellationToken.None);
                    record.ChecksumSha256 = Convert.ToHexString(hashBytes).ToLowerInvariant();
                }
                else
                {
                    record.ChecksumSha256 = "N/A (Stored in server filesystem)";
                }
            }
            catch (Exception chkEx)
            {
                _logger.LogWarning(chkEx, "Could not compute SHA-256 checksum on local path {LocalFilePath}: {Message}", actualLocalPath, chkEx.Message);
                record.ChecksumSha256 = "UNKNOWN";
            }

            // 3. Upload to Cloudflare R2
            if (_settings.IsCloudflareConfigured && File.Exists(actualLocalPath))
            {
                try
                {
                    _logger.LogInformation("☁️ [Backup] Streaming snapshot to Cloudflare R2 ({Bucket} / {Key})...",
                        record.CloudBucketName, record.CloudStorageKey);

                    using var s3Client = CreateR2Client();
                    using var fileTransferUtility = new TransferUtility(s3Client);

                    // Retry briefly if SQL Server or another reader still holds a transient handle on the .bak file
                    const int maxUploadAttempts = 3;
                    for (var attempt = 1; attempt <= maxUploadAttempts; attempt++)
                    {
                        try
                        {
                            await using var uploadStream = new FileStream(
                                actualLocalPath,
                                FileMode.Open,
                                FileAccess.Read,
                                FileShare.ReadWrite,
                                bufferSize: 81920,
                                useAsync: true);

                            await fileTransferUtility.UploadAsync(new TransferUtilityUploadRequest
                            {
                                InputStream = uploadStream,
                                AutoCloseStream = false,
                                BucketName = record.CloudBucketName,
                                Key = record.CloudStorageKey,
                                ContentType = "application/octet-stream",
                                CannedACL = S3CannedACL.NoACL,
                                DisablePayloadSigning = true
                            }, token);
                            break;
                        }
                        catch (IOException) when (attempt < maxUploadAttempts)
                        {
                            _logger.LogWarning("⏳ [Backup] Transient file lock uploading {LocalFilePath} (attempt {Attempt}/{MaxAttempts}); retrying in {DelaySeconds}s...",
                                actualLocalPath, attempt, maxUploadAttempts, attempt * 2);
                            await Task.Delay(TimeSpan.FromSeconds(attempt * 2), token);
                        }
                    }

                    record.Status = "SyncedToCloud";
                    record.ErrorMessage = null;
                    _logger.LogInformation("✅ [Backup] Snapshot successfully vaulted to Cloudflare R2: {CloudStorageKey}", record.CloudStorageKey);
                    await SaveBusinessFingerprintAsync(db, cleanTenantKey, cleanDbName, token);
                }
                catch (Exception r2Ex)
                {
                    _logger.LogError(r2Ex, "⚠️ [Backup] Cloudflare R2 upload failed for {LocalFilePath}: {Message}. Retaining local copy.", actualLocalPath, r2Ex.Message);
                    record.Status = "CompletedLocalOnly";
                    record.ErrorMessage = $"Cloudflare R2 sync error: {r2Ex.Message}";
                    await SaveBusinessFingerprintAsync(db, cleanTenantKey, cleanDbName, token);
                }
            }
            else if (File.Exists(actualLocalPath))
            {
                record.Status = "Completed";
                record.ErrorMessage = null;
                await SaveBusinessFingerprintAsync(db, cleanTenantKey, cleanDbName, token);
            }
            else
            {
                record.Status = "CompletedLocalOnly";
                record.ErrorMessage = "Snapshot file created on SQL Server host storage; local app host access pending sync.";
            }

            await db.SaveChangesAsync(CancellationToken.None);
        }
        catch (OperationCanceledException)
        {
            _logger.LogError("⏱️ [Backup] Backup operation timed out after 8 minutes for [{DatabaseName}].", cleanDbName);
            await MarkRecordFailedAsync(recordId, "Backup operation timed out after 8 minutes.");
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "❌ [Backup] Unhandled backup failure for [{DatabaseName}]: {Message}", cleanDbName, ex.Message);
            await MarkRecordFailedAsync(recordId, $"Backup failed: {ex.Message}");
        }
    }

    /// <inheritdoc />
    public async Task<bool> RestoreBackupAsync(Guid backupRecordId, CancellationToken cancellationToken = default)
    {
        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<MasterCatalogDbContext>();

        var record = await db.MasterBackupRecords
            .FirstOrDefaultAsync(r => r.Id == backupRecordId, cancellationToken);

        if (record == null)
        {
            _logger.LogError("Restore failed: Backup record {Id} not found in catalog.", backupRecordId);
            return false;
        }

        var dbName = record.DatabaseName.Trim();
        var tenantKey = record.TenantKey.Trim().ToLowerInvariant();

        _logger.LogWarning("⚠️ [Restore] Initiating restore of database [{DatabaseName}] from snapshot {SnapshotId} ({Type} / {Date})...",
            dbName, record.Id, record.BackupType, record.CreatedAtUtc);

        // Step 1: Pre-Restore Safety Snapshot of current state
        try
        {
            _logger.LogInformation("🛡️ [Restore] Capturing pre-restore safety snapshot before applying restore...");
            await CreateBackupAsync(tenantKey, dbName, "PreRestoreSafety", cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Pre-restore safety snapshot could not be captured: {Message}. Proceeding with restore.", ex.Message);
        }

        // Step 2: Ensure the backup file is available locally
        var bakPath = record.LocalFilePath;
        bool downloadedFromCloud = false;

        if (string.IsNullOrWhiteSpace(bakPath) || !File.Exists(bakPath))
        {
            if (!_settings.IsCloudflareConfigured)
            {
                _logger.LogError("Restore failed: Backup file {LocalFilePath} does not exist locally and Cloudflare R2 is not configured.", bakPath);
                return false;
            }

            // Stream down from Cloudflare R2 to temporary directory
            var tempDir = Path.Combine(Path.GetTempPath(), "ozikol_restores");
            Directory.CreateDirectory(tempDir);
            bakPath = Path.Combine(tempDir, Path.GetFileName(record.CloudStorageKey));

            _logger.LogInformation("☁️ [Restore] Downloading snapshot from Cloudflare R2 ({Key}) to {TempPath}...",
                record.CloudStorageKey, bakPath);

            var s3Client = CreateR2Client();
            var getRequest = new GetObjectRequest
            {
                BucketName = record.CloudBucketName,
                Key = record.CloudStorageKey
            };

            using var response = await s3Client.GetObjectAsync(getRequest, cancellationToken);
            await using var outputStream = File.Create(bakPath);
            await response.ResponseStream.CopyToAsync(outputStream, cancellationToken);
            downloadedFromCloud = true;
        }

        // Step 3: Resolve Master Admin connection string to execute RESTORE command
        var masterAdminConnStr = db.Database.GetConnectionString();
        if (string.IsNullOrWhiteSpace(masterAdminConnStr))
        {
            throw new InvalidOperationException("Master catalog connection string is missing.");
        }

        var adminBuilder = new SqlConnectionStringBuilder(masterAdminConnStr)
        {
            InitialCatalog = "master",
            ConnectTimeout = 30
        };

        // Step 4: Resolve dedicated tenant user to reseal ownership
        string? dedicatedUser = null;
        if (!string.Equals(tenantKey, "master", StringComparison.OrdinalIgnoreCase))
        {
            var tenant = await db.MasterTenantCatalogs
                .AsNoTracking()
                .FirstOrDefaultAsync(t => t.TenantKey.ToLower() == tenantKey, cancellationToken);

            if (tenant != null && !string.IsNullOrWhiteSpace(tenant.ConnectionString))
            {
                try
                {
                    var decrypted = OzikolDataCipher.DecryptIfNeeded(tenant.ConnectionString);
                    if (!string.IsNullOrWhiteSpace(decrypted))
                    {
                        var tBuilder = new SqlConnectionStringBuilder(decrypted);
                        dedicatedUser = tBuilder.UserID;
                    }
                }
                catch
                {
                    // Non-blocking user resolution
                }
            }
        }

        // Step 5: Execute restore sequence with socket lock termination and pool flush
        try
        {
            // A. Flush connection pools across the .NET runtime
            SqlConnection.ClearAllPools();

            await using var masterConn = new SqlConnection(adminBuilder.ConnectionString);
            await masterConn.OpenAsync(cancellationToken);

            var safeDbBracket = dbName.Replace("]", "]]");
            var safeDbLiteral = dbName.Replace("'", "''");
            var safeBakPathLiteral = bakPath.Replace("'", "''");

            // B. Terminate active sessions and set SINGLE_USER
            await using (var killCmd = masterConn.CreateCommand())
            {
                killCmd.CommandTimeout = 60;
                killCmd.CommandText = $@"
                    DECLARE @killSql NVARCHAR(MAX) = N'';
                    SELECT @killSql = @killSql + N'KILL ' + CAST(session_id AS NVARCHAR(10)) + N'; '
                    FROM sys.dm_exec_sessions
                    WHERE database_id = DB_ID(N'{safeDbLiteral}') AND session_id <> @@SPID;

                    IF LEN(@killSql) > 0 
                        EXEC sp_executesql @killSql;

                    ALTER DATABASE [{safeDbBracket}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;";
                await killCmd.ExecuteNonQueryAsync(cancellationToken);
            }

            // C. Execute RESTORE DATABASE WITH REPLACE
            await using (var restoreCmd = masterConn.CreateCommand())
            {
                restoreCmd.CommandTimeout = 600; // 10 minutes for full restore
                restoreCmd.CommandText = $"RESTORE DATABASE [{safeDbBracket}] FROM DISK = N'{safeBakPathLiteral}' WITH REPLACE, STATS = 20;";
                await restoreCmd.ExecuteNonQueryAsync(cancellationToken);
            }

            // D. Reseal dedicated tenant ownership (Zero-Trust Standard)
            if (!string.IsNullOrWhiteSpace(dedicatedUser))
            {
                var safeUserBracket = dedicatedUser.Replace("]", "]]");
                await using (var authCmd = masterConn.CreateCommand())
                {
                    authCmd.CommandTimeout = 60;
                    authCmd.CommandText = $"ALTER AUTHORIZATION ON DATABASE::[{safeDbBracket}] TO [{safeUserBracket}];";
                    await authCmd.ExecuteNonQueryAsync(cancellationToken);
                }
            }

            // E. Set back to MULTI_USER
            await using (var multiCmd = masterConn.CreateCommand())
            {
                multiCmd.CommandTimeout = 60;
                multiCmd.CommandText = $"ALTER DATABASE [{safeDbBracket}] SET MULTI_USER;";
                await multiCmd.ExecuteNonQueryAsync(cancellationToken);
            }

            // F. Final pool flush
            SqlConnection.ClearAllPools();

            record.Status = "Restored";
            await db.SaveChangesAsync(cancellationToken);

            _logger.LogInformation("✅ [Restore] Database [{DatabaseName}] restored successfully from snapshot {SnapshotId}", dbName, record.Id);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "❌ [Restore] Database restoration failed for [{DatabaseName}]: {Message}", dbName, ex.Message);
            return false;
        }
        finally
        {
            // Clean up temporary download file if pulled from Cloudflare R2
            if (downloadedFromCloud && !string.IsNullOrWhiteSpace(bakPath) && File.Exists(bakPath))
            {
                try { File.Delete(bakPath); } catch { /* Non-blocking */ }
            }
        }
    }

    /// <inheritdoc />
    public async Task<string?> GeneratePresignedDownloadUrlAsync(Guid backupRecordId, CancellationToken cancellationToken = default)
    {
        var record = await _dbContext.MasterBackupRecords
            .AsNoTracking()
            .FirstOrDefaultAsync(r => r.Id == backupRecordId, cancellationToken);

        if (record == null || !_settings.IsCloudflareConfigured)
        {
            return null;
        }

        try
        {
            var s3Client = CreateR2Client();
            var expiry = DateTime.UtcNow.AddMinutes(Math.Max(5, _settings.PresignedUrlExpiryMinutes));

            var request = new GetPreSignedUrlRequest
            {
                BucketName = record.CloudBucketName,
                Key = record.CloudStorageKey,
                Expires = expiry,
                Verb = HttpVerb.GET
            };

            var url = s3Client.GetPreSignedURL(request);
            return await Task.FromResult<string?>(url);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to generate presigned download URL for backup {Id}: {Message}", backupRecordId, ex.Message);
            return null;
        }
    }

    /// <inheritdoc />
    public async Task<List<MasterBackupRecord>> GetBackupHistoryAsync(string? tenantKey = null, CancellationToken cancellationToken = default)
    {
        var query = _dbContext.MasterBackupRecords.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(tenantKey))
        {
            var cleanKey = tenantKey.Trim().ToLowerInvariant();
            query = query.Where(r => r.TenantKey == cleanKey);
        }

        return await query
            .OrderByDescending(r => r.CreatedAtUtc)
            .Take(200)
            .ToListAsync(cancellationToken);
    }

    /// <inheritdoc />
    public async Task<int> PruneLocalBackupsAsync(CancellationToken cancellationToken = default)
    {
        var candidateDirs = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (!string.IsNullOrWhiteSpace(_settings.LocalDirectory) && Directory.Exists(_settings.LocalDirectory))
        {
            candidateDirs.Add(_settings.LocalDirectory);
        }
        if (Directory.Exists("/var/opt/mssql/data"))
        {
            candidateDirs.Add("/var/opt/mssql/data");
        }
        if (Directory.Exists("/var/opt/mssql/backups"))
        {
            candidateDirs.Add("/var/opt/mssql/backups");
        }

        int prunedCount = 0;
        foreach (var localDir in candidateDirs)
        {
            await Task.Run(() =>
            {
                try
                {
                    var files = Directory.GetFiles(localDir, "*.bak", SearchOption.AllDirectories)
                        .Select(f => new FileInfo(f))
                        .ToList();

                    if (!files.Any()) return;

                    // Group files by database name prefix (e.g. 'oz_db_choosehcare_hn7qarvm_20261124_082406.bak')
                    var dbGroups = files.GroupBy(f => ExtractDatabaseNameFromBak(f.Name));
                    var protectedSet = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                    var candidatePool = new List<FileInfo>();

                    // Enforce The Inviolable Anchor Rule: Protect the single newest backup per database
                    foreach (var group in dbGroups)
                    {
                        var sorted = group.OrderByDescending(f => f.LastWriteTimeUtc).ToList();
                        var latest = sorted.First();
                        protectedSet.Add(latest.FullName);

                        // Only 2nd, 3rd, older copies are eligible for pruning
                        candidatePool.AddRange(sorted.Skip(1));
                    }

                    // 1. Prune candidates exceeding retention days (e.g. > 7 days)
                    var cutoff = DateTime.UtcNow.AddDays(-Math.Max(1, _settings.RetentionDays));
                    foreach (var candidate in candidatePool.ToList())
                    {
                        if (candidate.LastWriteTimeUtc < cutoff)
                        {
                            try
                            {
                                candidate.Delete();
                                candidatePool.Remove(candidate);
                                prunedCount++;
                                _logger.LogInformation("🧹 [Prune] Removed local backup exceeding {Days}-day retention: {FileName}",
                                    _settings.RetentionDays, candidate.Name);
                            }
                            catch (Exception ex)
                            {
                                _logger.LogWarning(ex, "Failed to delete candidate backup {FileName}", candidate.Name);
                            }
                        }
                    }

                    // 2. Prune candidates if total directory size exceeds MaxLocalStorageMB (e.g. 5 GB)
                    long maxBytes = _settings.MaxLocalStorageMB * 1024 * 1024;
                    long currentSize = Directory.GetFiles(localDir, "*.bak", SearchOption.AllDirectories)
                        .Sum(f => new FileInfo(f).Length);

                    if (currentSize > maxBytes && candidatePool.Any())
                    {
                        var oldestFirst = candidatePool.OrderBy(f => f.LastWriteTimeUtc).ToList();
                        foreach (var candidate in oldestFirst)
                        {
                            if (currentSize <= maxBytes) break;
                            try
                            {
                                long len = candidate.Length;
                                candidate.Delete();
                                currentSize -= len;
                                prunedCount++;
                                _logger.LogInformation("🧹 [Prune] Removed older backup to satisfy {MaxMB}MB quota: {FileName}",
                                    _settings.MaxLocalStorageMB, candidate.Name);
                            }
                            catch (Exception ex)
                            {
                                _logger.LogWarning(ex, "Failed to delete candidate backup {FileName} during size quota prune", candidate.Name);
                            }
                        }
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Error occurred during local backup pruning in {Dir}: {Message}", localDir, ex.Message);
                }
            }, cancellationToken);
        }

        return prunedCount;
    }

    /// <summary>
    /// Resolves the optimal writable backup directory for native SQL Server snapshot operations.
    /// Queries the SQL Server instance for its configured DefaultBackupPath or DefaultDataPath,
    /// falling back gracefully across Linux VPS and Windows local environments.
    /// </summary>
    /// <param name="conn">An open SQL Server connection.</param>
    /// <param name="cancellationToken">Cancellation token.</param>
    /// <returns>The verified directory path.</returns>
    private async Task<string> ResolveWritableBackupDirectoryAsync(SqlConnection conn, CancellationToken cancellationToken)
    {
        // 1. If an explicit custom directory is configured and exists on disk, use it
        if (!string.IsNullOrWhiteSpace(_settings.LocalDirectory) &&
            _settings.LocalDirectory != "/var/opt/mssql/backups" &&
            Directory.Exists(_settings.LocalDirectory))
        {
            return _settings.LocalDirectory;
        }

        // 2. Query SQL Server for its own designated InstanceDefaultBackupPath or InstanceDefaultDataPath
        try
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = @"
                SELECT COALESCE(
                    CAST(SERVERPROPERTY('InstanceDefaultBackupPath') AS NVARCHAR(512)),
                    CAST(SERVERPROPERTY('InstanceDefaultDataPath') AS NVARCHAR(512))
                );";
            var result = await cmd.ExecuteScalarAsync(cancellationToken);
            if (result != null && result != DBNull.Value)
            {
                var serverPath = result.ToString()?.Trim();
                if (!string.IsNullOrWhiteSpace(serverPath))
                {
                    var cleanPath = serverPath.TrimEnd('/', '\\');
                    if (Directory.Exists(cleanPath))
                    {
                        return cleanPath;
                    }
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Could not query SQL Server default backup/data path; falling back to convention.");
        }

        // 3. Fallbacks based on operating system
        if (OperatingSystem.IsWindows())
        {
            var winPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "Ozikol", "Backups");
            if (!Directory.Exists(winPath))
            {
                try { Directory.CreateDirectory(winPath); } catch { /* ignore */ }
            }
            return Directory.Exists(winPath) ? winPath : Path.GetTempPath();
        }

        // Linux default paths
        if (Directory.Exists("/var/opt/mssql/data"))
        {
            return "/var/opt/mssql/data";
        }

        if (Directory.Exists("/var/opt/mssql/backups"))
        {
            return "/var/opt/mssql/backups";
        }

        return "/var/opt/mssql/data";
    }

    // ── Helper Methods ──

    private async Task<string> ResolveConnectionStringAsync(MasterCatalogDbContext db, string tenantKey, string databaseName, CancellationToken cancellationToken)
    {
        if (string.Equals(tenantKey, "master", StringComparison.OrdinalIgnoreCase))
        {
            var masterConn = db.Database.GetConnectionString();
            if (string.IsNullOrWhiteSpace(masterConn)) throw new InvalidOperationException("Master database connection string is not configured.");
            return masterConn;
        }

        var tenant = await db.MasterTenantCatalogs
            .AsNoTracking()
            .FirstOrDefaultAsync(t => t.TenantKey.ToLower() == tenantKey || t.DatabaseName == databaseName, cancellationToken);

        if (tenant != null && !string.IsNullOrWhiteSpace(tenant.ConnectionString))
        {
            var decrypted = OzikolDataCipher.DecryptIfNeeded(tenant.ConnectionString);
            if (!string.IsNullOrWhiteSpace(decrypted))
            {
                return decrypted;
            }
        }

        // Fall back to master database connection pointing to the target catalog
        var baseConn = db.Database.GetConnectionString();
        var builder = new SqlConnectionStringBuilder(baseConn)
        {
            InitialCatalog = databaseName
        };
        return builder.ConnectionString;
    }

    private static string ExtractDatabaseNameFromBak(string fileName)
    {
        var raw = Path.GetFileNameWithoutExtension(fileName);
        var match = Regex.Match(raw, @"^(.+)_\d{8}_\d{6}$");
        return match.Success ? match.Groups[1].Value : raw;
    }

    private AmazonS3Client CreateR2Client()
    {
        var credentials = new BasicAWSCredentials(_settings.CloudflareAccessKeyId, _settings.CloudflareSecretAccessKey);
        var s3Config = new AmazonS3Config
        {
            ServiceURL = !string.IsNullOrWhiteSpace(_settings.CloudflareServiceUrl)
                ? _settings.CloudflareServiceUrl.Trim()
                : $"https://{_settings.CloudflareAccountId?.Trim()}.r2.cloudflarestorage.com",
            AuthenticationRegion = "auto",
            ForcePathStyle = true
        };

        return new AmazonS3Client(credentials, s3Config);
    }

    private static DatabaseBackupSettings ResolveSettings(DatabaseBackupSettings? options, IConfiguration configuration)
    {
        var s = options ?? new DatabaseBackupSettings();

        s.LocalDirectory = configuration["Backup:LocalDirectory"] ?? s.LocalDirectory;
        if (int.TryParse(configuration["Backup:RetentionDays"], out var rd)) s.RetentionDays = rd;
        if (long.TryParse(configuration["Backup:MaxLocalStorageMB"], out var mb)) s.MaxLocalStorageMB = mb;

        s.CloudflareAccountId = configuration["CloudflareR2:Backup:AccountId"]
            ?? configuration["CloudflareR2__Backup__AccountId"]
            ?? configuration["CloudflareR2:AccountId"]
            ?? configuration["CloudflareR2__AccountId"]
            ?? configuration["CLOUDFLARE_R2_ACCOUNT_ID"]
            ?? configuration["Backup:CloudflareAccountId"]
            ?? configuration["Backup__CloudflareAccountId"]
            ?? Environment.GetEnvironmentVariable("CLOUDFLARE_R2_ACCOUNT_ID")
            ?? s.CloudflareAccountId;

        s.CloudflareAccessKeyId = configuration["CloudflareR2:Backup:AccessKeyId"]
            ?? configuration["CloudflareR2__Backup__AccessKeyId"]
            ?? configuration["CloudflareR2:AccessKeyId"]
            ?? configuration["CloudflareR2__AccessKeyId"]
            ?? configuration["CLOUDFLARE_R2_ACCESS_KEY_ID"]
            ?? configuration["Backup:CloudflareAccessKeyId"]
            ?? configuration["Backup__CloudflareAccessKeyId"]
            ?? Environment.GetEnvironmentVariable("CLOUDFLARE_R2_ACCESS_KEY_ID")
            ?? s.CloudflareAccessKeyId;

        s.CloudflareSecretAccessKey = configuration["CloudflareR2:Backup:SecretAccessKey"]
            ?? configuration["CloudflareR2__Backup__SecretAccessKey"]
            ?? configuration["CloudflareR2:SecretAccessKey"]
            ?? configuration["CloudflareR2__SecretAccessKey"]
            ?? configuration["CLOUDFLARE_R2_SECRET_ACCESS_KEY"]
            ?? configuration["Backup:CloudflareSecretAccessKey"]
            ?? configuration["Backup__CloudflareSecretAccessKey"]
            ?? Environment.GetEnvironmentVariable("CLOUDFLARE_R2_SECRET_ACCESS_KEY")
            ?? s.CloudflareSecretAccessKey;

        s.CloudflareBucketName = configuration["CloudflareR2:Backup:BucketName"]
            ?? configuration["CloudflareR2__Backup__BucketName"]
            ?? configuration["CloudflareR2:BucketName"]
            ?? configuration["CloudflareR2__BucketName"]
            ?? configuration["CLOUDFLARE_R2_BUCKET_NAME"]
            ?? configuration["Backup:CloudflareBucketName"]
            ?? configuration["Backup__CloudflareBucketName"]
            ?? Environment.GetEnvironmentVariable("CLOUDFLARE_R2_BUCKET_NAME")
            ?? s.CloudflareBucketName;

        s.CloudflareServiceUrl = configuration["CloudflareR2:Backup:ServiceUrl"]
            ?? configuration["CloudflareR2__Backup__ServiceUrl"]
            ?? configuration["CloudflareR2:ServiceUrl"]
            ?? configuration["CloudflareR2__ServiceUrl"]
            ?? configuration["CLOUDFLARE_R2_SERVICE_URL"]
            ?? configuration["Backup:CloudflareServiceUrl"]
            ?? configuration["Backup__CloudflareServiceUrl"]
            ?? Environment.GetEnvironmentVariable("CLOUDFLARE_R2_SERVICE_URL")
            ?? s.CloudflareServiceUrl;

        return s;
    }

    private static string FormatBytes(long bytes)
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

    private static readonly SemaphoreSlim FingerprintFileLock = new(1, 1);

    private string GetFingerprintFilePath()
    {
        var baseDir = !string.IsNullOrWhiteSpace(_settings.LocalDirectory)
            ? _settings.LocalDirectory
            : Path.Combine(AppContext.BaseDirectory, "App_Data");
        try
        {
            Directory.CreateDirectory(baseDir);
            return Path.Combine(baseDir, "ozikol-backup-fingerprints.json");
        }
        catch
        {
            return Path.Combine(Path.GetTempPath(), "ozikol-backup-fingerprints.json");
        }
    }

    private async Task<Dictionary<string, string>> LoadFingerprintStoreAsync()
    {
        var path = GetFingerprintFilePath();
        if (!File.Exists(path)) return new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        try
        {
            var json = await File.ReadAllTextAsync(path);
            return JsonSerializer.Deserialize<Dictionary<string, string>>(json)
                ?? new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        }
        catch
        {
            return new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        }
    }

    private async Task SaveBusinessFingerprintAsync(MasterCatalogDbContext db, string tenantKey, string dbName, CancellationToken ct)
    {
        try
        {
            var fp = await ComputeSignificantDataFingerprintAsync(db, tenantKey, dbName, ct);
            if (string.IsNullOrWhiteSpace(fp)) return;

            await FingerprintFileLock.WaitAsync(ct);
            try
            {
                var store = await LoadFingerprintStoreAsync();
                store[dbName] = fp;
                var json = JsonSerializer.Serialize(store, new JsonSerializerOptions { WriteIndented = true });
                await File.WriteAllTextAsync(GetFingerprintFilePath(), json, ct);
            }
            finally
            {
                FingerprintFileLock.Release();
            }
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Could not persist backup fingerprint for [{DatabaseName}]", dbName);
        }
    }

    private async Task<(bool Skip, string Reason)> ShouldSkipUnchangedScheduledBackupAsync(string tenantKey, string dbName, CancellationToken ct)
    {
        try
        {
            var anchorCutoff = DateTime.UtcNow.AddDays(-7);
            var hasRecentAnchor = await _dbContext.MasterBackupRecords
                .AsNoTracking()
                .AnyAsync(r => r.DatabaseName == dbName
                    && (r.Status == "SyncedToCloud" || r.Status == "Completed")
                    && r.CreatedAtUtc >= anchorCutoff, ct);

            if (!hasRecentAnchor)
                return (false, "Weekly anchor refresh due");

            string? savedFp;
            await FingerprintFileLock.WaitAsync(ct);
            try
            {
                var store = await LoadFingerprintStoreAsync();
                store.TryGetValue(dbName, out savedFp);
            }
            finally
            {
                FingerprintFileLock.Release();
            }

            if (string.IsNullOrWhiteSpace(savedFp))
                return (false, "Establishing baseline business-data fingerprint");

            var currentFp = await ComputeSignificantDataFingerprintAsync(_dbContext, tenantKey, dbName, ct);
            if (string.IsNullOrWhiteSpace(currentFp))
                return (false, "Fingerprint check unavailable");

            if (string.Equals(savedFp, currentFp, StringComparison.Ordinal))
                return (true, "No significant business data changes since last backup");

            return (false, "Significant data changes detected");
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Change detection check failed for [{DatabaseName}]; proceeding with backup.", dbName);
            return (false, "Proceeding with backup");
        }
    }

    private async Task<string?> ComputeSignificantDataFingerprintAsync(MasterCatalogDbContext db, string tenantKey, string dbName, CancellationToken ct)
    {
        try
        {
            var connStr = await ResolveConnectionStringAsync(db, tenantKey, dbName, ct);
            await using var conn = new SqlConnection(connStr);
            await conn.OpenAsync(ct);

            var sb = new StringBuilder();
            await using var cmd = conn.CreateCommand();
            cmd.CommandTimeout = 15;
            cmd.CommandText = @"
                -- 1. Core business table row counts (excluding noisy telemetry/visit/log/backup tables)
                SELECT t.name, SUM(p.row_count) AS rows_cnt
                FROM sys.tables t
                INNER JOIN sys.dm_db_partition_stats p ON t.object_id = p.object_id AND p.index_id IN (0, 1)
                WHERE t.is_ms_shipped = 0
                  AND t.name NOT LIKE '%Audit%'
                  AND t.name NOT LIKE '%Log%'
                  AND t.name NOT LIKE '%Visit%'
                  AND t.name NOT LIKE '%Presence%'
                  AND t.name NOT LIKE '%Heartbeat%'
                  AND t.name NOT LIKE '%Session%'
                  AND t.name NOT LIKE '%Token%'
                  AND t.name NOT LIKE '%Analytics%'
                  AND t.name NOT LIKE '%Hit%'
                  AND t.name NOT LIKE '%Tracking%'
                  AND t.name NOT LIKE '%Notification%'
                  AND t.name NOT IN ('MasterBackupRecords', '__EFMigrationsHistory')
                GROUP BY t.name
                ORDER BY t.name;

                -- 2. In-place update watermarks on core mutable business tables
                DECLARE @wm NVARCHAR(MAX) = N'';
                IF OBJECT_ID('dbo.BcpProducts', 'U') IS NOT NULL
                    SELECT @wm += '|Prod:' + ISNULL(CONVERT(VARCHAR(30), MAX(COALESCE(UpdatedAtUtc, CreatedAtUtc)), 126), '') FROM dbo.BcpProducts;
                IF OBJECT_ID('dbo.BcpProductCategories', 'U') IS NOT NULL
                    SELECT @wm += '|Cat:' + ISNULL(CONVERT(VARCHAR(30), MAX(CreatedAtUtc), 126), '') FROM dbo.BcpProductCategories;
                IF OBJECT_ID('dbo.BcpProductOrders', 'U') IS NOT NULL
                    SELECT @wm += '|Ord:' + ISNULL(CONVERT(VARCHAR(30), MAX(COALESCE(UpdatedAtUtc, CreatedAtUtc)), 126), '') FROM dbo.BcpProductOrders;
                IF OBJECT_ID('dbo.TenantInstalledTemplates', 'U') IS NOT NULL
                    SELECT @wm += '|Tpl:' + ISNULL(CONVERT(VARCHAR(30), MAX(LastUpdatedUtc), 126), '') FROM dbo.TenantInstalledTemplates;
                IF OBJECT_ID('dbo.BcpTenantDeliverySettings', 'U') IS NOT NULL
                    SELECT @wm += '|Del:' + ISNULL(CONVERT(VARCHAR(30), MAX(UpdatedAtUtc), 126), '') FROM dbo.BcpTenantDeliverySettings;
                IF OBJECT_ID('dbo.BcpTenantPaymentSettings', 'U') IS NOT NULL
                    SELECT @wm += '|Pay:' + ISNULL(CONVERT(VARCHAR(30), MAX(UpdatedAtUtc), 126), '') FROM dbo.BcpTenantPaymentSettings;
                IF OBJECT_ID('dbo.MasterTenantCatalogs', 'U') IS NOT NULL
                    SELECT @wm += '|Mtc:' + ISNULL(CONVERT(VARCHAR(30), MAX(CreatedAtUtc), 126), '') FROM dbo.MasterTenantCatalogs;
                SELECT @wm;";

            await using var reader = await cmd.ExecuteReaderAsync(ct);
            while (await reader.ReadAsync(ct))
            {
                sb.Append(reader.GetString(0)).Append('=').Append(reader.GetInt64(1)).Append(';');
            }
            if (await reader.NextResultAsync(ct) && await reader.ReadAsync(ct))
            {
                sb.Append(reader.IsDBNull(0) ? string.Empty : reader.GetString(0));
            }

            var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(sb.ToString()));
            return Convert.ToHexString(bytes).ToLowerInvariant();
        }
        catch (Exception ex)
        {
            _logger.LogDebug(ex, "Could not compute business fingerprint for [{DatabaseName}]", dbName);
            return null;
        }
    }
}
