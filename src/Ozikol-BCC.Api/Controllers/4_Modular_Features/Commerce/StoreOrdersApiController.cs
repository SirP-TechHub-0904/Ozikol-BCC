using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Ozikol_BCC.Api.Authorization;
using Ozikol_BCC.Api.Attributes;
using Ozikol_BCC.Api.Models;
using Ozikol_BCC.Application.Hubs;
using Ozikol_BCC.Domain.Constants;
using Ozikol_BCC.Domain.Models;
using Ozikol_BCC.Infrastructure.TenantSupport;
using Ozikol_BCC.Persistence.EF.SQL;
using static Ozikol_BCC.Domain.Enum.Enum;

namespace Ozikol_BCC.Api.Controllers
{
    /// <summary>
    /// Administrative &amp; Counter POS API controller for Store dashboard KPIs, live order board,
    /// walk-in Counter POS sales with atomic stock deduction, refunds, and dedicated Store Customer CRM.
    /// </summary>
    [ApiController]
    [Route("api/[controller]")]
    [RequireFeature("bcp-store-ecommerce")]
    [Authorize(Policy = AuthPolicies.CommerceStudio)]
    [Tags("Store Studio - Dashboard, Live Orders, Counter POS & Customers")]
    public class StoreOrdersApiController : ControllerBase
    {
        private readonly DashboardDbContext _db;
        private readonly IHubContext<NotificationHub>? _hub;
        private readonly ITenantProvider? _tenantProvider;

        /// <summary>
        /// Initializes a new instance of the <see cref="StoreOrdersApiController"/> class.
        /// </summary>
        public StoreOrdersApiController(
            DashboardDbContext db,
            IHubContext<NotificationHub>? hub = null,
            ITenantProvider? tenantProvider = null)
        {
            _db = db;
            _hub = hub;
            _tenantProvider = tenantProvider;
        }

        private async Task<(string Code, string Symbol)> GetTenantCurrencyAsync()
        {
            var cfg = await _db.MisConfigurationSettings.AsNoTracking().FirstOrDefaultAsync();
            var code = string.IsNullOrWhiteSpace(cfg?.CurrencyCode) ? string.Empty : cfg.CurrencyCode.Trim().ToUpperInvariant();
            var symbol = string.IsNullOrWhiteSpace(cfg?.CurrencySymbol) ? string.Empty : cfg.CurrencySymbol.Trim();
            return (code, symbol);
        }

        private static string GeneratePickupCode()
        {
            const string letters = "ABCDEFGHJKLMNPQRSTUVWXYZ";
            var rng = Random.Shared;
            return $"{letters[rng.Next(letters.Length)]}{rng.Next(10, 99)}";
        }

        private async Task BroadcastStoreEventAsync(string eventName, object payload)
        {
            try
            {
                var tenantKey = _tenantProvider?.CurrentTenant ?? HttpContext.Request.Headers["X-Tenant-Key"].ToString();
                if (!string.IsNullOrWhiteSpace(tenantKey) && _hub != null)
                {
                    await _hub.Clients.Group($"tenant_{tenantKey.Trim().ToLowerInvariant()}").SendAsync(eventName, payload);
                }
            }
            catch
            {
                // SignalR broadcast failures never block primary HTTP transactions
            }
        }

