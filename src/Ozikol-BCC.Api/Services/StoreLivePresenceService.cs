using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Net;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Ozikol_BCC.Application.Common;
using Ozikol_BCC.Domain.Models;
using Ozikol_BCC.Persistence.EF.SQL;

namespace Ozikol_BCC.Api.Services
{
    /// <summary>
    /// DTO representing a database-backed Storefront visitor session projected from <see cref="BcpStoreVisitorSession"/>.
    /// </summary>
    public sealed class StoreLiveVisitorSession
    {
        /// <summary>Anonymous client-generated session identifier.</summary>
        public string SessionId { get; set; } = string.Empty;

        /// <summary>Display label (authenticated customer name or "Guest #XXXX").</summary>
        public string VisitorLabel { get; set; } = string.Empty;

        /// <summary>Whether the visitor is signed into an account.</summary>
        public bool IsAuthenticated { get; set; }

        /// <summary>Current or most recent storefront route path.</summary>
        public string CurrentPath { get; set; } = "/store";

        /// <summary>Human-friendly page or item name being viewed.</summary>
        public string PageTitle { get; set; } = "Storefront";

        /// <summary>Current funnel stage: "Browsing", "ViewingProduct", "InCart", or "Checkout".</summary>
        public string Stage { get; set; } = "Browsing";

        /// <summary>Detected visitor city/region/country label.</summary>
        public string LocationLabel { get; set; } = string.Empty;

        /// <summary>Two-letter ISO country code when detected.</summary>
        public string CountryCode { get; set; } = string.Empty;

        /// <summary>Browser IANA timezone.</summary>
        public string TimeZone { get; set; } = string.Empty;

        /// <summary>Privacy-masked client IP snippet.</summary>
        public string MaskedIp { get; set; } = string.Empty;

        /// <summary>Human-friendly browser &amp; OS description.</summary>
        public string DeviceSummary { get; set; } = string.Empty;

        /// <summary>Device form factor: "Desktop", "Mobile", or "Tablet".</summary>
        public string DeviceType { get; set; } = "Desktop";

        /// <summary>Material Symbols icon name representing the visitor's device.</summary>
        public string DeviceIcon { get; set; } = "language";

        /// <summary>Acquisition channel or referrer.</summary>
        public string TrafficSource { get; set; } = "Direct";

        /// <summary>Number of items in the visitor's cart.</summary>
        public int CartItemCount { get; set; }

        /// <summary>Total value of items in the visitor's cart.</summary>
        public decimal CartValue { get; set; }

        /// <summary>Brief summary of cart item titles.</summary>
        public string CartSummary { get; set; } = string.Empty;

        /// <summary>Whether this session added at least 1 item to cart.</summary>
        public bool ReachedCart { get; set; }

        /// <summary>Whether this session navigated to /store/checkout.</summary>
        public bool ReachedCheckout { get; set; }

        /// <summary>Order number if this session completed checkout.</summary>
        public string? CompletedOrderNumber { get; set; }

        /// <summary>Number of storefront page navigations recorded in this session.</summary>
        public int PageViewsCount { get; set; } = 1;

        /// <summary>Recent trail of up to 4 distinct pages visited during this session.</summary>
        public List<string> RecentPages { get; set; } = new();

        /// <summary>UTC timestamp when this session first arrived.</summary>
        public DateTime FirstSeenUtc { get; set; } = DateTime.UtcNow;

        /// <summary>UTC timestamp of the most recent heartbeat from this session.</summary>
        public DateTime LastSeenUtc { get; set; } = DateTime.UtcNow;

        /// <summary>True when the session sent a heartbeat within the active 75-second live window.</summary>
        public bool IsLiveNow { get; set; }
    }

    /// <summary>
    /// Stateless database-backed service for recording and querying Storefront visitor sessions
    /// strictly against <see cref="DashboardDbContext.BcpStoreVisitorSessions"/> (zero in-memory caches, zero file fallbacks).
    /// </summary>
    public sealed class StoreLivePresenceService
    {
        private static readonly TimeSpan ActiveSessionTtl = TimeSpan.FromSeconds(75);

