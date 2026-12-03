using System;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;

namespace Ozikol_BCC.Api.Services
{
    /// <summary>
    /// Geocoded geographic coordinates returned by <see cref="FreeDistanceDeliveryService"/>.
    /// </summary>
    public sealed record GeoCoordinates(double Latitude, double Longitude, string Source);

    /// <summary>
    /// Distance and transit duration result between a Store and a customer delivery point.
    /// </summary>
    public sealed record DistanceRouteResult(
        double DistanceKm,
        double DistanceInUnit,
        string Unit,
        int EstimatedTransitMinutes,
        string RoutingSource);

    /// <summary>
    /// Zero-cost universal geocoding and delivery distance calculation service.
    /// Uses <c>postcodes.io</c> (free unlimited UK postcode geocoder) and OpenStreetMap Nominatim (free global geocoder)
    /// with 24-hour memory caching, plus OSRM open-source road routing with automatic C# Haversine fallback.
    /// </summary>
    public sealed class FreeDistanceDeliveryService
    {
        private static readonly Regex UkPostcodeRegex = new(
            @"^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$",
            RegexOptions.IgnoreCase | RegexOptions.Compiled);

        private const double EarthRadiusKm = 6371.0;
        private const double MilesPerKm = 0.621371;
        private const double UrbanRoadDetourFactor = 1.30;

        private readonly IHttpClientFactory _httpClientFactory;
        private readonly IMemoryCache _cache;
        private readonly ILogger<FreeDistanceDeliveryService> _logger;

        /// <summary>
        /// Initializes a new instance of the <see cref="FreeDistanceDeliveryService"/> class.
        /// </summary>
        public FreeDistanceDeliveryService(
            IHttpClientFactory httpClientFactory,
            IMemoryCache cache,
            ILogger<FreeDistanceDeliveryService> logger)
        {
            _httpClientFactory = httpClientFactory;
            _cache = cache;
            _logger = logger;
        }

        /// <summary>
        /// Geocodes a postal code or street address into geographic coordinates using free open APIs with 24-hour caching.
        /// </summary>
        public async Task<GeoCoordinates?> GeocodeAddressAsync(
            string? addressLine,
            string? city,
            string? postalCode,
            string? country,
            CancellationToken ct = default)
        {
            var cleanPostal = (postalCode ?? string.Empty).Trim();
            var parts = new[] { addressLine, city, cleanPostal, country }
                .Where(p => !string.IsNullOrWhiteSpace(p))
                .Select(p => p!.Trim())
                .ToArray();

            if (parts.Length == 0) return null;

            var cacheKey = $"store_geo:{string.Join("|", parts).ToLowerInvariant()}";
            if (_cache.TryGetValue<GeoCoordinates>(cacheKey, out var cached) && cached != null)
            {
                return cached;
            }

            // 1. UK Postcode fast-path via postcodes.io (100% free, unlimited, no API key)
            if (!string.IsNullOrWhiteSpace(cleanPostal) && UkPostcodeRegex.IsMatch(cleanPostal))
            {
                var ukCoords = await TryGeocodeUkPostcodeAsync(cleanPostal, ct);
                if (ukCoords != null)
                {
                    _cache.Set(cacheKey, ukCoords, TimeSpan.FromHours(24));
                    return ukCoords;
                }
            }

            // 2. Universal global fallback via OpenStreetMap Nominatim (free, any country)
            var query = string.Join(", ", parts);
            var osmCoords = await TryGeocodeNominatimAsync(query, ct);
            if (osmCoords == null && !string.IsNullOrWhiteSpace(cleanPostal) && parts.Length > 1)
            {
                // Retry with just postal code + country if full street wasn't indexed
                var fallbackQuery = string.IsNullOrWhiteSpace(country) ? cleanPostal : $"{cleanPostal}, {country.Trim()}";
                osmCoords = await TryGeocodeNominatimAsync(fallbackQuery, ct);
            }

            if (osmCoords != null)
            {
                _cache.Set(cacheKey, osmCoords, TimeSpan.FromHours(24));
            }

            return osmCoords;
        }

        /// <summary>
        /// Calculates driving distance and transit duration between Store and customer coordinates.
        /// Queries free OSRM road routing first, falling back instantaneously to Haversine × 1.30 if unreachable.
        /// </summary>
        public async Task<DistanceRouteResult> CalculateRouteAsync(
            double storeLat,
            double storeLng,
            double customerLat,
            double customerLng,
            string? distanceUnit = "km",
            CancellationToken ct = default)
        {
            var unit = string.Equals(distanceUnit, "mi", StringComparison.OrdinalIgnoreCase) ? "mi" : "km";

            // Try free OSRM road routing (real driving distance & duration)
            var osrm = await TryQueryOsrmAsync(storeLat, storeLng, customerLat, customerLng, ct);
            if (osrm.HasValue)
            {
                double km = Math.Round(osrm.Value.DistanceMeters / 1000.0, 2);
                double inUnit = unit == "mi" ? Math.Round(km * MilesPerKm, 2) : km;
                int mins = Math.Max(5, (int)Math.Ceiling(osrm.Value.DurationSeconds / 60.0));
                return new DistanceRouteResult(km, inUnit, unit, mins, "osrm");
            }

            // Instant zero-latency Haversine fallback with urban road detour multiplier (1.30x)
            double straightKm = ComputeHaversineKm(storeLat, storeLng, customerLat, customerLng);
            double estRoadKm = Math.Round(straightKm * UrbanRoadDetourFactor, 2);
            double estInUnit = unit == "mi" ? Math.Round(estRoadKm * MilesPerKm, 2) : estRoadKm;
            int estMins = Math.Max(5, (int)Math.Ceiling((estRoadKm / 25.0) * 60.0));
            return new DistanceRouteResult(estRoadKm, estInUnit, unit, estMins, "haversine");
        }

