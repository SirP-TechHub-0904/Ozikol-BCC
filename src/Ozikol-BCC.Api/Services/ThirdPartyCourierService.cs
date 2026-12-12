using System;
using System.Collections.Generic;
using System.Globalization;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Logging;
using Ozikol_BCC.Domain.Models;
using Ozikol_BCC.PaymentServices;

namespace Ozikol_BCC.Api.Services
{
    public sealed class CourierDeliveryOption
    {
        public string Provider { get; set; } = string.Empty; // "Stuart", "Gophr", "InHouse"
        public string DisplayName { get; set; } = string.Empty;
        public decimal Fee { get; set; }
        public decimal RawCourierQuote { get; set; }
        public bool IsFree { get; set; }
        public int EstimatedMinutes { get; set; }
        public bool IsLiveApiQuote { get; set; }
        public string Badge { get; set; } = string.Empty;
        public string? QuoteId { get; set; }
    }

    public sealed class CourierDispatchResult
    {
        public bool Success { get; set; }
        public string Provider { get; set; } = string.Empty;
        public string? ExternalJobId { get; set; }
        public string? TrackingUrl { get; set; }
        public string? ErrorMessage { get; set; }
    }

    public sealed class CourierJobStatusResult
    {
        public bool Success { get; set; }
        public string Provider { get; set; } = string.Empty;
        public string? ExternalJobId { get; set; }
        public string? RawStatus { get; set; }
        public string NormalizedStatus { get; set; } = string.Empty; // Dispatched | Picking Up | Out for Delivery | Delivered | Cancelled
        public string? TrackingUrl { get; set; }
        public string? CourierName { get; set; }
        public string? ErrorMessage { get; set; }
    }

    /// <summary>
    /// Integrates Stuart API v2 and Gophr Commercial API v3 for real-time quotes and courier dispatch.
    /// Supports both providers being active simultaneously so customers can choose at checkout.
    /// </summary>
    public sealed class ThirdPartyCourierService
    {
        private readonly IHttpClientFactory _httpClientFactory;
        private readonly IDataProtectionProvider _dataProtectionProvider;
        private readonly ILogger<ThirdPartyCourierService> _logger;

        public ThirdPartyCourierService(
            IHttpClientFactory httpClientFactory,
            IDataProtectionProvider dataProtectionProvider,
            ILogger<ThirdPartyCourierService> logger)
        {
            _httpClientFactory = httpClientFactory;
            _dataProtectionProvider = dataProtectionProvider;
            _logger = logger;
        }

        public static bool IsStuartEnabled(BcpTenantDeliverySetting cfg)
        {
            if (!cfg.EnableThirdPartyDelivery) return false;
            if (string.IsNullOrWhiteSpace(cfg.StuartClientId) || string.IsNullOrWhiteSpace(cfg.StuartClientSecret)) return false;
            var active = (cfg.ActiveCourierProvider ?? string.Empty).Trim();
            return active.Equals("Stuart", StringComparison.OrdinalIgnoreCase)
                || active.Equals("Both", StringComparison.OrdinalIgnoreCase)
                || active.Contains("Stuart", StringComparison.OrdinalIgnoreCase);
        }

        public static bool IsGophrEnabled(BcpTenantDeliverySetting cfg)
        {
            if (!cfg.EnableThirdPartyDelivery) return false;
            if (string.IsNullOrWhiteSpace(cfg.GophrApiKey)) return false;
            var active = (cfg.ActiveCourierProvider ?? string.Empty).Trim();
            return active.Equals("Gophr", StringComparison.OrdinalIgnoreCase)
                || active.Equals("Both", StringComparison.OrdinalIgnoreCase)
                || active.Contains("Gophr", StringComparison.OrdinalIgnoreCase);
        }

