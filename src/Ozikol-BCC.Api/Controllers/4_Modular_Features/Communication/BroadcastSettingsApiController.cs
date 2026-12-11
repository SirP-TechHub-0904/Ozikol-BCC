using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Ozikol.MasterDomain.Models;
using Ozikol.MasterPersistence.EF.MasterSQL;
using Ozikol_BCC.Api.Attributes;
using Ozikol_BCC.Api.Authorization;
using Ozikol_BCC.Api.Models;
using Ozikol_BCC.Api.Services;
using Ozikol_BCC.Domain.Constants;
using Ozikol_BCC.Domain.Models;
using Ozikol_BCC.Infrastructure.TenantSupport;
using Ozikol_BCC.Persistence.EF.SQL;
using Ozikol_BCC.Persistence.EF.SQL.Infrastructure;

namespace Ozikol_BCC.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[Authorize(Policy = AuthPolicies.CommunicationStudio)]
[RequireFeature("bcp-mass-communication")]
[Tags("Broadcast & Communications - Settings, DNS & SMS Wallet")]
public class BroadcastSettingsApiController : ControllerBase
{
    private const string MaskedPlaceholder = "••••••••";
    private readonly DashboardDbContext _db;
    private readonly MasterCatalogDbContext _masterDb;
    private readonly ITenantProvider _tenantProvider;
    private readonly BroadcastChannelDispatcher _dispatcher;

    public BroadcastSettingsApiController(
        DashboardDbContext db,
        MasterCatalogDbContext masterDb,
        ITenantProvider tenantProvider,
        BroadcastChannelDispatcher dispatcher)
    {
        _db = db;
        _masterDb = masterDb;
        _tenantProvider = tenantProvider;
        _dispatcher = dispatcher;
    }

    private async Task<BcpBroadcastSettings> GetOrCreateSettingsAsync(CancellationToken ct)
    {
        var s = await _db.BcpBroadcastSettings.FirstOrDefaultAsync(ct);
        if (s != null) return s;

        s = new BcpBroadcastSettings
        {
            Id = Guid.NewGuid(),
            WhatsAppWebhookVerifyToken = $"ozwa_{Guid.NewGuid():N}"[..20],
            UpdatedAtUtc = DateTime.UtcNow
        };
        _db.BcpBroadcastSettings.Add(s);
        await _db.SaveChangesAsync(ct);
        return s;
    }

    private async Task<MasterTenantCatalog?> ResolveMasterTenantAsync(CancellationToken ct)
    {
        var key = _tenantProvider.CurrentTenant;
        if (string.IsNullOrWhiteSpace(key)) return null;
        return await _masterDb.MasterTenantCatalogs.AsNoTracking()
            .FirstOrDefaultAsync(t => t.TenantKey == key, ct);
    }

    private static string MaskIfSet(string? val) => string.IsNullOrWhiteSpace(val) ? string.Empty : MaskedPlaceholder;

    private string? ProtectOrKeep(string? incoming, string? existing, bool clear)
    {
        if (clear) return null;
        if (string.IsNullOrWhiteSpace(incoming) || incoming.Trim() == MaskedPlaceholder) return existing;
        return _dispatcher.Protect(incoming.Trim());
    }

