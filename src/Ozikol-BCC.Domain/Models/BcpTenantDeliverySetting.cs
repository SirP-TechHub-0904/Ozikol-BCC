using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;
using static Ozikol_BCC.Domain.Enum.Enum;

namespace Ozikol_BCC.Domain.Models
{
    /// <summary>
    /// Stores universal per-tenant Storefront operating mode (Landing Page vs /store Page), Click &amp; Collect setup,
    /// In-House local delivery zones, pluggable third-party courier credentials (Stuart / Gophr), and global tax/refund settings.
    /// Designed to support any business vertical in any country using the tenant's configured operational currency.
    /// </summary>
    public class BcpTenantDeliverySetting
    {
        /// <summary>
        /// Unique identifier for the tenant store &amp; delivery settings record.
        /// </summary>
        [Key]
        public Guid Id { get; set; } = Guid.CreateVersion7();

        // ── Storefront Operating Mode & Hours ────────────────────────────────────
        /// <summary>
        /// Controls whether the public Storefront is active and accepting orders.
        /// </summary>
        public bool StorefrontEnabled { get; set; } = true;

        /// <summary>
        /// Operating mode: "page" (dedicated /store page alongside website pages) or "landing" (Storefront is default root '/').
        /// </summary>
        [StringLength(30)]
        public string StoreOperatingMode { get; set; } = "page";

        /// <summary>
        /// Bitmask flags specifying which product types this Store sells (e.g. Physical only, Services only, Physical &amp; Services, or All).
        /// </summary>
        public StoreSupportedProductTypes SupportedProductTypes { get; set; } = StoreSupportedProductTypes.Physical;

        /// <summary>
        /// When true, displays the optional Weight (Kg) field on Add/Edit Product forms (useful for parcel-shipping retail; off by default).
        /// </summary>
        public bool EnableProductWeight { get; set; } = false;

        /// <summary>
        /// When true, displays SKU and Barcode identifier fields on Add/Edit Product forms (useful for warehouse/barcode retail; off by default).
        /// </summary>
        public bool EnableProductSkuAndBarcode { get; set; } = false;

        /// <summary>
        /// Indicates whether the tenant administrator has completed the first-time Store mode prompt.
        /// </summary>
        public bool HasCompletedModeSetup { get; set; } = false;

        /// <summary>
        /// Display name of the Store shown on the storefront hero and navigation link (e.g. "Store", "Shop").
        /// </summary>
        [StringLength(120)]
        public string StoreDisplayName { get; set; } = "Store";

        /// <summary>
        /// Shows the Store navigation link in the public website top menu when running in "page" mode.
        /// </summary>
        public bool ShowInNavbar { get; set; } = true;

        /// <summary>
        /// Shows the Store navigation link in the public website footer.
        /// </summary>
        public bool ShowInFooter { get; set; } = true;

        /// <summary>
        /// Average order preparation or handling time in minutes (used for pickup ETA and courier arrival buffer).
        /// </summary>
        public int AveragePrepTimeMinutes { get; set; } = 15;

        /// <summary>
        /// Temporarily pauses incoming online orders during peak load or store closure.
        /// </summary>
        public bool TemporarilyPaused { get; set; } = false;

        /// <summary>
        /// Optional message shown to buyers when orders are temporarily paused.
        /// </summary>
        [StringLength(300)]
        public string? PauseNoticeMessage { get; set; }

        /// <summary>
        /// Serialized JSON schedule describing weekly operating hours.
        /// </summary>
        public string? OpeningHoursJson { get; set; }

        // ── Mode 1: Click & Collect (In-Store Pickup) ────────────────────────────
        /// <summary>
        /// Enables Click &amp; Collect / in-store pickup at checkout.
        /// </summary>
        public bool EnableClickAndCollect { get; set; } = true;

        /// <summary>
        /// Street address where buyers and couriers collect orders.
        /// </summary>
        [StringLength(250)]
        public string? PickupAddressLine1 { get; set; }

        /// <summary>
        /// City / Town of the store dispatch location.
        /// </summary>
        [StringLength(100)]
        public string? PickupCity { get; set; }