        /// <summary>
        /// Upserts a storefront visitor heartbeat directly into the tenant SQL database (<see cref="BcpStoreVisitorSession"/>).
        /// </summary>
        public async Task RecordHeartbeatAsync(
            DashboardDbContext db,
            string sessionId,
            string? visitorName,
            string? currentPath,
            string? pageTitle,
            int cartItemCount,
            decimal cartValue,
            bool isAuthenticated = false,
            string? cityHeader = null,
            string? regionHeader = null,
            string? countryIsoHeader = null,
            string? clientIp = null,
            string? userAgent = null,
            string? timeZone = null,
            string? locale = null,
            string? referrer = null,
            string? cartSummary = null)
        {
            if (string.IsNullOrWhiteSpace(sessionId))
                return;

            var cleanSession = Truncate(sessionId, 80);
            var path = string.IsNullOrWhiteSpace(currentPath) ? "/store" : Truncate(currentPath, 240);

            string stage = "Browsing";
            if (path.Contains("/checkout", StringComparison.OrdinalIgnoreCase)) stage = "Checkout";
            else if (path.Contains("/cart", StringComparison.OrdinalIgnoreCase)) stage = "InCart";
            else if (path.Contains("/product/", StringComparison.OrdinalIgnoreCase)) stage = "ViewingProduct";

            var suffix = cleanSession.Length >= 4 ? cleanSession[^4..].ToUpperInvariant() : cleanSession.ToUpperInvariant();
            var label = !string.IsNullOrWhiteSpace(visitorName)
                ? Truncate(visitorName, 160)
                : $"Guest #{suffix}";

            var (locLabel, resolvedIso) = ResolveLocation(cityHeader, regionHeader, countryIsoHeader, timeZone, locale);
            var uaInfo = UserAgentParser.Parse(userAgent);
            var maskedIp = MaskIpAddress(clientIp);
            var cleanTz = Truncate(timeZone, 64);
            var cleanCartSummary = Truncate(cartSummary, 240);
            var cleanTitle = string.IsNullOrWhiteSpace(pageTitle) ? "Storefront" : Truncate(pageTitle, 160);

            var now = DateTime.UtcNow;
            var todayKey = now.ToString("yyyy-MM-dd");
            bool hasCartNow = cartItemCount > 0 || stage == "InCart" || stage == "Checkout";

            var existing = await db.BcpStoreVisitorSessions
                .FirstOrDefaultAsync(v => v.SessionId == cleanSession && v.VisitDateUtc == todayKey);

            if (existing == null)
            {
                var recentPages = new List<string> { cleanTitle };
                var entity = new BcpStoreVisitorSession
                {
                    SessionId = cleanSession,
                    VisitDateUtc = todayKey,
                    VisitorLabel = label,
                    IsAuthenticated = isAuthenticated,
                    CurrentPath = path,
                    PageTitle = cleanTitle,
                    Stage = stage,
                    LocationLabel = Truncate(locLabel, 120),
                    CountryCode = Truncate(resolvedIso, 8),
                    TimeZone = cleanTz,
                    MaskedIp = Truncate(maskedIp, 64),
                    DeviceSummary = Truncate(uaInfo.FriendlyDeviceTitle, 120),
                    DeviceType = Truncate(uaInfo.DeviceType, 32),
                    DeviceIcon = Truncate(uaInfo.Icon, 40),
                    TrafficSource = Truncate(ResolveTrafficSource(referrer), 80),
                    CartItemCount = Math.Max(0, cartItemCount),
                    CartValue = Math.Max(0m, Math.Round(cartValue, 2)),
                    CartSummary = cleanCartSummary,
                    ReachedCart = hasCartNow,
                    ReachedCheckout = stage == "Checkout",
                    PageViewsCount = 1,
                    RecentPagesJson = JsonSerializer.Serialize(recentPages),
                    FirstSeenUtc = now,
                    LastSeenUtc = now
                };
                db.BcpStoreVisitorSessions.Add(entity);
            }
            else
            {
                var recentPages = DeserializePages(existing.RecentPagesJson);
                if (!string.Equals(existing.CurrentPath, path, StringComparison.OrdinalIgnoreCase))
                {
                    existing.PageViewsCount++;
                    if (recentPages.Count == 0 || !string.Equals(recentPages[^1], cleanTitle, StringComparison.OrdinalIgnoreCase))
                    {
                        recentPages.Add(cleanTitle);
                        if (recentPages.Count > 4) recentPages.RemoveAt(0);
                    }
                }

                existing.VisitorLabel = label;
                existing.IsAuthenticated = existing.IsAuthenticated || isAuthenticated;
                existing.CurrentPath = path;
                existing.PageTitle = cleanTitle;
                existing.Stage = stage;
                if (!string.IsNullOrWhiteSpace(locLabel)) existing.LocationLabel = Truncate(locLabel, 120);
                if (!string.IsNullOrWhiteSpace(resolvedIso)) existing.CountryCode = Truncate(resolvedIso, 8);
                if (!string.IsNullOrWhiteSpace(cleanTz)) existing.TimeZone = cleanTz;
                if (!string.IsNullOrWhiteSpace(maskedIp)) existing.MaskedIp = Truncate(maskedIp, 64);
                existing.DeviceSummary = Truncate(uaInfo.FriendlyDeviceTitle, 120);
                existing.DeviceType = Truncate(uaInfo.DeviceType, 32);
                existing.DeviceIcon = Truncate(uaInfo.Icon, 40);
                if (string.IsNullOrWhiteSpace(existing.TrafficSource) || existing.TrafficSource == "Direct")
                    existing.TrafficSource = Truncate(ResolveTrafficSource(referrer), 80);
                existing.CartItemCount = Math.Max(0, cartItemCount);
                existing.CartValue = Math.Max(0m, Math.Round(cartValue, 2));
                existing.CartSummary = !string.IsNullOrWhiteSpace(cleanCartSummary)
                    ? cleanCartSummary
                    : (cartItemCount > 0 ? existing.CartSummary : string.Empty);
                existing.ReachedCart = existing.ReachedCart || hasCartNow;
                existing.ReachedCheckout = existing.ReachedCheckout || stage == "Checkout";
                existing.RecentPagesJson = JsonSerializer.Serialize(recentPages);
                existing.LastSeenUtc = now;
            }

            await db.SaveChangesAsync();
        }

