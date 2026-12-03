using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;

namespace Ozikol_BCC.Domain.Models
{
    /// <summary>
    /// Represents a tenant Store promotional coupon supporting Order Items discounts,
    /// Delivery Fee discounts (including free delivery), and Overall Order discounts
    /// with usage caps, per-customer limits, and full redemption tracking.
    /// </summary>
    public class BcpStoreCoupon
    {
        /// <summary>Unique identifier for the store coupon.</summary>
        public Guid Id { get; set; } = Guid.CreateVersion7();

        /// <summary>Unique uppercase promotional code entered by customers at checkout (e.g. SAVE10, FREEDEL).</summary>
        [Required]
        [StringLength(60)]
        public string Code { get; set; } = string.Empty;

        /// <summary>Friendly internal/customer-facing promotion title (e.g. Weekend 15% Off).</summary>
        [Required]
        [StringLength(150)]
        public string Title { get; set; } = string.Empty;

        /// <summary>Optional notes or customer-visible description of the offer.</summary>
        [StringLength(500)]
        public string? Description { get; set; }

        /// <summary>
        /// Discount application scope: "OrderItems", "DeliveryFee", or "OverallOrder".
        /// </summary>
        [Required]
        [StringLength(30)]
        public string CouponScope { get; set; } = "OverallOrder";

        /// <summary>
        /// Discount calculation method: "Percentage" or "FixedAmount".
        /// </summary>
        [Required]
        [StringLength(20)]
        public string DiscountType { get; set; } = "Percentage";

        /// <summary>Discount value (percentage 0-100 or fixed amount in tenant currency).</summary>
        public decimal DiscountValue { get; set; }

        /// <summary>Optional maximum discount cap for percentage coupons (in tenant currency).</summary>
        public decimal? MaxDiscountCap { get; set; }

        /// <summary>Optional minimum basket subtotal required to redeem this coupon.</summary>
        public decimal? MinimumOrderAmount { get; set; }

        /// <summary>Optional global maximum number of redemptions allowed (null = unlimited).</summary>
        public int? MaxTotalUses { get; set; }

        /// <summary>Optional maximum redemptions allowed per customer email (null = unlimited).</summary>
        public int? MaxUsesPerCustomer { get; set; }

        /// <summary>Running count of completed order redemptions for this coupon.</summary>
        public int UsedCount { get; set; } = 0;

        /// <summary>Cumulative discount value granted across all completed orders (in tenant currency).</summary>
        public decimal TotalDiscountGranted { get; set; } = 0m;

        /// <summary>Optional UTC start timestamp when the coupon becomes valid.</summary>
        public DateTime? StartsAtUtc { get; set; }

        /// <summary>Optional UTC expiration timestamp after which the coupon can no longer be redeemed.</summary>
        public DateTime? ExpiresAtUtc { get; set; }

        /// <summary>Indicates whether the coupon is currently active and eligible for checkout.</summary>
        public bool IsActive { get; set; } = true;

        /// <summary>UTC timestamp when the coupon was created.</summary>
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

        /// <summary>UTC timestamp when the coupon was last modified.</summary>
        public DateTime? UpdatedAtUtc { get; set; }

        /// <summary>Navigation collection of individual consumption/redemption records.</summary>
        public ICollection<BcpStoreCouponRedemption> Redemptions { get; set; } = new List<BcpStoreCouponRedemption>();
    }
}
