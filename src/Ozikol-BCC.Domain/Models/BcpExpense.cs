using System;
using System.ComponentModel.DataAnnotations;

namespace Ozikol_BCC.Domain.Models
{
    /// <summary>
    /// Represents a One-Time or Recurring business operating expense linked to a category and funding account.
    /// </summary>
    public class BcpExpense
    {
        /// <summary>Gets or sets the unique expense ID.</summary>
        public Guid Id { get; set; } = Guid.CreateVersion7();

        /// <summary>Gets or sets the optional expense category ID.</summary>
        public Guid? BcpExpenseCategoryId { get; set; }

        /// <summary>Gets or sets the category name snapshot.</summary>
        [Required]
        [StringLength(120)]
        public string CategoryName { get; set; } = "General";

        /// <summary>Gets or sets the expense title or description.</summary>
        [Required]
        [StringLength(220)]
        public string Title { get; set; } = string.Empty;

        /// <summary>Gets or sets the monetary expense amount.</summary>
        public decimal Amount { get; set; }

        /// <summary>Gets or sets the expense schedule type (<c>OneTime</c> or <c>Recurring</c>).</summary>
        [Required]
        [StringLength(30)]
        public string ExpenseType { get; set; } = "OneTime";

        /// <summary>Gets or sets the recurrence frequency (<c>None</c>, <c>Daily</c>, <c>Weekly</c>, <c>Monthly</c>, or <c>Yearly</c>).</summary>
        [Required]
        [StringLength(30)]
        public string RecurrenceInterval { get; set; } = "None";

        /// <summary>Gets or sets the next due UTC date for recurring expenses.</summary>
        public DateTime? NextDueUtc { get; set; }

        /// <summary>Gets or sets the funding source (<c>CashDrawer</c>, <c>Bank</c>, or <c>OwnerPocket</c>).</summary>
        [Required]
        [StringLength(40)]
        public string PaidFrom { get; set; } = "CashDrawer";

        /// <summary>Gets or sets the optional vendor or payee name.</summary>
        [StringLength(180)]
        public string? VendorOrPayee { get; set; }

        /// <summary>Gets or sets optional expense notes.</summary>
        [StringLength(500)]
        public string? Notes { get; set; }

        /// <summary>Gets or sets the effective UTC date of the expense.</summary>
        public DateTime ExpenseDateUtc { get; set; } = DateTime.UtcNow;

        /// <summary>Gets or sets who recorded this expense.</summary>
        [StringLength(150)]
        public string? RecordedBy { get; set; }

        /// <summary>Gets or sets the UTC creation timestamp.</summary>
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
