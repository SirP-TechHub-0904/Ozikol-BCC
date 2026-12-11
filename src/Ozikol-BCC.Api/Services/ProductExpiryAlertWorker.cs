using Microsoft.EntityFrameworkCore;
using Ozikol.MasterPersistence.EF.MasterSQL;
using Ozikol_BCC.Domain.Models;
using Ozikol_BCC.Infrastructure.TenantSupport;
using Ozikol_BCC.Persistence.EF.SQL;

namespace Ozikol_BCC.Api.Services;

/// <summary>
/// Periodic multi-tenant worker that checks products with an optional ExpiryDate
/// within the configured ExpiryAlertMonthsBefore window and notifies Store Admins
/// via In-App, Push, and Email.
/// </summary>
public class ProductExpiryAlertWorker : BackgroundService
{
    private static readonly TimeSpan PollInterval = TimeSpan.FromHours(6);
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<ProductExpiryAlertWorker> _logger;

    public ProductExpiryAlertWorker(IServiceScopeFactory scopeFactory, ILogger<ProductExpiryAlertWorker> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await Task.Delay(TimeSpan.FromSeconds(45), stoppingToken);
        using var timer = new PeriodicTimer(PollInterval);
        do
        {
            try
            {
                await CheckAllTenantsAsync(stoppingToken);
            }
            catch (Exception ex) when (!stoppingToken.IsCancellationRequested)
            {
                _logger.LogWarning(ex, "ProductExpiryAlertWorker cycle failed.");
            }
        }
        while (await WaitAsync(timer, stoppingToken));
    }

    private static async Task<bool> WaitAsync(PeriodicTimer timer, CancellationToken token)
    {
        try { return await timer.WaitForNextTickAsync(token); }
        catch (OperationCanceledException) { return false; }
    }

    private async Task CheckAllTenantsAsync(CancellationToken ct)
    {
        using var scope = _scopeFactory.CreateScope();
        var masterDb = scope.ServiceProvider.GetRequiredService<MasterCatalogDbContext>();

        var tenants = await masterDb.MasterTenantCatalogs.AsNoTracking()
            .Where(t => t.IsActive && !t.IsDeleted && !string.IsNullOrWhiteSpace(t.ConnectionString))
            .Select(t => new { t.TenantKey, t.ConnectionString })
            .ToListAsync(ct);

        foreach (var tenant in tenants)
        {
            if (ct.IsCancellationRequested) break;
            try
            {
                await ProcessTenantAsync(tenant.TenantKey, tenant.ConnectionString!, ct);
            }
            catch (Exception ex)
            {
                _logger.LogDebug(ex, "Skipping product expiry check for tenant '{TenantKey}'.", tenant.TenantKey);
            }
        }
    }

    private async Task ProcessTenantAsync(string tenantKey, string connectionString, CancellationToken ct)
    {
        using var scope = _scopeFactory.CreateScope();
        var tenantProvider = scope.ServiceProvider.GetRequiredService<ITenantProvider>();
        using var asyncTenantScope = tenantProvider.BeginScope(tenantKey);

        var optsBuilder = new DbContextOptionsBuilder<DashboardDbContext>();
        optsBuilder.UseSqlServer(connectionString);

        await using var db = new DashboardDbContext(optsBuilder.Options, tenantProvider);
        var delivery = await db.BcpTenantDeliverySettings.AsNoTracking().FirstOrDefaultAsync(ct);
        if (delivery == null || !delivery.EnableProductExpiryDate || delivery.ExpiryAlertMonthsBefore <= 0)
            return;

        var cutoff = DateTime.UtcNow.AddMonths(delivery.ExpiryAlertMonthsBefore);
        var expiringProducts = await db.BcpProducts
            .Where(p => p.ExpiryDate != null && p.ExpiryAlertSentAtUtc == null && p.ExpiryDate <= cutoff)
            .OrderBy(p => p.ExpiryDate)
            .Take(50)
            .ToListAsync(ct);

        if (expiringProducts.Count == 0) return;

        var dispatcher = scope.ServiceProvider.GetRequiredService<BroadcastChannelDispatcher>();

        var adminUsers = await (
            from u in db.Users.AsNoTracking()
            join ur in db.UserRoles.AsNoTracking() on u.Id equals ur.UserId
            join r in db.Roles.AsNoTracking() on ur.RoleId equals r.Id
            where r.Name == "SuperAdmin" || r.Name == "Admin" || r.Name == "StoreManager"
            select new { u.Id, u.Email, u.FirstName }
        ).Distinct().ToListAsync(ct);

        var broadcastSettings = await db.BcpBroadcastSettings.FirstOrDefaultAsync(ct) ?? new BcpBroadcastSettings();

        foreach (var prod in expiringProducts)
        {
            var expStr = prod.ExpiryDate!.Value.ToString("yyyy-MM-dd");
            var title = prod.ExpiryDate.Value <= DateTime.UtcNow
                ? $"Product Expired: {prod.Title}"
                : $"Product Expiring Soon: {prod.Title}";
            var msg = $"'{prod.Title}' has an expiry date of {expStr} (within your {delivery.ExpiryAlertMonthsBefore}-month alert window).";

            if (delivery.ExpiryAlertInApp)
            {
                foreach (var admin in adminUsers)
                {
                    db.BcpNotifications.Add(new BcpNotification
                    {
                        UserId = admin.Id,
                        Title = title,
                        Message = msg,
                        ActionUrl = "/store/console/products",
                        Module = "Store",
                        Icon = "event_busy",
                        IsRead = false,
                        CreatedAt = DateTime.UtcNow
                    });
                }
            }

            if (delivery.ExpiryAlertPush && adminUsers.Count > 0)
            {
                try
                {
                    await dispatcher.SendPlatformPushAsync(title, msg, "/store/console/products", adminUsers.Select(a => a.Id).ToList(), ct);
                }
                catch { }
            }

            if (delivery.ExpiryAlertEmail)
            {
                foreach (var admin in adminUsers.Where(a => !string.IsNullOrWhiteSpace(a.Email)))
                {
                    try
                    {
                        await dispatcher.SendEmailAsync(broadcastSettings, admin.Email!, admin.FirstName, title, $"<p>{msg}</p>", ct);
                    }
                    catch { }
                }
            }

            prod.ExpiryAlertSentAtUtc = DateTime.UtcNow;
        }

        await db.SaveChangesAsync(ct);
    }
}