        /// <summary>
        /// Postal / ZIP code of the store dispatch location.
        /// </summary>
        [StringLength(25)]
        public string? PickupPostalCode { get; set; }

        /// <summary>
        /// Country of the store dispatch location.
        /// </summary>
        [StringLength(80)]
        public string? PickupCountry { get; set; }

        /// <summary>
        /// Store desk phone number provided to buyers and couriers.
        /// </summary>
        [StringLength(40)]
        public string? PickupContactPhone { get; set; }

        /// <summary>
        /// Collection instructions displayed on order confirmation.
        /// </summary>
        [StringLength(500)]
        public string? PickupInstructions { get; set; }

        /// <summary>
        /// Store dispatch latitude used for free distance-based delivery radius and fee calculation.
        /// </summary>
        public double? StoreLatitude { get; set; }

        /// <summary>
        /// Store dispatch longitude used for free distance-based delivery radius and fee calculation.
        /// </summary>
        public double? StoreLongitude { get; set; }

        /// <summary>
        /// Distance display and pricing unit ("km" or "mi").
        /// </summary>
        [StringLength(10)]
        public string DistanceUnit { get; set; } = "km";

        // ── Mode 2: Store Own Local Delivery (In-House Zones) ────────────────────
        /// <summary>
        /// Enables the tenant's own in-house local delivery service.
        /// </summary>
        public bool EnableInHouseDelivery { get; set; } = true;

        /// <summary>
        /// Comma-separated postal/ZIP prefixes or delivery zone names served by in-house delivery (blank = unrestricted).
        /// </summary>
        [StringLength(500)]
        public string? InHouseAllowedPostalCodes { get; set; }

        /// <summary>
        /// Base or flat delivery fee charged for in-house delivery (in tenant operational currency).
        /// </summary>
        [Column(TypeName = "decimal(18,2)")]
        public decimal InHouseFlatFee { get; set; } = 0m;

        /// <summary>
        /// Optional variable fee added per km or mile (according to <see cref="DistanceUnit"/>). When 0, <see cref="InHouseFlatFee"/> is a flat rate.
        /// </summary>
        [Column(TypeName = "decimal(18,2)")]
        public decimal InHousePerDistanceUnitFee { get; set; } = 0m;

        /// <summary>
        /// Optional maximum delivery radius in <see cref="DistanceUnit"/> from store coordinates (null = unlimited radius).
        /// </summary>
        [Column(TypeName = "decimal(10,2)")]
        public decimal? InHouseMaxDeliveryDistance { get; set; }

        /// <summary>
        /// Minimum order subtotal required for local delivery (0 = no minimum).
        /// </summary>
        [Column(TypeName = "decimal(18,2)")]
        public decimal InHouseMinOrderAmount { get; set; } = 0m;

        /// <summary>
        /// Optional order subtotal threshold above which delivery is free.
        /// </summary>
        [Column(TypeName = "decimal(18,2)")]
        public decimal? FreeDeliveryThreshold { get; set; }

        // ── Mode 3: Third-Party On-Demand Couriers (Stuart / Gophr) ──────────────
        /// <summary>
        /// Enables real-time third-party on-demand courier pricing and dispatch.
        /// </summary>
        public bool EnableThirdPartyDelivery { get; set; } = false;

        /// <summary>
        /// Active third-party courier provider: "None", "Stuart", or "Gophr".
        /// </summary>
        [StringLength(30)]
        public string ActiveCourierProvider { get; set; } = "None";

        /// <summary>
        /// Stuart API OAuth Client ID (encrypted at rest).
        /// </summary>
        [StringLength(255)]
        public string? StuartClientId { get; set; }

        /// <summary>
        /// Stuart API OAuth Client Secret (encrypted at rest).
        /// </summary>
        [StringLength(512)]
        public string? StuartClientSecret { get; set; }

        /// <summary>
        /// Stuart environment ("sandbox" or "production").
        /// </summary>
        [StringLength(20)]
        public string StuartEnvironment { get; set; } = "sandbox";

