using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Ozikol.MasterPersistence.EF.MasterSQL;
using Ozikol_BCC.Application.Interfaces.Services;
using Ozikol_BCC.Infrastructure.TenantSupport;
using Ozikol_BCC.Persistence.EF.SQL;
using static Ozikol_BCC.Domain.Enum.Enum;

namespace Ozikol_BCC.Api.Services
{
    /// <summary>
    /// Autonomous multi-tenant background service that scans every active tenant database in
    /// <see cref="MasterCatalogDbContext.MasterTenantCatalogs"/> and automatically closes workforce shifts
    /// once their scheduled end time plus the tenant's configured report submission grace period
    /// (<c>ReportSubmissionGraceMinutes</c>, default 30 minutes) has elapsed.
    /// <para>
    /// Shifts with a recorded clock-in or submitted duty report are finalized as <c>Completed</c> (with any unclosed
    /// attendance session auto-clocked out at the scheduled end time). Shifts with neither attendance nor a duty report
    /// are closed as <c>Missed</c>.
    /// </para>
    /// </summary>
    public class WorkforceShiftAutoCloseWorker : BackgroundService
    {
        private static readonly TimeSpan PollInterval = TimeSpan.FromMinutes(2);
        private static readonly string[] OpenShiftStatuses = { "Scheduled", "Confirmed", "InProgress", "Open", "ClaimPending" };

        private readonly IServiceScopeFactory _scopeFactory;
        private readonly ILogger<WorkforceShiftAutoCloseWorker> _logger;

        /// <summary>
        /// Initializes a new instance of <see cref="WorkforceShiftAutoCloseWorker"/>.
        /// </summary>
        /// <param name="scopeFactory">Service scope factory for resolving scoped Master Catalog contexts.</param>
        /// <param name="logger">Structured diagnostic logger.</param>
        public WorkforceShiftAutoCloseWorker(
            IServiceScopeFactory scopeFactory,
            ILogger<WorkforceShiftAutoCloseWorker> logger)
        {
            _scopeFactory = scopeFactory ?? throw new ArgumentNullException(nameof(scopeFactory));
            _logger = logger ?? throw new ArgumentNullException(nameof(logger));
        }

        /// <summary>
        /// Executes the periodic background sweep loop across all active tenant databases.
        /// </summary>
        /// <param name="stoppingToken">Cancellation token triggered on host shutdown.</param>
        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            _logger.LogInformation("WorkforceShiftAutoCloseWorker initialized and running.");

            using var timer = new PeriodicTimer(PollInterval);
            do
            {
                try
                {
                    await SweepAllTenantsAsync(stoppingToken);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception ex)
                {
                    // Never allow a transient DB error to crash the hosted worker
                    _logger.LogError(ex, "Error occurred during multi-tenant workforce shift auto-close cycle.");
                }
            }
            while (await WaitAsync(timer, stoppingToken));

            _logger.LogInformation("WorkforceShiftAutoCloseWorker shutdown requested.");
        }

        /// <summary>
        /// Safely awaits the next timer tick without throwing unhandled cancellation exceptions.
        /// </summary>
        private static async Task<bool> WaitAsync(PeriodicTimer timer, CancellationToken token)
        {
            try
            {
                return await timer.WaitForNextTickAsync(token);
            }
            catch (OperationCanceledException)
            {
                return false;
            }
        }

        /// <summary>
        /// Resolves all active tenant databases from the Central Master Catalog and runs shift auto-close per tenant.
        /// </summary>
        /// <param name="ct">Cancellation token.</param>
        private async Task SweepAllTenantsAsync(CancellationToken ct)
        {
            using var scope = _scopeFactory.CreateScope();
            var masterDb = scope.ServiceProvider.GetRequiredService<MasterCatalogDbContext>();

            var tenants = await masterDb.MasterTenantCatalogs
                .AsNoTracking()
                .Where(t => t.IsActive && !t.IsDeleted && !string.IsNullOrWhiteSpace(t.ConnectionString))
                .Select(t => new { t.TenantKey, t.ConnectionString })
                .ToListAsync(ct);

            foreach (var tenant in tenants)
            {
                if (ct.IsCancellationRequested) break;
                try
                {
                    await CloseExceededShiftsForTenantAsync(tenant.TenantKey, tenant.ConnectionString!, ct);
                }
                catch (Exception ex)
                {
                    // Isolate failures per tenant (e.g. tenant DB not yet migrated to workforce tables)
                    _logger.LogDebug(ex, "Skipping workforce auto-close for tenant '{TenantKey}'.", tenant.TenantKey);
                }
            }
        }