    [HttpGet]
    public async Task<IActionResult> GetSettings(CancellationToken ct)
    {
        var s = await GetOrCreateSettingsAsync(ct);
        var platform = await _masterDb.MasterPlatformSettings.AsNoTracking().FirstOrDefaultAsync(ct);

        var today = DateTime.UtcNow.Date;
        int sentToday = s.MailcowCounterDateUtc?.Date == today ? s.MailcowSentToday : 0;
        int dailyLimit = s.MailcowDailyLimit > 0 && s.MailcowDailyLimit <= 20 ? s.MailcowDailyLimit : 20;
        var domain = string.IsNullOrWhiteSpace(s.SendingDomain) ? "yourdomain.com" : s.SendingDomain.Trim().ToLowerInvariant();

        var webhookUrl = $"{Request.Scheme}://{Request.Host}/api/BroadcastPublicApi/whatsapp-webhook";

        return Ok(ApiResponse<object>.SuccessResponse(new
        {
            // Email & DNS
            emailMode = s.EmailMode,
            sendingDomain = s.SendingDomain ?? string.Empty,
            fromName = s.FromName ?? string.Empty,
            fromEmail = s.FromEmail ?? string.Empty,
            replyToEmail = s.ReplyToEmail ?? string.Empty,
            postmarkServerToken = MaskIfSet(s.PostmarkServerToken),
            hasPostmarkToken = !string.IsNullOrWhiteSpace(s.PostmarkServerToken),
            zeptoMailSendMailToken = MaskIfSet(s.ZeptoMailSendMailToken),
            hasZeptoToken = !string.IsNullOrWhiteSpace(s.ZeptoMailSendMailToken),
            smtpHost = s.SmtpHost ?? string.Empty,
            smtpPort = s.SmtpPort,
            smtpUsername = s.SmtpUsername ?? string.Empty,
            smtpPassword = MaskIfSet(s.SmtpPassword),
            hasSmtpPassword = !string.IsNullOrWhiteSpace(s.SmtpPassword),
            smtpUseSsl = s.SmtpUseSsl,
            mailcowDailyLimit = dailyLimit,
            mailcowSentToday = sentToday,
            mailcowRemainingToday = Math.Max(0, dailyLimit - sentToday),
            mailcowPlatformConfigured = !string.IsNullOrWhiteSpace(platform?.MailcowSmtpHost) && !string.IsNullOrWhiteSpace(platform?.MailcowSmtpUser),
            includeUnsubscribeFooter = s.IncludeUnsubscribeFooter,
            dkimHost = string.IsNullOrWhiteSpace(s.DkimHost) ? $"ozikol._domainkey.{domain}" : s.DkimHost,
            dkimValue = s.DkimValue ?? string.Empty,
            spfSuggested = s.EmailMode switch
            {
                "Postmark" => "v=spf1 include:spf.mtasv.net ~all",
                "ZeptoMail" => "v=spf1 include:zeptomail.net ~all",
                _ => "v=spf1 a mx ~all"
            },
            dmarcSuggested = $"v=DMARC1; p=quarantine; rua=mailto:dmarc@{domain}",
            dnsVerified = s.DnsVerified,
            spfVerified = s.SpfVerified,
            dkimVerified = s.DkimVerified,
            dmarcVerified = s.DmarcVerified,
            dnsLastCheckedUtc = s.DnsLastCheckedUtc,

            // WhatsApp
            whatsAppEnabled = s.WhatsAppEnabled,
            whatsAppPhoneNumberId = s.WhatsAppPhoneNumberId ?? string.Empty,
            whatsAppWabaId = s.WhatsAppWabaId ?? string.Empty,
            whatsAppAccessToken = MaskIfSet(s.WhatsAppAccessToken),
            hasWhatsAppAccessToken = !string.IsNullOrWhiteSpace(s.WhatsAppAccessToken),
            whatsAppWebhookVerifyToken = s.WhatsAppWebhookVerifyToken ?? string.Empty,
            whatsAppWebhookUrl = webhookUrl,

            // Push & In-App (Platform Managed)
            pushEnabled = s.PushEnabled,
            platformPushConfigured = !string.IsNullOrWhiteSpace(platform?.OneSignalAppId) && !string.IsNullOrWhiteSpace(platform?.OneSignalRestApiKey),
            inAppEnabled = s.InAppEnabled,
            inAppDefaultRetentionDays = s.InAppDefaultRetentionDays,
            inAppAllowUrgentBanners = s.InAppAllowUrgentBanners,
            updatedAtUtc = s.UpdatedAtUtc
        }, "Broadcast settings retrieved."));
    }

    [HttpPost("reveal-secret")]
    public async Task<IActionResult> RevealSecret([FromBody] RevealSecretDto dto, CancellationToken ct)
    {
        var s = await GetOrCreateSettingsAsync(ct);
        string? encrypted = dto?.Field?.ToLowerInvariant() switch
        {
            "postmark" => s.PostmarkServerToken,
            "zeptomail" => s.ZeptoMailSendMailToken,
            "smtp" => s.SmtpPassword,
            "whatsapp" => s.WhatsAppAccessToken,
            _ => null
        };
        if (string.IsNullOrWhiteSpace(encrypted))
            return Ok(ApiResponse<object>.SuccessResponse(new { value = string.Empty }, "No secret saved."));

        return Ok(ApiResponse<object>.SuccessResponse(new { value = _dispatcher.Unprotect(encrypted) }, "Secret revealed."));
    }