        /// <summary>
        /// Marks the matching <see cref="BcpStoreVisitorSession"/> row in SQL Server as having completed an order.
        /// </summary>
        public async Task MarkOrderCompletedAsync(DashboardDbContext db, string? sessionId, string orderNumber, string? customerName = null)
        {
            if (string.IsNullOrWhiteSpace(sessionId))
                return;

            var cleanSession = Truncate(sessionId, 80);
            var todayKey = DateTime.UtcNow.ToString("yyyy-MM-dd");

            var existing = await db.BcpStoreVisitorSessions
                .FirstOrDefaultAsync(v => v.SessionId == cleanSession && v.VisitDateUtc == todayKey);

            if (existing != null)
            {
                existing.CompletedOrderNumber = Truncate(orderNumber, 64);
                existing.ReachedCart = true;
                existing.ReachedCheckout = true;
                if (!string.IsNullOrWhiteSpace(customerName))
                    existing.VisitorLabel = Truncate(customerName, 160);
                existing.LastSeenUtc = DateTime.UtcNow;
                await db.SaveChangesAsync();
            }
        }

        /// <summary>
        /// Queries currently active live visitors (last 75s) AND date-range funnel counts &amp; session logs
        /// strictly from <see cref="DashboardDbContext.BcpStoreVisitorSessions"/>.
        /// </summary>
        public async Task<(List<StoreLiveVisitorSession> ActiveVisitors, List<StoreLiveVisitorSession> RangeSessions, int RangeVisits, int RangeAddedToCart, int RangeReachedCheckout)> GetRangeSnapshotAsync(
            DashboardDbContext db,
            DateTime startUtc,
            DateTime endUtc)
        {
            var now = DateTime.UtcNow;
            var liveCutoff = now - ActiveSessionTtl;
            var startKey = startUtc.Date.ToString("yyyy-MM-dd");
            var endKey = endUtc.Date.ToString("yyyy-MM-dd");

            var liveRows = await db.BcpStoreVisitorSessions
                .AsNoTracking()
                .Where(v => v.LastSeenUtc >= liveCutoff)
                .OrderByDescending(v => v.Stage == "Checkout")
                .ThenByDescending(v => v.CartValue)
                .ThenByDescending(v => v.LastSeenUtc)
                .Take(30)
                .ToListAsync();

            var rangeQuery = db.BcpStoreVisitorSessions
                .AsNoTracking()
                .Where(v => string.Compare(v.VisitDateUtc, startKey) >= 0 && string.Compare(v.VisitDateUtc, endKey) <= 0);

            int rangeVisits = await rangeQuery.CountAsync();
            int rangeAddedToCart = await rangeQuery.CountAsync(v => v.ReachedCart);
            int rangeReachedCheckout = await rangeQuery.CountAsync(v => v.ReachedCheckout);

            var rangeRows = await rangeQuery
                .OrderByDescending(v => v.LastSeenUtc)
                .Take(150)
                .ToListAsync();

            var activeVisitors = liveRows.Select(r => ToDto(r, true)).ToList();
            var rangeSessions = rangeRows.Select(r => ToDto(r, r.LastSeenUtc >= liveCutoff)).ToList();

            return (activeVisitors, rangeSessions, rangeVisits, rangeAddedToCart, rangeReachedCheckout);
        }