        /// <summary>
        /// Scans a single tenant database for open/active shifts whose scheduled end time plus the tenant's
        /// report submission grace period has elapsed, and closes them as Completed or Missed.
        /// </summary>
        /// <param name="tenantKey">Resolved tenant key.</param>
        /// <param name="connectionString">Tenant SQL Server connection string.</param>
        /// <param name="ct">Cancellation token.</param>
        private async Task CloseExceededShiftsForTenantAsync(string tenantKey, string connectionString, CancellationToken ct)
        {
            var optionsBuilder = new DbContextOptionsBuilder<DashboardDbContext>();
            optionsBuilder.UseSqlServer(connectionString);

            await using var db = new DashboardDbContext(optionsBuilder.Options, new BackgroundTenantProvider(tenantKey, connectionString));
            var nowUtc = DateTime.UtcNow;

            // Load tenant grace period safely (defensive fallback to 30m if migration is pending)
            int graceMinutes = 30;
            try
            {
                var configured = await db.BcpWorkforcePolicySettings
                    .AsNoTracking()
                    .Where(p => p.TenantKey == tenantKey)
                    .Select(p => p.ReportSubmissionGraceMinutes)
                    .FirstOrDefaultAsync(ct);

                if (configured > 0)
                {
                    graceMinutes = Math.Clamp(configured, 5, 240);
                }
            }
            catch
            {
                // Pending migration fallback: default 30 minutes grace period applies
            }

            // Query shifts that have already passed their scheduled end time and remain open/in-progress
            List<Ozikol_BCC.Domain.Models.BcpShift> expiredCandidates;
            try
            {
                expiredCandidates = await db.BcpShifts
                    .Include(s => s.ClientSite)
                    .Include(s => s.AttendanceRecord)
                    .Include(s => s.Assignments)
                    .Where(s => s.EndsAtUtc <= nowUtc && OpenShiftStatuses.Contains(s.Status))
                    .ToListAsync(ct);
            }
            catch
            {
                // Defensive fallback if per-staff extra minutes columns are pending migration
                expiredCandidates = await db.BcpShifts
                    .Include(s => s.ClientSite)
                    .Include(s => s.AttendanceRecord)
                    .Where(s => s.EndsAtUtc <= nowUtc && OpenShiftStatuses.Contains(s.Status))
                    .ToListAsync(ct);
            }

            if (expiredCandidates.Count == 0) return;

            int closedCompleted = 0;
            int closedMissed = 0;
            var autoClosedNotices = new List<(Ozikol_BCC.Domain.Models.BcpShift Shift, string UserId, DateTime EffectiveOutUtc)>();

            foreach (var shift in expiredCandidates)
            {
                // Respect the highest active per-staff extra time extension on this shift so auto-close does not cut off extended duty
                int maxExtraMinutes = shift.Assignments != null && shift.Assignments.Count > 0
                    ? shift.Assignments
                        .Where(a => a.ExtraMinutesRequested > 0 && !string.Equals(a.ExtraMinutesStatus, "Declined", StringComparison.OrdinalIgnoreCase))
                        .Select(a => a.ExtraMinutesRequested)
                        .DefaultIfEmpty(0)
                        .Max()
                    : 0;

                // Wait until scheduled end time + any active extension + configured report grace period has elapsed
                if (nowUtc < shift.EndsAtUtc.AddMinutes(maxExtraMinutes + graceMinutes))
                {
                    continue;
                }

                bool hasClockIn = shift.AttendanceRecord != null && shift.AttendanceRecord.ClockInUtc.HasValue;
                bool hasReport = !string.IsNullOrWhiteSpace(shift.ReportContent) || shift.ReportSubmissionUtc.HasValue;

                if (hasClockIn || hasReport)
                {
                    // Auto-clock-out any open attendance session at the scheduled shift end time
                    if (shift.AttendanceRecord != null && shift.AttendanceRecord.ClockInUtc.HasValue && !shift.AttendanceRecord.ClockOutUtc.HasValue)
                    {
                        var att = shift.AttendanceRecord;
                        var effectiveOut = shift.EndsAtUtc > att.ClockInUtc.Value ? shift.EndsAtUtc : nowUtc;
                        att.ClockOutUtc = effectiveOut;
                        att.ClockOutMethod = "SystemAutoClose";

                        var actualHours = (decimal)(effectiveOut - att.ClockInUtc.Value).TotalHours;
                        var netBillable = Math.Max(0m, actualHours - (shift.BreakMinutes / 60.0m));
                        var overtime = Math.Max(0m, netBillable - shift.PlannedDurationHours);

                        att.ActualDurationHours = Math.Round(actualHours, 2);
                        att.BillableHours = Math.Round(netBillable, 2);
                        att.OvertimeHours = Math.Round(overtime, 2);
                        att.UpdatedUtc = nowUtc;

                        if (!string.IsNullOrWhiteSpace(att.UserId))
                        {
                            autoClosedNotices.Add((shift, att.UserId, effectiveOut));
                        }
                    }

                    shift.Status = "Completed";
                    shift.UpdatedUtc = nowUtc;
                    closedCompleted++;
                }
                else
                {
                    shift.Status = "Missed";
                    shift.UpdatedUtc = nowUtc;
                    closedMissed++;
                }
            }

            if (closedCompleted > 0 || closedMissed > 0)
            {
                await db.SaveChangesAsync(ct);
                _logger.LogInformation(
                    "WorkforceShiftAutoCloseWorker [{TenantKey}] closed {Completed} completed shift(s) and {Missed} missed shift(s).",
                    tenantKey,
                    closedCompleted,
                    closedMissed);

                // Dispatch In-App + Push + Email receipt to staff whose open session was auto-closed as a Missed Clock-Out
                if (autoClosedNotices.Count > 0)
                {
                    await DispatchAutoCloseNotificationsAsync(db, tenantKey, autoClosedNotices, ct);
                }
            }
        }

