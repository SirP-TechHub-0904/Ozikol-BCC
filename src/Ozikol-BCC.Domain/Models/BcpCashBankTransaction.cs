using System;
using System.ComponentModel.DataAnnotations;

namespace Ozikol_BCC.Domain.Models
{
    /// <summary>
    /// Tracks cash &amp; bank funding movements: Opening Float, Owner Capital Top-Ups, Customer Deposits,
    /// Cash-to-Bank Deposits, and Cash/Bank Withdrawals.
    /// </summary>
    public class BcpCashBankTransaction
    {
        /// <summary>Gets or sets the unique transaction ID.</summary>
        public Guid Id { get; set; } = Guid.CreateVersion7();

        /// <summary>Gets or sets the type (OpeningFloat, OwnerCapital, CustomerDeposit, CashToBankDeposit, Withdrawal).</summary>
        [Required]
        [StringLength(50)]
        public string TransactionType { get; set; } = "OwnerCapital";

        /// <summary>Gets or sets the affected account (<c>CashDrawer</c> or <c>Bank</c>).</summary>
        [Required]
        [StringLength(40)]
        public string Account { get; set; } = "CashDrawer";

        /// <summary>Gets or sets the flow direction (<c>In</c> or <c>Out</c>).</summary>
        [Required]
        [StringLength(10)]
        public string Direction { get; set; } = "In";

        /// <summary>Gets or sets the transaction amount.</summary>
        public decimal Amount { get; set; }

        /// <summary>Gets or sets an optional customer or contributor name.</summary>
        [StringLength(180)]
        public string? PartyName { get; set; }

        /// <summary>Gets or sets optional notes.</summary>
        [StringLength(500)]
        public string? Notes { get; set; }

        /// <summary>Gets or sets who recorded this transaction.</summary>
        [StringLength(150)]
        public string? RecordedBy { get; set; }

        /// <summary>Gets or sets the effective UTC transaction date.</summary>
        public DateTime TransactionDateUtc { get; set; } = DateTime.UtcNow;

        /// <summary>Gets or sets the UTC creation timestamp.</summary>
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
