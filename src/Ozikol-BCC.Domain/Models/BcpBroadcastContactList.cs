using System.ComponentModel.DataAnnotations;

namespace Ozikol_BCC.Domain.Models;

/// <summary>
/// Standalone Broadcast contact list (can be populated manually, via CSV, or synced from Store/Workforce).
/// </summary>
public class BcpBroadcastContactList
{
    public Guid Id { get; set; } = Guid.NewGuid();

    [Required, MaxLength(120)]
    public string Name { get; set; } = string.Empty;

    [MaxLength(400)]
    public string? Description { get; set; }

    /// <summary>"Manual", "Csv", "StoreCustomers", "WorkforceStaff", "UserDirectory"</summary>
    [MaxLength(40)]
    public string SourceType { get; set; } = "Manual";

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;

    public List<BcpBroadcastContact> Contacts { get; set; } = new();
}

/// <summary>
/// Individual subscriber/recipient inside a Broadcast contact list with per-channel opt-out flags.
/// </summary>
public class BcpBroadcastContact
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid ContactListId { get; set; }
    public BcpBroadcastContactList? ContactList { get; set; }

    [MaxLength(150)]
    public string? FullName { get; set; }

    [MaxLength(255)]
    public string? Email { get; set; }

    [MaxLength(40)]
    public string? PhoneNumber { get; set; }

    [MaxLength(40)]
    public string? WhatsAppNumber { get; set; }

    [MaxLength(120)]
    public string? ExternalUserId { get; set; }

    [MaxLength(250)]
    public string? Tags { get; set; }

    /// <summary>"Manual", "Csv", "StoreCustomers", "WorkforceStaff", "UserDirectory"</summary>
    [MaxLength(40)]
    public string SourceModule { get; set; } = "Manual";

    public bool EmailOptOut { get; set; }
    public bool WhatsAppOptOut { get; set; }
    public bool PushOptOut { get; set; }

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}
