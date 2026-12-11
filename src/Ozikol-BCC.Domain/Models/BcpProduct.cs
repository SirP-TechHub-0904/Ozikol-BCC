using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using static Ozikol_BCC.Domain.Enum.Enum;

namespace Ozikol_BCC.Domain.Models
{
    public class BcpProduct
    {
        public Guid Id { get; set; } = Guid.CreateVersion7();

        [Required]
        [StringLength(250)]
        public string Title { get; set; } = string.Empty;

        [StringLength(300)]
        public string? Slug { get; set; }


        [StringLength(1000)]
        public string? ShortDescription { get; set; }

        public string? FullDescription { get; set; } // Rich Text WYSIWYG HTML

        public ProductType Type { get; set; } = ProductType.Physical;
        public ProductPublishStatus PublishStatus { get; set; } = ProductPublishStatus.Draft;

        // Pricing & Inventory
        public decimal Price { get; set; }
        /// <summary>Buying / wholesale cost price per selling unit used for COGS and net profit calculation.</summary>
        public decimal CostPrice { get; set; } = 0m;
        public decimal? CompareAtPrice { get; set; } // Strikethrough price
        public string Currency { get; set; } = string.Empty;
        [StringLength(120)]
        public string? Sku { get; set; }
        [StringLength(120)]
        public string? Barcode { get; set; }
        /// <summary>Indexed display sort order (1, 2, 3...) for scalable storefront &amp; admin ordering.</summary>
        public int SortOrder { get; set; } = 0;

        // Media Gallery
        public string? CoverImageUrl { get; set; }
        public string? CoverImageKey { get; set; }
        public string? GalleryImagesJson { get; set; } // JSON array of image URLs
        public string? DemoVideoUrl { get; set; }

        // Scheduling & Automated Release
        public bool IsScheduled { get; set; }
        public DateTime? ScheduledReleaseUtc { get; set; }
        public DateTime? PublishedAtUtc { get; set; }

        // Archetype 1: Software / Digital Download
        public string? DownloadFileUrl { get; set; }
        public string? VersionTag { get; set; }
        public string? FileSize { get; set; }
        public bool RequiresLicenseKey { get; set; }
        public string? LicenseKeyPattern { get; set; }

        // Archetype 2: Professional Service & Consultation
        public int? DeliveryTimeframeDays { get; set; }
        public bool RequiresBookingSchedule { get; set; }
        public int? ConsultationDurationMinutes { get; set; }
        public string? DeliverablesSummary { get; set; }

        // Archetype 3: Physical Products & Logistics
        public bool TrackInventory { get; set; } = true;
        public int StockQuantity { get; set; } = 0;
        public int LowStockThreshold { get; set; } = 5;
        public decimal? WeightKg { get; set; }
        public bool RequiresShipping { get; set; } = true;

        // Archetype 4: Subscriptions & Recurring Access
        public SubscriptionBillingInterval? BillingInterval { get; set; }
        public int? TrialPeriodDays { get; set; }
        public bool AutoRenew { get; set; } = true;

        // Organization & Category Taxonomy
        public Guid? BcpProductCategoryId { get; set; }

        [System.ComponentModel.DataAnnotations.Schema.ForeignKey("BcpProductCategoryId")]
        public BcpProductCategory? Category { get; set; }


        public string? Tags { get; set; }
        public bool IsFeatured { get; set; }
        public string? MetaTitle { get; set; }
        public string? MetaDescription { get; set; }

        // Universal Store Tax, Variants, Attributes & Fulfillment Channel Extensions (Additive)
        /// <summary>
        /// Universal tax classification: "Standard", "ZeroRated", or "Exempt" (supports VAT, GST, or Sales Tax globally).
        /// </summary>
        [StringLength(30)]
        public string TaxCategory { get; set; } = "Standard";

        /// <summary>
        /// Optional JSON array of structured product attributes, badges, or compliance disclosures
        /// (e.g. fabric/care, specs, dietary tags, or allergen disclosures depending on business vertical).
        /// </summary>
        public string? ProductAttributesJson { get; set; }

        /// <summary>
        /// Optional JSON array of customizable product variants or add-on options (e.g. Size, Color, Extras).
        /// </summary>
        public string? ProductOptionsJson { get; set; }

        /// <summary>
        /// Optional JSON array of manually curated related / cross-sell product IDs (Guid strings).
        /// When empty or null, the storefront automatically recommends published products from the same category.
        /// </summary>
        public string? RelatedProductIdsJson { get; set; }

        /// <summary>
        /// Indicates whether this item is eligible for local or courier delivery.
        /// </summary>
        public bool AvailableForDelivery { get; set; } = true;

        /// <summary>
        /// Indicates whether this item is eligible for Click &amp; Collect / in-store pickup.
        /// </summary>
        public bool AvailableForPickup { get; set; } = true;

        /// <summary>
        /// Indicates whether this item appears on the Walk-In Counter POS quick-sale screen.
        /// </summary>
        public bool AvailableForPos { get; set; } = true;

        /// <summary>
        /// Optional product expiration date (used by perishable/expiry-tracked business categories).
        /// </summary>
        public DateTime? ExpiryDate { get; set; }

        /// <summary>
        /// Tracks when an expiry warning alert was last dispatched for this product.
        /// </summary>
        public DateTime? ExpiryAlertSentAtUtc { get; set; }

        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
        public DateTime? UpdatedAtUtc { get; set; }

        public ICollection<BcpProductOrderItem> OrderItems { get; set; } = new List<BcpProductOrderItem>();
    }
}
