using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Ozikol_BCC.Api.Authorization;
using Ozikol_BCC.Api.Attributes;
using Ozikol_BCC.Api.Models;
using Ozikol_BCC.Api.Services;
using Ozikol_BCC.Domain.Constants;
using Ozikol_BCC.Domain.Models;
using Ozikol_BCC.Infrastructure.TenantSupport;
using Ozikol_BCC.Persistence.EF.SQL;
using static Ozikol_BCC.Domain.Enum.Enum;

namespace Ozikol_BCC.Api.Controllers
{
    /// <summary>
    /// Dedicated 4-page Store Analytics &amp; Operations controller.
    /// Each endpoint serves strictly one routed tab from real tenant database records
    /// (plus in-memory live visitor presence on Tab 1) so no unnecessary queries run.
    /// </summary>
    [ApiController]
    [Route("api/[controller]")]
    [RequireFeature("bcp-store-ecommerce")]
    [Authorize(Policy = AuthPolicies.CommerceStudio)]
    [RequireFeaturePermission("Store.Dashboard", BcpActionRole.ReadOnly)]
    [Tags("Store Studio - 4-Page Analytics & Intelligence")]
    public class StoreAnalyticsApiController : ControllerBase
    {
        private readonly DashboardDbContext _db;
        private readonly StoreLivePresenceService? _presence;
        private readonly ITenantProvider? _tenantProvider;

        /// <summary>
        /// Initializes a new instance of the <see cref="StoreAnalyticsApiController"/> class.
        /// </summary>
        public StoreAnalyticsApiController(
            DashboardDbContext db,
            StoreLivePresenceService? presence = null,
            ITenantProvider? tenantProvider = null)
        {
            _db = db;
            _presence = presence;
            _tenantProvider = tenantProvider;
        }

        private async Task<(string Code, string Symbol)> GetTenantCurrencyAsync()
        {
            var cfg = await _db.MisConfigurationSettings.AsNoTracking().FirstOrDefaultAsync();
            var code = string.IsNullOrWhiteSpace(cfg?.CurrencyCode) ? string.Empty : cfg.CurrencyCode.Trim().ToUpperInvariant();
            var symbol = string.IsNullOrWhiteSpace(cfg?.CurrencySymbol) ? string.Empty : cfg.CurrencySymbol.Trim();
            return (code, symbol);
        }

        private static (DateTime StartUtc, DateTime EndUtc, DateTime PrevStartUtc, DateTime PrevEndUtc, string ComparisonLabel, bool IsHourly) ResolveDateWindow(
            string? startDate,
            string? endDate)
        {
            var today = DateTime.UtcNow.Date;
            DateTime start = today;
            DateTime endDay = today;

            if (!string.IsNullOrWhiteSpace(startDate) &&
                DateTime.TryParse(startDate, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var parsedStart))
            {
                start = parsedStart.Date;
            }

            if (!string.IsNullOrWhiteSpace(endDate) &&
                DateTime.TryParse(endDate, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal | DateTimeStyles.AdjustToUniversal, out var parsedEnd))
            {
                endDay = parsedEnd.Date;
            }

            if (endDay < start) (start, endDay) = (endDay, start);

            var endInclusive = endDay.AddDays(1).AddTicks(-1);
            int spanDays = Math.Max(1, (int)Math.Round((endDay - start).TotalDays) + 1);

            var prevEndDay = start.AddDays(-1);
            var prevStart = prevEndDay.AddDays(-(spanDays - 1));
            var prevEndInclusive = prevEndDay.AddDays(1).AddTicks(-1);

            string cmpLabel = spanDays == 1 && start == today
                ? "vs. Yesterday"
                : spanDays == 1
                    ? $"vs. {prevStart:MMM dd}"
                    : $"vs. Prev {spanDays} Days";

            return (start, endInclusive, prevStart, prevEndInclusive, cmpLabel, spanDays <= 1);
        }

        private static bool IsValidCommercialOrder(BcpProductOrder o) =>
            o.OrderStatus != ProductOrderStatus.Cancelled &&
            o.OrderStatus != ProductOrderStatus.Refunded;

        private static decimal NetOrderValue(BcpProductOrder o) =>
            IsValidCommercialOrder(o) ? Math.Max(0m, o.TotalAmount - o.RefundedAmount) : 0m;

        private static decimal CalcDeltaPct(decimal current, decimal previous)
        {
            if (previous <= 0m) return current > 0m ? 100m : 0m;
            return Math.Round(((current - previous) / previous) * 100m, 1);
        }

        // =========================================================================
        // TAB 1: LIVE OVERVIEW (/store/console)
        // =========================================================================

