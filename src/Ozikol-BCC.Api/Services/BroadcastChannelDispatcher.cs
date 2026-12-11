using System.Net;
using System.Net.Http.Headers;
using System.Net.Mail;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Ozikol.MasterDomain.Models;
using Ozikol.MasterPersistence.EF.MasterSQL;
using Ozikol_BCC.Domain.Models;
using Ozikol_BCC.Persistence.EF.SQL;

namespace Ozikol_BCC.Api.Services;

public sealed class BroadcastDispatchResult
{
    public bool Success { get; set; }
    public string Provider { get; set; } = string.Empty;
    public string? ProviderMessageId { get; set; }
    public string? ErrorMessage { get; set; }
    public int UnitsCharged { get; set; }
}

public sealed class BroadcastDnsCheckResult
{
    public bool SpfVerified { get; set; }
    public bool DkimVerified { get; set; }
    public bool DmarcVerified { get; set; }
    public bool AllVerified => SpfVerified && DkimVerified && DmarcVerified;
    public string SpfDetails { get; set; } = string.Empty;
    public string DkimDetails { get; set; } = string.Empty;
    public string DmarcDetails { get; set; } = string.Empty;
}

/// <summary>
/// Standalone multi-channel dispatcher for the Broadcast &amp; Communications feature.
/// Supports independent Email (Mailcow/Postmark/ZeptoMail/SMTP), SMS (Platform Kudi Units + BYO Kudi/Termii/UK),
/// WhatsApp (Meta Cloud API), Platform OneSignal Push, and Platform In-App Notifications.
/// </summary>
public class BroadcastChannelDispatcher
{
    private readonly IHttpClientFactory _httpClientFactory;
    private readonly IDataProtector _protector;
    private readonly MasterCatalogDbContext _masterDb;

    public BroadcastChannelDispatcher(
        IHttpClientFactory httpClientFactory,
        IDataProtectionProvider dataProtectionProvider,
        MasterCatalogDbContext masterDb)
    {
        _httpClientFactory = httpClientFactory;
        _protector = dataProtectionProvider.CreateProtector("Ozikol.Broadcast.Credentials.v1");
        _masterDb = masterDb;
    }

    public string Unprotect(string? encrypted)
    {
        if (string.IsNullOrWhiteSpace(encrypted)) return string.Empty;
        try { return _protector.Unprotect(encrypted.Trim()); }
        catch { return encrypted.Trim(); }
    }

    public string Protect(string raw) => _protector.Protect(raw.Trim());

