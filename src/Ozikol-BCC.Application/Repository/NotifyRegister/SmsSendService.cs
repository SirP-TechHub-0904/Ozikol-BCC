using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging;
using Ozikol.MasterPersistence.EF.MasterSQL;

namespace Ozikol_BCC.Application.Repository.NotifyRegister
{
    /// <summary>
    /// System SMS gateway powered by Kudi SMS (https://www.kudisms.net/docs/).
    /// Automatically routes Nigerian numbers (+234 / 0...) to POST /api/sms (Corporate/OTP gateway)
    /// and international numbers to POST /api/intcomposesms using cached GET /api/getcountry IDs.
    /// </summary>
    public class SmsSendService : ISmsSendService
    {
        private const string KudiDomesticUrl = "https://my.kudisms.net/api/sms";
        private const string KudiInternationalUrl = "https://my.kudisms.net/api/intcomposesms";
        private const string KudiCountriesUrl = "https://my.kudisms.net/api/getcountry";
        private const string CountriesCacheKey = "system_sms:kudi_countries_v1";

        private readonly MasterCatalogDbContext _masterDb;
        private readonly IHttpClientFactory _httpClientFactory;
        private readonly IMemoryCache _cache;
        private readonly ILogger<SmsSendService> _logger;

        public SmsSendService(
            MasterCatalogDbContext masterDb,
            IHttpClientFactory httpClientFactory,
            IMemoryCache cache,
            ILogger<SmsSendService> logger)
        {
            _masterDb = masterDb;
            _httpClientFactory = httpClientFactory;
            _cache = cache;
            _logger = logger;
        }

        public async Task SendSms(string contact, string message)
        {
            await SendSystemSmsAsync(contact, message);
        }

        public async Task<bool> SendSmsWithResult(string contact, string message)
        {
            var res = await SendSystemSmsAsync(contact, message);
            return res.Success;
        }

        public async Task<SmsSendResult> SendCampaignSmsAsync(string contact, string message, string senderId)
        {
            var res = await SendSystemSmsAsync(contact, message, senderId);
            if (res.Success) return SmsSendResult.Success;
            if (string.Equals(res.Route, "Unconfigured", StringComparison.OrdinalIgnoreCase))
                return SmsSendResult.ProviderUnconfigured;
            return SmsSendResult.Failed;
        }

        public async Task<KudiSmsDispatchResult> SendSystemSmsAsync(
            string phoneNumber,
            string message,
            string? senderIdOverride = null,
            CancellationToken ct = default)
        {
            var normalized = NormalizePhoneNumber(phoneNumber);
            if (string.IsNullOrWhiteSpace(normalized) || normalized.Length < 7)
            {
                return new KudiSmsDispatchResult(false, "Invalid", null, normalized, string.Empty, null,
                    "A valid recipient phone number with country code is required.");
            }

            if (string.IsNullOrWhiteSpace(message))
            {
                return new KudiSmsDispatchResult(false, "Invalid", null, normalized, string.Empty, null,
                    "SMS message body cannot be empty.");
            }

            var cfg = await _masterDb.MasterPlatformSettings
                .AsNoTracking()
                .Select(s => new
                {
                    s.PlatformKudiSmsToken,
                    s.PlatformKudiDomesticSenderId,
                    s.PlatformKudiInternationalSenderId
                })
                .FirstOrDefaultAsync(ct);

            var token = cfg?.PlatformKudiSmsToken?.Trim();
            if (string.IsNullOrWhiteSpace(token))
            {
                _logger.LogWarning("[SystemSMS] Kudi SMS token is not configured in Central PlatformSettings.");
                return new KudiSmsDispatchResult(false, "Unconfigured", null, normalized, string.Empty, null,
                    "System SMS (Kudi SMS) is not configured in Central Platform Settings.");
            }

            var isNigeria = normalized.StartsWith("234", StringComparison.Ordinal);
            var client = _httpClientFactory.CreateClient();

            if (isNigeria)
            {
                var senderId = CleanSenderId(senderIdOverride ?? cfg?.PlatformKudiDomesticSenderId, "Ozikol");
                var form = new Dictionary<string, string>
                {
                    ["token"] = token,
                    ["senderID"] = senderId,
                    ["recipients"] = normalized,
                    ["message"] = message,
                    ["gateway"] = "2"
                };

                return await PostKudiAsync(client, KudiDomesticUrl, "KudiDomestic", null, normalized, senderId, form, ct);
            }

            // International routing via /api/getcountry + /api/intcomposesms
            var countries = await GetSupportedCountriesInternalAsync(token, ct);
            var matchedCountry = MatchCountryByPrefix(normalized, countries);
            if (matchedCountry == null)
            {
                return new KudiSmsDispatchResult(false, "KudiInternational", null, normalized, string.Empty, null,
                    $"Destination country for number '{normalized}' is not supported by Kudi SMS /getcountry or country list could not be loaded.");
            }

            var intlSenderId = CleanSenderId(
                senderIdOverride ?? cfg?.PlatformKudiInternationalSenderId ?? cfg?.PlatformKudiDomesticSenderId,
                "Ozikol");

            var intlForm = new Dictionary<string, string>
            {
                ["token"] = token,
                ["country_id"] = matchedCountry.CountryId,
                ["recipients"] = normalized,
                ["message"] = message,
                ["senderID"] = intlSenderId
            };

            return await PostKudiAsync(client, KudiInternationalUrl, "KudiInternational", matchedCountry.CountryId, normalized, intlSenderId, intlForm, ct);
        }