        /// <summary>
        /// Retrieves executive Store dashboard KPIs, setup mode status, low-stock items, and recent orders.
        /// </summary>
        [HttpGet("dashboard")]
        [RequireFeaturePermission("Store.Dashboard", BcpActionRole.ReadOnly)]
        public async Task<IActionResult> GetDashboard()
        {
            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            var todayUtc = DateTime.UtcNow.Date;

            var totalProducts = await _db.BcpProducts.CountAsync();
            var lowStockProducts = await _db.BcpProducts
                .AsNoTracking()
                .Where(p => p.TrackInventory && p.StockQuantity <= p.LowStockThreshold)
                .OrderBy(p => p.StockQuantity)
                .Take(8)
                .Select(p => new { p.Id, p.Title, p.StockQuantity, p.LowStockThreshold, p.Price })
                .ToListAsync();

            var ordersQuery = _db.BcpProductOrders.AsNoTracking();
            var totalOrders = await ordersQuery.CountAsync();
            var pendingOrders = await ordersQuery.CountAsync(o => o.OrderStatus == ProductOrderStatus.Pending || o.OrderStatus == ProductOrderStatus.Processing);
            var validRevenueOrders = ordersQuery.Where(o =>
                o.PaymentStatus == PaymentStatus.Success &&
                o.OrderStatus != ProductOrderStatus.Cancelled &&
                o.OrderStatus != ProductOrderStatus.Refunded);
            var todayRevenue = await validRevenueOrders
                .Where(o => o.CreatedAtUtc >= todayUtc)
                .SumAsync(o => (decimal?)(o.TotalAmount - o.RefundedAmount)) ?? 0m;
            var totalRevenue = await validRevenueOrders
                .SumAsync(o => (decimal?)(o.TotalAmount - o.RefundedAmount)) ?? 0m;
            todayRevenue = Math.Max(0m, todayRevenue);
            totalRevenue = Math.Max(0m, totalRevenue);

            bool hasCompletedModeSetup = false;
            string storeOperatingMode = "page";
            bool storefrontEnabled = true;

            try
            {
                var delCfg = await _db.BcpTenantDeliverySettings.AsNoTracking().FirstOrDefaultAsync();
                if (delCfg != null)
                {
                    hasCompletedModeSetup = delCfg.HasCompletedModeSetup;
                    storeOperatingMode = delCfg.StoreOperatingMode;
                    storefrontEnabled = delCfg.StorefrontEnabled;
                }
            }
            catch { }

            var recentOrders = await _db.BcpProductOrders
                .AsNoTracking()
                .OrderByDescending(o => o.CreatedAtUtc)
                .Take(10)
                .Select(o => new
                {
                    o.Id,
                    o.OrderNumber,
                    o.CustomerName,
                    o.CustomerEmail,
                    o.TotalAmount,
                    o.Currency,
                    orderStatus = o.OrderStatus.ToString(),
                    paymentStatus = o.PaymentStatus.ToString(),
                    o.CreatedAtUtc
                })
                .ToListAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                currencyCode = currCode,
                currencySymbol = currSymbol,
                hasCompletedModeSetup,
                storeOperatingMode,
                storefrontEnabled,
                kpis = new
                {
                    totalProducts,
                    lowStockCount = lowStockProducts.Count,
                    totalOrders,
                    pendingOrders,
                    todayRevenue,
                    totalRevenue
                },
                lowStockProducts,
                recentOrders
            }, "Store dashboard retrieved."));
        }

        /// <summary>
        /// Retrieves the paginated live fulfillment queue, status counts, and financial summary
        /// for counter staff, store managers, and analytics drilldowns.
        /// </summary>
        [HttpGet("live")]
        [RequireFeaturePermission("Store.OrdersPos", BcpActionRole.ReadOnly)]
        public async Task<IActionResult> GetLiveOrders(
            [FromQuery] string? status = null,
            [FromQuery] string? channel = null,
            [FromQuery] string? fulfillment = null,
            [FromQuery] string? payment = null,
            [FromQuery] string? search = null,
            [FromQuery] string? startDate = null,
            [FromQuery] string? endDate = null,
            [FromQuery] decimal? minTotal = null,
            [FromQuery] decimal? maxTotal = null,
            [FromQuery] Guid? productId = null,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 15)
        {
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 5, 200);

            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            var baseQuery = _db.BcpProductOrders
                .AsNoTracking()
                .Include(o => o.Items)
                .AsQueryable();

            if (productId.HasValue && productId.Value != Guid.Empty)
            {
                var targetProductId = productId.Value;
                baseQuery = baseQuery.Where(o => o.Items.Any(i => i.BcpProductId == targetProductId));
            }

            if (!string.IsNullOrWhiteSpace(startDate) &&
                DateTime.TryParse(startDate, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AssumeUniversal | System.Globalization.DateTimeStyles.AdjustToUniversal, out var parsedStart))
            {
                var sUtc = parsedStart.Date;
                baseQuery = baseQuery.Where(o => o.CreatedAtUtc >= sUtc);
            }

            if (!string.IsNullOrWhiteSpace(endDate) &&
                DateTime.TryParse(endDate, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AssumeUniversal | System.Globalization.DateTimeStyles.AdjustToUniversal, out var parsedEnd))
            {
                var eUtc = parsedEnd.Date.AddDays(1).AddTicks(-1);
                baseQuery = baseQuery.Where(o => o.CreatedAtUtc <= eUtc);
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                baseQuery = baseQuery.Where(o =>
                    o.OrderNumber.ToLower().Contains(q) ||
                    o.CustomerName.ToLower().Contains(q) ||
                    o.CustomerEmail.ToLower().Contains(q) ||
                    (o.CustomerPhone != null && o.CustomerPhone.ToLower().Contains(q)) ||
                    (o.PickupCode != null && o.PickupCode.ToLower().Contains(q)) ||
                    (o.CouponCode != null && o.CouponCode.ToLower().Contains(q)));
            }

            var allMatching = await baseQuery.OrderByDescending(o => o.CreatedAtUtc).Take(2000).ToListAsync();

            if (!string.IsNullOrWhiteSpace(channel))
            {
                var ch = channel.Trim();
                if (ch.Equals("Online", StringComparison.OrdinalIgnoreCase) ||
                    ch.Equals("OnlineStorefront", StringComparison.OrdinalIgnoreCase) ||
                    ch.Equals("Online Storefront", StringComparison.OrdinalIgnoreCase))
                {
                    allMatching = allMatching.Where(o => !string.Equals(o.OrderChannel, "CounterPOS", StringComparison.OrdinalIgnoreCase)).ToList();
                }
                else if (ch.Equals("CounterPOS", StringComparison.OrdinalIgnoreCase) ||
                         ch.Equals("Counter POS", StringComparison.OrdinalIgnoreCase))
                {
                    allMatching = allMatching.Where(o => string.Equals(o.OrderChannel, "CounterPOS", StringComparison.OrdinalIgnoreCase)).ToList();
                }
                else
                {
                    allMatching = allMatching.Where(o => string.Equals(o.OrderChannel, ch, StringComparison.OrdinalIgnoreCase)).ToList();
                }
            }

            if (!string.IsNullOrWhiteSpace(fulfillment))
            {
                var fl = fulfillment.Trim();
                allMatching = allMatching.Where(o =>
                {
                    if (fl.Equals("Walk-In Counter", StringComparison.OrdinalIgnoreCase) || fl.Equals("WalkInCounter", StringComparison.OrdinalIgnoreCase))
                        return string.Equals(o.OrderChannel, "CounterPOS", StringComparison.OrdinalIgnoreCase);
                    if (fl.Equals("Local Delivery", StringComparison.OrdinalIgnoreCase) || fl.Equals("LocalDelivery", StringComparison.OrdinalIgnoreCase))
                        return !string.Equals(o.OrderChannel, "CounterPOS", StringComparison.OrdinalIgnoreCase) && string.Equals(o.FulfillmentType, "LocalDelivery", StringComparison.OrdinalIgnoreCase);
                    if (fl.Equals("Courier Delivery", StringComparison.OrdinalIgnoreCase) || fl.Equals("ThirdPartyCourier", StringComparison.OrdinalIgnoreCase))
                        return !string.Equals(o.OrderChannel, "CounterPOS", StringComparison.OrdinalIgnoreCase) && string.Equals(o.FulfillmentType, "ThirdPartyCourier", StringComparison.OrdinalIgnoreCase);
                    if (fl.Equals("Click & Collect", StringComparison.OrdinalIgnoreCase) || fl.Equals("ClickAndCollect", StringComparison.OrdinalIgnoreCase))
                        return !string.Equals(o.OrderChannel, "CounterPOS", StringComparison.OrdinalIgnoreCase) &&
                               !string.Equals(o.FulfillmentType, "LocalDelivery", StringComparison.OrdinalIgnoreCase) &&
                               !string.Equals(o.FulfillmentType, "ThirdPartyCourier", StringComparison.OrdinalIgnoreCase);
                    return string.Equals(o.FulfillmentType, fl, StringComparison.OrdinalIgnoreCase);
                }).ToList();
            }

            if (!string.IsNullOrWhiteSpace(payment))
            {
                var pay = payment.Trim();
                allMatching = allMatching.Where(o =>
                {
                    var raw = string.IsNullOrWhiteSpace(o.PaymentProvider) ? "Manual / Other" : o.PaymentProvider.Trim();
                    var formatted = raw switch
                    {
                        "CashAtCounter" or "CardAtCounter" => "Pay at Counter",
                        "CashOnDelivery" => "Cash on Delivery",
                        "BankTransfer" => "Bank Transfer",
                        _ => raw
                    };
                    return formatted.Equals(pay, StringComparison.OrdinalIgnoreCase) || raw.Equals(pay, StringComparison.OrdinalIgnoreCase);
                }).ToList();
            }

            if (minTotal.HasValue)
                allMatching = allMatching.Where(o => Math.Max(0m, o.TotalAmount - o.RefundedAmount) >= minTotal.Value).ToList();
            if (maxTotal.HasValue)
                allMatching = allMatching.Where(o => Math.Max(0m, o.TotalAmount - o.RefundedAmount) < maxTotal.Value).ToList();

            var statusCounts = new
            {
                all = allMatching.Count,
                pending = allMatching.Count(o => o.OrderStatus == ProductOrderStatus.Pending),
                processing = allMatching.Count(o => o.OrderStatus == ProductOrderStatus.Processing),
                completed = allMatching.Count(o => o.OrderStatus == ProductOrderStatus.Completed),
                refunded = allMatching.Count(o => o.OrderStatus == ProductOrderStatus.Refunded || o.RefundedAmount > 0m),
                cancelled = allMatching.Count(o => o.OrderStatus == ProductOrderStatus.Cancelled)
            };

            var orders = allMatching;
            if (!string.IsNullOrWhiteSpace(status))
            {
                var st = status.Trim();
                if (st.Equals("ActionQueue", StringComparison.OrdinalIgnoreCase))
                    orders = orders.Where(o => o.OrderStatus == ProductOrderStatus.Pending || o.OrderStatus == ProductOrderStatus.Processing).ToList();
                else if (st.Equals("ValidCommercial", StringComparison.OrdinalIgnoreCase))
                    orders = orders.Where(o => o.OrderStatus != ProductOrderStatus.Cancelled && o.OrderStatus != ProductOrderStatus.Refunded).ToList();
                else if (st.Equals("CouponUsed", StringComparison.OrdinalIgnoreCase))
                    orders = orders.Where(o => o.OrderStatus != ProductOrderStatus.Cancelled && o.OrderStatus != ProductOrderStatus.Refunded && (!string.IsNullOrWhiteSpace(o.CouponCode) || o.DiscountAmount > 0m)).ToList();
                else if (st.Equals("Refunded", StringComparison.OrdinalIgnoreCase))
                    orders = orders.Where(o => o.OrderStatus == ProductOrderStatus.Refunded || o.RefundedAmount > 0m).ToList();
                else if (st.Equals("Completed", StringComparison.OrdinalIgnoreCase) || st.Equals("Delivered", StringComparison.OrdinalIgnoreCase))
                    orders = orders.Where(o => o.OrderStatus == ProductOrderStatus.Completed).ToList();
                else if (Enum.TryParse<ProductOrderStatus>(st, true, out var parsedStatus))
                    orders = orders.Where(o => o.OrderStatus == parsedStatus).ToList();
            }

            decimal grossTotal = Math.Round(orders.Sum(o => o.TotalAmount), 2);
            decimal refundedTotal = Math.Round(orders.Sum(o => o.OrderStatus == ProductOrderStatus.Refunded && o.RefundedAmount <= 0m ? o.TotalAmount : o.RefundedAmount), 2);
            decimal netValue = Math.Round(orders.Where(o => o.OrderStatus != ProductOrderStatus.Cancelled && o.OrderStatus != ProductOrderStatus.Refunded).Sum(o => Math.Max(0m, o.TotalAmount - o.RefundedAmount)), 2);

            var summary = new
            {
                orderCount = orders.Count,
                pendingCount = orders.Count(o => o.OrderStatus == ProductOrderStatus.Pending || o.OrderStatus == ProductOrderStatus.Processing),
                completedCount = orders.Count(o => o.OrderStatus == ProductOrderStatus.Completed),
                refundedCount = orders.Count(o => o.OrderStatus == ProductOrderStatus.Refunded || o.RefundedAmount > 0m),
                grossTotal,
                refundedTotal,
                netValue
            };

            int totalCount = orders.Count;
            var pagedOrders = orders.Skip((page - 1) * pageSize).Take(pageSize).ToList();

            var data = pagedOrders.Select(o => new
            {
                o.Id,
                o.OrderNumber,
                o.PickupCode,
                o.OrderChannel,
                o.FulfillmentType,
                o.CustomerName,
                o.CustomerEmail,
                o.CustomerPhone,
                o.CustomerOrderNotes,
                o.ShippingAddressLine1,
                o.ShippingCity,
                o.ShippingPostalCode,
                o.Subtotal,
                o.DiscountAmount,
                o.CouponCode,
                o.ShippingFee,
                o.TaxAmount,
                o.TotalAmount,
                o.RefundedAmount,
                currency = string.IsNullOrWhiteSpace(o.Currency) ? currCode : o.Currency,
                o.PaymentMethod,
                o.PaymentProvider,
                paymentStatus = o.PaymentStatus.ToString(),
                orderStatus = o.OrderStatus.ToString(),
                o.CourierProvider,
                o.CourierStatus,
                o.CourierTrackingUrl,
                o.CreatedAtUtc,
                o.ScheduledForUtc,
                items = o.Items.Select(i => new
                {
                    i.Id,
                    i.BcpProductId,
                    i.ProductTitle,
                    i.Quantity,
                    i.UnitPrice,
                    lineTotal = i.TotalPrice
                })
            });

            int avgPrepMinutes = 15;
            bool refundsEnabled = true;
            bool enablePosCashChangeCalculator = true;
            try
            {
                var delCfg = await _db.BcpTenantDeliverySettings.AsNoTracking()
                    .Select(d => new { d.AveragePrepTimeMinutes, d.RefundWindowDays, d.EnablePosCashChangeCalculator })
                    .FirstOrDefaultAsync();
                if (delCfg != null)
                {
                    if (delCfg.AveragePrepTimeMinutes > 0) avgPrepMinutes = delCfg.AveragePrepTimeMinutes;
                    refundsEnabled = delCfg.RefundWindowDays > 0;
                    enablePosCashChangeCalculator = delCfg.EnablePosCashChangeCalculator;
                }
            }
            catch { }

            var preparingOrdersRaw = await _db.BcpProductOrders
                .AsNoTracking()
                .Include(o => o.Items)
                .Where(o => o.OrderStatus == ProductOrderStatus.Processing)
                .OrderBy(o => o.CreatedAtUtc)
                .ToListAsync();

            var preparingOrders = preparingOrdersRaw.Select(o => new
            {
                o.Id,
                o.OrderNumber,
                o.PickupCode,
                o.OrderChannel,
                o.FulfillmentType,
                o.CustomerName,
                o.CustomerPhone,
                o.CustomerOrderNotes,
                o.TotalAmount,
                o.CreatedAtUtc,
                o.ScheduledForUtc,
                items = o.Items.Select(i => new
                {
                    i.Id,
                    i.BcpProductId,
                    i.ProductTitle,
                    i.Quantity
                })
            });

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                currencyCode = currCode,
                currencySymbol = currSymbol,
                averagePrepTimeMinutes = avgPrepMinutes,
                refundsEnabled,
                enablePosCashChangeCalculator,
                preparingOrders,
                orders = data,
                totalCount,
                page,
                pageSize,
                statusCounts,
                summary
            }, "Live orders retrieved."));
        }

        /// <summary>
        /// Retrieves the complete Store financial transaction &amp; refund history backed directly by all Storefront and Counter POS orders.
        /// Every order produces a full breakdown: item cost (subtotal), delivery cost, discount offered, tax, total billed, refunded, and net collected.
        /// </summary>
        [HttpGet("transactions")]
        [RequireFeaturePermission("Store.Transactions", BcpActionRole.ReadOnly)]
        public async Task<IActionResult> GetStoreTransactions(
            [FromQuery] string? startDate = null,
            [FromQuery] string? endDate = null,
            [FromQuery] string? search = null,
            [FromQuery] string? paymentStatus = null,
            [FromQuery] string? channel = null,
            [FromQuery] string? paymentMethod = null,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 15)
        {
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 5, 200);

            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            var query = _db.BcpProductOrders
                .AsNoTracking()
                .Include(o => o.Items)
                .AsQueryable();

            if (!string.IsNullOrWhiteSpace(startDate) &&
                DateTime.TryParse(startDate, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AssumeUniversal | System.Globalization.DateTimeStyles.AdjustToUniversal, out var parsedStart))
            {
                var sUtc = parsedStart.Date;
                query = query.Where(o => o.CreatedAtUtc >= sUtc);
            }

            if (!string.IsNullOrWhiteSpace(endDate) &&
                DateTime.TryParse(endDate, System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.AssumeUniversal | System.Globalization.DateTimeStyles.AdjustToUniversal, out var parsedEnd))
            {
                var eUtc = parsedEnd.Date.AddDays(1).AddTicks(-1);
                query = query.Where(o => o.CreatedAtUtc <= eUtc);
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(o =>
                    o.OrderNumber.ToLower().Contains(q) ||
                    o.CustomerName.ToLower().Contains(q) ||
                    o.CustomerEmail.ToLower().Contains(q) ||
                    (o.CouponCode != null && o.CouponCode.ToLower().Contains(q)) ||
                    (o.PaymentReference != null && o.PaymentReference.ToLower().Contains(q)) ||
                    (o.PickupCode != null && o.PickupCode.ToLower().Contains(q)));
            }

            var orders = await query.OrderByDescending(o => o.CreatedAtUtc).Take(3000).ToListAsync();

            if (!string.IsNullOrWhiteSpace(channel))
            {
                var ch = channel.Trim();
                if (ch.Equals("Online", StringComparison.OrdinalIgnoreCase))
                    orders = orders.Where(o => !string.Equals(o.OrderChannel, "CounterPOS", StringComparison.OrdinalIgnoreCase)).ToList();
                else if (ch.Equals("CounterPOS", StringComparison.OrdinalIgnoreCase))
                    orders = orders.Where(o => string.Equals(o.OrderChannel, "CounterPOS", StringComparison.OrdinalIgnoreCase)).ToList();
            }

            if (!string.IsNullOrWhiteSpace(paymentStatus))
            {
                var ps = paymentStatus.Trim();
                if (ps.Equals("Paid", StringComparison.OrdinalIgnoreCase) || ps.Equals("Success", StringComparison.OrdinalIgnoreCase))
                    orders = orders.Where(o => o.PaymentStatus == PaymentStatus.Success && o.OrderStatus != ProductOrderStatus.Refunded && o.OrderStatus != ProductOrderStatus.Cancelled).ToList();
                else if (ps.Equals("Refunded", StringComparison.OrdinalIgnoreCase))
                    orders = orders.Where(o => o.OrderStatus == ProductOrderStatus.Refunded || o.RefundedAmount > 0m).ToList();
                else if (ps.Equals("Pending", StringComparison.OrdinalIgnoreCase))
                    orders = orders.Where(o => o.PaymentStatus == PaymentStatus.Pending && o.OrderStatus != ProductOrderStatus.Cancelled).ToList();
                else if (ps.Equals("Cancelled", StringComparison.OrdinalIgnoreCase))
                    orders = orders.Where(o => o.OrderStatus == ProductOrderStatus.Cancelled).ToList();
            }

            if (!string.IsNullOrWhiteSpace(paymentMethod))
            {
                var pm = paymentMethod.Trim();
                orders = orders.Where(o =>
                    string.Equals(o.PaymentProvider, pm, StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(o.PaymentMethod, pm, StringComparison.OrdinalIgnoreCase)).ToList();
            }

            // Compute exact accounting summary strictly from database columns (zero synthetic fallbacks)
            decimal totalItemCost = Math.Round(orders.Sum(o => o.Subtotal), 2);
            decimal totalDeliveryFees = Math.Round(orders.Sum(o => o.ShippingFee), 2);
            decimal totalDiscounts = Math.Round(orders.Sum(o => o.DiscountAmount), 2);
            decimal totalTax = Math.Round(orders.Sum(o => o.TaxAmount), 2);
            decimal grossBilled = Math.Round(orders.Sum(o => o.TotalAmount), 2);
            decimal totalRefunded = Math.Round(orders.Sum(o => o.RefundedAmount), 2);
            decimal netCollected = Math.Round(orders.Sum(o =>
            {
                if (o.OrderStatus == ProductOrderStatus.Cancelled || o.OrderStatus == ProductOrderStatus.Refunded) return 0m;
                return Math.Max(0m, o.TotalAmount - o.RefundedAmount);
            }), 2);

            var summary = new
            {
                transactionCount = orders.Count,
                totalItemCost,
                totalDeliveryFees,
                totalDiscounts,
                totalTax,
                grossBilled,
                totalRefunded,
                netCollected
            };

            int totalCount = orders.Count;
            var paged = orders.Skip((page - 1) * pageSize).Take(pageSize).Select(o =>
            {
                decimal refunded = o.RefundedAmount;
                decimal net = (o.OrderStatus == ProductOrderStatus.Cancelled || o.OrderStatus == ProductOrderStatus.Refunded)
                    ? 0m
                    : Math.Max(0m, o.TotalAmount - refunded);
                string displayStatus = o.OrderStatus == ProductOrderStatus.Refunded
                    ? "Refunded"
                    : refunded > 0m
                        ? "Partial Refund"
                        : o.OrderStatus == ProductOrderStatus.Cancelled
                            ? "Cancelled"
                            : o.PaymentStatus == PaymentStatus.Success
                                ? "Paid"
                                : o.PaymentStatus.ToString();

                return new
                {
                    o.Id,
                    o.OrderNumber,
                    o.PickupCode,
                    paymentTransactionId = o.PaymentReference,
                    o.CreatedAtUtc,
                    o.CustomerName,
                    o.CustomerEmail,
                    o.OrderChannel,
                    o.FulfillmentType,
                    paymentProvider = string.IsNullOrWhiteSpace(o.PaymentProvider) ? o.PaymentMethod : o.PaymentProvider,
                    paymentStatus = o.PaymentStatus.ToString(),
                    orderStatus = o.OrderStatus.ToString(),
                    displayStatus,
                    itemCount = o.Items.Sum(i => i.Quantity),
                    itemCost = Math.Round(o.Subtotal, 2),
                    deliveryCost = Math.Round(o.ShippingFee, 2),
                    discountAmount = Math.Round(o.DiscountAmount, 2),
                    o.CouponCode,
                    taxAmount = Math.Round(o.TaxAmount, 2),
                    totalAmount = Math.Round(o.TotalAmount, 2),
                    refundedAmount = Math.Round(refunded, 2),
                    netCollected = Math.Round(net, 2),
                    o.RefundReason
                };
            }).ToList();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                currencyCode = currCode,
                currencySymbol = currSymbol,
                items = paged,
                totalCount,
                page,
                pageSize,
                summary
            }, "Store transaction history retrieved."));
        }

        /// <summary>
        /// Processes an instant Walk-In Counter POS sale, deducts product inventory atomically, and records payment.
        /// </summary>
        [HttpPost("pos-sale")]
        [Authorize(Roles = SystemRoles.StoreFulfillmentPosRoles)]
        [RequireFeaturePermission("Store.OrdersPos", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> CreateCounterPosSale([FromBody] CreatePosSaleDto dto)
        {
            if (dto == null || dto.Items == null || dto.Items.Count == 0)
                return BadRequest(ApiResponse<object>.FailureResponse("At least one product item is required."));

            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            var productIds = dto.Items.Select(i => i.ProductId).Distinct().ToList();
            var products = await _db.BcpProducts.Where(p => productIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id);

            decimal subtotal = 0m;
            var orderItems = new List<BcpProductOrderItem>();

            foreach (var reqItem in dto.Items)
            {
                if (reqItem.Quantity <= 0) continue;
                if (!products.TryGetValue(reqItem.ProductId, out var product))
                    return BadRequest(ApiResponse<object>.FailureResponse("One or more selected products could not be found."));

                if (product.TrackInventory && product.StockQuantity < reqItem.Quantity)
                    return BadRequest(ApiResponse<object>.FailureResponse($"Insufficient stock for '{product.Title}'. Available: {product.StockQuantity}."));

                var lineTotal = product.Price * reqItem.Quantity;
                subtotal += lineTotal;

                if (product.TrackInventory)
                {
                    product.StockQuantity = Math.Max(0, product.StockQuantity - reqItem.Quantity);
                }

                orderItems.Add(new BcpProductOrderItem
                {
                    BcpProductId = product.Id,
                    ProductTitle = product.Title,
                    ProductType = product.Type,
                    Quantity = reqItem.Quantity,
                    UnitPrice = product.Price,
                    TotalPrice = lineTotal
                });
            }

            if (orderItems.Count == 0)
                return BadRequest(ApiResponse<object>.FailureResponse("Order contains no valid items."));

            decimal taxAmount = 0m;
            try
            {
                var delCfg = await _db.BcpTenantDeliverySettings.AsNoTracking().FirstOrDefaultAsync();
                if (delCfg != null && delCfg.TaxEnabled && delCfg.DefaultTaxRatePercent > 0)
                {
                    taxAmount = delCfg.PricesIncludeTax
                        ? Math.Round(subtotal - (subtotal / (1m + (delCfg.DefaultTaxRatePercent / 100m))), 2)
                        : Math.Round(subtotal * (delCfg.DefaultTaxRatePercent / 100m), 2);
                }
            }
            catch { }

            var discount = Math.Clamp(dto.DiscountAmount, 0m, subtotal);
            var total = Math.Max(0m, subtotal - discount);

            var paymentProvider = dto.PaymentProvider is "CardAtCounter" or "BankTransfer" ? dto.PaymentProvider : "CashAtCounter";
            decimal? cashTendered = null;
            decimal? changeGiven = null;
            var finalNotes = dto.Notes?.Trim();

            if (paymentProvider == "CashAtCounter" && dto.CashTendered.HasValue)
            {
                if (dto.CashTendered.Value < total)
                {
                    return BadRequest(ApiResponse<object>.FailureResponse(
                        $"Cash received ({currSymbol}{dto.CashTendered.Value:N2}) is less than total due ({currSymbol}{total:N2})."));
                }
                cashTendered = Math.Round(dto.CashTendered.Value, 2);
                changeGiven = Math.Round(cashTendered.Value - total, 2);
                var cashNote = $"Cash Received: {currSymbol}{cashTendered.Value:N2} | Change Given: {currSymbol}{changeGiven.Value:N2}";
                finalNotes = string.IsNullOrWhiteSpace(finalNotes) ? cashNote : $"{finalNotes} — {cashNote}";
            }

            var pickupCode = GeneratePickupCode();
            var order = new BcpProductOrder
            {
                OrderNumber = $"POS-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(1000, 9999)}",
                OrderChannel = "CounterPOS",
                FulfillmentType = "ClickAndCollect",
                PickupCode = pickupCode,
                CustomerName = string.IsNullOrWhiteSpace(dto.CustomerName) ? "Walk-In Customer" : dto.CustomerName.Trim(),
                CustomerEmail = string.IsNullOrWhiteSpace(dto.CustomerEmail) ? "walkin@counter.local" : dto.CustomerEmail.Trim(),
                CustomerPhone = dto.CustomerPhone?.Trim(),
                CustomerOrderNotes = finalNotes,
                Subtotal = subtotal,
                DiscountAmount = discount,
                ShippingFee = 0m,
                TaxAmount = taxAmount,
                TotalAmount = total,
                Currency = currCode,
                PaymentMethod = paymentProvider,
                PaymentProvider = paymentProvider,
                PaymentStatus = PaymentStatus.Success,
                OrderStatus = ProductOrderStatus.Completed,
                PaidAtUtc = DateTime.UtcNow,
                FulfilledAtUtc = DateTime.UtcNow,
                CreatedAtUtc = DateTime.UtcNow,
                Items = orderItems
            };

            _db.BcpProductOrders.Add(order);
            await _db.SaveChangesAsync();

            await BroadcastStoreEventAsync("StoreOrderCreated", new
            {
                order.Id,
                order.OrderNumber,
                order.PickupCode,
                order.OrderChannel,
                order.TotalAmount,
                currencySymbol = currSymbol
            });

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                order.Id,
                order.OrderNumber,
                order.PickupCode,
                order.TotalAmount,
                order.TaxAmount,
                cashTendered,
                changeGiven,
                currencyCode = currCode,
                currencySymbol = currSymbol
            }, "Counter POS sale completed."));
        }

        /// <summary>
        /// Updates the fulfillment lifecycle status of a Store order and broadcasts live progress.
        /// </summary>
        [HttpPatch("{id:guid}/status")]
        [Authorize(Roles = SystemRoles.StoreFulfillmentPosRoles)]
        [RequireFeaturePermission("Store.OrdersPos", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> UpdateOrderStatus(Guid id, [FromBody] UpdateStoreOrderStatusDto dto)
        {
            var order = await _db.BcpProductOrders.FirstOrDefaultAsync(o => o.Id == id);
            if (order == null) return NotFound(ApiResponse<object>.FailureResponse("Order not found."));

            if (!Enum.TryParse<ProductOrderStatus>(dto.OrderStatus, true, out var nextStatus))
                return BadRequest(ApiResponse<object>.FailureResponse("Invalid order status."));

            order.OrderStatus = nextStatus;
            if (nextStatus == ProductOrderStatus.Completed && order.FulfilledAtUtc == null)
            {
                order.FulfilledAtUtc = DateTime.UtcNow;
            }
            if (dto.MarkPaid && order.PaymentStatus != PaymentStatus.Success)
            {
                order.PaymentStatus = PaymentStatus.Success;
                order.PaidAtUtc = DateTime.UtcNow;
            }
            if (!string.IsNullOrWhiteSpace(dto.AdminNotes))
            {
                order.AdminNotes = dto.AdminNotes.Trim();
            }

            await _db.SaveChangesAsync();

            await BroadcastStoreEventAsync("StoreOrderStatusUpdated", new
            {
                order.Id,
                order.OrderNumber,
                orderStatus = order.OrderStatus.ToString(),
                paymentStatus = order.PaymentStatus.ToString()
            });

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                order.Id,
                orderStatus = order.OrderStatus.ToString(),
                paymentStatus = order.PaymentStatus.ToString()
            }, "Order status updated."));
        }

        /// <summary>
        /// Processes a full or partial refund record and optionally restores item inventory.
        /// </summary>
        [HttpPost("{id:guid}/refund")]
        [Authorize(Roles = SystemRoles.StoreMutateRoles)]
        [RequireFeaturePermission("Store.Refunds", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> RefundOrder(Guid id, [FromBody] RefundStoreOrderDto dto)
        {
            var refundWindowDays = await _db.BcpTenantDeliverySettings.AsNoTracking()
                .Select(d => (int?)d.RefundWindowDays)
                .FirstOrDefaultAsync();
            if (refundWindowDays.HasValue && refundWindowDays.Value <= 0)
            {
                return BadRequest(ApiResponse<object>.FailureResponse(
                    "Refunds are currently disabled for this store. Enable refunds in Store Settings → Tax & Refunds to issue refunds.",
                    errorCode: "ERR-REFUNDS-DISABLED"));
            }

            var order = await _db.BcpProductOrders
                .Include(o => o.Items)
                .FirstOrDefaultAsync(o => o.Id == id);
            if (order == null) return NotFound(ApiResponse<object>.FailureResponse("Order not found."));

            var refundAmount = dto.Amount.HasValue && dto.Amount.Value > 0
                ? Math.Min(dto.Amount.Value, order.TotalAmount)
                : order.TotalAmount;

            order.RefundedAmount = Math.Min(order.TotalAmount, order.RefundedAmount + refundAmount);
            order.RefundReason = dto.Reason?.Trim();
            order.RefundedAtUtc = DateTime.UtcNow;
            order.OrderStatus = ProductOrderStatus.Refunded;

            if (dto.RestockItems)
            {
                var productIds = order.Items.Select(i => i.BcpProductId).Distinct().ToList();
                var products = await _db.BcpProducts.Where(p => productIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id);
                foreach (var item in order.Items)
                {
                    if (products.TryGetValue(item.BcpProductId, out var prod) && prod.TrackInventory)
                    {
                        prod.StockQuantity += item.Quantity;
                    }
                }
            }

            await _db.SaveChangesAsync();
            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                order.Id,
                order.OrderNumber,
                order.RefundedAmount,
                order.RefundedAtUtc
            }, "Refund recorded successfully."));
        }

        /// <summary>
        /// Retrieves the isolated Store Customer directory combining registered Customer profiles and guest buyers grouped by email.
        /// </summary>
        [HttpGet("customers")]
        [RequireFeaturePermission("Store.Customers", BcpActionRole.ReadOnly)]
        public async Task<IActionResult> GetStoreCustomers([FromQuery] string? search = null)
        {
            var (currCode, currSymbol) = await GetTenantCurrencyAsync();

            var registeredCustomers = await _db.Users
                .AsNoTracking()
                .Where(u => u.UserType == BcpUserType.Customer)
                .Select(u => new
                {
                    u.Id,
                    name = u.FullName,
                    email = u.Email ?? "",
                    phone = u.PhoneNumber ?? "",
                    registered = true,
                    createdAt = u.JoinDate ?? DateTime.UtcNow
                })
                .ToListAsync();

            var orderGroups = await _db.BcpProductOrders
                .AsNoTracking()
                .Where(o => o.CustomerEmail != "walkin@counter.local")
                .GroupBy(o => o.CustomerEmail.ToLower())
                .Select(g => new
                {
                    email = g.Key,
                    name = g.OrderByDescending(x => x.CreatedAtUtc).Select(x => x.CustomerName).FirstOrDefault() ?? "Customer",
                    phone = g.OrderByDescending(x => x.CreatedAtUtc).Select(x => x.CustomerPhone).FirstOrDefault() ?? "",
                    postalCode = g.OrderByDescending(x => x.CreatedAtUtc).Select(x => x.ShippingPostalCode).FirstOrDefault() ?? "",
                    orderCount = g.Count(),
                    totalSpent = g.Where(x => x.PaymentStatus == PaymentStatus.Success).Sum(x => (decimal?)x.TotalAmount) ?? 0m,
                    lastOrderUtc = g.Max(x => x.CreatedAtUtc)
                })
                .ToListAsync();

            var map = new Dictionary<string, dynamic>(StringComparer.OrdinalIgnoreCase);
            foreach (var r in registeredCustomers)
            {
                if (string.IsNullOrWhiteSpace(r.email)) continue;
                map[r.email] = new
                {
                    userId = r.Id,
                    r.name,
                    r.email,
                    r.phone,
                    postalCode = "",
                    isRegistered = true,
                    orderCount = 0,
                    totalSpent = 0m,
                    lastOrderUtc = (DateTime?)r.createdAt
                };
            }

            foreach (var og in orderGroups)
            {
                if (map.TryGetValue(og.email, out var existing))
                {
                    map[og.email] = new
                    {
                        userId = (string?)existing.userId,
                        name = string.IsNullOrWhiteSpace((string)existing.name) ? og.name : (string)existing.name,
                        og.email,
                        phone = string.IsNullOrWhiteSpace((string)existing.phone) ? og.phone : (string)existing.phone,
                        og.postalCode,
                        isRegistered = true,
                        og.orderCount,
                        og.totalSpent,
                        lastOrderUtc = (DateTime?)og.lastOrderUtc
                    };
                }
                else
                {
                    map[og.email] = new
                    {
                        userId = (string?)null,
                        og.name,
                        og.email,
                        og.phone,
                        og.postalCode,
                        isRegistered = false,
                        og.orderCount,
                        og.totalSpent,
                        lastOrderUtc = (DateTime?)og.lastOrderUtc
                    };
                }
            }

            var list = map.Values.AsEnumerable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLowerInvariant();
                list = list.Where(c =>
                    ((string)c.name).ToLowerInvariant().Contains(q) ||
                    ((string)c.email).ToLowerInvariant().Contains(q) ||
                    ((string)c.phone).ToLowerInvariant().Contains(q));
            }

            var sorted = list.OrderByDescending(c => (DateTime?)c.lastOrderUtc ?? DateTime.MinValue).ToList();
            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                currencyCode = currCode,
                currencySymbol = currSymbol,
                totalCount = sorted.Count,
                customers = sorted
            }, "Store customers retrieved."));
        }
    }

    /// <summary>Request DTO for Walk-In Counter POS sale.</summary>
    public class CreatePosSaleDto
    {
        public string? CustomerName { get; set; }
        public string? CustomerEmail { get; set; }
        public string? CustomerPhone { get; set; }
        public string PaymentProvider { get; set; } = "CashAtCounter";
        public decimal DiscountAmount { get; set; }
        public decimal? CashTendered { get; set; }
        public string? Notes { get; set; }
        public List<PosSaleItemDto> Items { get; set; } = new();
    }

    /// <summary>Single product line in a Counter POS sale.</summary>
    public class PosSaleItemDto
    {
        public Guid ProductId { get; set; }
        public int Quantity { get; set; } = 1;
    }

    /// <summary>Request DTO for updating Store order lifecycle status.</summary>
    public class UpdateStoreOrderStatusDto
    {
        public string OrderStatus { get; set; } = "Processing";
        public bool MarkPaid { get; set; }
        public string? AdminNotes { get; set; }
    }

    /// <summary>Request DTO for issuing a Store refund.</summary>
    public class RefundStoreOrderDto
    {
        public decimal? Amount { get; set; }
        public string? Reason { get; set; }
        public bool RestockItems { get; set; } = false;
    }
}
