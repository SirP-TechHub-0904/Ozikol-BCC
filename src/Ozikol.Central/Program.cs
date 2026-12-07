using System.Globalization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Localization;
using Microsoft.AspNetCore.Localization.Routing;
using Microsoft.AspNetCore.Mvc.ApplicationModels;
using Microsoft.AspNetCore.Mvc.Razor;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Ozikol.Central;
using Ozikol.Central.Configuration;
using Ozikol.Central.Middleware;
using Ozikol.Central.Services;
using Ozikol.Central.Services.Legal;
using Ozikol.MasterDomain.Models;
using Ozikol.MasterPersistence.EF.MasterSQL;
using Ozikol_BCC.Domain.Models;
using Ozikol_BCC.Infrastructure.Extensions;
using Ozikol_BCC.Infrastructure.TenantSupport;
using Ozikol_BCC.Persistence.EF.SQL;
using Ozikol_BCC.Persistence.EF.SQL.Extensions;
using Ozikol_BCC.Telemetry.Sentry.Extensions;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Ozikol.MasterDomain.Security;
using Ozikol_BCC.Infrastructure.Caching;
using StackExchange.Redis;

// 1. Load project-local .env environment variables
var envPath = Path.Combine(Directory.GetCurrentDirectory(), ".env");
if (!File.Exists(envPath))
{
    envPath = Path.Combine(AppContext.BaseDirectory, ".env");
}
if (File.Exists(envPath))
{
    DotNetEnv.Env.Load(envPath);
}

var builder = WebApplication.CreateBuilder(args);
builder.Configuration.AddEnvironmentVariables();
OzikolDataCipher.Initialize(builder.Configuration);

// Configure Sentry Cloud Telemetry (gracefully active when SENTRY_DSN is configured in .env or appsettings)
builder.WebHost.UseOzikolSentry("Ozikol.Central");

// 2. Configure Native ASP.NET Core Multi-Language Localization Engine
builder.Services.AddLocalization();
builder.Services.AddHttpClient();
builder.Services.AddSingleton<IRecaptchaService, GoogleRecaptchaService>();
builder.Services.AddScoped<INewsService, NewsService>();
builder.Services.AddScoped<Ozikol.Central.Services.Storage.IFileStorageService, Ozikol.Central.Services.Storage.CloudinaryFileStorageService>();
builder.Services.AddScoped<Ozikol.Central.Services.Careers.ICareersService, Ozikol.Central.Services.Careers.CareersService>();
builder.Services.AddScoped<Ozikol.Central.Services.Support.ISupportService, Ozikol.Central.Services.Support.SupportService>();
builder.Services.AddHttpClient<ISectionsBuilderClientService, SectionsBuilderClientService>(client =>
{
    client.Timeout = TimeSpan.FromMinutes(10);
});
builder.Services.AddScoped<ITemplateHydrationService, TemplateHydrationService>();

// Register Mailcow Automated Email Provisioning & Transactional SMTP Dispatcher
builder.Services.AddMailcowSupport();
builder.Services.AddSingleton<Ozikol_BCC.Infrastructure.Services.Email.IMailInfrastructureCredentialProvider, Ozikol.Central.Services.MasterPlatformEmailInfrastructureCredentialProvider>();

// Register Dedicated Cloudinary & Cloudflare R2 Media Services
Ozikol_BCC.CloudinaryServices.DependencyInjection.AddCloudinaryServices(builder.Services, builder.Configuration);
builder.Services.Configure<Ozikol_BCC.Application.Configuration.CloudflareR2Settings>(builder.Configuration.GetSection("CloudflareR2"));
builder.Services.AddScoped<Ozikol_BCC.Application.Services.Cloudflare.ICloudflareR2StorageService, Ozikol_BCC.Application.Services.Cloudflare.CloudflareR2StorageService>();
builder.Services.AddSingleton<Microsoft.Extensions.Options.IPostConfigureOptions<Ozikol_BCC.Application.Configuration.CloudinarySettings>, Ozikol.Central.Services.MasterPlatformCloudinaryPostConfigure>();
builder.Services.AddSingleton<Microsoft.Extensions.Options.IPostConfigureOptions<Ozikol_BCC.Application.Configuration.CloudflareR2Settings>, Ozikol.Central.Services.MasterPlatformCloudflareR2PostConfigure>();
builder.Services.AddSingleton<Microsoft.Extensions.Options.IPostConfigureOptions<Sentry.AspNetCore.SentryAspNetCoreOptions>, Ozikol.Central.Services.MasterPlatformSentryPostConfigure>();