        /// <summary>
        /// Computes great-circle distance in kilometers using the Haversine formula.
        /// </summary>
        public static double ComputeHaversineKm(double lat1, double lon1, double lat2, double lon2)
        {
            static double ToRad(double deg) => deg * (Math.PI / 180.0);
            var dLat = ToRad(lat2 - lat1);
            var dLon = ToRad(lon2 - lon1);
            var a = Math.Sin(dLat / 2) * Math.Sin(dLat / 2) +
                    Math.Cos(ToRad(lat1)) * Math.Cos(ToRad(lat2)) *
                    Math.Sin(dLon / 2) * Math.Sin(dLon / 2);
            var c = 2 * Math.Atan2(Math.Sqrt(a), Math.Sqrt(1 - a));
            return EarthRadiusKm * c;
        }

        private async Task<GeoCoordinates?> TryGeocodeUkPostcodeAsync(string postcode, CancellationToken ct)
        {
            try
            {
                var client = _httpClientFactory.CreateClient();
                client.Timeout = TimeSpan.FromSeconds(3.5);
                var encoded = Uri.EscapeDataString(postcode.Replace(" ", ""));
                using var resp = await client.GetAsync($"https://api.postcodes.io/postcodes/{encoded}", ct);
                if (!resp.IsSuccessStatusCode) return null;

                await using var stream = await resp.Content.ReadAsStreamAsync(ct);
                using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: ct);
                if (doc.RootElement.TryGetProperty("result", out var result) &&
                    result.ValueKind == JsonValueKind.Object &&
                    result.TryGetProperty("latitude", out var latEl) &&
                    result.TryGetProperty("longitude", out var lngEl) &&
                    latEl.TryGetDouble(out var lat) &&
                    lngEl.TryGetDouble(out var lng))
                {
                    return new GeoCoordinates(lat, lng, "postcodes.io");
                }
            }
            catch (Exception ex)
            {
                _logger.LogDebug(ex, "[FreeDistance] postcodes.io lookup failed for {Postcode}", postcode);
            }
            return null;
        }

        private async Task<GeoCoordinates?> TryGeocodeNominatimAsync(string query, CancellationToken ct)
        {
            try
            {
                var client = _httpClientFactory.CreateClient();
                client.Timeout = TimeSpan.FromSeconds(4);
                using var req = new HttpRequestMessage(
                    HttpMethod.Get,
                    $"https://nominatim.openstreetmap.org/search?format=json&limit=1&q={Uri.EscapeDataString(query)}");
                req.Headers.UserAgent.ParseAdd("Ozikol-BCC-Store/1.0");

                using var resp = await client.SendAsync(req, ct);
                if (!resp.IsSuccessStatusCode) return null;

                await using var stream = await resp.Content.ReadAsStreamAsync(ct);
                using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: ct);
                if (doc.RootElement.ValueKind == JsonValueKind.Array && doc.RootElement.GetArrayLength() > 0)
                {
                    var first = doc.RootElement[0];
                    if (first.TryGetProperty("lat", out var latEl) &&
                        first.TryGetProperty("lon", out var lonEl) &&
                        double.TryParse(latEl.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var lat) &&
                        double.TryParse(lonEl.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var lon))
                    {
                        return new GeoCoordinates(lat, lon, "nominatim");
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogDebug(ex, "[FreeDistance] Nominatim geocode failed for '{Query}'", query);
            }
            return null;
        }

        private async Task<(double DistanceMeters, double DurationSeconds)?> TryQueryOsrmAsync(
            double lat1, double lon1, double lat2, double lon2, CancellationToken ct)
        {
            try
            {
                var client = _httpClientFactory.CreateClient();
                client.Timeout = TimeSpan.FromSeconds(3.5);
                var url = string.Format(
                    CultureInfo.InvariantCulture,
                    "https://router.project-osrm.org/route/v1/driving/{0},{1};{2},{3}?overview=false",
                    lon1, lat1, lon2, lat2);

                using var resp = await client.GetAsync(url, ct);
                if (!resp.IsSuccessStatusCode) return null;

                await using var stream = await resp.Content.ReadAsStreamAsync(ct);
                using var doc = await JsonDocument.ParseAsync(stream, cancellationToken: ct);
                if (doc.RootElement.TryGetProperty("routes", out var routes) &&
                    routes.ValueKind == JsonValueKind.Array &&
                    routes.GetArrayLength() > 0)
                {
                    var route = routes[0];
                    if (route.TryGetProperty("distance", out var distEl) &&
                        route.TryGetProperty("duration", out var durEl) &&
                        distEl.TryGetDouble(out var dist) &&
                        durEl.TryGetDouble(out var dur))
                    {
                        return (dist, dur);
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogDebug(ex, "[FreeDistance] OSRM routing fallback triggered");
            }
            return null;
        }
    }
}
