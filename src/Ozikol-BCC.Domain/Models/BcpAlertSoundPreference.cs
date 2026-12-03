using System;
using System.ComponentModel.DataAnnotations;

namespace Ozikol_BCC.Domain.Models
{
    /// <summary>
    /// Stores per-event alert sound preferences for a tenant workspace
    /// (e.g. "StoreNewOrder", "StoreOrderCancelled", "WorkforceShiftAlert", "ChatNewMessage", "SupportNewTicket", "FormNewLead").
    /// References a central <c>MasterAlertTone</c> ID or falls back to the platform default / built-in chime.
    /// </summary>
    public class BcpAlertSoundPreference
    {
        /// <summary>Unique identifier for this preference row.</summary>
        public Guid Id { get; set; } = Guid.CreateVersion7();

        /// <summary>Canonical event key (unique per tenant, e.g. "StoreNewOrder").</summary>
        [Required]
        [StringLength(80)]
        public string EventKey { get; set; } = string.Empty;

        /// <summary>Optional ID of the selected <c>MasterAlertTone</c> from Ozikol Central (null = category default / built-in chime).</summary>
        public Guid? MasterAlertToneId { get; set; }

        /// <summary>Indicates whether audio alerts are enabled for this event.</summary>
        public bool IsEnabled { get; set; } = true;

        /// <summary>Ringing behavior: "Once" or "RepeatUntilAcknowledged".</summary>
        [Required]
        [StringLength(40)]
        public string RepeatMode { get; set; } = "RepeatUntilAcknowledged";

        /// <summary>Seconds between rings when <see cref="RepeatMode"/> is "RepeatUntilAcknowledged" (clamped 4-60s).</summary>
        public int RepeatIntervalSeconds { get; set; } = 8;

        /// <summary>Playback volume percentage (10-100).</summary>
        public int VolumePercent { get; set; } = 90;

        /// <summary>UTC timestamp when this preference was last updated.</summary>
        public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    }
}
