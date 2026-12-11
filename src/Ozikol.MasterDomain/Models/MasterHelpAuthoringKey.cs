using System;
using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace Ozikol.MasterDomain.Models
{
    /// <summary>
    /// Stores hashed API security codes generated in Ozikol Central for authenticating
    /// external/automated updates to <see cref="MasterPageHelp"/> records.
    /// </summary>
    [Table("MasterHelpAuthoringKeys")]
    public class MasterHelpAuthoringKey
    {
        [Key]
        public Guid Id { get; set; } = Guid.NewGuid();

        [Required]
        [MaxLength(120)]
        public string Label { get; set; } = "Live Docs Sync";

        [Required]
        [MaxLength(24)]
        public string KeyPrefix { get; set; } = string.Empty;

        [Required]
        [MaxLength(128)]
        public string KeyHash { get; set; } = string.Empty;

        public bool IsActive { get; set; } = true;

        public DateTime? ExpiresAtUtc { get; set; }

        public DateTime? LastUsedAtUtc { get; set; }

        [MaxLength(150)]
        public string? CreatedBy { get; set; }

        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
