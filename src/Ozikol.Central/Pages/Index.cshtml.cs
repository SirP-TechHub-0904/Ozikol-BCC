using System.Globalization;
using System.Net.Http;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.RazorPages;

namespace Ozikol.Central.Pages
{
    /// <summary>
    /// Page model representing the main landing homepage of the Ozikol Central Portal.
    /// Manages the presentation of the 9 modular enterprise suites, live Trustpilot reviews, and customer conversion paths.
    /// </summary>
    public class IndexModel : PageModel
    {
        private const string TrustpilotProfileUrl = "https://www.trustpilot.com/review/ozikol.cloud";
        private static readonly TimeSpan CacheDuration = TimeSpan.FromMinutes(30);
        private static readonly HttpClient SharedHttpClient = new() { Timeout = TimeSpan.FromSeconds(5) };
        private static readonly SemaphoreSlim CacheLock = new(1, 1);
        private static List<TrustpilotReviewItem> _cachedReviews = new();
        private static DateTime _cacheExpiresAtUtc = DateTime.MinValue;

        private readonly ILogger<IndexModel> _logger;

        /// <summary>
        /// Initializes a new instance of the <see cref="IndexModel"/> class.
        /// </summary>
        /// <param name="logger">Application logger instance.</param>
        public IndexModel(ILogger<IndexModel> logger)
        {
            _logger = logger;
        }

        /// <summary>
        /// Gets the live customer reviews fetched from Trustpilot.
        /// </summary>
        public List<TrustpilotReviewItem> TrustpilotReviews { get; private set; } = new();

        /// <summary>
        /// Handles HTTP GET requests for the central landing page and loads cached Trustpilot reviews.
        /// </summary>
        public async Task OnGetAsync()
        {
            TrustpilotReviews = await GetTrustpilotReviewsAsync();
        }

        private async Task<List<TrustpilotReviewItem>> GetTrustpilotReviewsAsync()
        {
            if (DateTime.UtcNow < _cacheExpiresAtUtc)
            {
                return _cachedReviews;
            }

            await CacheLock.WaitAsync();
            try
            {
                if (DateTime.UtcNow < _cacheExpiresAtUtc)
                {
                    return _cachedReviews;
                }

                var fresh = await FetchTrustpilotReviewsFromWebAsync();
                _cachedReviews = fresh;
                _cacheExpiresAtUtc = DateTime.UtcNow.Add(CacheDuration);
                return _cachedReviews;
            }
            catch (Exception ex)
            {
                _logger.LogDebug(ex, "Unable to refresh live Trustpilot reviews; using cached list.");
                _cacheExpiresAtUtc = DateTime.UtcNow.Add(TimeSpan.FromMinutes(5));
                return _cachedReviews;
            }
            finally
            {
                CacheLock.Release();
            }
        }

        private async Task<List<TrustpilotReviewItem>> FetchTrustpilotReviewsFromWebAsync()
        {
            var results = new List<TrustpilotReviewItem>();
            using var req = new HttpRequestMessage(HttpMethod.Get, TrustpilotProfileUrl);
            req.Headers.TryAddWithoutValidation("User-Agent", "Mozilla/5.0 (compatible; OzikolPortal/1.0)");
            req.Headers.TryAddWithoutValidation("Accept-Language", "en-US,en;q=0.9");

            using var resp = await SharedHttpClient.SendAsync(req);
            if (!resp.IsSuccessStatusCode)
            {
                return results;
            }

            var html = await resp.Content.ReadAsStringAsync();
            if (string.IsNullOrWhiteSpace(html))
            {
                return results;
            }

            // 1. Primary: Parse Next.js __NEXT_DATA__ payload embedded on Trustpilot public profile pages
            var nextDataMatch = Regex.Match(html, @"<script[^>]*id=""__NEXT_DATA__""[^>]*>([\s\S]*?)</script>", RegexOptions.IgnoreCase);
            if (nextDataMatch.Success)
            {
                try
                {
                    using var doc = JsonDocument.Parse(nextDataMatch.Groups[1].Value);
                    if (doc.RootElement.TryGetProperty("props", out var props) &&
                        props.TryGetProperty("pageProps", out var pageProps) &&
                        pageProps.TryGetProperty("reviews", out var reviewsArr) &&
                        reviewsArr.ValueKind == JsonValueKind.Array)
                    {
                        foreach (var r in reviewsArr.EnumerateArray())
                        {
                            var body = r.TryGetProperty("text", out var textProp) ? textProp.GetString()?.Trim() : null;
                            var title = r.TryGetProperty("title", out var titleProp) ? titleProp.GetString()?.Trim() : null;
                            var rating = r.TryGetProperty("rating", out var ratingProp) && ratingProp.TryGetInt32(out var rVal) ? Math.Clamp(rVal, 1, 5) : 5;
                            var author = "Verified Reviewer";
                            if (r.TryGetProperty("consumer", out var consumer) && consumer.TryGetProperty("displayName", out var nameProp))
                            {
                                var dn = nameProp.GetString()?.Trim();
                                if (!string.IsNullOrWhiteSpace(dn)) author = dn;
                            }

                            var dateDisplay = "Verified on Trustpilot";
                            if (r.TryGetProperty("dates", out var dates) && dates.TryGetProperty("publishedDate", out var pubProp) &&
                                DateTime.TryParse(pubProp.GetString(), CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out var parsedDate))
                            {
                                dateDisplay = parsedDate.ToString("MMM dd, yyyy", CultureInfo.InvariantCulture);
                            }

                            if (!string.IsNullOrWhiteSpace(body) || !string.IsNullOrWhiteSpace(title))
                            {
                                results.Add(new TrustpilotReviewItem
                                {
                                    AuthorName = author,
                                    AuthorInitials = ComputeInitials(author),
                                    Title = title ?? string.Empty,
                                    Body = body ?? title ?? string.Empty,
                                    Rating = rating,
                                    PublishedDateDisplay = dateDisplay
                                });
                            }
                        }
                    }
                }
                catch (Exception parseEx)
                {
                    _logger.LogDebug(parseEx, "Could not parse Trustpilot __NEXT_DATA__ JSON.");
                }
            }

            if (results.Count > 0)
            {
                return results;
            }

            // 2. Fallback: Parse application/ld+json Review nodes
            var ldMatches = Regex.Matches(html, @"<script[^>]*type=""application/ld\+json""[^>]*>([\s\S]*?)</script>", RegexOptions.IgnoreCase);
            foreach (Match ld in ldMatches)
            {
                try
                {
                    using var doc = JsonDocument.Parse(ld.Groups[1].Value);
                    ExtractJsonLdReviews(doc.RootElement, results);
                }
                catch
                {
                    // Ignore malformed JSON-LD blocks
                }
            }

            return results;
        }

