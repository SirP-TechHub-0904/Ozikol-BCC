using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Ozikol.MasterDomain.Models;
using Ozikol.MasterDomain.Security;
using Ozikol.MasterPersistence.EF.MasterSQL;
using Ozikol_BCC.Application.Configuration;
using Ozikol_BCC.Application.Services.Cloudflare;

namespace Ozikol.Central.Areas.Centralwks.Pages.AlertTones
{
    /// <summary>
    /// Ozikol Central management page for uploading, previewing, categorizing, and distributing
    /// shared platform alert tones / ringtones across all tenant workspaces via Cloudflare R2.
    /// </summary>
    [Authorize(Roles = "SuperAdmin,Admin")]
    public class IndexModel : PageModel
    {
        private readonly MasterCatalogDbContext _masterDb;
        private readonly IConfiguration _configuration;
        private readonly IWebHostEnvironment _env;
        private readonly ILogger<CloudflareR2StorageService> _r2Logger;

        /// <summary>Maximum permitted audio file size (3 MB).</summary>
        public const long MaxAudioBytes = 3L * 1024 * 1024;

        /// <summary>Supported alert tone categories shared across all platform modules.</summary>
        public static readonly string[] AllowedCategories = { "Order", "Shift", "Chat", "Support", "General" };

        /// <summary>Initializes a new instance of the <see cref="IndexModel"/> class.</summary>
        public IndexModel(
            MasterCatalogDbContext masterDb,
            IConfiguration configuration,
            IWebHostEnvironment env,
            ILogger<CloudflareR2StorageService> r2Logger)
        {
            _masterDb = masterDb;
            _configuration = configuration;
            _env = env;
            _r2Logger = r2Logger;
        }

        /// <summary>All uploaded alert tones ordered by category and sort order.</summary>
        public List<MasterAlertTone> Tones { get; set; } = new();

        /// <summary>Optional category filter from query string.</summary>
        [BindProperty(SupportsGet = true)]
        public string? CategoryFilter { get; set; }

        /// <summary>Success feedback banner.</summary>
        [TempData]
        public string? StatusMessage { get; set; }

        /// <summary>Error feedback banner.</summary>
        [TempData]
        public string? ErrorMessage { get; set; }

        /// <summary>Indicates whether Cloudflare R2 is configured in Central Platform Settings.</summary>
        public bool IsR2Configured { get; set; }

        /// <summary>Loads all platform alert tones.</summary>
        public async Task OnGetAsync()
        {
            var r2 = await BuildR2ServiceAsync();
            IsR2Configured = r2.IsConfigured();

            var query = _masterDb.MasterAlertTones.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(CategoryFilter) && !CategoryFilter.Equals("all", StringComparison.OrdinalIgnoreCase))
            {
                query = query.Where(t => t.Category == CategoryFilter);
            }

            Tones = await query
                .OrderBy(t => t.Category)
                .ThenByDescending(t => t.IsDefaultForCategory)
                .ThenBy(t => t.SortOrder)
                .ThenByDescending(t => t.CreatedAtUtc)
                .ToListAsync();
        }

