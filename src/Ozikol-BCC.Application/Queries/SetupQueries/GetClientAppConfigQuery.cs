using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using MediatR;
using Microsoft.EntityFrameworkCore;
using Ozikol.MasterPersistence.EF.MasterSQL;
using Ozikol_BCC.Infrastructure.TenantSupport;

namespace Ozikol_BCC.Application.Queries.SetupQueries
{
    /// <summary>
    /// Data transfer object holding dynamic public client configuration and integration parameters.
    /// Distributed to Angular Web, Flutter Desktop, and Flutter Mobile applications on bootstrap.
    /// </summary>
    public class ClientAppConfigDto
    {
        /// <summary>
        /// Gets or sets the platform display name (e.g. "Ozikol").
        /// </summary>
        public string PlatformName { get; set; } = "Ozikol";

        /// <summary>
        /// Gets or sets the OneSignal Public Application ID for client push notification subscriptions.
        /// </summary>
        public string? OneSignalAppId { get; set; }

        /// <summary>
        /// Gets or sets the Sentry DSN endpoint for client error and crash telemetry.
        /// </summary>
        public string? SentryDsn { get; set; }

        /// <summary>
        /// Gets or sets the Cloudflare Turnstile Site Key for client-side bot verification.
        /// </summary>
        public string? CloudflareTurnstileSiteKey { get; set; }

        /// <summary>
        /// Gets or sets a value indicating whether global platform maintenance mode is engaged.
        /// </summary>
        public bool IsMaintenanceMode { get; set; }

        /// <summary>
        /// Gets or sets the public maintenance message when maintenance mode is active.
        /// </summary>
        public string? MaintenanceMessage { get; set; }

        /// <summary>
        /// Gets or sets the minimum required client version (e.g. "1.0.0").
        /// </summary>
        public string MinimumAppVersion { get; set; } = "1.0.0";

        /// <summary>
        /// Gets or sets the centrally governed singular display label for internal users (neutral fallback: "User").
        /// </summary>
        public string InternalUserTermSingular { get; set; } = "User";

        /// <summary>
        /// Gets or sets the centrally governed plural display label for internal users (neutral fallback: "Users").
        /// </summary>
        public string InternalUserTermPlural { get; set; } = "Users";

        /// <summary>
        /// Gets or sets the centrally governed singular display label for Store buyers (fallback: "Customer").
        /// </summary>
        public string CustomerTermSingular { get; set; } = "Customer";

        /// <summary>
        /// Gets or sets the centrally governed plural display label for Store buyers (fallback: "Customers").
        /// </summary>
        public string CustomerTermPlural { get; set; } = "Customers";
    }

    /// <summary>
    /// Query retrieving the dynamic client application configuration and tenant terminology from the Central Master Catalog.
    /// </summary>
    public class GetClientAppConfigQuery : IRequest<ClientAppConfigDto>
    {
        /// <summary>
        /// Optional tenant key override resolved from request headers when ambient tenant provider is unset.
        /// </summary>
        public string? TenantKey { get; set; }

        /// <summary>
        /// Initializes a new instance of the <see cref="GetClientAppConfigQuery"/> class.
        /// </summary>
        /// <param name="tenantKey">Optional tenant key identifier.</param>
        public GetClientAppConfigQuery(string? tenantKey = null)
        {
            TenantKey = tenantKey;
        }
    }

    /// <summary>
    /// Handler executing the retrieval of global client integration keys, maintenance state, and Central tenant terminology.
    /// </summary>
    public class GetClientAppConfigQueryHandler : IRequestHandler<GetClientAppConfigQuery, ClientAppConfigDto>
    {
        private readonly MasterCatalogDbContext? _masterContext;
        private readonly ITenantProvider? _tenantProvider;

        /// <summary>
        /// Initializes a new instance of the <see cref="GetClientAppConfigQueryHandler"/> class.
        /// </summary>
        /// <param name="masterContext">Central Master Catalog database context.</param>
        /// <param name="tenantProvider">Active tenant provider for resolving tenant-scoped Central terminology.</param>
        public GetClientAppConfigQueryHandler(
            MasterCatalogDbContext? masterContext = null,
            ITenantProvider? tenantProvider = null)
        {
            _masterContext = masterContext;
            _tenantProvider = tenantProvider;
        }

