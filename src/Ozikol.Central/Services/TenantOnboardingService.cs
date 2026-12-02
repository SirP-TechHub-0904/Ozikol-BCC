using Microsoft.AspNetCore.Identity;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using Ozikol.MasterDomain.Models;
using Ozikol.MasterPersistence.EF.MasterSQL;
using Ozikol_BCC.Domain.Models;
using Ozikol_BCC.Infrastructure.TenantSupport;
using Ozikol_BCC.Persistence.EF.SQL;
using Microsoft.Extensions.Configuration;

namespace Ozikol.Central.Services;

public class TenantOnboardingRequest
{
    public string OrganizationName { get; set; } = string.Empty;
    public string TenantKey { get; set; } = string.Empty;
    public string AdminFirstName { get; set; } = string.Empty;
    public string AdminLastName { get; set; } = string.Empty;
    public string AdminEmail { get; set; } = string.Empty;
    public string AdminPassword { get; set; } = string.Empty;
    public string? PhoneNumber { get; set; }
    public string? CustomDomain { get; set; }
    public string? ReferredBy { get; set; }
    public string? Sector { get; set; }

    /// <summary>
    /// Selected optional add-on feature IDs chosen by the tenant during registration.
    /// </summary>
    public List<Guid> SelectedFeatureIds { get; set; } = new();

    /// <summary>
    /// Dictionary mapping selected feature IDs to chosen billing frequency ("Monthly" or "Yearly").
    /// </summary>
    public Dictionary<Guid, string> SelectedFeatureCadences { get; set; } = new();

    /// <summary>
    /// Configurable trial days granted upon onboarding (default is 14 days).
    /// </summary>
    public int TrialDays { get; set; } = 14;

    /// <summary>
    /// Optional promotional coupon or voucher code entered during registration (e.g. "LAUNCH100").
    /// </summary>
    public string? CouponCode { get; set; }

    /// <summary>
    /// Whether to automatically provision the turnkey default website suite (templates, pages, 10 sections, blogs, forms).
    /// Defaults to true so the public site is immediately live and populated.
    /// </summary>
    public bool SeedDefaultWebsite { get; set; } = true;

    /// <summary>
    /// Regionally detected or explicitly selected ISO 4217 currency code (e.g. "NGN", "USD", "GBP").
    /// Resolved automatically in the background via <see cref="ICurrencyService"/> if not supplied.
    /// </summary>
    public string? CurrencyCode { get; set; }

    /// <summary>
    /// Currency symbol corresponding to <see cref="CurrencyCode"/> (e.g. "₦", "$", "£").
    /// </summary>
    public string? CurrencySymbol { get; set; }

    /// <summary>
    /// Singular display label for internal organization users (fallback: "User").
    /// </summary>
    public string? InternalUserTermSingular { get; set; }

    /// <summary>
    /// Plural display label for internal organization users (fallback: "Users").
    /// </summary>
    public string? InternalUserTermPlural { get; set; }

    /// <summary>
    /// Singular display label for external storefront buyers (fallback: "Customer").
    /// </summary>
    public string? CustomerTermSingular { get; set; }

    /// <summary>
    /// Plural display label for external storefront buyers (fallback: "Customers").
    /// </summary>
    public string? CustomerTermPlural { get; set; }
}

public class TenantOnboardingResult
{
    public bool Success { get; set; }
    public string TenantKey { get; set; } = string.Empty;
    public string OrganizationName { get; set; } = string.Empty;
    public string PrimaryDomain { get; set; } = string.Empty;
    public string DatabaseName { get; set; } = string.Empty;
    public string RedirectUrl { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string? ErrorDetail { get; set; }
}

/// <summary>
/// Service contract for sovereign organization workspace onboarding, provisioning, and lookup operations.
/// </summary>
public interface ITenantOnboardingService
{
    /// <summary>
    /// Provisions a new sovereign organization workspace environment with dedicated storage, default configuration, and administrator credentials.
    /// </summary>
    /// <param name="request">The onboarding request containing organization details and administrator credentials.</param>
    /// <param name="cancellationToken">Cancellation token for async operations.</param>
    /// <returns>The onboarding result including domain and redirect information.</returns>
    Task<TenantOnboardingResult> OnboardNewTenantAsync(TenantOnboardingRequest request, CancellationToken cancellationToken = default);

    /// <summary>
    /// Checks whether a proposed workspace key/subdomain is available for registration.
    /// </summary>
    /// <param name="tenantKey">The workspace key or slug to check.</param>
    /// <param name="cancellationToken">Cancellation token for async operations.</param>
    /// <returns>True if available; false if already registered.</returns>
    Task<bool> IsTenantKeyAvailableAsync(string tenantKey, CancellationToken cancellationToken = default);

    /// <summary>
    /// Validates an affiliate partner referral code.
    /// </summary>
    /// <param name="referralCode">The partner referral code.</param>
    /// <param name="cancellationToken">Cancellation token for async operations.</param>
    /// <returns>True if valid and active; false otherwise.</returns>
    Task<bool> IsReferralCodeValidAsync(string referralCode, CancellationToken cancellationToken = default);

    /// <summary>
    /// Validates a promotional coupon code against active expiration dates, redemption quotas, and feature scope.
    /// </summary>
    /// <param name="couponCode">The promo voucher code string.</param>
    /// <param name="featureId">Optional specific feature catalog ID to check compatibility.</param>
    /// <param name="cancellationToken">Cancellation token for async operations.</param>
    /// <returns>Validation result tuple indicating validity, coupon entity, discount percentage, and descriptive message.</returns>
    Task<(bool IsValid, MasterCoupon? Coupon, decimal DiscountPercent, string Message)> ValidateCouponAsync(string couponCode, Guid? featureId = null, CancellationToken cancellationToken = default);

