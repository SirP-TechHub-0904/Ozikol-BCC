using System;
using System.ComponentModel.DataAnnotations;

namespace Ozikol_BCC.Domain.Models
{
    /// <summary>
    /// Stores per-tenant plug-and-play Store payment gateway credentials and counter/manual payment preferences.
    /// Secret keys are encrypted at rest before persistence and masked on administrative reads.
    /// </summary>
    public class BcpTenantPaymentSetting
    {
        /// <summary>
        /// Unique identifier for the tenant payment settings record.
        /// </summary>
        [Key]
        public Guid Id { get; set; } = Guid.CreateVersion7();

        // ── Stripe (Cards, Apple Pay, Google Pay — UK / EU / Global) ─────────────
        /// <summary>
        /// Indicates whether Stripe online checkout is enabled for this Store.
        /// </summary>
        public bool StripeEnabled { get; set; } = false;

        /// <summary>
        /// Stripe publishable key (pk_test_... or pk_live_...) exposed safely to storefront clients.
        /// </summary>
        [StringLength(255)]
        public string? StripePublishableKey { get; set; }

        /// <summary>
        /// Stripe secret key (encrypted at rest).
        /// </summary>
        [StringLength(512)]
        public string? StripeSecretKey { get; set; }

        /// <summary>
        /// Stripe webhook signing secret (encrypted at rest).
        /// </summary>
        [StringLength(512)]
        public string? StripeWebhookSecret { get; set; }

        /// <summary>
        /// Stripe mode ("test" or "live").
        /// </summary>
        [StringLength(20)]
        public string StripeMode { get; set; } = "test";

        // ── PayPal ───────────────────────────────────────────────────────────────
        /// <summary>
        /// Indicates whether PayPal checkout is enabled for this Store.
        /// </summary>
        public bool PayPalEnabled { get; set; } = false;

        /// <summary>
        /// PayPal REST Client ID.
        /// </summary>
        [StringLength(255)]
        public string? PayPalClientId { get; set; }

        /// <summary>
        /// PayPal REST Client Secret (encrypted at rest).
        /// </summary>
        [StringLength(512)]
        public string? PayPalClientSecret { get; set; }

        /// <summary>
        /// PayPal environment ("sandbox" or "live").
        /// </summary>
        [StringLength(20)]
        public string PayPalEnvironment { get; set; } = "sandbox";

        // ── Paystack ─────────────────────────────────────────────────────────────
        /// <summary>
        /// Indicates whether Paystack checkout is enabled for this Store.
        /// </summary>
        public bool PaystackEnabled { get; set; } = false;

        /// <summary>
        /// Paystack public key exposed safely to storefront clients.
        /// </summary>
        [StringLength(255)]
        public string? PaystackPublicKey { get; set; }

        /// <summary>
        /// Paystack secret key (encrypted at rest).
        /// </summary>
        [StringLength(512)]
        public string? PaystackSecretKey { get; set; }

        // ── Flutterwave ──────────────────────────────────────────────────────────
        /// <summary>
        /// Indicates whether Flutterwave checkout is enabled for this Store.
        /// </summary>
        public bool FlutterwaveEnabled { get; set; } = false;

        /// <summary>
        /// Flutterwave public key exposed safely to storefront clients.
        /// </summary>
        [StringLength(255)]
        public string? FlutterwavePublicKey { get; set; }

        /// <summary>
        /// Flutterwave secret key (encrypted at rest).
        /// </summary>
        [StringLength(512)]
        public string? FlutterwaveSecretKey { get; set; }

        /// <summary>
        /// Flutterwave encryption key (encrypted at rest).
        /// </summary>
        [StringLength(512)]
        public string? FlutterwaveEncryptionKey { get; set; }

        // ── Counter / Manual Settlement (Click & Collect + Walk-In POS) ──────────
        /// <summary>
        /// Enables paying by Cash or Card machine at the counter on Click &amp; Collect and Counter POS sales.
        /// </summary>
        public bool EnablePayAtCounter { get; set; } = true;

        /// <summary>
        /// Enables Cash on Delivery so buyers can pay in cash when their delivered order arrives.
        /// </summary>
        public bool EnableCashOnDelivery { get; set; } = false;

        /// <summary>
        /// Enables manual bank transfer checkout instructions.
        /// </summary>
        public bool EnableBankTransfer { get; set; } = false;

        /// <summary>
        /// Bank transfer account details displayed to buyers when manual bank transfer is selected.
        /// </summary>
        [StringLength(1000)]
        public string? BankTransferInstructions { get; set; }

        /// <summary>
        /// UTC timestamp of the last update.
        /// </summary>
        public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