    [HttpPut("email")]
    public async Task<IActionResult> SaveEmailSettings([FromBody] SaveEmailSettingsDto dto, CancellationToken ct)
    {
        var s = await GetOrCreateSettingsAsync(ct);
        s.EmailMode = string.IsNullOrWhiteSpace(dto.EmailMode) ? "MailcowDefault" : dto.EmailMode.Trim();
        s.SendingDomain = dto.SendingDomain?.Trim().ToLowerInvariant();
        s.FromName = dto.FromName?.Trim();
        s.FromEmail = dto.FromEmail?.Trim();
        s.ReplyToEmail = dto.ReplyToEmail?.Trim();
        s.PostmarkServerToken = ProtectOrKeep(dto.PostmarkServerToken, s.PostmarkServerToken, dto.ClearPostmarkToken);
        s.ZeptoMailSendMailToken = ProtectOrKeep(dto.ZeptoMailSendMailToken, s.ZeptoMailSendMailToken, dto.ClearZeptoToken);
        s.SmtpHost = dto.SmtpHost?.Trim();
        s.SmtpPort = dto.SmtpPort > 0 ? dto.SmtpPort : 587;
        s.SmtpUsername = dto.SmtpUsername?.Trim();
        s.SmtpPassword = ProtectOrKeep(dto.SmtpPassword, s.SmtpPassword, dto.ClearSmtpPassword);
        s.SmtpUseSsl = dto.SmtpUseSsl;
        s.DkimHost = dto.DkimHost?.Trim();
        s.DkimValue = dto.DkimValue?.Trim();
        s.IncludeUnsubscribeFooter = dto.IncludeUnsubscribeFooter;
        s.UpdatedAtUtc = DateTime.UtcNow;

        await _db.SaveChangesAsync(ct);
        return Ok(ApiResponse<object>.SuccessResponse(new { saved = true }, "Email & DNS settings saved."));
    }

    [HttpPost("verify-dns")]
    public async Task<IActionResult> VerifyDns([FromBody] VerifyDnsDto? dto, CancellationToken ct)
    {
        var s = await GetOrCreateSettingsAsync(ct);
        var domain = !string.IsNullOrWhiteSpace(dto?.SendingDomain) ? dto!.SendingDomain!.Trim() : s.SendingDomain;
        if (string.IsNullOrWhiteSpace(domain))
            return BadRequest(ApiResponse<object>.FailureResponse("Please enter your Sending Domain before verifying DNS."));

        var dkimHost = !string.IsNullOrWhiteSpace(dto?.DkimHost) ? dto!.DkimHost : s.DkimHost;
        var res = await _dispatcher.VerifyDomainDnsAsync(domain, dkimHost, ct);

        s.SendingDomain = domain.ToLowerInvariant();
        s.SpfVerified = res.SpfVerified;
        s.DkimVerified = res.DkimVerified;
        s.DmarcVerified = res.DmarcVerified;
        s.DnsVerified = res.AllVerified;
        s.DnsLastCheckedUtc = DateTime.UtcNow;
        s.UpdatedAtUtc = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        return Ok(ApiResponse<BroadcastDnsCheckResult>.SuccessResponse(res,
            res.AllVerified ? "All DNS records (SPF, DKIM, DMARC) verified!" : "DNS check completed. Some records still need attention."));
    }

    [HttpPut("whatsapp")]
    public async Task<IActionResult> SaveWhatsAppSettings([FromBody] SaveWhatsAppSettingsDto dto, CancellationToken ct)
    {
        var s = await GetOrCreateSettingsAsync(ct);
        s.WhatsAppEnabled = dto.WhatsAppEnabled;
        s.WhatsAppPhoneNumberId = dto.WhatsAppPhoneNumberId?.Trim();
        s.WhatsAppWabaId = dto.WhatsAppWabaId?.Trim();
        s.WhatsAppAccessToken = ProtectOrKeep(dto.WhatsAppAccessToken, s.WhatsAppAccessToken, dto.ClearWhatsAppAccessToken);
        if (!string.IsNullOrWhiteSpace(dto.WhatsAppWebhookVerifyToken))
            s.WhatsAppWebhookVerifyToken = dto.WhatsAppWebhookVerifyToken.Trim();
        s.UpdatedAtUtc = DateTime.UtcNow;

        await _db.SaveChangesAsync(ct);
        return Ok(ApiResponse<object>.SuccessResponse(new { saved = true }, "WhatsApp Cloud API settings saved."));
    }

    [HttpPut("push-inapp")]
    public async Task<IActionResult> SavePushInAppSettings([FromBody] SavePushInAppDto dto, CancellationToken ct)
    {
        var s = await GetOrCreateSettingsAsync(ct);
        s.PushEnabled = dto.PushEnabled;
        s.InAppEnabled = dto.InAppEnabled;
        s.InAppDefaultRetentionDays = dto.InAppDefaultRetentionDays > 0 ? dto.InAppDefaultRetentionDays : 30;
        s.InAppAllowUrgentBanners = dto.InAppAllowUrgentBanners;
        s.UpdatedAtUtc = DateTime.UtcNow;

        await _db.SaveChangesAsync(ct);
        return Ok(ApiResponse<object>.SuccessResponse(new { saved = true }, "Push & In-App settings saved."));
    }