        private static void ExtractJsonLdReviews(JsonElement element, List<TrustpilotReviewItem> results)
        {
            if (element.ValueKind == JsonValueKind.Array)
            {
                foreach (var item in element.EnumerateArray())
                {
                    ExtractJsonLdReviews(item, results);
                }
                return;
            }

            if (element.ValueKind != JsonValueKind.Object)
            {
                return;
            }

            if (element.TryGetProperty("@graph", out var graph))
            {
                ExtractJsonLdReviews(graph, results);
            }

            if (element.TryGetProperty("@type", out var typeProp) &&
                string.Equals(typeProp.GetString(), "Review", StringComparison.OrdinalIgnoreCase))
            {
                var body = element.TryGetProperty("reviewBody", out var bodyProp) ? bodyProp.GetString()?.Trim() : null;
                var title = element.TryGetProperty("headline", out var headProp) ? headProp.GetString()?.Trim() : null;
                var author = "Verified Reviewer";
                if (element.TryGetProperty("author", out var authProp) && authProp.TryGetProperty("name", out var authName))
                {
                    var n = authName.GetString()?.Trim();
                    if (!string.IsNullOrWhiteSpace(n)) author = n;
                }

                var rating = 5;
                if (element.TryGetProperty("reviewRating", out var rrProp) &&
                    rrProp.TryGetProperty("ratingValue", out var rvProp) &&
                    int.TryParse(rvProp.ToString(), out var parsedRating))
                {
                    rating = Math.Clamp(parsedRating, 1, 5);
                }

                var dateDisplay = "Verified on Trustpilot";
                if (element.TryGetProperty("datePublished", out var dpProp) &&
                    DateTime.TryParse(dpProp.GetString(), CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal, out var dt))
                {
                    dateDisplay = dt.ToString("MMM dd, yyyy", CultureInfo.InvariantCulture);
                }

                if (!string.IsNullOrWhiteSpace(body) || !string.IsNullOrWhiteSpace(title))
                {
                    results.Add(new TrustpilotReviewItem
                    {
                        AuthorName = author,
                        AuthorInitials = ComputeInitials(author),
                        Title = title ?? string.Empty,
                        Body = body ?? title ?? string.Empty,
                        Rating = rating,
                        PublishedDateDisplay = dateDisplay
                    });
                }
            }
        }

        private static string ComputeInitials(string name)
        {
            var parts = name.Split(' ', StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 0) return "TP";
            if (parts.Length == 1) return parts[0].Length >= 2 ? parts[0][..2].ToUpperInvariant() : parts[0].ToUpperInvariant();
            return $"{char.ToUpperInvariant(parts[0][0])}{char.ToUpperInvariant(parts[^1][0])}";
        }

        /// <summary>
        /// Represents a single customer review fetched from Trustpilot.
        /// </summary>
        public sealed class TrustpilotReviewItem
        {
            /// <summary>Gets or sets the reviewer's display name.</summary>
            public string AuthorName { get; set; } = string.Empty;

            /// <summary>Gets or sets the reviewer's avatar initials.</summary>
            public string AuthorInitials { get; set; } = "TP";

            /// <summary>Gets or sets the optional review headline.</summary>
            public string Title { get; set; } = string.Empty;

            /// <summary>Gets or sets the review body text.</summary>
            public string Body { get; set; } = string.Empty;

            /// <summary>Gets or sets the 1–5 star rating.</summary>
            public int Rating { get; set; } = 5;

            /// <summary>Gets or sets the formatted published date string.</summary>
            public string PublishedDateDisplay { get; set; } = string.Empty;
        }
    }
}
