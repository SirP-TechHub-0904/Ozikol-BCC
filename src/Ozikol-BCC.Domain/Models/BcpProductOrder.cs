using System;
using System.Collections.Generic;
using System.ComponentModel.DataAnnotations;
using static Ozikol_BCC.Domain.Enum.Enum;

namespace Ozikol_BCC.Domain.Models
{
    public class BcpProductOrder
    {
        public Guid Id { get; set; } = Guid.CreateVersion7();

        [Required]
        [StringLength(50)]
        public string OrderNumber { get; set; } = string.Empty;

        public string? CustomerUserId { get; set; }
        public Profile? CustomerUser { get; set; }

        [Required]
        [StringLength(200)]
        public string CustomerName { get; set; } = string.Empty;

        [Required]
        [StringLength(255)]
        public string CustomerEmail { get; set; } = string.Empty;

        [StringLength(50)]
        public string? CustomerPhone { get; set; }

        // Shipping & Delivery Details
        public string? ShippingAddressLine1 { get; set; }
        public string? ShippingAddressLine2 { get; set; }
        public string? ShippingCity { get; set; }
        public string? ShippingState { get; set; }
        public string? ShippingCountry { get; set; }
        public string? ShippingPostalCode { get; set; }

        // Financials
        public decimal Subtotal { get; set; }
        public decimal DiscountAmount { get; set; } = 0;

        /// <summary>Optional ID of the <see cref="BcpStoreCoupon"/> redeemed on this order.</summary>
        public Guid? CouponId { get; set; }

        /// <summary>Optional snapshot of the promotional coupon code applied at checkout.</summary>
        [StringLength(60)]
        public string? CouponCode { get; set; }

        /// <summary>Optional snapshot of the coupon scope ("OrderItems", "DeliveryFee", or "OverallOrder").</summary>
        [StringLength(30)]
        public string? CouponScope { get; set; }

        public decimal ShippingFee { get; set; } = 0;
        public decimal TaxAmount { get; set; } = 0;
        public decimal TotalAmount { get; set; }
        public string Currency { get; set; } = string.Empty;

        // Payment & Status
        public string? PaymentMethod { get; set; } = "Manual";
        public string? PaymentReference { get; set; }
        public PaymentStatus PaymentStatus { get; set; } = PaymentStatus.Pending;
        public ProductOrderStatus OrderStatus { get; set; } = ProductOrderStatus.Pending;

        // Fulfillment & Tracking
        public string? TrackingNumber { get; set; }
        public string? CourierName { get; set; }
        public string? AdminNotes { get; set; }

        // Universal Store Channel, Pickup, Delivery & Refund Extensions (Additive)
        /// <summary>
        /// Originating sales channel: "Online" or "CounterPOS".
        /// </summary>
        [StringLength(30)]
        public string OrderChannel { get; set; } = "Online";

        /// <summary>Optional ID of the <see cref="BcpPosSession"/> in which this Counter POS order was processed.</summary>
        public Guid? PosSessionId { get; set; }

        /// <summary>AspNetUsers ID of the cashier/staff member who processed this Counter POS order.</summary>
        [StringLength(450)]
        public string? CashierUserId { get; set; }

        /// <summary>Full display name of the cashier/staff member who processed this Counter POS order.</summary>
        [StringLength(200)]
        public string? CashierName { get; set; }

        /// <summary>
        /// Selected fulfillment method: "ClickAndCollect", "LocalDelivery", "ThirdPartyCourier", or "StandardShipping".
        /// </summary>
        [StringLength(40)]
        public string FulfillmentType { get; set; } = "ClickAndCollect";

        /// <summary>
        /// Short counter pickup reference code (e.g. "A42").
        /// </summary>
        [StringLength(16)]
        public string? PickupCode { get; set; }

        /// <summary>
        /// Optional scheduled pickup or delivery slot timestamp in UTC (null = ASAP).
        /// </summary>
        public DateTime? ScheduledForUtc { get; set; }

        /// <summary>
        /// Optional customer-provided order note (delivery instructions, gift note, or special preparation requests).
        /// </summary>
        [StringLength(500)]
        public string? CustomerOrderNotes { get; set; }

        /// <summary>
        /// Courier provider assigned to this delivery (e.g. "Stuart", "Gophr", "InHouse").
        /// </summary>
        [StringLength(30)]
        public string? CourierProvider { get; set; }

        /// <summary>
        /// External job identifier returned by Stuart or Gophr upon dispatch.
        /// </summary>
        [StringLength(120)]
        public string? ExternalCourierJobId { get; set; }

        /// <summary>
        /// Live GPS tracking URL returned by the courier API for customer tracking.
        /// </summary>
        [StringLength(500)]
        public string? CourierTrackingUrl { get; set; }

        /// <summary>
        /// Current real-time courier status (e.g. "Searching", "PickingUp", "Delivering", "Delivered").
        /// </summary>
        [StringLength(50)]
        public string? CourierStatus { get; set; }

        /// <summary>
        /// Raw courier fee quoted by Stuart/Gophr before tenant subsidy or free-delivery threshold adjustments.
        /// </summary>
        public decimal? CourierQuotedFee { get; set; }

        /// <summary>
        /// Payment gateway provider used ("Stripe", "PayPal", "Paystack", "Flutterwave", "CashAtCounter", "CardAtCounter", "CashOnDelivery", "BankTransfer").
        /// </summary>
        [StringLength(40)]
        public string? PaymentProvider { get; set; }

        /// <summary>
        /// External gateway payment intent / capture identifier used for automated 1-click refunds.
        /// </summary>
        [StringLength(200)]
        public string? ExternalPaymentIntentId { get; set; }

        /// <summary>
        /// Total amount refunded to the customer (in order currency).
        /// </summary>
        public decimal RefundedAmount { get; set; } = 0m;

        /// <summary>
        /// Reason logged when a refund is requested or processed.
        /// </summary>
        [StringLength(500)]
        public string? RefundReason { get; set; }

        /// <summary>
        /// UTC timestamp when a refund was completed.
        /// </summary>
        public DateTime? RefundedAtUtc { get; set; }

        /// <summary>
        /// External refund transaction identifier returned by the payment gateway.
        /// </summary>
        [StringLength(200)]
        public string? ExternalRefundId { get; set; }

        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
        public DateTime? PaidAtUtc { get; set; }
        public DateTime? FulfilledAtUtc { get; set; }

        public ICollection<BcpProductOrderItem> Items { get; set; } = new List<BcpProductOrderItem>();
    }
}
