using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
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
[Tags("Broadcast & Communications - Contacts, Sync, Campaigns & Logs")]
public class BroadcastApiController : ControllerBase
{
    private readonly DashboardDbContext _db;
    private readonly MasterCatalogDbContext _masterDb;
    private readonly ITenantProvider _tenantProvider;
    private readonly BroadcastChannelDispatcher _dispatcher;
    private readonly TenantFeatureGateService _featureGate;

    public BroadcastApiController(
        DashboardDbContext db,
        MasterCatalogDbContext masterDb,
        ITenantProvider tenantProvider,
        BroadcastChannelDispatcher dispatcher,
        TenantFeatureGateService featureGate)
    {
        _db = db;
        _masterDb = masterDb;
        _tenantProvider = tenantProvider;
        _dispatcher = dispatcher;
        _featureGate = featureGate;
    }

    [HttpGet("summary")]
    public async Task<IActionResult> GetSummary(CancellationToken ct)
    {
        var settings = await _db.BcpBroadcastSettings.AsNoTracking().FirstOrDefaultAsync(ct);
        var listsCount = await _db.BcpBroadcastContactLists.CountAsync(ct);
        var contactsCount = await _db.BcpBroadcastContacts.CountAsync(ct);

        var campaigns = await _db.BcpBroadcastCampaigns.AsNoTracking()
            .OrderByDescending(c => c.CreatedAtUtc)
            .Take(15)
            .ToListAsync(ct);

        var channelCounts = await _db.BcpBroadcastLogs.AsNoTracking()
            .GroupBy(l => new { l.Channel, l.Status })
            .Select(g => new { g.Key.Channel, g.Key.Status, Count = g.Count() })
            .ToListAsync(ct);

        return Ok(ApiResponse<object>.SuccessResponse(new
        {
            listsCount,
            contactsCount,
            emailMode = settings?.EmailMode ?? "MailcowDefault",
            dnsVerified = settings?.DnsVerified ?? false,
            whatsAppEnabled = settings?.WhatsAppEnabled ?? false,
            channelCounts,
            recentCampaigns = campaigns
        }, "Broadcast summary retrieved."));
    }

    [HttpGet("channel-analytics")]
    public async Task<IActionResult> GetChannelAnalytics([FromQuery] string channel = "Email", [FromQuery] int days = 14, CancellationToken ct = default)
    {
        days = Math.Clamp(days, 7, 30);
        var targetChannels = channel.Equals("PushInApp", StringComparison.OrdinalIgnoreCase)
            ? new[] { "Push", "InApp" }
            : new[] { channel };

        var since = DateTime.UtcNow.Date.AddDays(-(days - 1));
        var logs = await _db.BcpBroadcastLogs.AsNoTracking()
            .Where(l => targetChannels.Contains(l.Channel) && l.CreatedAtUtc >= since)
            .Select(l => new { l.Status, l.Provider, l.CreatedAtUtc, l.UnitsCharged })
            .ToListAsync(ct);

        var dailyHistogram = Enumerable.Range(0, days).Select(offset =>
        {
            var day = since.AddDays(offset);
            var dayLogs = logs.Where(l => l.CreatedAtUtc.Date == day).ToList();
            return new
            {
                date = day.ToString("yyyy-MM-dd"),
                label = day.ToString("dd MMM"),
                sent = dayLogs.Count(l => l.Status == "Sent" || l.Status == "Delivered"),
                failed = dayLogs.Count(l => l.Status == "Failed"),
                skipped = dayLogs.Count(l => l.Status == "SkippedOptOut")
            };
        }).ToList();

        int totalSent = logs.Count(l => l.Status == "Sent" || l.Status == "Delivered");
        int totalFailed = logs.Count(l => l.Status == "Failed");
        int totalSkipped = logs.Count(l => l.Status == "SkippedOptOut");
        int totalAttempts = totalSent + totalFailed + totalSkipped;
        double deliveryRate = (totalSent + totalFailed) > 0
            ? Math.Round((double)totalSent / (totalSent + totalFailed) * 100.0, 1)
            : 0.0;

        var statusPie = new[]
        {
            new { status = "Sent", label = "Sent / Delivered", count = totalSent, color = "#10b981" },
            new { status = "Failed", label = "Failed", count = totalFailed, color = "#ef4444" },
            new { status = "SkippedOptOut", label = "Skipped (Opt-Out)", count = totalSkipped, color = "#f59e0b" }
        };

        var providerBreakdown = logs
            .GroupBy(l => string.IsNullOrWhiteSpace(l.Provider) ? channel : l.Provider)
            .Select(g => new
            {
                provider = g.Key,
                total = g.Count(),
                sent = g.Count(x => x.Status == "Sent" || x.Status == "Delivered"),
                failed = g.Count(x => x.Status == "Failed")
            })
            .OrderByDescending(x => x.total)
            .ToList();

        var recentCampaigns = await _db.BcpBroadcastCampaigns.AsNoTracking()
            .Where(c => targetChannels.Contains(c.Channel))
            .OrderByDescending(c => c.CreatedAtUtc)
            .Take(10)
            .ToListAsync(ct);

        var listsCount = await _db.BcpBroadcastContactLists.CountAsync(ct);
        var contactsCount = await _db.BcpBroadcastContacts.CountAsync(ct);

        return Ok(ApiResponse<object>.SuccessResponse(new
        {
            channel,
            days,
            totalSent,
            totalFailed,
            totalSkipped,
            totalAttempts,
            deliveryRate,
            listsCount,
            contactsCount,
            dailyHistogram,
            statusPie,
            providerBreakdown,
            recentCampaigns
        }, "Channel analytics retrieved."));
    }