        private static StoreLiveVisitorSession ToDto(BcpStoreVisitorSession e, bool isLive) => new()
        {
            SessionId = e.SessionId,
            VisitorLabel = e.VisitorLabel,
            IsAuthenticated = e.IsAuthenticated,
            CurrentPath = e.CurrentPath,
            PageTitle = e.PageTitle,
            Stage = e.Stage,
            LocationLabel = e.LocationLabel,
            CountryCode = e.CountryCode,
            TimeZone = e.TimeZone,
            MaskedIp = e.MaskedIp,
            DeviceSummary = e.DeviceSummary,
            DeviceType = e.DeviceType,
            DeviceIcon = e.DeviceIcon,
            TrafficSource = e.TrafficSource,
            CartItemCount = e.CartItemCount,
            CartValue = e.CartValue,
            CartSummary = e.CartSummary,
            ReachedCart = e.ReachedCart,
            ReachedCheckout = e.ReachedCheckout,
            CompletedOrderNumber = e.CompletedOrderNumber,
            PageViewsCount = e.PageViewsCount,
            RecentPages = DeserializePages(e.RecentPagesJson),
            FirstSeenUtc = e.FirstSeenUtc,
            LastSeenUtc = e.LastSeenUtc,
            IsLiveNow = isLive
        };

        private static List<string> DeserializePages(string? json)
        {
            if (string.IsNullOrWhiteSpace(json)) return new List<string>();
            try { return JsonSerializer.Deserialize<List<string>>(json) ?? new List<string>(); }
            catch { return new List<string>(); }
        }

        private static (string Label, string Iso) ResolveLocation(
            string? cityHeader,
            string? regionHeader,
            string? countryIsoHeader,
            string? timeZone,
            string? locale)
        {
            string iso = (countryIsoHeader ?? string.Empty).Trim().ToUpperInvariant();
            if (iso == "XX" || iso == "T1") iso = string.Empty;

            string city = (cityHeader ?? string.Empty).Trim();
            string region = (regionHeader ?? string.Empty).Trim();

            if (string.IsNullOrWhiteSpace(iso) && !string.IsNullOrWhiteSpace(locale))
            {
                var parts = locale.Replace('_', '-').Split('-', StringSplitOptions.RemoveEmptyEntries);
                if (parts.Length >= 2 && parts[1].Length == 2)
                    iso = parts[1].ToUpperInvariant();
            }

            string tzCity = string.Empty;
            if (!string.IsNullOrWhiteSpace(timeZone) && timeZone.Contains('/'))
            {
                var tzSegments = timeZone.Trim().Split('/', StringSplitOptions.RemoveEmptyEntries);
                tzCity = tzSegments[^1].Replace('_', ' ');
            }

            string countryName = ResolveCountryName(iso);
            if (!string.IsNullOrWhiteSpace(city) && !string.IsNullOrWhiteSpace(countryName))
                return ($"{city}, {countryName}", iso);
            if (!string.IsNullOrWhiteSpace(city) && !string.IsNullOrWhiteSpace(region))
                return ($"{city}, {region}", iso);
            if (!string.IsNullOrWhiteSpace(tzCity) && !string.IsNullOrWhiteSpace(countryName))
                return ($"{tzCity}, {countryName}", iso);
            if (!string.IsNullOrWhiteSpace(countryName))
                return (countryName, iso);
            if (!string.IsNullOrWhiteSpace(tzCity))
                return (tzCity, iso);

            return (string.Empty, iso);
        }

