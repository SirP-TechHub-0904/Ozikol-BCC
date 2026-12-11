using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Ozikol_BCC.Api.Authorization;
using Ozikol_BCC.Api.Attributes;
using Ozikol_BCC.Api.Models;
using Ozikol_BCC.Api.Services;
using Ozikol_BCC.Application.Interfaces.Services;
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
    [Tags("Store Studio - 4-Page Analytics & Intelligence")]
    public class StoreAnalyticsApiController : ControllerBase
    {
        private readonly DashboardDbContext _db;
        private readonly StoreLivePresenceService? _presence;
        private readonly ITenantProvider? _tenantProvider;
        private readonly ICentralNotificationDispatcher? _notificationDispatcher;

        /// <summary>
        /// Initializes a new instance of the <see cref="StoreAnalyticsApiController"/> class.
        /// </summary>
        public StoreAnalyticsApiController(
            DashboardDbContext db,
            StoreLivePresenceService? presence = null,
            ITenantProvider? tenantProvider = null,
            ICentralNotificationDispatcher? notificationDispatcher = null)
        {
            _db = db;
            _presence = presence;
            _tenantProvider = tenantProvider;
            _notificationDispatcher = notificationDispatcher;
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
        [RequireFeaturePermission("Store.Dashboard", BcpActionRole.ReadOnly)]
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
        [RequireFeaturePermission("Store.Dashboard", BcpActionRole.ReadOnly)]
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
        [RequireFeaturePermission("Store.Dashboard", BcpActionRole.ReadOnly)]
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
        [RequireFeaturePermission("Store.Dashboard", BcpActionRole.ReadOnly)]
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
            "StoreCredit" => "Store Credit",
            _ => raw.Trim()
        };

        /// <summary>
        /// Computes full Store Accounting (Profit &amp; Loss + Cash Drawer vs. Business Bank Reconciliation)
        /// for Day, Week, Month, Year, or custom date range, along with expense categories, expenses, due recurring bills, and cash/bank movements.
        /// </summary>
        [HttpGet("accounting/summary")]
        public async Task<IActionResult> GetAccountingSummary(
            [FromQuery] string period = "month",
            [FromQuery] DateTime? startDate = null,
            [FromQuery] DateTime? endDate = null,
            [FromQuery] string? groupBy = "day",
            [FromQuery] Guid? categoryId = null,
            [FromQuery] string? paidFrom = null,
            [FromQuery] string? search = null,
            [FromQuery] string? sortBy = "date_desc",
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 20)
        {
            if (!RequireFeaturePermissionAttribute.HasPermission(User, "Store.Dashboard", BcpActionRole.ReadOnly)
                && !RequireFeaturePermissionAttribute.HasPermission(User, "Store.AccountBalance", BcpActionRole.ReadOnly)
                && !RequireFeaturePermissionAttribute.HasPermission(User, "Store.Expenses", BcpActionRole.ReadOnly))
            {
                return StatusCode(403, ApiResponse<object>.FailureResponse(
                    "Access denied. Missing Store Dashboard, Account Balance, or Expenses permission."));
            }
            await StoreSchemaInitializer.EnsurePhase5SchemaAsync(_db);
            var (currCode, currSymbol) = await GetTenantCurrencyAsync();

            var nowUtc = DateTime.UtcNow;
            DateTime winStart;
            DateTime winEnd = endDate?.Date.AddDays(1).AddTicks(-1) ?? nowUtc;
            if (startDate.HasValue)
            {
                winStart = startDate.Value.Date;
            }
            else
            {
                winStart = (period ?? "month").ToLowerInvariant() switch
                {
                    "day" or "today" => nowUtc.Date,
                    "week" => nowUtc.Date.AddDays(-6),
                    "year" => new DateTime(nowUtc.Year, 1, 1, 0, 0, 0, DateTimeKind.Utc),
                    _ => new DateTime(nowUtc.Year, nowUtc.Month, 1, 0, 0, 0, DateTimeKind.Utc)
                };
            }

            // Orders in window (for P&L and cash/bank inflow)
            var allOrders = await _db.BcpProductOrders
                .AsNoTracking()
                .Include(o => o.Items)
                .Where(o => o.CreatedAtUtc <= winEnd && o.OrderStatus != ProductOrderStatus.Cancelled)
                .ToListAsync();

            var productCosts = await _db.BcpProducts
                .AsNoTracking()
                .ToDictionaryAsync(p => p.Id, p => p.CostPrice);

            var windowOrders = allOrders.Where(o => o.CreatedAtUtc >= winStart).ToList();
            decimal grossSalesRevenue = Math.Round(windowOrders.Sum(o => o.TotalAmount), 2);
            decimal refundsTotal = Math.Round(windowOrders.Sum(o => o.RefundedAmount), 2);
            decimal netSalesRevenue = Math.Max(0m, grossSalesRevenue - refundsTotal);

            decimal cogs = 0m;
            foreach (var ord in windowOrders.Where(o => o.OrderStatus != ProductOrderStatus.Refunded))
            {
                foreach (var item in ord.Items)
                {
                    decimal unitCost = item.UnitCostPrice > 0
                        ? item.UnitCostPrice
                        : (productCosts.TryGetValue(item.BcpProductId, out var c) ? c : 0m);
                    cogs += unitCost * item.Quantity;
                }
            }
            cogs = Math.Round(cogs, 2);
            decimal grossProfit = Math.Round(netSalesRevenue - cogs, 2);

            // Expenses in window
            var allExpenses = await _db.BcpExpenses.AsNoTracking().OrderByDescending(e => e.ExpenseDateUtc).ToListAsync();
            var windowExpenses = allExpenses.Where(e => e.ExpenseDateUtc >= winStart && e.ExpenseDateUtc <= winEnd).ToList();
            decimal operatingExpenses = Math.Round(windowExpenses.Sum(e => e.Amount), 2);

            // In-House Usage & Spoilage cost in window
            var allMovements = await _db.BcpInventoryMovements.AsNoTracking().ToListAsync();
            var windowMovements = allMovements.Where(m => m.CreatedAtUtc >= winStart && m.CreatedAtUtc <= winEnd).ToList();
            decimal inHouseAndSpoilageCost = Math.Round(
                windowMovements.Where(m => m.MovementType is "InHouseUsage" or "Spoilage").Sum(m => m.TotalCost), 2);

            decimal netProfit = Math.Round(grossProfit - operatingExpenses - inHouseAndSpoilageCost, 2);

            // Business Earnings vs Purchases & Expenses P&L
            var onlineWindowOrders = windowOrders.Where(o => !string.Equals(o.OrderChannel, "CounterPOS", StringComparison.OrdinalIgnoreCase)).ToList();
            var posWindowOrders = windowOrders.Where(o => string.Equals(o.OrderChannel, "CounterPOS", StringComparison.OrdinalIgnoreCase)).ToList();
            decimal onlineSalesRevenue = Math.Round(onlineWindowOrders.Sum(o => Math.Max(0m, o.TotalAmount - o.RefundedAmount)), 2);
            decimal posSalesRevenue = Math.Round(posWindowOrders.Sum(o => Math.Max(0m, o.TotalAmount - o.RefundedAmount)), 2);
            decimal posCashTotal = Math.Round(posWindowOrders.Where(o => (o.PaymentProvider ?? o.PaymentMethod) == "CashAtCounter").Sum(o => Math.Max(0m, o.TotalAmount - o.RefundedAmount)), 2);
            decimal posCardTotal = Math.Round(posWindowOrders.Where(o => (o.PaymentProvider ?? o.PaymentMethod) == "CardAtCounter").Sum(o => Math.Max(0m, o.TotalAmount - o.RefundedAmount)), 2);
            decimal posTransferTotal = Math.Round(posWindowOrders.Where(o => (o.PaymentProvider ?? o.PaymentMethod) == "BankTransfer").Sum(o => Math.Max(0m, o.TotalAmount - o.RefundedAmount)), 2);

            var windowPurchases = windowMovements.Where(m => m.MovementType == "RestockPurchase").ToList();
            decimal inventoryPurchasesTotal = Math.Round(windowPurchases.Sum(m => m.TotalCost), 2);
            decimal inventoryCashTotal = Math.Round(windowPurchases.Where(m => m.FundingSource == "CashDrawer").Sum(m => m.TotalCost), 2);
            decimal inventoryBankTotal = Math.Round(windowPurchases.Where(m => m.FundingSource == "Bank").Sum(m => m.TotalCost), 2);
            decimal inventoryExternalTotal = Math.Round(windowPurchases.Where(m => m.FundingSource != "CashDrawer" && m.FundingSource != "Bank").Sum(m => m.TotalCost), 2);

            decimal totalEarned = Math.Round(onlineSalesRevenue + posSalesRevenue, 2);
            decimal totalCosts = Math.Round(inventoryPurchasesTotal + operatingExpenses, 2);
            decimal businessNetProfitLoss = Math.Round(totalEarned - totalCosts, 2);
            decimal profitMarginPercent = totalEarned > 0m ? Math.Round((businessNetProfitLoss / totalEarned) * 100m, 1) : 0m;

            var normalizedGroupBy = (groupBy ?? "day").Trim().ToLowerInvariant();
            string GetBucketKey(DateTime dtUtc)
            {
                var d = dtUtc.Date;
                if (normalizedGroupBy == "month") return $"{d:yyyy-MM}";
                if (normalizedGroupBy == "week")
                {
                    int diff = (7 + (d.DayOfWeek - DayOfWeek.Monday)) % 7;
                    var monday = d.AddDays(-diff);
                    return $"{monday:yyyy-MM-dd}";
                }
                return $"{d:yyyy-MM-dd}";
            }
            string FormatBucketLabel(string key)
            {
                if (normalizedGroupBy == "month" && DateTime.TryParseExact(key + "-01", "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var mDt))
                    return mDt.ToString("MMM yyyy");
                if (DateTime.TryParseExact(key, "yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var dDt))
                    return normalizedGroupBy == "week" ? $"Week of {dDt:dd MMM yyyy}" : dDt.ToString("dd MMM yyyy");
                return key;
            }

            var bucketKeys = new HashSet<string>();
            foreach (var o in windowOrders) bucketKeys.Add(GetBucketKey(o.CreatedAtUtc));
            foreach (var p in windowPurchases) bucketKeys.Add(GetBucketKey(p.CreatedAtUtc));
            foreach (var e in windowExpenses) bucketKeys.Add(GetBucketKey(e.ExpenseDateUtc));

            var periodBreakdown = bucketKeys
                .OrderByDescending(k => k)
                .Select(k =>
                {
                    decimal bOnline = Math.Round(onlineWindowOrders.Where(o => GetBucketKey(o.CreatedAtUtc) == k).Sum(o => Math.Max(0m, o.TotalAmount - o.RefundedAmount)), 2);
                    decimal bPos = Math.Round(posWindowOrders.Where(o => GetBucketKey(o.CreatedAtUtc) == k).Sum(o => Math.Max(0m, o.TotalAmount - o.RefundedAmount)), 2);
                    decimal bInv = Math.Round(windowPurchases.Where(p => GetBucketKey(p.CreatedAtUtc) == k).Sum(p => p.TotalCost), 2);
                    decimal bExp = Math.Round(windowExpenses.Where(e => GetBucketKey(e.ExpenseDateUtc) == k).Sum(e => e.Amount), 2);
                    decimal bEarned = Math.Round(bOnline + bPos, 2);
                    decimal bNet = Math.Round(bEarned - (bInv + bExp), 2);
                    return new
                    {
                        periodKey = k,
                        label = FormatBucketLabel(k),
                        onlineSales = bOnline,
                        posSales = bPos,
                        totalEarned = bEarned,
                        inventoryPurchases = bInv,
                        expenses = bExp,
                        netProfitLoss = bNet
                    };
                })
                .ToList();

            // Cash Drawer vs Bank Reconciliation (Period flows + Cumulative Closing Balances up to winEnd)
            var allCashBankTx = await _db.BcpCashBankTransactions.AsNoTracking().OrderByDescending(t => t.TransactionDateUtc).ToListAsync();

            (decimal CashIn, decimal CashOut, decimal BankIn, decimal BankOut) ComputeFlows(DateTime? minUtc, DateTime maxUtc)
            {
                bool InRange(DateTime dt) => (!minUtc.HasValue || dt >= minUtc.Value) && dt <= maxUtc;

                var ords = allOrders.Where(o => InRange(o.CreatedAtUtc) && o.PaymentStatus == PaymentStatus.Success);
                decimal cashSales = ords.Where(o => o.PaymentProvider == "CashAtCounter").Sum(o => o.TotalAmount - o.RefundedAmount);
                decimal bankSales = ords.Where(o => o.PaymentProvider != "CashAtCounter").Sum(o => o.TotalAmount - o.RefundedAmount);

                var txs = allCashBankTx.Where(t => InRange(t.TransactionDateUtc));
                decimal txCashIn = txs.Where(t => t.Account == "CashDrawer" && t.Direction == "In").Sum(t => t.Amount);
                decimal txCashOut = txs.Where(t => t.Account == "CashDrawer" && t.Direction == "Out").Sum(t => t.Amount);
                decimal txBankIn = txs.Where(t => t.Account == "Bank" && t.Direction == "In").Sum(t => t.Amount);
                decimal txBankOut = txs.Where(t => t.Account == "Bank" && t.Direction == "Out").Sum(t => t.Amount);

                var exps = allExpenses.Where(e => InRange(e.ExpenseDateUtc));
                decimal cashExp = exps.Where(e => e.PaidFrom == "CashDrawer").Sum(e => e.Amount);
                decimal bankExp = exps.Where(e => e.PaidFrom == "Bank").Sum(e => e.Amount);

                var restocks = allMovements.Where(m => InRange(m.CreatedAtUtc) && m.MovementType == "RestockPurchase");
                decimal cashStock = restocks.Where(m => m.FundingSource == "CashDrawer").Sum(m => m.TotalCost);
                decimal bankStock = restocks.Where(m => m.FundingSource == "Bank").Sum(m => m.TotalCost);

                return (
                    Math.Round(cashSales + txCashIn, 2),
                    Math.Round(cashExp + cashStock + txCashOut, 2),
                    Math.Round(bankSales + txBankIn, 2),
                    Math.Round(bankExp + bankStock + txBankOut, 2)
                );
            }

            var openingFlows = ComputeFlows(null, winStart.AddTicks(-1));
            decimal openingCash = openingFlows.CashIn - openingFlows.CashOut;
            decimal openingBank = openingFlows.BankIn - openingFlows.BankOut;

            var periodFlows = ComputeFlows(winStart, winEnd);
            decimal closingCash = Math.Round(openingCash + periodFlows.CashIn - periodFlows.CashOut, 2);
            decimal closingBank = Math.Round(openingBank + periodFlows.BankIn - periodFlows.BankOut, 2);

            var categories = await _db.BcpExpenseCategories.AsNoTracking().Where(c => c.IsActive).OrderBy(c => c.Name).ToListAsync();
            var dueRecurring = allExpenses
                .Where(e => e.ExpenseType == "Recurring" && e.NextDueUtc.HasValue && e.NextDueUtc.Value <= nowUtc)
                .OrderBy(e => e.NextDueUtc)
                .ToList();

            IEnumerable<BcpExpense> expQuery = windowExpenses;
            if (categoryId.HasValue && categoryId.Value != Guid.Empty)
                expQuery = expQuery.Where(e => e.BcpExpenseCategoryId == categoryId.Value);
            if (!string.IsNullOrWhiteSpace(paidFrom))
            {
                var pf = paidFrom.Trim();
                expQuery = pf == "External" || pf == "OwnerPocket"
                    ? expQuery.Where(e => e.PaidFrom == "OwnerPocket" || e.PaidFrom == "External")
                    : expQuery.Where(e => e.PaidFrom == pf);
            }
            if (!string.IsNullOrWhiteSpace(search))
            {
                var s = search.Trim();
                expQuery = expQuery.Where(e =>
                    e.Title.Contains(s, StringComparison.OrdinalIgnoreCase)
                    || e.CategoryName.Contains(s, StringComparison.OrdinalIgnoreCase)
                    || (!string.IsNullOrWhiteSpace(e.VendorOrPayee) && e.VendorOrPayee.Contains(s, StringComparison.OrdinalIgnoreCase))
                    || (!string.IsNullOrWhiteSpace(e.Notes) && e.Notes.Contains(s, StringComparison.OrdinalIgnoreCase)));
            }

            var filteredExpenses = expQuery.ToList();
            var expenseBreakdown = new
            {
                totalCount = filteredExpenses.Count,
                totalAmount = filteredExpenses.Sum(e => e.Amount),
                cashSpent = filteredExpenses.Where(e => e.PaidFrom == "CashDrawer").Sum(e => e.Amount),
                bankSpent = filteredExpenses.Where(e => e.PaidFrom == "Bank").Sum(e => e.Amount),
                externalSpent = filteredExpenses.Where(e => e.PaidFrom != "CashDrawer" && e.PaidFrom != "Bank").Sum(e => e.Amount)
            };

            IEnumerable<BcpExpense> sortedExpenses = (sortBy ?? "date_desc").ToLowerInvariant() switch
            {
                "date_asc" => filteredExpenses.OrderBy(e => e.ExpenseDateUtc).ThenBy(e => e.CreatedAtUtc),
                "amount_desc" => filteredExpenses.OrderByDescending(e => e.Amount).ThenByDescending(e => e.ExpenseDateUtc),
                "amount_asc" => filteredExpenses.OrderBy(e => e.Amount).ThenByDescending(e => e.ExpenseDateUtc),
                "title_asc" => filteredExpenses.OrderBy(e => e.Title).ThenByDescending(e => e.ExpenseDateUtc),
                "title_desc" => filteredExpenses.OrderByDescending(e => e.Title).ThenByDescending(e => e.ExpenseDateUtc),
                _ => filteredExpenses.OrderByDescending(e => e.ExpenseDateUtc).ThenByDescending(e => e.CreatedAtUtc)
            };

            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 1, 100);
            var pagedExpenses = sortedExpenses.Skip((page - 1) * pageSize).Take(pageSize).ToList();
            bool allowExpenseDelete = await ReadAllowExpenseDeleteAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                currencyCode = currCode,
                currencySymbol = currSymbol,
                windowStartUtc = winStart,
                windowEndUtc = winEnd,
                pnl = new
                {
                    grossSalesRevenue,
                    refundsTotal,
                    netSalesRevenue,
                    cogs,
                    grossProfit,
                    operatingExpenses,
                    inHouseAndSpoilageCost,
                    netProfit
                },
                businessPnl = new
                {
                    onlineSalesCount = onlineWindowOrders.Count,
                    onlineSalesRevenue,
                    posSalesCount = posWindowOrders.Count,
                    posSalesRevenue,
                    posCashTotal,
                    posCardTotal,
                    posTransferTotal,
                    totalEarned,
                    inventoryPurchasesCount = windowPurchases.Count,
                    inventoryPurchasesTotal,
                    inventoryCashTotal,
                    inventoryBankTotal,
                    inventoryExternalTotal,
                    operatingExpensesCount = windowExpenses.Count,
                    operatingExpenses,
                    totalCosts,
                    netProfitLoss = businessNetProfitLoss,
                    profitMarginPercent,
                    isProfit = businessNetProfitLoss >= 0m
                },
                periodBreakdown,
                cashAndBank = new
                {
                    openingCash,
                    periodCashIn = periodFlows.CashIn,
                    periodCashOut = periodFlows.CashOut,
                    closingCash,
                    openingBank,
                    periodBankIn = periodFlows.BankIn,
                    periodBankOut = periodFlows.BankOut,
                    closingBank,
                    totalBusinessCash = closingCash + closingBank
                },
                expenseCategories = categories,
                expenses = pagedExpenses,
                expensesTotalCount = filteredExpenses.Count,
                expenseBreakdown,
                allowExpenseDelete,
                dueRecurringExpenses = dueRecurring,
                cashBankTransactions = allCashBankTx.Where(t => t.TransactionDateUtc >= winStart && t.TransactionDateUtc <= winEnd).Take(100)
            }));
        }

        /// <summary>Creates a new business expense category.</summary>
        [HttpPost("accounting/expense-categories")]
        [RequireFeaturePermission("Store.Expenses", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> CreateExpenseCategory([FromBody] CreateExpenseCategoryDto dto)
        {
            await StoreSchemaInitializer.EnsurePhase5SchemaAsync(_db);
            if (dto == null || string.IsNullOrWhiteSpace(dto.Name))
                return BadRequest(ApiResponse<object>.FailureResponse("Category name is required."));

            var cat = new BcpExpenseCategory
            {
                Name = dto.Name.Trim(),
                Description = dto.Description?.Trim(),
                IsActive = true,
                CreatedAtUtc = DateTime.UtcNow
            };
            _db.BcpExpenseCategories.Add(cat);
            await _db.SaveChangesAsync();
            return Ok(ApiResponse<object>.SuccessResponse(cat, "Expense category created."));
        }

        /// <summary>Records a One-Time or Recurring business expense against a category and funding account.</summary>
        [HttpPost("accounting/expenses")]
        [RequireFeaturePermission("Store.Expenses", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> CreateExpense([FromBody] CreateExpenseDto dto)
        {
            await StoreSchemaInitializer.EnsurePhase5SchemaAsync(_db);
            if (dto == null || string.IsNullOrWhiteSpace(dto.Title) || dto.Amount <= 0)
                return BadRequest(ApiResponse<object>.FailureResponse("Expense title and positive amount are required."));

            try
            {
                var cat = dto.BcpExpenseCategoryId.HasValue
                    ? await _db.BcpExpenseCategories.AsNoTracking().FirstOrDefaultAsync(c => c.Id == dto.BcpExpenseCategoryId.Value)
                    : null;

                bool isRecurring = string.Equals(dto.ExpenseType, "Recurring", StringComparison.OrdinalIgnoreCase);
                var interval = isRecurring && dto.RecurrenceInterval is "Daily" or "Weekly" or "Monthly" or "Yearly"
                    ? dto.RecurrenceInterval
                    : (isRecurring ? "Monthly" : "None");

                var expDate = dto.ExpenseDateUtc ?? DateTime.UtcNow;
                DateTime? nextDue = isRecurring ? ComputeNextDue(expDate, interval) : null;

                var paidFrom = dto.PaidFrom is "Bank" or "OwnerPocket" or "External" ? dto.PaidFrom : "CashDrawer";
                if (paidFrom == "External") paidFrom = "OwnerPocket";

                var expense = new BcpExpense
                {
                    BcpExpenseCategoryId = cat?.Id,
                    CategoryName = cat?.Name ?? (string.IsNullOrWhiteSpace(dto.CategoryName) ? "General" : dto.CategoryName.Trim()),
                    Title = dto.Title.Trim(),
                    Amount = Math.Round(dto.Amount, 2),
                    ExpenseType = isRecurring ? "Recurring" : "OneTime",
                    RecurrenceInterval = interval,
                    NextDueUtc = nextDue,
                    PaidFrom = paidFrom,
                    VendorOrPayee = dto.VendorOrPayee?.Trim(),
                    Notes = dto.Notes?.Trim(),
                    ExpenseDateUtc = expDate,
                    RecordedBy = User?.FindFirstValue(ClaimTypes.Email) ?? User?.Identity?.Name ?? "Admin",
                    CreatedAtUtc = DateTime.UtcNow
                };

                _db.BcpExpenses.Add(expense);
                await _db.SaveChangesAsync();
                return Ok(ApiResponse<object>.SuccessResponse(expense, "Expense recorded."));
            }
            catch (Exception ex)
            {
                return StatusCode(500, ApiResponse<object>.FailureResponse($"Unable to save expense: {ex.InnerException?.Message ?? ex.Message}"));
            }
        }

        /// <summary>Posts a due recurring expense for the current cycle and advances its next due date.</summary>
        [HttpPost("accounting/expenses/{id:guid}/post-recurring")]
        [RequireFeaturePermission("Store.Expenses", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> PostRecurringExpense(Guid id)
        {
            await StoreSchemaInitializer.EnsurePhase5SchemaAsync(_db);
            var template = await _db.BcpExpenses.FirstOrDefaultAsync(e => e.Id == id);
            if (template == null)
                return NotFound(ApiResponse<object>.FailureResponse("Recurring expense not found."));

            var nowUtc = DateTime.UtcNow;
            var posted = new BcpExpense
            {
                BcpExpenseCategoryId = template.BcpExpenseCategoryId,
                CategoryName = template.CategoryName,
                Title = template.Title,
                Amount = template.Amount,
                ExpenseType = "OneTime",
                RecurrenceInterval = "None",
                PaidFrom = template.PaidFrom,
                VendorOrPayee = template.VendorOrPayee,
                Notes = $"Auto-posted recurring ({template.RecurrenceInterval})",
                ExpenseDateUtc = nowUtc,
                RecordedBy = User?.FindFirstValue(ClaimTypes.Email) ?? User?.Identity?.Name ?? "Admin",
                CreatedAtUtc = nowUtc
            };
            template.NextDueUtc = ComputeNextDue(template.NextDueUtc ?? nowUtc, template.RecurrenceInterval);

            _db.BcpExpenses.Add(posted);
            await _db.SaveChangesAsync();
            return Ok(ApiResponse<object>.SuccessResponse(posted, "Recurring expense posted."));
        }

        /// <summary>Deletes a recorded expense entry.</summary>
        [HttpDelete("accounting/expenses/{id:guid}")]
        [RequireFeaturePermission("Store.Expenses", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> DeleteExpense(Guid id)
        {
            if (!await ReadAllowExpenseDeleteAsync())
            {
                return StatusCode(403, ApiResponse<object>.FailureResponse(
                    "Expense deletion is disabled. Enable 'Allow Expense Deletion' in Store Settings."));
            }

            await StoreSchemaInitializer.EnsurePhase5SchemaAsync(_db);
            var exp = await _db.BcpExpenses.FirstOrDefaultAsync(e => e.Id == id);
            if (exp == null) return NotFound(ApiResponse<object>.FailureResponse("Expense not found."));
            _db.BcpExpenses.Remove(exp);
            await _db.SaveChangesAsync();

            var actor = User?.FindFirstValue(ClaimTypes.Email) ?? User?.Identity?.Name ?? "Admin";
            await NotifyStoreAdminsAsync(
                $"Expense Deleted — {exp.Title}",
                $"An expense of {exp.Amount:N2} ({exp.CategoryName}) was deleted by {actor}.",
                "/store/console/expenses",
                "delete_forever",
                NotificationSeverity.Failed);

            return Ok(ApiResponse<object>.SuccessResponse(new { deleted = true }, "Expense removed."));
        }

        private async Task<bool> ReadAllowExpenseDeleteAsync()
        {
            try
            {
                var row = await _db.TenantInstalledTemplates
                    .AsNoTracking()
                    .FirstOrDefaultAsync(t => t.TemplateKey == "STORE_DISPLAY_CONFIG");
                if (!string.IsNullOrWhiteSpace(row?.DefaultContentJson))
                {
                    using var doc = System.Text.Json.JsonDocument.Parse(row.DefaultContentJson);
                    if (doc.RootElement.TryGetProperty("allowExpenseDelete", out var el) &&
                        (el.ValueKind == System.Text.Json.JsonValueKind.True || el.ValueKind == System.Text.Json.JsonValueKind.False))
                    {
                        return el.GetBoolean();
                    }
                }
            }
            catch { /* default false */ }
            return false;
        }

        /// <summary>
        /// Records a Cash/Bank funding movement: Opening Float, Owner Capital Injection, Customer Deposit,
        /// Cash-to-Bank Deposit (atomic Out from CashDrawer + In to Bank), or Withdrawal.
        /// </summary>
        [HttpPost("accounting/cash-bank")]
        [RequireFeaturePermission("Store.AccountBalance", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> RecordCashBankTransaction([FromBody] CreateCashBankTxDto dto)
        {
            await StoreSchemaInitializer.EnsurePhase5SchemaAsync(_db);
            if (dto == null || dto.Amount <= 0)
                return BadRequest(ApiResponse<object>.FailureResponse("Positive amount is required."));

            var amt = Math.Round(dto.Amount, 2);
            var txDate = dto.TransactionDateUtc ?? DateTime.UtcNow;
            var actor = User?.FindFirstValue(ClaimTypes.Email) ?? User?.Identity?.Name ?? "Admin";

            if (dto.TransactionType == "CashToBankDeposit")
            {
                _db.BcpCashBankTransactions.Add(new BcpCashBankTransaction
                {
                    TransactionType = "CashToBankDeposit",
                    Account = "CashDrawer",
                    Direction = "Out",
                    Amount = amt,
                    PartyName = dto.PartyName?.Trim() ?? "Bank Deposit",
                    Notes = dto.Notes?.Trim() ?? "Cash deposited from drawer to bank",
                    RecordedBy = actor,
                    TransactionDateUtc = txDate
                });
                _db.BcpCashBankTransactions.Add(new BcpCashBankTransaction
                {
                    TransactionType = "CashToBankDeposit",
                    Account = "Bank",
                    Direction = "In",
                    Amount = amt,
                    PartyName = dto.PartyName?.Trim() ?? "Cash Drawer",
                    Notes = dto.Notes?.Trim() ?? "Cash deposited from drawer to bank",
                    RecordedBy = actor,
                    TransactionDateUtc = txDate
                });
            }
            else
            {
                var acct = dto.Account == "Bank" ? "Bank" : "CashDrawer";
                var dir = dto.TransactionType == "Withdrawal" ? "Out" : "In";
                _db.BcpCashBankTransactions.Add(new BcpCashBankTransaction
                {
                    TransactionType = dto.TransactionType,
                    Account = acct,
                    Direction = dir,
                    Amount = amt,
                    PartyName = dto.PartyName?.Trim(),
                    Notes = dto.Notes?.Trim(),
                    RecordedBy = actor,
                    TransactionDateUtc = txDate
                });
            }

            await _db.SaveChangesAsync();

            if (dto.TransactionType == "Withdrawal")
            {
                var acct = dto.Account == "Bank" ? "Business Bank" : "Cash Drawer";
                await NotifyStoreAdminsAsync(
                    $"Withdrawal Alert — {amt:N2}",
                    $"A withdrawal of {amt:N2} from {acct} was recorded by {actor}. Notes: {dto.Notes ?? "-"}",
                    "/store/console/account-balance",
                    "account_balance",
                    NotificationSeverity.Failed);
            }

            return Ok(ApiResponse<object>.SuccessResponse(new { saved = true }, "Cash/Bank transaction recorded."));
        }

        private static DateTime ComputeNextDue(DateTime fromUtc, string interval) => interval switch
        {
            "Daily" => fromUtc.AddDays(1),
            "Weekly" => fromUtc.AddDays(7),
            "Yearly" => fromUtc.AddYears(1),
            _ => fromUtc.AddMonths(1)
        };

        private async Task NotifyStoreAdminsAsync(string title, string message, string actionUrl, string icon, NotificationSeverity severity)
        {
            if (_notificationDispatcher == null) return;
            try
            {
                var adminRoleIds = await _db.Roles.AsNoTracking()
                    .Where(r => r.Name == SystemRoles.SuperAdmin || r.Name == SystemRoles.Admin || r.Name == "StoreManager")
                    .Select(r => r.Id)
                    .ToListAsync();
                var admins = await _db.UserRoles.AsNoTracking()
                    .Where(ur => adminRoleIds.Contains(ur.RoleId))
                    .Select(ur => ur.UserId)
                    .Distinct()
                    .ToListAsync();

                foreach (var adminId in admins)
                {
                    await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                    {
                        TargetType = NotificationDispatchTarget.SingleUser,
                        TargetUserId = adminId,
                        TenantKey = _tenantProvider?.CurrentTenant,
                        Title = title,
                        Message = message,
                        EmailSubject = title,
                        ActionUrl = actionUrl,
                        Module = "Commerce",
                        Icon = icon,
                        Severity = severity,
                        Channels = NotificationChannels.InApp | NotificationChannels.Push | NotificationChannels.Email,
                        SendEmailCopy = true
                    });
                }
            }
            catch
            {
                // Non-fatal financial alert dispatch
            }
        }
    }

    /// <summary>Request DTO for creating an expense category.</summary>
    public class CreateExpenseCategoryDto
    {
        /// <summary>Category name.</summary>
        public string Name { get; set; } = string.Empty;
        /// <summary>Optional description.</summary>
        public string? Description { get; set; }
    }

    /// <summary>Request DTO for logging a One-Time or Recurring business expense.</summary>
    public class CreateExpenseDto
    {
        /// <summary>Optional expense category ID.</summary>
        public Guid? BcpExpenseCategoryId { get; set; }
        /// <summary>Optional fallback category name.</summary>
        public string? CategoryName { get; set; }
        /// <summary>Expense title.</summary>
        public string Title { get; set; } = string.Empty;
        /// <summary>Expense amount.</summary>
        public decimal Amount { get; set; }
        /// <summary>OneTime or Recurring.</summary>
        public string ExpenseType { get; set; } = "OneTime";
        /// <summary>None, Daily, Weekly, Monthly, or Yearly.</summary>
        public string RecurrenceInterval { get; set; } = "None";
        /// <summary>CashDrawer, Bank, or OwnerPocket.</summary>
        public string PaidFrom { get; set; } = "CashDrawer";
        /// <summary>Optional vendor/payee.</summary>
        public string? VendorOrPayee { get; set; }
        /// <summary>Optional notes.</summary>
        public string? Notes { get; set; }
        /// <summary>Optional effective UTC date.</summary>
        public DateTime? ExpenseDateUtc { get; set; }
    }

    /// <summary>Request DTO for recording Cash/Bank funding movements (Capital, Deposit, Float, Transfer, Withdrawal).</summary>
    public class CreateCashBankTxDto
    {
        /// <summary>OpeningFloat, OwnerCapital, CustomerDeposit, CashToBankDeposit, or Withdrawal.</summary>
        public string TransactionType { get; set; } = "OwnerCapital";
        /// <summary>CashDrawer or Bank.</summary>
        public string Account { get; set; } = "CashDrawer";
        /// <summary>Amount.</summary>
        public decimal Amount { get; set; }
        /// <summary>Optional customer or contributor name.</summary>
        public string? PartyName { get; set; }
        /// <summary>Optional notes.</summary>
        public string? Notes { get; set; }
        /// <summary>Optional effective UTC date.</summary>
        public DateTime? TransactionDateUtc { get; set; }
    }
}
