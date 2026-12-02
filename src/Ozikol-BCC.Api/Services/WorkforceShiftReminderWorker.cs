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
using Ozikol_BCC.Domain.Models;
using Ozikol_BCC.Infrastructure.TenantSupport;
using Ozikol_BCC.Persistence.EF.SQL;
using static Ozikol_BCC.Domain.Enum.Enum;

namespace Ozikol_BCC.Api.Services
{
    /// <summary>
    /// Autonomous background service that scans scheduled workforce shifts and dispatches automated
    /// readiness and departure reminders to assigned personnel across In-App, Push, and Email channels.
    /// <para>
    /// Default Policy: Personnel receive an alert 1 hour (60 minutes) before shift start.
    /// Custom Override: If a staff member configures custom reminder slots (up to 3 options, e.g. 24h, 4h, 30m),
    /// their personalized schedule completely overrides the 1-hour default.
    /// De-duplication: Each (ShiftId, User, Slot) notification is logged in <see cref="BcpNotification.MetadataJson"/>
    /// to guarantee zero duplicate dispatches across server reboots.
    /// </para>
    /// </summary>
    public class WorkforceShiftReminderWorker : BackgroundService
    {
        private static readonly TimeSpan PollInterval = TimeSpan.FromMinutes(1);

        private readonly IServiceScopeFactory _scopeFactory;
        private readonly ILogger<WorkforceShiftReminderWorker> _logger;

        /// <summary>
        /// Initializes a new instance of <see cref="WorkforceShiftReminderWorker"/>.
        /// </summary>
        /// <param name="scopeFactory">Service scope factory for resolving scoped DbContext and notification dispatchers.</param>
        /// <param name="logger">Structured diagnostic logger.</param>
        public WorkforceShiftReminderWorker(
            IServiceScopeFactory scopeFactory,
            ILogger<WorkforceShiftReminderWorker> logger)
        {
            _scopeFactory = scopeFactory ?? throw new ArgumentNullException(nameof(scopeFactory));
            _logger = logger ?? throw new ArgumentNullException(nameof(logger));
        }

        /// <summary>
        /// Executes the background polling loop, evaluating upcoming shift reminders every minute.
        /// </summary>
        /// <param name="stoppingToken">Cancellation token triggered on application host shutdown.</param>
        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            _logger.LogInformation("WorkforceShiftReminderWorker initialized and running.");

            using var timer = new PeriodicTimer(PollInterval);
            do
            {
                try
                {
                    await ProcessUpcomingShiftRemindersAsync(stoppingToken);
                }
                catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception ex)
                {
                    // A failure on one tick must never terminate the background worker; next tick will retry
                    _logger.LogError(ex, "Error occurred during workforce shift reminder dispatch cycle.");
                }
            }
            while (await WaitAsync(timer, stoppingToken));