// Configure Antiforgery Header to allow seamless AJAX submissions across Razor Pages
builder.Services.AddAntiforgery(options =>
{
    options.HeaderName = "RequestVerificationToken";
});

builder.Services.AddRazorPages(options =>
{
    // Register clean top-level and hyphenated route aliases for Auth pages
    options.Conventions.AddPageRoute("/Auth/GetStarted", "get-started");
    options.Conventions.AddPageRoute("/Auth/GetStarted", "auth/get-started");
    options.Conventions.AddPageRoute("/Auth/GetStarted", "register");
    options.Conventions.AddPageRoute("/Auth/GetStarted", "auth/register");
    options.Conventions.AddPageRoute("/Auth/WorkspaceSetupDetails", "workspace-setup-details");
    options.Conventions.AddPageRoute("/Auth/WorkspaceSetupDetails", "auth/workspace-setup-details");

    // Clean hyphenated route aliases for Centralwks operator authentication (Login and Logout are already handled case-insensitively by default area routing)
    options.Conventions.AddAreaPageRoute("Centralwks", "/ForgotPassword", "centralwks/forgot-password");
    options.Conventions.AddAreaPageRoute("Centralwks", "/ResetPassword", "centralwks/reset-password");
    options.Conventions.AddAreaPageRoute("Centralwks", "/SetupPassword", "centralwks/setup-password");
    options.Conventions.AddAreaPageRoute("Centralwks", "/Login2fa", "centralwks/login-2fa");

    // Enable optional /{culture} route prefix constrained strictly to supported language codes
    options.Conventions.AddFolderRouteModelConvention("/", model =>
    {
        // Administrative console areas (Centralwks, Affiliate, Creator) are culture-neutral; skip adding /{culture} routes
        if (!string.IsNullOrEmpty(model.AreaName))
        {
            return;
        }

        var selectors = model.Selectors.ToList();
        // Track unique route templates case-insensitively to prevent duplicate selectors / AmbiguousMatchException
        var seenTemplates = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        foreach (var selector in selectors)
        {
            var existingTemplate = selector.AttributeRouteModel?.Template ?? "";
            var prefixedTemplate = AttributeRouteModel.CombineTemplates("{culture:regex(^(en|fr|es|de)$)}", existingTemplate);

            if (seenTemplates.Add(prefixedTemplate))
            {
                // Strictly require culture segment on the prefixed selector so it never collides with the un-prefixed original
                model.Selectors.Add(new SelectorModel
                {
                    AttributeRouteModel = new AttributeRouteModel
                    {
                        Order = -1,
                        Template = prefixedTemplate
                    }
                });
            }
        }
    });

    // 2b. Enforce Role-Based Access Control on Administrative Console Areas
    options.Conventions.AuthorizeAreaFolder("Centralwks", "/", "CentralAdminPolicy");
    options.Conventions.AllowAnonymousToAreaPage("Centralwks", "/Login");
    options.Conventions.AllowAnonymousToAreaPage("Centralwks", "/Logout");
    options.Conventions.AllowAnonymousToAreaPage("Centralwks", "/ForgotPassword");
    options.Conventions.AllowAnonymousToAreaPage("Centralwks", "/ResetPassword");
    options.Conventions.AllowAnonymousToAreaPage("Centralwks", "/SetupPassword");
    options.Conventions.AllowAnonymousToAreaPage("Centralwks", "/Login2fa");

    options.Conventions.AuthorizeAreaFolder("Affiliate", "/", "AffiliatePartnerPolicy");
    options.Conventions.AllowAnonymousToAreaPage("Affiliate", "/Login");
    options.Conventions.AllowAnonymousToAreaPage("Affiliate", "/Logout");

    options.Conventions.AuthorizeAreaFolder("Creator", "/", "TemplateCreatorPolicy");
    options.Conventions.AllowAnonymousToAreaPage("Creator", "/Login");
    options.Conventions.AllowAnonymousToAreaPage("Creator", "/Logout");
})
.AddViewLocalization(LanguageViewLocationExpanderFormat.Suffix)
.AddDataAnnotationsLocalization(options =>
{
    options.DataAnnotationLocalizerProvider = (type, factory) =>
        factory.Create(typeof(SharedResource));
});