        public async Task<IReadOnlyList<KudiCountryItem>> GetSupportedCountriesAsync(CancellationToken ct = default)
        {
            var token = await _masterDb.MasterPlatformSettings
                .AsNoTracking()
                .Select(s => s.PlatformKudiSmsToken)
                .FirstOrDefaultAsync(ct);

            if (string.IsNullOrWhiteSpace(token))
                return Array.Empty<KudiCountryItem>();

            return await GetSupportedCountriesInternalAsync(token.Trim(), ct);
        }

        private async Task<IReadOnlyList<KudiCountryItem>> GetSupportedCountriesInternalAsync(string token, CancellationToken ct)
        {
            if (_cache.TryGetValue(CountriesCacheKey, out IReadOnlyList<KudiCountryItem>? cached) && cached != null)
                return cached;

            try
            {
                var client = _httpClientFactory.CreateClient();
                var resp = await client.GetAsync($"{KudiCountriesUrl}?token={Uri.EscapeDataString(token)}", ct);
                var body = await resp.Content.ReadAsStringAsync(ct);
                if (!resp.IsSuccessStatusCode || string.IsNullOrWhiteSpace(body))
                {
                    _logger.LogWarning("[SystemSMS] Kudi /getcountry failed ({Status}): {Body}", resp.StatusCode, body);
                    return Array.Empty<KudiCountryItem>();
                }

                var parsed = ParseKudiCountries(body);
                if (parsed.Count > 0)
                {
                    _cache.Set(CountriesCacheKey, (IReadOnlyList<KudiCountryItem>)parsed, new MemoryCacheEntryOptions
                    {
                        AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(24),
                        Size = 1
                    });
                }
                return parsed;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "[SystemSMS] Error fetching Kudi /getcountry.");
                return Array.Empty<KudiCountryItem>();
            }
        }

