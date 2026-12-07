using static Ozikol_BCC.Domain.Enum.Enum;
using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Ozikol_BCC.Api.Models;
using Ozikol_BCC.Application.Interfaces.Services;
using Ozikol_BCC.Domain.Models;
using Ozikol_BCC.Infrastructure.TenantSupport;
using Ozikol_BCC.Persistence.EF.SQL;

using Ozikol_BCC.Api.Attributes;
using Ozikol_BCC.Api.Authorization;
using Ozikol_BCC.Api.Filters;

namespace Ozikol_BCC.Api.Controllers
{
    /// <summary>
    /// Core operational API controller for Time, Attendance &amp; Geofence Verification (<c>bcp-attendance-tracking</c>).
    /// Handles GPS geofenced clock-in/out, late arrival flags, lone-worker hourly safety checks,
    /// timesheet supervisor sign-offs, and workstation shift hardware gatekeeping.
    /// </summary>
    [ApiController]
    [Route("api/workforce/attendance")]
    [RequireFeature("bcp-attendance-tracking|bcp-staff-rota")]
    [Tags("Workforce Attendance & Geofencing")]
    public class WorkforceAttendanceApiController : ControllerBase
    {
        private readonly DashboardDbContext _db;
        private readonly ICentralNotificationDispatcher? _notificationDispatcher;
        private readonly ITenantProvider? _tenantProvider;
        private readonly ITenantFeatureGateService? _featureGateService;

        /// <summary>
        /// Initializes a new instance of the <see cref="WorkforceAttendanceApiController"/> class.
        /// </summary>
        public WorkforceAttendanceApiController(
            DashboardDbContext db,
            ICentralNotificationDispatcher? notificationDispatcher = null,
            ITenantProvider? tenantProvider = null,
            ITenantFeatureGateService? featureGateService = null)
        {
            _db = db;
            _notificationDispatcher = notificationDispatcher;
            _tenantProvider = tenantProvider;
            _featureGateService = featureGateService;
        }

        private string CurrentTenantKey => ResolveCurrentTenantKey();
        private string CurrentUserId => User.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? "anonymous";
        private string CurrentUserName => User.FindFirst(ClaimTypes.Name)?.Value ?? User.FindFirst("name")?.Value ?? "Officer";

        private string ResolveCurrentTenantKey()
        {
            var candidate = _tenantProvider?.CurrentTenant;
            if (!string.IsNullOrWhiteSpace(candidate)) return candidate.Trim().ToLowerInvariant();
            var headerKey = HttpContext.Request.Headers["X-Tenant-Key"].ToString()?.Trim();
            if (!string.IsNullOrWhiteSpace(headerKey)) return headerKey.ToLowerInvariant();
            var host = HttpContext.Request.Host.Host.ToLowerInvariant();
            var parts = host.Split('.');
            if (parts.Length > 1 && !new[] { "localhost", "127", "www", "api", "central", "admin" }.Contains(parts[0]))
            {
                return parts[0];
            }
            return "default";
        }

        private async Task<NotificationChannels> ResolveStaffNotificationChannelsAsync(string userId, CancellationToken ct)
        {
            var pref = await _db.BcpShiftNotificationPreferences
                .AsNoTracking()
                .FirstOrDefaultAsync(p => p.TenantKey == CurrentTenantKey && p.UserId == userId, ct);

            if (pref == null)
            {
                return NotificationChannels.InApp | NotificationChannels.Push | NotificationChannels.Email;
            }

            var channels = NotificationChannels.None;
            if (pref.EnableInApp) channels |= (NotificationChannels.InApp | NotificationChannels.Push);
            if (pref.EnableEmail) channels |= NotificationChannels.Email;
            if (pref.EnableWhatsApp) channels |= NotificationChannels.WhatsApp;

            return channels == NotificationChannels.None ? (NotificationChannels.InApp | NotificationChannels.Push) : channels;
        }

        // =========================================================================
        // 1. LIVE SITE MONITOR & SUPERVISOR TIMESHEETS
        // =========================================================================

        /// <summary>
        /// Real-time operations feed displaying all guards on duty, GPS validity, and late/missed clock-ins.
        /// </summary>
        [HttpGet("live-monitor")]
        [RequireFeaturePermission("Workforce.LiveAttendance", BcpActionRole.ReadOnly)]
        public async Task<ActionResult<ApiResponse<List<LiveDutyMonitorDto>>>> GetLiveDutyMonitor(CancellationToken ct)
        {
            var nowUtc = DateTime.UtcNow;
            var windowStart = nowUtc.AddHours(-18);
            var windowEnd = nowUtc.AddHours(12);

            var activeShifts = await _db.BcpShifts
                .AsNoTracking()
                .Include(s => s.ClientSite)
                .Include(s => s.AttendanceRecord)
                .Where(s => s.TenantKey == CurrentTenantKey &&
                            s.Status != "Cancelled" &&
                            ((s.StartsAtUtc >= windowStart && s.StartsAtUtc <= windowEnd) ||
                             (s.AttendanceRecord != null && s.AttendanceRecord.ClockInUtc.HasValue && !s.AttendanceRecord.ClockOutUtc.HasValue)))
                .OrderByDescending(s => s.AttendanceRecord != null && s.AttendanceRecord.ClockInUtc.HasValue && !s.AttendanceRecord.ClockOutUtc.HasValue)
                .ThenBy(s => s.StartsAtUtc)
                .Select(s => new LiveDutyMonitorDto
                {
                    ShiftId = s.Id,
                    ShiftCode = s.ShiftCode,
                    SiteName = s.ClientSite != null ? s.ClientSite.SiteName : "Unknown Site",
                    PostName = s.Assignments.Where(a => a.IsLeadOfficer).Select(a => a.DutyPosition).FirstOrDefault() ?? s.Assignments.Select(a => a.DutyPosition).FirstOrDefault() ?? s.JobRoleTitle ?? "General Duty",
                    GuardName = s.Assignments.Where(a => a.IsLeadOfficer).Select(a => a.StaffFullName).FirstOrDefault() ?? s.Assignments.Select(a => a.StaffFullName).FirstOrDefault() ?? "Unassigned",
                    GuardId = s.Assignments.Where(a => a.IsLeadOfficer).Select(a => a.UserId).FirstOrDefault()
                        ?? s.Assignments.Select(a => a.UserId).FirstOrDefault()
                        ?? (s.AttendanceRecord != null ? s.AttendanceRecord.UserId : null),
                    StartsAtUtc = s.StartsAtUtc,
                    EndsAtUtc = s.EndsAtUtc,
                    IsOvernight = s.IsOvernight,
                    ShiftStatus = s.Status,
                    ClockInUtc = s.AttendanceRecord != null ? s.AttendanceRecord.ClockInUtc : null,
                    ClockOutUtc = s.AttendanceRecord != null ? s.AttendanceRecord.ClockOutUtc : null,
                    IsGeofenceVerified = s.AttendanceRecord != null && s.AttendanceRecord.IsClockInGeofenceVerified,
                    DistanceFromSiteMeters = s.AttendanceRecord != null ? s.AttendanceRecord.ClockInDistanceFromSiteMeters : null,
                    IsFlagged = s.AttendanceRecord != null && s.AttendanceRecord.IsFlagged,
                    FlagReason = s.AttendanceRecord != null ? s.AttendanceRecord.FlagReason : null,
                    LastWelfareCheckAtUtc = s.AttendanceRecord != null ? s.AttendanceRecord.LastWelfareCheckAtUtc : null,
                    IsMissedClockIn = (s.AttendanceRecord == null || !s.AttendanceRecord.ClockInUtc.HasValue) && nowUtc > s.StartsAtUtc.AddMinutes(15),
                    ExtraMinutesRequested = s.Assignments.Max(a => (int?)(a.ExtraMinutesApproved ?? a.ExtraMinutesRequested)) ?? 0,
                    ExtraMinutesStatus = s.Assignments.Where(a => a.ExtraMinutesRequested > 0).Select(a => a.ExtraMinutesStatus).FirstOrDefault()
                })
                .ToListAsync(ct);

            return Ok(ApiResponse<List<LiveDutyMonitorDto>>.SuccessResponse(activeShifts, "Live duty monitor feed retrieved."));
        }