// 2c. Register Central Platform Authorization Policies
builder.Services.AddAuthorization(options =>
{
    // Central administrative operators (SuperAdmin, Admin, Operator, Billing, Support, Templates, Referrals)
    options.AddPolicy("CentralAdminPolicy", policy =>
        policy.RequireRole("SuperAdmin", "Admin", "Operator", "BillingAdmin", "SupportAgent", "TemplateManager", "ReferralManager"));

    // Sovereign Affiliate Partner Network
    options.AddPolicy("AffiliatePartnerPolicy", policy =>
        policy.RequireRole("AffiliatePartner", "SuperAdmin"));

    // Sovereign Template Creator Studio
    options.AddPolicy("TemplateCreatorPolicy", policy =>
        policy.RequireRole("TemplateCreator", "SuperAdmin"));
});

// 3. Multi-Tenant Infrastructure Support
builder.Services.AddTenantSupport(builder.Configuration);
builder.Services.AddSsrfProtection();

// 4. Resolve Master Database Connection strictly from .env / Configuration / Environment Variables
var masterConnectionString = builder.Configuration["TenantConfiguration:ConnectionString"]
    ?? builder.Configuration.GetConnectionString("DefaultConnection")
    ?? throw new InvalidOperationException(
        "CRITICAL CONFIGURATION ERROR: Master database connection string is not configured. " +
        "Please specify 'TenantConfiguration:ConnectionString' or 'ConnectionStrings:DefaultConnection' in your .env file, appsettings.json, or environment variables.");

// Ensure tcp: protocol is explicitly enforced for remote hosts/IPs to avoid Linux SSRP UDP browser lookups (skip for local Windows named instances like JSS\SQLEXPRESS)
if (!masterConnectionString.Contains('\\') &&
    !masterConnectionString.Contains("(localdb)", StringComparison.OrdinalIgnoreCase) &&
    !masterConnectionString.Contains("Server=tcp:", StringComparison.OrdinalIgnoreCase) &&
    masterConnectionString.Contains("Server=", StringComparison.OrdinalIgnoreCase))
{
    masterConnectionString = System.Text.RegularExpressions.Regex.Replace(
        masterConnectionString,
        @"Server=(?!tcp:)",
        "Server=tcp:",
        System.Text.RegularExpressions.RegexOptions.IgnoreCase);
}

// 5. Register MasterCatalogDbContext
builder.Services.AddDbContext<MasterCatalogDbContext>(options =>
    options.UseSqlServer(masterConnectionString, sqlOpts =>
    {
        sqlOpts.EnableRetryOnFailure(maxRetryCount: 5, maxRetryDelay: TimeSpan.FromSeconds(10), errorNumbersToAdd: null);
        sqlOpts.CommandTimeout(60);
    })
    .ConfigureWarnings(w => w.Ignore(Microsoft.EntityFrameworkCore.Diagnostics.RelationalEventId.PendingModelChangesWarning)));

// 6. Central Platform Identity Configuration
builder.Services.AddIdentity<CentralUser, CentralRole>(options =>
{
    options.User.RequireUniqueEmail = true;
    options.Password.RequiredLength = 6;
    options.Password.RequireDigit = false;
    options.Password.RequireNonAlphanumeric = false;
    options.Password.RequireUppercase = false;
    options.Password.RequireLowercase = false;
})
.AddEntityFrameworkStores<MasterCatalogDbContext>()
.AddDefaultTokenProviders();