        public decimal ApplyCustomerFeeRule(BcpTenantDeliverySetting cfg, decimal rawQuote, decimal subtotal)
        {
            if (cfg.FreeDeliveryThreshold.HasValue && subtotal >= cfg.FreeDeliveryThreshold.Value)
                return 0m;

            var rule = (cfg.CourierFeeRule ?? "PassThrough").Trim();
            var adj = Math.Max(0m, cfg.CourierCustomerFeeAdjustment);

            return rule switch
            {
                "Subsidized" => Math.Max(0m, Math.Round(rawQuote - adj, 2)),
                "FlatRate" => Math.Round(adj > 0 ? adj : rawQuote, 2),
                "Markup" => Math.Round(rawQuote + adj, 2),
                _ => Math.Round(rawQuote, 2)
            };
        }

        private string BuildFullAddress(string? line1, string? city, string? postal, string? country)
        {
            var parts = new List<string>();
            if (!string.IsNullOrWhiteSpace(line1)) parts.Add(line1.Trim());
            if (!string.IsNullOrWhiteSpace(city)) parts.Add(city.Trim());
            if (!string.IsNullOrWhiteSpace(postal)) parts.Add(postal.Trim());
            if (!string.IsNullOrWhiteSpace(country)) parts.Add(country.Trim());
            return string.Join(", ", parts);
        }

        private async Task<string?> GetStuartAccessTokenAsync(HttpClient client, string baseUrl, string clientId, string clientSecret, CancellationToken ct)
        {
            using var req = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/oauth/token");
            req.Content = new FormUrlEncodedContent(new[]
            {
                new KeyValuePair<string, string>("grant_type", "client_credentials"),
                new KeyValuePair<string, string>("client_id", clientId),
                new KeyValuePair<string, string>("client_secret", clientSecret)
            });

            using var res = await client.SendAsync(req, ct);
            if (!res.IsSuccessStatusCode) return null;
            var json = await res.Content.ReadAsStringAsync(ct);
            using var doc = JsonDocument.Parse(json);
            return doc.RootElement.TryGetProperty("access_token", out var tok) ? tok.GetString() : null;
        }

