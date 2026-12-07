using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace Ozikol.MasterDomain.Models;

/// <summary>
/// Domain model for the central Master Catalog Database.
/// Tracks registered tenant databases, subdomains, primary platform domains, custom domains, and API endpoints.
/// Includes full lifecycle governance, user attribution, and audit timestamps.
/// </summary>
[Table("MasterTenantCatalogs")]
public class MasterTenantCatalog
{
    [Key]
    public Guid Id { get; set; } = Guid.NewGuid();

    /// <summary>
    /// Unique tenant key / subdomain prefix (e.g. "acme", "bcp-main").
    /// </summary>
    [Required]
    [MaxLength(100)]
    public string TenantKey { get; set; } = null!;

    /// <summary>
    /// Human readable display name of the organization / tenant.
    /// </summary>
    [Required]
    [MaxLength(200)]
    public string OrganizationName { get; set; } = null!;

    /// <summary>
    /// Default platform subdomain (e.g. "acme.ozikol.com" or "localhost:8230").
    /// </summary>
    [Required]
    [MaxLength(255)]
    public string PrimaryDomain { get; set; } = null!;

    /// <summary>
    /// Optional custom domain owned by the tenant (e.g. "www.customdomain.com").
    /// If custom domain expires, PrimaryDomain remains active as fallback.
    /// </summary>
    [MaxLength(255)]
    public string? CustomDomain { get; set; }

    /// <summary>
    /// Central or tenant-specific API endpoint URL (e.g. "https://api.ozikol.com" or "http://localhost:5000/api").
    /// </summary>
    [MaxLength(255)]
    public string? ApiUrl { get; set; }

    /// <summary>
    /// Full web URL for the tenant (e.g. "https://acme.ozikol.com" or "http://localhost:4200").
    /// </summary>
    [MaxLength(255)]
    public string? WebsiteUrl { get; set; }

    /// <summary>
    /// Target MSSQL Database name on the VPS SQL instance (e.g. "Ozikol_BCC_Tenant_acme").
    /// </summary>
    [Required]
    [MaxLength(128)]
    public string DatabaseName { get; set; } = null!;

    /// <summary>
    /// Full SQL connection string for this tenant's dedicated database.
    /// </summary>
    [Required]
    public string ConnectionString { get; set; } = null!;

    /// <summary>
    /// Primary Admin email address specified during provisioning.
    /// </summary>
    [MaxLength(256)]
    public string? AdminEmail { get; set; }

    /// <summary>
    /// Indicates whether the tenant database is active and accepting requests.
    /// </summary>
    public bool IsActive { get; set; } = true;

    /// <summary>
    /// Optional referral code of the affiliate partner who referred this tenant.
    /// </summary>
    [MaxLength(100)]
    public string? ReferredByPartnerCode { get; set; }

    /// <summary>
    /// UTC timestamp when the tenant was provisioned.
    /// </summary>
    public DateTime CreatedUtc { get; set; } = DateTime.UtcNow;

    /// <summary>
    /// UTC timestamp when a user/visitor last accessed or interacted with this tenant's website or portal.
    /// </summary>
    public DateTime? LastAccessedUtc { get; set; }

    /// <summary>
    /// Authenticated admin username or system identity who created/provisioned this tenant.
    /// </summary>
    [MaxLength(200)]
    public string? CreatedBy { get; set; }

    /// <summary>
    /// UTC timestamp when this tenant was last updated.
    /// </summary>
    public DateTime? UpdatedUtc { get; set; }

    /// <summary>
    /// Authenticated admin username who last updated this tenant.
    /// </summary>
    [MaxLength(200)]
    public string? LastUpdatedBy { get; set; }

    /// <summary>
    /// Explicit flag indicating if the tenant is paused/suspended by super-admin.
    /// </summary>
    public bool IsSuspended { get; set; } = false;

    /// <summary>
    /// UTC timestamp when the tenant was suspended.
    /// </summary>
    public DateTime? SuspendedUtc { get; set; }

    /// <summary>
    /// Admin username who performed the suspension.
    /// </summary>
    [MaxLength(200)]
    public string? SuspendedBy { get; set; }

    /// <summary>
    /// Reason provided by super-admin for suspending the tenant.
    /// </summary>
    [MaxLength(500)]
    public string? SuspensionReason { get; set; }

    /// <summary>
    /// Soft delete flag: marks the organization as deactivated while safely preserving database.
    /// </summary>
    public bool IsDeleted { get; set; } = false;

    /// <summary>
    /// UTC timestamp when the tenant was soft-deleted.
    /// </summary>
    public DateTime? DeletedUtc { get; set; }

    /// <summary>
    /// Admin username who performed the soft delete.
    /// </summary>
    [MaxLength(200)]
    public string? DeletedBy { get; set; }

    /// <summary>
    /// Reason provided for deactivating/soft-deleting the tenant.
    /// </summary>
    [MaxLength(500)]
    public string? DeletionReason { get; set; }

    /// <summary>
    /// Indicates whether this tenant uses custom negotiated per-feature pricing (true)
    /// or inherits the general Master Catalog pricing (false).
    /// </summary>
    public bool UseCustomPricing { get; set; } = false;

    /// <summary>
    /// Indicates whether this tenant uses custom per-feature availability overrides (true)
    /// or inherits the general Master Catalog Available for Use / Coming Soon status (false).
    /// </summary>
    public bool UseCustomAvailability { get; set; } = false;