// 6b. Configure Multi-Portal Dynamic Application Cookie Authentication
builder.Services.ConfigureApplicationCookie(options =>
{
    options.LoginPath = "/Centralwks/Login";
    options.AccessDeniedPath = "/Centralwks/Login";
    options.ExpireTimeSpan = TimeSpan.FromDays(30);
    options.SlidingExpiration = true;
    options.Cookie.IsEssential = true;

    // Dynamically route unauthenticated challenges to the appropriate portal login
    options.Events.OnRedirectToLogin = context =>
    {
        var path = context.Request.Path.Value ?? "";
        if (path.StartsWith("/Centralwks", StringComparison.OrdinalIgnoreCase))
        {
            var returnUrl = Uri.EscapeDataString(context.Request.Path + context.Request.QueryString);
            context.Response.Redirect($"/Centralwks/Login?ReturnUrl={returnUrl}");
        }
        else if (path.StartsWith("/Affiliate", StringComparison.OrdinalIgnoreCase))
        {
            var returnUrl = Uri.EscapeDataString(context.Request.Path + context.Request.QueryString);
            context.Response.Redirect($"/Affiliate/Login?ReturnUrl={returnUrl}");
        }
        else if (path.StartsWith("/Creator", StringComparison.OrdinalIgnoreCase))
        {
            var returnUrl = Uri.EscapeDataString(context.Request.Path + context.Request.QueryString);
            context.Response.Redirect($"/Creator/Login?ReturnUrl={returnUrl}");
        }
        else
        {
            context.Response.Redirect(context.RedirectUri);
        }
        return Task.CompletedTask;
    };

    // Dynamically route access-denied challenges to the appropriate portal
    options.Events.OnRedirectToAccessDenied = context =>
    {
        var path = context.Request.Path.Value ?? "";
        if (path.StartsWith("/Centralwks", StringComparison.OrdinalIgnoreCase))
        {
            context.Response.Redirect("/Centralwks/Login?accessDenied=true");
        }
        else if (path.StartsWith("/Affiliate", StringComparison.OrdinalIgnoreCase))
        {
            context.Response.Redirect("/Affiliate/Login?accessDenied=true");
        }
        else if (path.StartsWith("/Creator", StringComparison.OrdinalIgnoreCase))
        {
            context.Response.Redirect("/Creator/Login?accessDenied=true");
        }
        else
        {
            context.Response.Redirect(context.RedirectUri);
        }
        return Task.CompletedTask;
    };
});

builder.Services.AddMemoryCache();
builder.Services.AddOzikolDistributedCaching(builder.Configuration);
var centralRedisConnStr = RedisInfrastructureExtensions.ResolveRedisConnectionString(builder.Configuration);
var centralDataProtection = builder.Services.AddDataProtection()
    .SetApplicationName("Ozikol.BCC.Cluster");
if (!string.IsNullOrWhiteSpace(centralRedisConnStr))
{
    try
    {
        var dpRedis = ConnectionMultiplexer.Connect(centralRedisConnStr);
        centralDataProtection.PersistKeysToStackExchangeRedis(dpRedis, "OzikolBcc:DataProtection-Keys");
    }
    catch
    {
        // Fallback to local key ring if Redis is unreachable
    }
}
builder.Services.Configure<PricingSettings>(builder.Configuration.GetSection("PricingSettings"));
builder.Services.Configure<Ozikol.Central.Services.Backup.DatabaseBackupSettings>(
    builder.Configuration.GetSection(Ozikol.Central.Services.Backup.DatabaseBackupSettings.SectionName));

