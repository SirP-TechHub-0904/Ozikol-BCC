using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Ozikol.MasterDomain.Help;
using Ozikol.MasterDomain.Models;
using Ozikol.MasterPersistence.EF.MasterSQL;

namespace Ozikol.Central.Controllers
{
    /// <summary>
    /// Public Help Authoring API on Ozikol Central, authenticated by a Central-generated
    /// <c>X-Help-Sync-Key</c> security code so live pages can have their documentation updated remotely.
    /// </summary>
    [ApiController]
    [Route("api/public/help-authoring")]
    [AllowAnonymous]
    public class PublicHelpAuthoringApiController : ControllerBase
    {
        private readonly MasterCatalogDbContext _masterDb;
        private static readonly JsonSerializerOptions JsonOpts = new()
        {
            PropertyNameCaseInsensitive = true,
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase
        };

        public PublicHelpAuthoringApiController(MasterCatalogDbContext masterDb)
        {
            _masterDb = masterDb;
        }

        private async Task<(bool Ok, MasterHelpAuthoringKey? Key, IActionResult? ErrorResult)> AuthenticateAsync(CancellationToken ct)
        {
            string? rawKey = Request.Headers["X-Help-Sync-Key"].FirstOrDefault();
            if (string.IsNullOrWhiteSpace(rawKey))
            {
                var auth = Request.Headers["Authorization"].FirstOrDefault();
                if (!string.IsNullOrWhiteSpace(auth) && auth.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
                    rawKey = auth["Bearer ".Length..].Trim();
            }

            if (string.IsNullOrWhiteSpace(rawKey))
                return (false, null, Unauthorized(new { isSuccess = false, message = "Missing X-Help-Sync-Key header." }));

            var incomingHash = HelpAuthoringKeyHelper.ComputeSha256Hex(rawKey);
            var candidate = await _masterDb.MasterHelpAuthoringKeys
                .FirstOrDefaultAsync(k => k.KeyHash == incomingHash, ct);

            if (candidate == null || !candidate.IsActive || !HelpAuthoringKeyHelper.VerifyHash(rawKey, candidate.KeyHash))
                return (false, null, Unauthorized(new { isSuccess = false, message = "Invalid or revoked Help Authoring security code." }));

            if (candidate.ExpiresAtUtc.HasValue && candidate.ExpiresAtUtc.Value <= DateTime.UtcNow)
                return (false, null, Unauthorized(new { isSuccess = false, message = "Help Authoring security code has expired." }));

            candidate.LastUsedAtUtc = DateTime.UtcNow;
            return (true, candidate, null);
        }

        [HttpGet("page")]
        public async Task<IActionResult> GetPageHelp([FromQuery] string? route, CancellationToken ct = default)
        {
            var auth = await AuthenticateAsync(ct);
            if (!auth.Ok) return auth.ErrorResult!;
            await _masterDb.SaveChangesAsync(ct);

            var normalized = MasterHelpBaselineCatalog.NormalizeRoute(string.IsNullOrWhiteSpace(route) ? "/" : route);
            var record = await _masterDb.MasterPageHelps.AsNoTracking()
                .FirstOrDefaultAsync(p => p.RouteKey == normalized, ct);

            if (record == null)
            {
                var baseline = MasterHelpBaselineCatalog.GetByRoute(normalized);
                return Ok(new
                {
                    isSuccess = true,
                    source = baseline != null ? "baseline" : "none",
                    data = baseline,
                    message = baseline != null ? "Loaded from baseline catalog." : "No help record exists yet for this route."
                });
            }

            return Ok(new
            {
                isSuccess = true,
                source = "database",
                data = record,
                message = "Help record retrieved."
            });
        }

        [HttpPost("upsert")]
        public async Task<IActionResult> UpsertPageHelp([FromBody] PublicHelpUpsertRequest request, CancellationToken ct = default)
        {
            var auth = await AuthenticateAsync(ct);
            if (!auth.Ok) return auth.ErrorResult!;

            if (request == null || string.IsNullOrWhiteSpace(request.RouteKey))
                return BadRequest(new { isSuccess = false, message = "routeKey is required." });

            var normalized = MasterHelpBaselineCatalog.NormalizeRoute(request.RouteKey);
            var existing = await _masterDb.MasterPageHelps.FirstOrDefaultAsync(p => p.RouteKey == normalized, ct);

            string? actionsJson = !string.IsNullOrWhiteSpace(request.ActionsJson)
                ? request.ActionsJson
                : (request.Actions != null ? JsonSerializer.Serialize(request.Actions, JsonOpts) : null);

            string? relatedJson = !string.IsNullOrWhiteSpace(request.RelatedRoutesJson)
                ? request.RelatedRoutesJson
                : (request.RelatedRoutes != null ? JsonSerializer.Serialize(request.RelatedRoutes, JsonOpts) : null);

            string? tourJson = !string.IsNullOrWhiteSpace(request.TourStepsJson)
                ? request.TourStepsJson
                : (request.TourSteps != null ? JsonSerializer.Serialize(request.TourSteps, JsonOpts) : null);

            var authorLabel = $"key:{auth.Key!.Label} ({auth.Key.KeyPrefix})";

            if (existing == null)
            {
                existing = new MasterPageHelp
                {
                    Id = Guid.NewGuid(),
                    RouteKey = normalized,
                    FeatureSuite = string.IsNullOrWhiteSpace(request.FeatureSuite) ? "General" : request.FeatureSuite.Trim(),
                    PageTitle = string.IsNullOrWhiteSpace(request.PageTitle) ? normalized : request.PageTitle.Trim(),
                    ShortSummary = request.ShortSummary?.Trim(),
                    OverviewMarkdown = request.OverviewMarkdown ?? string.Empty,
                    ActionsJson = actionsJson,
                    RelatedRoutesJson = relatedJson,
                    TourStepsJson = tourJson,
                    Category = string.IsNullOrWhiteSpace(request.Category) ? "Console" : request.Category.Trim(),
                    IsPublished = request.IsPublished ?? true,
                    LastUpdatedBy = authorLabel,
                    CreatedAtUtc = DateTime.UtcNow,
                    UpdatedAtUtc = DateTime.UtcNow
                };
                await _masterDb.MasterPageHelps.AddAsync(existing, ct);
            }
            else
            {
                if (!string.IsNullOrWhiteSpace(request.FeatureSuite)) existing.FeatureSuite = request.FeatureSuite.Trim();
                if (!string.IsNullOrWhiteSpace(request.PageTitle)) existing.PageTitle = request.PageTitle.Trim();
                if (request.ShortSummary != null) existing.ShortSummary = request.ShortSummary.Trim();
                if (request.OverviewMarkdown != null) existing.OverviewMarkdown = request.OverviewMarkdown;
                if (actionsJson != null) existing.ActionsJson = actionsJson;
                if (relatedJson != null) existing.RelatedRoutesJson = relatedJson;
                if (tourJson != null) existing.TourStepsJson = tourJson;
                if (!string.IsNullOrWhiteSpace(request.Category)) existing.Category = request.Category.Trim();
                if (request.IsPublished.HasValue) existing.IsPublished = request.IsPublished.Value;
                existing.LastUpdatedBy = authorLabel;
                existing.UpdatedAtUtc = DateTime.UtcNow;
            }

            await _masterDb.SaveChangesAsync(ct);

            return Ok(new
            {
                isSuccess = true,
                data = existing,
                message = $"Help page '{existing.RouteKey}' updated successfully."
            });
        }
    }

    public sealed class PublicHelpUpsertRequest
    {
        public string RouteKey { get; set; } = string.Empty;
        public string? FeatureSuite { get; set; }
        public string? PageTitle { get; set; }
        public string? ShortSummary { get; set; }
        public string? OverviewMarkdown { get; set; }
        public string? Category { get; set; }
        public bool? IsPublished { get; set; }
        public string? ActionsJson { get; set; }
        public string? RelatedRoutesJson { get; set; }
        public string? TourStepsJson { get; set; }
        public List<HelpActionItemDto>? Actions { get; set; }
        public List<HelpRelatedRouteDto>? RelatedRoutes { get; set; }
        public List<object>? TourSteps { get; set; }
    }
}
