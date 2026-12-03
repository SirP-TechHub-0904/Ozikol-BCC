using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Ozikol.MasterPersistence.EF.MasterSQL;
using Ozikol_BCC.Api.Models;
using Ozikol_BCC.Domain.Models;
using Ozikol_BCC.Persistence.EF.SQL;

namespace Ozikol_BCC.Api.Controllers
{
    /// <summary>
    /// Reusable tenant API that exposes Ozikol Central's shared alert tone library and manages
    /// per-event sound preferences (StoreNewOrder, WorkforceShiftAlert, ChatNewMessage, SupportNewTicket, FormNewLead).
    /// </summary>
    [ApiController]
    [Route("api/v1/[controller]")]
    [Authorize]
    public class AlertTonesApiController : ControllerBase
    {
        private readonly DashboardDbContext _tenantDb;
        private readonly MasterCatalogDbContext? _masterDb;

        /// <summary>Initializes a new instance of the <see cref="AlertTonesApiController"/> class.</summary>
        public AlertTonesApiController(
            DashboardDbContext tenantDb,
            MasterCatalogDbContext? masterDb = null)
        {
            _tenantDb = tenantDb;
            _masterDb = masterDb;
        }

        /// <summary>
        /// Returns all active platform alert tones uploaded in Ozikol Central together with
        /// the current tenant's saved per-event sound preferences.
        /// </summary>
        [HttpGet("catalog")]
        public async Task<IActionResult> GetCatalogAndPreferences()
        {
            var tones = new List<object>();
            if (_masterDb != null)
            {
                try
                {
                    var rawTones = await _masterDb.MasterAlertTones
                        .AsNoTracking()
                        .Where(t => t.IsActive)
                        .OrderBy(t => t.Category)
                        .ThenByDescending(t => t.IsDefaultForCategory)
                        .ThenBy(t => t.SortOrder)
                        .ThenBy(t => t.Name)
                        .ToListAsync();

                    tones = rawTones.Select(t => (object)new
                    {
                        t.Id,
                        t.Name,
                        t.Slug,
                        t.Category,
                        t.Description,
                        t.FileUrl,
                        t.ContentType,
                        t.FileSizeBytes,
                        t.IsDefaultForCategory
                    }).ToList();
                }
                catch
                {
                    // Graceful fallback before MasterAlertTones migration is applied
                }
            }

            var preferences = new List<BcpAlertSoundPreference>();
            try
            {
                preferences = await _tenantDb.BcpAlertSoundPreferences
                    .AsNoTracking()
                    .ToListAsync();
            }
            catch
            {
                // Graceful fallback before BcpAlertSoundPreferences migration is applied
            }

            // Ensure StoreNewOrder always returns a sensible default configuration even before first save
            if (!preferences.Any(p => p.EventKey.Equals("StoreNewOrder", StringComparison.OrdinalIgnoreCase)))
            {
                preferences.Add(new BcpAlertSoundPreference
                {
                    EventKey = "StoreNewOrder",
                    MasterAlertToneId = null,
                    IsEnabled = true,
                    RepeatMode = "RepeatUntilAcknowledged",
                    RepeatIntervalSeconds = 8,
                    VolumePercent = 90
                });
            }

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                tones,
                preferences = preferences.Select(p => new
                {
                    p.EventKey,
                    p.MasterAlertToneId,
                    p.IsEnabled,
                    p.RepeatMode,
                    p.RepeatIntervalSeconds,
                    p.VolumePercent,
                    p.UpdatedAtUtc
                })
            }));
        }

        /// <summary>
        /// Saves the tenant's alert tone and ringing behavior preference for a specific platform event key.
        /// </summary>
        [HttpPut("preferences/{eventKey}")]
        [Authorize(Roles = "SuperAdmin,Admin,StoreManager,CommerceManager,CmsManager")]
        public async Task<IActionResult> SavePreference(string eventKey, [FromBody] SaveAlertSoundPreferenceDto dto)
        {
            var cleanKey = (eventKey ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(cleanKey) || cleanKey.Length > 80)
                return BadRequest(ApiResponse<object>.FailureResponse("Valid event key is required."));

            var repeatMode = string.Equals(dto?.RepeatMode, "Once", StringComparison.OrdinalIgnoreCase)
                ? "Once"
                : "RepeatUntilAcknowledged";
            int interval = Math.Clamp(dto?.RepeatIntervalSeconds ?? 8, 4, 60);
            int volume = Math.Clamp(dto?.VolumePercent ?? 90, 10, 100);

            var existing = await _tenantDb.BcpAlertSoundPreferences
                .FirstOrDefaultAsync(p => p.EventKey.ToLower() == cleanKey.ToLower());

            if (existing == null)
            {
                existing = new BcpAlertSoundPreference
                {
                    Id = Guid.CreateVersion7(),
                    EventKey = cleanKey
                };
                _tenantDb.BcpAlertSoundPreferences.Add(existing);
            }

            existing.MasterAlertToneId = dto?.MasterAlertToneId;
            existing.IsEnabled = dto?.IsEnabled ?? true;
            existing.RepeatMode = repeatMode;
            existing.RepeatIntervalSeconds = interval;
            existing.VolumePercent = volume;
            existing.UpdatedAtUtc = DateTime.UtcNow;

            await _tenantDb.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                existing.EventKey,
                existing.MasterAlertToneId,
                existing.IsEnabled,
                existing.RepeatMode,
                existing.RepeatIntervalSeconds,
                existing.VolumePercent,
                existing.UpdatedAtUtc
            }, "Alert sound preference saved."));
        }
    }

    /// <summary>
    /// Request DTO for updating a tenant's alert tone preference for an event key.
    /// </summary>
    public sealed class SaveAlertSoundPreferenceDto
    {
        /// <summary>Optional ID of the selected <c>MasterAlertTone</c> from Ozikol Central.</summary>
        public Guid? MasterAlertToneId { get; set; }

        /// <summary>Whether audio alerts are enabled for this event.</summary>
        public bool IsEnabled { get; set; } = true;

        /// <summary>Ringing mode: "Once" or "RepeatUntilAcknowledged".</summary>
        public string RepeatMode { get; set; } = "RepeatUntilAcknowledged";

        /// <summary>Seconds between repeat rings (4-60).</summary>
        public int RepeatIntervalSeconds { get; set; } = 8;

        /// <summary>Volume percentage (10-100).</summary>
        public int VolumePercent { get; set; } = 90;
    }
}