// 7. Register Central Services
builder.Services.AddScoped<Ozikol.Central.Services.Backup.IDatabaseBackupService, Ozikol.Central.Services.Backup.DatabaseBackupService>();
builder.Services.AddScoped<ICentralMigrationService, CentralMigrationService>();
builder.Services.AddScoped<ITenantOnboardingService, TenantOnboardingService>();
builder.Services.AddScoped<ICentralEmailService, CentralEmailService>();
builder.Services.AddScoped<ICentralTwoFactorService, CentralTwoFactorService>();
builder.Services.AddScoped<ITemplateHydrationService, TemplateHydrationService>();
builder.Services.AddScoped<ILegalService, LegalService>();
builder.Services.AddSingleton<IGeoLocationService, GeoLocationService>();
builder.Services.AddSingleton<ICurrencyService, CurrencyService>();
builder.Services.AddSingleton<Ozikol.Central.Services.Seo.IFeatureKnowledgeRegistry, Ozikol.Central.Services.Seo.FeatureKnowledgeRegistry>();
builder.Services.AddSingleton<Ozikol.Central.Services.Validation.IEmailValidationService, Ozikol.Central.Services.Validation.EmailValidationService>();
builder.Services.AddScoped<IAiKeyPoolManagerService, AiKeyPoolManagerService>();
builder.Services.AddScoped<IVpsSystemTelemetryService, VpsSystemTelemetryService>();
builder.Services.AddScoped<ISectionAiStudioService, SectionAiStudioService>();
builder.Services.AddHttpClient<ISectionsBuilderClientService, SectionsBuilderClientService>();
builder.Services.AddHttpClient<Ozikol.Central.Services.Extraction.INativeSectionExtractorService, Ozikol.Central.Services.Extraction.NativeSectionExtractorService>();

// 7a. Register Central Notification & OneSignal Push Engine
builder.Services.AddHttpClient<Ozikol.Central.Services.Notifications.IOneSignalPushService, Ozikol.Central.Services.Notifications.OneSignalPushService>();
builder.Services.AddScoped<Ozikol.Central.Services.Notifications.ICentralNotificationService, Ozikol.Central.Services.Notifications.CentralNotificationService>();

// 7b. Register Background Job Handlers & Central Orchestrator
builder.Services.AddScoped<Ozikol.Central.Services.Jobs.IBackgroundJobHandler, Ozikol.Central.Services.Jobs.Handlers.DatabaseBackupJobHandler>();
builder.Services.AddScoped<Ozikol.Central.Services.Jobs.IBackgroundJobHandler, Ozikol.Central.Services.Jobs.Handlers.SubscriptionExpirationJobHandler>();
builder.Services.AddScoped<Ozikol.Central.Services.Jobs.IBackgroundJobHandler, Ozikol.Central.Services.Jobs.Handlers.RenewalWarningJobHandler>();
builder.Services.AddScoped<Ozikol.Central.Services.Jobs.IBackgroundJobHandler, Ozikol.Central.Services.Jobs.Handlers.TenantDbHealthJobHandler>();
builder.Services.AddScoped<Ozikol.Central.Services.Jobs.IBackgroundJobHandler, Ozikol.Central.Services.Jobs.Handlers.TenantDailyDigestJobHandler>();
builder.Services.AddScoped<Ozikol.Central.Services.Jobs.IBackgroundJobHandler, Ozikol.Central.Services.Jobs.Handlers.TenantEmailQueueJobHandler>();
builder.Services.AddScoped<Ozikol.Central.Services.Jobs.IBackgroundJobHandler, Ozikol.Central.Services.Jobs.Handlers.TenantActivityLogRetentionJobHandler>();
builder.Services.AddSingleton<Ozikol.Central.Services.Jobs.CentralBackgroundJobOrchestrator>();
builder.Services.AddHostedService(sp => sp.GetRequiredService<Ozikol.Central.Services.Jobs.CentralBackgroundJobOrchestrator>());

// 7c. Register Section Asset Pipeline, Image Optimizer & AI Custom Code Extractor Services
builder.Services.AddScoped<Ozikol_BCC.Application.Interfaces.Services.ISectionLibraryResolverService, Ozikol.Central.Services.SectionLibraryResolverService>();
builder.Services.AddScoped<Ozikol_BCC.Application.Interfaces.Services.ISectionCustomCodeExtractorService, Ozikol.Central.Services.SectionCustomCodeExtractorService>();
builder.Services.AddScoped<Ozikol_BCC.Application.Interfaces.Services.ITemplateAssetBundlePipelineService, Ozikol.Central.Services.TemplateAssetBundlePipelineService>();
builder.Services.AddScoped<Ozikol_BCC.Application.Interfaces.Services.ITemplateImageOptimizationService, Ozikol_BCC.Application.Services.Sections.TemplateImageOptimizationService>();
builder.Services.AddScoped<Ozikol.Central.Services.ISectionCompilerRendererService, Ozikol.Central.Services.SectionCompilerRendererService>();