    public async Task<BroadcastDispatchResult> SendEmailAsync(
        BcpBroadcastSettings settings,
        string toEmail,
        string? toName,
        string subject,
        string htmlBody,
        CancellationToken ct = default)
    {
        var mode = string.IsNullOrWhiteSpace(settings.EmailMode) ? "MailcowDefault" : settings.EmailMode;

        if (mode.Equals("MailcowDefault", StringComparison.OrdinalIgnoreCase))
        {
            var today = DateTime.UtcNow.Date;
            if (settings.MailcowCounterDateUtc?.Date != today)
            {
                settings.MailcowSentToday = 0;
                settings.MailcowCounterDateUtc = today;
            }

            int limit = settings.MailcowDailyLimit > 0 && settings.MailcowDailyLimit <= 20 ? settings.MailcowDailyLimit : 20;
            if (settings.MailcowSentToday >= limit)
            {
                return new BroadcastDispatchResult
                {
                    Success = false,
                    Provider = "MailcowDefault",
                    ErrorMessage = $"Daily Mailcow default cap ({limit}/day) reached. Switch to Postmark, ZeptoMail, or Custom SMTP for bulk campaigns."
                };
            }

            var platform = await _masterDb.MasterPlatformSettings.AsNoTracking().FirstOrDefaultAsync(ct);
            if (platform == null || string.IsNullOrWhiteSpace(platform.MailcowSmtpHost) || string.IsNullOrWhiteSpace(platform.MailcowSmtpUser))
            {
                return new BroadcastDispatchResult
                {
                    Success = false,
                    Provider = "MailcowDefault",
                    ErrorMessage = "Platform Mailcow SMTP is not configured in Central."
                };
            }

            var smtpPass = Unprotect(platform.MailcowSmtpPassword);
            var fromAddress = !string.IsNullOrWhiteSpace(settings.FromEmail) ? settings.FromEmail : platform.MailcowSmtpUser;
            var fromName = !string.IsNullOrWhiteSpace(settings.FromName) ? settings.FromName : (platform.EmailFromName ?? "Notifications");

            var smtpRes = await SendViaSmtpAsync(
                platform.MailcowSmtpHost,
                platform.MailcowSmtpPort > 0 ? platform.MailcowSmtpPort : 587,
                platform.MailcowSmtpUser,
                smtpPass,
                true,
                fromAddress,
                fromName,
                settings.ReplyToEmail,
                toEmail,
                toName,
                subject,
                htmlBody,
                "MailcowDefault",
                ct);

            if (smtpRes.Success)
            {
                settings.MailcowSentToday += 1;
            }
            return smtpRes;
        }

        if (mode.Equals("Postmark", StringComparison.OrdinalIgnoreCase))
        {
            var token = Unprotect(settings.PostmarkServerToken);
            if (string.IsNullOrWhiteSpace(token) || string.IsNullOrWhiteSpace(settings.FromEmail))
            {
                return new BroadcastDispatchResult { Success = false, Provider = "Postmark", ErrorMessage = "Postmark Server Token and From Email are required." };
            }

            var client = _httpClientFactory.CreateClient();
            using var req = new HttpRequestMessage(HttpMethod.Post, "https://api.postmarkapp.com/email");
            req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
            req.Headers.Add("X-Postmark-Server-Token", token);

            var fromHeader = string.IsNullOrWhiteSpace(settings.FromName)
                ? settings.FromEmail
                : $"{settings.FromName} <{settings.FromEmail}>";

            var bodyObj = new
            {
                From = fromHeader,
                To = toEmail,
                Subject = subject,
                HtmlBody = htmlBody,
                ReplyTo = string.IsNullOrWhiteSpace(settings.ReplyToEmail) ? settings.FromEmail : settings.ReplyToEmail,
                MessageStream = "broadcast"
            };
            req.Content = new StringContent(JsonSerializer.Serialize(bodyObj), Encoding.UTF8, "application/json");

            var resp = await client.SendAsync(req, ct);
            var respText = await resp.Content.ReadAsStringAsync(ct);
            if (!resp.IsSuccessStatusCode)
            {
                return new BroadcastDispatchResult { Success = false, Provider = "Postmark", ErrorMessage = $"Postmark HTTP {(int)resp.StatusCode}: {respText}" };
            }
            using var doc = JsonDocument.Parse(respText);
            var msgId = doc.RootElement.TryGetProperty("MessageID", out var idEl) ? idEl.GetString() : null;
            return new BroadcastDispatchResult { Success = true, Provider = "Postmark", ProviderMessageId = msgId };
        }

        if (mode.Equals("ZeptoMail", StringComparison.OrdinalIgnoreCase))
        {
            var token = Unprotect(settings.ZeptoMailSendMailToken);
            if (string.IsNullOrWhiteSpace(token) || string.IsNullOrWhiteSpace(settings.FromEmail))
            {
                return new BroadcastDispatchResult { Success = false, Provider = "ZeptoMail", ErrorMessage = "ZeptoMail Send Mail Token and From Email are required." };
            }

            var client = _httpClientFactory.CreateClient();
            using var req = new HttpRequestMessage(HttpMethod.Post, "https://api.zeptomail.com/v1.1/email");
            req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
            var authHeader = token.StartsWith("Zoho-enczapikey ", StringComparison.OrdinalIgnoreCase) ? token : $"Zoho-enczapikey {token}";
            req.Headers.TryAddWithoutValidation("Authorization", authHeader);

            var payload = new
            {
                from = new { address = settings.FromEmail, name = settings.FromName ?? settings.FromEmail },
                to = new[] { new { email_address = new { address = toEmail, name = toName ?? toEmail } } },
                subject,
                htmlbody = htmlBody
            };
            req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

            var resp = await client.SendAsync(req, ct);
            var respText = await resp.Content.ReadAsStringAsync(ct);
            if (!resp.IsSuccessStatusCode)
            {
                return new BroadcastDispatchResult { Success = false, Provider = "ZeptoMail", ErrorMessage = $"ZeptoMail HTTP {(int)resp.StatusCode}: {respText}" };
            }
            return new BroadcastDispatchResult { Success = true, Provider = "ZeptoMail", ProviderMessageId = "zepto-ok" };
        }

        if (mode.Equals("CustomSmtp", StringComparison.OrdinalIgnoreCase))
        {
            var smtpPass = Unprotect(settings.SmtpPassword);
            if (string.IsNullOrWhiteSpace(settings.SmtpHost) || string.IsNullOrWhiteSpace(settings.SmtpUsername) || string.IsNullOrWhiteSpace(settings.FromEmail))
            {
                return new BroadcastDispatchResult { Success = false, Provider = "CustomSmtp", ErrorMessage = "SMTP Host, Username, and From Email are required." };
            }

            return await SendViaSmtpAsync(
                settings.SmtpHost,
                settings.SmtpPort > 0 ? settings.SmtpPort : 587,
                settings.SmtpUsername,
                smtpPass,
                settings.SmtpUseSsl,
                settings.FromEmail,
                settings.FromName ?? settings.FromEmail,
                settings.ReplyToEmail,
                toEmail,
                toName,
                subject,
                htmlBody,
                "CustomSmtp",
                ct);
        }

        return new BroadcastDispatchResult { Success = false, Provider = mode, ErrorMessage = $"Unsupported email mode '{mode}'." };
    }

