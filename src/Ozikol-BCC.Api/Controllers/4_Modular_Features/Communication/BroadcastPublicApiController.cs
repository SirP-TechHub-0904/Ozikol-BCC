using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Ozikol_BCC.Api.Services;
using Ozikol_BCC.Persistence.EF.SQL;

namespace Ozikol_BCC.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
[AllowAnonymous]
[Tags("Broadcast & Communications - Public Unsubscribe & WhatsApp Webhook")]
public class BroadcastPublicApiController : ControllerBase
{
    private readonly DashboardDbContext _db;
    private readonly BroadcastChannelDispatcher _dispatcher;

    public BroadcastPublicApiController(DashboardDbContext db, BroadcastChannelDispatcher dispatcher)
    {
        _db = db;
        _dispatcher = dispatcher;
    }

    [HttpGet("unsubscribe")]
    public async Task<IActionResult> Unsubscribe([FromQuery] string? token, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(token))
            return Content("<h3>Invalid unsubscribe link.</h3>", "text/html");

        var raw = _dispatcher.Unprotect(token);
        var parts = raw.Split('|');
        if (parts.Length < 2 || !Guid.TryParse(parts[0], out var contactId))
            return Content("<h3>Invalid or expired unsubscribe token.</h3>", "text/html");

        var contact = await _db.BcpBroadcastContacts.FirstOrDefaultAsync(c => c.Id == contactId, ct);
        if (contact == null)
            return Content("<h3>Subscription record not found.</h3>", "text/html");

        switch (parts[1].ToLowerInvariant())
        {
            case "whatsapp": contact.WhatsAppOptOut = true; break;
            case "push": contact.PushOptOut = true; break;
            default: contact.EmailOptOut = true; break;
        }

        await _db.SaveChangesAsync(ct);
        return Content("<div style='font-family:sans-serif;max-width:480px;margin:60px auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;'><h2>You are unsubscribed</h2><p>You will no longer receive broadcast messages on this channel.</p></div>", "text/html");
    }

    [HttpGet("whatsapp-webhook")]
    public async Task<IActionResult> VerifyWhatsAppWebhook(
        [FromQuery(Name = "hub.mode")] string? mode,
        [FromQuery(Name = "hub.verify_token")] string? verifyToken,
        [FromQuery(Name = "hub.challenge")] string? challenge,
        CancellationToken ct)
    {
        var settings = await _db.BcpBroadcastSettings.AsNoTracking().FirstOrDefaultAsync(ct);
        if (mode == "subscribe" && settings != null && !string.IsNullOrWhiteSpace(settings.WhatsAppWebhookVerifyToken) &&
            string.Equals(verifyToken, settings.WhatsAppWebhookVerifyToken, StringComparison.Ordinal))
        {
            return Content(challenge ?? string.Empty, "text/plain");
        }
        return Unauthorized();
    }

    [HttpPost("whatsapp-webhook")]
    public async Task<IActionResult> ReceiveWhatsAppWebhook([FromBody] JsonElement payload, CancellationToken ct)
    {
        try
        {
            if (payload.TryGetProperty("entry", out var entries) && entries.ValueKind == JsonValueKind.Array)
            {
                foreach (var entry in entries.EnumerateArray())
                {
                    if (!entry.TryGetProperty("changes", out var changes)) continue;
                    foreach (var change in changes.EnumerateArray())
                    {
                        if (!change.TryGetProperty("value", out var val) || !val.TryGetProperty("statuses", out var statuses)) continue;
                        foreach (var st in statuses.EnumerateArray())
                        {
                            var id = st.TryGetProperty("id", out var idEl) ? idEl.GetString() : null;
                            var status = st.TryGetProperty("status", out var sEl) ? sEl.GetString() : null;
                            if (!string.IsNullOrWhiteSpace(id) && !string.IsNullOrWhiteSpace(status))
                            {
                                var log = await _db.BcpBroadcastLogs.FirstOrDefaultAsync(l => l.ProviderMessageId == id, ct);
                                if (log != null)
                                {
                                    log.Status = char.ToUpper(status[0]) + status[1..];
                                }
                            }
                        }
                    }
                }
                await _db.SaveChangesAsync(ct);
            }
        }
        catch
        {
            // Always return 200 OK to Meta webhooks
        }
        return Ok();
    }
}