        private static string ResolveCountryName(string iso)
        {
            if (string.IsNullOrWhiteSpace(iso) || iso.Length != 2) return string.Empty;
            try { return new RegionInfo(iso).EnglishName; }
            catch { return iso; }
        }

        private static string MaskIpAddress(string? rawIp)
        {
            if (string.IsNullOrWhiteSpace(rawIp)) return string.Empty;
            var first = rawIp.Split(',', StringSplitOptions.RemoveEmptyEntries)[0].Trim();
            if (IPAddress.TryParse(first, out var ip))
            {
                if (IPAddress.IsLoopback(ip)) return "Localhost";
                var str = ip.ToString();
                if (str.Contains('.'))
                {
                    var octets = str.Split('.');
                    if (octets.Length == 4) return $"{octets[0]}.{octets[1]}.{octets[2]}.xx";
                }
                if (str.Contains(':'))
                {
                    var segs = str.Split(':', StringSplitOptions.RemoveEmptyEntries);
                    if (segs.Length >= 2) return $"{segs[0]}:{segs[1]}::xx";
                }
            }
            return string.Empty;
        }

        private static string ResolveTrafficSource(string? rawRef)
        {
            if (string.IsNullOrWhiteSpace(rawRef)) return "Direct";
            var r = rawRef.Trim();
            if (r.StartsWith("utm:", StringComparison.OrdinalIgnoreCase))
                return Truncate(r[4..].Trim(), 36);
            if (r.Contains("instagram.", StringComparison.OrdinalIgnoreCase)) return "Instagram";
            if (r.Contains("facebook.", StringComparison.OrdinalIgnoreCase) || r.Contains("fb.com", StringComparison.OrdinalIgnoreCase)) return "Facebook";
            if (r.Contains("whatsapp.", StringComparison.OrdinalIgnoreCase) || r.Contains("wa.me", StringComparison.OrdinalIgnoreCase)) return "WhatsApp";
            if (r.Contains("google.", StringComparison.OrdinalIgnoreCase)) return "Google Search";
            if (r.Contains("bing.", StringComparison.OrdinalIgnoreCase)) return "Bing Search";
            if (r.Contains("tiktok.", StringComparison.OrdinalIgnoreCase)) return "TikTok";
            if (r.Contains("t.co", StringComparison.OrdinalIgnoreCase) || r.Contains("twitter.", StringComparison.OrdinalIgnoreCase) || r.Contains("x.com", StringComparison.OrdinalIgnoreCase)) return "X / Twitter";
            if (r.Contains("youtube.", StringComparison.OrdinalIgnoreCase)) return "YouTube";
            if (r.Contains("linkedin.", StringComparison.OrdinalIgnoreCase)) return "LinkedIn";

            if (Uri.TryCreate(r, UriKind.Absolute, out var uri) && !string.IsNullOrWhiteSpace(uri.Host))
                return Truncate(uri.Host.Replace("www.", "", StringComparison.OrdinalIgnoreCase), 40);
            return "Direct";
        }

        private static string Truncate(string? val, int maxLen)
        {
            if (string.IsNullOrWhiteSpace(val)) return string.Empty;
            var s = val.Trim();
            return s.Length <= maxLen ? s : s[..maxLen];
        }
    }
}