        /// <summary>
        /// Serves Tab 1 (Live Overview): date-filtered KPIs (default Today -> Today),
        /// hourly/daily revenue comparison chart, live storefront visitors &amp; active pages,
        /// session conversion funnel, low-stock alerts, and recent orders.
        /// </summary>
        [HttpGet("live-overview")]
        public async Task<IActionResult> GetLiveOverview([FromQuery] string? startDate, [FromQuery] string? endDate)
        {
            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            var win = ResolveDateWindow(startDate, endDate);

            // Current & Previous period orders
            var currentOrders = await _db.BcpProductOrders
                .AsNoTracking()
                .Where(o => o.CreatedAtUtc >= win.StartUtc && o.CreatedAtUtc <= win.EndUtc)
                .ToListAsync();

            var prevOrders = await _db.BcpProductOrders
                .AsNoTracking()
                .Where(o => o.CreatedAtUtc >= win.PrevStartUtc && o.CreatedAtUtc <= win.PrevEndUtc)
                .ToListAsync();

            // Global live queue (all currently unfulfilled pending/processing orders regardless of date filter)
            var pendingCount = await _db.BcpProductOrders.AsNoTracking().CountAsync(o => o.OrderStatus == ProductOrderStatus.Pending);
            var preparingCount = await _db.BcpProductOrders.AsNoTracking().CountAsync(o => o.OrderStatus == ProductOrderStatus.Processing);
            var inTransitCount = await _db.BcpProductOrders.AsNoTracking().CountAsync(o =>
                o.OrderStatus == ProductOrderStatus.Processing &&
                o.FulfillmentType != "ClickAndCollect");

            var validCurrent = currentOrders.Where(IsValidCommercialOrder).ToList();
            var validPrev = prevOrders.Where(IsValidCommercialOrder).ToList();

            decimal netRev = validCurrent.Sum(NetOrderValue);
            decimal prevNetRev = validPrev.Sum(NetOrderValue);
            int orderCount = validCurrent.Count;
            int prevOrderCount = validPrev.Count;
            decimal aov = orderCount > 0 ? Math.Round(netRev / orderCount, 2) : 0m;
            decimal prevAov = prevOrderCount > 0 ? Math.Round(prevNetRev / prevOrderCount, 2) : 0m;

            decimal refundedInRange = currentOrders.Sum(o => o.RefundedAmount) +
                currentOrders.Where(o => o.OrderStatus == ProductOrderStatus.Refunded && o.RefundedAmount == 0m).Sum(o => o.TotalAmount);
            decimal discountsInRange = validCurrent.Sum(o => o.DiscountAmount);

            int onlineOrders = validCurrent.Count(o => !string.Equals(o.OrderChannel, "CounterPOS", StringComparison.OrdinalIgnoreCase));
            int posOrders = validCurrent.Count(o => string.Equals(o.OrderChannel, "CounterPOS", StringComparison.OrdinalIgnoreCase));

            // Chart series (24h hourly if 1-day range; daily buckets otherwise)
            var chartSeries = new List<object>();
            if (win.IsHourly)
            {
                for (int hr = 0; hr < 24; hr++)
                {
                    var curHr = validCurrent.Where(o => o.CreatedAtUtc.Hour == hr).ToList();
                    var prevHr = validPrev.Where(o => o.CreatedAtUtc.Hour == hr).ToList();
                    chartSeries.Add(new
                    {
                        label = $"{hr:00}:00",
                        shortLabel = $"{hr:00}h",
                        currentRevenue = Math.Round(curHr.Sum(NetOrderValue), 2),
                        previousRevenue = Math.Round(prevHr.Sum(NetOrderValue), 2),
                        currentOrders = curHr.Count
                    });
                }
            }
            else
            {
                int totalDays = Math.Max(1, (int)Math.Round((win.EndUtc.Date - win.StartUtc.Date).TotalDays) + 1);
                for (int d = 0; d < totalDays; d++)
                {
                    var dayDate = win.StartUtc.Date.AddDays(d);
                    var prevDayDate = win.PrevStartUtc.Date.AddDays(d);
                    var curDay = validCurrent.Where(o => o.CreatedAtUtc.Date == dayDate).ToList();
                    var prevDay = validPrev.Where(o => o.CreatedAtUtc.Date == prevDayDate).ToList();
                    chartSeries.Add(new
                    {
                        label = dayDate.ToString("MMM dd"),
                        shortLabel = dayDate.ToString("dd MMM"),
                        currentRevenue = Math.Round(curDay.Sum(NetOrderValue), 2),
                        previousRevenue = Math.Round(prevDay.Sum(NetOrderValue), 2),
                        currentOrders = curDay.Count
                    });
                }
            }

            // Strictly Database-Backed Live Presence & Date-Range Conversion Funnel (ZERO in-memory/file fallbacks)
            var snap = _presence != null
                ? await _presence.GetRangeSnapshotAsync(_db, win.StartUtc, win.EndUtc)
                : (ActiveVisitors: new List<StoreLiveVisitorSession>(), RangeSessions: new List<StoreLiveVisitorSession>(), RangeVisits: 0, RangeAddedToCart: 0, RangeReachedCheckout: 0);

            int rangeCompletedStorefrontOrders = onlineOrders;

            // Store Setup Mode & Status
            bool hasCompletedModeSetup = false;
            string storeOperatingMode = "page";
            bool storefrontEnabled = true;
            bool temporarilyPaused = false;
            try
            {
                var delCfg = await _db.BcpTenantDeliverySettings.AsNoTracking().FirstOrDefaultAsync();
                if (delCfg != null)
                {
                    hasCompletedModeSetup = delCfg.HasCompletedModeSetup;
                    storeOperatingMode = delCfg.StoreOperatingMode;
                    storefrontEnabled = delCfg.StorefrontEnabled;
                    temporarilyPaused = delCfg.TemporarilyPaused;
                }
            }
            catch { }

            var lowStockProducts = await _db.BcpProducts
                .AsNoTracking()
                .Where(p => p.TrackInventory && p.StockQuantity <= p.LowStockThreshold)
                .OrderBy(p => p.StockQuantity)
                .Take(8)
                .Select(p => new { p.Id, p.Title, p.StockQuantity, p.LowStockThreshold, p.Price })
                .ToListAsync();

            var recentOrders = currentOrders
                .OrderByDescending(o => o.CreatedAtUtc)
                .Take(12)
                .Select(o => new
                {
                    o.Id,
                    o.OrderNumber,
                    o.PickupCode,
                    o.CustomerName,
                    o.OrderChannel,
                    o.FulfillmentType,
                    o.TotalAmount,
                    o.RefundedAmount,
                    o.CouponCode,
                    OrderStatus = o.OrderStatus.ToString(),
                    PaymentStatus = o.PaymentStatus.ToString(),
                    o.CreatedAtUtc
                })
                .ToList();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                currencyCode = currCode,
                currencySymbol = currSymbol,
                window = new
                {
                    startDate = win.StartUtc.ToString("yyyy-MM-dd"),
                    endDate = win.EndUtc.ToString("yyyy-MM-dd"),
                    comparisonLabel = win.ComparisonLabel,
                    isHourly = win.IsHourly
                },
                mode = new
                {
                    hasCompletedModeSetup,
                    storeOperatingMode,
                    storefrontEnabled,
                    temporarilyPaused
                },
                kpis = new
                {
                    actionQueueCount = pendingCount + preparingCount,
                    pendingCount,
                    preparingCount,
                    inTransitCount,
                    totalOrders = orderCount,
                    prevTotalOrders = prevOrderCount,
                    ordersDeltaPct = CalcDeltaPct(orderCount, prevOrderCount),
                    onlineOrders,
                    posOrders,
                    netRevenue = Math.Round(netRev, 2),
                    prevNetRevenue = Math.Round(prevNetRev, 2),
                    revenueDeltaPct = CalcDeltaPct(netRev, prevNetRev),
                    refundedAmount = Math.Round(refundedInRange, 2),
                    discountAmount = Math.Round(discountsInRange, 2),
                    aov,
                    prevAov,
                    aovDeltaPct = CalcDeltaPct(aov, prevAov)
                },
                chartSeries,
                livePresence = new
                {
                    activeCount = snap.ActiveVisitors.Count,
                    browsingCount = snap.ActiveVisitors.Count(v => v.Stage == "Browsing" || v.Stage == "ViewingProduct"),
                    inCartCount = snap.ActiveVisitors.Count(v => v.Stage == "InCart"),
                    checkoutCount = snap.ActiveVisitors.Count(v => v.Stage == "Checkout"),
                    activeCartsValue = Math.Round(snap.ActiveVisitors.Sum(v => v.CartValue), 2),
                    visitors = snap.ActiveVisitors,
                    todaySessions = snap.RangeSessions,
                    includesToday = win.EndUtc.Date >= DateTime.UtcNow.Date && win.StartUtc.Date <= DateTime.UtcNow.Date,
                    funnel = new
                    {
                        todayVisits = snap.RangeVisits,
                        todayAddedToCart = snap.RangeAddedToCart,
                        todayReachedCheckout = snap.RangeReachedCheckout,
                        todayCompletedOrders = rangeCompletedStorefrontOrders
                    }
                },
                recentOrders,
                lowStockProducts
            }));
        }

        // =========================================================================
        // TAB 2: STATISTICAL ANALYSIS (/store/console/statistics)
        // =========================================================================

        /// <summary>
        /// Serves Tab 2 (Statistical Analysis): Mean vs Median (P50) &amp; P90 basket statistics,
        /// Coupon ROI multiplier, Refund rate, 3 Pie/Donut splits (Channel, Fulfillment, Payment),
        /// Order Value Basket Histogram, and Day-of-Week volume comparison.
        /// </summary>
        [HttpGet("statistics")]
        public async Task<IActionResult> GetStatisticalAnalysis([FromQuery] string? startDate, [FromQuery] string? endDate)
        {
            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            var win = ResolveDateWindow(startDate, endDate);

            var currentOrders = await _db.BcpProductOrders
                .AsNoTracking()
                .Where(o => o.CreatedAtUtc >= win.StartUtc && o.CreatedAtUtc <= win.EndUtc)
                .ToListAsync();

            var prevOrders = await _db.BcpProductOrders
                .AsNoTracking()
                .Where(o => o.CreatedAtUtc >= win.PrevStartUtc && o.CreatedAtUtc <= win.PrevEndUtc)
                .ToListAsync();

            var valid = currentOrders.Where(IsValidCommercialOrder).ToList();
            var validPrev = prevOrders.Where(IsValidCommercialOrder).ToList();

            var sortedValues = valid.Select(NetOrderValue).OrderBy(v => v).ToList();
            decimal netRevenue = Math.Round(sortedValues.Sum(), 2);
            decimal prevNetRevenue = Math.Round(validPrev.Sum(NetOrderValue), 2);
            decimal meanAov = sortedValues.Count > 0 ? Math.Round(netRevenue / sortedValues.Count, 2) : 0m;
            decimal prevMeanAov = validPrev.Count > 0 ? Math.Round(prevNetRevenue / validPrev.Count, 2) : 0m;
            decimal medianP50 = Percentile(sortedValues, 0.50);
            decimal p90Basket = Percentile(sortedValues, 0.90);

            decimal grossBilled = currentOrders.Sum(o => o.TotalAmount + o.DiscountAmount);
            decimal refundedAmount = currentOrders.Sum(o => o.RefundedAmount) +
                currentOrders.Where(o => o.OrderStatus == ProductOrderStatus.Refunded && o.RefundedAmount == 0m).Sum(o => o.TotalAmount);
            decimal refundRatePct = currentOrders.Count > 0
                ? Math.Round(((decimal)currentOrders.Count(o => o.OrderStatus == ProductOrderStatus.Refunded || o.RefundedAmount > 0m) / currentOrders.Count) * 100m, 1)
                : 0m;

            var couponOrders = valid.Where(o => !string.IsNullOrWhiteSpace(o.CouponCode) || o.DiscountAmount > 0m).ToList();
            decimal totalDiscounts = Math.Round(couponOrders.Sum(o => o.DiscountAmount), 2);
            decimal couponDrivenSales = Math.Round(couponOrders.Sum(NetOrderValue), 2);
            decimal couponRoi = totalDiscounts > 0m ? Math.Round(couponDrivenSales / totalDiscounts, 1) : 0m;

            decimal shippingCollected = Math.Round(valid.Sum(o => o.ShippingFee), 2);
            decimal taxCollected = Math.Round(valid.Sum(o => o.TaxAmount), 2);

            // Peak 2-hour window
            string peakWindow = "No orders in range";
            if (valid.Count > 0)
            {
                int bestStartHr = 0;
                int bestCount = -1;
                for (int h = 0; h < 24; h++)
                {
                    int c = valid.Count(o => o.CreatedAtUtc.Hour == h || o.CreatedAtUtc.Hour == ((h + 1) % 24));
                    if (c > bestCount) { bestCount = c; bestStartHr = h; }
                }
                peakWindow = $"{bestStartHr:00}:00–{((bestStartHr + 2) % 24):00}:00";
            }

            // 1. Channel Pie/Donut
            var channelSplit = BuildShareBreakdown(valid, o =>
                string.Equals(o.OrderChannel, "CounterPOS", StringComparison.OrdinalIgnoreCase) ? "Counter POS" : "Online Storefront");

            // 2. Fulfillment Pie/Donut
            var fulfillmentSplit = BuildShareBreakdown(valid, o =>
            {
                if (string.Equals(o.OrderChannel, "CounterPOS", StringComparison.OrdinalIgnoreCase)) return "Walk-In Counter";
                return o.FulfillmentType switch
                {
                    "LocalDelivery" => "Local Delivery",
                    "ThirdPartyCourier" => "Courier Delivery",
                    _ => "Click & Collect"
                };
            });

            // 3. Payment Method Pie/Donut
            var paymentSplit = BuildShareBreakdown(valid, o =>
                string.IsNullOrWhiteSpace(o.PaymentProvider) ? "Manual / Other" : FormatPaymentLabel(o.PaymentProvider));

            // 4. Basket Value Histogram (6 contiguous bins)
            var binEdges = new decimal[] { 0m, 10m, 20m, 30m, 45m, 65m, decimal.MaxValue };
            var binLabels = new[] { "0–10", "10–20", "20–30", "30–45", "45–65", "65+" };
            var basketHistogram = new List<object>();
            for (int b = 0; b < binLabels.Length; b++)
            {
                decimal lo = binEdges[b];
                decimal hi = binEdges[b + 1];
                var inBin = sortedValues.Where(v => v >= lo && (b == binLabels.Length - 1 ? v <= hi : v < hi)).ToList();
                basketHistogram.Add(new
                {
                    rangeLabel = $"{currSymbol}{binLabels[b]}",
                    orderCount = inBin.Count,
                    revenue = Math.Round(inBin.Sum(), 2)
                });
            }

            // 5. Day-of-Week Volume Histogram (Mon -> Sun)
            var orderedDays = new[]
            {
                DayOfWeek.Monday, DayOfWeek.Tuesday, DayOfWeek.Wednesday, DayOfWeek.Thursday,
                DayOfWeek.Friday, DayOfWeek.Saturday, DayOfWeek.Sunday
            };
            var weekdayHistogram = orderedDays.Select(dow =>
            {
                var curD = valid.Where(o => o.CreatedAtUtc.DayOfWeek == dow).ToList();
                var prevD = validPrev.Where(o => o.CreatedAtUtc.DayOfWeek == dow).ToList();
                return new
                {
                    day = dow.ToString()[..3],
                    fullDay = dow.ToString(),
                    currentOrders = curD.Count,
                    previousOrders = prevD.Count,
                    currentRevenue = Math.Round(curD.Sum(NetOrderValue), 2),
                    previousRevenue = Math.Round(prevD.Sum(NetOrderValue), 2)
                };
            }).ToList();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                currencyCode = currCode,
                currencySymbol = currSymbol,
                window = new
                {
                    startDate = win.StartUtc.ToString("yyyy-MM-dd"),
                    endDate = win.EndUtc.ToString("yyyy-MM-dd"),
                    comparisonLabel = win.ComparisonLabel
                },
                metrics = new
                {
                    totalOrders = valid.Count,
                    netRevenue,
                    prevNetRevenue,
                    revenueDeltaPct = CalcDeltaPct(netRevenue, prevNetRevenue),
                    grossBilled = Math.Round(grossBilled, 2),
                    meanAov,
                    prevMeanAov,
                    aovDelta = Math.Round(meanAov - prevMeanAov, 2),
                    medianP50,
                    p90Basket,
                    totalDiscounts,
                    couponDrivenSales,
                    couponOrdersCount = couponOrders.Count,
                    couponRoi,
                    refundedAmount = Math.Round(refundedAmount, 2),
                    refundRatePct,
                    shippingCollected,
                    taxCollected,
                    peakWindow
                },
                channelSplit,
                fulfillmentSplit,
                paymentSplit,
                basketHistogram,
                weekdayHistogram
            }));
        }

        // =========================================================================
        // TAB 3: PRODUCT ANALYTICS (/store/console/product-analytics)
        // =========================================================================

        /// <summary>
        /// Serves Tab 3 (Product Analytics): Top-selling products with period growth %,
        /// Low/Zero-selling published products needing attention, and Category revenue share.
        /// </summary>
        [HttpGet("products")]
        public async Task<IActionResult> GetProductAnalytics([FromQuery] string? startDate, [FromQuery] string? endDate)
        {
            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            var win = ResolveDateWindow(startDate, endDate);

            var allProducts = await _db.BcpProducts
                .Include(p => p.Category)
                .AsNoTracking()
                .ToListAsync();

            var validCurrentOrderIds = await _db.BcpProductOrders
                .AsNoTracking()
                .Where(o => o.CreatedAtUtc >= win.StartUtc && o.CreatedAtUtc <= win.EndUtc &&
                            o.OrderStatus != ProductOrderStatus.Cancelled && o.OrderStatus != ProductOrderStatus.Refunded)
                .Select(o => o.Id)
                .ToListAsync();

            var validPrevOrderIds = await _db.BcpProductOrders
                .AsNoTracking()
                .Where(o => o.CreatedAtUtc >= win.PrevStartUtc && o.CreatedAtUtc <= win.PrevEndUtc &&
                            o.OrderStatus != ProductOrderStatus.Cancelled && o.OrderStatus != ProductOrderStatus.Refunded)
                .Select(o => o.Id)
                .ToListAsync();

            var curItems = validCurrentOrderIds.Count > 0
                ? await _db.BcpProductOrderItems.AsNoTracking().Where(i => validCurrentOrderIds.Contains(i.BcpProductOrderId)).ToListAsync()
                : new List<BcpProductOrderItem>();

            var prevItems = validPrevOrderIds.Count > 0
                ? await _db.BcpProductOrderItems.AsNoTracking().Where(i => validPrevOrderIds.Contains(i.BcpProductOrderId)).ToListAsync()
                : new List<BcpProductOrderItem>();

            var curByProd = curItems
                .GroupBy(i => i.BcpProductId)
                .ToDictionary(g => g.Key, g => (Qty: g.Sum(x => x.Quantity), Rev: g.Sum(x => x.TotalPrice)));

            var prevByProd = prevItems
                .GroupBy(i => i.BcpProductId)
                .ToDictionary(g => g.Key, g => (Qty: g.Sum(x => x.Quantity), Rev: g.Sum(x => x.TotalPrice)));

            var prodMap = allProducts.ToDictionary(p => p.Id);

            // Top selling products (all selling items ranked by revenue then qty; client supports sorting & pagination)
            var topSelling = curByProd
                .Where(kv => kv.Value.Qty > 0)
                .OrderByDescending(kv => kv.Value.Rev)
                .ThenByDescending(kv => kv.Value.Qty)
                .Select(kv =>
                {
                    prodMap.TryGetValue(kv.Key, out var p);
                    prevByProd.TryGetValue(kv.Key, out var prev);
                    return new
                    {
                        productId = kv.Key,
                        title = p?.Title ?? curItems.First(i => i.BcpProductId == kv.Key).ProductTitle,
                        slug = p?.Slug,
                        coverImageUrl = p?.CoverImageUrl,
                        categoryTitle = p?.Category?.Title ?? "Uncategorized",
                        unitPrice = p?.Price ?? 0m,
                        qtySold = kv.Value.Qty,
                        prevQtySold = prev.Qty,
                        revenue = Math.Round(kv.Value.Rev, 2),
                        prevRevenue = Math.Round(prev.Rev, 2),
                        growthPct = CalcDeltaPct(kv.Value.Rev, prev.Rev)
                    };
                })
                .ToList();

            // Low-selling & Zero-sale published products
            var publishedProducts = allProducts.Where(p => p.PublishStatus == ProductPublishStatus.Published).ToList();
            var lowSelling = publishedProducts
                .Select(p =>
                {
                    curByProd.TryGetValue(p.Id, out var stats);
                    return new
                    {
                        productId = p.Id,
                        p.Title,
                        p.Slug,
                        p.CoverImageUrl,
                        categoryTitle = p.Category?.Title ?? "Uncategorized",
                        p.Price,
                        p.IsFeatured,
                        qtySold = stats.Qty,
                        revenue = Math.Round(stats.Rev, 2)
                    };
                })
                .Where(x => x.qtySold <= 2)
                .OrderBy(x => x.qtySold)
                .ThenByDescending(x => x.Price)
                .ToList();

            // Category revenue breakdown
            decimal totalItemRev = Math.Max(0m, curItems.Sum(i => i.TotalPrice));
            var categoryShare = curItems
                .GroupBy(i => prodMap.TryGetValue(i.BcpProductId, out var p) && p.Category != null ? p.Category.Title : "Uncategorized")
                .Select(g => new
                {
                    category = g.Key,
                    unitsSold = g.Sum(x => x.Quantity),
                    revenue = Math.Round(g.Sum(x => x.TotalPrice), 2),
                    sharePct = totalItemRev > 0m ? Math.Round((g.Sum(x => x.TotalPrice) / totalItemRev) * 100m, 1) : 0m
                })
                .OrderByDescending(c => c.revenue)
                .ToList();

            int zeroSaleCount = publishedProducts.Count(p => !curByProd.ContainsKey(p.Id) || curByProd[p.Id].Qty == 0);

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                currencyCode = currCode,
                currencySymbol = currSymbol,
                window = new
                {
                    startDate = win.StartUtc.ToString("yyyy-MM-dd"),
                    endDate = win.EndUtc.ToString("yyyy-MM-dd"),
                    comparisonLabel = win.ComparisonLabel
                },
                summary = new
                {
                    totalProducts = allProducts.Count,
                    publishedProducts = publishedProducts.Count,
                    unitsSold = curItems.Sum(i => i.Quantity),
                    distinctProductsSold = curByProd.Count(kv => kv.Value.Qty > 0),
                    zeroSaleProductsCount = zeroSaleCount
                },
                topSelling,
                lowSelling,
                categoryShare
            }));
        }

        // =========================================================================
        // TAB 4: CUSTOMER STATISTICS & HABIT COHORTS (/store/console/customer-analytics)
        // =========================================================================

        /// <summary>
        /// Serves Tab 4 (Customer Statistics): Top buyers, Low/Slipping buyers,
        /// Weekly Regulars, Monthly Buyers, and Same-Weekday Habit Buyers ("Every Friday").
        /// </summary>
        [HttpGet("customers")]
        public async Task<IActionResult> GetCustomerAnalytics([FromQuery] string? startDate, [FromQuery] string? endDate)
        {
            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            var win = ResolveDateWindow(startDate, endDate);
            var refEndUtc = win.EndUtc;

            // Load valid commercial orders up to the selected end date so cohorts and range rankings adjust with the date filter
            var allValidOrders = await _db.BcpProductOrders
                .AsNoTracking()
                .Where(o => o.CreatedAtUtc <= refEndUtc &&
                            o.OrderStatus != ProductOrderStatus.Cancelled &&
                            o.OrderStatus != ProductOrderStatus.Refunded)
                .OrderBy(o => o.CreatedAtUtc)
                .ToListAsync();

            int windowSpanDays = Math.Max(1, (int)Math.Round((win.EndUtc.Date - win.StartUtc.Date).TotalDays) + 1);

            // Group identifiable customers (excluding anonymous walk-in placeholder rows)
            var customerGroups = allValidOrders
                .Where(o =>
                    !string.IsNullOrWhiteSpace(o.CustomerEmail) &&
                    !o.CustomerEmail.Equals("walkin@pos.local", StringComparison.OrdinalIgnoreCase) &&
                    !o.CustomerName.Equals("Walk-in Customer", StringComparison.OrdinalIgnoreCase))
                .GroupBy(o => o.CustomerEmail.Trim().ToLowerInvariant())
                .ToList();

            var weeklyRegulars = new List<object>();
            var monthlyBuyers = new List<object>();
            var sameDayHabitBuyers = new List<object>();
            var oneTimeOrSlipping = new List<object>();
            var allCustomerSummaries = new List<(string Name, string Email, string? Phone, int TotalOrders, decimal TotalSpend, int RangeOrders, decimal RangeSpend, DateTime FirstOrderUtc, DateTime LastOrderUtc, string CadenceLabel)>();

            var weekdayHabitCounts = Enum.GetValues<DayOfWeek>().ToDictionary(d => d, _ => 0);

            foreach (var grp in customerGroups)
            {
                var orders = grp.OrderBy(o => o.CreatedAtUtc).ToList();
                var latest = orders[^1];
                var first = orders[0];
                string name = latest.CustomerName;
                string email = grp.Key;
                int totalCount = orders.Count;
                decimal totalSpend = Math.Round(orders.Sum(NetOrderValue), 2);

                var inRange = orders.Where(o => o.CreatedAtUtc >= win.StartUtc && o.CreatedAtUtc <= win.EndUtc).ToList();
                int rangeCount = inRange.Count;
                decimal rangeSpend = Math.Round(inRange.Sum(NetOrderValue), 2);

                // 1. Weekly Regular check: >= 3 distinct ISO weeks in last 35 days before refEndUtc OR (>= 3 orders and avg gap <= 9.5 days)
                int recentDistinctWeeks = orders
                    .Where(o => (refEndUtc - o.CreatedAtUtc).TotalDays <= 35)
                    .Select(o => $"{ISOWeek.GetYear(o.CreatedAtUtc)}-W{ISOWeek.GetWeekOfYear(o.CreatedAtUtc)}")
                    .Distinct()
                    .Count();

                double avgGapDays = totalCount >= 2
                    ? (latest.CreatedAtUtc - first.CreatedAtUtc).TotalDays / (totalCount - 1)
                    : 999;

                bool activeInSelectedMultiWeekWindow = windowSpanDays < 14 || rangeCount > 0;
                bool isWeekly = activeInSelectedMultiWeekWindow && (recentDistinctWeeks >= 3 || (totalCount >= 3 && avgGapDays >= 1 && avgGapDays <= 9.5));

                // 2. Monthly Buyer check: ordered in >= 2 distinct calendar months and not weekly
                int distinctMonths = orders
                    .Select(o => $"{o.CreatedAtUtc.Year}-{o.CreatedAtUtc.Month:00}")
                    .Distinct()
                    .Count();

                bool isMonthly = activeInSelectedMultiWeekWindow && !isWeekly && distinctMonths >= 2 && (avgGapDays >= 16 && avgGapDays <= 45 || totalCount <= distinctMonths * 2);

                // 3. Same-Weekday Habit check: >= 3 orders where >= 65% land on the exact same DayOfWeek
                var topDowGroup = orders
                    .GroupBy(o => o.CreatedAtUtc.DayOfWeek)
                    .OrderByDescending(g => g.Count())
                    .First();
                int sameDayMatches = topDowGroup.Count();
                decimal sameDayPct = Math.Round(((decimal)sameDayMatches / totalCount) * 100m, 0);
                bool isSameDayHabit = activeInSelectedMultiWeekWindow && totalCount >= 3 && sameDayMatches >= Math.Ceiling(totalCount * 0.65);

                if (isSameDayHabit)
                {
                    weekdayHabitCounts[topDowGroup.Key]++;
                    sameDayHabitBuyers.Add(new
                    {
                        customerName = name,
                        customerEmail = email,
                        habitDay = $"Every {topDowGroup.Key}",
                        dayOfWeek = topDowGroup.Key.ToString(),
                        matchingOrders = sameDayMatches,
                        totalOrders = totalCount,
                        matchPct = sameDayPct,
                        rangeOrders = rangeCount,
                        rangeSpend,
                        totalSpend,
                        lastOrderAtUtc = latest.CreatedAtUtc
                    });
                }

                if (isWeekly)
                {
                    weeklyRegulars.Add(new
                    {
                        customerName = name,
                        customerEmail = email,
                        totalOrders = totalCount,
                        rangeOrders = rangeCount,
                        rangeSpend,
                        totalSpend,
                        avgGapDays = Math.Round(avgGapDays, 1),
                        lastOrderAtUtc = latest.CreatedAtUtc
                    });
                }
                else if (isMonthly)
                {
                    monthlyBuyers.Add(new
                    {
                        customerName = name,
                        customerEmail = email,
                        distinctMonths,
                        totalOrders = totalCount,
                        rangeOrders = rangeCount,
                        rangeSpend,
                        totalSpend,
                        lastOrderAtUtc = latest.CreatedAtUtc
                    });
                }

                int daysSinceLast = Math.Max(0, (int)Math.Floor((refEndUtc - latest.CreatedAtUtc).TotalDays));
                if (totalCount == 1 || daysSinceLast >= 30 || (windowSpanDays >= 7 && rangeCount == 0))
                {
                    oneTimeOrSlipping.Add(new
                    {
                        customerName = name,
                        customerEmail = email,
                        totalOrders = totalCount,
                        totalSpend,
                        daysSinceLastOrder = daysSinceLast,
                        lastOrderAtUtc = latest.CreatedAtUtc
                    });
                }

                string cadence = isWeekly
                    ? (isSameDayHabit ? $"Weekly · {topDowGroup.Key}s" : "Weekly Regular")
                    : isMonthly
                        ? "Monthly Buyer"
                        : isSameDayHabit
                            ? $"Habit · {topDowGroup.Key}s"
                            : totalCount == 1
                                ? "One-Time Buyer"
                                : $"{totalCount} Orders";

                allCustomerSummaries.Add((name, email, latest.CustomerPhone, totalCount, totalSpend, rangeCount, rangeSpend, first.CreatedAtUtc, latest.CreatedAtUtc, cadence));
            }

            // Top Buyers strictly ranked by spend inside the selected [startDate .. endDate] window
            var topBuyers = allCustomerSummaries
                .Where(c => c.RangeOrders > 0)
                .OrderByDescending(c => c.RangeSpend)
                .ThenByDescending(c => c.RangeOrders)
                .ThenByDescending(c => c.TotalSpend)
                .Take(15)
                .Select(c => new
                {
                    customerName = c.Name,
                    customerEmail = c.Email,
                    c.CadenceLabel,
                    totalOrders = c.TotalOrders,
                    totalSpend = c.TotalSpend,
                    rangeOrders = c.RangeOrders,
                    rangeSpend = c.RangeSpend,
                    lastOrderAtUtc = c.LastOrderUtc
                })
                .ToList();

            // Low / Slipping Buyers ranked by lowest activity in the selected [startDate .. endDate] window
            var lowBuyers = allCustomerSummaries
                .OrderBy(c => c.RangeOrders)
                .ThenBy(c => c.RangeSpend)
                .ThenBy(c => c.TotalOrders)
                .ThenBy(c => c.LastOrderUtc)
                .Take(15)
                .Select(c => new
                {
                    customerName = c.Name,
                    customerEmail = c.Email,
                    c.CadenceLabel,
                    rangeOrders = c.RangeOrders,
                    rangeSpend = c.RangeSpend,
                    totalOrders = c.TotalOrders,
                    totalSpend = c.TotalSpend,
                    daysSinceLastOrder = Math.Max(0, (int)Math.Floor((refEndUtc - c.LastOrderUtc).TotalDays)),
                    lastOrderAtUtc = c.LastOrderUtc
                })
                .ToList();

            var orderedDays = new[]
            {
                DayOfWeek.Monday, DayOfWeek.Tuesday, DayOfWeek.Wednesday, DayOfWeek.Thursday,
                DayOfWeek.Friday, DayOfWeek.Saturday, DayOfWeek.Sunday
            };
            var habitDayBreakdown = orderedDays.Select(d => new
            {
                day = d.ToString()[..3],
                fullDay = d.ToString(),
                habitBuyersCount = weekdayHabitCounts[d]
            }).ToList();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                currencyCode = currCode,
                currencySymbol = currSymbol,
                window = new
                {
                    startDate = win.StartUtc.ToString("yyyy-MM-dd"),
                    endDate = win.EndUtc.ToString("yyyy-MM-dd"),
                    comparisonLabel = win.ComparisonLabel
                },
                cohorts = new
                {
                    totalUniqueCustomers = allCustomerSummaries.Count,
                    weeklyRegularsCount = weeklyRegulars.Count,
                    monthlyBuyersCount = monthlyBuyers.Count,
                    sameDayHabitCount = sameDayHabitBuyers.Count,
                    oneTimeOrSlippingCount = oneTimeOrSlipping.Count
                },
                topBuyers,
                lowBuyers,
                weeklyRegulars = weeklyRegulars.Take(15),
                monthlyBuyers = monthlyBuyers.Take(15),
                sameDayHabitBuyers = sameDayHabitBuyers.Take(20),
                habitDayBreakdown
            }));
        }

        private static decimal Percentile(List<decimal> sortedValues, double percentile)
        {
            if (sortedValues == null || sortedValues.Count == 0) return 0m;
            if (sortedValues.Count == 1) return Math.Round(sortedValues[0], 2);

            double pos = (sortedValues.Count - 1) * percentile;
            int lower = (int)Math.Floor(pos);
            int upper = (int)Math.Ceiling(pos);
            if (lower == upper) return Math.Round(sortedValues[lower], 2);

            decimal weight = (decimal)(pos - lower);
            return Math.Round(sortedValues[lower] * (1m - weight) + sortedValues[upper] * weight, 2);
        }

        private static List<object> BuildShareBreakdown(List<BcpProductOrder> orders, Func<BcpProductOrder, string> keySelector)
        {
            decimal totalRev = orders.Sum(NetOrderValue);
            int totalCnt = orders.Count;
            if (totalCnt == 0) return new List<object>();

            return orders
                .GroupBy(keySelector)
                .Select(g =>
                {
                    decimal rev = Math.Round(g.Sum(NetOrderValue), 2);
                    decimal pct = totalRev > 0m
                        ? Math.Round((rev / totalRev) * 100m, 1)
                        : Math.Round(((decimal)g.Count() / totalCnt) * 100m, 1);
                    return (Rev: rev, Item: (object)new
                    {
                        label = g.Key,
                        orders = g.Count(),
                        revenue = rev,
                        sharePct = pct
                    });
                })
                .OrderByDescending(x => x.Rev)
                .Select(x => x.Item)
                .ToList();
        }

        private static string FormatPaymentLabel(string raw) => raw.Trim() switch
        {
            "CashAtCounter" or "CardAtCounter" => "Pay at Counter",
            "CashOnDelivery" => "Cash on Delivery",
            "BankTransfer" => "Bank Transfer",
            _ => raw.Trim()
        };
    }
}
