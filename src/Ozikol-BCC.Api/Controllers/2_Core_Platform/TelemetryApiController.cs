using System;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;

namespace Ozikol_BCC.Api.Controllers
{
    /// <summary>
    /// Lightweight diagnostics endpoint for logging browser-measured cold domain load
    /// and SPA route navigation timings to the API terminal.
    /// </summary>
    [ApiController]
    [Route("api/Telemetry")]
    [AllowAnonymous]
    [Tags("0. Diagnostics & Telemetry")]
    public class TelemetryApiController : ControllerBase
    {
        private readonly ILogger<TelemetryApiController> _logger;

        public TelemetryApiController(ILogger<TelemetryApiController> logger)
        {
            _logger = logger;
        }

        public sealed class PageLoadTelemetryRequest
        {
            public string? Url { get; set; }
            public string? Route { get; set; }
            public string? LoadType { get; set; }
            public string? ClickedAtUtc { get; set; }
            public string? LoadedAtUtc { get; set; }
            public double TtfbMs { get; set; }
            public double DomBootMs { get; set; }
            public double FullLoadMs { get; set; }
            public string? TenantKey { get; set; }
            public string? DeviceType { get; set; }
            public string? ConnectionType { get; set; }
        }

        /// <summary>
        /// Receives browser page-load timing metrics and prints a formatted summary block to the API terminal.
        /// </summary>
        [HttpPost("page-load")]
        public IActionResult LogPageLoad([FromBody] PageLoadTelemetryRequest? request)
        {
            if (request == null)
            {
                return NoContent();
            }

            var tenantKey = !string.IsNullOrWhiteSpace(request.TenantKey)
                ? request.TenantKey.Trim()
                : Request.Headers["X-Tenant-Key"].ToString();
            if (string.IsNullOrWhiteSpace(tenantKey))
            {
                tenantKey = "(Master / Unknown)";
            }

            var url = string.IsNullOrWhiteSpace(request.Url) ? "/" : request.Url.Trim();
            var loadType = string.IsNullOrWhiteSpace(request.LoadType) ? "Cold Domain Load" : request.LoadType.Trim();
            var clickedAt = string.IsNullOrWhiteSpace(request.ClickedAtUtc) ? DateTime.UtcNow.ToString("yyyy-MM-dd HH:mm:ss.fff") : request.ClickedAtUtc;
            var loadedAt = string.IsNullOrWhiteSpace(request.LoadedAtUtc) ? DateTime.UtcNow.ToString("yyyy-MM-dd HH:mm:ss.fff") : request.LoadedAtUtc;
            var device = string.IsNullOrWhiteSpace(request.DeviceType) ? "Unknown" : request.DeviceType.Trim();
            var conn = string.IsNullOrWhiteSpace(request.ConnectionType) ? "" : $" ({request.ConnectionType.Trim()})";
            var fullSec = request.FullLoadMs / 1000.0;

            _logger.LogInformation(
                "\n========================================================================\n" +
                "[PAGE LOAD TIMING] ({LoadType}) {Url}\n" +
                "  * Clicked At (UTC) : {ClickedAt}\n" +
                "  * Loaded At (UTC)  : {LoadedAt}\n" +
                "  * Network / TTFB   : {TtfbMs:N0} ms\n" +
                "  * DOM + JS Boot    : {DomBootMs:N0} ms\n" +
                "  * Full Page Load   : {FullLoadMs:N0} ms ({FullSec:F2} s)\n" +
                "  * Tenant / Device  : {TenantKey} | {Device}{Conn}\n" +
                "========================================================================",
                loadType, url, clickedAt, loadedAt,
                request.TtfbMs, request.DomBootMs, request.FullLoadMs, fullSec,
                tenantKey, device, conn);

            return NoContent();
        }
    }
}
