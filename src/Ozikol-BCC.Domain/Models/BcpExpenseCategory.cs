using System;
using System.ComponentModel.DataAnnotations;

namespace Ozikol_BCC.Domain.Models
{
    /// <summary>
    /// Business expenditure category (e.g. Rent &amp; Utilities, Stock Purchases, Staff Wages, Packaging).
    /// </summary>
    public class BcpExpenseCategory
    {
        /// <summary>Gets or sets the unique expense category ID.</summary>
        public Guid Id { get; set; } = Guid.CreateVersion7();

        /// <summary>Gets or sets the category display name.</summary>
        [Required]
        [StringLength(120)]
        public string Name { get; set; } = string.Empty;

        /// <summary>Gets or sets an optional category description.</summary>
        [StringLength(300)]
        public string? Description { get; set; }

        /// <summary>Gets or sets whether this category is active.</summary>
        public bool IsActive { get; set; } = true;

        /// <summary>Gets or sets the UTC creation timestamp.</summary>
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