    [HttpGet("lists")]
    public async Task<IActionResult> GetLists(CancellationToken ct)
    {
        var lists = await _db.BcpBroadcastContactLists.AsNoTracking()
            .OrderByDescending(l => l.UpdatedAtUtc)
            .Select(l => new
            {
                l.Id,
                l.Name,
                l.Description,
                l.SourceType,
                l.CreatedAtUtc,
                l.UpdatedAtUtc,
                contactCount = l.Contacts.Count,
                emailCount = l.Contacts.Count(c => !string.IsNullOrEmpty(c.Email) && !c.EmailOptOut),
                whatsAppCount = l.Contacts.Count(c => (!string.IsNullOrEmpty(c.WhatsAppNumber) || !string.IsNullOrEmpty(c.PhoneNumber)) && !c.WhatsAppOptOut)
            })
            .ToListAsync(ct);

        return Ok(ApiResponse<object>.SuccessResponse(lists, "Contact lists retrieved."));
    }

    [HttpPost("lists")]
    public async Task<IActionResult> CreateList([FromBody] CreateContactListDto dto, CancellationToken ct)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.Name))
            return BadRequest(ApiResponse<object>.FailureResponse("List name is required."));

        var list = new BcpBroadcastContactList
        {
            Id = Guid.NewGuid(),
            Name = dto.Name.Trim(),
            Description = dto.Description?.Trim(),
            SourceType = "Manual",
            CreatedAtUtc = DateTime.UtcNow,
            UpdatedAtUtc = DateTime.UtcNow
        };
        _db.BcpBroadcastContactLists.Add(list);
        await _db.SaveChangesAsync(ct);

        return Ok(ApiResponse<BcpBroadcastContactList>.SuccessResponse(list, "Contact list created."));
    }

    [HttpDelete("lists/{id:guid}")]
    public async Task<IActionResult> DeleteList(Guid id, CancellationToken ct)
    {
        var list = await _db.BcpBroadcastContactLists.FirstOrDefaultAsync(l => l.Id == id, ct);
        if (list == null) return NotFound(ApiResponse<object>.FailureResponse("List not found."));

        var contacts = await _db.BcpBroadcastContacts.Where(c => c.ContactListId == id).ToListAsync(ct);
        _db.BcpBroadcastContacts.RemoveRange(contacts);
        _db.BcpBroadcastContactLists.Remove(list);
        await _db.SaveChangesAsync(ct);

        return Ok(ApiResponse<object>.SuccessResponse(new { deleted = true }, "Contact list deleted."));
    }

    [HttpGet("lists/{id:guid}/contacts")]
    public async Task<IActionResult> GetListContacts(Guid id, [FromQuery] string? search, [FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default)
    {
        var q = _db.BcpBroadcastContacts.AsNoTracking().Where(c => c.ContactListId == id);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim().ToLower();
            q = q.Where(c =>
                (c.FullName != null && c.FullName.ToLower().Contains(s)) ||
                (c.Email != null && c.Email.ToLower().Contains(s)) ||
                (c.PhoneNumber != null && c.PhoneNumber.Contains(s)) ||
                (c.Tags != null && c.Tags.ToLower().Contains(s)));
        }

        var total = await q.CountAsync(ct);
        var items = await q.OrderByDescending(c => c.CreatedAtUtc)
            .Skip((Math.Max(1, page) - 1) * pageSize)
            .Take(Math.Clamp(pageSize, 1, 200))
            .ToListAsync(ct);

        return Ok(ApiResponse<object>.SuccessResponse(new { total, items }, "Contacts retrieved."));
    }

    [HttpPost("lists/{id:guid}/contacts")]
    public async Task<IActionResult> AddContact(Guid id, [FromBody] AddContactDto dto, CancellationToken ct)
    {
        var list = await _db.BcpBroadcastContactLists.FirstOrDefaultAsync(l => l.Id == id, ct);
        if (list == null) return NotFound(ApiResponse<object>.FailureResponse("List not found."));

        if (string.IsNullOrWhiteSpace(dto.Email) && string.IsNullOrWhiteSpace(dto.PhoneNumber) && string.IsNullOrWhiteSpace(dto.WhatsAppNumber))
            return BadRequest(ApiResponse<object>.FailureResponse("Provide at least an Email, Phone Number, or WhatsApp Number."));

        var contact = new BcpBroadcastContact
        {
            Id = Guid.NewGuid(),
            ContactListId = id,
            FullName = dto.FullName?.Trim(),
            Email = dto.Email?.Trim().ToLowerInvariant(),
            PhoneNumber = dto.PhoneNumber?.Trim(),
            WhatsAppNumber = string.IsNullOrWhiteSpace(dto.WhatsAppNumber) ? dto.PhoneNumber?.Trim() : dto.WhatsAppNumber.Trim(),
            Tags = dto.Tags?.Trim(),
            SourceModule = "Manual",
            CreatedAtUtc = DateTime.UtcNow
        };
        _db.BcpBroadcastContacts.Add(contact);
        list.UpdatedAtUtc = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        return Ok(ApiResponse<BcpBroadcastContact>.SuccessResponse(contact, "Contact added."));
    }

    [HttpPost("lists/{id:guid}/import-csv")]
    public async Task<IActionResult> ImportCsvRows(Guid id, [FromBody] ImportContactsDto dto, CancellationToken ct)
    {
        var list = await _db.BcpBroadcastContactLists.FirstOrDefaultAsync(l => l.Id == id, ct);
        if (list == null) return NotFound(ApiResponse<object>.FailureResponse("List not found."));
        if (dto?.Contacts == null || dto.Contacts.Count == 0)
            return BadRequest(ApiResponse<object>.FailureResponse("No contacts provided."));

        var existingEmails = await _db.BcpBroadcastContacts
            .Where(c => c.ContactListId == id && c.Email != null)
            .Select(c => c.Email!.ToLower())
            .ToHashSetAsync(ct);
        var existingPhones = await _db.BcpBroadcastContacts
            .Where(c => c.ContactListId == id && c.PhoneNumber != null)
            .Select(c => c.PhoneNumber!)
            .ToHashSetAsync(ct);

        int added = 0;
        foreach (var row in dto.Contacts.Take(5000))
        {
            var email = row.Email?.Trim().ToLowerInvariant();
            var phone = row.PhoneNumber?.Trim();
            if (string.IsNullOrWhiteSpace(email) && string.IsNullOrWhiteSpace(phone)) continue;
            if (!string.IsNullOrWhiteSpace(email) && existingEmails.Contains(email) &&
                (string.IsNullOrWhiteSpace(phone) || existingPhones.Contains(phone)))
                continue;

            _db.BcpBroadcastContacts.Add(new BcpBroadcastContact
            {
                Id = Guid.NewGuid(),
                ContactListId = id,
                FullName = row.FullName?.Trim(),
                Email = email,
                PhoneNumber = phone,
                WhatsAppNumber = string.IsNullOrWhiteSpace(row.WhatsAppNumber) ? phone : row.WhatsAppNumber.Trim(),
                Tags = row.Tags?.Trim(),
                SourceModule = "Csv",
                CreatedAtUtc = DateTime.UtcNow
            });
            if (!string.IsNullOrWhiteSpace(email)) existingEmails.Add(email);
            if (!string.IsNullOrWhiteSpace(phone)) existingPhones.Add(phone);
            added++;
        }

        list.UpdatedAtUtc = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);

        return Ok(ApiResponse<object>.SuccessResponse(new { added }, $"Imported {added} contact(s)."));
    }

    [HttpDelete("contacts/{id:guid}")]
    public async Task<IActionResult> DeleteContact(Guid id, CancellationToken ct)
    {
        var contact = await _db.BcpBroadcastContacts.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (contact == null) return NotFound(ApiResponse<object>.FailureResponse("Contact not found."));
        _db.BcpBroadcastContacts.Remove(contact);
        await _db.SaveChangesAsync(ct);
        return Ok(ApiResponse<object>.SuccessResponse(new { deleted = true }, "Contact deleted."));
    }

    [HttpPatch("contacts/{id:guid}/opt-out")]
    public async Task<IActionResult> UpdateOptOut(Guid id, [FromBody] UpdateOptOutDto dto, CancellationToken ct)
    {
        var contact = await _db.BcpBroadcastContacts.FirstOrDefaultAsync(c => c.Id == id, ct);
        if (contact == null) return NotFound(ApiResponse<object>.FailureResponse("Contact not found."));

        if (dto.EmailOptOut.HasValue) contact.EmailOptOut = dto.EmailOptOut.Value;
        if (dto.WhatsAppOptOut.HasValue) contact.WhatsAppOptOut = dto.WhatsAppOptOut.Value;
        if (dto.PushOptOut.HasValue) contact.PushOptOut = dto.PushOptOut.Value;
        await _db.SaveChangesAsync(ct);

        return Ok(ApiResponse<BcpBroadcastContact>.SuccessResponse(contact, "Opt-out preferences updated."));
    }

    [HttpGet("sync-sources")]
    public async Task<IActionResult> GetSyncSources(CancellationToken ct)
    {
        var tenantKey = _tenantProvider.CurrentTenant ?? string.Empty;
        var activeFeatures = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        if (!string.IsNullOrWhiteSpace(tenantKey))
        {
            foreach (var code in new[] { "bcp-store-ecommerce", "bcp-shift-workforce", "bcp-recruitment-hiring", "bcp-committees" })
            {
                try
                {
                    if (await _featureGate.IsFeatureActiveAsync(tenantKey, code, ct))
                        activeFeatures.Add(code);
                }
                catch { }
            }
        }

        var sources = new List<object>();

        // 1. Store Customers (bcp-store-ecommerce)
        if (activeFeatures.Contains("bcp-store-ecommerce"))
        {
            int count = 0;
            try { count = await _db.BcpProductOrders.AsNoTracking().Where(o => o.CustomerEmail != null || o.CustomerPhone != null).Select(o => o.CustomerEmail ?? o.CustomerPhone).Distinct().CountAsync(ct); } catch { }
            sources.Add(new
            {
                key = "store-customers",
                label = "Store Customers",
                icon = "storefront",
                count,
                supportsDays = true,
                filters = Array.Empty<object>()
            });
        }

        // 2. Workforce / Shift Staff (bcp-shift-workforce)
        if (activeFeatures.Contains("bcp-shift-workforce"))
        {
            int count = 0;
            try { count = await _db.BcpShiftStaffProfiles.AsNoTracking().CountAsync(ct); } catch { }
            sources.Add(new
            {
                key = "workforce-staff",
                label = "Workforce & Shift Staff",
                icon = "badge",
                count,
                supportsDays = false,
                filters = Array.Empty<object>()
            });
        }

        // 3. Recruitment / Job Applicants (bcp-recruitment-hiring)
        if (activeFeatures.Contains("bcp-recruitment-hiring"))
        {
            int count = 0;
            var jobs = new List<object>();
            try
            {
                count = await _db.BcpJobApplicants.AsNoTracking().CountAsync(ct);
                jobs = await _db.BcpJobPostings.AsNoTracking()
                    .OrderByDescending(j => j.Id)
                    .Select(j => (object)new { id = j.Id.ToString(), label = j.Title ?? "Job Posting" })
                    .ToListAsync(ct);
            }
            catch { }
            sources.Add(new
            {
                key = "job-applicants",
                label = "Job Applicants",
                icon = "work",
                count,
                supportsDays = false,
                filters = jobs
            });
        }

        // 4. Committees / Sub-Groups (bcp-committees)
        if (activeFeatures.Contains("bcp-committees"))
        {
            int count = 0;
            var committees = new List<object>();
            try
            {
                count = await _db.BcpCommitteeMembers.AsNoTracking().Select(m => m.UserProfileId).Distinct().CountAsync(ct);
                committees = await _db.BcpCommittees.AsNoTracking()
                    .OrderBy(c => c.Name)
                    .Select(c => (object)new { id = c.Id.ToString(), label = c.Name })
                    .ToListAsync(ct);
            }
            catch { }
            sources.Add(new
            {
                key = "committees",
                label = "Committee Members",
                icon = "diversity_3",
                count,
                supportsDays = false,
                filters = committees
            });
        }

        // 5. Workspace User Directory (always available)
        int dirCount = 0;
        var categories = new List<object>();
        try
        {
            dirCount = await _db.Users.AsNoTracking().CountAsync(ct);
            categories = await _db.BcpUserCategories.AsNoTracking()
                .OrderBy(c => c.Name)
                .Select(c => (object)new { id = c.Id.ToString(), label = c.Name ?? "Category" })
                .ToListAsync(ct);
        }
        catch { }
        sources.Add(new
        {
            key = "directory",
            label = "Workspace Users",
            icon = "groups",
            count = dirCount,
            supportsDays = false,
            filters = categories
        });

        return Ok(ApiResponse<object>.SuccessResponse(new { sources }, "Active feature sync sources retrieved."));
    }

    [HttpPost("lists/{id:guid}/sync")]
    public async Task<IActionResult> SyncFromFeature(Guid id, [FromBody] SyncFeatureContactsDto dto, CancellationToken ct)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.Source))
            return BadRequest(ApiResponse<object>.FailureResponse("Source is required."));

        var list = await _db.BcpBroadcastContactLists.FirstOrDefaultAsync(l => l.Id == id, ct);
        if (list == null) return NotFound(ApiResponse<object>.FailureResponse("List not found."));

        var candidates = new List<(string? Name, string? Email, string? Phone, string? UserId, string Tag, string Module)>();
        var src = dto.Source.Trim().ToLowerInvariant();

        if (src == "store-customers")
        {
            var q = _db.BcpProductOrders.AsNoTracking()
                .Where(o => (o.CustomerEmail != null && o.CustomerEmail != "") || (o.CustomerPhone != null && o.CustomerPhone != ""));
            if (dto.Days.HasValue && dto.Days.Value > 0)
            {
                var cutoff = DateTime.UtcNow.AddDays(-dto.Days.Value);
                q = q.Where(o => o.CreatedAtUtc >= cutoff);
            }
            var rows = await q.OrderByDescending(o => o.CreatedAtUtc)
                .Select(o => new { o.CustomerName, o.CustomerEmail, o.CustomerPhone })
                .ToListAsync(ct);
            foreach (var r in rows) candidates.Add((r.CustomerName, r.CustomerEmail, r.CustomerPhone, null, "store-customer", "StoreCustomers"));
        }
        else if (src == "workforce-staff")
        {
            var staffIds = await _db.BcpShiftStaffProfiles.AsNoTracking().Select(s => s.UserId).Distinct().ToListAsync(ct);
            var users = await _db.Users.AsNoTracking().Where(u => staffIds.Contains(u.Id))
                .Select(u => new { u.Id, u.FirstName, u.LastName, u.Email, u.PhoneNumber }).ToListAsync(ct);
            foreach (var u in users) candidates.Add(($"{u.FirstName} {u.LastName}".Trim(), u.Email, u.PhoneNumber, u.Id, "workforce-staff", "WorkforceStaff"));
        }
        else if (src == "job-applicants")
        {
            var q = _db.BcpJobApplicants.AsNoTracking().AsQueryable();
            if (Guid.TryParse(dto.FilterId, out var jobId)) q = q.Where(a => a.BcpJobPostingId == jobId);
            var rows = await q.Select(a => new { a.FirstName, a.LastName, a.Email, a.Phone }).ToListAsync(ct);
            foreach (var r in rows) candidates.Add(($"{r.FirstName} {r.LastName}".Trim(), r.Email, r.Phone, null, "job-applicant", "JobApplicants"));
        }
        else if (src == "committees")
        {
            var q = _db.BcpCommitteeMembers.AsNoTracking().AsQueryable();
            if (Guid.TryParse(dto.FilterId, out var committeeId)) q = q.Where(m => m.CommitteeId == committeeId);
            var memberIds = await q.Select(m => m.UserProfileId).Distinct().ToListAsync(ct);
            var users = await _db.Users.AsNoTracking().Where(u => memberIds.Contains(u.Id))
                .Select(u => new { u.Id, u.FirstName, u.LastName, u.Email, u.PhoneNumber }).ToListAsync(ct);
            foreach (var u in users) candidates.Add(($"{u.FirstName} {u.LastName}".Trim(), u.Email, u.PhoneNumber, u.Id, "committee-member", "Committees"));
        }
        else if (src == "directory")
        {
            var q = _db.Users.AsNoTracking().AsQueryable();
            if (Guid.TryParse(dto.FilterId, out var catId)) q = q.Where(u => u.BcpUserCategoryId == catId);
            var users = await q.Select(u => new { u.Id, u.FirstName, u.LastName, u.Email, u.PhoneNumber }).ToListAsync(ct);
            foreach (var u in users) candidates.Add(($"{u.FirstName} {u.LastName}".Trim(), u.Email, u.PhoneNumber, u.Id, "directory", "UserDirectory"));
        }
        else
        {
            return BadRequest(ApiResponse<object>.FailureResponse($"Unsupported sync source '{dto.Source}'."));
        }

        int added = await AppendUniqueContactsAsync(list, candidates, ct);
        return Ok(ApiResponse<object>.SuccessResponse(new { added }, $"Imported {added} new contact(s) from {src}."));
    }

    private async Task<int> AppendUniqueContactsAsync(
        BcpBroadcastContactList list,
        List<(string? Name, string? Email, string? Phone, string? UserId, string Tag, string Module)> candidates,
        CancellationToken ct)
    {
        var existingEmails = await _db.BcpBroadcastContacts.Where(c => c.ContactListId == list.Id && c.Email != null).Select(c => c.Email!.ToLower()).ToHashSetAsync(ct);
        var existingPhones = await _db.BcpBroadcastContacts.Where(c => c.ContactListId == list.Id && c.PhoneNumber != null).Select(c => c.PhoneNumber!).ToHashSetAsync(ct);

        int added = 0;
        foreach (var item in candidates)
        {
            var email = item.Email?.Trim().ToLowerInvariant();
            var phone = item.Phone?.Trim();
            if (string.IsNullOrWhiteSpace(email) && string.IsNullOrWhiteSpace(phone)) continue;
            if ((!string.IsNullOrWhiteSpace(email) && existingEmails.Contains(email)) ||
                (!string.IsNullOrWhiteSpace(phone) && existingPhones.Contains(phone)))
                continue;

            _db.BcpBroadcastContacts.Add(new BcpBroadcastContact
            {
                Id = Guid.NewGuid(),
                ContactListId = list.Id,
                FullName = item.Name?.Trim(),
                Email = email,
                PhoneNumber = phone,
                WhatsAppNumber = phone,
                ExternalUserId = item.UserId,
                Tags = item.Tag,
                SourceModule = item.Module,
                CreatedAtUtc = DateTime.UtcNow
            });
            if (!string.IsNullOrWhiteSpace(email)) existingEmails.Add(email);
            if (!string.IsNullOrWhiteSpace(phone)) existingPhones.Add(phone);
            added++;
        }

        list.UpdatedAtUtc = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
        return added;
    }

    [HttpPost("lists/{id:guid}/sync/store-customers")]
    public Task<IActionResult> SyncStoreCustomers(Guid id, CancellationToken ct) =>
        SyncFromFeature(id, new SyncFeatureContactsDto { Source = "store-customers" }, ct);

    [HttpPost("lists/{id:guid}/sync/workforce-staff")]
    public Task<IActionResult> SyncWorkforceStaff(Guid id, CancellationToken ct) =>
        SyncFromFeature(id, new SyncFeatureContactsDto { Source = "workforce-staff" }, ct);

    [HttpPost("lists/{id:guid}/sync/directory")]
    public Task<IActionResult> SyncDirectoryUsers(Guid id, CancellationToken ct) =>
        SyncFromFeature(id, new SyncFeatureContactsDto { Source = "directory" }, ct);

    [HttpPost("send")]
    public async Task<IActionResult> SendCampaign([FromBody] SendBroadcastDto dto, CancellationToken ct)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.Channel))
            return BadRequest(ApiResponse<object>.FailureResponse("Channel is required."));

        var channel = dto.Channel.Trim();
        var settings = await _db.BcpBroadcastSettings.FirstOrDefaultAsync(ct);
        if (settings == null)
        {
            settings = new BcpBroadcastSettings { Id = Guid.NewGuid() };
            _db.BcpBroadcastSettings.Add(settings);
            await _db.SaveChangesAsync(ct);
        }

        var tenantKey = _tenantProvider.CurrentTenant;
        Guid? masterTenantId = null;
        if (!string.IsNullOrWhiteSpace(tenantKey))
        {
            var t = await _masterDb.MasterTenantCatalogs.AsNoTracking().FirstOrDefaultAsync(x => x.TenantKey == tenantKey, ct);
            masterTenantId = t?.Id;
        }

        // Gather recipients
        var listContacts = dto.ContactListId.HasValue
            ? await _db.BcpBroadcastContacts.AsNoTracking().Where(c => c.ContactListId == dto.ContactListId.Value).ToListAsync(ct)
            : new List<BcpBroadcastContact>();

        var manualList = (dto.ManualRecipients ?? string.Empty)
            .Split(new[] { ',', ';', '\n', '\r' }, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .ToList();

        var campaign = new BcpBroadcastCampaign
        {
            Id = Guid.NewGuid(),
            Channel = channel,
            Title = string.IsNullOrWhiteSpace(dto.Title) ? $"{channel} Broadcast" : dto.Title.Trim(),
            Subject = dto.Subject?.Trim(),
            Body = dto.Body ?? string.Empty,
            TemplateName = dto.TemplateName?.Trim(),
            ContactListId = dto.ContactListId,
            TargetLabel = dto.ContactListId.HasValue ? "Contact List" : "Manual Recipients",
            CreatedByEmail = User.FindFirstValue(ClaimTypes.Email),
            CreatedAtUtc = DateTime.UtcNow,
            SentAtUtc = DateTime.UtcNow
        };
        _db.BcpBroadcastCampaigns.Add(campaign);

        int sent = 0, failed = 0, total = 0, unitsConsumed = 0;

        if (channel.Equals("Push", StringComparison.OrdinalIgnoreCase))
        {
            var extIds = listContacts.Where(c => !c.PushOptOut && !string.IsNullOrWhiteSpace(c.ExternalUserId)).Select(c => c.ExternalUserId!).ToList();
            total = Math.Max(1, extIds.Count);
            var pushRes = await _dispatcher.SendPlatformPushAsync(campaign.Title, campaign.Body, dto.LaunchUrl, extIds.Count > 0 ? extIds : null, ct);
            _db.BcpBroadcastLogs.Add(new BcpBroadcastLog
            {
                CampaignId = campaign.Id,
                Channel = "Push",
                Recipient = extIds.Count > 0 ? $"{extIds.Count} targeted subscriber(s)" : "All Subscribed Devices",
                Provider = pushRes.Provider,
                Status = pushRes.Success ? "Sent" : "Failed",
                ProviderMessageId = pushRes.ProviderMessageId,
                ErrorMessage = pushRes.ErrorMessage
            });
            if (pushRes.Success) sent = total; else failed = total;
        }
        else if (channel.Equals("InApp", StringComparison.OrdinalIgnoreCase))
        {
            var targetUserIds = listContacts.Where(c => !string.IsNullOrWhiteSpace(c.ExternalUserId)).Select(c => c.ExternalUserId!).Distinct().ToList();
            if (targetUserIds.Count == 0)
            {
                targetUserIds = await _db.Users.AsNoTracking().Select(u => u.Id).Take(500).ToListAsync(ct);
            }
            total = targetUserIds.Count;
            foreach (var uid in targetUserIds)
            {
                _db.BcpNotifications.Add(new BcpNotification
                {
                    UserId = uid,
                    Title = campaign.Title,
                    Message = campaign.Body,
                    ActionUrl = dto.LaunchUrl,
                    Module = "Broadcast",
                    Icon = "campaign",
                    IsRead = false,
                    CreatedAt = DateTime.UtcNow
                });
            }
            _db.BcpBroadcastLogs.Add(new BcpBroadcastLog
            {
                CampaignId = campaign.Id,
                Channel = "InApp",
                Recipient = $"{total} Workspace User(s)",
                Provider = "PlatformInApp",
                Status = "Sent"
            });
            sent = total;
        }
        else
        {
            // Email & WhatsApp per-recipient dispatch
            var targets = new List<(string Address, string? Name, Guid? ContactId, bool OptOut)>();
            foreach (var c in listContacts)
            {
                if (channel.Equals("Email", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(c.Email))
                    targets.Add((c.Email, c.FullName, c.Id, c.EmailOptOut));
                else if (channel.Equals("WhatsApp", StringComparison.OrdinalIgnoreCase) && (!string.IsNullOrWhiteSpace(c.WhatsAppNumber) || !string.IsNullOrWhiteSpace(c.PhoneNumber)))
                    targets.Add(((c.WhatsAppNumber ?? c.PhoneNumber)!, c.FullName, c.Id, c.WhatsAppOptOut));
            }
            foreach (var m in manualList)
            {
                if (!targets.Any(t => t.Address.Equals(m, StringComparison.OrdinalIgnoreCase)))
                    targets.Add((m, null, null, false));
            }

            if (targets.Count == 0)
                return BadRequest(ApiResponse<object>.FailureResponse($"No valid {channel} recipients found."));

            total = targets.Count;
            foreach (var target in targets)
            {
                if (target.OptOut)
                {
                    _db.BcpBroadcastLogs.Add(new BcpBroadcastLog
                    {
                        CampaignId = campaign.Id,
                        Channel = channel,
                        Recipient = target.Address,
                        RecipientName = target.Name,
                        Provider = channel,
                        Status = "SkippedOptOut",
                        ErrorMessage = "Recipient opted out of this channel."
                    });
                    continue;
                }

                BroadcastDispatchResult res;
                if (channel.Equals("Email", StringComparison.OrdinalIgnoreCase))
                {
                    var html = campaign.Body;
                    if (settings.IncludeUnsubscribeFooter && target.ContactId.HasValue)
                    {
                        var token = Uri.EscapeDataString(_dispatcher.Protect($"{target.ContactId.Value}|email"));
                        var unsubUrl = $"{Request.Scheme}://{Request.Host}/api/BroadcastPublicApi/unsubscribe?token={token}";
                        html += $"<hr style='margin-top:24px;border:none;border-top:1px solid #e2e8f0;'/><p style='font-size:12px;color:#64748b;'>Don't want these emails? <a href='{unsubUrl}'>Unsubscribe</a></p>";
                    }
                    res = await _dispatcher.SendEmailAsync(settings, target.Address, target.Name, campaign.Subject ?? campaign.Title, html, ct);
                }
                else
                {
                    res = await _dispatcher.SendWhatsAppTemplateAsync(settings, target.Address, dto.TemplateName ?? "hello_world", dto.LanguageCode ?? "en_US", dto.TemplateParams, ct);
                }

                if (res.Success) sent++; else failed++;
                unitsConsumed += res.UnitsCharged;

                _db.BcpBroadcastLogs.Add(new BcpBroadcastLog
                {
                    CampaignId = campaign.Id,
                    Channel = channel,
                    Recipient = target.Address,
                    RecipientName = target.Name,
                    Provider = res.Provider,
                    Status = res.Success ? "Sent" : "Failed",
                    ProviderMessageId = res.ProviderMessageId,
                    ErrorMessage = res.ErrorMessage,
                    UnitsCharged = res.UnitsCharged
                });
            }
        }

        campaign.TotalRecipients = total;
        campaign.SentCount = sent;
        campaign.FailedCount = failed;
        campaign.UnitsConsumed = unitsConsumed;
        campaign.Status = failed == 0 ? "Completed" : (sent == 0 ? "Failed" : "Partial");

        await _db.SaveChangesAsync(ct);

        return Ok(ApiResponse<object>.SuccessResponse(new
        {
            campaignId = campaign.Id,
            status = campaign.Status,
            totalRecipients = total,
            sentCount = sent,
            failedCount = failed,
            unitsConsumed
        }, $"Broadcast processed: {sent} sent, {failed} failed."));
    }

    [HttpGet("logs")]
    public async Task<IActionResult> GetLogs([FromQuery] string? channel, [FromQuery] string? status, [FromQuery] string? search, [FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default)
    {
        var q = _db.BcpBroadcastLogs.AsNoTracking().Include(l => l.Campaign).AsQueryable();
        if (!string.IsNullOrWhiteSpace(channel) && !channel.Equals("All", StringComparison.OrdinalIgnoreCase))
            q = q.Where(l => l.Channel == channel);
        if (!string.IsNullOrWhiteSpace(status) && !status.Equals("All", StringComparison.OrdinalIgnoreCase))
            q = q.Where(l => l.Status == status);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim().ToLower();
            q = q.Where(l => l.Recipient.ToLower().Contains(s) || (l.ErrorMessage != null && l.ErrorMessage.ToLower().Contains(s)));
        }

        var total = await q.CountAsync(ct);
        var items = await q.OrderByDescending(l => l.CreatedAtUtc)
            .Skip((Math.Max(1, page) - 1) * pageSize)
            .Take(Math.Clamp(pageSize, 1, 200))
            .Select(l => new
            {
                l.Id,
                l.CampaignId,
                campaignTitle = l.Campaign != null ? l.Campaign.Title : string.Empty,
                l.Channel,
                l.Recipient,
                l.RecipientName,
                l.Provider,
                l.Status,
                l.ProviderMessageId,
                l.ErrorMessage,
                l.UnitsCharged,
                l.CreatedAtUtc
            })
            .ToListAsync(ct);

        return Ok(ApiResponse<object>.SuccessResponse(new { total, items }, "Broadcast logs retrieved."));
    }
}

public sealed class CreateContactListDto { public string Name { get; set; } = string.Empty; public string? Description { get; set; } }
public sealed class AddContactDto { public string? FullName { get; set; } public string? Email { get; set; } public string? PhoneNumber { get; set; } public string? WhatsAppNumber { get; set; } public string? Tags { get; set; } }
public sealed class ImportContactsDto { public List<AddContactDto> Contacts { get; set; } = new(); }
public sealed class UpdateOptOutDto { public bool? EmailOptOut { get; set; } public bool? WhatsAppOptOut { get; set; } public bool? PushOptOut { get; set; } }
public sealed class SyncFeatureContactsDto { public string Source { get; set; } = string.Empty; public string? FilterId { get; set; } public int? Days { get; set; } }

public sealed class SendBroadcastDto
{
    public string Channel { get; set; } = "Email";
    public string? Title { get; set; }
    public string? Subject { get; set; }
    public string? Body { get; set; }
    public string? TemplateName { get; set; }
    public string? LanguageCode { get; set; }
    public List<string>? TemplateParams { get; set; }
    public string? LaunchUrl { get; set; }
    public Guid? ContactListId { get; set; }
    public string? ManualRecipients { get; set; }
}