// 7d. Register App Builder Dispatcher Service (GitHub Actions Cloud Runners)
builder.Services.AddHttpClient<Ozikol.Central.Services.AppBuilder.IAppBuilderDispatcherService, Ozikol.Central.Services.AppBuilder.AppBuilderDispatcherService>();

builder.Services.AddControllers();

// 7d. Defense-in-Depth Native Rate Limiting Configuration
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.OnRejected = async (context, token) =>
    {
        context.HttpContext.Response.ContentType = "text/html; charset=utf-8";
        await context.HttpContext.Response.WriteAsync(
            "<!DOCTYPE html><html><head><title>Too Many Requests</title><style>body{font-family:system-ui,sans-serif;background:#0f172a;color:#f8fafc;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;text-align:center;}h1{color:#38bdf8;font-size:28px;}p{color:#94a3b8;font-size:16px;}</style></head><body><div><h1>429 - Too Many Requests</h1><p>You have made too many requests in a short period. Please wait a minute and try again.</p></div></body></html>",
            token);
    };

    // Central Auth Policy: 5 attempts per minute per IP (Cloudflare CF-Connecting-IP aware)
    options.AddPolicy("central-auth-limit", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: ResolveCentralClientIp(httpContext),
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 5,
                Window = TimeSpan.FromMinutes(1),
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                QueueLimit = 0
            }));

    // Central Submission Policy: 30 requests per minute per IP (Cloudflare CF-Connecting-IP aware)
    options.AddPolicy("central-general-limit", httpContext =>
        RateLimitPartition.GetSlidingWindowLimiter(
            partitionKey: ResolveCentralClientIp(httpContext),
            factory: _ => new SlidingWindowRateLimiterOptions
            {
                PermitLimit = 30,
                Window = TimeSpan.FromMinutes(1),
                SegmentsPerWindow = 3,
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                QueueLimit = 0
            }));
});

builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    options.KnownNetworks.Clear();
    options.KnownProxies.Clear();
});

var app = builder.Build();

// 8. Seed Central Operator Roles & Default SuperAdmin
try
{
    await CentralIdentityDataSeeder.SeedCentralRolesAndSuperAdminAsync(app.Services);
}
catch (Exception ex)
{
    Console.WriteLine($"[Central Startup Notice]: Seeder deferred (DB may be initializing): {ex.Message}");
}

// Global Exception Interception & Automated Cloud Email Alerting
app.UseForwardedHeaders();
app.UseMiddleware<GlobalExceptionHandlingMiddleware>();
app.UseSecurityHeaders();

if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Error");
    app.UseHsts();
}

app.UseHttpsRedirection();

