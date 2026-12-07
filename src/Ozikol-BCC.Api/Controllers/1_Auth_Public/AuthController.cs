using System;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Ozikol_BCC.Api.Models;
using Ozikol.MasterDomain.Models;
using Ozikol.MasterPersistence.EF.MasterSQL;
using Ozikol_BCC.Application.Common;
using Ozikol_BCC.Application.Interfaces.Services;
using Ozikol_BCC.Domain.Constants;
using Ozikol_BCC.Domain.Models;
using Ozikol_BCC.Infrastructure.Services.Recaptcha;
using Ozikol_BCC.Infrastructure.TenantSupport;
using Ozikol_BCC.Persistence.EF.SQL;
using static Ozikol_BCC.Domain.Enum.Enum;

namespace Ozikol_BCC.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [Tags("2. Authentication & Authorization")]
    [EnableRateLimiting("auth-limit")]
    public class AuthController : ControllerBase
    {
        private readonly IMediator _mediator;
        private readonly UserManager<Profile> _userManager;
        private readonly SignInManager<Profile> _signInManager;
        private readonly IConfiguration _configuration;
        private readonly ILogger<AuthController> _logger;
        private readonly ITenantProvider? _tenantProvider;
        private readonly MasterCatalogDbContext? _masterCatalogDbContext;
        private readonly DashboardDbContext? _dbContext;
        private readonly Ozikol_BCC.Application.Services.IMemberIdGeneratorService? _memberIdGenerator;
        private readonly Ozikol_BCC.Application.Services.IOtpVerificationService? _otpService;
        private readonly IServiceScopeFactory? _serviceScopeFactory;
        private readonly IRecaptchaService? _recaptchaService;
        private readonly ITenantFeatureGateService? _featureGateService;
        private readonly ICentralNotificationDispatcher? _notificationDispatcher;

        public AuthController(
            IMediator mediator,
            UserManager<Profile> userManager,
            SignInManager<Profile> signInManager,
            IConfiguration configuration,
            ILogger<AuthController> logger,
            ITenantProvider? tenantProvider = null,
            MasterCatalogDbContext? masterCatalogDbContext = null,
            DashboardDbContext? dbContext = null,
            Ozikol_BCC.Application.Services.IMemberIdGeneratorService? memberIdGenerator = null,
            Ozikol_BCC.Application.Services.IOtpVerificationService? otpService = null,
            IServiceScopeFactory? serviceScopeFactory = null,
            IRecaptchaService? recaptchaService = null,
            ITenantFeatureGateService? featureGateService = null,
            ICentralNotificationDispatcher? notificationDispatcher = null)
        {
            _mediator = mediator;
            _userManager = userManager;
            _signInManager = signInManager;
            _configuration = configuration;
            _logger = logger;
            _tenantProvider = tenantProvider;
            _masterCatalogDbContext = masterCatalogDbContext;
            _dbContext = dbContext;
            _memberIdGenerator = memberIdGenerator;
            _otpService = otpService;
            _serviceScopeFactory = serviceScopeFactory;
            _recaptchaService = recaptchaService;
            _featureGateService = featureGateService;
            _notificationDispatcher = notificationDispatcher;
        }

        private static EffectiveUserPermissionsDto ComputeEffectivePermissions(List<string> roles)
        {
            var isSuperAdmin = roles.Any(r => string.Equals(r, "SuperAdmin", StringComparison.OrdinalIgnoreCase));
            var isAdmin = isSuperAdmin || roles.Any(r => string.Equals(r, "Admin", StringComparison.OrdinalIgnoreCase));
            var hasGlobalEdit = isSuperAdmin || isAdmin || roles.Any(r =>
                string.Equals(r, "GlobalEditor", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(r, "Global Editor", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(r, "GlobalEdit", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(r, "Global Edit", StringComparison.OrdinalIgnoreCase));

            var features = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

            foreach (var role in roles)
            {
                if (role.StartsWith("FeatureEdit:", StringComparison.OrdinalIgnoreCase))
                {
                    var code = role["FeatureEdit:".Length..].Trim();
                    features[code] = "FeatureEdit";
                }
                else if (role.StartsWith("ReadOnly:", StringComparison.OrdinalIgnoreCase))
                {
                    var code = role["ReadOnly:".Length..].Trim();
                    if (!features.ContainsKey(code) || features[code] != "FeatureEdit")
                    {
                        features[code] = "ReadOnly";
                    }
                }
                else if (role.StartsWith("Feature:", StringComparison.OrdinalIgnoreCase))
                {
                    var rest = role["Feature:".Length..].Trim();
                    if (rest.EndsWith(":ReadOnly", StringComparison.OrdinalIgnoreCase))
                    {
                        var code = rest[..^":ReadOnly".Length].Trim();
                        if (!features.ContainsKey(code) || features[code] != "FeatureEdit")
                        {
                            features[code] = "ReadOnly";
                        }
                    }
                    else if (rest.EndsWith(":Edit", StringComparison.OrdinalIgnoreCase))
                    {
                        var code = rest[..^":Edit".Length].Trim();
                        features[code] = "FeatureEdit";
                    }
                    else
                    {
                        features[rest] = "FeatureEdit";
                    }
                }
            }

            var canAccessAdminConsole = isSuperAdmin || isAdmin || hasGlobalEdit || features.Count > 0 || roles.Any(r => new[]
            {
                "IdentityManager", "Identity Manager",
                "UserManager", "User Manager",
                "CmsStudioManager", "CMS Studio Manager",
                "CmsManager", "ContentManager", "CommerceManager",
                "GlobalEditor", "Global Editor",
                "FeatureEditor", "Feature Editor",
                "ReadOnly", "Read Only",
                "Editor"
            }.Contains(r, StringComparer.OrdinalIgnoreCase));

            return new EffectiveUserPermissionsDto
            {
                IsSuperAdmin = isSuperAdmin,
                IsAdmin = isAdmin,
                HasGlobalEdit = hasGlobalEdit,
                CanAccessAdminConsole = canAccessAdminConsole,
                Features = features
            };
        }

        [HttpGet("me")]
        [Authorize]
        [DisableRateLimiting]
        public async Task<IActionResult> GetCurrentUserSession()
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (string.IsNullOrEmpty(userId))
                return Unauthorized(ApiResponse<object>.FailureResponse("Session invalid or user claim missing."));

            var user = await _userManager.FindByIdAsync(userId);
            if (user == null || user.UserStatus == UserStatus.Suspended || user.UserStatus == UserStatus.Deleted)
                return Unauthorized(ApiResponse<object>.FailureResponse("User account is inactive or not found."));

            var currentRoles = (await _userManager.GetRolesAsync(user))?.ToList() ?? new List<string>();
            var resolvedTenantKey = _tenantProvider?.CurrentTenant;
            var freshToken = await GenerateJwtTokenAsync(user, resolvedTenantKey, currentRoles);

            var effectivePerms = ComputeEffectivePermissions(currentRoles);
            var licensedFeatures = new List<string>();
            if (!string.IsNullOrEmpty(resolvedTenantKey) && _featureGateService != null)
            {
                try
                {
                    var ent = await _featureGateService.GetTenantFeatureEntitlementsAsync(resolvedTenantKey);
                    licensedFeatures = ent.ActiveFeatureCodes.ToList();
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Could not resolve dynamic tenant features for {TenantKey}", resolvedTenantKey);
                }
            }

            string userGroupName = "Member";
            if (_dbContext != null)
            {
                if (user.BcpUserGroupId.HasValue)
                {
                    userGroupName = await _dbContext.BcpUserGroups
                        .Where(g => g.Id == user.BcpUserGroupId.Value)
                        .Select(g => g.Name)
                        .FirstOrDefaultAsync() ?? (currentRoles.Contains("SuperAdmin") ? "Super Administrator" : (currentRoles.Contains("Admin") ? "Administrator" : "Member"));
                }
                else
                {
                    userGroupName = currentRoles.Contains("SuperAdmin") ? "Super Administrator" : (currentRoles.Contains("Admin") ? "Administrator" : "Member");
                }
            }

            var data = new
            {
                UserId = user.Id,
                Email = user.Email ?? string.Empty,
                FullName = $"{user.FirstName} {user.LastName}".Trim(),
                AvatarUrl = user.AvatarUrl,
                MemberId = user.MemberId,
                Designation = user.Designation,
                Roles = currentRoles,
                UserGroupName = userGroupName,
                UserGroupId = user.BcpUserGroupId,
                IsAdmin = effectivePerms.IsAdmin,
                EffectivePermissions = effectivePerms,
                LicensedTenantFeatures = licensedFeatures,
                Token = freshToken
            };

            return Ok(ApiResponse<object>.SuccessResponse(data, "Live user session verified and refreshed."));
        }

        [HttpPost("login")]
        [AllowAnonymous]
        public async Task<IActionResult> Login([FromBody] LoginRequestModel model)
        {
            if (string.IsNullOrWhiteSpace(model.Email) || string.IsNullOrWhiteSpace(model.Password))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Email and Password are required."));
            }

            _logger.LogInformation("🔑 [AuthController.Login] Attempting login for [{Email}].", model.Email);

            string? resolvedTenantKey = _tenantProvider?.CurrentTenant;
            string? resolvedOrgName = null;

            // If no specific tenant domain was resolved, auto-route across Master Catalog and Tenant DBs
            if (string.IsNullOrEmpty(resolvedTenantKey) && _masterCatalogDbContext != null)
            {
                var cleanEmail = model.Email.Trim().ToLowerInvariant();
                var matchedTenant = await _masterCatalogDbContext.MasterTenantCatalogs
                    .FirstOrDefaultAsync(t => t.IsActive && t.AdminEmail != null && t.AdminEmail.ToLower() == cleanEmail);

                if (matchedTenant != null)
                {
                    resolvedTenantKey = matchedTenant.TenantKey;
                    resolvedOrgName = matchedTenant.OrganizationName;
                }
                else if (_serviceScopeFactory != null)
                {
                    var activeTenants = await _masterCatalogDbContext.MasterTenantCatalogs.Where(t => t.IsActive).ToListAsync();
                    foreach (var t in activeTenants)
                    {
                        using var scope = _serviceScopeFactory.CreateScope();
                        var scopedTenantProvider = scope.ServiceProvider.GetRequiredService<ITenantProvider>();
                        using var tScope = scopedTenantProvider.BeginScope(t.TenantKey);
                        var scopedUserManager = scope.ServiceProvider.GetRequiredService<UserManager<Profile>>();
                        var foundUser = await scopedUserManager.FindByEmailAsync(model.Email);
                        if (foundUser != null)
                        {
                            resolvedTenantKey = t.TenantKey;
                            resolvedOrgName = t.OrganizationName;
                            break;
                        }
                    }
                }
            }

            using var execScope = (!string.IsNullOrEmpty(resolvedTenantKey) && _serviceScopeFactory != null)
                ? _serviceScopeFactory.CreateScope()
                : null;

            var activeTenantProvider = execScope?.ServiceProvider.GetService<ITenantProvider>() ?? _tenantProvider;
            using var activeTenantScope = (!string.IsNullOrEmpty(resolvedTenantKey) && activeTenantProvider != null)
                ? activeTenantProvider.BeginScope(resolvedTenantKey)
                : null;

            var activeUserManager = execScope?.ServiceProvider.GetService<UserManager<Profile>>() ?? _userManager;
            var activeSignInManager = execScope?.ServiceProvider.GetService<SignInManager<Profile>>() ?? _signInManager;
            var activeDbContext = execScope?.ServiceProvider.GetService<DashboardDbContext>() ?? _dbContext;

            var user = await activeUserManager.FindByEmailAsync(model.Email);
            if (user == null || user.IsDeleted || user.UserStatus == UserStatus.Deleted)
            {
                _logger.LogWarning("❌ [Login] User not found or archived for email: {Email}", model.Email);

                // Audit unknown-email login attempt as Suspicious without leaking email existence to caller
                if (activeDbContext != null)
                {
                    var unknownCtx = Ozikol_BCC.Application.Common.ClientContextHelper.Resolve(HttpContext);
                    var compactUa = UserAgentParser.Parse(unknownCtx.UserAgent ?? Request.Headers.UserAgent.ToString()).FriendlyDeviceTitle;
                    activeDbContext.BcpLoginAuditLogs.Add(new BcpLoginAuditLog
                    {
                        Id = Guid.CreateVersion7(),
                        UserId = null,
                        Email = (model.Email ?? string.Empty).Trim(),
                        IpAddress = unknownCtx.IpAddress,
                        SystemId = unknownCtx.SystemId,
                        Status = "Failed (Invalid Credentials)",
                        UserAgent = compactUa,
                        Timestamp = DateTime.UtcNow
                    });
                    await activeDbContext.SaveChangesAsync();
                }

                return Unauthorized(ApiResponse<object>.FailureResponse("Invalid email or password credentials."));
            }

            if (user.UserStatus == UserStatus.Suspended)
            {
                return StatusCode(403, ApiResponse<object>.FailureResponse("Your workspace access has been temporarily suspended by administration."));
            }

            var passwordValid = await activeUserManager.CheckPasswordAsync(user, model.Password);
            _logger.LogInformation("🔑 [Login] CheckPasswordAsync for {Email}: Valid={Valid}, LockoutEnd={LockoutEnd}, AccessFailedCount={FailedCount}, UserStatus={Status}", 
                user.Email, passwordValid, user.LockoutEnd, user.AccessFailedCount, user.UserStatus);

            if (passwordValid && user.UserStatus != UserStatus.Suspended)
            {
                // Auto-clear temporary lockout when genuine password is provided
                if (user.LockoutEnd != null || user.AccessFailedCount > 0)
                {
                    await activeUserManager.SetLockoutEndDateAsync(user, null);
                    await activeUserManager.ResetAccessFailedCountAsync(user);
                }
            }

            var clientContext = Ozikol_BCC.Application.Common.ClientContextHelper.Resolve(HttpContext);
            var ipAddress = clientContext.IpAddress;
            var systemId = clientContext.SystemId;
            var userAgent = clientContext.UserAgent ?? Request.Headers.UserAgent.ToString();

            var result = await activeSignInManager.CheckPasswordSignInAsync(user, model.Password, lockoutOnFailure: !passwordValid);
            _logger.LogInformation("🔑 [Login] CheckPasswordSignInAsync result: Succeeded={Succeeded}, IsLockedOut={IsLockedOut}, IsNotAllowed={IsNotAllowed}, RequiresTwoFactor={RequiresTwoFactor}",
                result.Succeeded, result.IsLockedOut, result.IsNotAllowed, result.RequiresTwoFactor);
            if (result.IsLockedOut)
            {
                // Audit Lockout (Critical)
                if (activeDbContext != null)
                {
                    activeDbContext.BcpLoginAuditLogs.Add(new BcpLoginAuditLog
                    {
                        Id = Guid.CreateVersion7(),
                        UserId = user.Id,
                        Email = user.Email!,
                        IpAddress = ipAddress,
                        SystemId = systemId,
                        Status = "Locked Out",
                        UserAgent = userAgent,
                        Timestamp = DateTime.UtcNow
                    });
                    await activeDbContext.SaveChangesAsync();
                }

                // Compute remaining lockout seconds for live frontend countdown
                var lockEnd = user.LockoutEnd?.UtcDateTime ?? DateTime.UtcNow.AddMinutes(15);
                var secondsRemaining = Math.Max(1, (int)(lockEnd - DateTime.UtcNow).TotalSeconds);

                return StatusCode(423, ApiResponse<object>.FailureResponse(
                    "Account is temporarily locked out due to 3 failed login attempts. Please wait 15 minutes before trying again.",
                    data: new { isLockedOut = true, lockoutSecondsRemaining = secondsRemaining, lockoutEnd = lockEnd }));
            }

            if (!result.Succeeded)
            {
                // Re-fetch user to get fresh AccessFailedCount
                var freshUser = await activeUserManager.FindByIdAsync(user.Id);
                var failedCount = freshUser?.AccessFailedCount ?? 1;
                var remainingAttempts = Math.Max(0, 3 - failedCount);

                // Audit Failure (Suspicious)
                if (activeDbContext != null)
                {
                    activeDbContext.BcpLoginAuditLogs.Add(new BcpLoginAuditLog
                    {
                        Id = Guid.CreateVersion7(),
                        UserId = user.Id,
                        Email = user.Email!,
                        IpAddress = ipAddress,
                        SystemId = systemId,
                        Status = "Failed (Invalid Credentials)",
                        UserAgent = userAgent,
                        Timestamp = DateTime.UtcNow
                    });
                    await activeDbContext.SaveChangesAsync();
                }

                var warningMsg = remainingAttempts > 0
                    ? $"Invalid email or password credentials. {remainingAttempts} attempt{(remainingAttempts == 1 ? "" : "s")} remaining before account is temporarily locked for 15 minutes."
                    : "Invalid email or password credentials. Your account is about to be locked.";

                return Unauthorized(ApiResponse<object>.FailureResponse(warningMsg, data: new { remainingAttempts }));
            }

            // Check tenant policy: Enforce Email Confirmation and Admin Approval before login with schema resilience
            MisConfigurationSetting? tenantSetting = null;
            try
            {
                tenantSetting = activeDbContext != null ? await activeDbContext.MisConfigurationSettings.AsNoTracking().FirstOrDefaultAsync() : null;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Could not load MisConfigurationSettings for email confirmation check; continuing with standard policy.");
            }

            bool requireEmailVerification = tenantSetting?.RequireConfirmedEmailToLogin ?? false;
            if (!requireEmailVerification && activeDbContext != null)
            {
                try
                {
                    var policyField = await activeDbContext.BcpRegistrationFormFields
                        .AsNoTracking()
                        .FirstOrDefaultAsync(f => f.FieldKey == "__form_layout_policy__");
                    if (policyField != null && !string.IsNullOrWhiteSpace(policyField.OptionsJson))
                    {
                        using var policyDoc = JsonDocument.Parse(policyField.OptionsJson);
                        if (TryGetPolicyBool(policyDoc.RootElement, "RequireEmailVerification", "requireEmailVerification", out var policyVerify))
                        {
                            requireEmailVerification = policyVerify;
                        }
                    }
                }
                catch { }
            }

            bool isPrivilegedAdmin = await activeUserManager.IsInRoleAsync(user, "SuperAdmin")
                || await activeUserManager.IsInRoleAsync(user, "Admin");

            if (!isPrivilegedAdmin && requireEmailVerification && !user.EmailConfirmed)
            {
                var activeDispatcher = execScope?.ServiceProvider.GetService<ICentralNotificationDispatcher>() ?? _notificationDispatcher;
                await QueueEmailVerificationOtpAsync(user, resolvedTenantKey, activeUserManager, activeDispatcher);

                return StatusCode(403, new
                {
                    success = false,
                    message = "Email confirmation is required by workspace policy before you can sign in. A 6-digit verification code has been dispatched to your email.",
                    data = new { requiresEmailVerification = true, email = user.Email }
                });
            }

            if (!isPrivilegedAdmin && user.UserStatus == UserStatus.Pending)
            {
                return StatusCode(403, new
                {
                    success = false,
                    message = "Your account is currently pending administrator approval. You will be notified once your account is active.",
                    data = new { requiresApproval = true, email = user.Email }
                });
            }

            // --- 2FA / MFA Trust Device Check ---
            bool skipMfa = false;
            var trustToken = Request.Headers["X-Device-Trust-Token"].ToString();
            if (!string.IsNullOrEmpty(trustToken) && activeDbContext != null)
            {
                var trustedDevice = await activeDbContext.BcpUserDevices
                    .FirstOrDefaultAsync(d => d.UserId == user.Id && d.TrustToken == trustToken && d.IsTrusted && d.IsActiveSession);
                if (trustedDevice != null)
                {
                    skipMfa = true;
                    trustedDevice.LastUsedAt = DateTime.UtcNow;
                    await activeDbContext.SaveChangesAsync();
                }
            }

            // Enforce MFA if required
            bool mfaEnforced = user.TwoFactorEnabled || 
                              (tenantSetting != null && tenantSetting.MfaRequiredGlobally) ||
                              (tenantSetting != null && tenantSetting.MfaRequiredForAdmins && 
                               (await activeUserManager.IsInRoleAsync(user, "Admin") || await activeUserManager.IsInRoleAsync(user, "SuperAdmin")));

            if (mfaEnforced && !skipMfa && activeDbContext != null)
            {
                var provider = user.PreferredTwoFactorProvider;
                if (provider == BcpTwoFactorProvider.None)
                {
                    provider = BcpTwoFactorProvider.Email; // fallback
                }

                // Generate login MFA code
                var mfaOtp = Random.Shared.Next(100000, 999999).ToString();
                var expiryTicks = DateTime.UtcNow.AddMinutes(5).Ticks;
                await activeUserManager.SetAuthenticationTokenAsync(user, "OzikolMfa", "LoginMfaCode", $"{mfaOtp}:{expiryTicks}");

                // Dispatch code based on provider via unified CentralNotificationDispatcher
                var activeDispatcher = execScope?.ServiceProvider.GetService<ICentralNotificationDispatcher>() ?? _notificationDispatcher;
                if (activeDispatcher != null)
                {
                    if (provider == BcpTwoFactorProvider.Email && !string.IsNullOrWhiteSpace(user.Email))
                    {
                        await activeDispatcher.DispatchAsync(new NotificationDispatchPayload
                        {
                            TargetType = NotificationDispatchTarget.SingleUser,
                            TargetUserId = user.Id,
                            RecipientEmail = user.Email,
                            RecipientName = !string.IsNullOrWhiteSpace(user.FirstName) ? user.FirstName : user.FullName,
                            TenantKey = resolvedTenantKey,
                            Title = "Your Login Verification Code",
                            Message = $"Your 6-digit login verification code is {mfaOtp}. Valid for 5 minutes.",
                            EmailSubject = "Your Login Verification Code",
                            EmailHtmlBody = $"<p style='color:#334155; font-size:14px; line-height:1.6; margin-top:0;'>Enter the following 6-digit one-time verification passcode to complete your sign-in:</p><div style='font-size:32px; font-weight:800; color:#0050e5; padding:16px 0; letter-spacing:6px; text-align:center;'>{mfaOtp}</div><p style='color:#64748b; font-size:12px; margin-bottom:0;'>This code is valid for 5 minutes. If you did not initiate this login request, please update your password immediately.</p>",
                            Category = BcpMessageCategory.Security,
                            Priority = BcpMessagePriority.Urgent,
                            Severity = NotificationSeverity.Update,
                            EventType = BcpEventType.LoginOtp,
                            Channels = NotificationChannels.Email,
                            SendEmailCopy = true
                        });
                    }
                    else if (provider == BcpTwoFactorProvider.SMS && !string.IsNullOrEmpty(user.PhoneNumber))
                    {
                        await activeDispatcher.DispatchAsync(new NotificationDispatchPayload
                        {
                            TargetType = NotificationDispatchTarget.SingleUser,
                            TargetUserId = user.Id,
                            RecipientName = !string.IsNullOrWhiteSpace(user.FirstName) ? user.FirstName : user.FullName,
                            TenantKey = resolvedTenantKey,
                            Title = "Login Verification Code",
                            Message = $"Your verification code is {mfaOtp}. Valid for 5 minutes.",
                            SmsMessage = $"Your verification code is {mfaOtp}. Valid for 5 minutes.",
                            Category = BcpMessageCategory.Security,
                            Priority = BcpMessagePriority.Urgent,
                            Severity = NotificationSeverity.Update,
                            EventType = BcpEventType.LoginOtp,
                            Channels = NotificationChannels.Sms
                        });
                    }
                }

                activeDbContext.BcpLoginAuditLogs.Add(new BcpLoginAuditLog
                {
                    Id = Guid.CreateVersion7(),
                    UserId = user.Id,
                    Email = user.Email!,
                    IpAddress = ipAddress,
                    SystemId = systemId,
                    Status = $"MFA Challenge Pending ({provider})",
                    UserAgent = userAgent,
                    Timestamp = DateTime.UtcNow
                });

                await activeDbContext.SaveChangesAsync();

                return Ok(ApiResponse<object>.SuccessResponse(new
                {
                    RequiresMfa = true,
                    UserId = user.Id,
                    MfaProvider = provider.ToString(),
                    MfaToken = user.Id // token used to track target user
                }, "Two-factor verification challenge enqueued."));
            }

            // Reset failed login counters
            if (user.AccessFailedCount > 0 || user.LockoutEnd != null)
            {
                user.AccessFailedCount = 0;
                user.LockoutEnd = null;
                await activeUserManager.UpdateAsync(user);
            }

            // Register/Audit Successful Session
            var jwtId = Guid.NewGuid().ToString();
            if (activeDbContext != null)
            {
                // Track active sessions limit (up to 3)
                var activeSessions = await activeDbContext.BcpUserDevices
                    .Where(d => d.UserId == user.Id && d.IsActiveSession)
                    .OrderBy(d => d.LastUsedAt)
                    .ToListAsync();

                var targetIp = ipAddress ?? "127.0.0.1";
                var parsedCaller = UserAgentParser.Parse(userAgent);

                // Match existing session by exact userAgent or parsed device title
                var existingDevice = activeSessions.FirstOrDefault(d =>
                    (d.DeviceName == userAgent || UserAgentParser.Parse(d.DeviceName).FriendlyDeviceTitle == parsedCaller.FriendlyDeviceTitle)
                    && (d.IpAddress == targetIp || d.IpAddress == "127.0.0.1" || targetIp == "127.0.0.1" || d.IpAddress == "::1" || targetIp == "::1"));

                if (existingDevice != null)
                {
                    existingDevice.JwtId = jwtId;
                    existingDevice.LastUsedAt = DateTime.UtcNow;
                    existingDevice.IsTrusted = existingDevice.IsTrusted || skipMfa;

                    // Clean up any stale duplicate active records for this device
                    var staleDuplicates = activeSessions
                        .Where(d => d.Id != existingDevice.Id && UserAgentParser.Parse(d.DeviceName).FriendlyDeviceTitle == parsedCaller.FriendlyDeviceTitle);
                    foreach (var dup in staleDuplicates)
                    {
                        dup.IsActiveSession = false;
                    }
                }
                else
                {
                    if (activeSessions.Count >= 3)
                    {
                        // Terminate oldest
                        activeSessions[0].IsActiveSession = false;
                    }

                    // Add current session
                    activeDbContext.BcpUserDevices.Add(new BcpUserDevice
                    {
                        Id = Guid.CreateVersion7(),
                        UserId = user.Id,
                        DeviceName = userAgent,
                        IpAddress = targetIp,
                        TrustToken = Guid.NewGuid().ToString("N"),
                        JwtId = jwtId,
                        IsTrusted = skipMfa, // trusted if bypassed
                        CreatedAt = DateTime.UtcNow,
                        LastUsedAt = DateTime.UtcNow,
                        IsActiveSession = true
                    });
                }

                activeDbContext.BcpLoginAuditLogs.Add(new BcpLoginAuditLog
                {
                    Id = Guid.CreateVersion7(),
                    UserId = user.Id,
                    Email = user.Email!,
                    IpAddress = ipAddress,
                    SystemId = systemId,
                    Status = skipMfa ? "Success (Trusted Device)" : "Success",
                    UserAgent = userAgent,
                    Timestamp = DateTime.UtcNow
                });

                // Also record high-level workspace activity log with complete identity & client context
                activeDbContext.BcpActivityLogs.Add(new BcpActivityLog
                {
                    Id = Guid.CreateVersion7(),
                    ActionType = "LOGIN_SUCCESS",
                    Description = $"User '{user.Email}' signed in successfully.",
                    Module = "Authentication",
                    PerformedByProfileId = user.Id,
                    PerformedByFullName = $"{user.FirstName} {user.LastName}".Trim(),
                    PerformedByUserEmail = user.Email,
                    Date = DateTime.UtcNow,
                    IpAddress = ipAddress,
                    SystemId = systemId,
                    UserAgent = userAgent
                });

                // Real-time security alert notification for account sign-in
                var friendlyDevice = UserAgentParser.Parse(userAgent).FriendlyDeviceTitle;
                if (_notificationDispatcher != null)
                {
                    await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                    {
                        TargetType = NotificationDispatchTarget.SingleUser,
                        TargetUserId = user.Id,
                        TenantKey = resolvedTenantKey,
                        Title = "Security Alert: New Sign-in Detected",
                        Message = $"Your account was accessed from '{friendlyDevice}' via IP {ipAddress}.",
                        Severity = NotificationSeverity.Info,
                        Channels = NotificationChannels.InApp,
                        ActionUrl = "/identity/console/account?tab=devices",
                        Module = "Security",
                        Icon = "devices",
                        Category = BcpMessageCategory.Security,
                        Priority = BcpMessagePriority.Normal
                    });
                }
                else
                {
                    activeDbContext.BcpNotifications.Add(new BcpNotification
                    {
                        Id = Guid.CreateVersion7(),
                        UserId = user.Id,
                        Title = "Security Alert: New Sign-in Detected",
                        Message = $"Your account was accessed from '{friendlyDevice}' via IP {ipAddress}.",
                        ActionUrl = "/identity/console/account?tab=devices",
                        Module = "Security",
                        Icon = "devices",
                        Category = BcpMessageCategory.Security,
                        Priority = BcpMessagePriority.Normal,
                        CreatedAt = DateTime.UtcNow
                    });
                }

                await activeDbContext.SaveChangesAsync();
            }

            // Update LastLogin
            user.LastLogin = DateTime.UtcNow;
            await activeUserManager.UpdateAsync(user);

            await SyncUserGroupOnLoginAsync(user, activeUserManager, activeDbContext);

            var userRoles = (await activeUserManager.GetRolesAsync(user))?.ToList() ?? new List<string>();
            var token = await GenerateJwtTokenAsync(user, resolvedTenantKey, userRoles, jwtId);

            // Check if user account has pending/incomplete onboarding steps
            bool requiresOnboarding = false;
            int onboardingStep = 1;
            if (!string.IsNullOrEmpty(user.CustomAttributesJson))
            {
                try
                {
                    using var doc = JsonDocument.Parse(user.CustomAttributesJson);
                    if (doc.RootElement.TryGetProperty("onboarding_completed", out var comp) && comp.ValueKind == JsonValueKind.False)
                    {
                        requiresOnboarding = true;
                        if (doc.RootElement.TryGetProperty("onboarding_step", out var stepProp) && stepProp.TryGetInt32(out var s))
                        {
                            onboardingStep = s;
                        }
                    }
                }
                catch
                {
                    // Fail-safe: malformed JSON ignored
                }
            }

            // Resolve uploaded tenant brand logo if configured in tenant settings
            string? logoUrl = null;
            if (activeDbContext != null)
            {
                try
                {
                    var siteSetting = await activeDbContext.MisWebsiteSettings.AsNoTracking().FirstOrDefaultAsync();
                    logoUrl = siteSetting?.CompanyLogoUrl ?? siteSetting?.LogoUrl;
                }
                catch (Exception ex)
                {
                    _logger.LogDebug(ex, "Could not query tenant MisWebsiteSettings for logo URL.");
                }
            }

            var effectivePermsOnLogin = ComputeEffectivePermissions(userRoles);
            var licensedFeaturesOnLogin = new List<string>();
            if (!string.IsNullOrEmpty(resolvedTenantKey) && _featureGateService != null)
            {
                try
                {
                    var ent = await _featureGateService.GetTenantFeatureEntitlementsAsync(resolvedTenantKey);
                    licensedFeaturesOnLogin = ent.ActiveFeatureCodes.ToList();
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Could not resolve dynamic tenant features on login for {TenantKey}", resolvedTenantKey);
                }
            }

            var assignedFeatureKeysOnLogin = new List<string>();
            if (activeDbContext != null)
            {
                try
                {
                    assignedFeatureKeysOnLogin = await activeDbContext.BcpUserFeatureRoles
                        .AsNoTracking()
                        .Where(f => f.ProfileId == user.Id && f.IsActive && f.FeatureAreaKey != null)
                        .Select(f => f.FeatureAreaKey!)
                        .Distinct()
                        .ToListAsync();
                }
                catch { /* ignore schema drift */ }
            }

            string userGroupName = "Member";
            if (_dbContext != null)
            {
                if (user.BcpUserGroupId.HasValue)
                {
                    userGroupName = await _dbContext.BcpUserGroups
                        .Where(g => g.Id == user.BcpUserGroupId.Value)
                        .Select(g => g.Name)
                        .FirstOrDefaultAsync() ?? (userRoles.Contains("SuperAdmin") ? "Super Administrator" : (userRoles.Contains("Admin") ? "Administrator" : "Member"));
                }
                else
                {
                    userGroupName = userRoles.Contains("SuperAdmin") ? "Super Administrator" : (userRoles.Contains("Admin") ? "Administrator" : "Member");
                }
            }

            var responseData = new LoginResponseModel
            {
                Token = token,
                UserId = user.Id,
                FullName = $"{user.FirstName} {user.LastName}".Trim(),
                Email = user.Email ?? string.Empty,
                AvatarUrl = user.AvatarUrl,
                TenantKey = resolvedTenantKey,
                OrganizationName = resolvedOrgName,
                LogoUrl = logoUrl,
                MustChangePassword = user.MustChangePassword,
                RequiresOnboarding = requiresOnboarding,
                OnboardingStep = onboardingStep,
                Roles = userRoles,
                UserGroupName = userGroupName,
                UserGroupId = user.BcpUserGroupId,
                EffectivePermissions = effectivePermsOnLogin,
                LicensedTenantFeatures = licensedFeaturesOnLogin,
                AssignedFeatureKeys = assignedFeatureKeysOnLogin
            };

            return Ok(ApiResponse<LoginResponseModel>.SuccessResponse(responseData, "Authentication successful."));
        }

        [HttpPost("login/verify-mfa")]
        [AllowAnonymous]
        public async Task<IActionResult> VerifyLoginMfa([FromBody] VerifyLoginMfaRequest request)
        {
            if (string.IsNullOrEmpty(request.UserId) || string.IsNullOrEmpty(request.Code))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("User Identifier and Verification Code are required."));
            }

            string? resolvedTenantKey = request.TenantKey;
            if (string.IsNullOrEmpty(resolvedTenantKey) && Request.Headers.TryGetValue("X-Tenant-Key", out var headerKey))
            {
                resolvedTenantKey = headerKey.FirstOrDefault();
            }
            if (string.IsNullOrEmpty(resolvedTenantKey))
            {
                resolvedTenantKey = _tenantProvider?.CurrentTenant;
            }

            // Probe across active tenants in Master Catalog if tenant key was not explicitly provided
            if (string.IsNullOrEmpty(resolvedTenantKey) && _masterCatalogDbContext != null && _serviceScopeFactory != null)
            {
                var activeTenants = await _masterCatalogDbContext.MasterTenantCatalogs.Where(t => t.IsActive).ToListAsync();
                foreach (var t in activeTenants)
                {
                    using var probeScope = _serviceScopeFactory.CreateScope();
                    var probeTenantProvider = probeScope.ServiceProvider.GetRequiredService<ITenantProvider>();
                    using var tScope = probeTenantProvider.BeginScope(t.TenantKey);
                    var probeUserManager = probeScope.ServiceProvider.GetRequiredService<UserManager<Profile>>();
                    var probeUser = await probeUserManager.FindByIdAsync(request.UserId);
                    if (probeUser != null)
                    {
                        resolvedTenantKey = t.TenantKey;
                        break;
                    }
                }
            }

            using var execScope = (!string.IsNullOrEmpty(resolvedTenantKey) && _serviceScopeFactory != null)
                ? _serviceScopeFactory.CreateScope()
                : null;

            var activeTenantProvider = execScope?.ServiceProvider.GetService<ITenantProvider>() ?? _tenantProvider;
            using var activeTenantScope = (!string.IsNullOrEmpty(resolvedTenantKey) && activeTenantProvider != null)
                ? activeTenantProvider.BeginScope(resolvedTenantKey)
                : null;

            var activeUserManager = execScope?.ServiceProvider.GetService<UserManager<Profile>>() ?? _userManager;
            var activeDbContext = execScope?.ServiceProvider.GetService<DashboardDbContext>() ?? _dbContext;

            var user = await activeUserManager.FindByIdAsync(request.UserId);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("User not found."));

            var provider = user.PreferredTwoFactorProvider;
            if (provider == BcpTwoFactorProvider.None) provider = BcpTwoFactorProvider.Email;

            bool isValid = false;

            // 1. Check if backup codes matches
            if (!string.IsNullOrWhiteSpace(request.Code) && activeDbContext != null)
            {
                var hashedInput = Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(request.Code.Trim())));
                var backupCode = await activeDbContext.BcpUserMfaBackupCodes
                    .FirstOrDefaultAsync(c => c.UserId == user.Id && c.HashedCode == hashedInput && !c.IsUsed);

                if (backupCode != null)
                {
                    isValid = true;
                    backupCode.IsUsed = true;
                    backupCode.UsedAtUtc = DateTime.UtcNow;
                    await activeDbContext.SaveChangesAsync();
                    _logger.LogInformation("🔑 [MFA] User [{Email}] used a single-use backup recovery code in workspace [{Tenant}].", user.Email, resolvedTenantKey);
                }
            }

            // 2. Validate App TOTP or OTP
            if (!isValid)
            {
                if (provider == BcpTwoFactorProvider.GoogleAuthenticator || provider == BcpTwoFactorProvider.MicrosoftAuthenticator)
                {
                    isValid = await activeUserManager.VerifyTwoFactorTokenAsync(user, TokenOptions.DefaultAuthenticatorProvider, request.Code);
                }
                else
                {
                    var tokenVal = await activeUserManager.GetAuthenticationTokenAsync(user, "OzikolMfa", "LoginMfaCode");
                    if (!string.IsNullOrEmpty(tokenVal))
                    {
                        var parts = tokenVal.Split(':');
                        if (parts.Length == 2 && parts[0] == request.Code.Trim())
                        {
                            if (long.TryParse(parts[1], out var expiryTicks))
                            {
                                if (DateTime.UtcNow.Ticks <= expiryTicks)
                                {
                                    isValid = true;
                                    await activeUserManager.RemoveAuthenticationTokenAsync(user, "OzikolMfa", "LoginMfaCode");
                                }
                            }
                        }
                    }
                }
            }

            var ipAddress = Request.Headers["X-Forwarded-For"].FirstOrDefault() ?? HttpContext.Connection.RemoteIpAddress?.ToString();
            var userAgent = Request.Headers.UserAgent.ToString();

            if (!isValid)
            {
                if (activeDbContext != null)
                {
                    activeDbContext.BcpLoginAuditLogs.Add(new BcpLoginAuditLog
                    {
                        Id = Guid.CreateVersion7(),
                        Email = user.Email!,
                        IpAddress = ipAddress,
                        Status = $"Failed MFA Code ({provider})",
                        UserAgent = userAgent,
                        Timestamp = DateTime.UtcNow
                    });
                    await activeDbContext.SaveChangesAsync();
                }
                return BadRequest(ApiResponse<object>.FailureResponse("Incorrect or expired two-factor verification code."));
            }

            // Complete Login Successful Session
            var jwtId = Guid.NewGuid().ToString();
            string newDeviceTrustToken = string.Empty;

            if (activeDbContext != null)
            {
                // Track active sessions limit (up to 3)
                var activeSessions = await activeDbContext.BcpUserDevices
                    .Where(d => d.UserId == user.Id && d.IsActiveSession)
                    .OrderBy(d => d.LastUsedAt)
                    .ToListAsync();

                var targetIp = ipAddress ?? "127.0.0.1";
                var parsedCaller = UserAgentParser.Parse(userAgent);

                // Match existing session by exact userAgent or parsed device title
                var existingDevice = activeSessions.FirstOrDefault(d =>
                    (d.DeviceName == userAgent || UserAgentParser.Parse(d.DeviceName).FriendlyDeviceTitle == parsedCaller.FriendlyDeviceTitle)
                    && (d.IpAddress == targetIp || d.IpAddress == "127.0.0.1" || targetIp == "127.0.0.1" || d.IpAddress == "::1" || targetIp == "::1"));

                newDeviceTrustToken = Guid.NewGuid().ToString("N");

                if (existingDevice != null)
                {
                    existingDevice.JwtId = jwtId;
                    existingDevice.LastUsedAt = DateTime.UtcNow;
                    existingDevice.IsTrusted = existingDevice.IsTrusted || request.TrustDevice;
                    if (request.TrustDevice && string.IsNullOrEmpty(existingDevice.TrustToken))
                    {
                        existingDevice.TrustToken = newDeviceTrustToken;
                    }
                    else if (!string.IsNullOrEmpty(existingDevice.TrustToken))
                    {
                        newDeviceTrustToken = existingDevice.TrustToken;
                    }

                    // Clean up any stale duplicate active records for this device
                    var staleDuplicates = activeSessions
                        .Where(d => d.Id != existingDevice.Id && UserAgentParser.Parse(d.DeviceName).FriendlyDeviceTitle == parsedCaller.FriendlyDeviceTitle);
                    foreach (var dup in staleDuplicates)
                    {
                        dup.IsActiveSession = false;
                    }
                }
                else
                {
                    if (activeSessions.Count >= 3)
                    {
                        activeSessions[0].IsActiveSession = false;
                    }

                    activeDbContext.BcpUserDevices.Add(new BcpUserDevice
                    {
                        Id = Guid.CreateVersion7(),
                        UserId = user.Id,
                        DeviceName = userAgent,
                        IpAddress = targetIp,
                        TrustToken = newDeviceTrustToken,
                        JwtId = jwtId,
                        IsTrusted = request.TrustDevice, // save trust choice
                        CreatedAt = DateTime.UtcNow,
                        LastUsedAt = DateTime.UtcNow,
                        IsActiveSession = true
                    });
                }

                activeDbContext.BcpLoginAuditLogs.Add(new BcpLoginAuditLog
                {
                    Id = Guid.CreateVersion7(),
                    UserId = user.Id,
                    Email = user.Email!,
                    IpAddress = ipAddress,
                    Status = request.TrustDevice ? "Success (Trusted Device)" : "Success",
                    UserAgent = userAgent,
                    Timestamp = DateTime.UtcNow
                });

                // Record operational activity log
                activeDbContext.BcpActivityLogs.Add(new BcpActivityLog
                {
                    Id = Guid.CreateVersion7(),
                    ActionType = "LOGIN_MFA_SUCCESS",
                    Description = $"User '{user.Email}' signed in via two-factor verification ({user.PreferredTwoFactorProvider}).",
                    Module = "Authentication",
                    PerformedByProfileId = user.Id,
                    PerformedByFullName = $"{user.FirstName} {user.LastName}".Trim(),
                    PerformedByUserEmail = user.Email,
                    Date = DateTime.UtcNow,
                    IpAddress = ipAddress,
                    UserAgent = userAgent
                });

                var parsedCallerDevice = UserAgentParser.Parse(userAgent);
                if (_notificationDispatcher != null)
                {
                    await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                    {
                        TargetType = NotificationDispatchTarget.SingleUser,
                        TargetUserId = user.Id,
                        TenantKey = resolvedTenantKey,
                        Title = "Security Alert: Sign-in Verified",
                        Message = $"Two-factor authentication sign-in verified from '{parsedCallerDevice.FriendlyDeviceTitle}' via IP {ipAddress}.",
                        Severity = NotificationSeverity.Info,
                        Channels = NotificationChannels.InApp,
                        ActionUrl = "/identity/console/account?tab=devices",
                        Module = "Security",
                        Icon = "devices",
                        Category = BcpMessageCategory.Security,
                        Priority = BcpMessagePriority.Normal
                    });
                }

                await activeDbContext.SaveChangesAsync();
            }

            user.LastLogin = DateTime.UtcNow;
            await activeUserManager.UpdateAsync(user);

            await SyncUserGroupOnLoginAsync(user, activeUserManager, activeDbContext);

            var userRoles = (await activeUserManager.GetRolesAsync(user))?.ToList() ?? new List<string>();
            var token = await GenerateJwtTokenAsync(user, resolvedTenantKey, userRoles, jwtId);

            var effectivePermsOnLogin = ComputeEffectivePermissions(userRoles);
            var licensedFeaturesOnLogin = new List<string>();
            if (!string.IsNullOrEmpty(resolvedTenantKey) && _featureGateService != null)
            {
                try
                {
                    var ent = await _featureGateService.GetTenantFeatureEntitlementsAsync(resolvedTenantKey);
                    licensedFeaturesOnLogin = ent.ActiveFeatureCodes.ToList();
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Could not resolve dynamic tenant features on MFA login for {TenantKey}", resolvedTenantKey);
                }
            }

            var assignedFeatureKeysOnMfa = new List<string>();
            if (activeDbContext != null)
            {
                try
                {
                    assignedFeatureKeysOnMfa = await activeDbContext.BcpUserFeatureRoles
                        .AsNoTracking()
                        .Where(f => f.ProfileId == user.Id && f.IsActive && f.FeatureAreaKey != null)
                        .Select(f => f.FeatureAreaKey!)
                        .Distinct()
                        .ToListAsync();
                }
                catch { /* ignore schema drift */ }
            }

            string mfaUserGroupName = "Member";
            if (_dbContext != null)
            {
                if (user.BcpUserGroupId.HasValue)
                {
                    mfaUserGroupName = await _dbContext.BcpUserGroups
                        .Where(g => g.Id == user.BcpUserGroupId.Value)
                        .Select(g => g.Name)
                        .FirstOrDefaultAsync() ?? (userRoles.Contains("SuperAdmin") ? "Super Administrator" : (userRoles.Contains("Admin") ? "Administrator" : "Member"));
                }
                else
                {
                    mfaUserGroupName = userRoles.Contains("SuperAdmin") ? "Super Administrator" : (userRoles.Contains("Admin") ? "Administrator" : "Member");
                }
            }

            var responseData = new LoginResponseModel
            {
                Token = token,
                UserId = user.Id,
                FullName = $"{user.FirstName} {user.LastName}".Trim(),
                Email = user.Email ?? string.Empty,
                AvatarUrl = user.AvatarUrl,
                TenantKey = resolvedTenantKey,
                MustChangePassword = user.MustChangePassword,
                Roles = userRoles,
                UserGroupName = mfaUserGroupName,
                UserGroupId = user.BcpUserGroupId,
                EffectivePermissions = effectivePermsOnLogin,
                LicensedTenantFeatures = licensedFeaturesOnLogin,
                AssignedFeatureKeys = assignedFeatureKeysOnMfa
            };

            // Set secure custom response header for trust token if selected
            if (request.TrustDevice && !string.IsNullOrEmpty(newDeviceTrustToken))
            {
                Response.Headers.Append("X-Device-Trust-Token", newDeviceTrustToken);
            }

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                Auth = responseData,
                TrustToken = request.TrustDevice ? newDeviceTrustToken : null
            }, "MFA verified. Session authorized."));
        }

        [HttpPost("login/resend-mfa")]
        [AllowAnonymous]
        public async Task<IActionResult> ResendLoginMfa([FromBody] ResendLoginMfaRequest request)
        {
            if (string.IsNullOrEmpty(request.UserId))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("User Identifier is required."));
            }

            string? resolvedTenantKey = request.TenantKey;
            if (string.IsNullOrEmpty(resolvedTenantKey) && Request.Headers.TryGetValue("X-Tenant-Key", out var headerKey))
            {
                resolvedTenantKey = headerKey.FirstOrDefault();
            }
            if (string.IsNullOrEmpty(resolvedTenantKey))
            {
                resolvedTenantKey = _tenantProvider?.CurrentTenant;
            }

            if (string.IsNullOrEmpty(resolvedTenantKey) && _masterCatalogDbContext != null && _serviceScopeFactory != null)
            {
                var activeTenants = await _masterCatalogDbContext.MasterTenantCatalogs.Where(t => t.IsActive).ToListAsync();
                foreach (var t in activeTenants)
                {
                    using var probeScope = _serviceScopeFactory.CreateScope();
                    var probeTenantProvider = probeScope.ServiceProvider.GetRequiredService<ITenantProvider>();
                    using var tScope = probeTenantProvider.BeginScope(t.TenantKey);
                    var probeUserManager = probeScope.ServiceProvider.GetRequiredService<UserManager<Profile>>();
                    var probeUser = await probeUserManager.FindByIdAsync(request.UserId);
                    if (probeUser != null)
                    {
                        resolvedTenantKey = t.TenantKey;
                        break;
                    }
                }
            }

            using var execScope = (!string.IsNullOrEmpty(resolvedTenantKey) && _serviceScopeFactory != null)
                ? _serviceScopeFactory.CreateScope()
                : null;

            var activeTenantProvider = execScope?.ServiceProvider.GetService<ITenantProvider>() ?? _tenantProvider;
            using var activeTenantScope = (!string.IsNullOrEmpty(resolvedTenantKey) && activeTenantProvider != null)
                ? activeTenantProvider.BeginScope(resolvedTenantKey)
                : null;

            var activeUserManager = execScope?.ServiceProvider.GetService<UserManager<Profile>>() ?? _userManager;
            var activeDbContext = execScope?.ServiceProvider.GetService<DashboardDbContext>() ?? _dbContext;

            var user = await activeUserManager.FindByIdAsync(request.UserId);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("User not found."));

            var provider = user.PreferredTwoFactorProvider;
            if (provider == BcpTwoFactorProvider.None) provider = BcpTwoFactorProvider.Email;

            // Generate fresh 6-digit MFA OTP
            var mfaOtp = Random.Shared.Next(100000, 999999).ToString();
            var expiryTicks = DateTime.UtcNow.AddMinutes(5).Ticks;
            await activeUserManager.SetAuthenticationTokenAsync(user, "OzikolMfa", "LoginMfaCode", $"{mfaOtp}:{expiryTicks}");

            var activeDispatcher = execScope?.ServiceProvider.GetService<ICentralNotificationDispatcher>() ?? _notificationDispatcher;
            if (activeDispatcher != null)
            {
                if (provider == BcpTwoFactorProvider.Email && !string.IsNullOrWhiteSpace(user.Email))
                {
                    await activeDispatcher.DispatchAsync(new NotificationDispatchPayload
                    {
                        TargetType = NotificationDispatchTarget.SingleUser,
                        TargetUserId = user.Id,
                        RecipientEmail = user.Email,
                        RecipientName = !string.IsNullOrWhiteSpace(user.FirstName) ? user.FirstName : user.FullName,
                        TenantKey = resolvedTenantKey,
                        Title = "Your New Login Verification Code",
                        Message = $"Your new 6-digit login verification code is {mfaOtp}. Valid for 5 minutes.",
                        EmailSubject = "Your New Login Verification Code",
                        EmailHtmlBody = $"<p style='color:#334155; font-size:14px; line-height:1.6; margin-top:0;'>Enter the following 6-digit one-time verification passcode to complete your sign-in:</p><div style='font-size:32px; font-weight:800; color:#0050e5; padding:16px 0; letter-spacing:6px; text-align:center;'>{mfaOtp}</div><p style='color:#64748b; font-size:12px; margin-bottom:0;'>This code is valid for 5 minutes. If you did not initiate this login request, please update your password immediately.</p>",
                        Category = BcpMessageCategory.Security,
                        Priority = BcpMessagePriority.Urgent,
                        Severity = NotificationSeverity.Update,
                        EventType = BcpEventType.LoginOtp,
                        Channels = NotificationChannels.Email,
                        SendEmailCopy = true
                    });
                }
                else if (provider == BcpTwoFactorProvider.SMS && !string.IsNullOrEmpty(user.PhoneNumber))
                {
                    await activeDispatcher.DispatchAsync(new NotificationDispatchPayload
                    {
                        TargetType = NotificationDispatchTarget.SingleUser,
                        TargetUserId = user.Id,
                        RecipientName = !string.IsNullOrWhiteSpace(user.FirstName) ? user.FirstName : user.FullName,
                        TenantKey = resolvedTenantKey,
                        Title = "Login Verification Code",
                        Message = $"Your verification code is {mfaOtp}. Valid for 5 minutes.",
                        SmsMessage = $"Your verification code is {mfaOtp}. Valid for 5 minutes.",
                        Category = BcpMessageCategory.Security,
                        Priority = BcpMessagePriority.Urgent,
                        Severity = NotificationSeverity.Update,
                        EventType = BcpEventType.LoginOtp,
                        Channels = NotificationChannels.Sms
                    });
                }
            }

            var friendlyProvider = provider == BcpTwoFactorProvider.SMS ? "SMS" : "Email";
            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                retryAfterSeconds = 60,
                provider = friendlyProvider
            }, $"A new verification code has been dispatched to your {friendlyProvider}."));
        }

        [HttpPost("password/request-otp")]
        [AllowAnonymous]
        public async Task<IActionResult> RequestPasswordOtp([FromBody] RequestOtpRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Email))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Email address is required."));
            }

            var cleanEmail = request.Email.Trim();
            string? resolvedTenantKey = _tenantProvider?.CurrentTenant;

            if (string.IsNullOrEmpty(resolvedTenantKey) && _masterCatalogDbContext != null)
            {
                var activeTenants = await _masterCatalogDbContext.MasterTenantCatalogs.Where(t => t.IsActive).ToListAsync();
                if (_serviceScopeFactory != null)
                {
                    foreach (var t in activeTenants)
                    {
                        using var scope = _serviceScopeFactory.CreateScope();
                        var scopedTenantProvider = scope.ServiceProvider.GetRequiredService<ITenantProvider>();
                        using var tScope = scopedTenantProvider.BeginScope(t.TenantKey);
                        var scopedUserManager = scope.ServiceProvider.GetRequiredService<UserManager<Profile>>();
                        var foundUser = await scopedUserManager.FindByEmailAsync(cleanEmail);
                        if (foundUser != null)
                        {
                            resolvedTenantKey = t.TenantKey;
                            break;
                        }
                    }
                }
            }

            using var execScope = (!string.IsNullOrEmpty(resolvedTenantKey) && _serviceScopeFactory != null)
                ? _serviceScopeFactory.CreateScope()
                : null;

            var activeTenantProvider = execScope?.ServiceProvider.GetService<ITenantProvider>() ?? _tenantProvider;
            using var activeTenantScope = (!string.IsNullOrEmpty(resolvedTenantKey) && activeTenantProvider != null)
                ? activeTenantProvider.BeginScope(resolvedTenantKey)
                : null;

            var activeUserManager = execScope?.ServiceProvider.GetService<UserManager<Profile>>() ?? _userManager;
            var activeDbContext = execScope?.ServiceProvider.GetService<DashboardDbContext>() ?? _dbContext;

            var user = await activeUserManager.FindByEmailAsync(cleanEmail);
            if (user == null)
            {
                return Ok(ApiResponse<object>.SuccessResponse(null, "If an account exists with this email, a 6-digit verification code has been dispatched."));
            }

            var otpCode = Random.Shared.Next(100000, 999999).ToString();
            var expiryTicks = DateTime.UtcNow.AddMinutes(15).Ticks;
            await activeUserManager.SetAuthenticationTokenAsync(user, "OzikolReset", "PasswordResetOtp", $"{otpCode}:{expiryTicks}");

            var activeDispatcher = execScope?.ServiceProvider.GetService<ICentralNotificationDispatcher>() ?? _notificationDispatcher;
            if (activeDispatcher != null)
            {
                var channels = NotificationChannels.Email;
                if (!string.IsNullOrWhiteSpace(user.PhoneNumber))
                {
                    channels |= NotificationChannels.Sms;
                }

                await activeDispatcher.DispatchAsync(new NotificationDispatchPayload
                {
                    TargetType = NotificationDispatchTarget.SingleUser,
                    TargetUserId = user.Id,
                    RecipientEmail = user.Email,
                    RecipientName = !string.IsNullOrWhiteSpace(user.FirstName) ? user.FirstName : user.FullName,
                    TenantKey = resolvedTenantKey,
                    Title = "Your 6-Digit Password Reset Code",
                    Message = $"Your password reset code is {otpCode}. Valid for 15 minutes.",
                    EmailSubject = "Your 6-Digit Password Reset Code",
                    EmailHtmlBody = $@"
                        <p style='color:#475569; font-size:14px; line-height:1.5; margin-top:0;'>You requested a security code to reset your account password. Enter this code on the verification screen to establish a new password:</p>
                        <div style='background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:18px; margin:20px 0; text-align:center;'>
                            <span style='font-size:32px; font-weight:800; color:#0050e5; letter-spacing:6px; font-family:monospace;'>{otpCode}</span>
                        </div>
                        <p style='color:#64748b; font-size:12.5px; margin-bottom:0;'>This code is valid for 15 minutes. If you did not request this, you can safely ignore this email.</p>",
                    SmsMessage = $"Your password reset code is {otpCode}. Valid for 15 minutes.",
                    Category = BcpMessageCategory.Security,
                    Priority = BcpMessagePriority.Urgent,
                    Severity = NotificationSeverity.Update,
                    EventType = BcpEventType.PasswordReset,
                    Channels = channels,
                    SendEmailCopy = true
                });
            }

            return Ok(ApiResponse<object>.SuccessResponse(null, "A 6-digit verification code has been dispatched to your email & SMS."));
        }

        [HttpPost("password/reset-with-otp")]
        [AllowAnonymous]
        public async Task<IActionResult> ResetPasswordWithOtp([FromBody] ResetPasswordWithOtpRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrWhiteSpace(request.Otp) || string.IsNullOrWhiteSpace(request.NewPassword))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Email, 6-digit OTP code, and new password are required."));
            }

            var cleanEmail = request.Email.Trim();
            string? resolvedTenantKey = _tenantProvider?.CurrentTenant;

            if (string.IsNullOrEmpty(resolvedTenantKey) && _masterCatalogDbContext != null)
            {
                var activeTenants = await _masterCatalogDbContext.MasterTenantCatalogs.Where(t => t.IsActive).ToListAsync();
                if (_serviceScopeFactory != null)
                {
                    foreach (var t in activeTenants)
                    {
                        using var scope = _serviceScopeFactory.CreateScope();
                        var scopedTenantProvider = scope.ServiceProvider.GetRequiredService<ITenantProvider>();
                        using var tScope = scopedTenantProvider.BeginScope(t.TenantKey);
                        var scopedUserManager = scope.ServiceProvider.GetRequiredService<UserManager<Profile>>();
                        var foundUser = await scopedUserManager.FindByEmailAsync(cleanEmail);
                        if (foundUser != null)
                        {
                            resolvedTenantKey = t.TenantKey;
                            break;
                        }
                    }
                }
            }

            using var execScope = (!string.IsNullOrEmpty(resolvedTenantKey) && _serviceScopeFactory != null)
                ? _serviceScopeFactory.CreateScope()
                : null;

            var activeTenantProvider = execScope?.ServiceProvider.GetService<ITenantProvider>() ?? _tenantProvider;
            using var activeTenantScope = (!string.IsNullOrEmpty(resolvedTenantKey) && activeTenantProvider != null)
                ? activeTenantProvider.BeginScope(resolvedTenantKey)
                : null;

            var activeUserManager = execScope?.ServiceProvider.GetService<UserManager<Profile>>() ?? _userManager;
            var activeDbContext = execScope?.ServiceProvider.GetService<DashboardDbContext>() ?? _dbContext;

            var user = await activeUserManager.FindByEmailAsync(cleanEmail);
            if (user == null)
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Invalid or expired verification code."));
            }

            var tokenData = await activeUserManager.GetAuthenticationTokenAsync(user, "OzikolReset", "PasswordResetOtp");
            if (string.IsNullOrEmpty(tokenData))
            {
                tokenData = await activeUserManager.GetAuthenticationTokenAsync(user, "OzikolResetOtp", "ResetOtp");
            }

            if (string.IsNullOrEmpty(tokenData))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("No pending OTP request found. Please request a new code."));
            }

            var parts = tokenData.Split(':');
            if (parts.Length != 2 || parts[0] != request.Otp.Trim())
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Incorrect 6-digit verification code."));
            }

            if (long.TryParse(parts[1], out var expiryTicks))
            {
                if (DateTime.UtcNow.Ticks > expiryTicks)
                {
                    await activeUserManager.RemoveAuthenticationTokenAsync(user, "OzikolReset", "PasswordResetOtp");
                    await activeUserManager.RemoveAuthenticationTokenAsync(user, "OzikolResetOtp", "ResetOtp");
                    return BadRequest(ApiResponse<object>.FailureResponse("Verification code has expired. Please request a new one."));
                }
            }

            await activeUserManager.RemoveAuthenticationTokenAsync(user, "OzikolReset", "PasswordResetOtp");
            await activeUserManager.RemoveAuthenticationTokenAsync(user, "OzikolResetOtp", "ResetOtp");

            var resetToken = await activeUserManager.GeneratePasswordResetTokenAsync(user);
            var resetResult = await activeUserManager.ResetPasswordAsync(user, resetToken, request.NewPassword);

            if (!resetResult.Succeeded)
            {
                await activeUserManager.RemovePasswordAsync(user);
                var addResult = await activeUserManager.AddPasswordAsync(user, request.NewPassword);
                if (!addResult.Succeeded)
                {
                    return BadRequest(ApiResponse<object>.FailureResponse(string.Join(", ", addResult.Errors.Select(e => e.Description))));
                }
            }

            user.EmailConfirmed = true;
            user.MustChangePassword = false;
            user.LockoutEnd = null;
            user.AccessFailedCount = 0;
            if (user.UserStatus == UserStatus.Pending) user.UserStatus = UserStatus.Active;

            await activeUserManager.UpdateAsync(user);
            if (activeDbContext != null) await activeDbContext.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(null, "Password reset successfully. Your account is now active."));
        }

        [HttpPost("otp/request")]
        [AllowAnonymous]
        public async Task<IActionResult> RequestGeneralOtp([FromBody] RequestOtpRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Email))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Email address is required."));
            }

            var cleanEmail = request.Email.Trim();
            string? resolvedTenantKey = _tenantProvider?.CurrentTenant;

            if (string.IsNullOrEmpty(resolvedTenantKey) && _masterCatalogDbContext != null)
            {
                var activeTenants = await _masterCatalogDbContext.MasterTenantCatalogs.Where(t => t.IsActive).ToListAsync();
                if (_serviceScopeFactory != null)
                {
                    foreach (var t in activeTenants)
                    {
                        using var scope = _serviceScopeFactory.CreateScope();
                        var scopedTenantProvider = scope.ServiceProvider.GetRequiredService<ITenantProvider>();
                        using var tScope = scopedTenantProvider.BeginScope(t.TenantKey);
                        var scopedUserManager = scope.ServiceProvider.GetRequiredService<UserManager<Profile>>();
                        var foundUser = await scopedUserManager.FindByEmailAsync(cleanEmail);
                        if (foundUser != null)
                        {
                            resolvedTenantKey = t.TenantKey;
                            break;
                        }
                    }
                }
            }

            using var execScope = (!string.IsNullOrEmpty(resolvedTenantKey) && _serviceScopeFactory != null)
                ? _serviceScopeFactory.CreateScope()
                : null;

            var activeTenantProvider = execScope?.ServiceProvider.GetService<ITenantProvider>() ?? _tenantProvider;
            using var activeTenantScope = (!string.IsNullOrEmpty(resolvedTenantKey) && activeTenantProvider != null)
                ? activeTenantProvider.BeginScope(resolvedTenantKey)
                : null;

            var activeUserManager = execScope?.ServiceProvider.GetService<UserManager<Profile>>() ?? _userManager;
            var user = await activeUserManager.FindByEmailAsync(cleanEmail);

            if (user != null && !user.EmailConfirmed)
            {
                var activeDispatcher = execScope?.ServiceProvider.GetService<ICentralNotificationDispatcher>() ?? _notificationDispatcher;
                await QueueEmailVerificationOtpAsync(user, resolvedTenantKey, activeUserManager, activeDispatcher);
                return Ok(ApiResponse<object>.SuccessResponse(null, "A fresh 6-digit verification code has been sent to your email address."));
            }

            return await RequestPasswordOtp(request);
        }

        /// <summary>
        /// Verifies a 6-digit email OTP code, confirms the user's email, and activates Pending accounts
        /// unless administrator approval is also required by tenant policy.
        /// </summary>
        /// <param name="request">Email and 6-digit OTP payload.</param>
        /// <returns>Verification status indicating whether the account is now active or awaiting admin approval.</returns>
        [HttpPost("otp/verify")]
        [AllowAnonymous]
        public async Task<IActionResult> VerifyGeneralOtp([FromBody] ResetPasswordWithOtpRequest request)
        {
            return await VerifyEmailOtp(request);
        }

        /// <summary>
        /// Verifies a newly registered user's 6-digit email verification OTP, marks EmailConfirmed = true,
        /// and transitions UserStatus from Pending to Active when administrator approval is not required.
        /// </summary>
        /// <param name="request">Email and 6-digit OTP payload.</param>
        /// <returns>Verification result with account activation status.</returns>
        [HttpPost("verify-email-otp")]
        [AllowAnonymous]
        public async Task<IActionResult> VerifyEmailOtp([FromBody] ResetPasswordWithOtpRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrWhiteSpace(request.Otp))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Email and 6-digit verification code are required."));
            }

            var cleanEmail = request.Email.Trim();
            var user = await _userManager.FindByEmailAsync(cleanEmail);
            if (user == null)
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Invalid email address or verification code."));
            }

            var trimmedOtp = request.Otp.Trim();

            // Check dedicated email verification token first, then fall back to general OTP token
            var tokenData = await _userManager.GetAuthenticationTokenAsync(user, "OzikolEmailVerify", "EmailVerificationOtp");
            var tokenProvider = "OzikolEmailVerify";
            var tokenName = "EmailVerificationOtp";
            if (string.IsNullOrEmpty(tokenData))
            {
                tokenData = await _userManager.GetAuthenticationTokenAsync(user, "OzikolReset", "PasswordResetOtp");
                tokenProvider = "OzikolReset";
                tokenName = "PasswordResetOtp";
            }

            if (string.IsNullOrEmpty(tokenData))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("No pending verification code found. Please request a new code."));
            }

            var parts = tokenData.Split(':');
            if (parts.Length != 2 || parts[0] != trimmedOtp)
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Incorrect 6-digit verification code."));
            }

            if (long.TryParse(parts[1], out var expiryTicks) && DateTime.UtcNow.Ticks > expiryTicks)
            {
                await _userManager.RemoveAuthenticationTokenAsync(user, tokenProvider, tokenName);
                return BadRequest(ApiResponse<object>.FailureResponse("Verification code has expired. Please request a new one."));
            }

            user.EmailConfirmed = true;
            bool requiresApproval = await IsApprovalRequiredForTenantAsync();
            if (!requiresApproval && user.UserStatus == UserStatus.Pending)
            {
                user.UserStatus = UserStatus.Active;
            }

            await _userManager.UpdateAsync(user);
            await _userManager.RemoveAuthenticationTokenAsync(user, "OzikolEmailVerify", "EmailVerificationOtp");
            await _userManager.RemoveAuthenticationTokenAsync(user, "OzikolReset", "PasswordResetOtp");
            if (_dbContext != null)
            {
                await _dbContext.SaveChangesAsync();
            }

            bool isActive = user.UserStatus == UserStatus.Active;
            var msg = isActive
                ? "Email verified successfully! Your account is now active and ready to sign in."
                : "Email verified successfully! Your account is now awaiting administrator approval.";

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                emailConfirmed = true,
                isActive,
                requiresApproval,
                email = user.Email
            }, msg));
        }

        /// <summary>
        /// Dispatches a fresh 6-digit email verification OTP to an unconfirmed registrant's email address.
        /// </summary>
        /// <param name="request">Target email address payload.</param>
        /// <returns>Success confirmation once the verification email is queued.</returns>
        [HttpPost("resend-email-otp")]
        [AllowAnonymous]
        public async Task<IActionResult> ResendEmailOtp([FromBody] RequestOtpRequest request)
        {
            if (string.IsNullOrWhiteSpace(request.Email))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Email address is required."));
            }

            var cleanEmail = request.Email.Trim();
            string? resolvedTenantKey = _tenantProvider?.CurrentTenant;

            if (string.IsNullOrEmpty(resolvedTenantKey) && _masterCatalogDbContext != null)
            {
                var activeTenants = await _masterCatalogDbContext.MasterTenantCatalogs.Where(t => t.IsActive).ToListAsync();
                if (_serviceScopeFactory != null)
                {
                    foreach (var t in activeTenants)
                    {
                        using var scope = _serviceScopeFactory.CreateScope();
                        var scopedTenantProvider = scope.ServiceProvider.GetRequiredService<ITenantProvider>();
                        using var tScope = scopedTenantProvider.BeginScope(t.TenantKey);
                        var scopedUserManager = scope.ServiceProvider.GetRequiredService<UserManager<Profile>>();
                        var foundUser = await scopedUserManager.FindByEmailAsync(cleanEmail);
                        if (foundUser != null)
                        {
                            resolvedTenantKey = t.TenantKey;
                            break;
                        }
                    }
                }
            }

            using var execScope = (!string.IsNullOrEmpty(resolvedTenantKey) && _serviceScopeFactory != null)
                ? _serviceScopeFactory.CreateScope()
                : null;

            var activeTenantProvider = execScope?.ServiceProvider.GetService<ITenantProvider>() ?? _tenantProvider;
            using var activeTenantScope = (!string.IsNullOrEmpty(resolvedTenantKey) && activeTenantProvider != null)
                ? activeTenantProvider.BeginScope(resolvedTenantKey)
                : null;

            var activeUserManager = execScope?.ServiceProvider.GetService<UserManager<Profile>>() ?? _userManager;
            var user = await activeUserManager.FindByEmailAsync(cleanEmail);
            if (user == null)
            {
                return Ok(ApiResponse<object>.SuccessResponse(null, "If an account exists with this email, a 6-digit verification code has been dispatched."));
            }

            if (user.EmailConfirmed)
            {
                return Ok(ApiResponse<object>.SuccessResponse(new { alreadyConfirmed = true }, "This email address is already verified."));
            }

            var activeDispatcher = execScope?.ServiceProvider.GetService<ICentralNotificationDispatcher>() ?? _notificationDispatcher;
            await QueueEmailVerificationOtpAsync(user, resolvedTenantKey, activeUserManager, activeDispatcher);
            return Ok(ApiResponse<object>.SuccessResponse(null, "A fresh 6-digit verification code has been sent to your email address."));
        }

        /// <summary>
        /// Generates a 6-digit email verification OTP, stores it with a 15-minute expiry, and queues the verification email.
        /// </summary>
        /// <param name="user">The newly registered or unconfirmed user profile.</param>
        /// <param name="tenantKey">Optional scoped tenant identifier.</param>
        /// <param name="userManager">Optional scoped user manager instance.</param>
        /// <param name="dispatcher">Optional scoped central notification dispatcher.</param>
        private async Task QueueEmailVerificationOtpAsync(
            Profile user,
            string? tenantKey = null,
            UserManager<Profile>? userManager = null,
            ICentralNotificationDispatcher? dispatcher = null)
        {
            var targetUserManager = userManager ?? _userManager;
            var targetDispatcher = dispatcher ?? _notificationDispatcher;
            var resolvedTenant = !string.IsNullOrWhiteSpace(tenantKey) ? tenantKey : _tenantProvider?.CurrentTenant;

            var otpCode = RandomNumberGenerator.GetInt32(100000, 999999).ToString();
            var expiryTicks = DateTime.UtcNow.AddMinutes(15).Ticks;
            var tokenValue = $"{otpCode}:{expiryTicks}";

            await targetUserManager.SetAuthenticationTokenAsync(user, "OzikolEmailVerify", "EmailVerificationOtp", tokenValue);
            await targetUserManager.SetAuthenticationTokenAsync(user, "OzikolReset", "PasswordResetOtp", tokenValue);

            if (targetDispatcher != null && !string.IsNullOrWhiteSpace(user.Email))
            {
                await targetDispatcher.DispatchAsync(new NotificationDispatchPayload
                {
                    TargetType = NotificationDispatchTarget.SingleUser,
                    TargetUserId = user.Id,
                    RecipientEmail = user.Email,
                    RecipientName = !string.IsNullOrWhiteSpace(user.FirstName) ? user.FirstName : user.FullName,
                    TenantKey = resolvedTenant,
                    Title = "Verify Your Email Address — 6-Digit Code",
                    Message = $"Your 6-digit email verification code is {otpCode}. Valid for 15 minutes.",
                    EmailSubject = "Verify Your Email Address — 6-Digit Code",
                    EmailHtmlBody = $@"
                        <p style='color:#475569; font-size:14px; line-height:1.5; margin-top:0;'>Welcome! Please verify your email address by entering this 6-digit code on the verification page:</p>
                        <div style='background:#f8fafc; border:1px solid #cbd5e1; border-radius:8px; padding:18px; margin:20px 0; text-align:center;'>
                            <span style='font-size:32px; font-weight:800; color:#0050e5; letter-spacing:6px; font-family:monospace;'>{otpCode}</span>
                        </div>
                        <p style='color:#64748b; font-size:12.5px; margin-bottom:0;'>This code is valid for 15 minutes. Your account remains inactive until your email is verified.</p>",
                    Category = BcpMessageCategory.Security,
                    Priority = BcpMessagePriority.Urgent,
                    Severity = NotificationSeverity.Update,
                    EventType = BcpEventType.LoginOtp,
                    Channels = NotificationChannels.Email,
                    SendEmailCopy = true
                });
            }
        }

        /// <summary>
        /// Checks whether the current tenant's onboarding policy requires administrator approval before activation.
        /// </summary>
        /// <returns>True when admin approval is required; otherwise false.</returns>
        private async Task<bool> IsApprovalRequiredForTenantAsync()
        {
            bool requireApproval = false;
            try
            {
                if (_dbContext != null)
                {
                    var settings = await _dbContext.MisConfigurationSettings.AsNoTracking().FirstOrDefaultAsync();
                    if (settings != null)
                        requireApproval = settings.RequireApprovalBeforeLogin;

                    var policyField = await _dbContext.BcpRegistrationFormFields
                        .AsNoTracking()
                        .FirstOrDefaultAsync(f => f.FieldKey == "__form_layout_policy__");
                    if (policyField != null && !string.IsNullOrWhiteSpace(policyField.OptionsJson))
                    {
                        using var doc = JsonDocument.Parse(policyField.OptionsJson);
                        if (TryGetPolicyBool(doc.RootElement, "RequireApprovalBeforeLogin", "requireApprovalBeforeLogin", out var rabl))
                            requireApproval = rabl;
                        if (TryGetPolicyBool(doc.RootElement, "CollectInfoOnly", "collectInfoOnly", out var cio) && cio)
                            requireApproval = true;
                    }
                }
            }
            catch { }
            return requireApproval;
        }

        /// <summary>
        /// Reads a boolean property from a policy JSON element, checking both PascalCase and camelCase names.
        /// </summary>
        private static bool TryGetPolicyBool(JsonElement root, string pascalName, string camelName, out bool value)
        {
            if (root.TryGetProperty(pascalName, out var p) && (p.ValueKind == JsonValueKind.True || p.ValueKind == JsonValueKind.False))
            {
                value = p.GetBoolean();
                return true;
            }
            if (root.TryGetProperty(camelName, out var c) && (c.ValueKind == JsonValueKind.True || c.ValueKind == JsonValueKind.False))
            {
                value = c.GetBoolean();
                return true;
            }
            value = false;
            return false;
        }

        /// <summary>
        /// Reads a non-empty string property from a policy JSON element, checking both PascalCase and camelCase names.
        /// </summary>
        private static bool TryGetPolicyString(JsonElement root, string pascalName, string camelName, out string value)
        {
            if (root.TryGetProperty(pascalName, out var p) && p.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(p.GetString()))
            {
                value = p.GetString()!;
                return true;
            }
            if (root.TryGetProperty(camelName, out var c) && c.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(c.GetString()))
            {
                value = c.GetString()!;
                return true;
            }
            value = string.Empty;
            return false;
        }

        /// <summary>
        /// Resolves prefilled registration details (name, email, phone, category) from a single-use
        /// User Manager or feature invitation token for the central registration form.
        /// </summary>
        /// <param name="token">The invitation token from the registration email link.</param>
        /// <returns>Prefilled applicant details when the token is valid and unused.</returns>
        [HttpGet("invitation-prefill")]
        [AllowAnonymous]
        public async Task<IActionResult> GetInvitationPrefill([FromQuery] string token)
        {
            if (string.IsNullOrWhiteSpace(token) || _dbContext == null)
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Invitation token is required."));
            }

            var cleanToken = token.Trim();
            var bcpInv = await _dbContext.BcpUserInvitations
                .AsNoTracking()
                .FirstOrDefaultAsync(i => i.Token == cleanToken);

            // Also check Invitations table (stores FullName/PhoneNumber for User Manager & feature invites)
            var featureInv = await _dbContext.Invitations
                .AsNoTracking()
                .FirstOrDefaultAsync(i => i.Token == cleanToken);

            if (bcpInv == null && featureInv == null)
            {
                return NotFound(ApiResponse<object>.FailureResponse("Invitation link not found."));
            }

            if ((bcpInv != null && bcpInv.IsAccepted) || (featureInv != null && featureInv.IsUsed))
            {
                return StatusCode(410, ApiResponse<object>.FailureResponse("This invitation link has already been used."));
            }

            if ((bcpInv != null && bcpInv.ExpiresAt < DateTime.UtcNow) ||
                (featureInv != null && featureInv.ExpiresUtc.HasValue && featureInv.ExpiresUtc.Value < DateTime.UtcNow))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("This invitation link has expired. Please request a new link."));
            }

            var email = bcpInv?.Email ?? featureInv?.Email ?? string.Empty;
            if (featureInv == null && !string.IsNullOrWhiteSpace(email))
            {
                featureInv = await _dbContext.Invitations
                    .AsNoTracking()
                    .Where(i => i.Email == email && !i.IsUsed)
                    .OrderByDescending(i => i.CreatedUtc)
                    .FirstOrDefaultAsync();
            }

            var fullName = featureInv?.FullName?.Trim() ?? string.Empty;
            var nameParts = fullName.Split(' ', 2, StringSplitOptions.RemoveEmptyEntries);
            var firstName = nameParts.Length > 0 ? nameParts[0] : string.Empty;
            var lastName = nameParts.Length > 1 ? nameParts[1] : string.Empty;

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                isValid = true,
                email,
                firstName,
                lastName,
                fullName,
                phoneNumber = featureInv?.PhoneNumber ?? string.Empty,
                bcpUserCategoryId = bcpInv?.BcpUserCategoryId,
                roleName = bcpInv?.RoleName
            }, "Invitation prefill loaded."));
        }

        [HttpPost("register")]
        [AllowAnonymous]
        public async Task<IActionResult> Register([FromBody] RegisterRequestModel model)
        {
            if (string.IsNullOrWhiteSpace(model.Email) || string.IsNullOrWhiteSpace(model.Password))
                return BadRequest(ApiResponse<object>.FailureResponse("Email and Password are required."));

            if (!string.IsNullOrWhiteSpace(model.ConfirmPassword) && model.Password != model.ConfirmPassword)
                return BadRequest(ApiResponse<object>.FailureResponse("Passwords do not match."));

            // Enforce Google reCAPTCHA verification whenever reCAPTCHA keys are configured on the platform
            if (_recaptchaService != null && !string.IsNullOrWhiteSpace(_recaptchaService.SiteKey))
            {
                var clientIp = HttpContext.Connection.RemoteIpAddress?.ToString();
                var isCaptchaValid = await _recaptchaService.ValidateTokenAsync(model.RecaptchaToken, clientIp);
                if (!isCaptchaValid)
                {
                    return BadRequest(ApiResponse<object>.FailureResponse("Security verification failed. Please complete the reCAPTCHA challenge and try again."));
                }
            }

            // Dynamic Password policy screening and tenant registration policies with resilience against unapplied database schema migrations
            MisConfigurationSetting? settings = null;
            try
            {
                if (_dbContext != null)
                {
                    settings = await _dbContext.MisConfigurationSettings.AsNoTracking().FirstOrDefaultAsync();
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Could not load MisConfigurationSettings for registration policies (possible database schema drift). Falling back to safe defaults and durable layout configuration.");
            }

            // Durable layout & onboarding policy fallbacks (matches RegistrationFormApiController)
            bool allowPublicRegistration = settings?.AllowPublicRegistration ?? true;
            bool requireApprovalBeforeLogin = settings?.RequireApprovalBeforeLogin ?? false;
            bool requireEmailVerification = settings?.RequireConfirmedEmailToLogin ?? false;
            bool isFormDisabled = false;
            bool isFormPublished = true;
            bool requirePassword = true;
            bool collectInfoOnly = false;
            string registrationSuccessMessage = !string.IsNullOrWhiteSpace(settings?.RegistrationSuccessMessage)
                ? settings.RegistrationSuccessMessage
                : "Registration successful! Welcome to the workspace.";

            if (_dbContext != null)
            {
                try
                {
                    var policyConfigField = await _dbContext.BcpRegistrationFormFields
                        .AsNoTracking()
                        .FirstOrDefaultAsync(f => f.FieldKey == "__form_layout_policy__");
                    if (policyConfigField != null && !string.IsNullOrWhiteSpace(policyConfigField.OptionsJson))
                    {
                        using var doc = JsonDocument.Parse(policyConfigField.OptionsJson);
                        var root = doc.RootElement;
                        if (TryGetPolicyBool(root, "AllowPublicRegistration", "allowPublicRegistration", out var aprVal))
                            allowPublicRegistration = aprVal;
                        if (TryGetPolicyBool(root, "RequireApprovalBeforeLogin", "requireApprovalBeforeLogin", out var rablVal))
                            requireApprovalBeforeLogin = rablVal;
                        if (TryGetPolicyBool(root, "RequireEmailVerification", "requireEmailVerification", out var revVal))
                            requireEmailVerification = revVal;
                        if (TryGetPolicyBool(root, "IsFormDisabled", "isFormDisabled", out var ifdVal))
                            isFormDisabled = ifdVal;
                        if (TryGetPolicyBool(root, "IsFormPublished", "isFormPublished", out var ifpVal))
                            isFormPublished = ifpVal;
                        if (TryGetPolicyBool(root, "RequirePassword", "requirePassword", out var rpVal))
                            requirePassword = rpVal;
                        if (TryGetPolicyBool(root, "CollectInfoOnly", "collectInfoOnly", out var cioVal) && cioVal)
                        {
                            collectInfoOnly = true;
                            requirePassword = false;
                            requireApprovalBeforeLogin = true;
                            requireEmailVerification = false;
                        }
                        if (TryGetPolicyString(root, "RegistrationSuccessMessage", "registrationSuccessMessage", out var rsmVal))
                            registrationSuccessMessage = rsmVal;
                    }
                }
                catch
                {
                    // Fall back cleanly to defaults if layout policy cannot be parsed
                }
            }

            if (isFormDisabled)
            {
                return StatusCode(403, ApiResponse<object>.FailureResponse("The registration form is currently disabled. No new registrations are accepted at this time."));
            }

            if (!isFormPublished && string.IsNullOrWhiteSpace(model.InvitationToken))
            {
                return StatusCode(403, ApiResponse<object>.FailureResponse("This registration form is currently unpublished and not accessible to the public."));
            }

            if ((!requirePassword || collectInfoOnly) && string.IsNullOrWhiteSpace(model.Password))
            {
                // Generate an internal cryptographic password when info-only or passwordless onboarding is enabled
                model.Password = $"Oz!{Convert.ToHexString(RandomNumberGenerator.GetBytes(12))}a1";
            }

            if (requirePassword && !collectInfoOnly)
            {
                if (settings != null)
                {
                    var password = model.Password ?? string.Empty;
                    if (password.Length < settings.PasswordMinLength)
                        return BadRequest(ApiResponse<object>.FailureResponse($"Password must be at least {settings.PasswordMinLength} characters long."));
                    if (settings.PasswordRequireDigit && !password.Any(char.IsDigit))
                        return BadRequest(ApiResponse<object>.FailureResponse("Password must contain at least one numeric digit (0-9)."));
                    if (settings.PasswordRequireUppercase && !password.Any(char.IsUpper))
                        return BadRequest(ApiResponse<object>.FailureResponse("Password must contain at least one uppercase letter (A-Z)."));
                    if (settings.PasswordRequireLowercase && !password.Any(char.IsLower))
                        return BadRequest(ApiResponse<object>.FailureResponse("Password must contain at least one lowercase letter (a-z)."));
                    if (settings.PasswordRequireNonAlphanumeric && !password.Any(c => !char.IsLetterOrDigit(c)))
                        return BadRequest(ApiResponse<object>.FailureResponse("Password must contain at least one special symbol character."));

                    // screening blacklist
                    var compromised = new[] { "123456", "password", "password123", "qwerty", "admin123" };
                    if (compromised.Contains(password.ToLowerInvariant()))
                        return BadRequest(ApiResponse<object>.FailureResponse("This password is on the security blacklist due to high risk. Choose a more secure password."));
                }
                else
                {
                    // Fallback blacklist screening when settings table cannot be fully queried
                    var compromised = new[] { "123456", "password", "password123", "qwerty", "admin123" };
                    if (compromised.Contains((model.Password ?? string.Empty).ToLowerInvariant()))
                        return BadRequest(ApiResponse<object>.FailureResponse("This password is on the security blacklist due to high risk. Choose a more secure password."));
                }
            }

            var existing = await _userManager.FindByEmailAsync(model.Email);
            if (existing != null)
                return BadRequest(ApiResponse<object>.FailureResponse("An account with this email address already exists."));

            if (!string.IsNullOrWhiteSpace(model.PhoneNumber) && _dbContext != null)
            {
                var trimmedPhone = model.PhoneNumber.Trim();
                var normalizedPhone = PhoneNumberNormalizer.Normalize(trimmedPhone);
                var sigDigits = PhoneNumberNormalizer.GetSignificantDigits(trimmedPhone);

                var phoneExists = await _dbContext.Users.AnyAsync(u =>
                    u.PhoneNumber != null &&
                    (u.PhoneNumber == trimmedPhone ||
                     u.PhoneNumber == normalizedPhone ||
                     (sigDigits.Length >= 8 && u.PhoneNumber.EndsWith(sigDigits))));

                if (phoneExists)
                    return BadRequest(ApiResponse<object>.FailureResponse($"An account with phone number '{trimmedPhone}' is already registered."));

                model.PhoneNumber = normalizedPhone;
            }

            string? catName = null;
            if (model.BcpUserCategoryId.HasValue && _dbContext != null)
            {
                var cat = await _dbContext.BcpUserCategories.FirstOrDefaultAsync(c => c.Id == model.BcpUserCategoryId.Value);
                catName = cat?.Name;
            }

            var memberId = _memberIdGenerator != null 
                ? await _memberIdGenerator.GenerateMemberIdAsync(model.FirstName, model.LastName, catName)
                : "CC-" + DateTime.UtcNow.ToString("yyMM") + "-" + RandomNumberGenerator.GetInt32(100, 999);

            // Check invitation token (supports both User Manager BcpUserInvitations and feature Invitations)
            BcpUserInvitation? invitation = null;
            Invitation? featureInvitation = null;
            if (!string.IsNullOrEmpty(model.InvitationToken) && _dbContext != null)
            {
                var emailLower = model.Email.Trim().ToLowerInvariant();
                invitation = await _dbContext.BcpUserInvitations
                    .FirstOrDefaultAsync(i => i.Token == model.InvitationToken && i.Email == emailLower && !i.IsAccepted);
                featureInvitation = await _dbContext.Invitations
                    .FirstOrDefaultAsync(i => i.Token == model.InvitationToken && i.Email.ToLower() == emailLower && !i.IsUsed);

                if (invitation != null && invitation.ExpiresAt < DateTime.UtcNow)
                {
                    return BadRequest(ApiResponse<object>.FailureResponse("The invitation token link is invalid or has expired. Please request a new invitation."));
                }
                if (featureInvitation != null && featureInvitation.ExpiresUtc.HasValue && featureInvitation.ExpiresUtc.Value < DateTime.UtcNow)
                {
                    return BadRequest(ApiResponse<object>.FailureResponse("The invitation token link is invalid or has expired. Please request a new invitation."));
                }
                if (invitation == null && featureInvitation == null)
                {
                    return BadRequest(ApiResponse<object>.FailureResponse("The invitation token link is invalid or has expired. Please request a new invitation."));
                }
            }

            // Check public self-registration policy
            if (invitation == null && featureInvitation == null && !allowPublicRegistration)
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Public registration is currently disabled for this organization. Please request an invitation link from an administrator."));
            }

            // Validate dynamic onboarding fields
            if (_dbContext != null)
            {
                var activeFields = await _dbContext.BcpRegistrationFormFields
                    .AsNoTracking()
                    .Where(f => f.IsActive)
                    .ToListAsync();

                var missingRequired = new List<string>();
                foreach (var f in activeFields)
                {
                    // Check if field is scoped to a specific category
                    if (f.BcpUserCategoryId.HasValue && f.BcpUserCategoryId.Value != model.BcpUserCategoryId)
                    {
                        continue;
                    }

                    if (f.IsRequired)
                    {
                        if (model.CustomAttributes == null ||
                            !model.CustomAttributes.TryGetValue(f.FieldKey, out var val) ||
                            val == null ||
                            string.IsNullOrWhiteSpace(val.ToString()))
                        {
                            missingRequired.Add(f.Label);
                        }
                    }
                }

                if (missingRequired.Count > 0)
                {
                    return BadRequest(ApiResponse<object>.FailureResponse($"Please complete the required fields: {string.Join(", ", missingRequired)}"));
                }
            }

            var requireApproval = requireApprovalBeforeLogin && invitation == null;
            var needsEmailOtp = requireEmailVerification && invitation == null && featureInvitation == null && !collectInfoOnly;
            var initialStatus = (requireApproval || needsEmailOtp) ? UserStatus.Pending : UserStatus.Active;

            var customAttrs = model.CustomAttributes != null
                ? new Dictionary<string, object>(model.CustomAttributes)
                : new Dictionary<string, object>();

            if (!string.IsNullOrWhiteSpace(model.ReferralCode))
            {
                var cleanRefCode = model.ReferralCode.Trim().ToUpperInvariant();
                customAttrs["referral_code"] = cleanRefCode;
                if (_dbContext != null)
                {
                    var referrerId = await _dbContext.Users
                        .AsNoTracking()
                        .Where(u => u.MemberId != null && u.MemberId.ToUpper() == cleanRefCode && u.UserStatus == UserStatus.Active)
                        .Select(u => u.Id)
                        .FirstOrDefaultAsync();
                    if (!string.IsNullOrEmpty(referrerId))
                    {
                        customAttrs["referred_by_profile_id"] = referrerId;
                    }
                }
            }

            if (!string.IsNullOrWhiteSpace(model.OrganizationType))
            {
                customAttrs["organization_type"] = model.OrganizationType.Trim();
            }

            var newUser = new Profile
            {
                Id = Guid.NewGuid().ToString(),
                UserName = model.Email.Trim(),
                Email = model.Email.Trim(),
                FirstName = model.FirstName?.Trim(),
                LastName = model.LastName?.Trim(),
                Title = model.Title?.Trim(),
                PhoneNumber = model.PhoneNumber?.Trim(),
                Designation = model.Designation?.Trim() ?? "Member",
                BcpUserCategoryId = model.BcpUserCategoryId,
                UserStatus = initialStatus,
                JoinDate = DateTime.UtcNow,
                EmailConfirmed = invitation != null, // trust email if came from invitation
                PhoneNumberConfirmed = false,
                MustChangePassword = false,
                RegistrationSource = invitation != null ? "Invited" : (!string.IsNullOrWhiteSpace(model.ReferralCode) ? $"Referred:{model.ReferralCode.Trim().ToUpperInvariant()}" : "SelfRegistered"),
                MemberId = memberId,
                CustomAttributesJson = customAttrs.Count > 0
                    ? JsonSerializer.Serialize(customAttrs)
                    : null
            };

            var createResult = await _userManager.CreateAsync(newUser, model.Password);
            if (!createResult.Succeeded)
            {
                return BadRequest(ApiResponse<object>.FailureResponse(string.Join(", ", createResult.Errors.Select(e => e.Description))));
            }

            // Role assignment
            var assignedRole = invitation?.RoleName ?? "Member";
            string? featureScope = null;
            string? actionRoleStr = null;
            if (assignedRole.Contains(':'))
            {
                var roleParts = assignedRole.Split(':');
                assignedRole = roleParts[0];
                if (roleParts.Length > 1 && !string.IsNullOrWhiteSpace(roleParts[1]))
                    featureScope = roleParts[1];
                if (roleParts.Length > 2 && !string.IsNullOrWhiteSpace(roleParts[2]))
                    actionRoleStr = roleParts[2];
            }

            try
            {
                var roleExists = _dbContext != null && await _dbContext.Roles.AnyAsync(r => r.Name == assignedRole);
                if (roleExists)
                {
                    await _userManager.AddToRoleAsync(newUser, assignedRole);
                }
                else
                {
                    await _userManager.AddToRoleAsync(newUser, "Member");
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to assign role '{Role}' to new user '{Email}'. Falling back to Member.", assignedRole, newUser.Email);
                try { await _userManager.AddToRoleAsync(newUser, "Member"); } catch { }
            }

            // Provision modular capability scope if assigned via invitation
            if (!string.IsNullOrEmpty(featureScope) && _dbContext != null)
            {
                var actionRoleEnum = BcpActionRole.FeatureEditor;
                if (!string.IsNullOrEmpty(actionRoleStr) && System.Enum.TryParse<BcpActionRole>(actionRoleStr, true, out var parsedActionRole))
                {
                    actionRoleEnum = parsedActionRole;
                }
                else if (string.Equals(assignedRole, "Admin", StringComparison.OrdinalIgnoreCase))
                {
                    actionRoleEnum = BcpActionRole.GlobalEditor;
                }
                else if (string.Equals(assignedRole, "Member", StringComparison.OrdinalIgnoreCase))
                {
                    actionRoleEnum = BcpActionRole.Readonly;
                }

                var existingFeatureRole = await _dbContext.BcpUserFeatureRoles
                    .FirstOrDefaultAsync(f => f.ProfileId == newUser.Id && f.FeatureAreaKey == featureScope);

                if (existingFeatureRole == null)
                {
                    _dbContext.BcpUserFeatureRoles.Add(new BcpUserFeatureRole
                    {
                        Id = Guid.CreateVersion7(),
                        ProfileId = newUser.Id,
                        FeatureAreaKey = featureScope,
                        ActionRole = actionRoleEnum,
                        IsActive = true,
                        AssignedBy = invitation?.InvitedByProfileId,
                        Date = DateTime.UtcNow
                    });
                }
                else
                {
                    existingFeatureRole.ActionRole = actionRoleEnum;
                }
            }

            // Complete invitation
            if (invitation != null && _dbContext != null)
            {
                invitation.IsAccepted = true;
                invitation.AcceptedAt = DateTime.UtcNow;
            }
            if (featureInvitation != null && _dbContext != null)
            {
                featureInvitation.IsUsed = true;
            }

            // Ensure Workforce staff roster profile is provisioned ONLY for non-administrator staff members
            bool isAdministrator = string.Equals(assignedRole, "SuperAdmin", StringComparison.OrdinalIgnoreCase) ||
                                   string.Equals(assignedRole, "Admin", StringComparison.OrdinalIgnoreCase);

            if (_dbContext != null && !isAdministrator)
            {
                try
                {
                    var existingStaffProfile = await _dbContext.BcpShiftStaffProfiles
                        .FirstOrDefaultAsync(p => p.UserId == newUser.Id);
                    if (existingStaffProfile == null)
                    {
                        var tenantKey = _tenantProvider?.CurrentTenant ?? "default";
                        var tenantJobRole = await _dbContext.BcpJobRoles.AsNoTracking()
                            .Where(r => (r.TenantKey == tenantKey || r.TenantKey == "default") && r.IsActive)
                            .OrderBy(r => r.SortOrder)
                            .FirstOrDefaultAsync();

                        var tenantStaffType = await _dbContext.BcpStaffTypes.AsNoTracking()
                            .Where(t => t.TenantKey == tenantKey || t.TenantKey == "default")
                            .OrderBy(t => t.Name)
                            .FirstOrDefaultAsync();

                        var cleanJobTitle = !string.IsNullOrWhiteSpace(newUser.Designation) && newUser.Designation.ToLowerInvariant() != "undefined"
                            ? newUser.Designation.Trim()
                            : (tenantJobRole?.Title ?? string.Empty);

                        var cleanStaffTypeName = tenantStaffType?.Name ?? string.Empty;

                        _dbContext.BcpShiftStaffProfiles.Add(new BcpShiftStaffProfile
                        {
                            Id = Guid.CreateVersion7(),
                            TenantKey = tenantKey,
                            UserId = newUser.Id,
                            JobTitle = cleanJobTitle,
                            StaffTypeId = tenantStaffType?.Id,
                            StaffTypeName = cleanStaffTypeName,
                            WorkingAvailability = newUser.UserStatus == UserStatus.Pending ? "Pending Onboarding" : "Available",
                            PreferredWorkingTime = "Any",
                            IsActive = true,
                            CreatedUtc = DateTime.UtcNow,
                            AverageRating = 0m,
                            TotalRatingsCount = 0,
                            PunctualityScorePercent = 0
                        });
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Could not auto-provision BcpShiftStaffProfile for newly registered user {UserId}", newUser.Id);
                }
            }

            // Log activity
            if (_dbContext != null)
            {
                _dbContext.BcpActivityLogs.Add(new BcpActivityLog
                {
                    Id = Guid.NewGuid(),
                    Date = DateTime.UtcNow,
                    Module = "User Management",
                    ActionType = invitation != null ? "Invited Registration" : "Public Registration",
                    PerformedByProfileId = newUser.Id,
                    PerformedByFullName = newUser.FullName,
                    TargetProfileId = newUser.Id,
                    TargetFullName = newUser.FullName,
                    Description = $"New member registered: '{newUser.FullName}' ({newUser.Email}) - Status: {initialStatus}",
                    IpAddress = Request.Headers["X-Forwarded-For"].FirstOrDefault() ?? Request.HttpContext.Connection.RemoteIpAddress?.ToString()
                });
                await _dbContext.SaveChangesAsync();
            }

            // If email OTP verification is required, keep account Pending/inactive, dispatch 6-digit OTP, and redirect to verification page
            if (needsEmailOtp)
            {
                await QueueEmailVerificationOtpAsync(newUser);
                var emailVerifyResponse = new
                {
                    userId = newUser.Id,
                    email = newUser.Email,
                    fullName = newUser.FullName,
                    memberId = newUser.MemberId,
                    status = "PendingEmailVerification",
                    requiresEmailVerification = true,
                    requiresApproval = requireApproval,
                    message = registrationSuccessMessage
                };
                return Ok(ApiResponse<object>.SuccessResponse(emailVerifyResponse, registrationSuccessMessage));
            }

            // If approval is required by the tenant's onboarding policy, do not issue an immediate JWT token
            if (requireApproval)
            {
                var pendingResponse = new
                {
                    userId = newUser.Id,
                    email = newUser.Email,
                    fullName = newUser.FullName,
                    memberId = newUser.MemberId,
                    status = "PendingApproval",
                    requiresApproval = true,
                    requiresEmailVerification = false,
                    message = registrationSuccessMessage
                };
                return Ok(ApiResponse<object>.SuccessResponse(pendingResponse, registrationSuccessMessage));
            }

            var token = await GenerateJwtTokenAsync(newUser);
            var responseData = new LoginResponseModel
            {
                Token = token,
                UserId = newUser.Id,
                FullName = $"{newUser.FirstName} {newUser.LastName}".Trim(),
                Email = newUser.Email ?? string.Empty,
                AvatarUrl = newUser.AvatarUrl,
                MustChangePassword = false,
                Roles = new List<string> { assignedRole }
            };

            var successMsg = !string.IsNullOrWhiteSpace(registrationSuccessMessage)
                ? registrationSuccessMessage
                : "Registration successful! Welcome to the workspace.";

            return Ok(ApiResponse<LoginResponseModel>.SuccessResponse(responseData, successMsg));
        }

        [HttpPost("password/force-change")]
        [Authorize]
        public async Task<IActionResult> ForceChangePassword([FromBody] ForceChangePasswordRequest model)
        {
            if (string.IsNullOrWhiteSpace(model.NewPassword))
                return BadRequest(ApiResponse<object>.FailureResponse("New password is required."));

            var userId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            if (string.IsNullOrEmpty(userId))
                return Unauthorized(ApiResponse<object>.FailureResponse("User identity not resolved."));

            var user = await _userManager.FindByIdAsync(userId);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("User not found."));

            IdentityResult changeResult;
            if (!string.IsNullOrWhiteSpace(model.OldPassword))
            {
                changeResult = await _userManager.ChangePasswordAsync(user, model.OldPassword, model.NewPassword);
            }
            else
            {
                await _userManager.RemovePasswordAsync(user);
                changeResult = await _userManager.AddPasswordAsync(user, model.NewPassword);
            }

            if (!changeResult.Succeeded)
            {
                return BadRequest(ApiResponse<object>.FailureResponse(string.Join(", ", changeResult.Errors.Select(e => e.Description))));
            }

            user.MustChangePassword = false;
            await _userManager.UpdateAsync(user);

            if (_dbContext != null)
            {
                _dbContext.BcpActivityLogs.Add(new BcpActivityLog
                {
                    Id = Guid.NewGuid(),
                    Date = DateTime.UtcNow,
                    Module = "Security",
                    ActionType = "Password Change",
                    PerformedByProfileId = user.Id,
                    PerformedByFullName = user.FullName,
                    TargetProfileId = user.Id,
                    TargetFullName = user.FullName,
                    Description = $"User '{user.FullName}' successfully changed password.",
                    IpAddress = Request.Headers["X-Forwarded-For"].FirstOrDefault() ?? Request.HttpContext.Connection.RemoteIpAddress?.ToString()
                });

                _dbContext.BcpNotifications.Add(new BcpNotification
                {
                    UserId = user.Id,
                    Title = "Account Password Updated",
                    Message = "Your account password was successfully updated.",
                    ActionUrl = "/users/workspace/security",
                    Module = "Security",
                    Icon = "lock_reset",
                    Category = BcpMessageCategory.Security,
                    Priority = BcpMessagePriority.High,
                    CreatedAt = DateTime.UtcNow
                });

                await _dbContext.SaveChangesAsync();
            }

            return Ok(ApiResponse<object>.SuccessResponse(null, "Password updated successfully!"));
        }

        [HttpPost("password/reset")]
        [AllowAnonymous]
        public async Task<IActionResult> ResetPasswordWithToken([FromBody] ResetPasswordWithTokenRequest model)
        {
            if (string.IsNullOrWhiteSpace(model.Email) || string.IsNullOrWhiteSpace(model.Token) || string.IsNullOrWhiteSpace(model.NewPassword))
                return BadRequest(ApiResponse<object>.FailureResponse("Email, Reset Token, and New Password are required."));

            var user = await _userManager.FindByEmailAsync(model.Email);
            if (user == null)
                return BadRequest(ApiResponse<object>.FailureResponse("Invalid password reset request."));

            var resetResult = await _userManager.ResetPasswordAsync(user, model.Token, model.NewPassword);
            if (!resetResult.Succeeded)
            {
                return BadRequest(ApiResponse<object>.FailureResponse(string.Join(", ", resetResult.Errors.Select(e => e.Description))));
            }

            user.MustChangePassword = false;
            await _userManager.UpdateAsync(user);

            if (_dbContext != null)
            {
                _dbContext.BcpActivityLogs.Add(new BcpActivityLog
                {
                    Id = Guid.NewGuid(),
                    Date = DateTime.UtcNow,
                    Module = "Security",
                    ActionType = "Password Reset Token",
                    PerformedByProfileId = user.Id,
                    PerformedByFullName = user.FullName,
                    TargetProfileId = user.Id,
                    TargetFullName = user.FullName,
                    Description = $"User '{user.FullName}' reset their password.",
                    IpAddress = Request.Headers["X-Forwarded-For"].FirstOrDefault() ?? Request.HttpContext.Connection.RemoteIpAddress?.ToString()
                });
                await _dbContext.SaveChangesAsync();
            }

            return Ok(ApiResponse<object>.SuccessResponse(null, "Password reset successfully!"));
        }

        [HttpPost("logout")]
        [Authorize]
        public async Task<IActionResult> Logout()
        {
            // Terminate current device session in DB
            var currentUserId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var jti = User.FindFirst(JwtRegisteredClaimNames.Jti)?.Value;
            if (!string.IsNullOrEmpty(currentUserId) && !string.IsNullOrEmpty(jti) && _dbContext != null)
            {
                var session = await _dbContext.BcpUserDevices.FirstOrDefaultAsync(d => d.UserId == currentUserId && d.JwtId == jti);
                if (session != null)
                {
                    session.IsActiveSession = false;
                    await _dbContext.SaveChangesAsync();
                }
            }

            await _signInManager.SignOutAsync();
            return Ok(ApiResponse<object>.SuccessResponse(null, "Logged out successfully."));
        }

        [HttpPost("password/change")]
        [Authorize]
        public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest model)
        {
            if (string.IsNullOrWhiteSpace(model.OldPassword) || string.IsNullOrWhiteSpace(model.NewPassword))
                return BadRequest(ApiResponse<object>.FailureResponse("Old Password and New Password are required."));

            var userId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            if (string.IsNullOrEmpty(userId)) return Unauthorized(ApiResponse<object>.FailureResponse("Unauthorized access."));

            var user = await _userManager.FindByIdAsync(userId);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("User not found."));

            var changeResult = await _userManager.ChangePasswordAsync(user, model.OldPassword, model.NewPassword);
            if (!changeResult.Succeeded)
            {
                return BadRequest(ApiResponse<object>.FailureResponse(string.Join(", ", changeResult.Errors.Select(e => e.Description))));
            }

            // Record operational activity log
            if (_dbContext != null)
            {
                _dbContext.BcpActivityLogs.Add(new BcpActivityLog
                {
                    Id = Guid.CreateVersion7(),
                    ActionType = "PASSWORD_CHANGED",
                    Description = $"User '{user.Email}' updated their account password.",
                    Module = "Security",
                    PerformedByProfileId = user.Id,
                    PerformedByFullName = $"{user.FirstName} {user.LastName}".Trim(),
                    PerformedByUserEmail = user.Email,
                    Date = DateTime.UtcNow,
                    IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "127.0.0.1",
                    UserAgent = Request.Headers.UserAgent.ToString()
                });
                await _dbContext.SaveChangesAsync();
            }

            // Dispatch real-time security alert notification
            if (_notificationDispatcher != null)
            {
                await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                {
                    TargetType = NotificationDispatchTarget.SingleUser,
                    TargetUserId = user.Id,
                    TenantKey = _tenantProvider?.CurrentTenant,
                    Title = "Security Alert: Password Changed",
                    Message = "Your account password was successfully updated.",
                    Severity = NotificationSeverity.Success,
                    Channels = NotificationChannels.InApp,
                    ActionUrl = "/identity/console/account?tab=password",
                    Module = "Security",
                    Icon = "lock_reset",
                    Category = BcpMessageCategory.Security,
                    Priority = BcpMessagePriority.High
                });
            }

            return Ok(ApiResponse<object>.SuccessResponse(null, "Password changed successfully."));
        }

        [HttpGet("mfa")]
        [Authorize]
        public async Task<IActionResult> GetMfaStatus()
        {
            var userId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            if (string.IsNullOrEmpty(userId)) return Unauthorized(ApiResponse<object>.FailureResponse("Unauthorized."));

            var user = await _userManager.FindByIdAsync(userId);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("User not found."));

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                mfaEnabled = user.TwoFactorEnabled,
                provider = user.PreferredTwoFactorProvider.ToString()
            }, "MFA status retrieved."));
        }

        [HttpPost("mfa/configure")]
        [Authorize]
        public async Task<IActionResult> ConfigureMfa([FromBody] ConfigureMfaRequest request)
        {
            var userId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            if (string.IsNullOrEmpty(userId)) return Unauthorized(ApiResponse<object>.FailureResponse("Unauthorized."));

            var user = await _userManager.FindByIdAsync(userId);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("User not found."));

            if (request.Provider == "None")
            {
                user.TwoFactorEnabled = false;
                user.PreferredTwoFactorProvider = BcpTwoFactorProvider.None;
                await _userManager.UpdateAsync(user);

                if (_dbContext != null)
                {
                    _dbContext.BcpActivityLogs.Add(new BcpActivityLog
                    {
                        Id = Guid.CreateVersion7(),
                        ActionType = "MFA_DISABLED",
                        Description = $"User '{user.Email}' disabled two-factor authentication.",
                        Module = "Security",
                        PerformedByProfileId = user.Id,
                        PerformedByFullName = $"{user.FirstName} {user.LastName}".Trim(),
                        PerformedByUserEmail = user.Email,
                        Date = DateTime.UtcNow,
                        IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "127.0.0.1",
                        UserAgent = Request.Headers.UserAgent.ToString()
                    });
                    await _dbContext.SaveChangesAsync();
                }

                if (_notificationDispatcher != null)
                {
                    await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                    {
                        TargetType = NotificationDispatchTarget.SingleUser,
                        TargetUserId = user.Id,
                        TenantKey = _tenantProvider?.CurrentTenant,
                        Title = "Security Alert: Two-Factor Disabled",
                        Message = "Two-factor authentication has been disabled on your account. Your account security may be reduced.",
                        Severity = NotificationSeverity.Warning,
                        Channels = NotificationChannels.InApp,
                        ActionUrl = "/identity/console/account?tab=2fa",
                        Module = "Security",
                        Icon = "warning",
                        Category = BcpMessageCategory.Security,
                        Priority = BcpMessagePriority.High
                    });
                }

                return Ok(ApiResponse<object>.SuccessResponse(null, "Two-Factor authentication disabled successfully."));
            }

            if (!System.Enum.TryParse<BcpTwoFactorProvider>(request.Provider, out var provider))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Invalid Two-Factor Authentication provider."));
            }

            if (provider == BcpTwoFactorProvider.GoogleAuthenticator || provider == BcpTwoFactorProvider.MicrosoftAuthenticator)
            {
                var key = await _userManager.GetAuthenticatorKeyAsync(user);
                if (string.IsNullOrEmpty(key))
                {
                    await _userManager.ResetAuthenticatorKeyAsync(user);
                    key = await _userManager.GetAuthenticatorKeyAsync(user);
                }

                // Resolve dynamic tenant brand name to identify this workspace in authenticator apps
                string brandName = "Workspace";
                if (_dbContext != null)
                {
                    try
                    {
                        var siteSetting = await _dbContext.MisWebsiteSettings.AsNoTracking().FirstOrDefaultAsync();
                        if (!string.IsNullOrWhiteSpace(siteSetting?.BrandName))
                        {
                            brandName = siteSetting.BrandName.Trim();
                        }
                        else if (!string.IsNullOrWhiteSpace(siteSetting?.CompanyName))
                        {
                            brandName = siteSetting.CompanyName.Trim();
                        }
                    }
                    catch (Exception ex)
                    {
                        _logger.LogDebug(ex, "Could not resolve tenant brand name for MFA QR code, fallback to default.");
                    }
                }

                var appName = provider == BcpTwoFactorProvider.GoogleAuthenticator ? "GoogleAuthenticator" : "MicrosoftAuthenticator";
                var safeBrand = Uri.EscapeDataString(brandName);
                var safeEmail = Uri.EscapeDataString(user.Email ?? "user");
                var qrCodeUrl = $"otpauth://totp/{safeBrand}:{safeEmail}?secret={key}&issuer={safeBrand}&label={safeBrand}";

                return Ok(ApiResponse<object>.SuccessResponse(new
                {
                    SecretKey = key,
                    QrCodeUrl = qrCodeUrl,
                    Provider = appName,
                    BrandName = brandName
                }, "Authenticator setup initiated. Enter the code to verify."));
            }
            else if (provider == BcpTwoFactorProvider.Email || provider == BcpTwoFactorProvider.SMS)
            {
                if (provider == BcpTwoFactorProvider.SMS && string.IsNullOrEmpty(user.PhoneNumber))
                {
                    return BadRequest(ApiResponse<object>.FailureResponse("Please configure and verify a phone number on your profile first."));
                }

                // Send test OTP
                var mfaOtp = Random.Shared.Next(100000, 999999).ToString();
                var expiryTicks = DateTime.UtcNow.AddMinutes(5).Ticks;
                await _userManager.SetAuthenticationTokenAsync(user, "OzikolMfa", "SetupMfaCode", $"{mfaOtp}:{expiryTicks}");

                if (_notificationDispatcher != null)
                {
                    if (provider == BcpTwoFactorProvider.Email && !string.IsNullOrWhiteSpace(user.Email))
                    {
                        await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                        {
                            TargetType = NotificationDispatchTarget.SingleUser,
                            TargetUserId = user.Id,
                            RecipientEmail = user.Email,
                            RecipientName = !string.IsNullOrWhiteSpace(user.FirstName) ? user.FirstName : user.FullName,
                            Title = "MFA Configuration Verification Code",
                            Message = $"Your MFA setup verification code is {mfaOtp}. Valid for 5 minutes.",
                            EmailSubject = "MFA Configuration Verification Code",
                            EmailHtmlBody = $"<p style='color:#334155; font-size:14px; line-height:1.6; margin-top:0;'>Use the following verification code to complete your two-factor authentication setup:</p><div style='font-size:32px; font-weight:800; color:#0050e5; padding:16px 0; letter-spacing:6px; text-align:center;'>{mfaOtp}</div><p style='color:#64748b; font-size:12px; margin-bottom:0;'>Valid for 5 minutes.</p>",
                            Category = BcpMessageCategory.Security,
                            Priority = BcpMessagePriority.Urgent,
                            Severity = NotificationSeverity.Update,
                            Channels = NotificationChannels.Email,
                            SendEmailCopy = true
                        });
                    }
                    else if (provider == BcpTwoFactorProvider.SMS && !string.IsNullOrWhiteSpace(user.PhoneNumber))
                    {
                        await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                        {
                            TargetType = NotificationDispatchTarget.SingleUser,
                            TargetUserId = user.Id,
                            RecipientName = !string.IsNullOrWhiteSpace(user.FirstName) ? user.FirstName : user.FullName,
                            Title = "MFA Verification Code",
                            Message = $"Your MFA verification code is {mfaOtp}.",
                            SmsMessage = $"Your MFA verification code is {mfaOtp}.",
                            Category = BcpMessageCategory.Security,
                            Priority = BcpMessagePriority.Urgent,
                            Severity = NotificationSeverity.Update,
                            Channels = NotificationChannels.Sms
                        });
                    }
                }

                return Ok(ApiResponse<object>.SuccessResponse(new { Provider = provider.ToString() }, "Verification OTP sent."));
            }

            return BadRequest(ApiResponse<object>.FailureResponse("MFA Provider not supported."));
        }

        [HttpPost("mfa/verify")]
        [Authorize]
        public async Task<IActionResult> VerifyMfa([FromBody] VerifyMfaRequest request)
        {
            var userId = User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
            if (string.IsNullOrEmpty(userId)) return Unauthorized(ApiResponse<object>.FailureResponse("Unauthorized."));

            var user = await _userManager.FindByIdAsync(userId);
            if (user == null) return NotFound(ApiResponse<object>.FailureResponse("User not found."));

            if (!System.Enum.TryParse<BcpTwoFactorProvider>(request.Provider, out var provider))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Invalid provider."));
            }

            bool isValid = false;

            if (provider == BcpTwoFactorProvider.GoogleAuthenticator || provider == BcpTwoFactorProvider.MicrosoftAuthenticator)
            {
                isValid = await _userManager.VerifyTwoFactorTokenAsync(user, TokenOptions.DefaultAuthenticatorProvider, request.Code);
            }
            else
            {
                var tokenVal = await _userManager.GetAuthenticationTokenAsync(user, "OzikolMfa", "SetupMfaCode");
                if (!string.IsNullOrEmpty(tokenVal))
                {
                    var parts = tokenVal.Split(':');
                    if (parts.Length == 2 && parts[0] == request.Code.Trim())
                    {
                        if (long.TryParse(parts[1], out var expiryTicks))
                        {
                            if (DateTime.UtcNow.Ticks <= expiryTicks)
                            {
                                isValid = true;
                                await _userManager.RemoveAuthenticationTokenAsync(user, "OzikolMfa", "SetupMfaCode");
                            }
                        }
                    }
                }
            }

            if (!isValid)
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Incorrect or expired verification code."));
            }

            // Save MFA State
            user.TwoFactorEnabled = true;
            user.PreferredTwoFactorProvider = provider;
            await _userManager.UpdateAsync(user);

            // Generate 8 Single-use recovery backup codes
            var codes = new List<string>();
            if (_dbContext != null)
            {
                // clear old backup codes
                var oldCodes = await _dbContext.BcpUserMfaBackupCodes.Where(c => c.UserId == user.Id).ToListAsync();
                _dbContext.BcpUserMfaBackupCodes.RemoveRange(oldCodes);

                for (int i = 0; i < 8; i++)
                {
                    var rawCode = Random.Shared.Next(100000, 999999).ToString();
                    codes.Add(rawCode);

                    var hashed = Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(rawCode)));
                    _dbContext.BcpUserMfaBackupCodes.Add(new BcpUserMfaBackupCode
                    {
                        Id = Guid.CreateVersion7(),
                        UserId = user.Id,
                        HashedCode = hashed,
                        IsUsed = false
                    });
                }
                await _dbContext.SaveChangesAsync();

                // Record operational activity log
                _dbContext.BcpActivityLogs.Add(new BcpActivityLog
                {
                    Id = Guid.CreateVersion7(),
                    ActionType = "MFA_ENABLED",
                    Description = $"User '{user.Email}' configured and enabled two-factor authentication ({user.PreferredTwoFactorProvider}).",
                    Module = "Security",
                    PerformedByProfileId = user.Id,
                    PerformedByFullName = $"{user.FirstName} {user.LastName}".Trim(),
                    PerformedByUserEmail = user.Email,
                    Date = DateTime.UtcNow,
                    IpAddress = HttpContext.Connection.RemoteIpAddress?.ToString() ?? "127.0.0.1",
                    UserAgent = Request.Headers.UserAgent.ToString()
                });
                await _dbContext.SaveChangesAsync();

                // Dispatch real-time security alert notification
                if (_notificationDispatcher != null)
                {
                    await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                    {
                        TargetType = NotificationDispatchTarget.SingleUser,
                        TargetUserId = user.Id,
                        TenantKey = _tenantProvider?.CurrentTenant,
                        Title = "Security Update: Two-Factor Enabled",
                        Message = "Two-factor authentication has been successfully configured and activated on your account.",
                        Severity = NotificationSeverity.Success,
                        Channels = NotificationChannels.InApp,
                        ActionUrl = "/identity/console/account?tab=2fa",
                        Module = "Security",
                        Icon = "verified_user",
                        Category = BcpMessageCategory.Security,
                        Priority = BcpMessagePriority.Normal
                    });
                }
            }

            return Ok(ApiResponse<object>.SuccessResponse(new { backupCodes = codes }, "Two-factor authentication successfully configured and verified."));
        }

        private async Task SyncUserGroupOnLoginAsync(Profile user, UserManager<Profile> activeUserManager, DashboardDbContext? activeDbContext)
        {
            if (activeDbContext == null) return;

            try
            {
                // Collect ALL assigned User Group IDs (union of BcpUserGroupMemberships + primary Profile.BcpUserGroupId)
                var assignedGroupIds = new HashSet<Guid>();
                if (user.BcpUserGroupId.HasValue)
                {
                    assignedGroupIds.Add(user.BcpUserGroupId.Value);
                }

                try
                {
                    var membershipIds = await activeDbContext.BcpUserGroupMemberships
                        .AsNoTracking()
                        .Where(m => m.ProfileId == user.Id)
                        .Select(m => m.BcpUserGroupId)
                        .ToListAsync();
                    foreach (var gid in membershipIds) assignedGroupIds.Add(gid);
                }
                catch
                {
                    // Defensive if BcpUserGroupMemberships migration is pending
                }

                var assignedGroups = new List<BcpUserGroup>();
                if (assignedGroupIds.Count > 0)
                {
                    assignedGroups = await activeDbContext.BcpUserGroups
                        .Include(g => g.Permissions)
                        .Where(g => assignedGroupIds.Contains(g.Id))
                        .ToListAsync();
                }
                else
                {
                    var idRoles = await activeUserManager.GetRolesAsync(user);
                    var isUserAdmin = idRoles.Any(r => string.Equals(r, "Admin", StringComparison.OrdinalIgnoreCase) || string.Equals(r, "SuperAdmin", StringComparison.OrdinalIgnoreCase));

                    var fallbackGroup = isUserAdmin
                        ? await activeDbContext.BcpUserGroups.Include(g => g.Permissions).FirstOrDefaultAsync(g => g.Name == "Administrator" || g.BaseRole == "Admin")
                        : await activeDbContext.BcpUserGroups.Include(g => g.Permissions).FirstOrDefaultAsync(g => g.IsDefault)
                          ?? await activeDbContext.BcpUserGroups.Include(g => g.Permissions).FirstOrDefaultAsync(g => g.Name == "Member");

                    if (fallbackGroup != null)
                    {
                        user.BcpUserGroupId = fallbackGroup.Id;
                        await activeDbContext.SaveChangesAsync();
                        assignedGroups.Add(fallbackGroup);
                    }
                }

                if (assignedGroups.Count > 0)
                {
                    var isUnrestrictedAdmin = assignedGroups.Any(g =>
                    {
                        var gPerms = g.Permissions?.Where(p => p.ActionRole != BcpActionRole.None).ToList() ?? new List<BcpUserGroupPermission>();
                        return gPerms.Count == 0 && (g.Name.Equals("Administrator", StringComparison.OrdinalIgnoreCase) || string.Equals(g.BaseRole?.Trim(), "Admin", StringComparison.OrdinalIgnoreCase));
                    });

                    var rawPerms = assignedGroups
                        .SelectMany(g => g.Permissions ?? Enumerable.Empty<BcpUserGroupPermission>())
                        .Where(p => !string.IsNullOrWhiteSpace(p.FeatureAreaKey) && p.ActionRole != BcpActionRole.None)
                        .Select(p => (p.FeatureAreaKey, p.ActionRole));

                    var mergedPerms = FeatureSubRoleCatalog.MergePermissions(rawPerms);

                    // Synchronize BcpUserFeatureRoles with the merged multi-group effective permission set
                    var existingFeatureRoles = await activeDbContext.BcpUserFeatureRoles
                        .Where(f => f.ProfileId == user.Id)
                        .ToListAsync();

                    if (isUnrestrictedAdmin || mergedPerms.Count == 0)
                    {
                        if (existingFeatureRoles.Count > 0)
                        {
                            activeDbContext.BcpUserFeatureRoles.RemoveRange(existingFeatureRoles);
                            await activeDbContext.SaveChangesAsync();
                        }
                    }
                    else
                    {
                        var existingByKey = new Dictionary<string, BcpUserFeatureRole>(StringComparer.OrdinalIgnoreCase);
                        var duplicatesOrStale = new List<BcpUserFeatureRole>();

                        foreach (var fr in existingFeatureRoles)
                        {
                            var k = fr.FeatureAreaKey?.Trim() ?? string.Empty;
                            if (string.IsNullOrEmpty(k) || !mergedPerms.ContainsKey(k) || existingByKey.ContainsKey(k))
                            {
                                duplicatesOrStale.Add(fr);
                            }
                            else
                            {
                                existingByKey[k] = fr;
                            }
                        }

                        if (duplicatesOrStale.Count > 0)
                        {
                            activeDbContext.BcpUserFeatureRoles.RemoveRange(duplicatesOrStale);
                        }

                        foreach (var kvp in mergedPerms)
                        {
                            if (existingByKey.TryGetValue(kvp.Key, out var existingRole))
                            {
                                if (existingRole.ActionRole != kvp.Value || !existingRole.IsActive)
                                {
                                    existingRole.ActionRole = kvp.Value;
                                    existingRole.IsActive = true;
                                }
                            }
                            else
                            {
                                activeDbContext.BcpUserFeatureRoles.Add(new BcpUserFeatureRole
                                {
                                    Id = Guid.NewGuid(),
                                    ProfileId = user.Id,
                                    FeatureAreaKey = kvp.Key,
                                    ActionRole = kvp.Value,
                                    IsActive = true,
                                    Date = DateTime.UtcNow
                                });
                            }
                        }

                        await activeDbContext.SaveChangesAsync();
                    }

                    // Align ASP.NET Identity role to highest effective tier across all assigned groups
                    string targetRole;
                    if (isUnrestrictedAdmin)
                    {
                        targetRole = "Admin";
                    }
                    else if (mergedPerms.Values.Any(v => v == BcpActionRole.GlobalEditor))
                    {
                        targetRole = "Global Editor";
                    }
                    else if (mergedPerms.Values.Any(v => v == BcpActionRole.FeatureEditor))
                    {
                        targetRole = "Feature Editor";
                    }
                    else if (mergedPerms.Values.Any(v => v == BcpActionRole.ReadOnly))
                    {
                        targetRole = "Read Only";
                    }
                    else
                    {
                        var nonMemberBase = assignedGroups
                            .Select(g => g.BaseRole?.Trim())
                            .FirstOrDefault(r => !string.IsNullOrWhiteSpace(r) && !string.Equals(r, "Member", StringComparison.OrdinalIgnoreCase) && !string.Equals(r, "Admin", StringComparison.OrdinalIgnoreCase));
                        targetRole = nonMemberBase ?? "Member";
                    }

                    var currentIdentityRoles = await activeUserManager.GetRolesAsync(user);
                    if (!currentIdentityRoles.Contains("SuperAdmin") && !string.IsNullOrWhiteSpace(targetRole))
                    {
                        if (!currentIdentityRoles.Contains(targetRole))
                        {
                            var toRemove = currentIdentityRoles.Where(r => !string.Equals(r, targetRole, StringComparison.OrdinalIgnoreCase)).ToList();
                            if (toRemove.Count > 0)
                            {
                                await activeUserManager.RemoveFromRolesAsync(user, toRemove);
                            }
                            await activeUserManager.AddToRoleAsync(user, targetRole);
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to synchronize user group blueprint on login.");
            }
        }

        private async Task<string> GenerateJwtTokenAsync(Profile user, string? tenantKey = null, IEnumerable<string>? rolesList = null, string? jwtId = null)
        {
            var jwtKey = Environment.GetEnvironmentVariable("Jwt__Key")
                ?? Environment.GetEnvironmentVariable("JWT_KEY")
                ?? _configuration["Jwt:Key"]
                ?? throw new InvalidOperationException("CRITICAL SECURITY CONFIGURATION ERROR: 'Jwt:Key' is missing. Configure 'Jwt__Key' in your .env file.");
            var jwtIssuer = _configuration["Jwt:Issuer"] ?? "Ozikol-BCC.Api";
            var jwtAudience = _configuration["Jwt:Audience"] ?? "Ozikol-BCC.Client";

            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey));
            var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

            var claims = new List<Claim>
            {
                new Claim(JwtRegisteredClaimNames.Sub, user.Id),
                new Claim(JwtRegisteredClaimNames.Email, user.Email ?? string.Empty),
                new Claim(JwtRegisteredClaimNames.Jti, jwtId ?? Guid.NewGuid().ToString()),
                new Claim(ClaimTypes.NameIdentifier, user.Id),
                new Claim(ClaimTypes.Name, $"{user.FirstName} {user.LastName}".Trim()),
            };

            var activeTenant = tenantKey ?? _tenantProvider?.CurrentTenant;
            if (!string.IsNullOrEmpty(activeTenant))
            {
                claims.Add(new Claim("tenant_key", activeTenant));
            }

            try
            {
                var roles = (rolesList as List<string>) ?? rolesList?.ToList() ?? (await _userManager.GetRolesAsync(user))?.ToList() ?? new List<string>();
                if (_dbContext != null)
                {
                    try
                    {
                        var featureRoles = await _dbContext.BcpUserFeatureRoles
                            .AsNoTracking()
                            .Where(f => f.ProfileId == user.Id && f.IsActive && !string.IsNullOrEmpty(f.FeatureAreaKey))
                            .ToListAsync();
                        foreach (var fr in featureRoles)
                        {
                            var actionName = fr.ActionRole.ToString();
                            var composite = $"FeatureEditor:{fr.FeatureAreaKey}:{actionName}";
                            if (!roles.Contains(composite, StringComparer.OrdinalIgnoreCase))
                            {
                                roles.Add(composite);
                            }
                            var shortTag = fr.ActionRole == BcpActionRole.Readonly
                                ? $"ReadOnly:{fr.FeatureAreaKey}"
                                : $"FeatureEdit:{fr.FeatureAreaKey}";
                            if (!roles.Contains(shortTag, StringComparer.OrdinalIgnoreCase))
                            {
                                roles.Add(shortTag);
                            }

                            if (fr.ActionRole == BcpActionRole.GlobalEditor && !roles.Contains("Global Editor", StringComparer.OrdinalIgnoreCase))
                            {
                                roles.Add("Global Editor");
                            }
                            else if (fr.ActionRole == BcpActionRole.FeatureEditor && !roles.Contains("Feature Editor", StringComparer.OrdinalIgnoreCase))
                            {
                                roles.Add("Feature Editor");
                            }
                            else if (fr.ActionRole == BcpActionRole.Readonly && !roles.Contains("Read Only", StringComparer.OrdinalIgnoreCase))
                            {
                                roles.Add("Read Only");
                            }
                        }
                    }
                    catch
                    {
                        // Ignore if tenant DB table is not migrated yet
                    }
                }
                if (roles.Count == 0)
                {
                    roles.Add("Member");
                }

                var expandedClaims = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (var role in roles)
                {
                    expandedClaims.Add(role);
                    var spaceless = role.Replace(" ", "");
                    expandedClaims.Add(spaceless);
                }

                foreach (var role in expandedClaims)
                {
                    claims.Add(new Claim(ClaimTypes.Role, role));
                    claims.Add(new Claim("role", role));
                }
            }
            catch
            {
                claims.Add(new Claim(ClaimTypes.Role, "Member"));
                claims.Add(new Claim("role", "Member"));
            }

            var token = new JwtSecurityToken(
                issuer: jwtIssuer,
                audience: jwtAudience,
                claims: claims,
                expires: DateTime.UtcNow.AddDays(7),
                signingCredentials: creds
            );

            return new JwtSecurityTokenHandler().WriteToken(token);
        }

        public class LoginRequestModel : Controllers.LoginRequestModel { }
        public class LoginResponseModel : Controllers.LoginResponseModel { }
    }

    public class LoginRequestModel
    {
        public string Email { get; set; } = string.Empty;
        public string Password { get; set; } = string.Empty;
    }

    public class LoginResponseModel
    {
        public string Token { get; set; } = string.Empty;
        public string UserId { get; set; } = string.Empty;
        public string FullName { get; set; } = string.Empty;
        public string Email { get; set; } = string.Empty;
        public string? AvatarUrl { get; set; }
        public string? TenantKey { get; set; }
        public string? OrganizationName { get; set; }

        /// <summary>
        /// Dedicated company logo URL uploaded in BCC Admin settings, or null if using monogram initials.
        /// </summary>
        public string? LogoUrl { get; set; }

        public bool MustChangePassword { get; set; }

        /// <summary>
        /// Indicates if the user account requires completing multi-stage registration onboarding.
        /// </summary>
        public bool RequiresOnboarding { get; set; }

        /// <summary>
        /// The specific onboarding step the applicant should resume at if incomplete.
        /// </summary>
        public int OnboardingStep { get; set; } = 1;

        public List<string> Roles { get; set; } = new List<string>();

        /// <summary>
        /// Granular effective permissions (isSuperAdmin, isAdmin, hasGlobalEdit, features dictionary).
        /// </summary>
        public EffectiveUserPermissionsDto EffectivePermissions { get; set; } = new();

        /// <summary>
        /// List of active licensed modular feature codes for the user's organization.
        /// </summary>
        public List<string> LicensedTenantFeatures { get; set; } = new();

        /// <summary>
        /// Specific modular feature authority keys assigned to this individual user via BcpUserFeatureRoles.
        /// When present on a non-admin account, the user is strictly scoped to these feature areas.
        /// </summary>
        public List<string> AssignedFeatureKeys { get; set; } = new();

        /// <summary>
        /// Display name of the user's assigned User Group (e.g. "Administrator", "Member", "Operations Manager").
        /// </summary>
        public string? UserGroupName { get; set; }

        /// <summary>
        /// Unique identifier of the user's assigned User Group.
        /// </summary>
        public Guid? UserGroupId { get; set; }
    }

    /// <summary>
    /// Effective granular permissions mapped from roles, capability modifiers, and feature tags.
    /// </summary>
    public class EffectiveUserPermissionsDto
    {
        public bool IsSuperAdmin { get; set; }
        public bool IsAdmin { get; set; }
        public bool HasGlobalEdit { get; set; }
        public bool CanAccessAdminConsole { get; set; }
        public Dictionary<string, string> Features { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    }

    public class VerifyLoginMfaRequest
    {
        public string UserId { get; set; } = string.Empty;
        public string Code { get; set; } = string.Empty;
        public bool TrustDevice { get; set; } = false;
        public string? TenantKey { get; set; }
    }

    public class ResendLoginMfaRequest
    {
        public string UserId { get; set; } = string.Empty;
        public string? TenantKey { get; set; }
    }

    public class ConfigureMfaRequest
    {
        public string Provider { get; set; } = "None"; // None, GoogleAuthenticator, MicrosoftAuthenticator, Email, SMS
    }

    public class VerifyMfaRequest
    {
        public string Provider { get; set; } = "None";
        public string Code { get; set; } = string.Empty;
    }

    public class ChangePasswordRequest
    {
        public string OldPassword { get; set; } = string.Empty;
        public string NewPassword { get; set; } = string.Empty;
    }

    public class RegisterRequestModel
    {
        public string Email { get; set; } = string.Empty;
        public string Password { get; set; } = string.Empty;
        public string? ConfirmPassword { get; set; }
        public string? FirstName { get; set; }
        public string? LastName { get; set; }
        public string? Title { get; set; }
        public string? PhoneNumber { get; set; }
        public string? Designation { get; set; }
        public Guid? BcpUserCategoryId { get; set; }
        public string? InvitationToken { get; set; }

        /// <summary>
        /// Dynamic business-specific onboarding attribute key-value pairs submitted by the user.
        /// Corresponds to fields configured in BcpRegistrationFormFields.
        /// </summary>
        public Dictionary<string, object>? CustomAttributes { get; set; }

        /// <summary>
        /// Optional affiliate or partner referral code entered by the registrant.
        /// </summary>
        public string? ReferralCode { get; set; }

        /// <summary>
        /// Optional Google reCAPTCHA response token from client challenge widget.
        /// </summary>
        public string? RecaptchaToken { get; set; }

        /// <summary>
        /// Selected industry or organization sector during registration.
        /// </summary>
        public string? OrganizationType { get; set; }
    }

    public class ForceChangePasswordRequest
    {
        public string NewPassword { get; set; } = string.Empty;
        public string? OldPassword { get; set; }
    }

    public class ResetPasswordWithTokenRequest
    {
        public string Email { get; set; } = string.Empty;
        public string Token { get; set; } = string.Empty;
        public string NewPassword { get; set; } = string.Empty;
    }

    public class RequestOtpRequest
    {
        public string Email { get; set; } = string.Empty;
    }

    public class ResetPasswordWithOtpRequest
    {
        public string Email { get; set; } = string.Empty;
        public string Otp { get; set; } = string.Empty;
        public string NewPassword { get; set; } = string.Empty;
    }
}