        /// <summary>
        /// Dispatches de-duplicated In-App, Push, and Email notifications to personnel whose active shift
        /// was automatically closed after the post-shift grace period elapsed without a manual clock-out.
        /// </summary>
        /// <param name="db">Tenant database context.</param>
        /// <param name="tenantKey">Resolved tenant key.</param>
        /// <param name="notices">Auto-closed shift sessions to notify.</param>
        /// <param name="ct">Cancellation token.</param>
        private async Task DispatchAutoCloseNotificationsAsync(
            DashboardDbContext db,
            string tenantKey,
            List<(Ozikol_BCC.Domain.Models.BcpShift Shift, string UserId, DateTime EffectiveOutUtc)> notices,
            CancellationToken ct)
        {
            try
            {
                using var scope = _scopeFactory.CreateScope();
                var tenantProvider = scope.ServiceProvider.GetService<ITenantProvider>();
                using var asyncTenantScope = tenantProvider?.BeginScope(tenantKey);
                var dispatcher = scope.ServiceProvider.GetService<ICentralNotificationDispatcher>();
                if (dispatcher == null) return;

                var userIds = notices.Select(n => n.UserId).Distinct().ToList();
                var profiles = await db.Users
                    .IgnoreQueryFilters()
                    .AsNoTracking()
                    .Where(u => userIds.Contains(u.Id))
                    .ToListAsync(ct);
                var profileLookup = profiles.ToDictionary(u => u.Id);

                foreach (var (shift, userId, effectiveOutUtc) in notices)
                {
                    var key = $"ShiftEndAlert:{shift.Id}:AutoClosed";
                    if (await db.BcpNotifications.AnyAsync(n => n.UserId == userId && n.Module == "WorkforceShiftEndAlert" && n.MetadataJson == key, ct))
                    {
                        continue;
                    }

                    profileLookup.TryGetValue(userId, out var userProfile);
                    var siteName = shift.ClientSite?.SiteName ?? "Assigned Site";
                    var title = $"Missed Clock-Out: Shift {shift.ShiftCode} Auto-Closed";

                    await dispatcher.DispatchAsync(new NotificationDispatchPayload
                    {
                        TargetType = NotificationDispatchTarget.SingleUser,
                        TargetUserId = userId,
                        RecipientEmail = userProfile?.Email,
                        RecipientName = userProfile?.FullName ?? userProfile?.Email ?? "Staff Member",
                        TenantKey = shift.TenantKey,
                        Title = title,
                        Message = $"Your shift (**{shift.ShiftCode}**) at **{siteName}** was automatically closed at **{effectiveOutUtc:HH:mm:ss} UTC** because the post-shift grace window elapsed without a manual clock-out.\n\n" +
                                  $"If you worked additional time or need your attendance adjusted, please contact your supervisor.",
                        EmailSubject = title,
                        PushTitle = $"Missed Clock-Out: {shift.ShiftCode} Auto-Closed",
                        PushBody = $"Shift {shift.ShiftCode} at {siteName} was auto-closed after the grace period. Contact your supervisor if you worked extra time.",
                        Channels = NotificationChannels.InApp | NotificationChannels.Push | NotificationChannels.Email,
                        Severity = NotificationSeverity.Error,
                        Category = BcpMessageCategory.System,
                        Module = "WorkforceShiftEndAlert",
                        ActionUrl = "/workforce/workspace/my-shifts",
                        Icon = "error_outline",
                        MetadataJson = key
                    }, ct);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "WorkforceShiftAutoCloseWorker [{TenantKey}] failed to dispatch auto-close notifications.", tenantKey);
            }
        }

        /// <summary>
        /// Minimal scoped <see cref="ITenantProvider"/> bound to a specific tenant database during background sweeps.
        /// </summary>
        private sealed class BackgroundTenantProvider : ITenantProvider
        {
            public string? CurrentTenant { get; }
            public string ConnectionString { get; }

            public BackgroundTenantProvider(string tenantKey, string connectionString)
            {
                CurrentTenant = tenantKey;
                ConnectionString = connectionString;
            }

            public IDisposable BeginScope(string tenant) => NoopDisposable.Instance;

            private sealed class NoopDisposable : IDisposable
            {
                public static readonly NoopDisposable Instance = new();
                public void Dispose() { }
            }
        }
    }
}
