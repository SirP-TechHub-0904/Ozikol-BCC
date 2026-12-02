using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Ozikol_BCC.Api.Models;
using Ozikol_BCC.Application.Commands.UserCommands;
using Ozikol_BCC.Application.Queries.UserQueries;
using Ozikol_BCC.Domain.Models;
using Ozikol_BCC.Persistence.EF.SQL;
using Ozikol_BCC.Application.Common;
using Ozikol_BCC.Application.Services;
using Ozikol_BCC.Application.Interfaces.Services;
using Ozikol_BCC.Application.Hubs;
using Microsoft.AspNetCore.SignalR;
using System.Security.Claims;
using System.Text.Json;
using static Ozikol_BCC.Domain.Enum.Enum;

namespace Ozikol_BCC.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
    [Tags("5. Admin User Management & Directory")]
    public class UsersApiController : ControllerBase
    {
        private readonly IMediator _mediator;
        private readonly DashboardDbContext _dbContext;
        private readonly UserManager<Profile> _userManager;
        private readonly RoleManager<AppRole> _roleManager;
        private readonly IMemberIdGeneratorService _memberIdGenerator;
        private readonly IOtpVerificationService _otpService;
        private readonly ICentralNotificationDispatcher? _notificationDispatcher;
        private readonly IHubContext<NotificationHub>? _hubContext;

        public UsersApiController(
            IMediator mediator,
            DashboardDbContext dbContext,
            UserManager<Profile> userManager,
            RoleManager<AppRole> roleManager,
            IMemberIdGeneratorService memberIdGenerator,
            IOtpVerificationService otpService,
            ICentralNotificationDispatcher? notificationDispatcher = null,
            IHubContext<NotificationHub>? hubContext = null)
        {
            _mediator = mediator;
            _dbContext = dbContext;
            _userManager = userManager;
            _roleManager = roleManager;
            _memberIdGenerator = memberIdGenerator;
            _otpService = otpService;
            _notificationDispatcher = notificationDispatcher;
            _hubContext = hubContext;
        }

        // =========================================================================
        // =========================================================================
        // 1. DASHBOARD & EXECUTIVE ANALYTICS
        // =========================================================================

        /// <summary>
        /// Retrieves real-time executive dashboard statistics for tenant user management.
        /// </summary>
        [HttpGet("dashboard-stats")]
        public async Task<IActionResult> GetDashboardStats()
        {
            var superAdminRole = await _dbContext.Roles.FirstOrDefaultAsync(r => r.Name == "SuperAdmin");
            var superAdminUserIds = superAdminRole != null 
                ? await _dbContext.UserRoles.Where(ur => ur.RoleId == superAdminRole.Id).Select(ur => ur.UserId).ToListAsync() 
                : new List<string>();

            // Organizational internal users query (hiding root SuperAdmin and external Store customers)
            var memberQuery = _dbContext.Users.Where(u => !superAdminUserIds.Contains(u.Id) && u.UserType != BcpUserType.Customer);

            var totalMembers = await memberQuery.CountAsync();
            var activeMembers = await memberQuery.CountAsync(u => u.UserStatus == UserStatus.Active);
            var suspendedMembers = await memberQuery.CountAsync(u => u.UserStatus == UserStatus.Suspended);
            var maleMembers = await memberQuery.CountAsync(u => u.Gender == GenderStatus.Male);
            var femaleMembers = await memberQuery.CountAsync(u => u.Gender == GenderStatus.Female);
            var suspiciousAccounts = await memberQuery.CountAsync(u => (u.LockoutEnd != null && u.LockoutEnd > DateTimeOffset.UtcNow) || u.AccessFailedCount > 0);
            var totalCategories = await _dbContext.BcpUserCategories.CountAsync();

            var categories = await _dbContext.BcpUserCategories
                .Select(c => new
                {
                    c.Id,
                    c.Name,
                    c.ColorCode,
                    c.Icon,
                    MemberCount = _dbContext.Users.Count(u => u.BcpUserCategoryId == c.Id && !superAdminUserIds.Contains(u.Id))
                })
                .ToListAsync();

            var unassignedCount = await memberQuery.CountAsync(u => u.BcpUserCategoryId == null);

            var recentRegistrations = await memberQuery
                .Include(u => u.BcpUserCategory)
                .OrderByDescending(u => u.JoinDate ?? DateTime.MinValue)
                .Take(5)
                .Select(u => new
                {
                    u.Id,
                    FullName = u.FullName,
                    Email = u.Email,
                    MemberId = u.MemberId,
                    CategoryName = u.BcpUserCategory != null ? u.BcpUserCategory.Name : "Unassigned",
                    CategoryColor = u.BcpUserCategory != null ? u.BcpUserCategory.ColorCode : "#94a3b8",
                    UserStatus = u.UserStatus.ToString(),
                    JoinDate = u.JoinDate
                })
                .ToListAsync();

            var recentLogs = await _dbContext.BcpActivityLogs
                .OrderByDescending(l => l.Date)
                .Take(6)
                .Select(l => new
                {
                    l.Id,
                    l.ActionType,
                    l.Description,
                    l.PerformedByFullName,
                    l.TargetFullName,
                    l.Date
                })
                .ToListAsync();

            // 6-Month Registration Growth Trend
            var now = DateTime.UtcNow;
            var sixMonthsAgo = new DateTime(now.Year, now.Month, 1).AddMonths(-5);
            var growthLabels = new List<string>();
            var growthCounts = new List<int>();

            for (int i = 0; i < 6; i++)
            {
                var mStart = sixMonthsAgo.AddMonths(i);
                var mEnd = mStart.AddMonths(1);
                var count = await memberQuery.CountAsync(u => u.JoinDate >= mStart && u.JoinDate < mEnd);
                growthLabels.Add(mStart.ToString("MMM yyyy"));
                growthCounts.Add(count);
            }

            // Tenant Subscription Plan & Seat Capacity from MisConfigurationSettings
            var mgmtSetting = await _dbContext.MisConfigurationSettings.FirstOrDefaultAsync();
            var maximumUsers = mgmtSetting?.MaximumUsers ?? 0;
            var isUnlimited = maximumUsers <= 0;
            var planType = isUnlimited ? "Enterprise" : (maximumUsers <= 50 ? "Starter" : (maximumUsers <= 250 ? "Professional" : "Corporate"));
            var remainingSeats = isUnlimited ? -1 : Math.Max(0, maximumUsers - totalMembers);
            var seatUsagePercent = isUnlimited ? 0 : (maximumUsers > 0 ? (int)Math.Min(100, Math.Round(((double)totalMembers / maximumUsers) * 100)) : 0);

            // KPI Performance Intelligence
            var kpiIndicatorsCount = await _dbContext.BcpKpiIndicators.CountAsync();
            var totalScores = await _dbContext.BcpKpiUserScores.CountAsync();
            var avgOrgScore = totalScores > 0 ? Math.Round((double)await _dbContext.BcpKpiUserScores.AverageAsync(s => (double)s.Score), 1) : 0.0;
            var evaluatedMembersCount = await _dbContext.BcpKpiUserScores.Select(s => s.ProfileId).Distinct().CountAsync();

            var topPerformersRaw = await _dbContext.BcpKpiUserScores
                .Where(s => !superAdminUserIds.Contains(s.ProfileId))
                .GroupBy(s => s.ProfileId)
                .Select(g => new
                {
                    ProfileId = g.Key,
                    AvgScore = g.Average(x => (double)x.Score),
                    EvaluationsCount = g.Count(),
                    LatestPeriod = g.OrderByDescending(x => x.Date).Select(x => x.Period).FirstOrDefault()
                })
                .OrderByDescending(x => x.AvgScore)
                .Take(3)
                .ToListAsync();

            var topPerformerIds = topPerformersRaw.Select(t => t.ProfileId).ToList();
            var topProfiles = await _dbContext.Users
                .Include(u => u.BcpUserCategory)
                .Where(u => topPerformerIds.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id);

            var leaderboard = topPerformersRaw.Select((t, index) => new
            {
                rank = index + 1,
                profileId = t.ProfileId,
                fullName = topProfiles.TryGetValue(t.ProfileId, out var p) ? p.FullName : "Member",
                email = topProfiles.TryGetValue(t.ProfileId, out var p2) ? p2.Email : "",
                categoryName = topProfiles.TryGetValue(t.ProfileId, out var p3) && p3.BcpUserCategory != null ? p3.BcpUserCategory.Name : "General",
                avgScore = Math.Round(t.AvgScore, 1),
                latestPeriod = t.LatestPeriod
            }).ToList();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                totalMembers,
                activeMembers,
                suspendedMembers,
                maleMembers,
                femaleMembers,
                suspiciousAccounts,
                totalCategories,
                unassignedCount,
                categories,
                recentRegistrations,
                recentLogs,
                planQuota = new
                {
                    planType,
                    maximumUsers,
                    usedSeats = totalMembers,
                    remainingSeats,
                    seatUsagePercent,
                    isUnlimited
                },
                kpiStats = new
                {
                    indicatorsCount = kpiIndicatorsCount,
                    avgOrgScore,
                    evaluatedMembersCount,
                    totalEvaluations = totalScores,
                    leaderboard,
                    barChart = new
                    {
                        labels = leaderboard.Select(l => l.fullName).ToList(),
                        scores = leaderboard.Select(l => l.avgScore).ToList()
                    }
                },
                growthTrend = new
                {
                    labels = growthLabels,
                    counts = growthCounts
                }
            }, "Dashboard statistics retrieved."));
        }

        // =========================================================================
        // 2. MEMBER DIRECTORY & USER PROFILES
        // =========================================================================

        /// <summary>
        /// Retrieves tenant user directory with rich category, role, and department data.
        /// </summary>
        [HttpGet]
        [ProducesResponseType(typeof(ApiResponse<IEnumerable<UserDto>>), 200)]
        public async Task<IActionResult> GetUsers([FromQuery] string? search, [FromQuery] Guid? categoryId, [FromQuery] string? role, [FromQuery] string? status)
        {
            var users = await _mediator.Send(new GetUserListQuery());
            var query = users.AsEnumerable();

            if (!string.IsNullOrWhiteSpace(search))
            {
                var s = search.Trim().ToLowerInvariant();
                query = query.Where(u =>
                    (u.FullName?.ToLowerInvariant().Contains(s) ?? false) ||
                    (u.Email?.ToLowerInvariant().Contains(s) ?? false) ||
                    (u.MemberId?.ToLowerInvariant().Contains(s) ?? false) ||
                    (u.Designation?.ToLowerInvariant().Contains(s) ?? false) ||
                    (u.CategoryName?.ToLowerInvariant().Contains(s) ?? false) ||
                    (u.PhoneNumber?.Contains(s) ?? false));
            }

            if (categoryId.HasValue && categoryId.Value != Guid.Empty)
            {
                query = query.Where(u => u.BcpUserCategoryId == categoryId.Value);
            }

            if (!string.IsNullOrWhiteSpace(role) && role != "All")
            {
                query = query.Where(u => u.Roles.Contains(role));
            }

            if (!string.IsNullOrWhiteSpace(status) && status != "All")
            {
                if (string.Equals(status, "Suspicious", StringComparison.OrdinalIgnoreCase))
                {
                    query = query.Where(u => u.IsSuspicious);
                }
                else
                {
                    query = query.Where(u => string.Equals(u.UserStatus, status, StringComparison.OrdinalIgnoreCase));
                }
            }

            return Ok(ApiResponse<IEnumerable<UserDto>>.SuccessResponse(query.ToList(), "User directory retrieved successfully."));
        }

        /// <summary>
        /// Retrieves specific user profile by ID.
        /// </summary>
        [HttpGet("{id}")]
        [ProducesResponseType(typeof(ApiResponse<UserDto>), 200)]
        [ProducesResponseType(typeof(ApiResponse<object>), 404)]
        public async Task<IActionResult> GetUserById(string id)
        {
            var user = await _mediator.Send(new GetUserByIdQuery(id));
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("User not found."));
            return Ok(ApiResponse<UserDto>.SuccessResponse(user, "User profile retrieved."));
        }

        /// <summary>
        /// Retrieves complete 360-degree member dossier including category, roles, KPI history, notes, and activity.
        /// </summary>
        [HttpGet("{id}/dossier")]
        public async Task<IActionResult> GetUserDossier(string id)
        {
            var user = await _dbContext.Users
                .Include(u => u.BcpUserCategory)
                .FirstOrDefaultAsync(u => u.Id == id);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("Member not found."));

            var roles = await _userManager.GetRolesAsync(user);

            // KPI Performance Scores
            var kpiScores = await _dbContext.BcpKpiUserScores
                .Include(k => k.BcpKpiIndicator)
                .Where(k => k.ProfileId == id)
                .OrderByDescending(k => k.Date)
                .Select(k => new
                {
                    k.Id,
                    IndicatorTitle = k.BcpKpiIndicator != null ? k.BcpKpiIndicator.Title : "Custom Metric",
                    k.Period,
                    k.Score,
                    MaxScore = k.BcpKpiIndicator != null ? k.BcpKpiIndicator.MaxScore : 100,
                    k.Remarks,
                    RecordedDate = k.Date
                })
                .ToListAsync();

            // Notes with Author Full Name
            var rawNotes = await _dbContext.BcpUserNotes
                .Where(n => n.ProfileId == id)
                .OrderByDescending(n => n.Date)
                .ToListAsync();

            var authorIds = rawNotes.Select(n => n.CreatedBy).Where(c => !string.IsNullOrEmpty(c)).Distinct().ToList();
            var authorProfiles = await _dbContext.Users
                .Where(u => authorIds.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, u => u.FullName);

            var notes = rawNotes.Select(n => new
            {
                n.Id,
                n.Note,
                n.Date,
                AuthorFullName = !string.IsNullOrEmpty(n.CreatedBy) && authorProfiles.TryGetValue(n.CreatedBy, out var name) && !string.IsNullOrWhiteSpace(name) ? name : "Administrator"
            }).ToList();

            // Activity logs
            var logs = await _dbContext.BcpActivityLogs
                .Where(l => l.TargetProfileId == id || l.PerformedByProfileId == id)
                .OrderByDescending(l => l.Date)
                .Take(25)
                .Select(l => new
                {
                    l.Id,
                    l.ActionType,
                    l.Description,
                    l.Date,
                    l.PerformedByFullName,
                    l.IpAddress
                })
                .ToListAsync();

            // Custom Dynamic Onboarding Attributes (excluding internal suffix which is incorporated directly into FullName)
            var customAttributes = new List<object>();
            if (!string.IsNullOrWhiteSpace(user.CustomAttributesJson))
            {
                try
                {
                    var rawDict = JsonSerializer.Deserialize<Dictionary<string, object>>(user.CustomAttributesJson);
                    if (rawDict != null && rawDict.Count > 0)
                    {
                        var fieldDefs = await _dbContext.BcpRegistrationFormFields.AsNoTracking().ToListAsync();
                        foreach (var kvp in rawDict)
                        {
                            // Suffix is attached directly to FullName and should not be displayed as an arbitrary dynamic attribute
                            if (string.Equals(kvp.Key, "suffix", StringComparison.OrdinalIgnoreCase)) continue;

                            var def = fieldDefs.FirstOrDefault(f => f.FieldKey.Equals(kvp.Key, StringComparison.OrdinalIgnoreCase));
                            customAttributes.Add(new
                            {
                                fieldKey = kvp.Key,
                                label = def?.Label ?? kvp.Key,
                                fieldType = def?.FieldType ?? "text",
                                value = kvp.Value?.ToString() ?? string.Empty
                            });
                        }
                    }
                }
                catch
                {
                    // Graceful fallback if JSON fails
                }
            }

            var assignedFeature = await _dbContext.BcpUserFeatureRoles
                .Where(f => f.ProfileId == id && f.IsActive)
                .Select(f => f.FeatureAreaKey)
                .FirstOrDefaultAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                id = user.Id,
                email = user.Email,
                emailConfirmed = user.EmailConfirmed,
                phoneNumber = user.PhoneNumber,
                phoneNumberConfirmed = user.PhoneNumberConfirmed,
                fullName = user.FullName,
                firstName = user.FirstName,
                lastName = user.LastName,
                title = user.Title,
                suffix = user.Suffix,
                memberId = MemberIdGeneratorService.SanitizeMemberId(user.MemberId, "-"),
                gender = user.Gender.ToString(),
                designation = user.Designation ?? "Member",
                avatarUrl = user.AvatarUrl,
                userStatus = user.UserStatus.ToString(),
                mustChangePassword = user.MustChangePassword,
                registrationSource = user.RegistrationSource,
                joinDate = user.JoinDate,
                lastLogin = user.LastLogin,
                bcpUserCategoryId = user.BcpUserCategoryId,
                categoryName = user.BcpUserCategory?.Name,
                categoryColor = user.BcpUserCategory?.ColorCode,
                categoryIcon = user.BcpUserCategory?.Icon,
                roles,
                assignedFeatureArea = assignedFeature ?? "UserManager",
                kpiScores,
                notes,
                logs,
                customAttributes
            }, "Member 360° dossier retrieved."));
        }

        /// <summary>
        /// Generates a 6-digit OTP code for password reset or activation and queues email/SMS.
        /// </summary>
        [HttpPost("{id}/generate-otp")]
        public async Task<IActionResult> GenerateUserOtp(string id)
        {
            var user = await _userManager.FindByIdAsync(id);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("User not found."));

            var otp = Random.Shared.Next(100000, 999999).ToString();
            var expiryTicks = DateTime.UtcNow.AddMinutes(15).Ticks;

            await _userManager.SetAuthenticationTokenAsync(user, "OzikolReset", "PasswordResetOtp", $"{otp}:{expiryTicks}");
            await _userManager.SetAuthenticationTokenAsync(user, "OzikolResetOtp", "ResetOtp", $"{otp}:{expiryTicks}");

            // Resolve tenant brand identity dynamically from MisWebsiteSettings
            var tenantSite = await _dbContext.MisWebsiteSettings.AsNoTracking().FirstOrDefaultAsync();
            var tenantBrand = !string.IsNullOrWhiteSpace(tenantSite?.BrandName)
                ? tenantSite.BrandName.Trim()
                : (!string.IsNullOrWhiteSpace(tenantSite?.CompanyName) ? tenantSite.CompanyName.Trim() : "Workspace");

            // Dispatch OTP + In-App notification via unified CentralNotificationDispatcher
            if (_notificationDispatcher != null)
            {
                var channels = NotificationChannels.InApp;
                if (!string.IsNullOrWhiteSpace(user.Email)) channels |= NotificationChannels.Email;
                if (!string.IsNullOrWhiteSpace(user.PhoneNumber)) channels |= NotificationChannels.Sms;

                await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                {
                    TargetType = NotificationDispatchTarget.SingleUser,
                    TargetUserId = user.Id,
                    RecipientEmail = user.Email,
                    RecipientName = !string.IsNullOrWhiteSpace(user.FirstName) ? user.FirstName : user.FullName,
                    Title = "Password Reset OTP Generated",
                    Message = "A 6-digit password reset OTP was generated for your account.",
                    EmailSubject = "Your Account Activation & Password Reset OTP",
                    EmailHtmlBody = $"<p style='color:#334155; font-size:14px; line-height:1.6; margin-top:0;'>Your 6-digit one-time passcode (OTP) for account activation and password setup is:</p><div style='font-size:32px; font-weight:800; letter-spacing:6px; color:#0050e5; padding:16px 0; text-align:center;'>{otp}</div><p style='color:#64748b; font-size:12px; margin-bottom:0;'>This code is valid for 15 minutes. Enter this code at the reset password screen to activate your account.</p>",
                    SmsMessage = $"Your {tenantBrand} activation OTP code is {otp}. Valid for 15 minutes.",
                    Category = BcpMessageCategory.Security,
                    Priority = BcpMessagePriority.Urgent,
                    Severity = NotificationSeverity.Update,
                    EventType = BcpEventType.PasswordReset,
                    Icon = "pin",
                    Channels = channels,
                    SendEmailCopy = !string.IsNullOrWhiteSpace(user.Email)
                });
            }

            await LogActivityAsync("Generate OTP", $"Generated 6-digit reset OTP for '{user.FullName}'", user.Id, user.FullName);

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                otp,
                expiresInMinutes = 15,
                email = user.Email,
                phone = user.PhoneNumber
            }, "6-Digit OTP generated and queued for delivery."));
        }

        /// <summary>
        /// Applies fintech-grade soft-delete and archival to a member account.
        /// Preserves relational integrity, transaction history, notes, and audit logs while revoking access and marking deleted.
        /// </summary>
        /// <param name="id">The unique identifier of the user to soft-delete.</param>
        /// <returns>Standardized API response confirming soft deletion and archiving.</returns>
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteUser(string id)
        {
            var settings = await _dbContext.MisConfigurationSettings.FirstOrDefaultAsync();
            var isAuthorizedAdmin = User.IsInRole("SuperAdmin") || User.IsInRole("Admin") || User.IsInRole("UserManager") || User.IsInRole("User Manager");

            if (!isAuthorizedAdmin && settings != null && !settings.EnableUserDeletion)
            {
                return StatusCode(403, ApiResponse<object>.FailureResponse("User account deletion is currently disabled in System Security Settings. Enable user deletion in Settings to proceed."));
            }

            // Look up user including soft-deleted check
            var user = await _dbContext.Users.IgnoreQueryFilters().FirstOrDefaultAsync(u => u.Id == id);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("User not found."));

            var currentUserId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            if (user.Id == currentUserId)
            {
                return BadRequest(ApiResponse<object>.FailureResponse("You cannot delete your own active administrator account."));
            }

            if (user.IsDeleted)
            {
                return BadRequest(ApiResponse<object>.FailureResponse("This member account has already been deleted and archived."));
            }

            // Enforce suspend-first requirement (Active accounts MUST be suspended first to prevent accidental deletion of operational members; Suspended or unverified Pending accounts may be deleted)
            if (user.UserStatus == UserStatus.Active)
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Member account must be Suspended before it can be deleted. Please suspend the account first in Administrative Actions."));
            }

            var userName = user.FullName;

            // 1. Revoke active device sessions (mark revoked without destroying login/device audit history)
            var deviceSessions = await _dbContext.UserDeviceSessions.Where(s => s.ProfileId == id && !s.IsRevoked).ToListAsync();
            foreach (var s in deviceSessions)
            {
                s.IsRevoked = true;
                s.RevokedAt = DateTime.UtcNow;
            }

            // 2. Deactivate feature-level roles (mark inactive without breaking permission history)
            var featureRoles = await _dbContext.BcpUserFeatureRoles.Where(r => r.ProfileId == id && r.IsActive).ToListAsync();
            foreach (var r in featureRoles)
            {
                r.IsActive = false;
            }

            var targetUserIds = new List<string> { id };

            var cleanEmailToFree = user.Email?.Trim().ToLowerInvariant();

            // 4. Apply Complete Fintech/GDPR Soft Delete, Anonymization, and Credential Release
            // Note: Administrative notes, KPI scores, shift attendance, and financial records are preserved for regulatory audit integrity.
            user.IsDeleted = true;
            user.DeletedAt = DateTime.UtcNow;
            user.UserStatus = UserStatus.Deleted;
            user.LockoutEnabled = true;
            user.LockoutEnd = DateTimeOffset.MaxValue;
            user.SecurityStamp = Guid.NewGuid().ToString();

            // Completely wipe personal identifiable information (Names, Phone, Registration Form Data)
            user.FirstName = "Deleted";
            user.LastName = "Member";
            user.MiddleName = null;
            user.Title = null;
            user.PhoneNumber = null;
            user.PhoneNumberConfirmed = false;
            user.AvatarUrl = null;
            user.CustomAttributesJson = null;
            user.Designation = "Archived Staff";

            // Completely release unique constraints (UserNameIndex & Email) using the unique user.Id so the original email is immediately freed
            user.UserName = $"deleted_{user.Id}";
            user.NormalizedUserName = $"DELETED_{user.Id}".ToUpperInvariant();
            user.Email = $"deleted_{user.Id}@archived.local";
            user.NormalizedEmail = user.Email.ToUpperInvariant();

            // Defensively clean up any duplicate or orphaned accounts sharing this email (e.g. from previous invitation or seed duplicates)
            if (!string.IsNullOrWhiteSpace(cleanEmailToFree))
            {
                var duplicateAccounts = await _dbContext.Users.IgnoreQueryFilters()
                    .Where(u => u.Id != id && u.Email != null && u.Email.ToLower() == cleanEmailToFree)
                    .ToListAsync();

                foreach (var dup in duplicateAccounts)
                {
                    targetUserIds.Add(dup.Id);
                    dup.IsDeleted = true;
                    dup.DeletedAt = DateTime.UtcNow;
                    dup.UserStatus = UserStatus.Deleted;
                    dup.LockoutEnabled = true;
                    dup.LockoutEnd = DateTimeOffset.MaxValue;
                    dup.SecurityStamp = Guid.NewGuid().ToString();
                    dup.FirstName = "Deleted";
                    dup.LastName = "Member";
                    dup.MiddleName = null;
                    dup.Title = null;
                    dup.PhoneNumber = null;
                    dup.PhoneNumberConfirmed = false;
                    dup.AvatarUrl = null;
                    dup.CustomAttributesJson = null;
                    dup.Designation = "Archived Staff";
                    dup.UserName = $"deleted_{dup.Id}";
                    dup.NormalizedUserName = $"DELETED_{dup.Id}".ToUpperInvariant();
                    dup.Email = $"deleted_{dup.Id}@archived.local";
                    dup.NormalizedEmail = dup.Email.ToUpperInvariant();
                }

                // Invalidate any unredeemed invitations matching this user's email so they are never auto-resurrected
                var pendingInvites = await _dbContext.Invitations
                    .Where(i => i.Email != null && i.Email.ToLower() == cleanEmailToFree && !i.IsUsed)
                    .ToListAsync();
                foreach (var inv in pendingInvites)
                {
                    inv.IsUsed = true;
                }
            }

            // 3. Deactivate all associated Workforce Staff Profiles across all target user IDs (preserves shift/roster transactions)
            var staffProfiles = await _dbContext.BcpShiftStaffProfiles.Where(s => targetUserIds.Contains(s.UserId)).ToListAsync();
            foreach (var sp in staffProfiles)
            {
                sp.IsActive = false;
                sp.UpdatedUtc = DateTime.UtcNow;
            }

            // 4. Automatically revert any upcoming or uncompleted shifts assigned to the deleted user to Open Shifts
            // Operational continuity: departures immediately free upcoming roster slots for active staff to claim or for managers to reassign.
            // Past completed shifts remain assigned to preserve historical labor and tax compliance audit records.
            var uncompletedAssignments = await _dbContext.BcpShiftAssignments
                .Include(a => a.Shift)
                .Where(a => targetUserIds.Contains(a.UserId) && a.Shift != null && a.Shift.Status != "Completed")
                .ToListAsync();

            foreach (var a in uncompletedAssignments)
            {
                _dbContext.BcpShiftAssignments.Remove(a);
                if (a.Shift != null)
                {
                    a.Shift.Status = "Open";
                    a.Shift.UpdatedUtc = DateTime.UtcNow;
                }
            }

            try
            {
                await _dbContext.SaveChangesAsync();
            }
            catch (Exception ex)
            {
                await LogActivityAsync("CRITICAL_DELETE_USER_ERROR", $"[ERROR] Failed to save soft-delete for user '{userName}' ({user.Email}): {ex.Message}", id, userName);
                return StatusCode(500, ApiResponse<object>.FailureResponse("Failed to complete account deletion due to a persistence constraint. Please verify the account state."));
            }

            await LogActivityAsync("CRITICAL_DELETE_USER", $"[CRITICAL] Soft-deleted and archived member account for '{userName}' ({user.Email})", id, userName);
            await NotifyAdministratorsAsync("Member Account Deleted", $"Member account for '{userName}' ({user.Email}) was soft-deleted and archived by administration.", "/users/console/list", NotificationSeverity.Failed, "person_remove");
            return Ok(ApiResponse<object>.SuccessResponse(null, $"Member account for '{userName}' has been securely deleted and archived."));
        }

        /// <summary>
        /// Creates a new user profile with role assignment.
        /// </summary>
        [HttpPost]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> CreateUser([FromBody] CreateUserRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Email))
                return BadRequest(ApiResponse<object>.FailureResponse("Email is required."));

            var cleanEmail = request.Email.Trim().ToLowerInvariant();

            var existing = await _userManager.FindByEmailAsync(cleanEmail);
            if (existing != null)
                return BadRequest(ApiResponse<object>.FailureResponse("A user with this email address already exists."));

            var emailInDb = await _dbContext.Users.AnyAsync(u => u.Email != null && u.Email.ToLower() == cleanEmail);
            if (emailInDb)
                return BadRequest(ApiResponse<object>.FailureResponse("A user with this email address already exists."));

            string? normalizedPhone = null;
            if (!string.IsNullOrWhiteSpace(request.PhoneNumber))
            {
                var trimmedPhone = request.PhoneNumber.Trim();
                normalizedPhone = PhoneNumberNormalizer.Normalize(trimmedPhone);
                var sigDigits = PhoneNumberNormalizer.GetSignificantDigits(trimmedPhone);

                var phoneExists = await _dbContext.Users.AnyAsync(u =>
                    u.PhoneNumber != null &&
                    (u.PhoneNumber == trimmedPhone ||
                     u.PhoneNumber == normalizedPhone ||
                     (sigDigits.Length >= 8 && u.PhoneNumber.EndsWith(sigDigits))));

                if (phoneExists)
                    return BadRequest(ApiResponse<object>.FailureResponse($"A member with phone number '{trimmedPhone}' is already registered."));
            }

            string? catName = null;
            if (request.BcpUserCategoryId.HasValue)
            {
                var cat = await _dbContext.BcpUserCategories.FirstOrDefaultAsync(c => c.Id == request.BcpUserCategoryId.Value);
                catName = cat?.Name;
            }

            var generatedMemberId = await _memberIdGenerator.GenerateMemberIdAsync(request.FirstName, request.LastName, catName);

            var mustChangePassword = request.MustChangePassword ?? true;
            var newUser = new Profile
            {
                Id = Guid.NewGuid().ToString(),
                UserName = request.Email.Trim(),
                Email = request.Email.Trim(),
                FirstName = request.FirstName?.Trim(),
                LastName = request.LastName?.Trim(),
                Title = request.Title?.Trim(),
                Gender = request.Gender ?? GenderStatus.Male,
                PhoneNumber = normalizedPhone ?? request.PhoneNumber?.Trim(),
                MemberId = generatedMemberId,
                Designation = request.Designation?.Trim() ?? "Member",
                BcpUserCategoryId = request.BcpUserCategoryId,
                BcpUserGroupId = request.UserGroupId,
                UserStatus = UserStatus.Active,
                JoinDate = request.JoinDate ?? DateTime.UtcNow,
                EmailConfirmed = false, // Email confirmation required according to policy
                PhoneNumberConfirmed = false,
                MustChangePassword = mustChangePassword,
                RegistrationSource = "Admin",
                CustomAttributesJson = !string.IsNullOrWhiteSpace(request.Suffix)
                    ? JsonSerializer.Serialize(new { suffix = request.Suffix.Trim() })
                    : null
            };

            // Prevent assigning SuperAdmin to any user account
            var roleToAssign = !string.IsNullOrWhiteSpace(request.Role) ? request.Role : "Member";
            if (string.Equals(roleToAssign, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("The SuperAdmin role is strictly reserved for the root workspace account and cannot be assigned to members."));
            }

            var isPasswordless = request.CreateWithoutPassword || string.IsNullOrWhiteSpace(request.Password);
            var password = isPasswordless ? $"Tmp_{Guid.NewGuid():N}!1A" : request.Password;
            var result = await _userManager.CreateAsync(newUser, password);
            if (!result.Succeeded)
                return BadRequest(ApiResponse<object>.FailureResponse(string.Join(", ", result.Errors.Select(e => e.Description))));

            // Assign role (and always ensure baseline Member role)
            if (await _roleManager.RoleExistsAsync(roleToAssign))
            {
                await _userManager.AddToRoleAsync(newUser, roleToAssign);
            }
            if (!string.Equals(roleToAssign, "Member", StringComparison.OrdinalIgnoreCase) &&
                await _roleManager.RoleExistsAsync("Member") &&
                !await _userManager.IsInRoleAsync(newUser, "Member"))
            {
                await _userManager.AddToRoleAsync(newUser, "Member");
            }

            // Sync User Group permissions blueprint if group assigned
            try
            {
                var assignedGroupId = request.UserGroupId;
                if (!assignedGroupId.HasValue)
                {
                    var defaultGroup = await _dbContext.BcpUserGroups.AsNoTracking().FirstOrDefaultAsync(g => g.IsDefault);
                    if (defaultGroup != null)
                    {
                        assignedGroupId = defaultGroup.Id;
                        newUser.BcpUserGroupId = defaultGroup.Id;
                        await _dbContext.SaveChangesAsync();
                    }
                }

                if (assignedGroupId.HasValue)
                {
                    var groupWithPerms = await _dbContext.BcpUserGroups
                        .Include(g => g.Permissions)
                        .FirstOrDefaultAsync(g => g.Id == assignedGroupId.Value);

                    if (groupWithPerms != null && groupWithPerms.Permissions.Count > 0)
                    {
                        foreach (var perm in groupWithPerms.Permissions)
                        {
                            if (perm.ActionRole != BcpActionRole.None)
                            {
                                _dbContext.BcpUserFeatureRoles.Add(new BcpUserFeatureRole
                                {
                                    Id = Guid.NewGuid(),
                                    ProfileId = newUser.Id,
                                    FeatureAreaKey = perm.FeatureAreaKey,
                                    ActionRole = perm.ActionRole,
                                    IsActive = true,
                                    Date = DateTime.UtcNow
                                });
                            }
                        }
                        await _dbContext.SaveChangesAsync();
                    }
                }
            }
            catch { }

            // Dispatch Welcome & Activation Email via unified CentralNotificationDispatcher
            try
            {
                if (_notificationDispatcher != null && !string.IsNullOrWhiteSpace(newUser.Email))
                {
                    var origin = Request.Headers["Origin"].FirstOrDefault() ?? $"{Request.Scheme}://{Request.Host}";

                    if (isPasswordless)
                    {
                        var resetToken = await _userManager.GeneratePasswordResetTokenAsync(newUser);
                        var encodedToken = Uri.EscapeDataString(resetToken);
                        var encodedEmail = Uri.EscapeDataString(newUser.Email);
                        var setPasswordUrl = $"{origin}/auth/reset-password?token={encodedToken}&email={encodedEmail}&isInvite=true";

                        await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                        {
                            TargetType = NotificationDispatchTarget.SingleUser,
                            TargetUserId = newUser.Id,
                            RecipientEmail = newUser.Email,
                            RecipientName = !string.IsNullOrWhiteSpace(newUser.FirstName) ? newUser.FirstName : newUser.FullName,
                            Title = "Welcome to Your Portal - Set Your Account Password",
                            Message = "Your member account has been registered. Please set your password to activate your account.",
                            EmailSubject = "Welcome to Your Portal - Set Your Account Password",
                            EmailHtmlBody = $@"
                                <p style='color:#334155; font-size:14px; line-height:1.6; margin-top:0;'>Your member account has been registered on the portal.</p>
                                <p style='color:#334155; font-size:14px; line-height:1.6;'>To complete your account activation, please click the secure link below to choose your personal password:</p>
                                
                                <div style='background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:16px; margin:18px 0;'>
                                    <div style='margin-bottom:8px;'><span style='font-size:12px; color:#64748b;'>Member ID:</span> <strong style='color:#0f172a;'>{newUser.MemberId}</strong></div>
                                    <div><span style='font-size:12px; color:#64748b;'>Registered Email:</span> <strong style='color:#0f172a;'>{newUser.Email}</strong></div>
                                </div>

                                <div style='text-align:center; margin:26px 0 16px;'>
                                    <a href='{setPasswordUrl}' style='display:inline-block; background:#0050e5; color:#ffffff; font-size:14px; font-weight:700; padding:12px 28px; text-decoration:none; border-radius:8px;'>Activate Account &amp; Set Password</a>
                                </div>

                                <p style='color:#64748b; font-size:12px; line-height:1.5; margin-top:16px;'>If the button above does not work, copy and paste this link into your browser:<br/><a href='{setPasswordUrl}' style='color:#0050e5; word-break:break-all;'>{setPasswordUrl}</a></p>",
                            ActionUrl = setPasswordUrl,
                            Category = BcpMessageCategory.Security,
                            Priority = BcpMessagePriority.Urgent,
                            Severity = NotificationSeverity.Success,
                            EventType = BcpEventType.PasswordReset,
                            Channels = NotificationChannels.Email,
                            SendEmailCopy = true
                        });
                    }
                    else
                    {
                        var loginUrl = $"{origin}/auth/login";

                        await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                        {
                            TargetType = NotificationDispatchTarget.SingleUser,
                            TargetUserId = newUser.Id,
                            RecipientEmail = newUser.Email,
                            RecipientName = !string.IsNullOrWhiteSpace(newUser.FirstName) ? newUser.FirstName : newUser.FullName,
                            Title = "Welcome to Your Portal - Account Credentials",
                            Message = "Your member account has been registered. Check your email for login credentials.",
                            EmailSubject = "Welcome to Your Portal - Account Credentials",
                            EmailHtmlBody = $@"
                                <p style='color:#334155; font-size:14px; line-height:1.6; margin-top:0;'>Your member account has been registered on the portal. Below are your login credentials:</p>
                                
                                <div style='background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:16px; margin:18px 0;'>
                                    <div style='margin-bottom:8px;'><span style='font-size:12px; color:#64748b;'>Member ID:</span> <strong style='color:#0f172a;'>{newUser.MemberId}</strong></div>
                                    <div style='margin-bottom:8px;'><span style='font-size:12px; color:#64748b;'>Email:</span> <strong style='color:#0f172a;'>{newUser.Email}</strong></div>
                                    <div><span style='font-size:12px; color:#64748b;'>Temporary Password:</span> <strong style='color:#0050e5; font-family:monospace; font-size:16px;'>{password}</strong></div>
                                </div>

                                {(mustChangePassword ? @"<div style='background:#eff6ff; border-left:4px solid #0050e5; padding:12px 16px; border-radius:0 8px 8px 0; margin-bottom:20px;'>
                                    <strong style='font-size:13px; color:#0050e5; display:block; margin-bottom:2px;'>Temporary Password Notice:</strong>
                                    <span style='font-size:12.5px; color:#1e40af;'>Upon your first sign-in, you will be prompted to set your personal permanent password.</span>
                                </div>" : "")}

                                <div style='text-align:center; margin:24px 0 8px;'>
                                    <a href='{loginUrl}' style='display:inline-block; background:#0050e5; color:#ffffff; font-size:14px; font-weight:700; padding:12px 28px; text-decoration:none; border-radius:8px;'>Sign In to Your Account</a>
                                </div>",
                            ActionUrl = loginUrl,
                            Category = BcpMessageCategory.Security,
                            Priority = BcpMessagePriority.Urgent,
                            Severity = NotificationSeverity.Success,
                            EventType = BcpEventType.PasswordReset,
                            Channels = NotificationChannels.Email,
                            SendEmailCopy = true
                        });
                    }
                }
            }
            catch
            {
                // Non-fatal email dispatch
            }

            // Log activity
            await LogActivityAsync("Create User", $"Created member account for '{newUser.FullName}' ({newUser.Email}) with Member ID '{newUser.MemberId}' and role '{roleToAssign}'", newUser.Id, newUser.FullName);
            await NotifyAdministratorsAsync("New Member Registered", $"A new member account has been registered for '{newUser.FullName}' ({newUser.Email}) with Member ID '{newUser.MemberId}'.", $"/users/console/detail/{newUser.Id}", NotificationSeverity.Success, "person_add");

            return Ok(ApiResponse<object>.SuccessResponse(new { newUser.Id, newUser.MemberId, newUser.MustChangePassword }, "User account created successfully. Welcome email with credentials dispatched."));
        }

        /// <summary>
        /// Resets a user's password directly from the Admin console with temporary password and email instructions.
        /// </summary>
        [HttpPut("{id}/reset-password")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> AdminResetPassword(string id, [FromBody] AdminResetPasswordRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.NewPassword))
                return BadRequest(ApiResponse<object>.FailureResponse("New temporary password is required."));

            var user = await _userManager.FindByIdAsync(id);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("User not found."));

            // Use standard Identity ResetPasswordAsync
            var resetToken = await _userManager.GeneratePasswordResetTokenAsync(user);
            var resetResult = await _userManager.ResetPasswordAsync(user, resetToken, request.NewPassword);

            if (!resetResult.Succeeded)
            {
                // Fallback to Remove & Add
                await _userManager.RemovePasswordAsync(user);
                var addResult = await _userManager.AddPasswordAsync(user, request.NewPassword);
                if (!addResult.Succeeded)
                {
                    return BadRequest(ApiResponse<object>.FailureResponse(string.Join(", ", addResult.Errors.Select(e => e.Description))));
                }
            }

            user.MustChangePassword = request.MustChangePassword ?? true;
            user.LockoutEnd = null;
            user.AccessFailedCount = 0;
            await _userManager.UpdateAsync(user);
            await _dbContext.SaveChangesAsync();

            // Dispatch Instruction Email with Temporary Password via CentralNotificationDispatcher
            if ((request.SendEmailNotification ?? true) && !string.IsNullOrWhiteSpace(user.Email) && _notificationDispatcher != null)
            {
                try
                {
                    var origin = Request.Headers["Origin"].FirstOrDefault() ?? $"{Request.Scheme}://{Request.Host}";
                    var loginUrl = $"{origin}/login";

                    await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                    {
                        TargetType = NotificationDispatchTarget.SingleUser,
                        TargetUserId = user.Id,
                        RecipientEmail = user.Email.Trim(),
                        RecipientName = !string.IsNullOrWhiteSpace(user.FirstName) ? user.FirstName : user.FullName,
                        Title = "Your Temporary Login Credentials & Password Setup",
                        Message = "An administrator assigned a temporary password to your account.",
                        EmailSubject = "Your Temporary Login Credentials & Password Setup",
                        EmailHtmlBody = $@"
                            <p style='color:#334155; font-size:14px; line-height:1.6; margin-top:0;'>An administrator has assigned a new temporary password for your account:</p>
                            
                            <div style='background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:16px; margin:18px 0; text-align:center;'>
                                <span style='font-size:12px; color:#64748b; text-transform:uppercase; font-weight:700; display:block; margin-bottom:4px;'>Temporary Password</span>
                                <span style='font-family:monospace; font-size:22px; font-weight:800; color:#0050e5; letter-spacing:2px;'>{request.NewPassword}</span>
                            </div>

                            <div style='background:#eff6ff; border-left:4px solid #0050e5; padding:12px 16px; border-radius:0 8px 8px 0; margin-bottom:20px;'>
                                <strong style='font-size:13px; color:#0050e5; display:block; margin-bottom:2px;'>Important Note:</strong>
                                <span style='font-size:12.5px; color:#1e40af;'>This is a temporary password. When you sign in, you will be prompted to set your new permanent password immediately.</span>
                            </div>

                            <div style='text-align:center; margin:24px 0 8px;'>
                                <a href='{loginUrl}' style='display:inline-block; background:#0050e5; color:#ffffff; font-size:14px; font-weight:700; padding:12px 28px; text-decoration:none; border-radius:8px;'>Sign In to Your Account</a>
                            </div>",
                        ActionUrl = loginUrl,
                        Category = BcpMessageCategory.Security,
                        Priority = BcpMessagePriority.Urgent,
                        Severity = NotificationSeverity.Update,
                        EventType = BcpEventType.PasswordReset,
                        Channels = NotificationChannels.Email,
                        SendEmailCopy = true
                    });
                }
                catch
                {
                    // Non-fatal email dispatch
                }
            }

            // Dispatch in-app notification & SignalR real-time broadcast
            await NotifyUserAsync(user.Id, "Temporary Password Assigned", "An administrator assigned a temporary password to your account. You will be prompted to update it upon sign in.", "/users/workspace/overview", NotificationSeverity.Update, "lock_reset");

            await LogActivityAsync("SECURITY_PASSWORD_RESET", $"[SUSPICIOUS] Administrator applied temporary password reset for '{user.FullName}' ({user.Email})", user.Id, user.FullName);
            return Ok(ApiResponse<object>.SuccessResponse(null, "Temporary password applied. Email notification dispatched to member."));
        }

        /// <summary>
        /// Generates a secure ASP.NET Identity tokenized password setup/activation link.
        /// </summary>
        [HttpPost("{id}/generate-reset-link")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> GeneratePasswordResetLink(string id)
        {
            var user = await _userManager.FindByIdAsync(id);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("User not found."));

            var token = await _userManager.GeneratePasswordResetTokenAsync(user);
            var encodedToken = Uri.EscapeDataString(token);
            var encodedEmail = Uri.EscapeDataString(user.Email ?? "");

            var origin = Request.Headers["Origin"].FirstOrDefault() ?? $"{Request.Scheme}://{Request.Host}";
            var resetUrl = $"{origin}/reset-password?token={encodedToken}&email={encodedEmail}";

            await LogActivityAsync("Generate Reset Link", $"Generated password reset token link for '{user.FullName}'", user.Id, user.FullName);

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                userId = user.Id,
                email = user.Email,
                token,
                resetUrl,
                expiresInHours = 24
            }, "Password setup link generated successfully."));
        }

        /// <summary>
        /// Updates profile information for a user (MemberId is immutable).
        /// Captures property-level previous vs new string diffs for the audit log.
        /// </summary>
        [HttpPut("{id}")]
        public async Task<IActionResult> UpdateProfile(string id, [FromBody] UpdateUserProfileRequest request)
        {
            var user = await _dbContext.Users.Include(u => u.BcpUserCategory).FirstOrDefaultAsync(u => u.Id == id);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("User not found."));

            var profileDiffs = new List<string>();

            var trimmedFirst = request.FirstName?.Trim();
            if (trimmedFirst != null && user.FirstName != trimmedFirst)
            {
                profileDiffs.Add($"FirstName: '{user.FirstName}' ➔ '{trimmedFirst}'");
                user.FirstName = trimmedFirst;
            }

            var trimmedLast = request.LastName?.Trim();
            if (trimmedLast != null && user.LastName != trimmedLast)
            {
                profileDiffs.Add($"LastName: '{user.LastName}' ➔ '{trimmedLast}'");
                user.LastName = trimmedLast;
            }

            var trimmedTitle = request.Title?.Trim();
            if (trimmedTitle != null && user.Title != trimmedTitle)
            {
                profileDiffs.Add($"Title: '{user.Title}' ➔ '{trimmedTitle}'");
                user.Title = trimmedTitle;
            }

            if (request.Gender.HasValue && user.Gender != request.Gender.Value)
            {
                profileDiffs.Add($"Gender: '{user.Gender}' ➔ '{request.Gender.Value}'");
                user.Gender = request.Gender.Value;
            }

            bool emailChanged = false;
            string? previousEmail = null;
            if (!string.IsNullOrWhiteSpace(request.Email))
            {
                var cleanEmail = request.Email.Trim().ToLowerInvariant();
                if (!string.Equals(user.Email, cleanEmail, StringComparison.OrdinalIgnoreCase))
                {
                    var emailExists = await _dbContext.Users.AnyAsync(u => u.Email != null && u.Email.ToLower() == cleanEmail && u.Id != id);
                    if (emailExists)
                        return BadRequest(ApiResponse<object>.FailureResponse($"A member with email address '{cleanEmail}' is already registered."));

                    previousEmail = user.Email;
                    profileDiffs.Add($"Email: '{user.Email}' ➔ '{cleanEmail}'");
                    user.Email = cleanEmail;
                    user.NormalizedEmail = cleanEmail.ToUpperInvariant();
                    user.UserName = cleanEmail;
                    user.NormalizedUserName = cleanEmail.ToUpperInvariant();
                    user.EmailConfirmed = false;
                    emailChanged = true;

                    // Update any pending unredeemed invitations matching the old email address
                    if (!string.IsNullOrWhiteSpace(previousEmail))
                    {
                        var pendingOldInvites = await _dbContext.Invitations
                            .Where(i => i.Email != null && i.Email.ToLower() == previousEmail.ToLower() && !i.IsUsed)
                            .ToListAsync();
                        foreach (var inv in pendingOldInvites)
                        {
                            inv.Email = cleanEmail;
                            inv.ExpiresUtc = DateTime.UtcNow.AddDays(7);
                        }
                    }
                }
            }

            if (!string.IsNullOrWhiteSpace(request.PhoneNumber))
            {
                var trimmedPhone = request.PhoneNumber.Trim();
                var normalizedPhone = PhoneNumberNormalizer.Normalize(trimmedPhone);
                var sigDigits = PhoneNumberNormalizer.GetSignificantDigits(trimmedPhone);

                var phoneExists = await _dbContext.Users.AnyAsync(u =>
                    u.PhoneNumber != null &&
                    u.Id != id &&
                    (u.PhoneNumber == trimmedPhone ||
                     u.PhoneNumber == normalizedPhone ||
                     (sigDigits.Length >= 8 && u.PhoneNumber.EndsWith(sigDigits))));

                if (phoneExists)
                    return BadRequest(ApiResponse<object>.FailureResponse($"A member with phone number '{trimmedPhone}' is already registered."));

                if (user.PhoneNumber != normalizedPhone)
                {
                    profileDiffs.Add($"Phone: '{user.PhoneNumber}' ➔ '{normalizedPhone}'");
                    user.PhoneNumber = normalizedPhone;
                    user.PhoneNumberConfirmed = false;
                }
            }
            else if (!string.IsNullOrEmpty(user.PhoneNumber))
            {
                profileDiffs.Add($"Phone: '{user.PhoneNumber}' ➔ 'null'");
                user.PhoneNumber = null;
                user.PhoneNumberConfirmed = false;
            }

            var trimmedDesignation = request.Designation?.Trim();
            if (trimmedDesignation != null && user.Designation != trimmedDesignation)
            {
                profileDiffs.Add($"Designation: '{user.Designation}' ➔ '{trimmedDesignation}'");
                user.Designation = trimmedDesignation;
            }

            if (request.AvatarUrl != null && user.AvatarUrl != request.AvatarUrl)
            {
                profileDiffs.Add($"Avatar: updated");
                user.AvatarUrl = request.AvatarUrl;
            }

            if (request.BcpUserCategoryId.HasValue && user.BcpUserCategoryId != request.BcpUserCategoryId.Value)
            {
                var newCat = await _dbContext.BcpUserCategories.FirstOrDefaultAsync(c => c.Id == request.BcpUserCategoryId.Value);
                profileDiffs.Add($"Category: '{user.BcpUserCategory?.Name ?? "Unassigned"}' ➔ '{newCat?.Name ?? "Unassigned"}'");
                user.BcpUserCategoryId = request.BcpUserCategoryId;
            }

            if (request.Suffix != null)
            {
                user.CustomAttributesJson = !string.IsNullOrWhiteSpace(request.Suffix)
                    ? JsonSerializer.Serialize(new { suffix = request.Suffix.Trim() })
                    : null;
            }

            // Update user group assignment if provided
            if (request.UserGroupId.HasValue && user.BcpUserGroupId != request.UserGroupId.Value)
            {
                var targetGroup = await _dbContext.BcpUserGroups
                    .Include(g => g.Permissions)
                    .FirstOrDefaultAsync(g => g.Id == request.UserGroupId.Value);

                if (targetGroup != null)
                {
                    user.BcpUserGroupId = targetGroup.Id;
                    profileDiffs.Add($"User Group: '{targetGroup.Name}'");

                    // Immediately synchronize feature roles to group blueprint
                    var activePerms = targetGroup.Permissions?.Where(p => p.ActionRole != BcpActionRole.None).ToList() ?? new List<BcpUserGroupPermission>();
                    var existingFeatureRoles = await _dbContext.BcpUserFeatureRoles
                        .Where(r => r.ProfileId == user.Id)
                        .ToListAsync();

                    if (existingFeatureRoles.Count > 0)
                    {
                        _dbContext.BcpUserFeatureRoles.RemoveRange(existingFeatureRoles);
                    }

                    if (targetGroup.BaseRole != "Admin" && targetGroup.BaseRole != "SuperAdmin")
                    {
                        foreach (var perm in activePerms)
                        {
                            _dbContext.BcpUserFeatureRoles.Add(new BcpUserFeatureRole
                            {
                                Id = Guid.NewGuid(),
                                ProfileId = user.Id,
                                FeatureAreaKey = perm.FeatureAreaKey,
                                ActionRole = perm.ActionRole,
                                IsActive = true,
                                Date = DateTime.UtcNow
                            });
                        }
                    }
                }
            }

            await _dbContext.SaveChangesAsync();

            // Update role if provided
            if (!string.IsNullOrWhiteSpace(request.Role))
            {
                if (string.Equals(request.Role, "SuperAdmin", StringComparison.OrdinalIgnoreCase))
                {
                    return BadRequest(ApiResponse<object>.FailureResponse("The SuperAdmin role is strictly reserved for the root workspace account and cannot be assigned."));
                }

                var currentRoles = await _userManager.GetRolesAsync(user);
                var rolesToRemove = currentRoles
                    .Where(r => !string.Equals(r, "SuperAdmin", StringComparison.OrdinalIgnoreCase) &&
                                !string.Equals(r, "Member", StringComparison.OrdinalIgnoreCase))
                    .ToList();
                if (!currentRoles.Contains(request.Role) || rolesToRemove.Any(r => !string.Equals(r, request.Role, StringComparison.OrdinalIgnoreCase)))
                {
                    profileDiffs.Add($"Role: '{string.Join(",", currentRoles)}' ➔ '{request.Role}'");
                    if (rolesToRemove.Any())
                    {
                        await _userManager.RemoveFromRolesAsync(user, rolesToRemove);
                    }
                    if (!await _userManager.IsInRoleAsync(user, "Member") && await _roleManager.RoleExistsAsync("Member"))
                    {
                        await _userManager.AddToRoleAsync(user, "Member");
                    }
                    if (!string.Equals(request.Role, "Member", StringComparison.OrdinalIgnoreCase) &&
                        await _roleManager.RoleExistsAsync(request.Role) &&
                        !await _userManager.IsInRoleAsync(user, request.Role))
                    {
                        await _userManager.AddToRoleAsync(user, request.Role);
                    }
                }
            }

            if (emailChanged && _notificationDispatcher != null && !string.IsNullOrWhiteSpace(user.Email))
            {
                try
                {
                    bool isPendingActivation = !user.EmailConfirmed || user.MustChangePassword || user.UserStatus == UserStatus.Pending || user.RegistrationSource == "Admin";
                    var origin = Request.Headers["Origin"].FirstOrDefault() ?? $"{Request.Scheme}://{Request.Host}";

                    if (isPendingActivation)
                    {
                        var resetToken = await _userManager.GeneratePasswordResetTokenAsync(user);
                        var encodedToken = Uri.EscapeDataString(resetToken);
                        var encodedEmail = Uri.EscapeDataString(user.Email);
                        var setPasswordUrl = $"{origin}/auth/reset-password?token={encodedToken}&email={encodedEmail}&isInvite=true";

                        await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                        {
                            TargetType = NotificationDispatchTarget.SingleUser,
                            TargetUserId = user.Id,
                            RecipientEmail = user.Email,
                            RecipientName = !string.IsNullOrWhiteSpace(user.FirstName) ? user.FirstName : user.FullName,
                            Title = "Welcome to Your Portal - Set Your Account Password",
                            Message = "Your member account email has been updated. Please set your password to activate your account.",
                            EmailSubject = "Welcome to Your Portal - Set Your Account Password",
                            EmailHtmlBody = $@"
                                <p style='color:#334155; font-size:14px; line-height:1.6; margin-top:0;'>Your member account email address was updated by administration.</p>
                                <p style='color:#334155; font-size:14px; line-height:1.6;'>To complete your account activation, please click the secure link below to choose your personal password:</p>
                                
                                <div style='background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:16px; margin:18px 0;'>
                                    <div style='margin-bottom:8px;'><span style='font-size:12px; color:#64748b;'>Member ID:</span> <strong style='color:#0f172a;'>{user.MemberId}</strong></div>
                                    <div><span style='font-size:12px; color:#64748b;'>Updated Email:</span> <strong style='color:#0f172a;'>{user.Email}</strong></div>
                                </div>

                                <div style='text-align:center; margin:26px 0 16px;'>
                                    <a href='{setPasswordUrl}' style='display:inline-block; background:#0050e5; color:#ffffff; font-size:14px; font-weight:700; padding:12px 28px; text-decoration:none; border-radius:8px;'>Activate Account &amp; Set Password</a>
                                </div>

                                <p style='color:#64748b; font-size:12px; line-height:1.5; margin-top:16px;'>If the button above does not work, copy and paste this link into your browser:<br/><a href='{setPasswordUrl}' style='color:#0050e5; word-break:break-all;'>{setPasswordUrl}</a></p>",
                            ActionUrl = setPasswordUrl,
                            Category = BcpMessageCategory.Security,
                            Priority = BcpMessagePriority.Urgent,
                            Severity = NotificationSeverity.Success,
                            EventType = BcpEventType.PasswordReset,
                            Channels = NotificationChannels.Email
                        });
                    }
                    else
                    {
                        await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                        {
                            TargetType = NotificationDispatchTarget.SingleUser,
                            TargetUserId = user.Id,
                            RecipientEmail = user.Email,
                            RecipientName = !string.IsNullOrWhiteSpace(user.FirstName) ? user.FirstName : user.FullName,
                            Title = "Account Email Address Updated",
                            Message = $"Your registered member email address has been updated to {user.Email}.",
                            EmailSubject = "Account Email Address Updated",
                            EmailHtmlBody = $@"
                                <p style='color:#334155; font-size:14px; line-height:1.6;'>Hello {user.FirstName ?? user.FullName},</p>
                                <p style='color:#334155; font-size:14px; line-height:1.6;'>Your registered member email address for the command portal has been updated to <strong>{user.Email}</strong> by administration.</p>
                                <p style='color:#334155; font-size:14px; line-height:1.6;'>You can now use this email address to log in to your account with your existing password.</p>",
                            Category = BcpMessageCategory.Security,
                            Priority = BcpMessagePriority.Normal,
                            Severity = NotificationSeverity.Success,
                            EventType = BcpEventType.ProfileUpdated,
                            Channels = NotificationChannels.Email
                        });
                    }
                }
                catch
                {
                    // Fail-safe logging
                }
            }

            var diffSummary = profileDiffs.Count > 0 ? $"Updated profile for '{user.FullName}': [{string.Join(", ", profileDiffs)}]" : $"Updated profile for '{user.FullName}' (no field changes)";
            await LogActivityAsync("Update Profile", diffSummary, user.Id, user.FullName, profileDiffs.Count > 0 ? JsonSerializer.Serialize(new { changes = profileDiffs }) : null);
            return Ok(ApiResponse<object>.SuccessResponse(null, "User profile updated successfully."));
        }

        /// <summary>
        /// Validates whether an email address is available for registration or profile update.
        /// </summary>
        [HttpGet("check-email")]
        public async Task<IActionResult> CheckEmailAvailability([FromQuery] string email, [FromQuery] string? excludeUserId = null)
        {
            if (string.IsNullOrWhiteSpace(email))
                return BadRequest(ApiResponse<object>.FailureResponse("Email is required."));

            var cleanEmail = email.Trim().ToLowerInvariant();
            var exists = await _dbContext.Users.AnyAsync(u => u.Email != null && u.Email.ToLower() == cleanEmail && (excludeUserId == null || u.Id != excludeUserId));

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                isAvailable = !exists,
                email = cleanEmail
            }, exists ? "Email address is already registered to another member." : "Email address is available."));
        }

        /// <summary>
        /// Resends an invitation or account activation email to a member.
        /// </summary>
        [HttpPost("{id}/resend-invite")]
        public async Task<IActionResult> ResendMemberInvite(string id)
        {
            var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == id);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("Member not found."));

            if (string.IsNullOrWhiteSpace(user.Email))
                return BadRequest(ApiResponse<object>.FailureResponse("Member does not have a registered email address."));

            if (_notificationDispatcher == null)
                return StatusCode(500, ApiResponse<object>.FailureResponse("Notification dispatcher service is unavailable."));

            var origin = Request.Headers["Origin"].FirstOrDefault() ?? $"{Request.Scheme}://{Request.Host}";
            var resetToken = await _userManager.GeneratePasswordResetTokenAsync(user);
            var encodedToken = Uri.EscapeDataString(resetToken);
            var encodedEmail = Uri.EscapeDataString(user.Email);
            var setPasswordUrl = $"{origin}/auth/reset-password?token={encodedToken}&email={encodedEmail}&isInvite=true";

            // Update any pending unredeemed Invitations record
            var pendingInvites = await _dbContext.Invitations
                .Where(i => i.Email != null && i.Email.ToLower() == user.Email.ToLower() && !i.IsUsed)
                .ToListAsync();
            foreach (var inv in pendingInvites)
            {
                inv.ExpiresUtc = DateTime.UtcNow.AddDays(7);
            }
            if (pendingInvites.Count > 0)
            {
                await _dbContext.SaveChangesAsync();
            }

            await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
            {
                TargetType = NotificationDispatchTarget.SingleUser,
                TargetUserId = user.Id,
                RecipientEmail = user.Email,
                RecipientName = !string.IsNullOrWhiteSpace(user.FirstName) ? user.FirstName : user.FullName,
                Title = "Invitation / Account Activation Link",
                Message = "Your account activation link has been resent. Please set your password to access the portal.",
                EmailSubject = "Invitation / Account Activation - Set Your Password",
                EmailHtmlBody = $@"
                    <p style='color:#334155; font-size:14px; line-height:1.6;'>Hello {user.FirstName ?? user.FullName},</p>
                    <p style='color:#334155; font-size:14px; line-height:1.6;'>Here is your secure invitation link to activate your account and choose your personal password:</p>
                    
                    <div style='background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:16px; margin:18px 0;'>
                        <div style='margin-bottom:8px;'><span style='font-size:12px; color:#64748b;'>Member ID:</span> <strong style='color:#0f172a;'>{user.MemberId}</strong></div>
                        <div><span style='font-size:12px; color:#64748b;'>Registered Email:</span> <strong style='color:#0f172a;'>{user.Email}</strong></div>
                    </div>

                    <div style='text-align:center; margin:26px 0 16px;'>
                        <a href='{setPasswordUrl}' style='display:inline-block; background:#0050e5; color:#ffffff; font-size:14px; font-weight:700; padding:12px 28px; text-decoration:none; border-radius:8px;'>Activate Account &amp; Set Password</a>
                    </div>

                    <p style='color:#64748b; font-size:12px; line-height:1.5; margin-top:16px;'>If the button above does not work, copy and paste this link into your browser:<br/><a href='{setPasswordUrl}' style='color:#0050e5; word-break:break-all;'>{setPasswordUrl}</a></p>",
                ActionUrl = setPasswordUrl,
                Category = BcpMessageCategory.Security,
                Priority = BcpMessagePriority.Urgent,
                Severity = NotificationSeverity.Success,
                EventType = BcpEventType.PasswordReset,
                Channels = NotificationChannels.Email
            });

            await LogActivityAsync("Resend Invite", $"Resent invitation / activation email to '{user.FullName}' ({user.Email})", user.Id, user.FullName);
            return Ok(ApiResponse<object>.SuccessResponse(null, $"Invitation / activation email resent successfully to {user.Email}."));
        }

        /// <summary>
        /// Toggles user account status (Active, Suspended, etc.).
        /// </summary>
        [HttpPut("{id}/status")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> ToggleUserStatus(string id, [FromBody] UpdateUserStatusRequest request)
        {
            var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == id);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("User not found."));

            var oldStatus = user.UserStatus.ToString();
            if (!string.IsNullOrWhiteSpace(request.Status) && System.Enum.TryParse<UserStatus>(request.Status, true, out var explicitStatus))
            {
                user.UserStatus = explicitStatus;
            }
            else
            {
                user.UserStatus = request.IsActive ? UserStatus.Active : UserStatus.Suspended;
            }

            // Sync associated Workforce Staff Profile active state if exists
            var staffProfile = await _dbContext.BcpShiftStaffProfiles.FirstOrDefaultAsync(s => s.UserId == id);
            if (staffProfile != null)
            {
                staffProfile.IsActive = (user.UserStatus == UserStatus.Active);
                staffProfile.UpdatedUtc = DateTime.UtcNow;
            }

            await _dbContext.SaveChangesAsync();

            bool isSuspension = (user.UserStatus == UserStatus.Suspended);
            var actionType = isSuspension ? "CRITICAL_STATUS_SUSPEND" : "STATUS_REACTIVATE";
            var desc = isSuspension
                ? $"[CRITICAL] Account suspended for '{user.FullName}' ({user.Email}) by administration"
                : $"Account reactivated for '{user.FullName}' ({user.Email}) by administration";
            await LogActivityAsync(actionType, desc, user.Id, user.FullName);
            await NotifyUserAsync(user.Id, "Account Status Updated",
                user.UserStatus == UserStatus.Active
                    ? "Your account has been reactivated by administration."
                    : "Your account has been temporarily suspended by administration.",
                "/users/workspace/overview",
                user.UserStatus == UserStatus.Active ? NotificationSeverity.Success : NotificationSeverity.Failed,
                user.UserStatus == UserStatus.Active ? "check_circle" : "block");
            return Ok(ApiResponse<object>.SuccessResponse(null, $"Account status updated to {user.UserStatus}."));
        }

        /// <summary>
        /// Assigns category tier to a user.
        /// </summary>
        [HttpPut("{id}/category")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> AssignUserCategory(string id, [FromBody] AssignCategoryRequest request)
        {
            var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == id);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("User not found."));

            var category = await _dbContext.BcpUserCategories.FirstOrDefaultAsync(c => c.Id == request.CategoryId);
            user.BcpUserCategoryId = request.CategoryId;
            await _dbContext.SaveChangesAsync();

            await LogActivityAsync("Category Change", $"Assigned '{user.FullName}' to category '{category?.Name ?? "None"}'", user.Id, user.FullName);
            await NotifyUserAsync(user.Id, "Category Updated",
                $"Your membership tier/category has been updated to '{category?.Name ?? "Standard"}'.",
                "/users/workspace/overview",
                NotificationSeverity.Update,
                "badge");
            return Ok(ApiResponse<object>.SuccessResponse(null, "Category assigned successfully."));
        }

        /// <summary>
        /// Retrieves currently authenticated user's own profile.
        /// </summary>
        [HttpGet("profile")]
        [ProducesResponseType(typeof(ApiResponse<UserDto>), 200)]
        public async Task<IActionResult> GetCurrentProfile()
        {
            var userId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? "";
            var user = await _mediator.Send(new GetUserByIdQuery(userId));
            return Ok(ApiResponse<UserDto>.SuccessResponse(user, "Current profile retrieved."));
        }

        // =========================================================================
        // 2. USER CATEGORIES & TIERS
        // =========================================================================

        /// <summary>
        /// Retrieves all user categories with associated active member counts.
        /// </summary>
        [HttpGet("categories")]
        public async Task<IActionResult> GetCategories()
        {
            var categories = await _dbContext.BcpUserCategories
                .AsNoTracking()
                .OrderBy(c => c.SortOrder)
                .ThenBy(c => c.Name)
                .Select(c => new
                {
                    c.Id,
                    c.Name,
                    c.Description,
                    c.ColorCode,
                    c.Icon,
                    c.SortOrder,
                    c.IsActive,
                    c.Date,
                    MemberCount = _dbContext.Users.Count(u => u.BcpUserCategoryId == c.Id)
                })
                .ToListAsync();

            return Ok(ApiResponse<object>.SuccessResponse(categories, "User categories retrieved successfully."));
        }

        /// <summary>
        /// Retrieves a specific user category tier by identifier.
        /// </summary>
        [HttpGet("categories/{id:guid}")]
        public async Task<IActionResult> GetCategoryById(Guid id)
        {
            var category = await _dbContext.BcpUserCategories
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.Id == id);
            if (category == null) return NotFound(ApiResponse<object>.FailureResponse("Category not found."));
            return Ok(ApiResponse<object>.SuccessResponse(category, "Category retrieved successfully."));
        }

        /// <summary>
        /// Creates a new user category tier.
        /// </summary>
        [HttpPost("categories")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> CreateCategory([FromBody] CreateUserCategoryRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Name))
                return BadRequest(ApiResponse<object>.FailureResponse("Category Name is required."));

            var category = new BcpUserCategory
            {
                Id = Guid.NewGuid(),
                Name = request.Name.Trim(),
                Description = request.Description?.Trim(),
                ColorCode = !string.IsNullOrWhiteSpace(request.ColorCode) ? request.ColorCode : "#0050e5",
                Icon = !string.IsNullOrWhiteSpace(request.Icon) ? request.Icon : "category",
                SortOrder = request.SortOrder,
                IsActive = request.IsActive ?? true,
                Date = DateTime.UtcNow
            };

            _dbContext.BcpUserCategories.Add(category);
            await _dbContext.SaveChangesAsync();

            await LogActivityAsync("Create Category", $"Created new user category tier '{category.Name}'", null, null);
            return Ok(ApiResponse<object>.SuccessResponse(category, "Category tier created successfully."));
        }

        /// <summary>
        /// Updates an existing category tier and records property diffs in audit logs.
        /// </summary>
        [HttpPut("categories/{id:guid}")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> UpdateCategory(Guid id, [FromBody] CreateUserCategoryRequest request)
        {
            var existing = await _dbContext.BcpUserCategories.FirstOrDefaultAsync(c => c.Id == id);
            if (existing == null) return NotFound(ApiResponse<object>.FailureResponse("Category not found."));

            var catDiffs = new List<string>();
            var trimmedName = request.Name?.Trim();
            if (trimmedName != null && existing.Name != trimmedName)
            {
                catDiffs.Add($"Name: '{existing.Name}' ➔ '{trimmedName}'");
                existing.Name = trimmedName;
            }

            var trimmedDesc = request.Description?.Trim();
            if (existing.Description != trimmedDesc)
            {
                catDiffs.Add($"Description: '{existing.Description}' ➔ '{trimmedDesc}'");
                existing.Description = trimmedDesc;
            }

            if (!string.IsNullOrWhiteSpace(request.ColorCode) && existing.ColorCode != request.ColorCode)
            {
                catDiffs.Add($"Color: '{existing.ColorCode}' ➔ '{request.ColorCode}'");
                existing.ColorCode = request.ColorCode;
            }

            if (!string.IsNullOrWhiteSpace(request.Icon) && existing.Icon != request.Icon)
            {
                catDiffs.Add($"Icon: '{existing.Icon}' ➔ '{request.Icon}'");
                existing.Icon = request.Icon;
            }

            if (existing.SortOrder != request.SortOrder)
            {
                catDiffs.Add($"SortOrder: '{existing.SortOrder}' ➔ '{request.SortOrder}'");
                existing.SortOrder = request.SortOrder;
            }

            if (request.IsActive.HasValue && existing.IsActive != request.IsActive.Value)
            {
                catDiffs.Add($"IsActive: '{existing.IsActive}' ➔ '{request.IsActive.Value}'");
                existing.IsActive = request.IsActive.Value;
            }

            await _dbContext.SaveChangesAsync();

            var catSummary = catDiffs.Count > 0 ? $"Updated category tier '{existing.Name}': [{string.Join(", ", catDiffs)}]" : $"Updated category tier '{existing.Name}' (no changes)";
            await LogActivityAsync("Update Category", catSummary, null, null, catDiffs.Count > 0 ? JsonSerializer.Serialize(new { changes = catDiffs }) : null);

            return Ok(ApiResponse<object>.SuccessResponse(existing, "Category updated successfully."));
        }

        /// <summary>
        /// Deletes a category tier if no active members are assigned.
        /// </summary>
        [HttpDelete("categories/{id:guid}")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> DeleteCategory(Guid id)
        {
            var existing = await _dbContext.BcpUserCategories.FirstOrDefaultAsync(c => c.Id == id);
            if (existing == null) return NotFound(ApiResponse<object>.FailureResponse("Category not found."));

            var memberCount = await _dbContext.Users.CountAsync(u => u.BcpUserCategoryId == id);
            if (memberCount > 0)
            {
                return BadRequest(ApiResponse<object>.FailureResponse($"Cannot delete category '{existing.Name}' because it currently has {memberCount} member(s) assigned. Please reassign them first."));
            }

            _dbContext.BcpUserCategories.Remove(existing);
            await _dbContext.SaveChangesAsync();

            await LogActivityAsync("Delete Category", $"Deleted category tier '{existing.Name}'", null, null);
            return Ok(ApiResponse<object>.SuccessResponse(null, "Category deleted successfully."));
        }

        // =========================================================================
        // 3. KPI INDICATORS & PERFORMANCE SCORING
        // =========================================================================

        /// <summary>
        /// Retrieves all KPI Indicator definitions.
        /// </summary>
        [HttpGet("kpi-indicators")]
        [HttpGet("kpi/indicators")]
        public async Task<IActionResult> GetKpiIndicators()
        {
            var indicators = await _dbContext.BcpKpiIndicators
                .AsNoTracking()
                .OrderBy(k => k.SortOrder)
                .ThenBy(k => k.Title)
                .ToListAsync();

            if (indicators.Count == 0)
            {
                var defaultRubrics = new List<BcpKpiIndicator>
                {
                    new BcpKpiIndicator
                    {
                        Id = Guid.NewGuid(),
                        Title = "Task Completion & Delivery",
                        Description = "Evaluation of on-time task delivery, responsiveness to deadlines, and accountability.",
                        Category = "Operational",
                        MaxScore = 100,
                        Weight = 1.2m,
                        SortOrder = 1,
                        IsActive = true,
                        Date = DateTime.UtcNow
                    },
                    new BcpKpiIndicator
                    {
                        Id = Guid.NewGuid(),
                        Title = "Work Quality & Accuracy",
                        Description = "Assess precision, error-free outputs, technical competence, and attention to detail.",
                        Category = "Quality",
                        MaxScore = 100,
                        Weight = 1.0m,
                        SortOrder = 2,
                        IsActive = true,
                        Date = DateTime.UtcNow
                    },
                    new BcpKpiIndicator
                    {
                        Id = Guid.NewGuid(),
                        Title = "Team Collaboration & Communication",
                        Description = "Constructive engagement with team members, prompt communication, and collective problem-solving.",
                        Category = "Leadership",
                        MaxScore = 100,
                        Weight = 1.0m,
                        SortOrder = 3,
                        IsActive = true,
                        Date = DateTime.UtcNow
                    },
                    new BcpKpiIndicator
                    {
                        Id = Guid.NewGuid(),
                        Title = "Punctuality & Meeting Attendance",
                        Description = "Consistent presence at scheduled team scrums, workspace standups, and community sessions.",
                        Category = "Attendance",
                        MaxScore = 100,
                        Weight = 0.8m,
                        SortOrder = 4,
                        IsActive = true,
                        Date = DateTime.UtcNow
                    }
                };

                _dbContext.BcpKpiIndicators.AddRange(defaultRubrics);
                await _dbContext.SaveChangesAsync();
                indicators = defaultRubrics;
            }

            return Ok(ApiResponse<object>.SuccessResponse(indicators, "KPI indicators retrieved successfully."));
        }

        /// <summary>
        /// Retrieves a single KPI Indicator definition by identifier.
        /// </summary>
        [HttpGet("kpi-indicators/{id:guid}")]
        public async Task<IActionResult> GetKpiIndicatorById(Guid id)
        {
            var indicator = await _dbContext.BcpKpiIndicators
                .AsNoTracking()
                .FirstOrDefaultAsync(k => k.Id == id);
            if (indicator == null) return NotFound(ApiResponse<object>.FailureResponse("KPI indicator not found."));

            return Ok(ApiResponse<object>.SuccessResponse(indicator, "KPI indicator retrieved."));
        }

        /// <summary>
        /// Defines a new KPI Indicator metric.
        /// </summary>
        [HttpPost("kpi-indicators")]
        [HttpPost("kpi/indicators")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> CreateKpiIndicator([FromBody] CreateKpiIndicatorRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Title))
                return BadRequest(ApiResponse<object>.FailureResponse("Indicator Title is required."));

            var indicator = new BcpKpiIndicator
            {
                Id = Guid.NewGuid(),
                Title = request.Title.Trim(),
                Description = request.Description?.Trim(),
                MaxScore = request.MaxScore > 0 ? request.MaxScore : 100,
                Weight = request.Weight > 0 ? request.Weight : 1.0m,
                Category = !string.IsNullOrWhiteSpace(request.Category) ? request.Category : "General",
                SortOrder = request.SortOrder,
                IsActive = request.IsActive ?? true,
                Date = DateTime.UtcNow
            };

            _dbContext.BcpKpiIndicators.Add(indicator);
            await _dbContext.SaveChangesAsync();

            await LogActivityAsync("Create KPI Metric", $"Defined new KPI indicator '{indicator.Title}' (Max: {indicator.MaxScore})", null, null);
            return Ok(ApiResponse<object>.SuccessResponse(indicator, "KPI Indicator created successfully."));
        }

        /// <summary>
        /// Updates a KPI Indicator metric.
        /// </summary>
        [HttpPut("kpi-indicators/{id:guid}")]
        [HttpPut("kpi/indicators/{id:guid}")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> UpdateKpiIndicator(Guid id, [FromBody] CreateKpiIndicatorRequest request)
        {
            var existing = await _dbContext.BcpKpiIndicators.FirstOrDefaultAsync(k => k.Id == id);
            if (existing == null) return NotFound(ApiResponse<object>.FailureResponse("KPI indicator not found."));

            existing.Title = request.Title?.Trim() ?? existing.Title;
            existing.Description = request.Description?.Trim();
            if (request.MaxScore > 0) existing.MaxScore = request.MaxScore;
            if (request.Weight > 0) existing.Weight = request.Weight;
            if (!string.IsNullOrWhiteSpace(request.Category)) existing.Category = request.Category;
            existing.SortOrder = request.SortOrder;
            if (request.IsActive.HasValue) existing.IsActive = request.IsActive.Value;

            await _dbContext.SaveChangesAsync();
            return Ok(ApiResponse<object>.SuccessResponse(existing, "KPI Indicator updated successfully."));
        }

        /// <summary>
        /// Deletes a KPI Indicator metric.
        /// </summary>
        [HttpDelete("kpi-indicators/{id:guid}")]
        [HttpDelete("kpi/indicators/{id:guid}")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> DeleteKpiIndicator(Guid id)
        {
            var existing = await _dbContext.BcpKpiIndicators.FirstOrDefaultAsync(k => k.Id == id);
            if (existing == null) return NotFound(ApiResponse<object>.FailureResponse("KPI indicator not found."));

            // Cascade clean up any attached member performance evaluation score records
            var relatedScores = await _dbContext.BcpKpiUserScores.Where(s => s.BcpKpiIndicatorId == id).ToListAsync();
            if (relatedScores.Count > 0)
            {
                _dbContext.BcpKpiUserScores.RemoveRange(relatedScores);
            }

            _dbContext.BcpKpiIndicators.Remove(existing);
            await _dbContext.SaveChangesAsync();

            await LogActivityAsync("Delete KPI Metric", $"Deleted KPI indicator '{existing.Title}' and detached {relatedScores.Count} score entries", null, null);
            return Ok(ApiResponse<object>.SuccessResponse(null, "KPI Indicator and associated scores deleted successfully."));
        }

        /// <summary>
        /// Retrieves evaluation periods (e.g. 2026 Q4, 2026 Q3, Annual 2026).
        /// </summary>
        [HttpGet("kpi-periods")]
        [HttpGet("kpi/periods")]
        public async Task<IActionResult> GetKpiPeriods()
        {
            var savedPeriods = await _dbContext.BcpKpiPeriods
                .OrderByDescending(p => p.CreatedAt)
                .ToListAsync();

            var existingTitles = savedPeriods.Select(p => p.Title).ToHashSet(StringComparer.OrdinalIgnoreCase);

            var defaultPeriods = new List<BcpKpiPeriod>
            {
                new BcpKpiPeriod { Id = Guid.NewGuid(), Title = "2026 Q4", Description = "Fourth Quarter Evaluation Cycle", IsActive = true, CreatedAt = DateTime.UtcNow.AddDays(-1) },
                new BcpKpiPeriod { Id = Guid.NewGuid(), Title = "2026 Q3", Description = "Third Quarter Evaluation Cycle", IsActive = true, CreatedAt = DateTime.UtcNow.AddDays(-90) },
                new BcpKpiPeriod { Id = Guid.NewGuid(), Title = "2026 Q2", Description = "Second Quarter Evaluation Cycle", IsActive = true, CreatedAt = DateTime.UtcNow.AddDays(-180) },
                new BcpKpiPeriod { Id = Guid.NewGuid(), Title = "Annual 2026", Description = "Annual Performance Review", IsActive = true, CreatedAt = DateTime.UtcNow.AddDays(-300) }
            };

            bool needsSave = false;
            foreach (var dp in defaultPeriods)
            {
                if (!existingTitles.Contains(dp.Title))
                {
                    _dbContext.BcpKpiPeriods.Add(dp);
                    savedPeriods.Add(dp);
                    existingTitles.Add(dp.Title);
                    needsSave = true;
                }
            }

            if (needsSave)
            {
                await _dbContext.SaveChangesAsync();
            }

            var scorePeriods = await _dbContext.BcpKpiUserScores
                .AsNoTracking()
                .Select(s => s.Period)
                .Distinct()
                .ToListAsync();

            foreach (var sp in scorePeriods)
            {
                if (!string.IsNullOrWhiteSpace(sp) && !existingTitles.Contains(sp))
                {
                    savedPeriods.Add(new BcpKpiPeriod { Id = Guid.NewGuid(), Title = sp, Description = "Evaluation Cycle", IsActive = true, CreatedAt = DateTime.UtcNow });
                    existingTitles.Add(sp);
                }
            }

            var allPeriods = savedPeriods
                .OrderByDescending(p => p.CreatedAt)
                .Select(p => new { p.Id, p.Title, p.Description, p.IsActive, p.CreatedAt })
                .ToList();

            return Ok(ApiResponse<object>.SuccessResponse(allPeriods, "KPI periods retrieved."));
        }

        /// <summary>
        /// Creates an evaluation period.
        /// </summary>
        [HttpPost("kpi-periods")]
        [HttpPost("kpi/periods")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> CreateKpiPeriod([FromBody] CreateKpiPeriodRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Title))
                return BadRequest(ApiResponse<object>.FailureResponse("Period Title is required."));

            var trimmedTitle = request.Title.Trim();
            var existing = await _dbContext.BcpKpiPeriods.FirstOrDefaultAsync(p => p.Title.ToLower() == trimmedTitle.ToLower());
            if (existing != null)
            {
                return Ok(ApiResponse<object>.SuccessResponse(existing, "Evaluation period already exists."));
            }

            var period = new BcpKpiPeriod
            {
                Id = Guid.NewGuid(),
                Title = trimmedTitle,
                Description = request.Description?.Trim(),
                IsActive = request.IsActive ?? true,
                CreatedAt = DateTime.UtcNow
            };

            _dbContext.BcpKpiPeriods.Add(period);
            await _dbContext.SaveChangesAsync();

            await LogActivityAsync("Create KPI Period", $"Created evaluation period '{period.Title}'", null, null);
            return Ok(ApiResponse<object>.SuccessResponse(period, "Evaluation period created successfully."));
        }

        /// <summary>
        /// Deletes an evaluation period.
        /// </summary>
        [HttpDelete("kpi-periods/{id:guid}")]
        [HttpDelete("kpi/periods/{id:guid}")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> DeleteKpiPeriod(Guid id)
        {
            var period = await _dbContext.BcpKpiPeriods.FirstOrDefaultAsync(p => p.Id == id);
            if (period == null) return NotFound(ApiResponse<object>.FailureResponse("Evaluation period not found."));

            // Clean up any scores tied to this period title
            var relatedScores = await _dbContext.BcpKpiUserScores.Where(s => s.Period == period.Title).ToListAsync();
            if (relatedScores.Count > 0)
            {
                _dbContext.BcpKpiUserScores.RemoveRange(relatedScores);
            }

            _dbContext.BcpKpiPeriods.Remove(period);
            await _dbContext.SaveChangesAsync();

            await LogActivityAsync("Delete KPI Period", $"Deleted evaluation period '{period.Title}' and detached {relatedScores.Count} score entries", null, null);
            return Ok(ApiResponse<object>.SuccessResponse(null, "Evaluation period deleted successfully."));
        }

        /// <summary>
        /// Submits batch evaluation scores for multiple indicators on a user.
        /// </summary>
        [HttpPost("kpi-scores/batch")]
        [HttpPost("kpi/grade")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> SubmitBatchKpiScores([FromBody] BatchScoreSubmissionRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.ProfileId) || string.IsNullOrWhiteSpace(request.Period))
                return BadRequest(ApiResponse<object>.FailureResponse("ProfileId and Period are required."));

            var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == request.ProfileId);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("User not found."));

            var currentUserId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value ?? "Admin";

            var scoresToProcess = request.Scores ?? new List<KpiScoreItem>();
            if (scoresToProcess.Count == 0 && request.Score.HasValue)
            {
                var indicators = await _dbContext.BcpKpiIndicators.Where(k => k.IsActive).OrderBy(k => k.SortOrder).ToListAsync();
                if (indicators.Count > 0)
                {
                    var targetIndicator = request.IndicatorId.HasValue
                        ? indicators.FirstOrDefault(i => i.Id == request.IndicatorId.Value) ?? indicators[0]
                        : indicators[0];
                    scoresToProcess.Add(new KpiScoreItem
                    {
                        IndicatorId = targetIndicator.Id,
                        Score = request.Score.Value,
                        Remarks = request.Remarks ?? request.Notes
                    });
                }
            }

            foreach (var item in scoresToProcess)
            {
                var existingScore = await _dbContext.BcpKpiUserScores
                    .FirstOrDefaultAsync(s => s.ProfileId == request.ProfileId && s.BcpKpiIndicatorId == item.IndicatorId && s.Period == request.Period);

                if (existingScore != null)
                {
                    existingScore.Score = item.Score;
                    existingScore.Remarks = item.Remarks;
                    existingScore.EvaluatedBy = currentUserId;
                    existingScore.Date = DateTime.UtcNow;
                }
                else
                {
                    _dbContext.BcpKpiUserScores.Add(new BcpKpiUserScore
                    {
                        Id = Guid.NewGuid(),
                        ProfileId = request.ProfileId,
                        BcpKpiIndicatorId = item.IndicatorId,
                        Score = item.Score,
                        Period = request.Period,
                        Remarks = item.Remarks,
                        EvaluatedBy = currentUserId,
                        Date = DateTime.UtcNow
                    });
                }
            }

            await _dbContext.SaveChangesAsync();
            await LogActivityAsync("Submit KPI Score", $"Evaluated KPI performance for '{user.FullName}' in period '{request.Period}'", user.Id, user.FullName);
            await NotifyUserAsync(user.Id, "KPI Evaluation Recorded",
                $"Your performance evaluation scores for period '{request.Period}' have been recorded.",
                "/users/workspace/kpis",
                NotificationSeverity.Update,
                "insights");

            return Ok(ApiResponse<object>.SuccessResponse(null, "KPI evaluation scores saved successfully."));
        }

        /// <summary>
        /// Retrieves evaluation score history for a specific user.
        /// </summary>
        [HttpGet("kpi-scores/user/{profileId}")]
        public async Task<IActionResult> GetUserKpiScores(string profileId)
        {
            var scores = await _dbContext.BcpKpiUserScores
                .Include(s => s.BcpKpiIndicator)
                .Where(s => s.ProfileId == profileId)
                .OrderByDescending(s => s.Date)
                .Select(s => new
                {
                    s.Id,
                    s.BcpKpiIndicatorId,
                    IndicatorTitle = s.BcpKpiIndicator != null ? s.BcpKpiIndicator.Title : "Custom KPI",
                    MaxScore = s.BcpKpiIndicator != null ? s.BcpKpiIndicator.MaxScore : 100,
                    Weight = s.BcpKpiIndicator != null ? s.BcpKpiIndicator.Weight : 1.0m,
                    s.Score,
                    s.Period,
                    s.Remarks,
                    s.EvaluatedBy,
                    s.Date
                })
                .ToListAsync();

            return Ok(ApiResponse<object>.SuccessResponse(scores, "User KPI score history retrieved."));
        }

        /// <summary>
        /// Performance Leaderboard ranking for a period.
        /// </summary>
        [HttpGet("kpi-leaderboard")]
        [HttpGet("kpi/leaderboard")]
        public async Task<IActionResult> GetKpiLeaderboard([FromQuery] string? period)
        {
            var query = _dbContext.BcpKpiUserScores
                .Include(s => s.Profile)
                .Include(s => s.BcpKpiIndicator)
                .AsQueryable();

            if (!string.IsNullOrWhiteSpace(period))
            {
                query = query.Where(s => s.Period == period);
            }

            var scores = await query.ToListAsync();

            var leaderboard = scores
                .GroupBy(s => new { s.ProfileId, Name = s.Profile != null ? s.Profile.FullName : "Unknown", Email = s.Profile != null ? s.Profile.Email : "", Avatar = s.Profile?.AvatarUrl, Cat = s.Profile?.BcpUserCategory?.Name })
                .Select(g => new
                {
                    UserId = g.Key.ProfileId,
                    ProfileId = g.Key.ProfileId,
                    FullName = g.Key.Name,
                    Email = g.Key.Email,
                    AvatarUrl = g.Key.Avatar,
                    CategoryName = g.Key.Cat ?? "General",
                    TotalIndicators = g.Count(),
                    AverageScore = Math.Round(g.Average(x => (x.Score / (x.BcpKpiIndicator?.MaxScore > 0 ? x.BcpKpiIndicator.MaxScore : 100)) * 100), 1),
                    Scores = g.Select(x => new { Indicator = x.BcpKpiIndicator?.Title, Score = x.Score, Max = x.BcpKpiIndicator?.MaxScore ?? 100 })
                })
                .OrderByDescending(x => x.AverageScore)
                .ToList();

            return Ok(ApiResponse<object>.SuccessResponse(leaderboard, "Performance leaderboard retrieved."));
        }

        // =========================================================================
        // 4. PRIVATE ADMIN NOTES
        // =========================================================================

        [HttpGet("{id}/notes")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> GetUserNotes(string id)
        {
            var rawNotes = await _dbContext.BcpUserNotes
                .Where(n => n.ProfileId == id)
                .OrderByDescending(n => n.Date)
                .ToListAsync();

            var authorIds = rawNotes.Select(n => n.CreatedBy).Where(c => !string.IsNullOrEmpty(c)).Distinct().ToList();
            var authorProfiles = await _dbContext.Users
                .Where(u => authorIds.Contains(u.Id))
                .ToDictionaryAsync(u => u.Id, u => u.FullName);

            var notes = rawNotes.Select(n => new
            {
                n.Id,
                n.ProfileId,
                n.CreatedBy,
                AuthorFullName = !string.IsNullOrEmpty(n.CreatedBy) && authorProfiles.TryGetValue(n.CreatedBy, out var name) && !string.IsNullOrWhiteSpace(name) ? name : "Administrator",
                n.Note,
                n.IsPrivate,
                n.Date
            }).ToList();

            return Ok(ApiResponse<object>.SuccessResponse(notes, "User admin notes retrieved."));
        }

        [HttpPost("{id}/notes")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> AddUserNote(string id, [FromBody] AddNoteRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Note))
                return BadRequest(ApiResponse<object>.FailureResponse("Note content cannot be empty."));

            var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == id);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("User not found."));

            var authorId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            var author = authorId != null ? await _dbContext.Users.FirstOrDefaultAsync(u => u.Id == authorId) : null;
            var authorName = !string.IsNullOrWhiteSpace(author?.FullName) ? author.FullName : (User.Identity?.Name ?? "Administrator");

            var newNote = new BcpUserNote
            {
                Id = Guid.NewGuid(),
                ProfileId = id,
                CreatedBy = authorId,
                Note = request.Note.Trim(),
                IsPrivate = true,
                Date = DateTime.UtcNow
            };

            _dbContext.BcpUserNotes.Add(newNote);
            await _dbContext.SaveChangesAsync();

            await LogActivityAsync("Add Admin Note", $"Added confidential note on member '{user.FullName}'", user.Id, user.FullName);
            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                newNote.Id,
                newNote.ProfileId,
                newNote.CreatedBy,
                AuthorFullName = authorName,
                newNote.Note,
                newNote.IsPrivate,
                newNote.Date
            }, "Note added successfully."));
        }

        // =========================================================================
        // 5. AUDIT & ACTIVITY LOGS
        // =========================================================================

        [HttpGet("activity-logs")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> GetActivityLogs([FromQuery] string? search, [FromQuery] string? module, [FromQuery] int page = 1, [FromQuery] int pageSize = 50)
        {
            var query = _dbContext.BcpActivityLogs.AsNoTracking().AsQueryable();

            if (!string.IsNullOrWhiteSpace(search))
            {
                var s = search.Trim().ToLowerInvariant();
                query = query.Where(a =>
                    (a.Description != null && a.Description.ToLower().Contains(s)) ||
                    (a.ActionType != null && a.ActionType.ToLower().Contains(s)) ||
                    (a.PerformedByFullName != null && a.PerformedByFullName.ToLower().Contains(s)) ||
                    (a.TargetFullName != null && a.TargetFullName.ToLower().Contains(s)));
            }

            if (!string.IsNullOrWhiteSpace(module) && module != "All")
            {
                query = query.Where(a => a.Module == module);
            }

            var totalCount = await query.CountAsync();
            var logs = await query
                .OrderByDescending(a => a.Date)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new { totalCount, page, pageSize, logs }, "Activity logs retrieved."));
        }

        // =========================================================================
        // 6. MEMBER ID & CODING CONFIGURATION
        // =========================================================================

        /// <summary>
        /// Retrieves the active Member ID configuration rules and live previews for all 10 formats.
        /// </summary>
        [HttpGet("member-id-config")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> GetMemberIdConfig()
        {
            var setting = await _dbContext.MisConfigurationSettings.FirstOrDefaultAsync();
            if (setting == null)
            {
                setting = new MisConfigurationSetting
                {
                    Id = Guid.NewGuid(),
                    MemberIdFormat = "PrefixYearMonthRandom",
                    MemberIdPrefix = "CC",
                    MemberIdNextNumber = 1,
                    MemberIdPadding = 4,
                    MemberIdDelimiter = "-"
                };
                _dbContext.MisConfigurationSettings.Add(setting);
                await _dbContext.SaveChangesAsync();
            }

            if (!string.IsNullOrWhiteSpace(setting.MemberIdPrefix))
            {
                var cleanPrefix = setting.MemberIdPrefix.Trim().TrimEnd('-', '/', '_', ':', '.', ' ').ToUpperInvariant();
                if (setting.MemberIdPrefix != cleanPrefix)
                {
                    setting.MemberIdPrefix = cleanPrefix;
                    await _dbContext.SaveChangesAsync();
                }
            }

            var previews = await _memberIdGenerator.GetFormatPreviewsAsync(setting.MemberIdPrefix, setting.MemberIdNextNumber, setting.MemberIdPadding, setting.MemberIdDelimiter);
            foreach (var p in previews)
            {
                p.PreviewExample = MemberIdGeneratorService.SanitizeMemberId(p.PreviewExample, setting.MemberIdDelimiter ?? "-");
            }

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                activeFormat = setting.MemberIdFormat ?? "PrefixYearMonthRandom",
                prefix = setting.MemberIdPrefix ?? "CC",
                nextNumber = setting.MemberIdNextNumber > 0 ? setting.MemberIdNextNumber : 1,
                padding = setting.MemberIdPadding > 0 ? setting.MemberIdPadding : 4,
                delimiter = setting.MemberIdDelimiter ?? "-",
                requireConfirmedEmailToLogin = setting.RequireConfirmedEmailToLogin,
                enableUserDeletion = setting.EnableUserDeletion,
                previews
            }, "Member ID configuration retrieved."));
        }

        /// <summary>
        /// Updates the tenant's Member ID generation format rules and login policies.
        /// </summary>
        [HttpPut("member-id-config")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> UpdateMemberIdConfig([FromBody] UpdateMemberIdConfigRequest request)
        {
            var setting = await _dbContext.MisConfigurationSettings.FirstOrDefaultAsync();
            if (setting == null)
            {
                setting = new MisConfigurationSetting { Id = Guid.NewGuid() };
                _dbContext.MisConfigurationSettings.Add(setting);
            }

            if (!string.IsNullOrWhiteSpace(request.ActiveFormat))
                setting.MemberIdFormat = request.ActiveFormat.Trim();

            if (!string.IsNullOrWhiteSpace(request.Prefix))
                setting.MemberIdPrefix = request.Prefix.Trim().TrimEnd('-', '/', '_', ':', '.', ' ').ToUpperInvariant();

            if (request.NextNumber.HasValue && request.NextNumber.Value > 0)
                setting.MemberIdNextNumber = request.NextNumber.Value;

            if (request.Padding.HasValue && request.Padding.Value > 0)
                setting.MemberIdPadding = request.Padding.Value;

            if (!string.IsNullOrWhiteSpace(request.Delimiter))
                setting.MemberIdDelimiter = request.Delimiter.Trim();

            if (request.RequireConfirmedEmailToLogin.HasValue)
                setting.RequireConfirmedEmailToLogin = request.RequireConfirmedEmailToLogin.Value;

            if (request.EnableUserDeletion.HasValue)
                setting.EnableUserDeletion = request.EnableUserDeletion.Value;

            await _dbContext.SaveChangesAsync();

            await LogActivityAsync("Configure Member ID & Auth Rules", $"Updated Member ID format to '{setting.MemberIdFormat}' (RequireEmailToLogin={setting.RequireConfirmedEmailToLogin}, EnableUserDeletion={setting.EnableUserDeletion})", null, null);

            var previews = await _memberIdGenerator.GetFormatPreviewsAsync(setting.MemberIdPrefix, setting.MemberIdNextNumber, setting.MemberIdPadding, setting.MemberIdDelimiter);

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                activeFormat = setting.MemberIdFormat,
                prefix = setting.MemberIdPrefix,
                nextNumber = setting.MemberIdNextNumber,
                padding = setting.MemberIdPadding,
                delimiter = setting.MemberIdDelimiter,
                requireConfirmedEmailToLogin = setting.RequireConfirmedEmailToLogin,
                enableUserDeletion = setting.EnableUserDeletion,
                previews
            }, "Member ID format and verification policies saved successfully."));
        }

        /// <summary>
        /// Retrieves the comprehensive User Manager settings (Title, Suffix, Member ID rules, and Account Policies).
        /// Marked AllowAnonymous so public registration and admin configuration pages can read title/suffix visibility.
        /// </summary>
        [HttpGet("settings")]
        [AllowAnonymous]
        public async Task<IActionResult> GetUserSettings()
        {
            var setting = await _dbContext.MisConfigurationSettings.FirstOrDefaultAsync();
            if (setting == null)
            {
                setting = new MisConfigurationSetting
                {
                    Id = Guid.NewGuid(),
                    MemberIdFormat = "PrefixYearMonthRandom",
                    MemberIdPrefix = "CC",
                    MemberIdNextNumber = 1,
                    MemberIdPadding = 4,
                    MemberIdDelimiter = "-"
                };
                _dbContext.MisConfigurationSettings.Add(setting);
                await _dbContext.SaveChangesAsync();
            }

            // Defaults
            bool enableTitle = true;
            string preFilledTitles = "Mr., Mrs., Ms., Dr., Prof., Engr., Chief, Rev., Pastor";
            bool enableSuffix = true;
            bool enableKpiEvaluations = true;
            bool enablePublicLeaderboard = true;
            string defaultKpiPeriodCycle = "Quarterly";
            int kpiPassingScore = 70;

            // Read from durable system config in BcpRegistrationFormFields
            var durableConfig = await _dbContext.BcpRegistrationFormFields
                .AsNoTracking()
                .FirstOrDefaultAsync(f => f.FieldKey == "__user_settings__");

            if (durableConfig != null && !string.IsNullOrWhiteSpace(durableConfig.OptionsJson))
            {
                try
                {
                    using var doc = JsonDocument.Parse(durableConfig.OptionsJson);
                    if (doc.RootElement.TryGetProperty("enableTitle", out var et))
                        enableTitle = et.GetBoolean();
                    if (doc.RootElement.TryGetProperty("preFilledTitles", out var pt))
                        preFilledTitles = pt.GetString() ?? preFilledTitles;
                    if (doc.RootElement.TryGetProperty("enableSuffix", out var es))
                        enableSuffix = es.GetBoolean();
                    if (doc.RootElement.TryGetProperty("enableKpiEvaluations", out var ek))
                        enableKpiEvaluations = ek.GetBoolean();
                    if (doc.RootElement.TryGetProperty("enablePublicLeaderboard", out var el))
                        enablePublicLeaderboard = el.GetBoolean();
                    if (doc.RootElement.TryGetProperty("defaultKpiPeriodCycle", out var dc))
                        defaultKpiPeriodCycle = dc.GetString() ?? defaultKpiPeriodCycle;
                    if (doc.RootElement.TryGetProperty("kpiPassingScore", out var kp))
                        kpiPassingScore = kp.GetInt32();
                }
                catch { }
            }

            if (!string.IsNullOrWhiteSpace(setting.MemberIdPrefix))
            {
                var cleanPrefix = setting.MemberIdPrefix.Trim().TrimEnd('-', '/', '_', ':', '.', ' ').ToUpperInvariant();
                if (setting.MemberIdPrefix != cleanPrefix)
                {
                    setting.MemberIdPrefix = cleanPrefix;
                    await _dbContext.SaveChangesAsync();
                }
            }

            var previews = await _memberIdGenerator.GetFormatPreviewsAsync(
                setting.MemberIdPrefix,
                setting.MemberIdNextNumber,
                setting.MemberIdPadding,
                setting.MemberIdDelimiter);
            foreach (var p in previews)
            {
                p.PreviewExample = MemberIdGeneratorService.SanitizeMemberId(p.PreviewExample, setting.MemberIdDelimiter ?? "-");
            }

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                enableTitle,
                preFilledTitles,
                enableSuffix,
                enableKpiEvaluations,
                enablePublicLeaderboard,
                defaultKpiPeriodCycle,
                kpiPassingScore,
                memberIdFormat = setting.MemberIdFormat ?? "PrefixYearMonthRandom",
                memberIdPrefix = setting.MemberIdPrefix ?? "CC",
                nextNumber = setting.MemberIdNextNumber > 0 ? setting.MemberIdNextNumber : 1,
                padding = setting.MemberIdPadding > 0 ? setting.MemberIdPadding : 4,
                delimiter = setting.MemberIdDelimiter ?? "-",
                requireConfirmedEmailToLogin = setting.RequireConfirmedEmailToLogin,
                enableUserDeletion = setting.EnableUserDeletion,
                previews
            }, "User management settings retrieved successfully."));
        }

        /// <summary>
        /// Updates the tenant's User Manager preferences (Titles, Suffix, Member ID rules, and Policies).
        /// </summary>
        [HttpPut("settings")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> UpdateUserSettings([FromBody] UpdateUserSettingsRequest request)
        {
            var setting = await _dbContext.MisConfigurationSettings.FirstOrDefaultAsync();
            if (setting == null)
            {
                setting = new MisConfigurationSetting { Id = Guid.NewGuid() };
                _dbContext.MisConfigurationSettings.Add(setting);
            }

            if (!string.IsNullOrWhiteSpace(request.MemberIdFormat))
                setting.MemberIdFormat = request.MemberIdFormat.Trim();

            if (!string.IsNullOrWhiteSpace(request.MemberIdPrefix))
                setting.MemberIdPrefix = request.MemberIdPrefix.Trim().TrimEnd('-', '/', '_', ':', '.', ' ').ToUpperInvariant();

            if (request.MemberIdNextNumber.HasValue && request.MemberIdNextNumber.Value > 0)
                setting.MemberIdNextNumber = request.MemberIdNextNumber.Value;

            if (request.MemberIdPadding.HasValue && request.MemberIdPadding.Value > 0)
                setting.MemberIdPadding = request.MemberIdPadding.Value;

            if (!string.IsNullOrWhiteSpace(request.MemberIdDelimiter))
                setting.MemberIdDelimiter = request.MemberIdDelimiter.Trim();

            if (request.RequireConfirmedEmailToLogin.HasValue)
                setting.RequireConfirmedEmailToLogin = request.RequireConfirmedEmailToLogin.Value;

            if (request.EnableUserDeletion.HasValue)
                setting.EnableUserDeletion = request.EnableUserDeletion.Value;

            // Persist title and suffix preferences to durable system config
            var durableConfig = await _dbContext.BcpRegistrationFormFields
                .FirstOrDefaultAsync(f => f.FieldKey == "__user_settings__");

            bool curEnableTitle = true;
            string curTitles = "Mr., Mrs., Ms., Dr., Prof., Engr., Chief, Rev., Pastor";
            bool curEnableSuffix = true;
            bool curEnableKpiEvaluations = true;
            bool curEnablePublicLeaderboard = true;
            string curDefaultKpiPeriodCycle = "Quarterly";
            int curKpiPassingScore = 70;

            if (durableConfig != null && !string.IsNullOrWhiteSpace(durableConfig.OptionsJson))
            {
                try
                {
                    using var doc = JsonDocument.Parse(durableConfig.OptionsJson);
                    if (doc.RootElement.TryGetProperty("enableTitle", out var et)) curEnableTitle = et.GetBoolean();
                    if (doc.RootElement.TryGetProperty("preFilledTitles", out var pt)) curTitles = pt.GetString() ?? curTitles;
                    if (doc.RootElement.TryGetProperty("enableSuffix", out var es)) curEnableSuffix = es.GetBoolean();
                    if (doc.RootElement.TryGetProperty("enableKpiEvaluations", out var ek)) curEnableKpiEvaluations = ek.GetBoolean();
                    if (doc.RootElement.TryGetProperty("enablePublicLeaderboard", out var el)) curEnablePublicLeaderboard = el.GetBoolean();
                    if (doc.RootElement.TryGetProperty("defaultKpiPeriodCycle", out var dc)) curDefaultKpiPeriodCycle = dc.GetString() ?? curDefaultKpiPeriodCycle;
                    if (doc.RootElement.TryGetProperty("kpiPassingScore", out var kp)) curKpiPassingScore = kp.GetInt32();
                }
                catch { }
            }

            if (request.EnableTitle.HasValue) curEnableTitle = request.EnableTitle.Value;
            if (!string.IsNullOrWhiteSpace(request.PreFilledTitles)) curTitles = request.PreFilledTitles.Trim();
            if (request.EnableSuffix.HasValue) curEnableSuffix = request.EnableSuffix.Value;
            if (request.EnableKpiEvaluations.HasValue) curEnableKpiEvaluations = request.EnableKpiEvaluations.Value;
            if (request.EnablePublicLeaderboard.HasValue) curEnablePublicLeaderboard = request.EnablePublicLeaderboard.Value;
            if (!string.IsNullOrWhiteSpace(request.DefaultKpiPeriodCycle)) curDefaultKpiPeriodCycle = request.DefaultKpiPeriodCycle.Trim();
            if (request.KpiPassingScore.HasValue && request.KpiPassingScore.Value > 0) curKpiPassingScore = request.KpiPassingScore.Value;

            var optionsJson = JsonSerializer.Serialize(new
            {
                enableTitle = curEnableTitle,
                preFilledTitles = curTitles,
                enableSuffix = curEnableSuffix,
                enableKpiEvaluations = curEnableKpiEvaluations,
                enablePublicLeaderboard = curEnablePublicLeaderboard,
                defaultKpiPeriodCycle = curDefaultKpiPeriodCycle,
                kpiPassingScore = curKpiPassingScore
            });

            if (durableConfig == null)
            {
                durableConfig = new BcpRegistrationFormField
                {
                    Id = Guid.NewGuid(),
                    FieldKey = "__user_settings__",
                    Label = "User Management Settings Configuration",
                    FieldType = "system_config",
                    IsActive = false,
                    SortOrder = -998,
                    OptionsJson = optionsJson,
                    CreatedAtUtc = DateTime.UtcNow
                };
                _dbContext.BcpRegistrationFormFields.Add(durableConfig);
            }
            else
            {
                durableConfig.OptionsJson = optionsJson;
                durableConfig.UpdatedAtUtc = DateTime.UtcNow;
            }

            await _dbContext.SaveChangesAsync();

            await LogActivityAsync("Configure User Settings", $"Updated user settings (EnableTitle={curEnableTitle}, EnableSuffix={curEnableSuffix}, Format='{setting.MemberIdFormat}')", null, null);

            var previews = await _memberIdGenerator.GetFormatPreviewsAsync(
                setting.MemberIdPrefix,
                setting.MemberIdNextNumber,
                setting.MemberIdPadding,
                setting.MemberIdDelimiter);

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                enableTitle = curEnableTitle,
                preFilledTitles = curTitles,
                enableSuffix = curEnableSuffix,
                memberIdFormat = setting.MemberIdFormat,
                memberIdPrefix = setting.MemberIdPrefix,
                nextNumber = setting.MemberIdNextNumber,
                padding = setting.MemberIdPadding,
                delimiter = setting.MemberIdDelimiter,
                requireConfirmedEmailToLogin = setting.RequireConfirmedEmailToLogin,
                enableUserDeletion = setting.EnableUserDeletion,
                previews
            }, "User management settings saved successfully."));
        }

        /// <summary>
        /// Generates real-time format previews based on custom transient parameters.
        /// </summary>
        [HttpGet("member-id-config/preview")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> PreviewMemberIdFormats([FromQuery] string? prefix, [FromQuery] int? startNumber, [FromQuery] int? padding, [FromQuery] string? delimiter)
        {
            var previews = await _memberIdGenerator.GetFormatPreviewsAsync(prefix, startNumber, padding, delimiter);
            return Ok(ApiResponse<object>.SuccessResponse(previews, "Member ID format previews generated."));
        }

        // =========================================================================
        // 7. OTP VERIFICATION ENDPOINTS (EMAIL & PHONE)
        // =========================================================================

        /// <summary>
        /// Sends a 6-digit email confirmation OTP to the member.
        /// </summary>
        [HttpPost("{id}/send-email-otp")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only,Member")]
        public async Task<IActionResult> SendEmailOtp(string id)
        {
            var user = await _userManager.FindByIdAsync(id);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("Member account not found."));
            if (string.IsNullOrWhiteSpace(user.Email)) return BadRequest(ApiResponse<object>.FailureResponse("Member does not have a registered email address."));

            var result = await _otpService.SendEmailOtpAsync(user.Id, user.Email);
            if (!result.Success)
            {
                return BadRequest(ApiResponse<object>.FailureResponse(result.Message));
            }

            await LogActivityAsync("Send Email OTP", $"Dispatched email verification OTP to '{user.FullName}' ({user.Email})", user.Id, user.FullName);
            return Ok(ApiResponse<object>.SuccessResponse(new { retryAfterSeconds = result.RetryAfterSeconds }, result.Message));
        }

        /// <summary>
        /// Verifies a 6-digit email confirmation OTP.
        /// </summary>
        [HttpPost("{id}/verify-email-otp")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only,Member")]
        public async Task<IActionResult> VerifyEmailOtp(string id, [FromBody] VerifyOtpRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.OtpCode))
                return BadRequest(ApiResponse<object>.FailureResponse("6-digit OTP code is required."));

            var result = await _otpService.VerifyEmailOtpAsync(id, request.OtpCode);
            if (!result.Success)
            {
                return BadRequest(ApiResponse<object>.FailureResponse(result.Message));
            }

            var user = await _userManager.FindByIdAsync(id);
            await LogActivityAsync("Verify Email OTP", $"Verified email address for '{user?.FullName}'", id, user?.FullName);

            await NotifyUserAsync(
                id,
                "Email Address Verified",
                $"Your email address '{user?.Email}' was verified successfully.",
                "/identity/console/account?tab=overview",
                NotificationSeverity.Success,
                "mark_email_read"
            );

            return Ok(ApiResponse<object>.SuccessResponse(new { emailConfirmed = true }, result.Message));
        }

        /// <summary>
        /// Sends a 6-digit SMS phone confirmation OTP to the member.
        /// </summary>
        [HttpPost("{id}/send-phone-otp")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only,Member")]
        public async Task<IActionResult> SendPhoneOtp(string id)
        {
            var user = await _userManager.FindByIdAsync(id);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("Member account not found."));
            if (string.IsNullOrWhiteSpace(user.PhoneNumber)) return BadRequest(ApiResponse<object>.FailureResponse("Member does not have a registered phone number."));

            var result = await _otpService.SendPhoneOtpAsync(user.Id, user.PhoneNumber);
            if (!result.Success)
            {
                return BadRequest(ApiResponse<object>.FailureResponse(result.Message));
            }

            await LogActivityAsync("Send Phone OTP", $"Dispatched phone verification OTP via SMS to '{user.FullName}' ({user.PhoneNumber})", user.Id, user.FullName);
            return Ok(ApiResponse<object>.SuccessResponse(new { retryAfterSeconds = result.RetryAfterSeconds }, result.Message));
        }

        /// <summary>
        /// Verifies a 6-digit phone confirmation OTP.
        /// </summary>
        [HttpPost("{id}/verify-phone-otp")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only,Member")]
        public async Task<IActionResult> VerifyPhoneOtp(string id, [FromBody] VerifyOtpRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.OtpCode))
                return BadRequest(ApiResponse<object>.FailureResponse("6-digit OTP code is required."));

            var result = await _otpService.VerifyPhoneOtpAsync(id, request.OtpCode);
            if (!result.Success)
            {
                return BadRequest(ApiResponse<object>.FailureResponse(result.Message));
            }

            var user = await _userManager.FindByIdAsync(id);
            await LogActivityAsync("Verify Phone OTP", $"Verified phone number for '{user?.FullName}'", id, user?.FullName);

            await NotifyUserAsync(
                id,
                "Phone Number Verified",
                $"Your mobile phone number '{user?.PhoneNumber}' was verified successfully.",
                "/identity/console/account?tab=overview",
                NotificationSeverity.Success,
                "verified"
            );

            return Ok(ApiResponse<object>.SuccessResponse(new { phoneNumberConfirmed = true }, result.Message));
        }

        /// <summary>
        /// Allows administrator to toggle verification status directly.
        /// </summary>
        [HttpPost("{id}/toggle-verification")]
        [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,Identity Manager,UserManager,User Manager,GlobalEditor,Global Editor,FeatureEditor,Feature Editor,ReadOnly,Read Only")]
        public async Task<IActionResult> ToggleVerification(string id, [FromBody] ToggleVerificationRequest request)
        {
            var user = await _userManager.FindByIdAsync(id);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("Member not found."));

            if (request.Target?.ToLowerInvariant() == "phone")
            {
                user.PhoneNumberConfirmed = request.IsVerified;
                await _userManager.UpdateAsync(user);
                await LogActivityAsync("Toggle Verification", $"Admin set phone verified to {request.IsVerified} for '{user.FullName}'", user.Id, user.FullName);
            }
            else
            {
                user.EmailConfirmed = request.IsVerified;
                await _userManager.UpdateAsync(user);
                await LogActivityAsync("Toggle Verification", $"Admin set email verified to {request.IsVerified} for '{user.FullName}'", user.Id, user.FullName);
            }

            // In-app notification to member
            await NotifyUserAsync(user.Id, "Verification Status Updated",
                request.IsPhone
                    ? $"Your phone number verification status has been marked as {(request.IsVerified ? "Verified" : "Unverified")} by administration."
                    : $"Your email address verification status has been marked as {(request.IsVerified ? "Verified" : "Unverified")} by administration.",
                "/users/workspace/security",
                request.IsVerified ? NotificationSeverity.Success : NotificationSeverity.Failed,
                "verified");

            return Ok(ApiResponse<object>.SuccessResponse(new { user.EmailConfirmed, user.PhoneNumberConfirmed }, "Verification status updated."));
        }

        private async Task NotifyUserAsync(string userId, string title, string message, string actionUrl = "/users/workspace/overview", NotificationSeverity severity = NotificationSeverity.Update, string icon = "info")
        {
            try
            {
                if (_notificationDispatcher != null)
                {
                    await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                    {
                        TargetType = NotificationDispatchTarget.SingleUser,
                        TargetUserId = userId,
                        Title = title,
                        Message = message,
                        ActionUrl = actionUrl,
                        Module = "User Management",
                        Icon = icon,
                        Category = BcpMessageCategory.Account,
                        Priority = BcpMessagePriority.Normal,
                        Severity = severity,
                        Channels = NotificationChannels.InApp
                    });
                }
                else
                {
                    var notif = new BcpNotification
                    {
                        Id = Guid.NewGuid(),
                        UserId = userId,
                        Title = title,
                        Message = message,
                        ActionUrl = actionUrl,
                        Module = "User Management",
                        Icon = icon,
                        Category = BcpMessageCategory.Account,
                        Priority = BcpMessagePriority.Normal,
                        Severity = severity,
                        CreatedAt = DateTime.UtcNow,
                        IsRead = false
                    };
                    _dbContext.BcpNotifications.Add(notif);
                    await _dbContext.SaveChangesAsync();

                    if (_hubContext != null)
                    {
                        await _hubContext.Clients.Group($"user_{userId}").SendAsync("ReceiveNotification", notif);
                    }
                }
            }
            catch
            {
                // Non-fatal notification failure
            }
        }

        private async Task NotifyAdministratorsAsync(string title, string message, string actionUrl = "/users/console/list", NotificationSeverity severity = NotificationSeverity.Update, string icon = "person")
        {
            try
            {
                var adminUserIds = await (from ur in _dbContext.UserRoles
                                          join r in _dbContext.Roles on ur.RoleId equals r.Id
                                          where r.Name == "Admin" || r.Name == "SuperAdmin" || r.Name == "IdentityManager" || r.Name == "UserManager"
                                          select ur.UserId).Distinct().ToListAsync();

                var notifications = adminUserIds.Select(adminId => new BcpNotification
                {
                    Id = Guid.NewGuid(),
                    UserId = adminId,
                    Title = title,
                    Message = message,
                    ActionUrl = actionUrl,
                    Module = "User Management",
                    Icon = icon,
                    Category = BcpMessageCategory.Account,
                    Priority = BcpMessagePriority.Normal,
                    Severity = severity,
                    CreatedAt = DateTime.UtcNow,
                    IsRead = false
                }).ToList();

                if (notifications.Count > 0)
                {
                    _dbContext.BcpNotifications.AddRange(notifications);
                    await _dbContext.SaveChangesAsync();

                    if (_hubContext != null)
                    {
                        foreach (var notif in notifications)
                        {
                            await _hubContext.Clients.Group($"user_{notif.UserId}").SendAsync("ReceiveNotification", notif);
                        }
                    }
                }
            }
            catch
            {
                // Non-fatal notification failure
            }
        }

        private async Task QueueEmailAsync(string recipientEmail, string recipientName, string subject, string htmlBody, BcpMessageCategory category = BcpMessageCategory.General, BcpMessagePriority priority = BcpMessagePriority.Normal, string? relatedUserId = null)
        {
            try
            {
                if (string.IsNullOrWhiteSpace(recipientEmail)) return;

                if (_notificationDispatcher != null)
                {
                    await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                    {
                        TargetType = NotificationDispatchTarget.SingleUser,
                        TargetUserId = relatedUserId,
                        RecipientEmail = recipientEmail.Trim(),
                        RecipientName = recipientName?.Trim() ?? string.Empty,
                        Title = subject,
                        Message = subject,
                        EmailSubject = subject,
                        EmailHtmlBody = htmlBody,
                        Category = category,
                        Priority = priority,
                        Channels = NotificationChannels.Email,
                        SendEmailCopy = true
                    });
                }
            }
            catch
            {
                // Non-fatal email queueing
            }
        }

        /// <summary>
        /// Logs a business activity or administrative database change into [dbo].[BcpActivityLogs].
        /// </summary>
        /// <param name="actionType">The high-level action category (e.g., 'Update Profile', 'Create User').</param>
        /// <param name="description">Human-readable description including property diffs ('old' ➔ 'new').</param>
        /// <param name="targetProfileId">The user ID affected by this change, if applicable.</param>
        /// <param name="targetFullName">The full name of the user affected by this change.</param>
        /// <param name="metadataJson">Optional JSON metadata capturing property diffs or structured state.</param>
        private async Task LogActivityAsync(string actionType, string description, string? targetProfileId, string? targetFullName, string? metadataJson = null)
        {
            try
            {
                var currentUserId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
                var currentUserName = User.Identity?.Name ?? "Administrator";
                var currentUserEmail = User.FindFirst(ClaimTypes.Email)?.Value
                    ?? User.FindFirst("email")?.Value
                    ?? (User.Identity?.Name?.Contains('@') == true ? User.Identity.Name : null);
                var ip = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "127.0.0.1";
                var systemId = Request.Headers["X-System-Id"].FirstOrDefault()
                    ?? Request.Headers["X-Device-Id"].FirstOrDefault();
                var userAgent = Request.Headers["User-Agent"].FirstOrDefault();

                var desc = description.Length > 1000 ? description.Substring(0, 997) + "..." : description;

                _dbContext.BcpActivityLogs.Add(new BcpActivityLog
                {
                    Id = Guid.CreateVersion7(),
                    ActionType = actionType,
                    Description = desc,
                    PerformedByProfileId = currentUserId,
                    PerformedByFullName = currentUserName,
                    PerformedByUserEmail = currentUserEmail,
                    TargetProfileId = targetProfileId,
                    TargetFullName = targetFullName,
                    Module = "User Management",
                    IpAddress = ip,
                    SystemId = systemId,
                    UserAgent = userAgent,
                    MetadataJson = metadataJson,
                    Date = DateTime.UtcNow
                });
                await _dbContext.SaveChangesAsync();
            }
            catch
            {
                // Silent fail for non-critical telemetry
            }
        }
    }

    // =========================================================================
    // DTO REQUEST MODELS
    // =========================================================================

    public class UpdateMemberIdConfigRequest
    {
        public string? ActiveFormat { get; set; }
        public string? Prefix { get; set; }
        public int? NextNumber { get; set; }
        public int? Padding { get; set; }
        public string? Delimiter { get; set; }
        public bool? RequireConfirmedEmailToLogin { get; set; }
        public bool? EnableUserDeletion { get; set; }
    }

    public class VerifyOtpRequest
    {
        public string OtpCode { get; set; } = string.Empty;
    }

    public class ToggleVerificationRequest
    {
        public string Target { get; set; } = "email"; // "email" or "phone"
        public bool IsVerified { get; set; }
        public bool IsPhone => string.Equals(Target, "phone", StringComparison.OrdinalIgnoreCase);
    }

    public class CreateUserRequest
    {
        public string Email { get; set; } = string.Empty;
        public string? Password { get; set; }
        public string? FirstName { get; set; }
        public string? LastName { get; set; }
        public string? Title { get; set; }
        public string? Suffix { get; set; }
        public GenderStatus? Gender { get; set; }
        public string? PhoneNumber { get; set; }
        public string? MemberId { get; set; }
        public string? Designation { get; set; }
        public string? Role { get; set; } = "Member";
        public Guid? UserGroupId { get; set; }
        public Guid? BcpUserCategoryId { get; set; }
        public DateTime? JoinDate { get; set; }
        public bool? MustChangePassword { get; set; } = true;
        public bool CreateWithoutPassword { get; set; } = false;
    }

    public class AdminResetPasswordRequest
    {
        public string NewPassword { get; set; } = string.Empty;
        public bool? MustChangePassword { get; set; } = true;
        public bool? SendEmailNotification { get; set; } = true;
    }

    public class UpdateUserProfileRequest
    {
        public string? FirstName { get; set; }
        public string? LastName { get; set; }
        public string? Email { get; set; }
        public string? Title { get; set; }
        public string? Suffix { get; set; }
        public GenderStatus? Gender { get; set; }
        public string? PhoneNumber { get; set; }
        public string? MemberId { get; set; }
        public string? Designation { get; set; }
        public string? AvatarUrl { get; set; }
        public string? Role { get; set; }
        public Guid? BcpUserCategoryId { get; set; }
        public Guid? UserGroupId { get; set; }
    }

    public class UpdateUserSettingsRequest
    {
        public bool? EnableTitle { get; set; }
        public string? PreFilledTitles { get; set; }
        public bool? EnableSuffix { get; set; }
        public bool? EnableKpiEvaluations { get; set; }
        public bool? EnablePublicLeaderboard { get; set; }
        public string? DefaultKpiPeriodCycle { get; set; }
        public int? KpiPassingScore { get; set; }
        public string? MemberIdFormat { get; set; }
        public string? MemberIdPrefix { get; set; }
        public int? MemberIdNextNumber { get; set; }
        public int? MemberIdPadding { get; set; }
        public string? MemberIdDelimiter { get; set; }
        public bool? RequireConfirmedEmailToLogin { get; set; }
        public bool? EnableUserDeletion { get; set; }
    }

    public class UpdateUserStatusRequest
    {
        public bool IsActive { get; set; }
        public string? Status { get; set; }
    }

    public class AssignCategoryRequest
    {
        public Guid CategoryId { get; set; }
    }

    public class AddNoteRequest
    {
        public string Note { get; set; } = string.Empty;
    }

    public class BatchScoreSubmissionRequest
    {
        public string ProfileId { get; set; } = string.Empty;
        public string Period { get; set; } = string.Empty;
        public List<KpiScoreItem>? Scores { get; set; } = new();

        public Guid? IndicatorId { get; set; }
        public decimal? Score { get; set; }
        public string? Remarks { get; set; }
        public string? Notes { get; set; }
    }

    public class KpiScoreItem
    {
        public Guid IndicatorId { get; set; }
        public decimal Score { get; set; }
        public string? Remarks { get; set; }
    }

    public class CreateKpiPeriodRequest
    {
        public string Title { get; set; } = string.Empty;
        public string? Description { get; set; }
        public bool? IsActive { get; set; }
    }

    public class CreateUserCategoryRequest
    {
        public string Name { get; set; } = string.Empty;
        public string? Description { get; set; }
        public string? ColorCode { get; set; }
        public string? Icon { get; set; }
        public int SortOrder { get; set; }
        public bool? IsActive { get; set; }
    }

    public class CreateKpiIndicatorRequest
    {
        public string Title { get; set; } = string.Empty;
        public string? Description { get; set; }
        public decimal MaxScore { get; set; } = 100;
        public decimal Weight { get; set; } = 1.0m;
        public string? Category { get; set; } = "General";
        public int SortOrder { get; set; }
        public bool? IsActive { get; set; }
    }
}