        /// <summary>Security-validates and uploads a new ringtone/alert tone to Cloudflare R2.</summary>
        public async Task<IActionResult> OnPostUploadAsync(
            string name,
            string category,
            string? description,
            bool isDefaultForCategory,
            IFormFile? audioFile)
        {
            if (string.IsNullOrWhiteSpace(name))
            {
                ErrorMessage = "Tone name is required.";
                return RedirectToPage();
            }

            if (audioFile == null || audioFile.Length == 0)
            {
                ErrorMessage = "Please choose an audio file (.mp3, .wav, .ogg, or .m4a).";
                return RedirectToPage();
            }

            if (audioFile.Length > MaxAudioBytes)
            {
                ErrorMessage = "Audio file exceeds the 3 MB limit.";
                return RedirectToPage();
            }

            var safeFileName = Path.GetFileName((audioFile.FileName ?? string.Empty).Replace('\\', '/'));
            if (string.IsNullOrWhiteSpace(safeFileName) || safeFileName.Contains(".."))
            {
                ErrorMessage = "Invalid audio filename.";
                return RedirectToPage();
            }

            var ext = Path.GetExtension(safeFileName).ToLowerInvariant();
            var verifiedMime = await ValidateAudioMagicBytesAsync(audioFile, ext);
            if (verifiedMime == null)
            {
                ErrorMessage = "Security check rejected this file. Only genuine MP3, WAV, OGG, or M4A audio files are allowed.";
                return RedirectToPage();
            }

            var normalizedCategory = AllowedCategories.FirstOrDefault(c => c.Equals(category?.Trim(), StringComparison.OrdinalIgnoreCase)) ?? "Order";
            var baseSlug = Regex.Replace(name.Trim().ToLowerInvariant(), @"[^a-z0-9]+", "-").Trim('-');
            if (string.IsNullOrWhiteSpace(baseSlug)) baseSlug = "tone";
            var slug = baseSlug;
            int suffix = 1;
            while (await _masterDb.MasterAlertTones.AnyAsync(t => t.Slug == slug))
            {
                slug = $"{baseSlug}-{suffix++}";
            }

            string fileUrl;
            string? storageKey = null;

            var r2 = await BuildR2ServiceAsync();
            if (r2.IsConfigured())
            {
                await using var uploadStream = audioFile.OpenReadStream();
                var uploadResult = await r2.UploadAssetAsync(uploadStream, safeFileName, verifiedMime, "platform/alert-tones");
                if (!uploadResult.Success || string.IsNullOrWhiteSpace(uploadResult.Url))
                {
                    ErrorMessage = $"Cloudflare R2 upload failed: {uploadResult.Message}";
                    return RedirectToPage();
                }

                fileUrl = uploadResult.Url;
                storageKey = uploadResult.Key;
            }
            else
            {
                // Local development fallback if Cloudflare R2 is not configured yet
                var localDir = Path.Combine(_env.WebRootPath, "alert-tones");
                Directory.CreateDirectory(localDir);
                var localFileName = $"{slug}-{Guid.NewGuid().ToString("N")[..8]}{ext}";
                var fullPath = Path.Combine(localDir, localFileName);
                await using (var fs = System.IO.File.Create(fullPath))
                {
                    await audioFile.CopyToAsync(fs);
                }
                fileUrl = $"{Request.Scheme}://{Request.Host}/alert-tones/{localFileName}";
                storageKey = $"local:{localFileName}";
            }

            if (isDefaultForCategory)
            {
                var existingDefaults = await _masterDb.MasterAlertTones
                    .Where(t => t.Category == normalizedCategory && t.IsDefaultForCategory)
                    .ToListAsync();
                foreach (var d in existingDefaults) d.IsDefaultForCategory = false;
            }

            var tone = new MasterAlertTone
            {
                Id = Guid.CreateVersion7(),
                Name = name.Trim(),
                Slug = slug,
                Category = normalizedCategory,
                Description = string.IsNullOrWhiteSpace(description) ? null : description.Trim(),
                FileUrl = fileUrl,
                StorageKey = storageKey,
                ContentType = verifiedMime,
                FileSizeBytes = audioFile.Length,
                IsDefaultForCategory = isDefaultForCategory,
                IsActive = true,
                CreatedAtUtc = DateTime.UtcNow
            };

            _masterDb.MasterAlertTones.Add(tone);
            await _masterDb.SaveChangesAsync();

            StatusMessage = $"Alert tone '{tone.Name}' uploaded and published for all tenants.";
            return RedirectToPage();
        }

        /// <summary>Sets the specified alert tone as the default for its category.</summary>
        public async Task<IActionResult> OnPostSetDefaultAsync(Guid id)
        {
            var tone = await _masterDb.MasterAlertTones.FirstOrDefaultAsync(t => t.Id == id);
            if (tone == null)
            {
                ErrorMessage = "Alert tone not found.";
                return RedirectToPage();
            }

            var others = await _masterDb.MasterAlertTones
                .Where(t => t.Category == tone.Category && t.IsDefaultForCategory)
                .ToListAsync();
            foreach (var o in others) o.IsDefaultForCategory = false;

            tone.IsDefaultForCategory = true;
            tone.IsActive = true;
            await _masterDb.SaveChangesAsync();

            StatusMessage = $"'{tone.Name}' is now the platform default for {tone.Category} alerts.";
            return RedirectToPage();
        }

        /// <summary>Toggles active visibility of an alert tone across tenants.</summary>
        public async Task<IActionResult> OnPostToggleActiveAsync(Guid id)
        {
            var tone = await _masterDb.MasterAlertTones.FirstOrDefaultAsync(t => t.Id == id);
            if (tone == null) return RedirectToPage();

            tone.IsActive = !tone.IsActive;
            await _masterDb.SaveChangesAsync();

            StatusMessage = tone.IsActive
                ? $"Alert tone '{tone.Name}' activated."
                : $"Alert tone '{tone.Name}' paused.";
            return RedirectToPage();
        }

