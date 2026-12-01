using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Ozikol_BCC.Persistence.EF.SQL;

namespace Ozikol_BCC.Api.Services
{
    /// <summary>
    /// Autonomous background service that automatically closes workforce shifts once their scheduled end time
    /// plus the tenant's configured report submission grace period (<c>ReportSubmissionGraceMinutes</c>, default 30 minutes)
    /// has elapsed.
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
        /// <param name="scopeFactory">Service scope factory for resolving scoped <see cref="DashboardDbContext"/> instances.</param>
        /// <param name="logger">Structured diagnostic logger.</param>
        public WorkforceShiftAutoCloseWorker(
            IServiceScopeFactory scopeFactory,
            ILogger<WorkforceShiftAutoCloseWorker> logger)
        {
            _scopeFactory = scopeFactory ?? throw new ArgumentNullException(nameof(scopeFactory));
            _logger = logger ?? throw new ArgumentNullException(nameof(logger));
        }

        /// <summary>
        /// Executes the periodic background sweep loop to auto-close exceeded workforce shifts.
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
                    await CloseExceededShiftsAsync(stoppingToken);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception ex)
                {
                    // Never allow a transient DB error to crash the hosted worker
                    _logger.LogError(ex, "Error occurred during workforce shift auto-close cycle.");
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
        /// Scans all open/active shifts whose scheduled end time has passed and closes any that have exceeded
        /// their tenant's configured report submission grace period.
        /// </summary>
        /// <param name="ct">Cancellation token.</param>
        private async Task CloseExceededShiftsAsync(CancellationToken ct)
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<DashboardDbContext>();

            var nowUtc = DateTime.UtcNow;

            // Load per-tenant grace periods safely (defensive fallback to 30m if migration is pending)
            var graceByTenant = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);
            try
            {
                var policies = await db.BcpWorkforcePolicySettings
                    .AsNoTracking()
                    .Select(p => new { p.TenantKey, p.ReportSubmissionGraceMinutes })
                    .ToListAsync(ct);

                foreach (var p in policies)
                {
                    if (!string.IsNullOrWhiteSpace(p.TenantKey))
                    {
                        graceByTenant[p.TenantKey] = Math.Clamp(p.ReportSubmissionGraceMinutes > 0 ? p.ReportSubmissionGraceMinutes : 30, 5, 240);
                    }
                }
            }
            catch
            {
                // Pending migration fallback: default 30 minutes grace period applies
            }

            // Query shifts that have already passed their scheduled end time and remain open/in-progress
            var expiredCandidates = await db.BcpShifts
                .Include(s => s.AttendanceRecord)
                .Where(s => s.EndsAtUtc <= nowUtc && OpenShiftStatuses.Contains(s.Status))
                .ToListAsync(ct);

            if (expiredCandidates.Count == 0) return;

            int closedCompleted = 0;
            int closedMissed = 0;

            foreach (var shift in expiredCandidates)
            {
                int graceMinutes = graceByTenant.TryGetValue(shift.TenantKey ?? string.Empty, out var configured)
                    ? configured
                    : 30;

                // Wait until scheduled end time + configured report grace period has elapsed
                if (nowUtc < shift.EndsAtUtc.AddMinutes(graceMinutes))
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
                    "WorkforceShiftAutoCloseWorker closed {Completed} completed shift(s) and {Missed} missed shift(s).",
                    closedCompleted,
                    closedMissed);
            }
        }
    }
}