        /// <summary>
        /// Handles the request to retrieve client configuration and tenant terminology with pending-migration safety.
        /// </summary>
        /// <param name="request">The query request.</param>
        /// <param name="cancellationToken">Cancellation token.</param>
        /// <returns>Populated client application configuration DTO.</returns>
        public async Task<ClientAppConfigDto> Handle(GetClientAppConfigQuery request, CancellationToken cancellationToken)
        {
            var dto = new ClientAppConfigDto();
            if (_masterContext == null)
            {
                return dto;
            }

            try
            {
                var settings = await _masterContext.MasterPlatformSettings
                    .AsNoTracking()
                    .FirstOrDefaultAsync(cancellationToken);

                if (settings != null)
                {
                    dto.PlatformName = !string.IsNullOrWhiteSpace(settings.PlatformName) ? settings.PlatformName : "Ozikol";
                    dto.OneSignalAppId = settings.OneSignalAppId;
                    dto.SentryDsn = settings.SentryDsn;
                    dto.CloudflareTurnstileSiteKey = settings.CloudflareTurnstileSiteKey;
                    dto.IsMaintenanceMode = settings.IsMaintenanceMode;
                    dto.MaintenanceMessage = settings.MaintenanceMessage;
                    dto.MinimumAppVersion = !string.IsNullOrWhiteSpace(settings.MinimumAppVersion) ? settings.MinimumAppVersion : "1.0.0";
                }
            }
            catch
            {
                // Fallback gracefully on transient DB error to prevent blocking app startup
            }

            // Resolve tenant-scoped Central Dual-Terminology with defensive schema fallback (Rule 5 & Rule 28)
            var tenantKey = !string.IsNullOrWhiteSpace(request.TenantKey)
                ? request.TenantKey.Trim()
                : _tenantProvider?.CurrentTenant?.Trim();

            if (!string.IsNullOrWhiteSpace(tenantKey))
            {
                try
                {
                    var normalizedKey = tenantKey.ToLowerInvariant();
                    var terms = await _masterContext.MasterTenantCatalogs
                        .AsNoTracking()
                        .Where(t => t.TenantKey.ToLower() == normalizedKey
                                 || t.PrimaryDomain.ToLower() == normalizedKey
                                 || (t.CustomDomain != null && t.CustomDomain.ToLower() == normalizedKey))
                        .Select(t => new
                        {
                            t.InternalUserTermSingular,
                            t.InternalUserTermPlural,
                            t.CustomerTermSingular,
                            t.CustomerTermPlural
                        })
                        .FirstOrDefaultAsync(cancellationToken);

                    if (terms != null)
                    {
                        dto.InternalUserTermSingular = !string.IsNullOrWhiteSpace(terms.InternalUserTermSingular)
                            ? terms.InternalUserTermSingular.Trim()
                            : "User";
                        dto.InternalUserTermPlural = !string.IsNullOrWhiteSpace(terms.InternalUserTermPlural)
                            ? terms.InternalUserTermPlural.Trim()
                            : "Users";
                        dto.CustomerTermSingular = !string.IsNullOrWhiteSpace(terms.CustomerTermSingular)
                            ? terms.CustomerTermSingular.Trim()
                            : "Customer";
                        dto.CustomerTermPlural = !string.IsNullOrWhiteSpace(terms.CustomerTermPlural)
                            ? terms.CustomerTermPlural.Trim()
                            : "Customers";
                    }
                }
                catch
                {
                    // Defensive fallback when AddTenantUserTerminology migration has not yet been applied (SQL Error 207)
                    dto.InternalUserTermSingular = "User";
                    dto.InternalUserTermPlural = "Users";
                    dto.CustomerTermSingular = "Customer";
                    dto.CustomerTermPlural = "Customers";
                }
            }

            return dto;
        }
    }
}