        /// <summary>
        /// Dispatches a multi-channel operational notification (Push/In-App, Email, WhatsApp, SMS)
        /// to a specific active on-duty staff member or broadcasts to all active on-duty staff.
        /// </summary>
        [HttpPost("notify-active")]
        [RequireFeaturePermission("Workforce.LiveAttendance", BcpActionRole.FeatureEditor)]
        public async Task<ActionResult<ApiResponse<object>>> NotifyActiveDutyStaff(
            [FromBody] NotifyActiveStaffRequest request,
            CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(request.Title) || string.IsNullOrWhiteSpace(request.Message))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Notification title and message are required."));
            }

            var channels = NotificationChannels.None;
            if (request.SendPush) channels |= (NotificationChannels.InApp | NotificationChannels.Push);
            if (request.SendEmail) channels |= NotificationChannels.Email;
            if (request.SendWhatsApp) channels |= NotificationChannels.WhatsApp;
            if (request.SendSms) channels |= NotificationChannels.Sms;

            if (channels == NotificationChannels.None)
            {
                channels = NotificationChannels.InApp | NotificationChannels.Push;
            }

            var targetUserIds = new List<string>();
            if (!string.IsNullOrWhiteSpace(request.TargetUserId) && !string.Equals(request.TargetUserId, "all", StringComparison.OrdinalIgnoreCase))
            {
                targetUserIds.Add(request.TargetUserId.Trim());
            }
            else
            {
                var nowUtc = DateTime.UtcNow;
                var windowStart = nowUtc.AddHours(-18);
                var windowEnd = nowUtc.AddHours(12);

                targetUserIds = await _db.BcpShiftAssignments
                    .AsNoTracking()
                    .Include(a => a.Shift)
                    .Where(a => a.TenantKey == CurrentTenantKey &&
                                !string.IsNullOrWhiteSpace(a.UserId) &&
                                a.Shift != null &&
                                a.Shift.StartsAtUtc >= windowStart &&
                                a.Shift.StartsAtUtc <= windowEnd &&
                                a.Shift.Status != "Cancelled" &&
                                a.Shift.Status != "Completed")
                    .Select(a => a.UserId)
                    .Distinct()
                    .ToListAsync(ct);
            }

            if (targetUserIds.Count == 0)
            {
                return BadRequest(ApiResponse<object>.FailureResponse("No active on-duty staff members found to notify."));
            }

            var users = await _db.Users
                .AsNoTracking()
                .Where(u => targetUserIds.Contains(u.Id))
                .Select(u => new { u.Id, u.FullName, u.Email, u.PhoneNumber })
                .ToListAsync(ct);

