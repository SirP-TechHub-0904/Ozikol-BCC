using System.ComponentModel.DataAnnotations;

namespace Ozikol_BCC.Domain.Models;

/// <summary>
/// Represents a single-channel or multi-channel Broadcast campaign/dispatch.
/// </summary>
public class BcpBroadcastCampaign
{
    public Guid Id { get; set; } = Guid.NewGuid();

    /// <summary>"Email", "SMS", "WhatsApp", "Push", "InApp"</summary>
    [Required, MaxLength(30)]
    public string Channel { get; set; } = "Email";

    [MaxLength(200)]
    public string Title { get; set; } = string.Empty;

    [MaxLength(300)]
    public string? Subject { get; set; }

    public string Body { get; set; } = string.Empty;

    [MaxLength(150)]
    public string? TemplateName { get; set; }

    [MaxLength(2000)]
    public string? MetadataJson { get; set; }

    public Guid? ContactListId { get; set; }

    [MaxLength(150)]
    public string? TargetLabel { get; set; }

    /// <summary>"Draft", "Queued", "Sending", "Completed", "Partial", "Failed"</summary>
    [MaxLength(30)]
    public string Status { get; set; } = "Completed";

    public int TotalRecipients { get; set; }
    public int SentCount { get; set; }
    public int FailedCount { get; set; }
    public int UnitsConsumed { get; set; }

    [MaxLength(200)]
    public string? CreatedByEmail { get; set; }

    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? SentAtUtc { get; set; }

    public List<BcpBroadcastLog> Logs { get; set; } = new();
}

/// <summary>
/// Per-recipient delivery log for a Broadcast campaign.
/// </summary>
public class BcpBroadcastLog
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid CampaignId { get; set; }
    public BcpBroadcastCampaign? Campaign { get; set; }

    /// <summary>"Email", "SMS", "WhatsApp", "Push", "InApp"</summary>
    [Required, MaxLength(30)]
    public string Channel { get; set; } = "Email";

    [MaxLength(255)]
    public string Recipient { get; set; } = string.Empty;

    [MaxLength(150)]
    public string? RecipientName { get; set; }

    [MaxLength(60)]
    public string Provider { get; set; } = string.Empty;

    /// <summary>"Sent", "Delivered", "Failed", "SkippedOptOut"</summary>
    [MaxLength(30)]
    public string Status { get; set; } = "Sent";

    [MaxLength(200)]
    public string? ProviderMessageId { get; set; }

    [MaxLength(1000)]
    public string? ErrorMessage { get; set; }

    public int UnitsCharged { get; set; }
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
}