        /// <summary>Deletes an alert tone record and cleans up its Cloudflare R2 / local file.</summary>
        public async Task<IActionResult> OnPostDeleteAsync(Guid id)
        {
            var tone = await _masterDb.MasterAlertTones.FirstOrDefaultAsync(t => t.Id == id);
            if (tone == null) return RedirectToPage();

            if (!string.IsNullOrWhiteSpace(tone.StorageKey))
            {
                if (tone.StorageKey.StartsWith("local:", StringComparison.Ordinal))
                {
                    var localPath = Path.Combine(_env.WebRootPath, "alert-tones", tone.StorageKey["local:".Length..]);
                    if (System.IO.File.Exists(localPath))
                    {
                        try { System.IO.File.Delete(localPath); } catch { }
                    }
                }
                else
                {
                    var r2 = await BuildR2ServiceAsync();
                    if (r2.IsConfigured())
                    {
                        await r2.DeleteAssetAsync(tone.StorageKey);
                    }
                }
            }

            _masterDb.MasterAlertTones.Remove(tone);
            await _masterDb.SaveChangesAsync();

            StatusMessage = $"Alert tone '{tone.Name}' deleted.";
            return RedirectToPage();
        }

        private async Task<CloudflareR2StorageService> BuildR2ServiceAsync()
        {
            var settings = new CloudflareR2Settings();
            _configuration.GetSection("CloudflareR2").Bind(settings);

            try
            {
                var ps = await _masterDb.MasterPlatformSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Id == 1);
                if (ps != null)
                {
                    if (!string.IsNullOrWhiteSpace(ps.CloudflareR2AccountId)) settings.AccountId = ps.CloudflareR2AccountId.Trim();
                    if (!string.IsNullOrWhiteSpace(ps.CloudflareR2AccessKeyId)) settings.AccessKeyId = ps.CloudflareR2AccessKeyId.Trim();
                    if (!string.IsNullOrWhiteSpace(ps.CloudflareR2SecretAccessKey))
                    {
                        var val = OzikolDataCipher.DecryptIfNeeded(ps.CloudflareR2SecretAccessKey)?.Trim() ?? string.Empty;
                        if (!val.StartsWith(OzikolDataCipher.CipherPrefix, StringComparison.Ordinal)) settings.SecretAccessKey = val;
                    }
                    if (!string.IsNullOrWhiteSpace(ps.CloudflareR2BucketName)) settings.BucketName = ps.CloudflareR2BucketName.Trim();
                    if (!string.IsNullOrWhiteSpace(ps.CloudflareR2PublicCdnUrl)) settings.PublicCdnUrl = ps.CloudflareR2PublicCdnUrl.Trim();
                }
            }
            catch { }

            return new CloudflareR2StorageService(Options.Create(settings), _r2Logger);
        }

        private static async Task<string?> ValidateAudioMagicBytesAsync(IFormFile file, string ext)
        {
            var header = new byte[16];
            int read;
            await using (var s = file.OpenReadStream())
            {
                read = await s.ReadAsync(header, 0, header.Length);
            }
            if (read < 4) return null;

            return ext switch
            {
                // MP3: ID3 tag OR MPEG frame sync (0xFF 0xE0..0xFF)
                ".mp3" when (header[0] == 0x49 && header[1] == 0x44 && header[2] == 0x33) ||
                            (header[0] == 0xFF && (header[1] & 0xE0) == 0xE0) => "audio/mpeg",
                // WAV: RIFF....WAVE
                ".wav" when read >= 12 &&
                            header[0] == 0x52 && header[1] == 0x49 && header[2] == 0x46 && header[3] == 0x46 &&
                            header[8] == 0x57 && header[9] == 0x41 && header[10] == 0x56 && header[11] == 0x45 => "audio/wav",
                // OGG: OggS
                ".ogg" when header[0] == 0x4F && header[1] == 0x67 && header[2] == 0x67 && header[3] == 0x53 => "audio/ogg",
                // M4A / MP4 audio: ....ftyp
                ".m4a" when read >= 8 &&
                            header[4] == 0x66 && header[5] == 0x74 && header[6] == 0x79 && header[7] == 0x70 => "audio/mp4",
                _ => null
            };
        }
    }
}
