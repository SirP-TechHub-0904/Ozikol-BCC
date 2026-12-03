using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace Ozikol_BCC.Domain.Models
{
    /// <summary>
    /// Persistent tenant database record tracking a unique Storefront visitor session per UTC day,
    /// including detected location, device/browser telemetry, acquisition source, cart snapshot,
    /// and conversion funnel progression (Visit -> Cart -> Checkout -> Completed Order).
    /// </summary>
    public class BcpStoreVisitorSession
    {
        /// <summary>Primary key.</summary>
        [Key]
        public Guid Id { get; set; } = Guid.CreateVersion7();

        /// <summary>Client browser session identifier.</summary>
        [Required]
        [MaxLength(80)]
        public string SessionId { get; set; } = string.Empty;

        /// <summary>UTC calendar date bucket (yyyy-MM-dd) for accurate date-range funnel aggregation.</summary>
        [Required]
        [MaxLength(10)]
        public string VisitDateUtc { get; set; } = string.Empty;

        /// <summary>Display label (authenticated buyer name or "Guest #XXXX").</summary>
        [Required]
        [MaxLength(160)]
        public string VisitorLabel { get; set; } = string.Empty;

        /// <summary>Indicates whether the visitor was authenticated during this session.</summary>
        public bool IsAuthenticated { get; set; }

        /// <summary>Most recent storefront route path visited.</summary>
        [Required]
        [MaxLength(240)]
        public string CurrentPath { get; set; } = "/store";

        /// <summary>Human-friendly title of the most recent page or product viewed.</summary>
        [Required]
        [MaxLength(160)]
        public string PageTitle { get; set; } = "Storefront";

        /// <summary>Latest funnel stage ("Browsing", "ViewingProduct", "InCart", or "Checkout").</summary>
        [Required]
        [MaxLength(32)]
        public string Stage { get; set; } = "Browsing";

        /// <summary>Detected city/region/country label from edge geo-headers or browser locale/timezone.</summary>
        [MaxLength(120)]
        public string LocationLabel { get; set; } = string.Empty;

        /// <summary>Two-letter ISO country code when detected.</summary>
        [MaxLength(8)]
        public string CountryCode { get; set; } = string.Empty;

        /// <summary>Browser IANA timezone identifier.</summary>
        [MaxLength(64)]
        public string TimeZone { get; set; } = string.Empty;

        /// <summary>Privacy-masked client IP address snippet.</summary>
        [MaxLength(64)]
        public string MaskedIp { get; set; } = string.Empty;

        /// <summary>Human-friendly browser and OS description parsed from User-Agent.</summary>
        [MaxLength(120)]
        public string DeviceSummary { get; set; } = string.Empty;

        /// <summary>Device classification ("Desktop", "Mobile", or "Tablet").</summary>
        [MaxLength(32)]
        public string DeviceType { get; set; } = "Desktop";

        /// <summary>Material Symbols icon name representing the device.</summary>
        [MaxLength(40)]
        public string DeviceIcon { get; set; } = "language";

        /// <summary>Acquisition source or external referrer domain.</summary>
        [MaxLength(80)]
        public string TrafficSource { get; set; } = "Direct";

        /// <summary>Current quantity of items in the shopper's cart.</summary>
        public int CartItemCount { get; set; }

        /// <summary>Current monetary value of items in the shopper's cart.</summary>
        [Column(TypeName = "decimal(18,2)")]
        public decimal CartValue { get; set; }

        /// <summary>Short comma-separated preview of items in the shopper's cart.</summary>
        [MaxLength(240)]
        public string CartSummary { get; set; } = string.Empty;

        /// <summary>True if the session added at least one item to cart.</summary>
        public bool ReachedCart { get; set; }

        /// <summary>True if the session navigated to /store/checkout.</summary>
        public bool ReachedCheckout { get; set; }

        /// <summary>Order number if this session completed a storefront order.</summary>
        [MaxLength(64)]
        public string? CompletedOrderNumber { get; set; }

        /// <summary>Total storefront page navigations recorded in this session.</summary>
        public int PageViewsCount { get; set; } = 1;

        /// <summary>JSON array of up to 4 recent page titles visited during this session.</summary>
        [MaxLength(600)]
        public string? RecentPagesJson { get; set; }

        /// <summary>UTC timestamp when the session first arrived.</summary>
        public DateTime FirstSeenUtc { get; set; } = DateTime.UtcNow;

        /// <summary>UTC timestamp of the most recent heartbeat from this session.</summary>
        public DateTime LastSeenUtc { get; set; } = DateTime.UtcNow;
    }
}
