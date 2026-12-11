using System.ComponentModel.DataAnnotations;

namespace Ozikol_BCC.Domain.Models;

/// <summary>
/// Standalone Broadcast &amp; Communications configuration for a tenant.
/// Completely isolated from core system transactional Email/SMS settings.
/// </summary>
public class BcpBroadcastSettings
{
    public Guid Id { get; set; } = Guid.NewGuid();

    // --- Email Channel & Custom Sending Domain / DNS ---
    /// <summary>"MailcowDefault", "Postmark", "ZeptoMail", or "CustomSmtp"</summary>
    [MaxLength(40)]
    public string EmailMode { get; set; } = "MailcowDefault";

    [MaxLength(200)]
    public string? SendingDomain { get; set; }

    [MaxLength(150)]
    public string? FromName { get; set; }

    [MaxLength(200)]
    public string? FromEmail { get; set; }

    [MaxLength(200)]
    public string? ReplyToEmail { get; set; }

    /// <summary>Encrypted Postmark Server Token.</summary>
    [MaxLength(1000)]
    public string? PostmarkServerToken { get; set; }

    /// <summary>Encrypted ZeptoMail Send Mail Token.</summary>
    [MaxLength(1000)]
    public string? ZeptoMailSendMailToken { get; set; }

    [MaxLength(255)]
    public string? SmtpHost { get; set; }

    public int SmtpPort { get; set; } = 587;

    [MaxLength(200)]
    public string? SmtpUsername { get; set; }

    /// <summary>Encrypted Custom SMTP password.</summary>
    [MaxLength(1000)]
    public string? SmtpPassword { get; set; }

    public bool SmtpUseSsl { get; set; } = true;

    /// <summary>Safe daily email cap when using the built-in MailcowDefault mode (20/day).</summary>
    public int MailcowDailyLimit { get; set; } = 20;
    public int MailcowSentToday { get; set; } = 0;
    public DateTime? MailcowCounterDateUtc { get; set; }

    // DNS Verification metadata
    [MaxLength(500)]
    public string? SpfRecord { get; set; }

    [MaxLength(255)]
    public string? DkimHost { get; set; }

    [MaxLength(1500)]
    public string? DkimValue { get; set; }

    [MaxLength(500)]
    public string? DmarcRecord { get; set; }

    public bool DnsVerified { get; set; }
    public bool SpfVerified { get; set; }
    public bool DkimVerified { get; set; }
    public bool DmarcVerified { get; set; }
    public DateTime? DnsLastCheckedUtc { get; set; }

    public bool IncludeUnsubscribeFooter { get; set; } = true;

    // --- WhatsApp Channel (Tenant Meta Cloud API) ---
    public bool WhatsAppEnabled { get; set; }

    [MaxLength(120)]
    public string? WhatsAppPhoneNumberId { get; set; }

    [MaxLength(120)]
    public string? WhatsAppWabaId { get; set; }

    /// <summary>Encrypted Meta Permanent Access Token.</summary>
    [MaxLength(2000)]
    public string? WhatsAppAccessToken { get; set; }

    [MaxLength(120)]
    public string? WhatsAppWebhookVerifyToken { get; set; }

    // --- Push & In-App (Platform-Managed) ---
    public bool PushEnabled { get; set; } = true;
    public bool InAppEnabled { get; set; } = true;
    public int InAppDefaultRetentionDays { get; set; } = 30;
    public bool InAppAllowUrgentBanners { get; set; } = true;

    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
}