        public async Task<CourierDeliveryOption?> GetStuartQuoteAsync(
            BcpTenantDeliverySetting cfg,
            string pickupAddress,
            string dropoffAddress,
            decimal subtotal,
            int fallbackTransitMinutes,
            decimal fallbackFee,
            CancellationToken ct = default)
        {
            if (!IsStuartEnabled(cfg)) return null;

            string clientId = StoreCredentialUnprotector.Unprotect(_dataProtectionProvider, cfg.StuartClientId);
            string clientSecret = StoreCredentialUnprotector.Unprotect(_dataProtectionProvider, cfg.StuartClientSecret);
            string baseUrl = string.Equals(cfg.StuartEnvironment, "production", StringComparison.OrdinalIgnoreCase)
                ? "https://api.stuart.com"
                : "https://api.sandbox.stuart.com";

            bool isFree = cfg.FreeDeliveryThreshold.HasValue && subtotal >= cfg.FreeDeliveryThreshold.Value;

            if (!string.IsNullOrWhiteSpace(clientId) && !string.IsNullOrWhiteSpace(clientSecret)
                && !string.IsNullOrWhiteSpace(pickupAddress) && !string.IsNullOrWhiteSpace(dropoffAddress))
            {
                try
                {
                    var client = _httpClientFactory.CreateClient();
                    var token = await GetStuartAccessTokenAsync(client, baseUrl, clientId, clientSecret, ct);
                    if (!string.IsNullOrWhiteSpace(token))
                    {
                        var payload = new
                        {
                            job = new
                            {
                                transport_type = "motorbike",
                                pickups = new[] { new { address = pickupAddress } },
                                dropoffs = new[] { new { address = dropoffAddress } }
                            }
                        };

                        using var req = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/v2/jobs/pricing");
                        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
                        req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

                        using var res = await client.SendAsync(req, ct);
                        var body = await res.Content.ReadAsStringAsync(ct);
                        if (res.IsSuccessStatusCode)
                        {
                            using var doc = JsonDocument.Parse(body);
                            decimal raw = 0m;
                            if (doc.RootElement.TryGetProperty("amount", out var amtEl))
                            {
                                if (amtEl.ValueKind == JsonValueKind.Number && amtEl.TryGetDecimal(out var d)) raw = d;
                                else if (amtEl.ValueKind == JsonValueKind.String && decimal.TryParse(amtEl.GetString(), NumberStyles.Any, CultureInfo.InvariantCulture, out var ds)) raw = ds;
                            }
                            if (raw > 0m)
                            {
                                return new CourierDeliveryOption
                                {
                                    Provider = "Stuart",
                                    DisplayName = "Stuart Express Courier",
                                    RawCourierQuote = raw,
                                    Fee = ApplyCustomerFeeRule(cfg, raw, subtotal),
                                    IsFree = isFree,
                                    EstimatedMinutes = cfg.AveragePrepTimeMinutes + Math.Max(15, fallbackTransitMinutes),
                                    IsLiveApiQuote = true,
                                    Badge = "Live Courier"
                                };
                            }
                        }
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Stuart quote API call failed; using configured fallback estimate.");
                }
            }

            return new CourierDeliveryOption
            {
                Provider = "Stuart",
                DisplayName = "Stuart Express Courier",
                RawCourierQuote = fallbackFee,
                Fee = ApplyCustomerFeeRule(cfg, fallbackFee, subtotal),
                IsFree = isFree,
                EstimatedMinutes = cfg.AveragePrepTimeMinutes + Math.Max(15, fallbackTransitMinutes),
                IsLiveApiQuote = false,
                Badge = "On-Demand Courier"
            };
        }

        public async Task<CourierDeliveryOption?> GetGophrQuoteAsync(
            BcpTenantDeliverySetting cfg,
            string pickupAddress,
            string dropoffAddress,
            decimal subtotal,
            int fallbackTransitMinutes,
            decimal fallbackFee,
            CancellationToken ct = default)
        {
            if (!IsGophrEnabled(cfg)) return null;

            string apiKey = StoreCredentialUnprotector.Unprotect(_dataProtectionProvider, cfg.GophrApiKey);
            string baseUrl = string.Equals(cfg.GophrEnvironment, "production", StringComparison.OrdinalIgnoreCase)
                ? "https://api.gophr.com/v3-commercial-api"
                : "https://api-sandbox.gophr.com/v3-commercial-api";

            bool isFree = cfg.FreeDeliveryThreshold.HasValue && subtotal >= cfg.FreeDeliveryThreshold.Value;

            if (!string.IsNullOrWhiteSpace(apiKey)
                && !string.IsNullOrWhiteSpace(pickupAddress) && !string.IsNullOrWhiteSpace(dropoffAddress))
            {
                try
                {
                    var client = _httpClientFactory.CreateClient();
                    var payload = new
                    {
                        pickups = new[] { new { address = pickupAddress } },
                        dropoffs = new[] { new { address = dropoffAddress } }
                    };

                    using var req = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/quotes");
                    req.Headers.Add("API-KEY", apiKey);
                    req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

                    using var res = await client.SendAsync(req, ct);
                    var body = await res.Content.ReadAsStringAsync(ct);
                    if (res.IsSuccessStatusCode)
                    {
                        using var doc = JsonDocument.Parse(body);
                        decimal raw = 0m;
                        string? quoteId = null;
                        var root = doc.RootElement;
                        if (root.TryGetProperty("id", out var qIdEl)) quoteId = qIdEl.ToString();
                        if (root.TryGetProperty("gross_price", out var gpEl) && gpEl.TryGetDecimal(out var gpd)) raw = gpd;
                        else if (root.TryGetProperty("price", out var pEl) && pEl.TryGetDecimal(out var pd)) raw = pd;
                        else if (root.TryGetProperty("data", out var dataEl))
                        {
                            if (dataEl.TryGetProperty("id", out var dqId)) quoteId = dqId.ToString();
                            if (dataEl.TryGetProperty("gross_price", out var dgp) && dgp.TryGetDecimal(out var dgpd)) raw = dgpd;
                            else if (dataEl.TryGetProperty("price", out var dp) && dp.TryGetDecimal(out var dpd)) raw = dpd;
                        }

                        if (raw > 0m)
                        {
                            return new CourierDeliveryOption
                            {
                                Provider = "Gophr",
                                DisplayName = "Gophr Same-Day Courier",
                                RawCourierQuote = raw,
                                Fee = ApplyCustomerFeeRule(cfg, raw, subtotal),
                                IsFree = isFree,
                                EstimatedMinutes = cfg.AveragePrepTimeMinutes + Math.Max(15, fallbackTransitMinutes),
                                IsLiveApiQuote = true,
                                QuoteId = quoteId,
                                Badge = "Live Courier"
                            };
                        }
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Gophr quote API call failed; using configured fallback estimate.");
                }
            }

            return new CourierDeliveryOption
            {
                Provider = "Gophr",
                DisplayName = "Gophr Same-Day Courier",
                RawCourierQuote = fallbackFee,
                Fee = ApplyCustomerFeeRule(cfg, fallbackFee, subtotal),
                IsFree = isFree,
                EstimatedMinutes = cfg.AveragePrepTimeMinutes + Math.Max(15, fallbackTransitMinutes),
                IsLiveApiQuote = false,
                Badge = "On-Demand Courier"
            };
        }

        public async Task<CourierDispatchResult> DispatchJobAsync(
            BcpTenantDeliverySetting cfg,
            BcpProductOrder order,
            CancellationToken ct = default)
        {
            var provider = (order.CourierProvider ?? string.Empty).Trim();
            if (!provider.Equals("Stuart", StringComparison.OrdinalIgnoreCase) &&
                !provider.Equals("Gophr", StringComparison.OrdinalIgnoreCase))
            {
                return new CourierDispatchResult { Success = false, Provider = provider, ErrorMessage = "No third-party courier assigned to this order." };
            }

            string pickupAddr = BuildFullAddress(cfg.PickupAddressLine1, cfg.PickupCity, cfg.PickupPostalCode, cfg.PickupCountry);
            string dropoffAddr = BuildFullAddress(order.ShippingAddressLine1, order.ShippingCity, order.ShippingPostalCode, order.ShippingCountry);

            if (string.IsNullOrWhiteSpace(pickupAddr) || string.IsNullOrWhiteSpace(dropoffAddr))
            {
                return new CourierDispatchResult
                {
                    Success = false,
                    Provider = provider,
                    ErrorMessage = "Store pickup address and customer delivery address are required for courier dispatch."
                };
            }

            if (provider.Equals("Stuart", StringComparison.OrdinalIgnoreCase))
            {
                string clientId = StoreCredentialUnprotector.Unprotect(_dataProtectionProvider, cfg.StuartClientId);
                string clientSecret = StoreCredentialUnprotector.Unprotect(_dataProtectionProvider, cfg.StuartClientSecret);
                if (string.IsNullOrWhiteSpace(clientId) || string.IsNullOrWhiteSpace(clientSecret))
                {
                    return new CourierDispatchResult { Success = false, Provider = "Stuart", ErrorMessage = "Stuart API credentials are not configured." };
                }

                string baseUrl = string.Equals(cfg.StuartEnvironment, "production", StringComparison.OrdinalIgnoreCase)
                    ? "https://api.stuart.com"
                    : "https://api.sandbox.stuart.com";

                var client = _httpClientFactory.CreateClient();
                var token = await GetStuartAccessTokenAsync(client, baseUrl, clientId, clientSecret, ct);
                if (string.IsNullOrWhiteSpace(token))
                {
                    return new CourierDispatchResult { Success = false, Provider = "Stuart", ErrorMessage = "Failed to authenticate with Stuart OAuth." };
                }

                var payload = new
                {
                    job = new
                    {
                        transport_type = "motorbike",
                        pickups = new[]
                        {
                            new
                            {
                                address = pickupAddr,
                                comment = $"Order {order.OrderNumber}",
                                contact = new
                                {
                                    company = cfg.StoreDisplayName ?? "Store",
                                    phone = cfg.PickupContactPhone ?? "+440000000000"
                                }
                            }
                        },
                        dropoffs = new[]
                        {
                            new
                            {
                                address = dropoffAddr,
                                package_description = $"Order {order.OrderNumber}",
                                client_reference = order.OrderNumber,
                                comment = order.CustomerOrderNotes ?? string.Empty,
                                contact = new
                                {
                                    firstname = order.CustomerName,
                                    phone = order.CustomerPhone ?? "+440000000000",
                                    email = order.CustomerEmail
                                }
                            }
                        }
                    }
                };

                using var req = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/v2/jobs");
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
                req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

                using var res = await client.SendAsync(req, ct);
                var body = await res.Content.ReadAsStringAsync(ct);
                if (!res.IsSuccessStatusCode)
                {
                    return new CourierDispatchResult { Success = false, Provider = "Stuart", ErrorMessage = $"Stuart dispatch failed ({(int)res.StatusCode}): {body}" };
                }

                using var doc = JsonDocument.Parse(body);
                string? jobId = doc.RootElement.TryGetProperty("id", out var idEl) ? idEl.ToString() : null;
                string? trackingUrl = null;
                if (doc.RootElement.TryGetProperty("deliveries", out var delArr) && delArr.ValueKind == JsonValueKind.Array && delArr.GetArrayLength() > 0)
                {
                    if (delArr[0].TryGetProperty("tracking_url", out var trEl)) trackingUrl = trEl.GetString();
                }

                return new CourierDispatchResult
                {
                    Success = true,
                    Provider = "Stuart",
                    ExternalJobId = jobId,
                    TrackingUrl = trackingUrl
                };
            }
            else
            {
                string apiKey = StoreCredentialUnprotector.Unprotect(_dataProtectionProvider, cfg.GophrApiKey);
                if (string.IsNullOrWhiteSpace(apiKey))
                {
                    return new CourierDispatchResult { Success = false, Provider = "Gophr", ErrorMessage = "Gophr API key is not configured." };
                }

                string baseUrl = string.Equals(cfg.GophrEnvironment, "production", StringComparison.OrdinalIgnoreCase)
                    ? "https://api.gophr.com/v3-commercial-api"
                    : "https://api-sandbox.gophr.com/v3-commercial-api";

                var client = _httpClientFactory.CreateClient();
                var payload = new
                {
                    external_id = order.OrderNumber,
                    pickups = new[]
                    {
                        new
                        {
                            address = pickupAddr,
                            contact_name = cfg.StoreDisplayName ?? "Store",
                            contact_phone = cfg.PickupContactPhone ?? "+440000000000",
                            instructions = cfg.PickupInstructions ?? string.Empty
                        }
                    },
                    dropoffs = new[]
                    {
                        new
                        {
                            address = dropoffAddr,
                            contact_name = order.CustomerName,
                            contact_phone = order.CustomerPhone ?? "+440000000000",
                            contact_email = order.CustomerEmail,
                            instructions = order.CustomerOrderNotes ?? string.Empty
                        }
                    }
                };

                using var req = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/jobs");
                req.Headers.Add("API-KEY", apiKey);
                req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

                using var res = await client.SendAsync(req, ct);
                var body = await res.Content.ReadAsStringAsync(ct);
                if (!res.IsSuccessStatusCode)
                {
                    return new CourierDispatchResult { Success = false, Provider = "Gophr", ErrorMessage = $"Gophr dispatch failed ({(int)res.StatusCode}): {body}" };
                }

                using var doc = JsonDocument.Parse(body);
                var root = doc.RootElement;
                string? jobId = root.TryGetProperty("id", out var idEl) ? idEl.ToString() : (root.TryGetProperty("job_id", out var jIdEl) ? jIdEl.ToString() : null);
                string? trackingUrl = root.TryGetProperty("tracking_url", out var trEl) ? trEl.GetString() : null;
                if (root.TryGetProperty("data", out var dataEl))
                {
                    if (string.IsNullOrWhiteSpace(jobId) && dataEl.TryGetProperty("id", out var did)) jobId = did.ToString();
                    if (string.IsNullOrWhiteSpace(trackingUrl) && dataEl.TryGetProperty("tracking_url", out var dtr)) trackingUrl = dtr.GetString();
                }

                return new CourierDispatchResult
                {
                    Success = true,
                    Provider = "Gophr",
                    ExternalJobId = jobId,
                    TrackingUrl = trackingUrl
                };
            }
        }

        public static string NormalizeCourierStatus(string? raw)
        {
            var s = (raw ?? string.Empty).Trim().ToLowerInvariant();
            if (string.IsNullOrEmpty(s)) return "Dispatched";
            if (s is "finished" or "delivered" or "completed") return "Delivered";
            if (s is "canceled" or "cancelled" or "expired" or "failed") return "Cancelled";
            if (s is "delivering" or "almost_delivering" or "waiting_at_dropoff" or "picked_up" or "in_transit" or "en_route_to_dropoff" or "on_delivery")
                return "Out for Delivery";
            if (s is "picking" or "almost_picking" or "waiting_at_pickup" or "at_pickup" or "en_route_to_pickup" or "picking_up" or "courier_assigned")
                return "Picking Up";
            return "Dispatched";
        }

        public async Task<CourierJobStatusResult> GetJobStatusAsync(
            BcpTenantDeliverySetting cfg,
            string provider,
            string externalJobId,
            CancellationToken ct = default)
        {
            if (string.IsNullOrWhiteSpace(externalJobId))
                return new CourierJobStatusResult { Success = false, Provider = provider, ErrorMessage = "External job ID is required." };

            bool isStuart = string.Equals(provider, "Stuart", StringComparison.OrdinalIgnoreCase);
            if (isStuart)
            {
                string clientId = StoreCredentialUnprotector.Unprotect(_dataProtectionProvider, cfg.StuartClientId);
                string clientSecret = StoreCredentialUnprotector.Unprotect(_dataProtectionProvider, cfg.StuartClientSecret);
                if (string.IsNullOrWhiteSpace(clientId) || string.IsNullOrWhiteSpace(clientSecret))
                    return new CourierJobStatusResult { Success = false, Provider = "Stuart", ErrorMessage = "Stuart credentials are not configured." };

                string baseUrl = string.Equals(cfg.StuartEnvironment, "production", StringComparison.OrdinalIgnoreCase)
                    ? "https://api.stuart.com"
                    : "https://api.sandbox.stuart.com";

                var client = _httpClientFactory.CreateClient();
                var token = await GetStuartAccessTokenAsync(client, baseUrl, clientId, clientSecret, ct);
                if (string.IsNullOrWhiteSpace(token))
                    return new CourierJobStatusResult { Success = false, Provider = "Stuart", ErrorMessage = "Unable to authenticate with Stuart." };

                using var req = new HttpRequestMessage(HttpMethod.Get, $"{baseUrl}/v2/jobs/{Uri.EscapeDataString(externalJobId.Trim())}");
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);

                using var res = await client.SendAsync(req, ct);
                var body = await res.Content.ReadAsStringAsync(ct);
                if (!res.IsSuccessStatusCode)
                    return new CourierJobStatusResult { Success = false, Provider = "Stuart", ErrorMessage = $"Stuart status check failed ({(int)res.StatusCode})." };

                using var doc = JsonDocument.Parse(body);
                var root = doc.RootElement;
                string? rawStatus = root.TryGetProperty("status", out var stEl) ? stEl.GetString() : null;
                string? trackingUrl = null;
                string? driverName = null;

                if (root.TryGetProperty("deliveries", out var delArr) && delArr.ValueKind == JsonValueKind.Array && delArr.GetArrayLength() > 0)
                {
                    var d0 = delArr[0];
                    if (d0.TryGetProperty("tracking_url", out var trEl)) trackingUrl = trEl.GetString();
                    if (d0.TryGetProperty("status", out var dStEl) && !string.IsNullOrWhiteSpace(dStEl.GetString()))
                        rawStatus = dStEl.GetString();
                }
                if (root.TryGetProperty("driver", out var drvEl) && drvEl.ValueKind == JsonValueKind.Object)
                {
                    var fn = drvEl.TryGetProperty("firstname", out var fEl) ? fEl.GetString() : null;
                    var ln = drvEl.TryGetProperty("lastname", out var lEl) ? lEl.GetString() : null;
                    var joined = $"{fn} {ln}".Trim();
                    if (!string.IsNullOrWhiteSpace(joined)) driverName = joined;
                }

                return new CourierJobStatusResult
                {
                    Success = true,
                    Provider = "Stuart",
                    ExternalJobId = externalJobId,
                    RawStatus = rawStatus,
                    NormalizedStatus = NormalizeCourierStatus(rawStatus),
                    TrackingUrl = trackingUrl,
                    CourierName = driverName
                };
            }
            else
            {
                string apiKey = StoreCredentialUnprotector.Unprotect(_dataProtectionProvider, cfg.GophrApiKey);
                if (string.IsNullOrWhiteSpace(apiKey))
                    return new CourierJobStatusResult { Success = false, Provider = "Gophr", ErrorMessage = "Gophr API key is not configured." };

                string baseUrl = string.Equals(cfg.GophrEnvironment, "production", StringComparison.OrdinalIgnoreCase)
                    ? "https://api.gophr.com/v3-commercial-api"
                    : "https://api-sandbox.gophr.com/v3-commercial-api";

                var client = _httpClientFactory.CreateClient();
                using var req = new HttpRequestMessage(HttpMethod.Get, $"{baseUrl}/jobs/{Uri.EscapeDataString(externalJobId.Trim())}");
                req.Headers.Add("API-KEY", apiKey);

                using var res = await client.SendAsync(req, ct);
                var body = await res.Content.ReadAsStringAsync(ct);
                if (!res.IsSuccessStatusCode)
                    return new CourierJobStatusResult { Success = false, Provider = "Gophr", ErrorMessage = $"Gophr status check failed ({(int)res.StatusCode})." };

                using var doc = JsonDocument.Parse(body);
                var root = doc.RootElement;
                var target = root.TryGetProperty("data", out var dataEl) && dataEl.ValueKind == JsonValueKind.Object ? dataEl : root;

                string? rawStatus = target.TryGetProperty("status", out var stEl) ? stEl.GetString()
                    : (target.TryGetProperty("state", out var stateEl) ? stateEl.GetString() : null);
                string? trackingUrl = target.TryGetProperty("tracking_url", out var trEl) ? trEl.GetString() : null;
                string? driverName = null;
                if (target.TryGetProperty("courier", out var cEl) && cEl.ValueKind == JsonValueKind.Object &&
                    cEl.TryGetProperty("name", out var nEl))
                {
                    driverName = nEl.GetString();
                }

                return new CourierJobStatusResult
                {
                    Success = true,
                    Provider = "Gophr",
                    ExternalJobId = externalJobId,
                    RawStatus = rawStatus,
                    NormalizedStatus = NormalizeCourierStatus(rawStatus),
                    TrackingUrl = trackingUrl,
                    CourierName = driverName
                };
            }
        }
    }
}