    [HttpPost("test-channel")]
    public async Task<IActionResult> TestChannel([FromBody] TestBroadcastChannelDto dto, CancellationToken ct)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.Channel))
            return BadRequest(ApiResponse<object>.FailureResponse("Channel is required."));

        var s = await GetOrCreateSettingsAsync(ct);
        var tenant = await ResolveMasterTenantAsync(ct);
        BroadcastDispatchResult result;

        switch (dto.Channel.ToLowerInvariant())
        {
            case "email":
                if (string.IsNullOrWhiteSpace(dto.Recipient))
                    return BadRequest(ApiResponse<object>.FailureResponse("Test recipient email is required."));
                result = await _dispatcher.SendEmailAsync(
                    s, dto.Recipient.Trim(), "Test Recipient",
                    "Broadcast Email Test",
                    "<p>Your Broadcast Email channel is configured and working!</p>", ct);
                break;

            case "whatsapp":
                if (string.IsNullOrWhiteSpace(dto.Recipient))
                    return BadRequest(ApiResponse<object>.FailureResponse("Test WhatsApp phone number is required."));
                result = await _dispatcher.SendWhatsAppTemplateAsync(
                    s, dto.Recipient.Trim(),
                    string.IsNullOrWhiteSpace(dto.TemplateName) ? "hello_world" : dto.TemplateName,
                    "en_US", null, ct);
                break;

            case "push":
                result = await _dispatcher.SendPlatformPushAsync(
                    "Broadcast Push Test",
                    "Your platform OneSignal Push channel is active!",
                    null, null, ct);
                break;

            default:
                return BadRequest(ApiResponse<object>.FailureResponse($"Unsupported test channel '{dto.Channel}'."));
        }

        await _db.SaveChangesAsync(ct);

        if (!result.Success)
            return BadRequest(ApiResponse<BroadcastDispatchResult>.FailureResponse(result.ErrorMessage ?? "Test failed."));

        return Ok(ApiResponse<BroadcastDispatchResult>.SuccessResponse(result, $"Test {dto.Channel} succeeded via {result.Provider}."));
    }
}

public sealed class RevealSecretDto { public string Field { get; set; } = string.Empty; }

public sealed class SaveEmailSettingsDto
{
    public string? EmailMode { get; set; }
    public string? SendingDomain { get; set; }
    public string? FromName { get; set; }
    public string? FromEmail { get; set; }
    public string? ReplyToEmail { get; set; }
    public string? PostmarkServerToken { get; set; }
    public bool ClearPostmarkToken { get; set; }
    public string? ZeptoMailSendMailToken { get; set; }
    public bool ClearZeptoToken { get; set; }
    public string? SmtpHost { get; set; }
    public int SmtpPort { get; set; } = 587;
    public string? SmtpUsername { get; set; }
    public string? SmtpPassword { get; set; }
    public bool ClearSmtpPassword { get; set; }
    public bool SmtpUseSsl { get; set; } = true;
    public string? DkimHost { get; set; }
    public string? DkimValue { get; set; }
    public bool IncludeUnsubscribeFooter { get; set; } = true;
}

public sealed class VerifyDnsDto
{
    public string? SendingDomain { get; set; }
    public string? DkimHost { get; set; }
}

public sealed class SaveWhatsAppSettingsDto
{
    public bool WhatsAppEnabled { get; set; }
    public string? WhatsAppPhoneNumberId { get; set; }
    public string? WhatsAppWabaId { get; set; }
    public string? WhatsAppAccessToken { get; set; }
    public bool ClearWhatsAppAccessToken { get; set; }
    public string? WhatsAppWebhookVerifyToken { get; set; }
}

public sealed class SavePushInAppDto
{
    public bool PushEnabled { get; set; } = true;
    public bool InAppEnabled { get; set; } = true;
    public int InAppDefaultRetentionDays { get; set; } = 30;
    public bool InAppAllowUrgentBanners { get; set; } = true;
}

public sealed class TestBroadcastChannelDto
{
    public string Channel { get; set; } = string.Empty;
    public string? Recipient { get; set; }
    public string? TemplateName { get; set; }
}