    private static async Task<BroadcastDispatchResult> SendViaSmtpAsync(
        string host,
        int port,
        string username,
        string password,
        bool enableSsl,
        string fromEmail,
        string fromName,
        string? replyTo,
        string toEmail,
        string? toName,
        string subject,
        string htmlBody,
        string providerLabel,
        CancellationToken ct)
    {
        try
        {
            using var message = new MailMessage();
            message.From = new MailAddress(fromEmail, fromName);
            message.To.Add(new MailAddress(toEmail, toName ?? toEmail));
            if (!string.IsNullOrWhiteSpace(replyTo))
                message.ReplyToList.Add(new MailAddress(replyTo));
            message.Subject = subject;
            message.Body = htmlBody;
            message.IsBodyHtml = true;

            using var client = new SmtpClient(host, port)
            {
                EnableSsl = enableSsl,
                Credentials = new NetworkCredential(username, password),
                Timeout = 20000
            };

            await client.SendMailAsync(message, ct);
            return new BroadcastDispatchResult { Success = true, Provider = providerLabel, ProviderMessageId = Guid.NewGuid().ToString("N") };
        }
        catch (Exception ex)
        {
            return new BroadcastDispatchResult { Success = false, Provider = providerLabel, ErrorMessage = ex.Message };
        }
    }

    public async Task<BroadcastDispatchResult> SendWhatsAppTemplateAsync(
        BcpBroadcastSettings settings,
        string recipientNumber,
        string templateName,
        string languageCode,
        List<string>? bodyParameters,
        CancellationToken ct = default)
    {
        var token = Unprotect(settings.WhatsAppAccessToken);
        if (string.IsNullOrWhiteSpace(token) || string.IsNullOrWhiteSpace(settings.WhatsAppPhoneNumberId))
        {
            return new BroadcastDispatchResult
            {
                Success = false,
                Provider = "MetaWhatsApp",
                ErrorMessage = "WhatsApp Phone Number ID and Access Token are required in Broadcast Settings."
            };
        }

        var client = _httpClientFactory.CreateClient();
        var url = $"https://graph.facebook.com/v21.0/{settings.WhatsAppPhoneNumberId.Trim()}/messages";
        using var req = new HttpRequestMessage(HttpMethod.Post, url);
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var components = new List<object>();
        if (bodyParameters != null && bodyParameters.Count > 0)
        {
            components.Add(new
            {
                type = "body",
                parameters = bodyParameters.Select(p => new { type = "text", text = p }).ToArray()
            });
        }

        var payload = new
        {
            messaging_product = "whatsapp",
            to = recipientNumber.Trim().TrimStart('+'),
            type = "template",
            template = new
            {
                name = templateName.Trim(),
                language = new { code = string.IsNullOrWhiteSpace(languageCode) ? "en_US" : languageCode.Trim() },
                components
            }
        };
        req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

        var resp = await client.SendAsync(req, ct);
        var body = await resp.Content.ReadAsStringAsync(ct);
        if (!resp.IsSuccessStatusCode)
        {
            return new BroadcastDispatchResult { Success = false, Provider = "MetaWhatsApp", ErrorMessage = $"WhatsApp HTTP {(int)resp.StatusCode}: {body}" };
        }

        return new BroadcastDispatchResult { Success = true, Provider = "MetaWhatsApp", ProviderMessageId = "wa-sent" };
    }