// Normalize culture-prefixed root metadata, SEO, and AI crawler files (e.g., /en/sitemap.xml -> /sitemap.xml)
app.Use(async (context, next) =>
{
    var path = context.Request.Path.Value ?? string.Empty;
    if (path.StartsWith("/en/", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/fr/", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/es/", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/de/", StringComparison.OrdinalIgnoreCase))
    {
        var subPath = path.Substring(3);
        if (subPath.Equals("/sitemap.xml", StringComparison.OrdinalIgnoreCase) ||
            subPath.Equals("/robots.txt", StringComparison.OrdinalIgnoreCase) ||
            subPath.Equals("/llms.txt", StringComparison.OrdinalIgnoreCase) ||
            subPath.Equals("/llms-full.txt", StringComparison.OrdinalIgnoreCase) ||
            subPath.Equals("/favicon.ico", StringComparison.OrdinalIgnoreCase))
        {
            context.Request.Path = subPath;
        }
    }
    await next();
});

app.UseStaticFiles();
app.UseRouting();
app.UseRateLimiter();

// 9. Configure Request Localization Pipeline (Route -> Cookie -> Accept-Language -> Default en)
var supportedCultures = new[]
{
    new CultureInfo("en"),
    new CultureInfo("fr"),
    new CultureInfo("es"),
    new CultureInfo("de")
};

var localizationOptions = new RequestLocalizationOptions
{
    DefaultRequestCulture = new RequestCulture("en"),
    SupportedCultures = supportedCultures,
    SupportedUICultures = supportedCultures
};

// RouteData provider takes precedence so /fr/, /es/, /de/ directly control the culture
localizationOptions.RequestCultureProviders.Insert(0, new RouteDataRequestCultureProvider
{
    RouteDataStringKey = "culture",
    UIRouteDataStringKey = "culture"
});

app.UseRequestLocalization(localizationOptions);

// 10. Enforce culture segment in portal URLs and sync culture cookie
app.Use(async (context, next) =>
{
    var path = context.Request.Path.Value ?? "";

    // Skip static assets, bundles, APIs, and administrative console areas
    if (path.StartsWith("/css", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/js", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/images", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/fonts", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/lib", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/favicon", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/api", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/centralwks", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/affiliate", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/creator", StringComparison.OrdinalIgnoreCase) ||
        path.StartsWith("/error", StringComparison.OrdinalIgnoreCase))
    {
        await next();
        return;
    }

    // Check if the path starts with a supported culture prefix (/en, /fr, /es, /de)
    var isCulturePrefixed = path.StartsWith("/en", StringComparison.OrdinalIgnoreCase) ||
                            path.StartsWith("/fr", StringComparison.OrdinalIgnoreCase) ||
                            path.StartsWith("/es", StringComparison.OrdinalIgnoreCase) ||
                            path.StartsWith("/de", StringComparison.OrdinalIgnoreCase);

    if (isCulturePrefixed)
    {
        // If an administrative area URL was accessed with a culture prefix (e.g. /en/centralwks/login),
        // redirect directly to the culture-neutral console route (/centralwks/login)
        if (path.Length > 3)
        {
            var rawSubPath = path.Substring(3);
            if (rawSubPath.StartsWith("/centralwks", StringComparison.OrdinalIgnoreCase) ||
                rawSubPath.StartsWith("/affiliate", StringComparison.OrdinalIgnoreCase) ||
                rawSubPath.StartsWith("/creator", StringComparison.OrdinalIgnoreCase))
            {
                var targetUrl = rawSubPath;
                if (context.Request.QueryString.HasValue)
                {
                    targetUrl += context.Request.QueryString.Value;
                }
                context.Response.Redirect(targetUrl, permanent: false);
                return;
            }
        }

        // Keep culture cookie synchronized with the active URL prefix
        var cultureSegment = path.Substring(1, 2).ToLowerInvariant();
        context.Response.Cookies.Append(
            CookieRequestCultureProvider.DefaultCookieName,
            CookieRequestCultureProvider.MakeCookieValue(new RequestCulture(cultureSegment)),
            new CookieOptions { Expires = DateTimeOffset.UtcNow.AddYears(1), IsEssential = true, SameSite = SameSiteMode.Lax });
    }
    else
    {
        // Redirect to /{detectedCulture}{path}
        var cultureFeature = context.Features.Get<IRequestCultureFeature>();
        var culture = cultureFeature?.RequestCulture.Culture.TwoLetterISOLanguageName ?? "en";
        if (string.IsNullOrWhiteSpace(culture) || (culture != "en" && culture != "fr" && culture != "es" && culture != "de"))
        {
            culture = "en";
        }

        var target = path == "/" || string.IsNullOrEmpty(path) ? $"/{culture}" : $"/{culture}{path}";
        if (context.Request.QueryString.HasValue)
        {
            target += context.Request.QueryString.Value;
        }

        context.Response.Redirect(target, permanent: false);
        return;
    }

    // 11. Canonical 301 Redirects for Legacy / Superseded Routes
    var subPath = isCulturePrefixed && path.Length > 3 ? path.Substring(3) : path;
    subPath = subPath.TrimEnd('/');
    if (subPath.Equals("/platform/ios-app", StringComparison.OrdinalIgnoreCase) ||
        subPath.Equals("/platform/android-app", StringComparison.OrdinalIgnoreCase))
    {
        var culturePrefix = isCulturePrefixed ? path.Substring(0, 3) : "";
        context.Response.Redirect($"{culturePrefix}/platform/mobile-app", permanent: true);
        return;
    }
    if (subPath.Equals("/legal-hub", StringComparison.OrdinalIgnoreCase))
    {
        var culturePrefix = isCulturePrefixed ? path.Substring(0, 3) : "";
        context.Response.Redirect($"{culturePrefix}/policies-and-reports", permanent: true);
        return;
    }
    if (subPath.Equals("/login", StringComparison.OrdinalIgnoreCase) ||
        subPath.Equals("/auth/login", StringComparison.OrdinalIgnoreCase))
    {
        context.Response.Redirect("/centralwks/login", permanent: false);
        return;
    }

    await next();
});

app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.MapRazorPages();

// Transparent AES-256-GCM in-place encryption auto-migrator for tenant database connection strings
try
{
    using var encScope = app.Services.CreateScope();
    var migrationService = encScope.ServiceProvider.GetRequiredService<ICentralMigrationService>();
    var encResult = await migrationService.EncryptAllUnencryptedConnectionStringsAsync();
    if (encResult.NewlyEncryptedCount > 0)
    {
        var logger = encScope.ServiceProvider.GetRequiredService<ILogger<Program>>();
        logger.LogInformation("AES-256-GCM In-Place Migration: Successfully encrypted {Count} tenant database connection strings in SQL Server.", encResult.NewlyEncryptedCount);
    }
}
catch (Exception ex)
{
    var logger = app.Services.GetService<ILogger<Program>>();
    logger?.LogWarning(ex, "Tenant connection string auto-encryption startup check encountered a non-blocking issue.");
}

// 7. Dynamic Central Master Platform Settings verification
try
{
    using var platformScope = app.Services.CreateScope();
    var masterDb = platformScope.ServiceProvider.GetService<MasterCatalogDbContext>();
    if (masterDb != null)
    {
        var logger = platformScope.ServiceProvider.GetRequiredService<ILogger<Program>>();
        var platformSettings = await masterDb.MasterPlatformSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Id == 1);
        if (platformSettings != null)
        {
            logger.LogInformation("MasterPlatformSettings verified successfully. (Postmark: {PostmarkActive}, Cloudinary: {CloudinaryActive}, Recaptcha: {RecaptchaActive})",
                !string.IsNullOrWhiteSpace(platformSettings.PostmarkServerToken),
                !string.IsNullOrWhiteSpace(platformSettings.CloudinaryCloudName),
                !string.IsNullOrWhiteSpace(platformSettings.GoogleReCaptchaSiteKey));
        }
    }
}
catch (Exception ex)
{
    var logger = app.Services.GetService<ILogger<Program>>();
    logger?.LogWarning(ex, "MasterPlatformSettings diagnostic check encountered a non-blocking issue during startup.");
}

app.Run();

static string ResolveCentralClientIp(HttpContext httpContext)
{
    if (httpContext.Request.Headers.TryGetValue("CF-Connecting-IP", out var cfIp) &&
        !string.IsNullOrWhiteSpace(cfIp.ToString()))
    {
        return cfIp.ToString().Trim();
    }

    if (httpContext.Request.Headers.TryGetValue("X-Forwarded-For", out var xff) &&
        !string.IsNullOrWhiteSpace(xff.ToString()))
    {
        var firstIp = xff.ToString().Split(',', StringSplitOptions.RemoveEmptyEntries)[0].Trim();
        if (!string.IsNullOrWhiteSpace(firstIp))
        {
            return firstIp;
        }
    }

    return httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown-ip";
}