        /// <summary>
        /// Gophr API Key (encrypted at rest).
        /// </summary>
        [StringLength(512)]
        public string? GophrApiKey { get; set; }

        /// <summary>
        /// Gophr environment ("sandbox" or "production").
        /// </summary>
        [StringLength(20)]
        public string GophrEnvironment { get; set; } = "sandbox";

        /// <summary>
        /// Fee rule applied to real-time courier quotes: "PassThrough", "Subsidized", "FlatRate", or "Markup".
        /// </summary>
        [StringLength(30)]
        public string CourierFeeRule { get; set; } = "PassThrough";

        /// <summary>
        /// Customer-facing flat/subsidized delivery fee or markup amount depending on <see cref="CourierFeeRule"/>.
        /// </summary>
        [Column(TypeName = "decimal(18,2)")]
        public decimal CourierCustomerFeeAdjustment { get; set; } = 0m;

        /// <summary>
        /// When true, automatically dispatches a courier on order acceptance using AveragePrepTimeMinutes buffer;
        /// when false, staff click "Dispatch Courier" manually when the order is ready.
        /// </summary>
        public bool AutoDispatchCourier { get; set; } = false;

        // ── Universal Tax & Refund Policy (VAT / GST / Sales Tax) ────────────────
        /// <summary>
        /// Enables tax calculation and receipt breakdown (e.g. VAT, GST, or Sales Tax).
        /// </summary>
        public bool TaxEnabled { get; set; } = false;

        /// <summary>
        /// Configurable display label for tax lines on checkout and receipts (e.g. "VAT", "GST", "Sales Tax").
        /// </summary>
        [StringLength(30)]
        public string TaxLabel { get; set; } = "Tax";

        /// <summary>
        /// Optional tax registration number displayed on receipts.
        /// </summary>
        [StringLength(50)]
        public string? TaxRegistrationNumber { get; set; }

        /// <summary>
        /// Standard tax percentage rate (e.g. 20.00, 7.50, 8.25).
        /// </summary>
        [Column(TypeName = "decimal(5,2)")]
        public decimal DefaultTaxRatePercent { get; set; } = 0m;

        /// <summary>
        /// When true, listed catalog prices already include tax and receipts extract the tax portion;
        /// when false, tax is added on top at checkout.
        /// </summary>
        public bool PricesIncludeTax { get; set; } = true;

        /// <summary>
        /// Number of days buyers may request a return/refund (0 = non-refundable / store discretion).
        /// </summary>
        public int RefundWindowDays { get; set; } = 14;

        /// <summary>
        /// When true, Walk-In Counter POS displays a Cash Received and Change Given calculator for Cash at Counter sales.
        /// When false, Counter POS completes cash sales directly without prompting for tendered cash.
        /// </summary>
        public bool EnablePosCashChangeCalculator { get; set; } = true;

        /// <summary>
        /// Custom refund, return, and order policy notice displayed at checkout and on receipts.
        /// </summary>
        [StringLength(1500)]
        public string? RefundPolicyText { get; set; }

        // ── Business Category & Product Expiry Alerts ─────────────────────────────
        /// <summary>
        /// Business vertical category (e.g. "GeneralRetail", "SupermarketGrocery", "PharmacyHealthcare", "FoodRestaurant", "CosmeticsBeauty", "FashionApparel", "Electronics", "DigitalSoftware", "Services").
        /// </summary>
        [StringLength(60)]
        public string StoreBusinessCategory { get; set; } = "GeneralRetail";

        /// <summary>
        /// Enables optional product Expiry Date tracking on Create/Edit Product and Products List.
        /// </summary>
        public bool EnableProductExpiryDate { get; set; } = false;

        /// <summary>
        /// Number of months before a product's ExpiryDate to trigger admin alerts (0 = disabled).
        /// </summary>
        public int ExpiryAlertMonthsBefore { get; set; } = 1;

        public bool ExpiryAlertEmail { get; set; } = true;
        public bool ExpiryAlertPush { get; set; } = true;
        public bool ExpiryAlertInApp { get; set; } = true;

        /// <summary>
        /// UTC timestamp of the last update.
        /// </summary>
        public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