    /// <summary>
    /// Finds all active organization workspaces associated with the specified administrator email.
    /// </summary>
    /// <param name="email">The administrator or contact email.</param>
    /// <param name="cancellationToken">Cancellation token for async operations.</param>
    /// <returns>List of matching sovereign workspace catalogs.</returns>
    Task<List<MasterTenantCatalog>> FindWorkspacesByEmailAsync(string email, CancellationToken cancellationToken = default);

    /// <summary>
    /// Finds an active organization workspace by its unique key, domain, or subdomain.
    /// </summary>
    /// <param name="workspaceKey">The workspace slug or host identifier.</param>
    /// <param name="cancellationToken">Cancellation token for async operations.</param>
    /// <returns>The matching sovereign workspace catalog, or null if not found.</returns>
    Task<MasterTenantCatalog?> FindWorkspaceByKeyAsync(string workspaceKey, CancellationToken cancellationToken = default);

    /// <summary>
    /// Seeds the complete turnkey default website suite (forms, blogs, pages, sections, SEO tags) into the specified tenant's database.
    /// </summary>
    /// <param name="tenantKey">The tenant identifier or slug.</param>
    /// <param name="orgName">Optional organization name for brand personalization.</param>
    /// <param name="cancellationToken">Cancellation token for async operations.</param>
    /// <returns>True if seeded successfully; false otherwise.</returns>
    Task<bool> SeedTenantDefaultWebsiteAsync(string tenantKey, string? orgName = null, CancellationToken cancellationToken = default);

    /// <summary>
    /// Sets the tenant's workspace to blank canvas mode, skipping default content generation.
    /// </summary>
    /// <param name="tenantKey">The tenant identifier or slug.</param>
    /// <param name="cancellationToken">Cancellation token for async operations.</param>
    /// <returns>True if marked successfully; false otherwise.</returns>
    Task<bool> SkipTenantDefaultWebsiteAsync(string tenantKey, CancellationToken cancellationToken = default);
}

/// <summary>
/// Enterprise service implementation for sovereign organization workspace provisioning, automated environment configuration, and catalog lookups.
/// </summary>
public class TenantOnboardingService : ITenantOnboardingService
{
    private readonly MasterCatalogDbContext _masterCatalogDbContext;
    private readonly IOptions<TenantConfigurationOptions> _tenantOptions;
    private readonly IServiceProvider _serviceProvider;
    private readonly ILogger<TenantOnboardingService> _logger;
    private readonly IConfiguration _configuration;

    /// <summary>
    /// Initializes a new instance of the <see cref="TenantOnboardingService"/> class.
    /// </summary>
    /// <param name="masterCatalogDbContext">The central master catalog database context.</param>
    /// <param name="tenantOptions">Tenant configuration options containing default connection strings.</param>
    /// <param name="serviceProvider">Dependency injection service provider.</param>
    /// <param name="logger">Application logging facility.</param>
    /// <param name="configuration">Application configuration for environment-driven settings.</param>
    public TenantOnboardingService(
        MasterCatalogDbContext masterCatalogDbContext,
        IOptions<TenantConfigurationOptions> tenantOptions,
        IServiceProvider serviceProvider,
        ILogger<TenantOnboardingService> logger,
        IConfiguration configuration)
    {
        _masterCatalogDbContext = masterCatalogDbContext;
        _tenantOptions = tenantOptions;
        _serviceProvider = serviceProvider;
        _logger = logger;
        // IConfiguration is required to resolve TenantSettings__BaseDomain from .env / environment variables.
        // This drives the generated tenant URL (e.g. https://klothcity.ozikol.cloud vs localhost:4200).
        _configuration = configuration;
    }

    /// <summary>
    /// Checks whether a proposed workspace key/subdomain is available for registration.
    /// </summary>
    /// <param name="tenantKey">The proposed workspace identifier.</param>
    /// <param name="cancellationToken">Cancellation token for async operations.</param>
    /// <returns>True if available; false if already taken.</returns>
    public async Task<bool> IsTenantKeyAvailableAsync(string tenantKey, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(tenantKey)) return false;
        var cleanKey = tenantKey.Trim().ToLowerInvariant();

        // Reject system reserved keywords (portal, admin, superadmin, api, etc.)
        if (ReservedWorkspaceNames.IsReserved(cleanKey))
        {
            return false;
        }

        return !await _masterCatalogDbContext.MasterTenantCatalogs
            .AnyAsync(t => t.TenantKey == cleanKey, cancellationToken);
    }