        private async Task<KudiSmsDispatchResult> PostKudiAsync(
            HttpClient client,
            string url,
            string routeName,
            string? countryId,
            string normalizedRecipient,
            string senderId,
            Dictionary<string, string> form,
            CancellationToken ct)
        {
            try
            {
                using var content = new MultipartFormDataContent();
                foreach (var kv in form)
                {
                    content.Add(new StringContent(kv.Value), kv.Key);
                }
                var resp = await client.PostAsync(url, content, ct);
                var body = await resp.Content.ReadAsStringAsync(ct);

                var (ok, errorMsg) = EvaluateKudiResponse(resp.IsSuccessStatusCode, body);
                if (!ok)
                {
                    _logger.LogWarning("[SystemSMS] {Route} failed for {Recipient}: {Error} | Raw={Raw}",
                        routeName, normalizedRecipient, errorMsg, body);
                }

                return new KudiSmsDispatchResult(ok, routeName, countryId, normalizedRecipient, senderId, body, errorMsg);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "[SystemSMS] Exception calling {Route} for {Recipient}.", routeName, normalizedRecipient);
                return new KudiSmsDispatchResult(false, routeName, countryId, normalizedRecipient, senderId, null, ex.Message);
            }
        }

        private static (bool Ok, string? ErrorMessage) EvaluateKudiResponse(bool httpOk, string body)
        {
            if (string.IsNullOrWhiteSpace(body))
                return (httpOk, httpOk ? null : "Empty response from Kudi SMS.");

            try
            {
                using var doc = JsonDocument.Parse(body);
                var root = doc.RootElement;
                if (root.ValueKind == JsonValueKind.Object)
                {
                    if (root.TryGetProperty("status", out var statusEl))
                    {
                        var st = statusEl.GetString() ?? string.Empty;
                        if (st.Equals("error", StringComparison.OrdinalIgnoreCase))
                        {
                            var msg = root.TryGetProperty("msg", out var m) ? m.GetString()
                                : root.TryGetProperty("message", out var m2) ? m2.GetString()
                                : body;
                            return (false, msg ?? "Kudi SMS rejected the request.");
                        }
                        if (st.Equals("success", StringComparison.OrdinalIgnoreCase))
                            return (true, null);
                    }

                    if (root.TryGetProperty("error_code", out var errEl))
                    {
                        var code = errEl.ToString();
                        if (!string.IsNullOrWhiteSpace(code) && code != "000" && code != "0")
                        {
                            var msg = root.TryGetProperty("msg", out var m) ? m.GetString() : body;
                            return (false, msg ?? $"Kudi SMS error {code}");
                        }
                    }
                }
            }
            catch
            {
                // Non-JSON response; fall back to HTTP status
            }

            return (httpOk, httpOk ? null : body);
        }

        private static List<KudiCountryItem> ParseKudiCountries(string json)
        {
            var result = new List<KudiCountryItem>();
            try
            {
                using var doc = JsonDocument.Parse(json);
                JsonElement arrayEl = doc.RootElement;
                if (arrayEl.ValueKind == JsonValueKind.Object)
                {
                    if (arrayEl.TryGetProperty("data", out var d) && d.ValueKind == JsonValueKind.Array)
                        arrayEl = d;
                    else if (arrayEl.TryGetProperty("countries", out var c) && c.ValueKind == JsonValueKind.Array)
                        arrayEl = c;
                }

                if (arrayEl.ValueKind != JsonValueKind.Array)
                    return result;

                foreach (var item in arrayEl.EnumerateArray())
                {
                    var id = GetStringProp(item, "country_id", "id");
                    var name = GetStringProp(item, "country_name", "country", "name");
                    var dial = GetStringProp(item, "phonecode", "dial_code", "country_code", "code");
                    if (string.IsNullOrWhiteSpace(id) || string.IsNullOrWhiteSpace(dial))
                        continue;

                    var cleanDial = new string(dial.Where(char.IsDigit).ToArray());
                    if (string.IsNullOrWhiteSpace(cleanDial))
                        continue;

                    result.Add(new KudiCountryItem(id, name ?? cleanDial, cleanDial));
                }
            }
            catch
            {
                // Return empty if response cannot be parsed
            }
            return result;
        }

        private static string? GetStringProp(JsonElement el, params string[] names)
        {
            foreach (var n in names)
            {
                if (el.TryGetProperty(n, out var v) && v.ValueKind != JsonValueKind.Null && v.ValueKind != JsonValueKind.Undefined)
                    return v.ToString().Trim();
            }
            return null;
        }

        private static KudiCountryItem? MatchCountryByPrefix(string normalizedPhone, IReadOnlyList<KudiCountryItem> countries)
        {
            return countries
                .Where(c => !string.IsNullOrWhiteSpace(c.DialCode) && normalizedPhone.StartsWith(c.DialCode, StringComparison.Ordinal))
                .OrderByDescending(c => c.DialCode.Length)
                .FirstOrDefault();
        }

        private static string NormalizePhoneNumber(string raw)
        {
            if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
            var digits = new string(raw.Where(char.IsDigit).ToArray());
            if (digits.StartsWith("00", StringComparison.Ordinal))
                digits = digits[2..];

            // Nigerian local 11-digit format (e.g., 08012345678 -> 2348012345678)
            if (digits.Length == 11 && digits.StartsWith("0", StringComparison.Ordinal))
                digits = "234" + digits[1..];

            return digits;
        }

        private static string CleanSenderId(string? raw, string fallback)
        {
            var s = string.IsNullOrWhiteSpace(raw) ? fallback : raw.Trim();
            return s.Length > 11 ? s[..11] : s;
        }
    }
}
