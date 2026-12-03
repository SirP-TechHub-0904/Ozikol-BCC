using System;
using System.ComponentModel.DataAnnotations;

namespace Ozikol.MasterDomain.Models
{
    /// <summary>
    /// Represents a platform-wide alert tone / ringtone uploaded in Ozikol Central (stored on Cloudflare R2)
    /// and shared across all tenants for Store Order alerts, Workforce shift alerts, Chat, Support, and Forms.
    /// </summary>
    public class MasterAlertTone
    {
        /// <summary>Unique identifier for the alert tone.</summary>
        public Guid Id { get; set; } = Guid.CreateVersion7();

        /// <summary>Display name of the tone (e.g. Kitchen Bell, Cash Register, Urgent Doorbell).</summary>
        [Required]
        [StringLength(120)]
        public string Name { get; set; } = string.Empty;

        /// <summary>Unique URL-friendly slug identifier.</summary>
        [Required]
        [StringLength(140)]
        public string Slug { get; set; } = string.Empty;

        /// <summary>Primary category: "Order", "Chat", "Shift", "Support", or "General".</summary>
        [Required]
        [StringLength(40)]
        public string Category { get; set; } = "Order";

        /// <summary>Optional short description of how this tone sounds.</summary>
        [StringLength(300)]
        public string? Description { get; set; }

        /// <summary>Public CDN URL of the audio file stored in Cloudflare R2.</summary>
        [Required]
        [StringLength(600)]
        public string FileUrl { get; set; } = string.Empty;

        /// <summary>Cloudflare R2 object key for deletion and management.</summary>
        [StringLength(300)]
        public string? StorageKey { get; set; }

        /// <summary>Verified MIME type (audio/mpeg, audio/wav, audio/ogg, audio/mp4).</summary>
        [StringLength(80)]
        public string ContentType { get; set; } = "audio/mpeg";

        /// <summary>File size in bytes.</summary>
        public long FileSizeBytes { get; set; }

        /// <summary>Optional duration in seconds.</summary>
        public int? DurationSeconds { get; set; }

        /// <summary>Indicates whether this tone is the platform default for its category.</summary>
        public bool IsDefaultForCategory { get; set; } = false;

        /// <summary>Indicates whether this tone is visible and selectable by tenants.</summary>
        public bool IsActive { get; set; } = true;

        /// <summary>Display sort order in tenant pickers.</summary>
        public int SortOrder { get; set; } = 0;

        /// <summary>UTC timestamp when the tone was uploaded.</summary>
        public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
