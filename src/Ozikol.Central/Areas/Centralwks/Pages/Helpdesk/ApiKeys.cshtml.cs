using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.EntityFrameworkCore;
using Ozikol.MasterDomain.Help;
using Ozikol.MasterDomain.Models;
using Ozikol.MasterPersistence.EF.MasterSQL;

namespace Ozikol.Central.Areas.Centralwks.Pages.Helpdesk
{
    [Authorize]
    public class ApiKeysModel : PageModel
    {
        private readonly MasterCatalogDbContext _masterDb;

        public ApiKeysModel(MasterCatalogDbContext masterDb)
        {
            _masterDb = masterDb;
        }

        public List<MasterHelpAuthoringKey> Keys { get; set; } = new();

        [BindProperty]
        public string NewLabel { get; set; } = "Live Docs Sync";

        [BindProperty]
        public int? ExpiryDays { get; set; }

        public string? NewlyGeneratedRawKey { get; set; }
        public string? StatusMessage { get; set; }

        public async Task OnGetAsync()
        {
            Keys = await _masterDb.MasterHelpAuthoringKeys
                .AsNoTracking()
                .OrderByDescending(k => k.CreatedAtUtc)
                .ToListAsync();
        }

        public async Task<IActionResult> OnPostGenerateAsync()
        {
            var (rawKey, prefix, hash) = HelpAuthoringKeyHelper.GenerateKey();
            var entity = new MasterHelpAuthoringKey
            {
                Id = Guid.NewGuid(),
                Label = string.IsNullOrWhiteSpace(NewLabel) ? "Live Docs Sync" : NewLabel.Trim(),
                KeyPrefix = prefix,
                KeyHash = hash,
                IsActive = true,
                ExpiresAtUtc = ExpiryDays.HasValue && ExpiryDays.Value > 0 ? DateTime.UtcNow.AddDays(ExpiryDays.Value) : null,
                CreatedBy = User.Identity?.Name ?? "CentralAdmin",
                CreatedAtUtc = DateTime.UtcNow
            };

            _masterDb.MasterHelpAuthoringKeys.Add(entity);
            await _masterDb.SaveChangesAsync();

            NewlyGeneratedRawKey = rawKey;
            StatusMessage = "Security code generated. Copy it now — it will not be shown again.";
            await OnGetAsync();
            return Page();
        }

        public async Task<IActionResult> OnPostRevokeAsync(Guid id)
        {
            var key = await _masterDb.MasterHelpAuthoringKeys.FirstOrDefaultAsync(k => k.Id == id);
            if (key != null)
            {
                key.IsActive = false;
                await _masterDb.SaveChangesAsync();
                StatusMessage = $"Security code '{key.Label}' ({key.KeyPrefix}...) has been revoked.";
            }
            await OnGetAsync();
            return Page();
        }
    }
}