    public async Task<BroadcastDispatchResult> SendPlatformPushAsync(
        string title,
        string message,
        string? launchUrl,
        List<string>? externalUserIds,
        CancellationToken ct = default)
    {
        var platform = await _masterDb.MasterPlatformSettings.AsNoTracking().FirstOrDefaultAsync(ct);
        if (platform == null || string.IsNullOrWhiteSpace(platform.OneSignalAppId) || string.IsNullOrWhiteSpace(platform.OneSignalRestApiKey))
        {
            return new BroadcastDispatchResult
            {
                Success = false,
                Provider = "PlatformOneSignal",
                ErrorMessage = "Platform OneSignal App ID / REST API Key is not configured in Central."
            };
        }

        var restKey = Unprotect(platform.OneSignalRestApiKey);
        var client = _httpClientFactory.CreateClient();
        using var req = new HttpRequestMessage(HttpMethod.Post, "https://onesignal.com/api/v1/notifications");
        req.Headers.TryAddWithoutValidation("Authorization", $"Basic {restKey}");

        object payload = (externalUserIds != null && externalUserIds.Count > 0)
            ? new
            {
                app_id = platform.OneSignalAppId,
                headings = new { en = title },
                contents = new { en = message },
                url = string.IsNullOrWhiteSpace(launchUrl) ? null : launchUrl,
                include_aliases = new { external_id = externalUserIds.Distinct().ToArray() },
                target_channel = "push"
            }
            : new
            {
                app_id = platform.OneSignalAppId,
                headings = new { en = title },
                contents = new { en = message },
                url = string.IsNullOrWhiteSpace(launchUrl) ? null : launchUrl,
                included_segments = new[] { "Total Subscriptions" }
            };

        req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
        var resp = await client.SendAsync(req, ct);
        var body = await resp.Content.ReadAsStringAsync(ct);
        if (!resp.IsSuccessStatusCode)
        {
            return new BroadcastDispatchResult { Success = false, Provider = "PlatformOneSignal", ErrorMessage = $"OneSignal HTTP {(int)resp.StatusCode}: {body}" };
        }

        return new BroadcastDispatchResult { Success = true, Provider = "PlatformOneSignal", ProviderMessageId = "onesignal-sent" };
    }

    public async Task<BroadcastDnsCheckResult> VerifyDomainDnsAsync(
        string sendingDomain,
        string? expectedDkimHost,
        CancellationToken ct = default)
    {
        var cleanDomain = sendingDomain.Trim().ToLowerInvariant();
        var result = new BroadcastDnsCheckResult();

        var spfTxt = await QueryDnsTxtAsync(cleanDomain, ct);
        result.SpfVerified = spfTxt.Any(t => t.Contains("v=spf1", StringComparison.OrdinalIgnoreCase));
        result.SpfDetails = result.SpfVerified
            ? $"Found SPF record on {cleanDomain}"
            : $"No TXT record containing 'v=spf1' found on {cleanDomain}";

        var dkimHost = string.IsNullOrWhiteSpace(expectedDkimHost) ? $"ozikol._domainkey.{cleanDomain}" : expectedDkimHost.Trim();
        var dkimTxt = await QueryDnsTxtAsync(dkimHost, ct);
        result.DkimVerified = dkimTxt.Any(t => t.Contains("v=DKIM1", StringComparison.OrdinalIgnoreCase) || t.Contains("k=rsa", StringComparison.OrdinalIgnoreCase) || t.Contains("p=", StringComparison.OrdinalIgnoreCase));
        result.DkimDetails = result.DkimVerified
            ? $"Found DKIM record on {dkimHost}"
            : $"No DKIM TXT record found on {dkimHost}";

        var dmarcHost = $"_dmarc.{cleanDomain}";
        var dmarcTxt = await QueryDnsTxtAsync(dmarcHost, ct);
        result.DmarcVerified = dmarcTxt.Any(t => t.Contains("v=DMARC1", StringComparison.OrdinalIgnoreCase));
        result.DmarcDetails = result.DmarcVerified
            ? $"Found DMARC record on {dmarcHost}"
            : $"No TXT record containing 'v=DMARC1' found on {dmarcHost}";

        return result;
    }

    private async Task<List<string>> QueryDnsTxtAsync(string host, CancellationToken ct)
    {
        var values = new List<string>();
        try
        {
            var client = _httpClientFactory.CreateClient();
            using var req = new HttpRequestMessage(HttpMethod.Get, $"https://cloudflare-dns.com/dns-query?name={Uri.EscapeDataString(host)}&type=TXT");
            req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/dns-json"));
            var resp = await client.SendAsync(req, ct);
            if (!resp.IsSuccessStatusCode) return values;

            var json = await resp.Content.ReadAsStringAsync(ct);
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.TryGetProperty("Answer", out var answers) && answers.ValueKind == JsonValueKind.Array)
            {
                foreach (var ans in answers.EnumerateArray())
                {
                    if (ans.TryGetProperty("data", out var dataEl))
                    {
                        var val = dataEl.GetString();
                        if (!string.IsNullOrWhiteSpace(val)) values.Add(val);
                    }
                }
            }
        }
        catch
        {
            // Non-fatal DNS lookup failure
        }
        return values;
    }
}