            _logger.LogInformation("WorkforceShiftReminderWorker shutdown requested.");
        }

        /// <summary>
        /// Safely waits for the next periodic timer tick without throwing unhandled cancellation exceptions.
        /// </summary>
        /// <param name="timer">The periodic timer.</param>
        /// <param name="token">Cancellation token.</param>
        /// <returns>True if the timer ticked; false if cancellation was requested.</returns>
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
        /// Performs a single multi-tenant reminder evaluation cycle by iterating over every active tenant
        /// registered in <see cref="MasterCatalogDbContext.MasterTenantCatalogs"/>.
        /// </summary>
        /// <param name="ct">Cancellation token.</param>
        private async Task ProcessUpcomingShiftRemindersAsync(CancellationToken ct)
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
                    await ProcessTenantShiftRemindersAsync(tenant.TenantKey, tenant.ConnectionString!, ct);
                }
                catch (Exception ex)
                {
                    // Isolate per-tenant errors (e.g. tenant DB not yet migrated to workforce tables)
                    _logger.LogDebug(ex, "Skipping workforce shift reminders for tenant '{TenantKey}'.", tenant.TenantKey);
                }
            }
        }

        /// <summary>
        /// Evaluates upcoming shifts and dispatches due reminders for a single tenant database.
        /// </summary>
        /// <param name="tenantKey">Resolved tenant key.</param>
        /// <param name="connectionString">Tenant SQL Server connection string.</param>
        /// <param name="ct">Cancellation token.</param>
        private async Task ProcessTenantShiftRemindersAsync(string tenantKey, string connectionString, CancellationToken ct)
        {
            using var tenantServiceScope = _scopeFactory.CreateScope();
            var tenantProvider = tenantServiceScope.ServiceProvider.GetService<ITenantProvider>();
            using var asyncTenantScope = tenantProvider?.BeginScope(tenantKey);
            var dispatcher = tenantServiceScope.ServiceProvider.GetRequiredService<ICentralNotificationDispatcher>();

            var optionsBuilder = new DbContextOptionsBuilder<DashboardDbContext>();
            optionsBuilder.UseSqlServer(connectionString);
            await using var db = new DashboardDbContext(optionsBuilder.Options, new ReminderTenantProvider(tenantKey, connectionString));

            var now = DateTime.UtcNow;
            // Scan up to 26 hours ahead to cover 24h custom slots and the 1h default
            var maxLookahead = now.AddHours(26);

            // Query planned upcoming shifts that have not started yet
            var upcomingShifts = await db.BcpShifts
                .Include(s => s.ClientSite)
                .Include(s => s.Assignments)
                .Where(s => s.StartsAtUtc > now && s.StartsAtUtc <= maxLookahead &&
                            (s.Status == "Scheduled" || s.Status == "Confirmed"))
                .AsNoTracking()
                .ToListAsync(ct);

            if (upcomingShifts.Count > 0)
            {
                await DispatchUpcomingShiftStartRemindersAsync(db, dispatcher, upcomingShifts, now, ct);
            }

            // Always evaluate active clocked-in shifts for pre-end, shift-ended, and final grace-window alerts
            await ProcessActiveShiftEndAlertsAsync(db, dispatcher, tenantKey, now, ct);
        }

        /// <summary>
        /// Dispatches upcoming pre-start reminders for scheduled shifts within the lookahead window.
        /// </summary>
        /// <param name="db">Tenant database context.</param>
        /// <param name="dispatcher">Central notification dispatcher.</param>
        /// <param name="upcomingShifts">Upcoming shifts to evaluate.</param>
        /// <param name="now">Current UTC timestamp.</param>
        /// <param name="ct">Cancellation token.</param>
        private async Task DispatchUpcomingShiftStartRemindersAsync(
            DashboardDbContext db,
            ICentralNotificationDispatcher dispatcher,
            List<BcpShift> upcomingShifts,
            DateTime now,
            CancellationToken ct)
        {
            // Collect all assigned user IDs across these shifts
            var allUserIds = upcomingShifts
                .SelectMany(s => s.Assignments.Select(a => a.UserId))
                .Where(u => !string.IsNullOrWhiteSpace(u))
                .Distinct()
                .ToList();

            if (allUserIds.Count == 0) return;

            // Load custom notification preferences for all assigned personnel
            var preferences = await db.BcpShiftNotificationPreferences
                .AsNoTracking()
                .Where(p => allUserIds.Contains(p.UserId))
                .ToListAsync(ct);

            var prefLookup = preferences.ToDictionary(p => $"{p.TenantKey}|{p.UserId}");

            // Load user profiles for direct email and display names
            var profiles = await db.Users
                .IgnoreQueryFilters()
                .AsNoTracking()
                .Where(p => allUserIds.Contains(p.Id))
                .ToListAsync(ct);

            var profileLookup = profiles.ToDictionary(p => p.Id);

            foreach (var shift in upcomingShifts)
            {
                var minutesUntilShift = (shift.StartsAtUtc - now).TotalMinutes;
                if (minutesUntilShift <= 0) continue;

                var assignedUserIds = shift.Assignments
                    .Select(a => a.UserId)
                    .Where(u => !string.IsNullOrWhiteSpace(u))
                    .Distinct()
                    .ToList();

                foreach (var userId in assignedUserIds)
                {
                    prefLookup.TryGetValue($"{shift.TenantKey}|{userId}", out var userPref);

                    List<int> activeSlots;
                    NotificationChannels channels;

                    if (userPref == null)
                    {
                        // 1. DEFAULT BEHAVIOR: 1 hour (60 minutes) before shift start via In-App, Push, and Email
                        activeSlots = new List<int> { 60 };
                        channels = NotificationChannels.InApp | NotificationChannels.Push | NotificationChannels.Email;
                    }
                    else
                    {
                        // 2. CUSTOM OVERRIDE: User's 3 configured slots completely override the 1-hour default
                        activeSlots = new List<int>();
                        if (userPref.EnableSlot1 && userPref.Slot1MinutesBefore > 0) activeSlots.Add(userPref.Slot1MinutesBefore);
                        if (userPref.EnableSlot2 && userPref.Slot2MinutesBefore > 0) activeSlots.Add(userPref.Slot2MinutesBefore);
                        if (userPref.EnableSlot3 && userPref.Slot3MinutesBefore > 0) activeSlots.Add(userPref.Slot3MinutesBefore);

                        channels = NotificationChannels.None;
                        if (userPref.EnableInApp) channels |= (NotificationChannels.InApp | NotificationChannels.Push);
                        if (userPref.EnableEmail) channels |= NotificationChannels.Email;
                        if (userPref.EnableWhatsApp) channels |= NotificationChannels.WhatsApp;

                        // Fallback to InApp + Push if user toggled all channels off
                        if (channels == NotificationChannels.None)
                        {
                            channels = NotificationChannels.InApp | NotificationChannels.Push;
                        }
                    }

                    foreach (var slotMinutes in activeSlots)
                    {
                        // Only trigger if current time is within the reminder window for this slot
                        if (minutesUntilShift <= slotMinutes)
                        {
                            var reminderKey = $"ShiftReminder:{shift.Id}:{slotMinutes}";

                            // Verify this specific reminder has not already been sent to this user
                            var alreadyDispatched = await db.BcpNotifications
                                .AnyAsync(n => n.UserId == userId &&
                                               n.Module == "WorkforceShiftReminder" &&
                                               n.MetadataJson == reminderKey, ct);

                            if (alreadyDispatched) continue;

                            profileLookup.TryGetValue(userId, out var userProfile);

                            // Format user-friendly time description
                            string timeText = slotMinutes >= 60
                                ? (slotMinutes % 60 == 0 ? $"{slotMinutes / 60} hour{(slotMinutes == 60 ? "" : "s")}" : $"{slotMinutes / 60.0:0.#} hours")
                                : $"{slotMinutes} minutes";

                            var siteName = shift.ClientSite?.SiteName ?? "Assigned Site";
                            var siteAddress = shift.ClientSite?.Address ?? string.Empty;
                            var roleTitle = !string.IsNullOrWhiteSpace(shift.JobRoleTitle) ? shift.JobRoleTitle : "Duty Shift";

                            var title = $"Shift Reminder: {roleTitle} at {siteName} in ~{timeText}";
                            var message = $"Your upcoming shift (**{shift.ShiftCode}**) at **{siteName}** starts at **{shift.StartsAtUtc:HH:mm} UTC** (~{timeText} from now).\n\n" +
                                          $"• **Post / Role:** {roleTitle}\n" +
                                          $"• **Venue Location:** {siteName} {(string.IsNullOrWhiteSpace(siteAddress) ? "" : $"({siteAddress})")}\n\n" +
                                          $"Please travel safely and be prepared to clock in upon arrival.";

                            var payload = new NotificationDispatchPayload
                            {
                                TargetType = NotificationDispatchTarget.SingleUser,
                                TargetUserId = userId,
                                RecipientEmail = userProfile?.Email,
                                RecipientName = userProfile?.FullName ?? userProfile?.Email ?? "Staff Member",
                                TenantKey = shift.TenantKey,
                                Title = title,
                                Message = message,
                                EmailSubject = title,
                                PushTitle = title,
                                PushBody = $"Shift reminder: {roleTitle} at {siteName} starts in ~{timeText} ({shift.StartsAtUtc:HH:mm} UTC).",
                                Channels = channels,
                                Severity = NotificationSeverity.Update,
                                Category = BcpMessageCategory.System,
                                Module = "WorkforceShiftReminder",
                                ActionUrl = "/workforce/workspace/my-shifts",
                                Icon = "alarm",
                                MetadataJson = reminderKey
                            };

                            await dispatcher.DispatchAsync(payload, ct);

                            _logger.LogInformation(
                                "Dispatched shift reminder to user {UserId} for shift {ShiftCode} ({SlotMinutes}m slot, channels: {Channels})",
                                userId, shift.ShiftCode, slotMinutes, channels);
                        }
                    }
                }
            }
        }

        /// <summary>
        /// Scans currently clocked-in shifts that are approaching or past their scheduled (or extended) close time
        /// and dispatches de-duplicated In-App, Push, and Email alerts so staff who are on another page or offline
        /// are prompted to Clock Out or Extend before the auto-close grace window expires.
        /// </summary>
        /// <param name="db">Tenant database context.</param>
        /// <param name="dispatcher">Central notification dispatcher.</param>
        /// <param name="tenantKey">Resolved tenant key.</param>
        /// <param name="now">Current UTC timestamp.</param>
        /// <param name="ct">Cancellation token.</param>
        private async Task ProcessActiveShiftEndAlertsAsync(
            DashboardDbContext db,
            ICentralNotificationDispatcher dispatcher,
            string tenantKey,
            DateTime now,
            CancellationToken ct)
        {
            // Resolve tenant grace period safely (defensive fallback to 30m if migration is pending)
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
                // Fallback to default 30m grace window
            }

            var openStatuses = new[] { "Scheduled", "Assigned", "PartiallyFilled", "Confirmed", "InProgress" };
            var preEndCutoff = now.AddMinutes(6);

            // Fetch only active clocked-in shifts that have not yet clocked out and are within 6m of or past EndsAtUtc
            List<BcpShift> activeShifts;
            try
            {
                activeShifts = await db.BcpShifts
                    .Include(s => s.ClientSite)
                    .Include(s => s.AttendanceRecord)
                    .Include(s => s.Assignments)
                    .Where(s => openStatuses.Contains(s.Status) &&
                                s.AttendanceRecord != null &&
                                s.AttendanceRecord.ClockInUtc.HasValue &&
                                !s.AttendanceRecord.ClockOutUtc.HasValue &&
                                s.EndsAtUtc <= preEndCutoff)
                    .AsNoTracking()
                    .ToListAsync(ct);
            }
            catch
            {
                // Defensive fallback if per-staff extra minutes columns are pending migration
                activeShifts = await db.BcpShifts
                    .Include(s => s.ClientSite)
                    .Include(s => s.AttendanceRecord)
                    .Where(s => openStatuses.Contains(s.Status) &&
                                s.AttendanceRecord != null &&
                                s.AttendanceRecord.ClockInUtc.HasValue &&
                                !s.AttendanceRecord.ClockOutUtc.HasValue &&
                                s.EndsAtUtc <= preEndCutoff)
                    .AsNoTracking()
                    .ToListAsync(ct);
            }

            if (activeShifts.Count == 0) return;

            var staffUserIds = activeShifts
                .SelectMany(s =>
                {
                    var ids = new List<string>();
                    if (!string.IsNullOrWhiteSpace(s.AttendanceRecord?.UserId)) ids.Add(s.AttendanceRecord.UserId);
                    if (s.Assignments != null)
                    {
                        ids.AddRange(s.Assignments.Select(a => a.UserId).Where(u => !string.IsNullOrWhiteSpace(u)));
                    }
                    return ids;
                })
                .Distinct()
                .ToList();

            if (staffUserIds.Count == 0) return;

            var profiles = await db.Users
                .IgnoreQueryFilters()
                .AsNoTracking()
                .Where(u => staffUserIds.Contains(u.Id))
                .ToListAsync(ct);
            var profileLookup = profiles.ToDictionary(u => u.Id);

            foreach (var shift in activeShifts)
            {
                // Determine the active officer(s) on duty for this shift
                var targetUserIds = new List<string>();
                if (!string.IsNullOrWhiteSpace(shift.AttendanceRecord?.UserId))
                {
                    targetUserIds.Add(shift.AttendanceRecord.UserId);
                }
                else if (shift.Assignments != null)
                {
                    targetUserIds.AddRange(shift.Assignments.Select(a => a.UserId).Where(u => !string.IsNullOrWhiteSpace(u)).Distinct());
                }

                var siteName = shift.ClientSite?.SiteName ?? "Assigned Site";
                var roleTitle = !string.IsNullOrWhiteSpace(shift.JobRoleTitle) ? shift.JobRoleTitle : "Duty Shift";
                var shiftDurationMins = (shift.EndsAtUtc - shift.StartsAtUtc).TotalMinutes;

                foreach (var userId in targetUserIds.Distinct())
                {
                    // Account for any non-declined per-staff extra time extension so extended shifts alert at the NEW close time
                    var assignment = shift.Assignments?.FirstOrDefault(a => a.UserId == userId);
                    int extraMins = assignment != null &&
                                    assignment.ExtraMinutesRequested > 0 &&
                                    !string.Equals(assignment.ExtraMinutesStatus, "Declined", StringComparison.OrdinalIgnoreCase)
                        ? assignment.ExtraMinutesRequested
                        : 0;

                    var effectiveEndUtc = shift.EndsAtUtc.AddMinutes(extraMins);
                    var autoCloseUtc = effectiveEndUtc.AddMinutes(graceMinutes);
                    var minutesToEnd = (effectiveEndUtc - now).TotalMinutes;
                    var minutesToAutoClose = (autoCloseUtc - now).TotalMinutes;

                    // Stamp effectiveEndUtc into the de-duplication key so extending a shift re-arms alerts for the new end time
                    var endStamp = effectiveEndUtc.ToString("yyyyMMddHHmm");
                    var deepLink = $"/workforce/workspace/analytics?action=clockout&shiftId={shift.Id}";
                    profileLookup.TryGetValue(userId, out var userProfile);

                    // 1. Pre-End Heads-Up (5 mins before close, only for shifts >= 10 mins)
                    if (minutesToEnd > 0 && minutesToEnd <= 5 && shiftDurationMins >= 10)
                    {
                        var key = $"ShiftEndAlert:{shift.Id}:{endStamp}:PreEnd5m";
                        if (!await db.BcpNotifications.AnyAsync(n => n.UserId == userId && n.Module == "WorkforceShiftEndAlert" && n.MetadataJson == key, ct))
                        {
                            var minsLeft = Math.Max(1, (int)Math.Ceiling(minutesToEnd));
                            await dispatcher.DispatchAsync(new NotificationDispatchPayload
                            {
                                TargetType = NotificationDispatchTarget.SingleUser,
                                TargetUserId = userId,
                                RecipientEmail = userProfile?.Email,
                                RecipientName = userProfile?.FullName ?? userProfile?.Email ?? "Staff Member",
                                TenantKey = shift.TenantKey,
                                Title = $"Shift Ending in {minsLeft}m — {siteName}",
                                Message = $"Your active shift (**{shift.ShiftCode}** — {roleTitle}) at **{siteName}** ends in ~{minsLeft} minute(s) at **{effectiveEndUtc:HH:mm} UTC**. Prepare to clock out or request an extension.",
                                PushTitle = $"Shift Ending in {minsLeft}m — {siteName}",
                                PushBody = $"{shift.ShiftCode} ends at {effectiveEndUtc:HH:mm} UTC. Tap to clock out or extend.",
                                Channels = NotificationChannels.InApp | NotificationChannels.Push,
                                Severity = NotificationSeverity.Update,
                                Category = BcpMessageCategory.System,
                                Module = "WorkforceShiftEndAlert",
                                ActionUrl = deepLink,
                                Icon = "schedule",
                                MetadataJson = key
                            }, ct);
                        }
                    }

                    // 2. Shift Ended — Action Required (In-App + Push + Email)
                    if (now >= effectiveEndUtc && now < autoCloseUtc)
                    {
                        var key = $"ShiftEndAlert:{shift.Id}:{endStamp}:Ended";
                        if (!await db.BcpNotifications.AnyAsync(n => n.UserId == userId && n.Module == "WorkforceShiftEndAlert" && n.MetadataJson == key, ct))
                        {
                            var remainingGrace = Math.Max(1, (int)Math.Ceiling(minutesToAutoClose));
                            var title = $"Action Required: Shift {shift.ShiftCode} Ended — Clock Out or Extend";
                            await dispatcher.DispatchAsync(new NotificationDispatchPayload
                            {
                                TargetType = NotificationDispatchTarget.SingleUser,
                                TargetUserId = userId,
                                RecipientEmail = userProfile?.Email,
                                RecipientName = userProfile?.FullName ?? userProfile?.Email ?? "Staff Member",
                                TenantKey = shift.TenantKey,
                                Title = title,
                                Message = $"Your shift (**{shift.ShiftCode}** — {roleTitle}) at **{siteName}** reached its closing time (**{effectiveEndUtc:HH:mm} UTC**).\n\n" +
                                          $"You have **{remainingGrace} minute(s)** remaining in the grace window to **Clock Out** or **Extend Shift** before it auto-closes as a Missed Clock-Out.",
                                EmailSubject = title,
                                PushTitle = $"Shift Ended: Clock Out or Extend ({shift.ShiftCode})",
                                PushBody = $"Your shift at {siteName} has ended. You have {remainingGrace}m left to clock out or extend before auto-close.",
                                Channels = NotificationChannels.InApp | NotificationChannels.Push | NotificationChannels.Email,
                                Severity = NotificationSeverity.Warning,
                                Category = BcpMessageCategory.System,
                                Module = "WorkforceShiftEndAlert",
                                ActionUrl = deepLink,
                                Icon = "alarm",
                                MetadataJson = key
                            }, ct);

                            _logger.LogInformation(
                                "Dispatched Shift-Ended (InApp+Push+Email) alert to user {UserId} for shift {ShiftCode}.",
                                userId, shift.ShiftCode);
                        }

                        // 3. Final Grace Warning (5 mins before auto-close, when grace window >= 10m)
                        if (graceMinutes >= 10 && minutesToAutoClose > 0 && minutesToAutoClose <= 5)
                        {
                            var finalKey = $"ShiftEndAlert:{shift.Id}:{endStamp}:GraceFinal5m";
                            if (!await db.BcpNotifications.AnyAsync(n => n.UserId == userId && n.Module == "WorkforceShiftEndAlert" && n.MetadataJson == finalKey, ct))
                            {
                                var minsLeft = Math.Max(1, (int)Math.Ceiling(minutesToAutoClose));
                                await dispatcher.DispatchAsync(new NotificationDispatchPayload
                                {
                                    TargetType = NotificationDispatchTarget.SingleUser,
                                    TargetUserId = userId,
                                    RecipientEmail = userProfile?.Email,
                                    RecipientName = userProfile?.FullName ?? userProfile?.Email ?? "Staff Member",
                                    TenantKey = shift.TenantKey,
                                    Title = $"Final Warning: {minsLeft}m Before Auto-Close ({shift.ShiftCode})",
                                    Message = $"Only **{minsLeft} minute(s)** remain before shift **{shift.ShiftCode}** at **{siteName}** is automatically closed as a **Missed Clock-Out**. Tap now to Clock Out or Extend.",
                                    PushTitle = $"Final Warning: {minsLeft}m Left to Clock Out",
                                    PushBody = $"Shift {shift.ShiftCode} at {siteName} will auto-close in {minsLeft}m if you don't clock out or extend.",
                                    Channels = NotificationChannels.InApp | NotificationChannels.Push,
                                    Severity = NotificationSeverity.Error,
                                    Category = BcpMessageCategory.System,
                                    Module = "WorkforceShiftEndAlert",
                                    ActionUrl = deepLink,
                                    Icon = "warning",
                                    MetadataJson = finalKey
                                }, ct);
                            }
                        }
                    }
                }
            }
        }

        /// <summary>
        /// Minimal <see cref="ITenantProvider"/> bound to a specific tenant database during background reminder sweeps.
        /// </summary>
        private sealed class ReminderTenantProvider : ITenantProvider
        {
            public string? CurrentTenant { get; }
            public string ConnectionString { get; }

            public ReminderTenantProvider(string tenantKey, string connectionString)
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