    /// <summary>
    /// Validates an affiliate partner referral code.
    /// </summary>
    /// <param name="referralCode">The partner referral code.</param>
    /// <param name="cancellationToken">Cancellation token for async operations.</param>
    /// <returns>True if valid and active; false otherwise.</returns>
    public async Task<bool> IsReferralCodeValidAsync(string referralCode, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(referralCode)) return false;
        var cleanCode = referralCode.Trim().ToUpperInvariant();
        return await _masterCatalogDbContext.MasterAffiliatePartners
            .AnyAsync(p => p.PartnerCode == cleanCode && p.Status == "Active", cancellationToken);
    }

    /// <summary>
    /// Validates a promotional coupon code against active expiration dates, redemption quotas, and feature scope.
    /// </summary>
    /// <param name="couponCode">The promo voucher code string.</param>
    /// <param name="featureId">Optional specific feature catalog ID to check compatibility.</param>
    /// <param name="cancellationToken">Cancellation token for async operations.</param>
    /// <returns>Validation result tuple indicating validity, coupon entity, discount percentage, and descriptive message.</returns>
    public async Task<(bool IsValid, MasterCoupon? Coupon, decimal DiscountPercent, string Message)> ValidateCouponAsync(
        string couponCode,
        Guid? featureId = null,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(couponCode))
        {
            return (false, null, 0.00m, "Please enter a coupon code.");
        }

        var cleanCode = couponCode.Trim().ToUpperInvariant();

        var coupon = await _masterCatalogDbContext.MasterCoupons
            .Include(c => c.SpecificFeature)
            .FirstOrDefaultAsync(c => c.Code == cleanCode, cancellationToken);

        if (coupon == null)
        {
            return (false, null, 0.00m, $"Promo code '{cleanCode}' was not found.");
        }

        if (!coupon.IsActive)
        {
            return (false, coupon, 0.00m, $"Promo code '{cleanCode}' is currently inactive.");
        }

        var now = DateTime.UtcNow;
        if (coupon.StartsAtUtc > now)
        {
            return (false, coupon, 0.00m, $"Promo code '{cleanCode}' is not active yet.");
        }

        if (coupon.ExpiresAtUtc.HasValue && coupon.ExpiresAtUtc.Value < now)
        {
            return (false, coupon, 0.00m, $"Promo code '{cleanCode}' has expired on {coupon.ExpiresAtUtc.Value:MMM dd, yyyy}.");
        }

        if (coupon.MaxRedemptions > 0 && coupon.TimesRedeemed >= coupon.MaxRedemptions)
        {
            return (false, coupon, 0.00m, $"Promo code '{cleanCode}' has reached its maximum redemption quota.");
        }

        if (coupon.SpecificFeatureId.HasValue)
        {
            if (featureId.HasValue && coupon.SpecificFeatureId.Value != featureId.Value)
            {
                var featName = coupon.SpecificFeature?.Name ?? "a specific module";
                return (false, coupon, 0.00m, $"Promo code '{cleanCode}' can only be applied to '{featName}'.");
            }
        }

        decimal discountPct = coupon.IsPercentage ? coupon.DiscountPercentage : 100.00m;
        var durationInfo = coupon.DurationDays >= 365 ? "1 Year" : $"{coupon.DurationDays} Days";
        var scopeInfo = string.IsNullOrWhiteSpace(coupon.GrantedFeaturesSummary) ? "all platform features" : coupon.GrantedFeaturesSummary;

        string successMsg = coupon.DiscountPercentage >= 100.00m
            ? $"100% Free promotional voucher '{cleanCode}' applied ({durationInfo} free access to {scopeInfo})!"
            : $"{coupon.DiscountPercentage:G29}% OFF promotional voucher '{cleanCode}' applied ({durationInfo} access to {scopeInfo})!";

        return (true, coupon, discountPct, successMsg);
    }

    /// <summary>
    /// Finds all active organization workspaces associated with the specified administrator email.
    /// </summary>
    /// <param name="email">The administrator or contact email.</param>
    /// <param name="cancellationToken">Cancellation token for async operations.</param>
    /// <returns>List of matching sovereign workspace catalogs.</returns>
    public async Task<List<MasterTenantCatalog>> FindWorkspacesByEmailAsync(string email, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(email)) return new List<MasterTenantCatalog>();
        var cleanEmail = email.Trim().ToLowerInvariant();
        return await _masterCatalogDbContext.MasterTenantCatalogs
            .AsNoTracking()
            .Where(t => t.IsActive && t.AdminEmail != null && t.AdminEmail.ToLower() == cleanEmail)
            .ToListAsync(cancellationToken);
    }

    /// <summary>
    /// Finds an active organization workspace by its unique key, domain, or subdomain.
    /// </summary>
    /// <param name="workspaceKey">The workspace slug or host identifier.</param>
    /// <param name="cancellationToken">Cancellation token for async operations.</param>
    /// <returns>The matching sovereign workspace catalog, or null if not found.</returns>
    public async Task<MasterTenantCatalog?> FindWorkspaceByKeyAsync(string workspaceKey, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(workspaceKey)) return null;
        var cleanKey = workspaceKey.Trim().ToLowerInvariant()
            .Replace("http://", "")
            .Replace("https://", "")
            .Split('.')[0]
            .Split('/')[0];

        return await _masterCatalogDbContext.MasterTenantCatalogs
            .AsNoTracking()
            .FirstOrDefaultAsync(t => t.IsActive && (t.TenantKey == cleanKey || t.PrimaryDomain.StartsWith(cleanKey) || (t.CustomDomain != null && t.CustomDomain.Contains(cleanKey))), cancellationToken);
    }

    /// <summary>
    /// Provisions a new sovereign organization workspace environment with dedicated storage, default configuration, and administrator credentials.
    /// </summary>
    /// <param name="request">The onboarding request containing organization details and administrator credentials.</param>
    /// <param name="cancellationToken">Cancellation token for async operations.</param>
    /// <returns>The onboarding result including domain and redirect information.</returns>
    public async Task<TenantOnboardingResult> OnboardNewTenantAsync(TenantOnboardingRequest request, CancellationToken cancellationToken = default)
    {
        var cleanKey = request.TenantKey.Trim().ToLowerInvariant().Replace(" ", "-");

        // Resolve the base domain from environment configuration.
        // On production VPS: set TenantSettings__BaseDomain=ozikol.cloud in .env
        // On local dev: falls back to localhost:4200 so existing dev workflow is unchanged.
        var baseDomain = _configuration["TenantSettings__BaseDomain"]
                      ?? _configuration["TenantSettings:BaseDomain"]
                      ?? "localhost:4200";

        // Production generates: klothcity.ozikol.cloud
        // Local dev generates:  klothcity.localhost:4200
        var primaryDomain = $"{cleanKey}.{baseDomain}";
        var cleanReferralCode = string.IsNullOrWhiteSpace(request.ReferredBy) ? null : request.ReferredBy.Trim().ToUpperInvariant();

        // 1. Validate Not Reserved
        if (ReservedWorkspaceNames.IsReserved(cleanKey))
        {
            return new TenantOnboardingResult
            {
                Success = false,
                Message = $"Workspace address '{cleanKey}' is reserved by the platform and cannot be registered. Please select another workspace name."
            };
        }

        // 2. Validate Uniqueness
        bool keyTaken = await _masterCatalogDbContext.MasterTenantCatalogs
            .AnyAsync(t => t.TenantKey == cleanKey || t.PrimaryDomain == primaryDomain, cancellationToken);

        if (keyTaken)
        {
            return new TenantOnboardingResult
            {
                Success = false,
                Message = $"Workspace address '{cleanKey}' is already registered. Please choose another workspace name."
            };
        }

        var masterConnStr = _masterCatalogDbContext.Database.GetConnectionString()
            ?? _tenantOptions.Value.ConnectionString
            ?? string.Empty;

        var serverBuilder = new SqlConnectionStringBuilder(masterConnStr);
        string serverHost = serverBuilder.DataSource;

        // 2. Generate Randomized Database Name & Dedicated SQL Credentials
        string dbName = TenantSecurityGenerator.GenerateDatabaseName(cleanKey);
        string sqlUsername = TenantSecurityGenerator.GenerateSqlUsername(cleanKey);
        string sqlPassword = TenantSecurityGenerator.GenerateStrongPassword(32);

        // 3. Build Dedicated Workspace Connection String with environment-adaptive security
        var tenantConnBuilder = new SqlConnectionStringBuilder
        {
            DataSource = serverHost,
            InitialCatalog = dbName,
            TrustServerCertificate = true,
            PersistSecurityInfo = true
        };

        if (serverBuilder.IntegratedSecurity)
        {
            // Retain Windows Authentication when running on local integrated security instances
            tenantConnBuilder.IntegratedSecurity = true;
        }
        else
        {
            // Use dedicated isolated SQL login credentials in mixed-mode/production environments
            tenantConnBuilder.UserID = sqlUsername;
            tenantConnBuilder.Password = sqlPassword;
        }

        string dedicatedTenantConnStr = tenantConnBuilder.ConnectionString;

        try
        {
            _logger.LogInformation("================================================================");
            _logger.LogInformation("🚀 PROVISIONING ISOLATED TENANT: [{TenantKey}] - {OrgName}", cleanKey, request.OrganizationName);
            _logger.LogInformation("   ├── Database Name: {DatabaseName}", dbName);
            _logger.LogInformation("   ├── SQL Username:  {SqlUser}", sqlUsername);
            _logger.LogInformation("   ├── Primary Domain: {PrimaryDomain}", primaryDomain);
            if (!string.IsNullOrEmpty(cleanReferralCode))
            {
                _logger.LogInformation("   └── Referred By Partner: {PartnerCode}", cleanReferralCode);
            }

            // Resolve regional currency in the background via ICurrencyService if not already specified on the request
            string resolvedCurrencyCode = string.IsNullOrWhiteSpace(request.CurrencyCode) ? "USD" : request.CurrencyCode.Trim().ToUpperInvariant();
            string resolvedCurrencySymbol = string.IsNullOrWhiteSpace(request.CurrencySymbol) ? "$" : request.CurrencySymbol.Trim();
            try
            {
                var currencySvc = _serviceProvider.GetService<ICurrencyService>();
                var httpContext = _serviceProvider.GetService<Microsoft.AspNetCore.Http.IHttpContextAccessor>()?.HttpContext;
                if (currencySvc != null)
                {
                    if (string.IsNullOrWhiteSpace(request.CurrencyCode) && httpContext != null)
                    {
                        resolvedCurrencyCode = currencySvc.ResolveCurrencyCodeFromRequest(httpContext);
                    }
                    var currencyInfo = currencySvc.ResolveCurrency(resolvedCurrencyCode);
                    resolvedCurrencyCode = currencyInfo.Code;
                    resolvedCurrencySymbol = currencyInfo.Symbol;
                }
            }
            catch
            {
                // Fallback to USD ($) if regional lookup encounters an error
            }
            request.CurrencyCode = resolvedCurrencyCode;
            request.CurrencySymbol = resolvedCurrencySymbol;

            // Step A: Execute SQL DDL via Master DB Connection (Create Login, DB, User)
            await CreateDatabaseAndSqlLoginAsync(masterConnStr, dbName, sqlUsername, sqlPassword, cancellationToken);

            // Step B: Apply EF Core Migrations using DashboardDbContext
            await ApplyTenantMigrationsAsync(dedicatedTenantConnStr, cancellationToken);

            // Step C: Seed Initial Admin User & Configuration
            await SeedInitialTenantDataAsync(dedicatedTenantConnStr, request, cancellationToken);

            // Step D: Register in Master Catalog
            var catalogEntry = new MasterTenantCatalog
            {
                TenantKey = cleanKey,
                OrganizationName = request.OrganizationName,
                PrimaryDomain = primaryDomain,
                WebsiteUrl = $"https://{primaryDomain}",
                CustomDomain = string.IsNullOrWhiteSpace(request.CustomDomain) ? null : request.CustomDomain.Trim().ToLowerInvariant(),
                DatabaseName = dbName,
                ConnectionString = dedicatedTenantConnStr,
                AdminEmail = request.AdminEmail,
                ReferredByPartnerCode = cleanReferralCode,
                DefaultCurrencyCode = resolvedCurrencyCode,
                InternalUserTermSingular = !string.IsNullOrWhiteSpace(request.InternalUserTermSingular) ? request.InternalUserTermSingular.Trim() : "User",
                InternalUserTermPlural = !string.IsNullOrWhiteSpace(request.InternalUserTermPlural) ? request.InternalUserTermPlural.Trim() : "Users",
                CustomerTermSingular = !string.IsNullOrWhiteSpace(request.CustomerTermSingular) ? request.CustomerTermSingular.Trim() : "Customer",
                CustomerTermPlural = !string.IsNullOrWhiteSpace(request.CustomerTermPlural) ? request.CustomerTermPlural.Trim() : "Customers",
                IsActive = true,
                CreatedUtc = DateTime.UtcNow
            };

            _masterCatalogDbContext.MasterTenantCatalogs.Add(catalogEntry);

            // Step E: Attribution for Affiliate Partner if referred
            if (!string.IsNullOrEmpty(cleanReferralCode))
            {
                var affiliatePartner = await _masterCatalogDbContext.MasterAffiliatePartners
                    .FirstOrDefaultAsync(p => p.PartnerCode == cleanReferralCode, cancellationToken);

                if (affiliatePartner != null)
                {
                    const decimal basePlanAmount = 199.00m; // Base plan
                    var commissionEarned = (basePlanAmount * affiliatePartner.CommissionRatePercentage) / 100m;

                    var referralRecord = new MasterAffiliateReferral
                    {
                        AffiliatePartnerId = affiliatePartner.Id,
                        ReferredTenantKey = cleanKey,
                        ReferredOrganizationName = request.OrganizationName,
                        SubscriptionAmount = basePlanAmount,
                        CommissionEarned = commissionEarned,
                        CommissionStatus = "Pending",
                        CreatedUtc = DateTime.UtcNow
                    };

                    _masterCatalogDbContext.MasterAffiliateReferrals.Add(referralRecord);
                    affiliatePartner.PendingBalance += commissionEarned;
                    affiliatePartner.TotalEarned += commissionEarned;
                }
            }

            await _masterCatalogDbContext.SaveChangesAsync(cancellationToken);

            var now = DateTime.UtcNow;
            var trialDays = request.TrialDays > 0 ? request.TrialDays : 14;
            var trialOffsetDate = now.AddDays(trialDays);

            // Pre-evaluate coupon if provided
            MasterCoupon? appliedCoupon = null;
            if (!string.IsNullOrWhiteSpace(request.CouponCode))
            {
                var validation = await ValidateCouponAsync(request.CouponCode, null, cancellationToken);
                if (validation.IsValid && validation.Coupon != null)
                {
                    appliedCoupon = await _masterCatalogDbContext.MasterCoupons
                        .FirstOrDefaultAsync(c => c.Id == validation.Coupon.Id, cancellationToken);
                }
            }

            // Step F & G: On setup, NO feature is enabled by default.
            // The tenant administrator activates desired modular capabilities directly from /billing/features after setup.

            // Step H: Redeem Promotional Coupon if provided
            if (appliedCoupon != null)
            {
                appliedCoupon.TimesRedeemed += 1;

                const decimal assumedBasePrice = 199.00m;
                decimal discountAmount = appliedCoupon.IsPercentage
                    ? (assumedBasePrice * (appliedCoupon.DiscountPercentage / 100m))
                    : Math.Min(appliedCoupon.DiscountAmount, assumedBasePrice);

                decimal finalPrice = Math.Max(0.00m, assumedBasePrice - discountAmount);

                _masterCatalogDbContext.MasterCouponRedemptions.Add(new MasterCouponRedemption
                {
                    Id = Guid.NewGuid(),
                    MasterCouponId = appliedCoupon.Id,
                    MasterTenantCatalogId = catalogEntry.Id,
                    MasterFeatureCatalogId = appliedCoupon.SpecificFeatureId,
                    OriginalPrice = assumedBasePrice,
                    DiscountApplied = discountAmount,
                    FinalPricePaid = finalPrice,
                    RedeemedAtUtc = now
                });
                _logger.LogInformation("🎟️ Coupon [{Code}] redeemed by Tenant [{TenantKey}]. Discount: ${Discount:F2}",
                    appliedCoupon.Code, cleanKey, discountAmount);
            }

            await _masterCatalogDbContext.SaveChangesAsync(cancellationToken);

            _logger.LogInformation("✅ TENANT [{TenantKey}] ONBOARDED SUCCESSFULLY!", cleanKey);
            _logger.LogInformation("================================================================");

            return new TenantOnboardingResult
            {
                Success = true,
                TenantKey = cleanKey,
                OrganizationName = request.OrganizationName,
                PrimaryDomain = primaryDomain,
                DatabaseName = dbName,
                RedirectUrl = $"https://{primaryDomain}/auth/login",
                Message = $"Workspace '{request.OrganizationName}' created successfully!"
            };
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to onboard tenant [{TenantKey}] - initiating automated compensating rollback", cleanKey);

            // Automated Compensating Rollback: Clean up partially created physical database, SQL login, and catalog records
            await RollbackFailedOnboardingAsync(masterConnStr, dbName, sqlUsername, cleanKey);

            var detailedMsg = ex.InnerException != null
                ? $"{ex.Message} -> {ex.InnerException.Message}"
                : ex.Message;
            return new TenantOnboardingResult
            {
                Success = false,
                TenantKey = cleanKey,
                OrganizationName = request.OrganizationName,
                Message = $"Onboarding failed: {detailedMsg}",
                ErrorDetail = ex.ToString()
            };
        }
    }

    /// <summary>
    /// Executes automated compensating rollback if tenant provisioning encounters a fatal failure mid-pipeline.
    /// Purges any partially created physical database and server-level SQL login, and removes any staged catalog records.
    /// </summary>
    private async Task RollbackFailedOnboardingAsync(string masterConnStr, string dbName, string sqlUsername, string tenantKey)
    {
        try
        {
            var masterBuilder = new SqlConnectionStringBuilder(masterConnStr)
            {
                InitialCatalog = "master",
                ConnectTimeout = 15
            };

            await using var connection = new SqlConnection(masterBuilder.ConnectionString);
            await connection.OpenAsync();

            // 1. Drop partially created database
            if (!string.IsNullOrWhiteSpace(dbName))
            {
                var safeDbBracket = dbName.Replace("]", "]]");
                var safeDbLiteral = dbName.Replace("'", "''");
                await using var dropDbCmd = connection.CreateCommand();
                dropDbCmd.CommandTimeout = 30;
                dropDbCmd.CommandText = $@"
                    IF EXISTS (SELECT name FROM sys.databases WHERE name = N'{safeDbLiteral}')
                    BEGIN
                        ALTER DATABASE [{safeDbBracket}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
                        DROP DATABASE [{safeDbBracket}];
                    END;";
                await dropDbCmd.ExecuteNonQueryAsync();
            }

            // 2. Drop partially created SQL login
            if (!string.IsNullOrWhiteSpace(sqlUsername))
            {
                var safeLoginBracket = sqlUsername.Replace("]", "]]");
                var safeLoginLiteral = sqlUsername.Replace("'", "''");
                await using var dropLoginCmd = connection.CreateCommand();
                dropLoginCmd.CommandText = $@"
                    IF EXISTS (SELECT name FROM sys.server_principals WHERE name = N'{safeLoginLiteral}')
                    BEGIN
                        DROP LOGIN [{safeLoginBracket}];
                    END;";
                await dropLoginCmd.ExecuteNonQueryAsync();
            }

            // 3. Remove any staged Master Catalog record for this tenant key
            var stagedCatalog = await _masterCatalogDbContext.MasterTenantCatalogs
                .FirstOrDefaultAsync(t => t.TenantKey == tenantKey);
            if (stagedCatalog != null)
            {
                _masterCatalogDbContext.MasterTenantCatalogs.Remove(stagedCatalog);
                await _masterCatalogDbContext.SaveChangesAsync();
            }

            _logger.LogInformation("🛡️ Successfully rolled back partial database '{DbName}' and login '{SqlUser}' for failed tenant onboarding [{TenantKey}]",
                dbName, sqlUsername, tenantKey);
        }
        catch (Exception rollbackEx)
        {
            _logger.LogError(rollbackEx, "⚠️ Warning: Failed to completely roll back partial resources for tenant [{TenantKey}]", tenantKey);
        }
    }

    private async Task CreateDatabaseAndSqlLoginAsync(string masterConnStr, string dbName, string sqlUsername, string sqlPassword, CancellationToken cancellationToken)
    {
        var masterBuilder = new SqlConnectionStringBuilder(masterConnStr)
        {
            InitialCatalog = "master"
        };

        using var connection = new SqlConnection(masterBuilder.ConnectionString);
        await connection.OpenAsync(cancellationToken);

        // 1. Create Server-Level SQL Login if SQL Auth is enabled on the instance
        if (!masterBuilder.IntegratedSecurity)
        {
            try
            {
                string createLoginSql = $@"
                    IF NOT EXISTS (SELECT name FROM sys.server_principals WHERE name = '{sqlUsername}')
                    BEGIN
                        CREATE LOGIN [{sqlUsername}] WITH PASSWORD = N'{sqlPassword.Replace("'", "''")}', CHECK_POLICY = OFF;
                    END;
                ";
                using var cmdLogin = new SqlCommand(createLoginSql, connection);
                await cmdLogin.ExecuteNonQueryAsync(cancellationToken);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Note: SQL login creation bypassed or managed via Windows Authentication for {SqlUsername}", sqlUsername);
            }
        }

        // 2. Create Database with Zero-Trust Isolation (transfer ownership to sa)
        string createDbSql = $@"
            IF NOT EXISTS (SELECT name FROM sys.databases WHERE name = '{dbName}')
            BEGIN
                CREATE DATABASE [{dbName}];
                BEGIN TRY
                    ALTER AUTHORIZATION ON DATABASE::[{dbName}] TO [sa];
                END TRY
                BEGIN CATCH
                    -- Safe fallback if sa is renamed or executing principal lacks ALTER ANY DATABASE permission
                END CATCH
            END;
        ";
        using var cmdDb = new SqlCommand(createDbSql, connection);
        await cmdDb.ExecuteNonQueryAsync(cancellationToken);

        // 3. Map Login to Database User with db_owner role if SQL login was created
        if (!masterBuilder.IntegratedSecurity)
        {
            try
            {
                string mapUserSql = $@"
                    USE [{dbName}];
                    IF NOT EXISTS (SELECT name FROM sys.database_principals WHERE name = '{sqlUsername}')
                    BEGIN
                        CREATE USER [{sqlUsername}] FOR LOGIN [{sqlUsername}];
                        ALTER ROLE [db_owner] ADD MEMBER [{sqlUsername}];
                    END;
                ";
                using var cmdUser = new SqlCommand(mapUserSql, connection);
                await cmdUser.ExecuteNonQueryAsync(cancellationToken);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Note: Database user mapping bypassed for {SqlUsername}", sqlUsername);
            }
        }
    }

    private async Task ApplyTenantMigrationsAsync(string tenantConnStr, CancellationToken cancellationToken)
    {
        var chainWarnings = MigrationChainIntegrityValidator.AuditTenantMigrationChain();
        foreach (var warning in chainWarnings)
        {
            _logger.LogWarning("[MigrationChainIntegrityValidator] {Warning} (Idempotent DDL guard active)", warning);
        }

        var optionsBuilder = new DbContextOptionsBuilder<DashboardDbContext>();
        optionsBuilder.UseSqlServer(tenantConnStr)
            .ReplaceService<Microsoft.EntityFrameworkCore.Migrations.IMigrationsSqlGenerator, IdempotentSqlServerMigrationsSqlGenerator>()
            .ConfigureWarnings(w => w.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.RelationalEventId.PendingModelChangesWarning));

        using var scope = _serviceProvider.CreateScope();
        var tenantProvider = scope.ServiceProvider.GetRequiredService<ITenantProvider>();

        using (tenantProvider.BeginScope(tenantConnStr))
        {
            var dbContext = new DashboardDbContext(optionsBuilder.Options, tenantProvider, null);
            await dbContext.Database.MigrateAsync(cancellationToken);
        }
    }

    private async Task SeedInitialTenantDataAsync(string tenantConnStr, TenantOnboardingRequest request, CancellationToken cancellationToken)
    {
        var optionsBuilder = new DbContextOptionsBuilder<DashboardDbContext>();
        optionsBuilder.UseSqlServer(tenantConnStr)
            .ConfigureWarnings(w => w.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.RelationalEventId.PendingModelChangesWarning));

        using var scope = _serviceProvider.CreateScope();
        var tenantProvider = scope.ServiceProvider.GetRequiredService<ITenantProvider>();

        using (tenantProvider.BeginScope(tenantConnStr))
        {
            var dbContext = new DashboardDbContext(optionsBuilder.Options, tenantProvider, null);

            // 1. Seed Roles (All canonical platform roles)
            var rolesToSeed = new (string Name, Ozikol_BCC.Domain.Enum.Enum.RoleCategory Category)[]
            {
                ("SuperAdmin", Ozikol_BCC.Domain.Enum.Enum.RoleCategory.BCP),
                ("Admin", Ozikol_BCC.Domain.Enum.Enum.RoleCategory.Both),
                ("Identity Manager", Ozikol_BCC.Domain.Enum.Enum.RoleCategory.BCP),
                ("User Manager", Ozikol_BCC.Domain.Enum.Enum.RoleCategory.BCP),
                ("CMS Studio Manager", Ozikol_BCC.Domain.Enum.Enum.RoleCategory.BCP),
                ("Global Editor", Ozikol_BCC.Domain.Enum.Enum.RoleCategory.BCP),
                ("Feature Editor", Ozikol_BCC.Domain.Enum.Enum.RoleCategory.BCP),
                ("Read Only", Ozikol_BCC.Domain.Enum.Enum.RoleCategory.BCP),
                ("Member", Ozikol_BCC.Domain.Enum.Enum.RoleCategory.BCP),
                ("Manager", Ozikol_BCC.Domain.Enum.Enum.RoleCategory.Both),
                ("User", Ozikol_BCC.Domain.Enum.Enum.RoleCategory.BCP)
            };
            foreach (var (roleName, category) in rolesToSeed)
            {
                if (!await dbContext.Roles.AnyAsync(r => r.Name == roleName, cancellationToken))
                {
                    dbContext.Roles.Add(new AppRole
                    {
                        Id = Guid.NewGuid().ToString(),
                        Name = roleName,
                        NormalizedName = roleName.ToUpperInvariant(),
                        RoleCategory = category,
                        ConcurrencyStamp = Guid.NewGuid().ToString()
                    });
                }
            }
            await dbContext.SaveChangesAsync(cancellationToken);

            // 2. Seed Admin User
            var existingUser = await dbContext.Users.FirstOrDefaultAsync(u => u.Email == request.AdminEmail, cancellationToken);
            if (existingUser == null)
            {
                var hasher = new PasswordHasher<Profile>();
                var adminUser = new Profile
                {
                    Id = Guid.NewGuid().ToString(),
                    UserName = request.AdminEmail,
                    NormalizedUserName = request.AdminEmail.ToUpperInvariant(),
                    Email = request.AdminEmail,
                    NormalizedEmail = request.AdminEmail.ToUpperInvariant(),
                    EmailConfirmed = true,
                    FirstName = request.AdminFirstName,
                    LastName = request.AdminLastName,
                    PhoneNumber = request.PhoneNumber,
                    SecurityStamp = Guid.NewGuid().ToString()
                };
                adminUser.PasswordHash = hasher.HashPassword(adminUser, request.AdminPassword);
                dbContext.Users.Add(adminUser);
                await dbContext.SaveChangesAsync(cancellationToken);

                var superAdminRole = await dbContext.Roles.FirstOrDefaultAsync(r => r.Name == "SuperAdmin", cancellationToken);
                if (superAdminRole != null)
                {
                    dbContext.UserRoles.Add(new IdentityUserRole<string>
                    {
                        UserId = adminUser.Id,
                        RoleId = superAdminRole.Id
                    });
                    await dbContext.SaveChangesAsync(cancellationToken);
                }
            }

            // Compute simple uppercase acronym for brand abbreviation
            var abbreviation = string.Concat(
                request.OrganizationName
                    .Split(' ', StringSplitOptions.RemoveEmptyEntries)
                    .Select(w => char.ToUpperInvariant(w[0]))
            );
            if (string.IsNullOrWhiteSpace(abbreviation)) abbreviation = "ORG";

            // 3. Seed MisWebsiteSettings with clean uninitialized state
            if (!await dbContext.MisWebsiteSettings.AnyAsync(cancellationToken))
            {
                dbContext.MisWebsiteSettings.Add(new MisWebsiteSetting
                {
                    Id = Guid.NewGuid(),
                    BrandName = request.OrganizationName,
                    CompanyName = request.OrganizationName,
                    CompanyNameAbbreviation = abbreviation,
                    CompanyDescription = $"{request.OrganizationName} digital workspace and operational portal.",
                    Tagline = $"{request.OrganizationName} digital workspace and operational portal.",
                    CompanyIconUrl = null,
                    WebsiteTitle = request.OrganizationName,
                    SiteTitle = request.OrganizationName,
                    DashboardTitle = $"{request.OrganizationName} Command Center",
                    TemplateLayoutKey = "standard",
                    ProductTitle = "Online Store",
                    ShowProductsInMenu = true,
                    ShowProductsInFooter = true,
                    ActivateProductsInHome = false,
                    IsLive = true,
                    IsWorkspaceInitialized = false,
                    WorkspaceInitializedUtc = null,
                    WorkspaceInitializationMode = null
                });
            }

            // 4. Seed MisConfigurationSettings with resolved regional currency
            if (!await dbContext.MisConfigurationSettings.AnyAsync(cancellationToken))
            {
                dbContext.MisConfigurationSettings.Add(new MisConfigurationSetting
                {
                    Id = Guid.NewGuid(),
                    CurrencyCode = string.IsNullOrWhiteSpace(request.CurrencyCode) ? "USD" : request.CurrencyCode.Trim().ToUpperInvariant(),
                    CurrencySymbol = string.IsNullOrWhiteSpace(request.CurrencySymbol) ? "$" : request.CurrencySymbol.Trim()
                });
            }

            await dbContext.SaveChangesAsync(cancellationToken);

            // 5. Automatically seed turnkey Corporate Suite website templates, 10 body sections, web pages, forms, and code injections
            if (request.SeedDefaultWebsite)
            {
                try
                {
                    await Ozikol_BCC.Persistence.EF.SQL.Infrastructure.TenantDefaultWebsiteSeeder.SeedDefaultWebsiteSuiteAsync(
                        dbContext,
                        request.OrganizationName,
                        cancellationToken);
                    _logger.LogInformation("✅ Turnkey default website suite, templates, and 10 body sections successfully seeded during onboarding for tenant [{TenantKey}]", request.TenantKey);
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "⚠️ Failed to automatically seed default website suite for tenant [{TenantKey}]: {Message}", request.TenantKey, ex.Message);
                }
            }
            else
            {
                _logger.LogInformation("ℹ️ Tenant database provisioned in blank canvas mode for [{TenantKey}] as requested.", request.TenantKey);
            }
        }
    }

    /// <summary>
    /// Seeds the complete turnkey default website suite (forms, blogs, pages, sections, SEO tags) into the specified tenant's database.
    /// </summary>
    /// <param name="tenantKey">The tenant identifier or slug.</param>
    /// <param name="orgName">Optional organization name for brand personalization.</param>
    /// <param name="cancellationToken">Cancellation token for async operations.</param>
    /// <returns>True if seeded successfully; false otherwise.</returns>
    public async Task<bool> SeedTenantDefaultWebsiteAsync(string tenantKey, string? orgName = null, CancellationToken cancellationToken = default)
    {
        try
        {
            _logger.LogInformation("🌱 [TenantOnboardingService] SeedTenantDefaultWebsiteAsync invoked for [{TenantKey}]. Finding master catalog entry...", tenantKey);
            var catalog = await _masterCatalogDbContext.MasterTenantCatalogs
                .FirstOrDefaultAsync(t => t.TenantKey == tenantKey.ToLowerInvariant().Trim(), cancellationToken);
            if (catalog == null)
            {
                _logger.LogWarning("❌ [TenantOnboardingService] SeedTenantDefaultWebsiteAsync: Tenant key [{TenantKey}] not found in master catalog!", tenantKey);
                return false;
            }

            string tenantConnStr = catalog.ConnectionString;
            _logger.LogInformation("🌱 [TenantOnboardingService] Target tenant database: [{DatabaseName}]. Executing SeedDefaultWebsiteSuiteAsync...", catalog.DatabaseName);

            var optionsBuilder = new DbContextOptionsBuilder<DashboardDbContext>();
            optionsBuilder.UseSqlServer(tenantConnStr)
                .ConfigureWarnings(w => w.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.RelationalEventId.PendingModelChangesWarning));

            using var scope = _serviceProvider.CreateScope();
            var tenantProvider = scope.ServiceProvider.GetRequiredService<ITenantProvider>();
            using (tenantProvider.BeginScope(tenantConnStr))
            {
                var dbContext = new DashboardDbContext(optionsBuilder.Options, tenantProvider, null);
                await Ozikol_BCC.Persistence.EF.SQL.Infrastructure.TenantDefaultWebsiteSeeder.SeedDefaultWebsiteSuiteAsync(
                    dbContext,
                    orgName ?? catalog.OrganizationName,
                    cancellationToken);
            }

            _logger.LogInformation("✅ [TenantOnboardingService] SUCCESS: Turnkey default website suite successfully seeded for tenant [{TenantKey}]!", tenantKey);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "❌ [TenantOnboardingService] FAILED: Exception seeding default website suite for tenant [{TenantKey}]: {Message}", tenantKey, ex.Message);
            return false;
        }
    }

    /// <summary>
    /// Sets the tenant's workspace to blank canvas mode, skipping default content generation.
    /// </summary>
    /// <param name="tenantKey">The tenant identifier or slug.</param>
    /// <param name="cancellationToken">Cancellation token for async operations.</param>
    /// <returns>True if marked successfully; false otherwise.</returns>
    public async Task<bool> SkipTenantDefaultWebsiteAsync(string tenantKey, CancellationToken cancellationToken = default)
    {
        try
        {
            var catalog = await _masterCatalogDbContext.MasterTenantCatalogs
                .FirstOrDefaultAsync(t => t.TenantKey == tenantKey.ToLowerInvariant().Trim(), cancellationToken);
            if (catalog == null)
            {
                _logger.LogWarning("SkipTenantDefaultWebsiteAsync: Tenant key [{TenantKey}] not found in master catalog.", tenantKey);
                return false;
            }

            string tenantConnStr = catalog.ConnectionString;
            var optionsBuilder = new DbContextOptionsBuilder<DashboardDbContext>();
            optionsBuilder.UseSqlServer(tenantConnStr)
                .ConfigureWarnings(w => w.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.RelationalEventId.PendingModelChangesWarning));

            using var scope = _serviceProvider.CreateScope();
            var tenantProvider = scope.ServiceProvider.GetRequiredService<ITenantProvider>();
            using (tenantProvider.BeginScope(tenantConnStr))
            {
                var dbContext = new DashboardDbContext(optionsBuilder.Options, tenantProvider, null);
                await Ozikol_BCC.Persistence.EF.SQL.Infrastructure.TenantDefaultWebsiteSeeder.ResetToBlankCanvasAsync(
                    dbContext,
                    cancellationToken);
            }

            _logger.LogInformation("⚪ Blank canvas configured successfully for tenant [{TenantKey}].", tenantKey);
            return true;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "❌ Failed to configure blank canvas for tenant [{TenantKey}]: {Message}", tenantKey, ex.Message);
            return false;
        }
    }
}
