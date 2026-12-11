using System;
using System.ComponentModel.DataAnnotations;

namespace Ozikol_BCC.Domain.Models
{
    /// <summary>
    /// Immutable inventory stock movement ledger entry tracking order sales, restock purchases,
    /// in-house usage, spoilage, refunds, and manual adjustments.
    /// </summary>
    public class BcpInventoryMovement
    {
        /// <summary>Gets or sets the unique movement identifier.</summary>
        public Guid Id { get; set; } = Guid.CreateVersion7();

        /// <summary>Gets or sets the optional product identifier (null for general market/supply purchases).</summary>
        public Guid? BcpProductId { get; set; }

        /// <summary>Gets or sets the optional inventory category identifier.</summary>
        public Guid? BcpInventoryCategoryId { get; set; }

        /// <summary>Gets or sets the inventory category name snapshot at the time of purchase.</summary>
        [StringLength(120)]
        public string? CategoryName { get; set; }

        /// <summary>Gets or sets the unique readable inventory reference ID (e.g. INV-20261208-0001).</summary>
        [StringLength(40)]
        public string? ReferenceCode { get; set; }

        /// <summary>Gets or sets the unit or pack format bought (e.g. Carton, Bag (kg), Pack, Litre, Kg, Crate, Piece).</summary>
        [StringLength(40)]
        public string? UnitOfMeasure { get; set; }

        /// <summary>Gets or sets the product title snapshot at the time of movement.</summary>
        [Required]
        [StringLength(250)]
        public string ProductTitle { get; set; } = string.Empty;

        /// <summary>Gets or sets the movement type (OrderSale, PosSale, RefundRestock, RestockPurchase, InHouseUsage, Spoilage, Adjustment).</summary>
        [Required]
        [StringLength(50)]
        public string MovementType { get; set; } = "Adjustment";

        /// <summary>Gets or sets the signed stock quantity change (+ for stock in, - for stock out).</summary>
        public int QuantityDelta { get; set; }

        /// <summary>Gets or sets the resulting product stock quantity after this movement.</summary>
        public int StockAfter { get; set; }

        /// <summary>Gets or sets the unit buying/cost price at the time of movement.</summary>
        public decimal UnitCostPrice { get; set; }

        /// <summary>Gets or sets the total cost value (<c>Abs(QuantityDelta) * UnitCostPrice</c>).</summary>
        public decimal TotalCost { get; set; }

        /// <summary>Gets or sets the optional funding source for restock purchases (CashDrawer, Bank, OwnerCapital).</summary>
        [StringLength(40)]
        public string? FundingSource { get; set; }

        /// <summary>Gets or sets the optional linked store order ID.</summary>
        public Guid? ReferenceOrderId { get; set; }

        /// <summary>Gets or sets the optional linked store order number.</summary>
        [StringLength(60)]
        public string? ReferenceOrderNumber { get; set; }

        /// <summary>Gets or sets optional notes, supplier info, or usage reason.</summary>
        [StringLength(500)]
        public string? Notes { get; set; }

        /// <summary>Gets or sets an optional uploaded invoice/receipt image URL.</summary>
        [StringLength(800)]
        public string? InvoiceImageUrl { get; set; }

        /// <summary>Gets or sets the staff member or system actor that recorded this movement.</summary>
        [StringLength(150)]
        public string? RecordedBy { get; set; }

        /// <summary>Gets or sets the staff member or admin who last edited this entry.</summary>
        [StringLength(150)]
        public string? LastEditedBy { get; set; }

        /// <summary>Gets or sets the UTC timestamp when this entry was last edited.</summary>
        public DateTime? LastEditedAtUtc { get; set; }

        /// <summary>Gets or sets the JSON audit log array of creation and all subsequent edits.</summary>
        public string? EditHistoryJson { get; set; }

        /// <summary>Gets or sets the UTC timestamp when the item was bought or moved.</summary>
        public DateTime PurchasedAtUtc { get; set; } = DateTime.UtcNow;

        /// <summary>Gets or sets the UTC timestamp of this stock movement.</summary>
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