    /// <summary>
    /// Default billing and display currency ISO 4217 code for this tenant organization (e.g. "USD", "NGN", "GBP", "EUR").
    /// Defaults to "USD".
    /// </summary>
    [MaxLength(10)]
    public string DefaultCurrencyCode { get; set; } = "USD";

    /// <summary>
    /// Indicates whether this tenant is on an All-Inclusive Flat-Rate Master Plan (e.g., $400/year).
    /// When true and active, all published capabilities are unlocked and included without individual feature charges.
    /// </summary>
    public bool HasFlatRatePlan { get; set; } = false;

    /// <summary>
    /// The recurring flat-rate amount charged for this tenant's master subscription in USD (or tenant default currency).
    /// </summary>
    [Column(TypeName = "decimal(18,2)")]
    public decimal? FlatRatePrice { get; set; }

    /// <summary>
    /// Cadence/frequency of the flat-rate master plan (Monthly = 1, Quarterly = 2, Yearly = 3).
    /// Defaults to Yearly.
    /// </summary>
    public SubscriptionBillingDuration FlatRateCadence { get; set; } = SubscriptionBillingDuration.Yearly;

    /// <summary>
    /// UTC timestamp when the tenant's flat-rate master plan expires / renews.
    /// </summary>
    public DateTime? FlatRateExpiresAtUtc { get; set; }

    /// <summary>
    /// Indicates whether the flat-rate master plan automatically renews on the expiration date.
    /// </summary>
    public bool FlatRateAutoRenew { get; set; } = true;

    /// <summary>
    /// Human-readable label or package name for the flat-rate plan (e.g., "All-Access Enterprise Bundle", "Annual Unlimited Suite").
    /// </summary>
    [MaxLength(150)]
    public string? FlatRatePlanName { get; set; }

    /// <summary>
    /// Maximum allowed file storage quota in megabytes (MB) for this tenant's website and CMS assets.
    /// Defaults to 500 MB. Can be adjusted on a per-tenant basis by Super Admin from Central.
    /// </summary>
    public int MaxStorageQuotaMb { get; set; } = 500;

    /// <summary>
    /// Maximum allowed single image file upload size in megabytes (MB) for this tenant (CMS &amp; Store media).
    /// Defaults to 10 MB. Configurable per tenant from Ozikol Central.
    /// </summary>
    public int MaxImageFileSizeMb { get; set; } = 10;

    /// <summary>
    /// Maximum allowed single video file upload size in megabytes (MB) for this tenant (Store &amp; media uploads).
    /// Defaults to 50 MB. Configurable per tenant from Ozikol Central.
    /// </summary>
    public int MaxVideoFileSizeMb { get; set; } = 50;

    /// <summary>
    /// Indicates whether this tenant has connected their own Bring-Your-Own-Storage (BYOS) credentials
    /// instead of consuming Ozikol Central's platform cloud storage (Cloudflare R2 / Central Cloudinary).
    /// </summary>
    public bool UsesCustomStorage { get; set; } = false;

    /// <summary>
    /// Name of the tenant's active BYOS storage provider when <see cref="UsesCustomStorage"/> is true (e.g. "Cloudinary", "S3", "CloudflareR2").
    /// </summary>
    [MaxLength(50)]
    public string? CustomStorageProvider { get; set; }

    /// <summary>
    /// Non-secret identifier of the tenant's custom storage destination (e.g. Cloudinary Cloud Name or bucket name) for Central visibility.
    /// </summary>
    [MaxLength(150)]
    public string? CustomStorageLabel { get; set; }

    /// <summary>
    /// Total cumulative size in bytes of uploaded files tracked for this tenant across CMS, Brand, and Store media.
    /// Synchronized from tenant <c>CmsMediaFiles</c> on upload, delete, and Central inspection.
    /// </summary>
    public long StorageUsedBytes { get; set; } = 0;

    /// <summary>
    /// Singular display label for internal organization users (e.g. "Staff", "Member", "Employee", "Student").
    /// Governed centrally per tenant in Ozikol Central. Defaults to "User".
    /// </summary>
    [MaxLength(50)]
    public string InternalUserTermSingular { get; set; } = "User";

    /// <summary>
    /// Plural display label for internal organization users (e.g. "Staff", "Members", "Employees", "Students").
    /// Stored explicitly so irregular plurals such as "Staff" never render incorrectly. Defaults to "Users".
    /// </summary>
    [MaxLength(50)]
    public string InternalUserTermPlural { get; set; } = "Users";

    /// <summary>
    /// Singular display label for external storefront buyers when Store is enabled (e.g. "Customer", "Client", "Guest").
    /// Defaults to "Customer".
    /// </summary>
    [MaxLength(50)]
    public string CustomerTermSingular { get; set; } = "Customer";

    /// <summary>
    /// Plural display label for external storefront buyers when Store is enabled (e.g. "Customers", "Clients", "Guests").
    /// Defaults to "Customers".
    /// </summary>
    [MaxLength(50)]
    public string CustomerTermPlural { get; set; } = "Customers";

    public ICollection<MasterTenantFeatureSubscription> FeatureSubscriptions { get; set; } = new List<MasterTenantFeatureSubscription>();
}
