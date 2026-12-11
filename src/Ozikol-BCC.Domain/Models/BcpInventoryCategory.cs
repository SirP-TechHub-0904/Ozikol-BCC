using System;
using System.ComponentModel.DataAnnotations;

namespace Ozikol_BCC.Domain.Models
{
    /// <summary>
    /// Internal inventory/supply category for grouping market purchases (e.g., Bakery &amp; Bread, Meat &amp; Poultry, Packaging, Beverages).
    /// Separate from storefront product categories.
    /// </summary>
    public class BcpInventoryCategory
    {
        /// <summary>Gets or sets the unique inventory category identifier.</summary>
        public Guid Id { get; set; } = Guid.CreateVersion7();

        /// <summary>Gets or sets the category name.</summary>
        [Required]
        [StringLength(120)]
        public string Name { get; set; } = string.Empty;

        /// <summary>Gets or sets an optional short description of supplies in this category.</summary>
        [StringLength(300)]
        public string? Description { get; set; }

        /// <summary>Gets or sets whether this inventory category is active.</summary>
        public bool IsActive { get; set; } = true;

        /// <summary>Gets or sets the UTC creation timestamp.</summary>
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