            int dispatchedCount = 0;
            if (_notificationDispatcher != null)
            {
                foreach (var u in users)
                {
                    try
                    {
                        await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                        {
                            TargetType = NotificationDispatchTarget.SingleUser,
                            TargetUserId = u.Id,
                            RecipientEmail = u.Email,
                            RecipientName = u.FullName ?? "Staff Member",
                            TenantKey = CurrentTenantKey,
                            Title = request.Title.Trim(),
                            Message = request.Message.Trim(),
                            Category = BcpMessageCategory.General,
                            Severity = NotificationSeverity.Update,
                            Channels = channels,
                            SendEmailCopy = request.SendEmail,
                            Module = "Workforce",
                            Icon = "campaign",
                            ActionUrl = "/workforce/workspace/clock"
                        }, ct);
                        dispatchedCount++;
                    }
                    catch
                    {
                        // Non-blocking per-recipient dispatch
                    }
                }
            }

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                DispatchedCount = dispatchedCount,
                TotalTargets = targetUserIds.Count
            }, $"Notification dispatched to {dispatchedCount} active on-duty staff member(s)."));
        }

        /// <summary>
        /// Approves an attendance timesheet with supervisor sign-off and optional billable hours adjustment.
        /// </summary>
        [HttpPost("timesheets/{id}/approve")]
        [BlockReadOnlyWrites("bcp-staff-rota")]
        [RequireFeaturePermission("Workforce.LiveAttendance", BcpActionRole.FeatureEditor)]
        public async Task<ActionResult<ApiResponse<bool>>> ApproveTimesheet(
            Guid id,
            [FromBody] ApproveTimesheetRequest request,
            CancellationToken ct)
        {
            var attendance = await _db.BcpShiftAttendances
                .FirstOrDefaultAsync(a => a.Id == id && a.TenantKey == CurrentTenantKey, ct);

            if (attendance == null)
            {
                return NotFound(ApiResponse<bool>.FailureResponse("Timesheet attendance record not found.", errorCode: "ERR-2004"));
            }

            attendance.SupervisorApproved = true;
            attendance.SupervisorApprovedBy = CurrentUserName;
            attendance.SupervisorApprovedAtUtc = DateTime.UtcNow;
            attendance.SupervisorNotes = request.SupervisorNotes?.Trim();

            if (request.AdjustedBillableHours.HasValue)
            {
                attendance.BillableHours = Math.Round(request.AdjustedBillableHours.Value, 2);
            }

            attendance.UpdatedUtc = DateTime.UtcNow;
            await _db.SaveChangesAsync(ct);

            // Notify staff member of timesheet approval
            if (_notificationDispatcher != null)
            {
                try
                {
                    var channels = await ResolveStaffNotificationChannelsAsync(attendance.UserId, ct);
                    await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                    {
                        TargetType = NotificationDispatchTarget.SingleUser,
                        TargetUserId = attendance.UserId,
                        TenantKey = CurrentTenantKey,
                        Title = "Timesheet Approved & Signed Off",
                        Message = $"Your timesheet for duty ({attendance.BillableHours} billable hours) has been approved by {CurrentUserName} and signed off for payroll.",
                        Category = BcpMessageCategory.General,
                        Severity = NotificationSeverity.Success,
                        Channels = channels,
                        Module = "Workforce",
                        Icon = "verified",
                        ActionUrl = "/workforce/workspace/timesheets"
                    }, ct);
                }
                catch
                {
                    // Non-blocking notification dispatch
                }
            }

            return Ok(ApiResponse<bool>.SuccessResponse(true, "Timesheet approved and signed off for payroll."));
        }

        /// <summary>
        /// Retrieves all duty attendance timesheets across the tenant workspace for supervisor approval and payroll sign-off.
        /// </summary>
        [HttpGet("timesheets")]
        [RequireFeaturePermission("Workforce.LiveAttendance", BcpActionRole.ReadOnly)]
        public async Task<ActionResult<ApiResponse<List<object>>>> GetSupervisorTimesheets(
            [FromQuery] string? status,
            CancellationToken ct)
        {
            var query = _db.BcpShiftAttendances
                .AsNoTracking()
                .Include(a => a.Shift)
                .ThenInclude(s => s!.ClientSite)
                .Where(a => a.TenantKey == CurrentTenantKey);

            if (status == "pending")
            {
                query = query.Where(a => !a.SupervisorApproved);
            }
            else if (status == "approved")
            {
                query = query.Where(a => a.SupervisorApproved);
            }

            var userIds = await query.Select(a => a.UserId).Distinct().ToListAsync(ct);
            var users = await _db.Users
                .AsNoTracking()
                .Where(u => userIds.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, u => u.FullName, ct);

            var items = await query
                .OrderByDescending(a => a.ClockInUtc ?? a.CreatedUtc)
                .Take(100)
                .Select(a => new
                {
                    a.Id,
                    a.ShiftId,
                    ShiftCode = a.Shift != null ? a.Shift.ShiftCode : "Unknown",
                    PostName = a.Shift != null ? (a.Shift.Assignments.Where(asgn => asgn.UserId == a.UserId).Select(asgn => asgn.DutyPosition).FirstOrDefault() ?? a.Shift.JobRoleTitle ?? "Duty") : "Duty",
                    SiteName = a.Shift != null && a.Shift.ClientSite != null ? a.Shift.ClientSite.SiteName : "Site",
                    a.UserId,
                    a.ClockInUtc,
                    a.ClockOutUtc,
                    a.ActualDurationHours,
                    a.BillableHours,
                    a.OvertimeHours,
                    a.IsClockInGeofenceVerified,
                    a.IsFlagged,
                    a.FlagReason,
                    a.SupervisorApproved,
                    a.SupervisorApprovedBy,
                    a.SupervisorApprovedAtUtc,
                    a.SupervisorNotes,
                    a.CreatedUtc
                })
                .ToListAsync(ct);

            var result = items.Select(i => (object)new
            {
                i.Id,
                i.ShiftId,
                i.ShiftCode,
                i.PostName,
                i.SiteName,
                i.UserId,
                OfficerName = users.TryGetValue(i.UserId, out var name) ? name : "Staff Officer",
                i.ClockInUtc,
                i.ClockOutUtc,
                i.ActualDurationHours,
                i.BillableHours,
                i.OvertimeHours,
                i.IsClockInGeofenceVerified,
                i.IsFlagged,
                i.FlagReason,
                i.SupervisorApproved,
                i.SupervisorApprovedBy,
                i.SupervisorApprovedAtUtc,
                i.SupervisorNotes,
                i.CreatedUtc
            }).ToList();

            return Ok(ApiResponse<List<object>>.SuccessResponse(result, "Supervisor timesheets retrieved."));
        }

        // =========================================================================
        // 4. HARDWARE GATEKEEPER INTEGRATION (bcp-workspace Handshake)
        // =========================================================================

        /// <summary>
        /// Validates whether the signed-in user is scheduled and actively clocked in to unlock a designated workstation/laptop.
        /// Handshake rule used by the Desktop Application to prevent unauthorized station access.
        /// </summary>
        [HttpGet("validate-station-access")]
        [AllowMemberAccess]
        public async Task<ActionResult<ApiResponse<StationAccessValidationDto>>> ValidateStationAccess(
            [FromQuery] Guid stationId,
            CancellationToken ct)
        {
            var nowUtc = DateTime.UtcNow;

            // Find shifts requiring this station scheduled around current time (+/- 1 hour buffer)
            var activeShift = await _db.BcpShifts
                .Include(s => s.AttendanceRecord)
                .Include(s => s.Assignments)
                .Where(s => s.TenantKey == CurrentTenantKey &&
                            s.RequiredWorkspaceStationId == stationId &&
                            s.Assignments.Any(a => a.UserId == CurrentUserId) &&
                            s.StartsAtUtc <= nowUtc.AddMinutes(30) &&
                            s.EndsAtUtc >= nowUtc.AddMinutes(-30))
                .FirstOrDefaultAsync(ct);

            if (activeShift == null)
            {
                return Ok(ApiResponse<StationAccessValidationDto>.SuccessResponse(new StationAccessValidationDto
                {
                    IsAuthorized = false,
                    RequiresClockIn = false,
                    Message = "No scheduled shift found for this officer on this workstation."
                }, "Validation completed."));
            }

            // Check if actively clocked in
            bool isClockedIn = activeShift.AttendanceRecord != null &&
                               activeShift.AttendanceRecord.ClockInUtc.HasValue &&
                               !activeShift.AttendanceRecord.ClockOutUtc.HasValue;

            if (!isClockedIn)
            {
                return Ok(ApiResponse<StationAccessValidationDto>.SuccessResponse(new StationAccessValidationDto
                {
                    IsAuthorized = false,
                    RequiresClockIn = true,
                    ShiftId = activeShift.Id,
                    ShiftCode = activeShift.ShiftCode,
                    Message = $"Shift {activeShift.ShiftCode} starts at {activeShift.StartsAtUtc:HH:mm}. Please clock in on mobile to unlock this workstation."
                }, "Validation completed."));
            }

            return Ok(ApiResponse<StationAccessValidationDto>.SuccessResponse(new StationAccessValidationDto
            {
                IsAuthorized = true,
                RequiresClockIn = false,
                ShiftId = activeShift.Id,
                ShiftCode = activeShift.ShiftCode,
                Message = "Workstation unlocked. Active shift verified."
            }, "Workstation access granted."));
        }

        // =========================================================================
        // 5. SHIFT HISTORY (PER-STAFF) & ADMIN SHIFT APPROVAL WORKFLOW
        // =========================================================================

        /// <summary>
        /// Returns per-staff shift history rows across the tenant for the requested date range,
        /// including worked hours, extra minutes, total hours, admin-approved hours, approval status,
        /// geofence verification, handover/adjustment reasons, and calculated payroll cost.
        /// </summary>
        /// <param name="from">Optional UTC start date filter (inclusive).</param>
        /// <param name="to">Optional UTC end date filter (inclusive).</param>
        /// <param name="userId">Optional staff user ID filter.</param>
        /// <param name="siteId">Optional client site ID filter.</param>
        /// <param name="approvalStatus">Optional admin status filter (<c>All</c>, <c>Pending</c>, <c>Approved</c>, <c>Denied</c>).</param>
        /// <param name="ct">Cancellation token.</param>
        /// <returns>List of per-staff shift history records.</returns>
        [HttpGet("shift-history")]
        [RequireFeaturePermission("Workforce.LiveAttendance", BcpActionRole.ReadOnly)]
        public async Task<ActionResult<ApiResponse<List<ShiftHistoryRecordDto>>>> GetShiftHistory(
            [FromQuery] DateTime? from,
            [FromQuery] DateTime? to,
            [FromQuery] string? userId,
            [FromQuery] Guid? siteId,
            [FromQuery] string? approvalStatus,
            CancellationToken ct)
        {
            var rows = await QueryShiftHistoryRowsAsync(from, to, userId, siteId, approvalStatus, ct);
            return Ok(ApiResponse<List<ShiftHistoryRecordDto>>.SuccessResponse(rows, $"Retrieved {rows.Count} shift history record(s)."));
        }

        /// <summary>
        /// Returns the authenticated staff member's own shift history and timesheet records
        /// for the requested date range, including admin approval status, adjusted hours, and reasons.
        /// </summary>
        /// <param name="from">Optional UTC start date filter (inclusive).</param>
        /// <param name="to">Optional UTC end date filter (inclusive).</param>
        /// <param name="approvalStatus">Optional admin status filter.</param>
        /// <param name="ct">Cancellation token.</param>
        /// <returns>List of shift history records belonging to the signed-in user.</returns>
        [HttpGet("my-shift-history")]
        [AllowMemberAccess]
        public async Task<ActionResult<ApiResponse<List<ShiftHistoryRecordDto>>>> GetMyShiftHistory(
            [FromQuery] DateTime? from,
            [FromQuery] DateTime? to,
            [FromQuery] string? approvalStatus,
            CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(CurrentUserId))
            {
                return Unauthorized(ApiResponse<List<ShiftHistoryRecordDto>>.FailureResponse("Authentication required."));
            }

            var rows = await QueryShiftHistoryRowsAsync(from, to, CurrentUserId, null, approvalStatus, ct);
            return Ok(ApiResponse<List<ShiftHistoryRecordDto>>.SuccessResponse(rows, $"Retrieved {rows.Count} shift history record(s)."));
        }

        /// <summary>
        /// Allows an administrator or supervisor to approve or deny any worked shift and optionally
        /// override the approved work hours with an audit reason. When <c>ApprovedHours</c> is omitted,
        /// payable hours automatically default to base worked hours plus extra minutes.
        /// </summary>
        /// <param name="request">Approval decision, optional approved hours override, and reason.</param>
        /// <param name="ct">Cancellation token.</param>
        /// <returns>The updated shift history record summary.</returns>
        [HttpPost("approve-shift")]
        [BlockReadOnlyWrites("bcp-staff-rota")]
        [RequireFeaturePermission("Workforce.LiveAttendance", BcpActionRole.FeatureEditor)]
        public async Task<ActionResult<ApiResponse<ShiftHistoryRecordDto>>> ApproveOrAdjustShift(
            [FromBody] ApproveShiftRequest request,
            CancellationToken ct)
        {
            if (request == null || request.ShiftId == Guid.Empty)
            {
                return BadRequest(ApiResponse<ShiftHistoryRecordDto>.FailureResponse("A valid shift identifier is required."));
            }

            var normalizedDecision = (request.Decision ?? "Approved").Trim();
            if (!string.Equals(normalizedDecision, "Approved", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(normalizedDecision, "Denied", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(normalizedDecision, "Pending", StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest(ApiResponse<ShiftHistoryRecordDto>.FailureResponse("Decision must be Approved, Denied, or Pending."));
            }

            // Canonicalize casing
            normalizedDecision = char.ToUpperInvariant(normalizedDecision[0]) + normalizedDecision.Substring(1).ToLowerInvariant();

            if (request.ApprovedHours.HasValue && (request.ApprovedHours.Value < 0 || request.ApprovedHours.Value > 72))
            {
                return BadRequest(ApiResponse<ShiftHistoryRecordDto>.FailureResponse("Approved hours must be between 0 and 72."));
            }

            var shift = await _db.BcpShifts
                .Include(s => s.ClientSite)
                .Include(s => s.Assignments)
                .FirstOrDefaultAsync(s => s.Id == request.ShiftId && s.TenantKey == CurrentTenantKey, ct);

            if (shift == null)
            {
                return NotFound(ApiResponse<ShiftHistoryRecordDto>.FailureResponse("Shift record not found."));
            }

            // Load existing attendance defensively (fallback if ApprovalStatus/ApprovedHours migration is pending)
            BcpShiftAttendance? attendance = null;
            bool approvalColumnsPending = false;
            try
            {
                attendance = await _db.BcpShiftAttendances
                    .FirstOrDefaultAsync(a => a.ShiftId == shift.Id && a.TenantKey == CurrentTenantKey, ct);
            }
            catch
            {
                approvalColumnsPending = true;
                var existingId = await _db.BcpShiftAttendances
                    .Where(a => a.ShiftId == shift.Id && a.TenantKey == CurrentTenantKey)
                    .Select(a => (Guid?)a.Id)
                    .FirstOrDefaultAsync(ct);

                if (existingId.HasValue)
                {
                    attendance = new BcpShiftAttendance
                    {
                        Id = existingId.Value,
                        TenantKey = CurrentTenantKey,
                        ShiftId = shift.Id
                    };
                    _db.BcpShiftAttendances.Attach(attendance);
                }
            }

            var targetUserId = !string.IsNullOrWhiteSpace(request.UserId)
                ? request.UserId
                : shift.Assignments.FirstOrDefault()?.UserId ?? attendance?.UserId ?? CurrentUserId ?? string.Empty;

            var assignment = shift.Assignments.FirstOrDefault(a => a.UserId == targetUserId) ?? shift.Assignments.FirstOrDefault();
            int extraMins = assignment != null &&
                            assignment.ExtraMinutesRequested > 0 &&
                            !string.Equals(assignment.ExtraMinutesStatus, "Declined", StringComparison.OrdinalIgnoreCase)
                ? assignment.ExtraMinutesRequested
                : 0;
            decimal extraHours = Math.Round(extraMins / 60m, 2);

            if (attendance == null)
            {
                // Create an attendance record so an admin can approve/adjust any shift even without a clock-in ping
                var baseHrs = shift.PlannedDurationHours;
                attendance = new BcpShiftAttendance
                {
                    TenantKey = CurrentTenantKey,
                    ShiftId = shift.Id,
                    UserId = targetUserId,
                    ActualDurationHours = baseHrs,
                    BillableHours = baseHrs + extraHours,
                    CreatedUtc = DateTime.UtcNow,
                    UpdatedUtc = DateTime.UtcNow
                };
                _db.BcpShiftAttendances.Add(attendance);
            }

            var workedBase = attendance.ActualDurationHours ?? (shift.Status == "Completed" ? shift.PlannedDurationHours : 0m);
            var totalWorked = Math.Round(workedBase + extraHours, 2);

            // If no override is supplied and decision is Approved, clear ApprovedHours so it uses Worked + Extra automatically
            decimal? finalApprovedHours = null;
            if (normalizedDecision == "Denied")
            {
                finalApprovedHours = 0m;
            }
            else if (request.ApprovedHours.HasValue && Math.Abs(request.ApprovedHours.Value - totalWorked) >= 0.01m)
            {
                finalApprovedHours = Math.Round(request.ApprovedHours.Value, 2);
            }

            attendance.SupervisorApproved = normalizedDecision == "Approved";
            attendance.SupervisorApprovedBy = CurrentUserName;
            attendance.SupervisorApprovedAtUtc = DateTime.UtcNow;
            attendance.SupervisorNotes = string.IsNullOrWhiteSpace(request.SupervisorNotes) ? null : request.SupervisorNotes.Trim();
            attendance.BillableHours = normalizedDecision == "Denied" ? 0m : (finalApprovedHours ?? totalWorked);
            attendance.UpdatedUtc = DateTime.UtcNow;

            if (!approvalColumnsPending)
            {
                attendance.ApprovalStatus = normalizedDecision;
                attendance.ApprovedHours = finalApprovedHours;
            }

            try
            {
                await _db.SaveChangesAsync(ct);
            }
            catch
            {
                // Defensive pending-migration fallback: detach new columns so SupervisorApproved/BillableHours/Notes still save
                var entry = _db.Entry(attendance);
                if (entry.State == EntityState.Modified)
                {
                    entry.Property(nameof(BcpShiftAttendance.ApprovalStatus)).IsModified = false;
                    entry.Property(nameof(BcpShiftAttendance.ApprovedHours)).IsModified = false;
                    await _db.SaveChangesAsync(ct);
                }
                else
                {
                    throw;
                }
            }

            var updatedRows = await QueryShiftHistoryRowsAsync(null, null, targetUserId, null, null, ct, shift.Id);
            var updated = updatedRows.FirstOrDefault();

            return Ok(ApiResponse<ShiftHistoryRecordDto>.SuccessResponse(
                updated!,
                $"Shift {shift.ShiftCode} marked as {normalizedDecision}."));
        }

        /// <summary>
        /// Shared query helper building per-staff shift history DTOs with defensive pending-migration fallback.
        /// </summary>
        private async Task<List<ShiftHistoryRecordDto>> QueryShiftHistoryRowsAsync(
            DateTime? from,
            DateTime? to,
            string? userId,
            Guid? siteId,
            string? approvalStatus,
            CancellationToken ct,
            Guid? specificShiftId = null)
        {
            var shiftsQuery = _db.BcpShifts
                .AsNoTracking()
                .Include(s => s.ClientSite)
                .Include(s => s.Assignments)
                .Where(s => s.TenantKey == CurrentTenantKey);

            if (specificShiftId.HasValue)
            {
                shiftsQuery = shiftsQuery.Where(s => s.Id == specificShiftId.Value);
            }
            else
            {
                if (from.HasValue)
                {
                    var fromUtc = DateTime.SpecifyKind(from.Value, DateTimeKind.Utc);
                    shiftsQuery = shiftsQuery.Where(s => s.StartsAtUtc >= fromUtc);
                }
                if (to.HasValue)
                {
                    var toUtc = DateTime.SpecifyKind(to.Value, DateTimeKind.Utc);
                    shiftsQuery = shiftsQuery.Where(s => s.StartsAtUtc <= toUtc);
                }
                if (siteId.HasValue)
                {
                    shiftsQuery = shiftsQuery.Where(s => s.ClientSiteId == siteId.Value);
                }
                if (!string.IsNullOrWhiteSpace(userId))
                {
                    shiftsQuery = shiftsQuery.Where(s => s.Assignments.Any(a => a.UserId == userId));
                }
            }

            var shifts = await shiftsQuery
                .OrderByDescending(s => s.StartsAtUtc)
                .ToListAsync(ct);

            if (shifts.Count == 0) return new List<ShiftHistoryRecordDto>();

            var shiftIds = shifts.Select(s => s.Id).ToList();

            // Load attendance records defensively in case ApprovalStatus/ApprovedHours columns are pending migration
            Dictionary<Guid, AttendanceSnapshot> attendanceLookup;
            try
            {
                var attRows = await _db.BcpShiftAttendances
                    .AsNoTracking()
                    .Where(a => a.TenantKey == CurrentTenantKey && shiftIds.Contains(a.ShiftId))
                    .Select(a => new AttendanceSnapshot
                    {
                        Id = a.Id,
                        ShiftId = a.ShiftId,
                        UserId = a.UserId,
                        ClockInUtc = a.ClockInUtc,
                        ClockOutUtc = a.ClockOutUtc,
                        ClockInMethod = a.ClockInMethod,
                        ClockOutMethod = a.ClockOutMethod,
                        IsClockInGeofenceVerified = a.IsClockInGeofenceVerified,
                        ClockInDistanceFromSiteMeters = a.ClockInDistanceFromSiteMeters,
                        ActualDurationHours = a.ActualDurationHours,
                        BillableHours = a.BillableHours,
                        SupervisorApproved = a.SupervisorApproved,
                        ApprovalStatus = a.ApprovalStatus,
                        ApprovedHours = a.ApprovedHours,
                        SupervisorApprovedBy = a.SupervisorApprovedBy,
                        SupervisorApprovedAtUtc = a.SupervisorApprovedAtUtc,
                        SupervisorNotes = a.SupervisorNotes
                    })
                    .ToListAsync(ct);
                attendanceLookup = attRows.GroupBy(a => a.ShiftId).ToDictionary(g => g.Key, g => g.First());
            }
            catch
            {
                var attRows = await _db.BcpShiftAttendances
                    .AsNoTracking()
                    .Where(a => a.TenantKey == CurrentTenantKey && shiftIds.Contains(a.ShiftId))
                    .Select(a => new AttendanceSnapshot
                    {
                        Id = a.Id,
                        ShiftId = a.ShiftId,
                        UserId = a.UserId,
                        ClockInUtc = a.ClockInUtc,
                        ClockOutUtc = a.ClockOutUtc,
                        ClockInMethod = a.ClockInMethod,
                        ClockOutMethod = a.ClockOutMethod,
                        IsClockInGeofenceVerified = a.IsClockInGeofenceVerified,
                        ClockInDistanceFromSiteMeters = a.ClockInDistanceFromSiteMeters,
                        ActualDurationHours = a.ActualDurationHours,
                        BillableHours = a.BillableHours,
                        SupervisorApproved = a.SupervisorApproved,
                        ApprovalStatus = null,
                        ApprovedHours = null,
                        SupervisorApprovedBy = a.SupervisorApprovedBy,
                        SupervisorApprovedAtUtc = a.SupervisorApprovedAtUtc,
                        SupervisorNotes = a.SupervisorNotes
                    })
                    .ToListAsync(ct);
                attendanceLookup = attRows.GroupBy(a => a.ShiftId).ToDictionary(g => g.Key, g => g.First());
            }

            // Resolve staff member IDs & display names
            var allUserIds = shifts
                .SelectMany(s => s.Assignments.Select(a => a.UserId))
                .Concat(attendanceLookup.Values.Select(a => a.UserId))
                .Where(u => !string.IsNullOrWhiteSpace(u))
                .Distinct()
                .ToList();

            var users = await _db.Users
                .IgnoreQueryFilters()
                .AsNoTracking()
                .Where(u => allUserIds.Contains(u.Id))
                .Select(u => new { u.Id, u.FirstName, u.LastName, u.MemberId, u.Email })
                .ToListAsync(ct);
            var userLookup = users.ToDictionary(u => u.Id);

            var results = new List<ShiftHistoryRecordDto>();

            foreach (var shift in shifts)
            {
                attendanceLookup.TryGetValue(shift.Id, out var att);

                // Build one row per assigned staff member (or fallback to attendance user if unassigned)
                var assignments = shift.Assignments != null && shift.Assignments.Count > 0
                    ? shift.Assignments.Where(a => string.IsNullOrWhiteSpace(userId) || a.UserId == userId).ToList()
                    : new List<BcpShiftAssignment>();

                if (assignments.Count > 0)
                {
                    foreach (var asgn in assignments)
                    {
                        results.Add(BuildHistoryDto(shift, asgn, att, userLookup));
                    }
                }
                else if (att != null && (string.IsNullOrWhiteSpace(userId) || att.UserId == userId))
                {
                    results.Add(BuildHistoryDto(shift, null, att, userLookup));
                }
            }

            if (!string.IsNullOrWhiteSpace(approvalStatus) &&
                !string.Equals(approvalStatus, "All", StringComparison.OrdinalIgnoreCase))
            {
                results = results
                    .Where(r => string.Equals(r.ApprovalStatus, approvalStatus, StringComparison.OrdinalIgnoreCase))
                    .ToList();
            }

            return results;
        }

        private static ShiftHistoryRecordDto BuildHistoryDto<TUser>(
            BcpShift shift,
            BcpShiftAssignment? asgn,
            AttendanceSnapshot? att,
            Dictionary<string, TUser> userLookup) where TUser : class
        {
            var uid = asgn?.UserId ?? att?.UserId ?? string.Empty;
            string staffName = asgn?.StaffFullName ?? "Unassigned";
            string staffMemberId = string.Empty;

            if (!string.IsNullOrWhiteSpace(uid) && userLookup.TryGetValue(uid, out var uObj))
            {
                dynamic u = uObj;
                var full = $"{u.FirstName} {u.LastName}".Trim();
                if (!string.IsNullOrWhiteSpace(full)) staffName = full;
                staffMemberId = u.MemberId ?? string.Empty;
            }

            var hasClockIn = att?.ClockInUtc.HasValue == true;
            var hasClockOut = att?.ClockOutUtc.HasValue == true;

            // Compute worked hours (base shift hours from attendance or planned duration when completed)
            decimal workedHours = att?.ActualDurationHours
                ?? (shift.Status == "Completed" ? shift.PlannedDurationHours : 0m);
            workedHours = Math.Round(Math.Max(0m, workedHours), 2);

            int extraMins = asgn != null &&
                            asgn.ExtraMinutesRequested > 0 &&
                            !string.Equals(asgn.ExtraMinutesStatus, "Declined", StringComparison.OrdinalIgnoreCase)
                ? asgn.ExtraMinutesRequested
                : 0;
            decimal extraHours = Math.Round(extraMins / 60m, 2);
            decimal totalWorkedHours = Math.Round(workedHours + extraHours, 2);

            // Resolve canonical admin approval status
            string status = !string.IsNullOrWhiteSpace(att?.ApprovalStatus)
                ? att!.ApprovalStatus!
                : (att?.SupervisorApproved == true ? "Approved" : "Pending");

            decimal? approvedHoursOverride = att?.ApprovedHours;
            decimal effectiveHours = string.Equals(status, "Denied", StringComparison.OrdinalIgnoreCase)
                ? 0m
                : (approvedHoursOverride ?? totalWorkedHours);
            effectiveHours = Math.Round(Math.Max(0m, effectiveHours), 2);

            bool isAdjusted = string.Equals(status, "Denied", StringComparison.OrdinalIgnoreCase) ||
                              (approvedHoursOverride.HasValue && Math.Abs(approvedHoursOverride.Value - totalWorkedHours) >= 0.01m);

            decimal rate = asgn?.HourlyPayRateOverride ?? shift.HourlyPayRate ?? 0m;
            decimal fine = shift.FineAttached ? (shift.FineAmount ?? 0m) : 0m;
            decimal gross = Math.Round(effectiveHours * rate, 2);
            decimal net = Math.Max(0m, Math.Round(gross - fine, 2));

            return new ShiftHistoryRecordDto
            {
                ShiftId = shift.Id,
                ShiftCode = shift.ShiftCode,
                AssignmentId = asgn?.Id,
                AttendanceId = att?.Id,
                UserId = uid,
                StaffFullName = staffName,
                StaffMemberId = staffMemberId,
                ClientSiteId = shift.ClientSiteId,
                SiteName = shift.ClientSite?.SiteName ?? "Assigned Site",
                JobRoleTitle = !string.IsNullOrWhiteSpace(asgn?.DutyPosition)
                    ? asgn.DutyPosition
                    : (!string.IsNullOrWhiteSpace(shift.JobRoleTitle) ? shift.JobRoleTitle : "General Assignment"),
                StartsAtUtc = shift.StartsAtUtc,
                EndsAtUtc = shift.EndsAtUtc,
                PlannedDurationHours = shift.PlannedDurationHours,
                ShiftStatus = shift.Status,
                IsClockedIn = hasClockIn && !hasClockOut,
                IsClockedOut = hasClockOut,
                ClockInUtc = att?.ClockInUtc,
                ClockOutUtc = att?.ClockOutUtc,
                ClockInMethod = att?.ClockInMethod,
                ClockOutMethod = att?.ClockOutMethod,
                IsClockInGeofenceVerified = att?.IsClockInGeofenceVerified ?? false,
                ClockInDistanceMeters = att?.ClockInDistanceFromSiteMeters,
                WorkedHours = workedHours,
                ExtraMinutes = extraMins,
                ExtraMinutesHours = extraHours,
                ExtraMinutesNote = asgn?.ExtraMinutesNote,
                ExtraMinutesStatus = asgn?.ExtraMinutesStatus,
                TotalWorkedHours = totalWorkedHours,
                ApprovedHours = approvedHoursOverride,
                EffectivePayableHours = effectiveHours,
                IsHoursAdjusted = isAdjusted,
                ApprovalStatus = status,
                SupervisorApproved = string.Equals(status, "Approved", StringComparison.OrdinalIgnoreCase),
                SupervisorApprovedBy = att?.SupervisorApprovedBy,
                SupervisorApprovedAtUtc = att?.SupervisorApprovedAtUtc,
                SupervisorNotes = att?.SupervisorNotes,
                ReportContent = shift.ReportContent,
                ReportSubmissionUtc = shift.ReportSubmissionUtc,
                HourlyPayRate = rate,
                FineAttached = shift.FineAttached,
                FineAmount = fine,
                FineReason = shift.FineReason,
                GrossAmount = gross,
                NetAmount = net
            };
        }

        private sealed class AttendanceSnapshot
        {
            public Guid Id { get; set; }
            public Guid ShiftId { get; set; }
            public string UserId { get; set; } = string.Empty;
            public DateTime? ClockInUtc { get; set; }
            public DateTime? ClockOutUtc { get; set; }
            public string? ClockInMethod { get; set; }
            public string? ClockOutMethod { get; set; }
            public bool IsClockInGeofenceVerified { get; set; }
            public double? ClockInDistanceFromSiteMeters { get; set; }
            public decimal? ActualDurationHours { get; set; }
            public decimal? BillableHours { get; set; }
            public bool SupervisorApproved { get; set; }
            public string? ApprovalStatus { get; set; }
            public decimal? ApprovedHours { get; set; }
            public string? SupervisorApprovedBy { get; set; }
            public DateTime? SupervisorApprovedAtUtc { get; set; }
            public string? SupervisorNotes { get; set; }
        }

        // =========================================================================
        // HELPER UTILITIES: Haversine Formula
        // =========================================================================

        private static double CalculateHaversineDistanceMeters(double lat1, double lon1, double lat2, double lon2)
        {
            const double earthRadiusMeters = 6371000;
            double dLat = ToRadians(lat2 - lat1);
            double dLon = ToRadians(lon2 - lon1);

            double a = Math.Sin(dLat / 2) * Math.Sin(dLat / 2) +
                       Math.Cos(ToRadians(lat1)) * Math.Cos(ToRadians(lat2)) *
                       Math.Sin(dLon / 2) * Math.Sin(dLon / 2);

            double c = 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));
            return earthRadiusMeters * c;
        }

        private static double ToRadians(double degrees) => degrees * Math.PI / 180.0;
    }

    // =========================================================================
    // DTO CONTRACTS
    // =========================================================================

    public class ClockInRequest
    {
        public Guid ShiftId { get; set; }
        public double? Latitude { get; set; }
        public double? Longitude { get; set; }
        public double? AccuracyMeters { get; set; }
        public string? Method { get; set; } = "MobileGps";
        public bool BiometricVerified { get; set; }
        public string? BiometricType { get; set; }
        public string? PhotoUrl { get; set; }
        public string? Note { get; set; }
    }

    public class ClockInResultDto
    {
        public Guid AttendanceId { get; set; }
        public DateTime ClockInUtc { get; set; }
        public bool IsGeofenceVerified { get; set; }
        public double DistanceFromSiteMeters { get; set; }
        public bool IsFlagged { get; set; }
        public string? FlagReason { get; set; }
        public bool RequiredStationUnlocked { get; set; }
        public bool BiometricVerified { get; set; }
        public string? PhotoUrl { get; set; }
    }

    public class ClockOutRequest
    {
        public Guid ShiftId { get; set; }
        public double? Latitude { get; set; }
        public double? Longitude { get; set; }
        public double? AccuracyMeters { get; set; }
        public string? Method { get; set; } = "MobileGps";
        public string? PhotoUrl { get; set; }
        public string? Note { get; set; }
    }

    public class ClockOutResultDto
    {
        public Guid AttendanceId { get; set; }
        public DateTime ClockOutUtc { get; set; }
        public decimal TotalDurationHours { get; set; }
        public decimal BillableHours { get; set; }
        public decimal OvertimeHours { get; set; }
    }

    public class WelfareCheckRequest
    {
        public Guid ShiftId { get; set; }
    }

    public class LiveDutyMonitorDto
    {
        public Guid ShiftId { get; set; }
        public string ShiftCode { get; set; } = string.Empty;
        public string SiteName { get; set; } = string.Empty;
        public string PostName { get; set; } = string.Empty;
        public string GuardName { get; set; } = string.Empty;
        public string? GuardId { get; set; }
        public DateTime StartsAtUtc { get; set; }
        public DateTime EndsAtUtc { get; set; }
        public bool IsOvernight { get; set; }
        public string ShiftStatus { get; set; } = "Scheduled";
        public DateTime? ClockInUtc { get; set; }
        public DateTime? ClockOutUtc { get; set; }
        public bool IsGeofenceVerified { get; set; }
        public double? DistanceFromSiteMeters { get; set; }
        public bool IsFlagged { get; set; }
        public string? FlagReason { get; set; }
        public DateTime? LastWelfareCheckAtUtc { get; set; }
        public bool IsMissedClockIn { get; set; }
        public int ExtraMinutesRequested { get; set; }
        public string? ExtraMinutesStatus { get; set; }
        public DateTime EffectiveEndsAtUtc => EndsAtUtc.AddMinutes(ExtraMinutesRequested);
    }

    public class ApproveTimesheetRequest
    {
        public decimal? AdjustedBillableHours { get; set; }
        public string? SupervisorNotes { get; set; }
    }

    public class StationAccessValidationDto
    {
        public bool IsAuthorized { get; set; }
        public bool RequiresClockIn { get; set; }
        public Guid? ShiftId { get; set; }
        public string? ShiftCode { get; set; }
        public string Message { get; set; } = string.Empty;
    }

    public class NotifyActiveStaffRequest
    {
        public string? TargetUserId { get; set; }
        public Guid? ShiftId { get; set; }
        public string Title { get; set; } = string.Empty;
        public string Message { get; set; } = string.Empty;
        public bool SendPush { get; set; } = true;
        public bool SendEmail { get; set; } = true;
        public bool SendWhatsApp { get; set; } = false;
        public bool SendSms { get; set; } = false;
    }

    /// <summary>
    /// Request payload for approving, denying, or overriding approved work hours on any shift record.
    /// </summary>
    public class ApproveShiftRequest
    {
        /// <summary>Target shift identifier.</summary>
        public Guid ShiftId { get; set; }

        /// <summary>Optional staff user identifier for multi-staff shifts.</summary>
        public string? UserId { get; set; }

        /// <summary>Admin decision: <c>Approved</c>, <c>Denied</c>, or <c>Pending</c>.</summary>
        public string Decision { get; set; } = "Approved";

        /// <summary>Optional custom approved work hours. Omit or leave null to accept Worked + Extra automatically.</summary>
        public decimal? ApprovedHours { get; set; }

        /// <summary>Admin audit reason or pay adjustment explanation.</summary>
        public string? SupervisorNotes { get; set; }
    }

    /// <summary>
    /// Per-staff shift history, attendance, approval, and payroll cost record returned to Admin Shift History,
    /// Staff Member Profile, and Staff Workspace Timesheets.
    /// </summary>
    public class ShiftHistoryRecordDto
    {
        public Guid ShiftId { get; set; }
        public string ShiftCode { get; set; } = string.Empty;
        public Guid? AssignmentId { get; set; }
        public Guid? AttendanceId { get; set; }
        public string UserId { get; set; } = string.Empty;
        public string StaffFullName { get; set; } = string.Empty;
        public string StaffMemberId { get; set; } = string.Empty;
        public Guid ClientSiteId { get; set; }
        public string SiteName { get; set; } = string.Empty;
        public string JobRoleTitle { get; set; } = string.Empty;
        public DateTime StartsAtUtc { get; set; }
        public DateTime EndsAtUtc { get; set; }
        public decimal PlannedDurationHours { get; set; }
        public string ShiftStatus { get; set; } = string.Empty;
        public bool IsClockedIn { get; set; }
        public bool IsClockedOut { get; set; }
        public DateTime? ClockInUtc { get; set; }
        public DateTime? ClockOutUtc { get; set; }
        public string? ClockInMethod { get; set; }
        public string? ClockOutMethod { get; set; }
        public bool IsClockInGeofenceVerified { get; set; }
        public double? ClockInDistanceMeters { get; set; }
        public decimal WorkedHours { get; set; }
        public int ExtraMinutes { get; set; }
        public decimal ExtraMinutesHours { get; set; }
        public string? ExtraMinutesNote { get; set; }
        public string? ExtraMinutesStatus { get; set; }
        public decimal TotalWorkedHours { get; set; }
        public decimal? ApprovedHours { get; set; }
        public decimal EffectivePayableHours { get; set; }
        public bool IsHoursAdjusted { get; set; }
        public string ApprovalStatus { get; set; } = "Pending";
        public bool SupervisorApproved { get; set; }
        public string? SupervisorApprovedBy { get; set; }
        public DateTime? SupervisorApprovedAtUtc { get; set; }
        public string? SupervisorNotes { get; set; }
        public string? ReportContent { get; set; }
        public DateTime? ReportSubmissionUtc { get; set; }
        public decimal HourlyPayRate { get; set; }
        public bool FineAttached { get; set; }
        public decimal FineAmount { get; set; }
        public string? FineReason { get; set; }
        public decimal GrossAmount { get; set; }
        public decimal NetAmount { get; set; }
    }
}

