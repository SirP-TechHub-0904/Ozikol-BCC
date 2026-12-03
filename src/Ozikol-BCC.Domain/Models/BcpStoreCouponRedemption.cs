using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace Ozikol_BCC.Domain.Models
{
    /// <summary>
    /// Tracks every individual consumption / redemption of a <see cref="BcpStoreCoupon"/> on a store order.
    /// </summary>
    public class BcpStoreCouponRedemption
    {
        /// <summary>Unique identifier for this redemption log entry.</summary>
        public Guid Id { get; set; } = Guid.CreateVersion7();

        /// <summary>Foreign key referencing the redeemed <see cref="BcpStoreCoupon"/>.</summary>
        public Guid BcpStoreCouponId { get; set; }

        /// <summary>Navigation reference to the redeemed coupon.</summary>
        [ForeignKey("BcpStoreCouponId")]
        public BcpStoreCoupon? Coupon { get; set; }

        /// <summary>Optional foreign key referencing the <see cref="BcpProductOrder"/>.</summary>
        public Guid? BcpProductOrderId { get; set; }

        /// <summary>Order reference number on which the coupon was consumed.</summary>
        [StringLength(60)]
        public string OrderNumber { get; set; } = string.Empty;

        /// <summary>Snapshot of the coupon code used at checkout.</summary>
        [StringLength(60)]
        public string CouponCode { get; set; } = string.Empty;

        /// <summary>Snapshot of the coupon scope ("OrderItems", "DeliveryFee", or "OverallOrder").</summary>
        [StringLength(30)]
        public string CouponScope { get; set; } = "OverallOrder";

        /// <summary>Customer name recorded on the order.</summary>
        [StringLength(200)]
        public string CustomerName { get; set; } = string.Empty;

        /// <summary>Normalized customer email address used for per-customer usage limit enforcement.</summary>
        [StringLength(255)]
        public string CustomerEmail { get; set; } = string.Empty;

        /// <summary>Order items subtotal before discount.</summary>
        public decimal OrderSubtotal { get; set; }

        /// <summary>Delivery/shipping fee before discount.</summary>
        public decimal ShippingFee { get; set; }

        /// <summary>Exact monetary discount applied to this order.</summary>
        public decimal DiscountApplied { get; set; }

        /// <summary>UTC timestamp when the coupon was consumed.</summary>
        public DateTime RedeemedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
