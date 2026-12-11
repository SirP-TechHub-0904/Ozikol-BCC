using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Ozikol_BCC.Api.Authorization;
using Ozikol_BCC.Api.Attributes;
using Ozikol_BCC.Api.Models;
using Ozikol_BCC.Api.Services;
using Ozikol_BCC.Application.Hubs;
using Ozikol_BCC.Application.Interfaces.Services;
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
        private readonly IOneSignalPushDispatcher? _pushDispatcher;
        private readonly ICentralNotificationDispatcher? _notificationDispatcher;
        private readonly ThirdPartyCourierService? _courierService;

        /// <summary>
        /// Initializes a new instance of the <see cref="StoreOrdersApiController"/> class.
        /// </summary>
        public StoreOrdersApiController(
            DashboardDbContext db,
            IHubContext<NotificationHub>? hub = null,
            ITenantProvider? tenantProvider = null,
            IOneSignalPushDispatcher? pushDispatcher = null,
            ICentralNotificationDispatcher? notificationDispatcher = null,
            ThirdPartyCourierService? courierService = null)
        {
            _db = db;
            _hub = hub;
            _tenantProvider = tenantProvider;
            _pushDispatcher = pushDispatcher;
            _notificationDispatcher = notificationDispatcher;
            _courierService = courierService;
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
        [RequireFeaturePermission("Store.Orders", BcpActionRole.ReadOnly)]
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
                o.ExternalCourierJobId,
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
        [RequireFeaturePermission("Store.Pos", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> CreateCounterPosSale([FromBody] CreatePosSaleDto dto)
        {
            await StoreSchemaInitializer.EnsurePhase3SchemaAsync(_db);
            await EnsurePosSessionSchemaAsync();
            if (dto == null || dto.Items == null || dto.Items.Count == 0)
                return BadRequest(ApiResponse<object>.FailureResponse("At least one product item is required."));

            var (cashierUserId, cashierFullName, _) = await ResolveCurrentCashierAsync();
            var activeSession = await GetOrCreateOpenPosSessionAsync(cashierUserId, cashierFullName, dto.PosSessionId);

            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            var (allowPctDisc, allowCashDisc, allowPriceOvr, enableRestaurantMode) = await ReadPosControlFlagsAsync();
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

                if (reqItem.UnitPriceOverride.HasValue && reqItem.UnitPriceOverride.Value != product.Price && !allowPriceOvr)
                    return StatusCode(403, ApiResponse<object>.FailureResponse("POS Price Override is disabled in Store Settings."));

                if (reqItem.DiscountPercent > 0m && !allowPctDisc)
                    return StatusCode(403, ApiResponse<object>.FailureResponse("POS Percentage Discount is disabled in Store Settings."));

                decimal effectiveUnit = reqItem.UnitPriceOverride.HasValue && allowPriceOvr
                    ? Math.Max(0m, Math.Round(reqItem.UnitPriceOverride.Value, 2))
                    : product.Price;
                decimal pctDisc = allowPctDisc ? Math.Clamp(reqItem.DiscountPercent, 0m, 100m) : 0m;
                decimal rawLine = effectiveUnit * reqItem.Quantity;
                var lineTotal = Math.Round(rawLine * (1m - (pctDisc / 100m)), 2);
                subtotal += lineTotal;

                if (product.TrackInventory)
                {
                    product.StockQuantity = Math.Max(0, product.StockQuantity - reqItem.Quantity);
                }

                orderItems.Add(new BcpProductOrderItem
                {
                    BcpProductId = product.Id,
                    ProductTitle = pctDisc > 0 ? $"{product.Title} ({pctDisc:0.##}% off)" : product.Title,
                    ProductType = product.Type,
                    Quantity = reqItem.Quantity,
                    UnitPrice = effectiveUnit,
                    UnitCostPrice = product.CostPrice,
                    TotalPrice = lineTotal
                });
            }

            if (orderItems.Count == 0)
                return BadRequest(ApiResponse<object>.FailureResponse("Order contains no valid items."));

            if (dto.DiscountAmount > 0m && !allowCashDisc)
                return StatusCode(403, ApiResponse<object>.FailureResponse("POS Cash Discount is disabled in Store Settings."));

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

            var discount = allowCashDisc ? Math.Clamp(dto.DiscountAmount, 0m, subtotal) : 0m;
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

            string? matchedCustomerUserId = null;
            string? cleanEmail = string.IsNullOrWhiteSpace(dto.CustomerEmail) ? null : dto.CustomerEmail.Trim().ToLowerInvariant();
            if (!string.IsNullOrWhiteSpace(cleanEmail))
            {
                matchedCustomerUserId = await _db.Users.AsNoTracking()
                    .Where(u => u.Email != null && u.Email.ToLower() == cleanEmail)
                    .Select(u => u.Id)
                    .FirstOrDefaultAsync();
            }

            var existingShortNumbers = await _db.BcpProductOrders.AsNoTracking()
                .Where(o => o.OrderChannel == "CounterPOS" && o.OrderNumber.StartsWith("POS-") && o.OrderNumber.Length <= 10)
                .Select(o => o.OrderNumber)
                .ToListAsync();
            int maxSeq = 0;
            foreach (var num in existingShortNumbers)
            {
                if (num.Length > 4 && int.TryParse(num.Substring(4), out var n) && n > maxSeq)
                    maxSeq = n;
            }
            string nextOrderNumber = $"POS-{(maxSeq + 1):00000}";

            var todayPosCount = await _db.BcpProductOrders.AsNoTracking()
                .CountAsync(o => o.OrderChannel == "CounterPOS" && o.CreatedAtUtc >= DateTime.UtcNow.Date);
            string pickupCode = $"{(todayPosCount + 1):000}";
            string txReference = $"TXN-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(1000, 9999)}";

            var order = new BcpProductOrder
            {
                OrderNumber = nextOrderNumber,
                OrderChannel = "CounterPOS",
                FulfillmentType = "ClickAndCollect",
                PickupCode = pickupCode,
                PaymentReference = txReference,
                PosSessionId = activeSession.Id,
                CashierUserId = cashierUserId,
                CashierName = cashierFullName,
                CustomerUserId = matchedCustomerUserId,
                CustomerName = string.IsNullOrWhiteSpace(dto.CustomerName) ? "Walk-In Customer" : dto.CustomerName.Trim(),
                CustomerEmail = cleanEmail ?? "walkin@counter.local",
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
                OrderStatus = (enableRestaurantMode && dto.SendToKitchen) ? ProductOrderStatus.Processing : ProductOrderStatus.Completed,
                CourierStatus = (enableRestaurantMode && dto.SendToKitchen) ? "KitchenToCook" : null,
                PaidAtUtc = DateTime.UtcNow,
                FulfilledAtUtc = (enableRestaurantMode && dto.SendToKitchen) ? null : DateTime.UtcNow,
                CreatedAtUtc = DateTime.UtcNow,
                Items = orderItems
            };

            _db.BcpProductOrders.Add(order);
            activeSession.TotalOrders += 1;
            if (string.Equals(paymentProvider, "CashAtCounter", StringComparison.OrdinalIgnoreCase))
                activeSession.CashTotal += total;
            else if (string.Equals(paymentProvider, "CardAtCounter", StringComparison.OrdinalIgnoreCase))
                activeSession.CardTotal += total;
            else if (string.Equals(paymentProvider, "BankTransfer", StringComparison.OrdinalIgnoreCase))
                activeSession.TransferTotal += total;
            activeSession.GrandTotal += total;
            foreach (var item in orderItems)
            {
                if (products.TryGetValue(item.BcpProductId, out var prod))
                {
                    _db.BcpInventoryMovements.Add(new BcpInventoryMovement
                    {
                        BcpProductId = prod.Id,
                        ProductTitle = prod.Title,
                        MovementType = "PosSale",
                        QuantityDelta = -item.Quantity,
                        StockAfter = prod.StockQuantity,
                        UnitCostPrice = item.UnitCostPrice,
                        TotalCost = item.UnitCostPrice * item.Quantity,
                        ReferenceOrderId = order.Id,
                        ReferenceOrderNumber = order.OrderNumber,
                        Notes = "Counter POS Sale",
                        RecordedBy = User?.FindFirstValue(ClaimTypes.Email) ?? User?.Identity?.Name ?? "POS Staff",
                        CreatedAtUtc = DateTime.UtcNow
                    });
                    if (prod.TrackInventory && prod.StockQuantity <= 5)
                    {
                        await NotifyStoreAdminsAsync(
                            $"Low Stock Alert — {prod.Title}",
                            $"Only {prod.StockQuantity} unit(s) remaining after POS sale #{order.OrderNumber}.",
                            "/store/console/products",
                            "inventory_2",
                            NotificationSeverity.Failed,
                            includeEmail: true);
                    }
                }
            }
            await _db.SaveChangesAsync();

            if (enableRestaurantMode && dto.SendToKitchen)
            {
                await DispatchKitchenStageNotificationsAsync(order, "ToCook", orderItems.Sum(i => i.Quantity));
            }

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
                kitchenStage = (enableRestaurantMode && dto.SendToKitchen) ? "ToCook" : "Completed",
                currencyCode = currCode,
                currencySymbol = currSymbol
            }, (enableRestaurantMode && dto.SendToKitchen) ? "Order paid and sent to Kitchen." : "Counter POS sale completed."));
        }

        /// <summary>
        /// Updates the fulfillment lifecycle status of a Store order and broadcasts live progress.
        /// </summary>
        [HttpPatch("{id:guid}/status")]
        [Authorize(Roles = SystemRoles.StoreFulfillmentPosRoles)]
        [RequireFeaturePermission("Store.Orders", BcpActionRole.FeatureEditor)]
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

            if (_courierService != null && nextStatus == ProductOrderStatus.Processing &&
                string.IsNullOrWhiteSpace(order.ExternalCourierJobId) &&
                (string.Equals(order.CourierProvider, "Stuart", StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(order.CourierProvider, "Gophr", StringComparison.OrdinalIgnoreCase)))
            {
                try
                {
                    var delCfg = await _db.BcpTenantDeliverySettings.AsNoTracking().FirstOrDefaultAsync();
                    if (delCfg != null && delCfg.EnableThirdPartyDelivery && delCfg.AutoDispatchCourier)
                    {
                        var dispatchRes = await _courierService.DispatchJobAsync(delCfg, order);
                        if (dispatchRes.Success)
                        {
                            order.ExternalCourierJobId = dispatchRes.ExternalJobId;
                            order.CourierTrackingUrl = dispatchRes.TrackingUrl ?? order.CourierTrackingUrl;
                            order.TrackingNumber = dispatchRes.TrackingUrl ?? order.TrackingNumber;
                            order.CourierName = dispatchRes.Provider;
                            order.CourierStatus = "Dispatched";
                            await _db.SaveChangesAsync();
                        }
                    }
                }
                catch { }
            }

            if (nextStatus is ProductOrderStatus.Processing or ProductOrderStatus.Completed or ProductOrderStatus.Cancelled)
            {
                string statusTitle = nextStatus switch
                {
                    ProductOrderStatus.Processing => $"Order #{order.OrderNumber} is Being Prepared",
                    ProductOrderStatus.Completed => $"Order #{order.OrderNumber} Completed",
                    ProductOrderStatus.Cancelled => $"Order #{order.OrderNumber} Cancelled",
                    _ => $"Order #{order.OrderNumber} Updated"
                };
                string statusMsg = nextStatus == ProductOrderStatus.Completed
                    ? $"Your order #{order.OrderNumber} has been completed. Thank you for shopping with us!"
                    : (nextStatus == ProductOrderStatus.Cancelled
                        ? $"Your order #{order.OrderNumber} has been cancelled."
                        : $"Your order #{order.OrderNumber} is now in progress ({order.FulfillmentType}).");
                await NotifyCustomerOrderAsync(order, statusTitle, statusMsg, nextStatus == ProductOrderStatus.Cancelled ? NotificationSeverity.Failed : NotificationSeverity.Success);
            }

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
                paymentStatus = order.PaymentStatus.ToString(),
                order.CourierProvider,
                order.ExternalCourierJobId,
                order.TrackingNumber
            }, "Order status updated."));
        }

        /// <summary>
        /// Manually dispatches a third-party courier job (Stuart or Gophr) for a delivery order.
        /// </summary>
        [HttpPost("{id:guid}/dispatch-courier")]
        [Authorize(Roles = SystemRoles.StoreFulfillmentPosRoles)]
        [RequireFeaturePermission("Store.Orders", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> DispatchCourierJob(Guid id, [FromQuery] string? overrideProvider = null)
        {
            if (_courierService == null)
                return BadRequest(ApiResponse<object>.FailureResponse("Third-party courier service is not registered."));

            var order = await _db.BcpProductOrders.FirstOrDefaultAsync(o => o.Id == id);
            if (order == null) return NotFound(ApiResponse<object>.FailureResponse("Order not found."));

            if (!string.IsNullOrWhiteSpace(overrideProvider))
                order.CourierProvider = overrideProvider.Trim();

            var delCfg = await _db.BcpTenantDeliverySettings.AsNoTracking().FirstOrDefaultAsync();
            if (delCfg == null || !delCfg.EnableThirdPartyDelivery)
                return BadRequest(ApiResponse<object>.FailureResponse("Third-party courier delivery is not enabled in Store Settings."));

            var dispatchRes = await _courierService.DispatchJobAsync(delCfg, order);
            if (!dispatchRes.Success)
                return BadRequest(ApiResponse<object>.FailureResponse(dispatchRes.ErrorMessage ?? "Courier dispatch failed."));

            order.ExternalCourierJobId = dispatchRes.ExternalJobId;
            order.CourierTrackingUrl = dispatchRes.TrackingUrl ?? order.CourierTrackingUrl;
            order.TrackingNumber = dispatchRes.TrackingUrl ?? order.TrackingNumber;
            order.CourierName = dispatchRes.Provider;
            order.CourierStatus = "Dispatched";
            await _db.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                order.Id,
                order.CourierProvider,
                order.ExternalCourierJobId,
                order.CourierTrackingUrl,
                order.CourierStatus,
                order.TrackingNumber
            }, $"Dispatched via {dispatchRes.Provider}."));
        }

        /// <summary>
        /// Syncs live courier status from Stuart or Gophr for a dispatched delivery order.
        /// </summary>
        [HttpPost("{id:guid}/sync-courier")]
        [Authorize(Roles = SystemRoles.StoreFulfillmentPosRoles)]
        [RequireFeaturePermission("Store.Orders", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> SyncCourierStatus(Guid id)
        {
            if (_courierService == null)
                return BadRequest(ApiResponse<object>.FailureResponse("Third-party courier service is not registered."));

            var order = await _db.BcpProductOrders.FirstOrDefaultAsync(o => o.Id == id);
            if (order == null) return NotFound(ApiResponse<object>.FailureResponse("Order not found."));
            if (string.IsNullOrWhiteSpace(order.ExternalCourierJobId) || string.IsNullOrWhiteSpace(order.CourierProvider))
                return BadRequest(ApiResponse<object>.FailureResponse("Order has not been dispatched to a third-party courier yet."));

            var delCfg = await _db.BcpTenantDeliverySettings.AsNoTracking().FirstOrDefaultAsync();
            if (delCfg == null)
                return BadRequest(ApiResponse<object>.FailureResponse("Store delivery settings are not configured."));

            var statusRes = await _courierService.GetJobStatusAsync(delCfg, order.CourierProvider, order.ExternalCourierJobId);
            if (!statusRes.Success)
                return BadRequest(ApiResponse<object>.FailureResponse(statusRes.ErrorMessage ?? "Unable to sync courier status."));

            var previousCourierStatus = order.CourierStatus;
            order.CourierStatus = statusRes.NormalizedStatus;
            if (!string.IsNullOrWhiteSpace(statusRes.TrackingUrl))
            {
                order.CourierTrackingUrl = statusRes.TrackingUrl;
                order.TrackingNumber = statusRes.TrackingUrl;
            }
            if (!string.IsNullOrWhiteSpace(statusRes.CourierName))
                order.CourierName = statusRes.CourierName;

            if (statusRes.NormalizedStatus == "Delivered" && order.OrderStatus != ProductOrderStatus.Completed)
            {
                order.OrderStatus = ProductOrderStatus.Completed;
                order.FulfilledAtUtc ??= DateTime.UtcNow;
            }

            await _db.SaveChangesAsync();

            if (!string.Equals(previousCourierStatus, order.CourierStatus, StringComparison.OrdinalIgnoreCase))
            {
                if (order.CourierStatus == "Out for Delivery")
                {
                    await NotifyCustomerOrderAsync(
                        order,
                        $"Order #{order.OrderNumber} is Out for Delivery",
                        $"Your {order.CourierProvider} rider has picked up order #{order.OrderNumber} and is on the way!{(string.IsNullOrWhiteSpace(order.CourierTrackingUrl) ? "" : " Track live: " + order.CourierTrackingUrl)}",
                        NotificationSeverity.Success);
                }
                else if (order.CourierStatus == "Delivered")
                {
                    await NotifyCustomerOrderAsync(
                        order,
                        $"Order #{order.OrderNumber} Delivered",
                        $"Your order #{order.OrderNumber} has been delivered. Thank you for shopping with us!",
                        NotificationSeverity.Success);
                }
            }

            await BroadcastStoreEventAsync("StoreOrderStatusUpdated", new
            {
                order.Id,
                order.OrderNumber,
                orderStatus = order.OrderStatus.ToString(),
                paymentStatus = order.PaymentStatus.ToString(),
                order.CourierStatus,
                order.CourierTrackingUrl
            });

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                order.Id,
                order.CourierProvider,
                order.CourierStatus,
                order.CourierTrackingUrl,
                order.CourierName,
                orderStatus = order.OrderStatus.ToString()
            }, $"Courier status synced: {order.CourierStatus}."));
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
                await StoreSchemaInitializer.EnsurePhase3SchemaAsync(_db);
                var productIds = order.Items.Select(i => i.BcpProductId).Distinct().ToList();
                var products = await _db.BcpProducts.Where(p => productIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id);
                foreach (var item in order.Items)
                {
                    if (products.TryGetValue(item.BcpProductId, out var prod) && prod.TrackInventory)
                    {
                        prod.StockQuantity += item.Quantity;
                        _db.BcpInventoryMovements.Add(new BcpInventoryMovement
                        {
                            BcpProductId = prod.Id,
                            ProductTitle = prod.Title,
                            MovementType = "RefundRestock",
                            QuantityDelta = item.Quantity,
                            StockAfter = prod.StockQuantity,
                            UnitCostPrice = item.UnitCostPrice > 0 ? item.UnitCostPrice : prod.CostPrice,
                            TotalCost = (item.UnitCostPrice > 0 ? item.UnitCostPrice : prod.CostPrice) * item.Quantity,
                            ReferenceOrderId = order.Id,
                            ReferenceOrderNumber = order.OrderNumber,
                            Notes = string.IsNullOrWhiteSpace(dto.Reason) ? "Order refund restock" : dto.Reason.Trim(),
                            RecordedBy = User?.FindFirstValue(ClaimTypes.Email) ?? User?.Identity?.Name ?? "Admin",
                            CreatedAtUtc = DateTime.UtcNow
                        });
                    }
                }
            }

            await _db.SaveChangesAsync();

            await NotifyCustomerOrderAsync(
                order,
                $"Refund Issued — Order #{order.OrderNumber}",
                $"A refund of {refundAmount:N2} {order.Currency} has been processed for order #{order.OrderNumber}.",
                NotificationSeverity.Update);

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

        /// <summary>
        /// Retrieves active kitchen orders for the Restaurant Kitchen Display Board (To Cook, Ready, Completed).
        /// </summary>
        [HttpGet("kitchen")]
        [RequireFeaturePermission("Store.Kitchen", BcpActionRole.ReadOnly)]
        public async Task<IActionResult> GetKitchenOrders([FromQuery] string? stage = null)
        {
            var todayStart = DateTime.UtcNow.Date.AddDays(-1);
            var orders = await _db.BcpProductOrders
                .AsNoTracking()
                .Include(o => o.Items)
                .Where(o => o.CreatedAtUtc >= todayStart
                    && o.OrderStatus != ProductOrderStatus.Cancelled
                    && o.OrderStatus != ProductOrderStatus.Refunded
                    && (o.CourierStatus == "KitchenToCook" || o.CourierStatus == "KitchenReady" || o.CourierStatus == "KitchenCompleted"))
                .OrderByDescending(o => o.CreatedAtUtc)
                .Take(100)
                .ToListAsync();

            var mapped = orders.Select(o =>
            {
                string kStage = (o.OrderStatus == ProductOrderStatus.Completed || string.Equals(o.CourierStatus, "KitchenCompleted", StringComparison.OrdinalIgnoreCase)) ? "Completed"
                    : (string.Equals(o.CourierStatus, "KitchenReady", StringComparison.OrdinalIgnoreCase) ? "Ready" : "ToCook");
                return new
                {
                    o.Id,
                    o.OrderNumber,
                    o.PickupCode,
                    o.CustomerName,
                    o.OrderChannel,
                    o.CustomerOrderNotes,
                    o.CreatedAtUtc,
                    kitchenStage = kStage,
                    items = o.Items.Select(i => new { i.ProductTitle, i.Quantity })
                };
            }).ToList();

            var filtered = string.IsNullOrWhiteSpace(stage) || stage == "All"
                ? mapped
                : mapped.Where(m => string.Equals(m.kitchenStage, stage, StringComparison.OrdinalIgnoreCase)).ToList();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                items = filtered,
                counts = new
                {
                    all = mapped.Count,
                    toCook = mapped.Count(m => m.kitchenStage == "ToCook"),
                    ready = mapped.Count(m => m.kitchenStage == "Ready"),
                    completed = mapped.Count(m => m.kitchenStage == "Completed")
                }
            }));
        }

        /// <summary>
        /// Updates an order's Kitchen Display stage (ToCook, Ready, or Completed) and broadcasts real-time
        /// notifications to Counter POS and Live Orders when Kitchen marks an order Ready ("Kitchen Done").
        /// </summary>
        [HttpPatch("kitchen/{id:guid}/stage")]
        public async Task<IActionResult> UpdateKitchenStage(Guid id, [FromBody] UpdateKitchenStageDto dto)
        {
            if (!RequireFeaturePermissionAttribute.HasPermission(User, "Store.Kitchen", BcpActionRole.FeatureEditor)
                && !RequireFeaturePermissionAttribute.HasPermission(User, "Store.Orders", BcpActionRole.FeatureEditor)
                && !RequireFeaturePermissionAttribute.HasPermission(User, "Store.Pos", BcpActionRole.FeatureEditor))
            {
                return StatusCode(403, ApiResponse<object>.FailureResponse("Missing permission to update kitchen stage."));
            }

            var order = await _db.BcpProductOrders.Include(o => o.Items).FirstOrDefaultAsync(o => o.Id == id);
            if (order == null) return NotFound(ApiResponse<object>.FailureResponse("Order not found."));

            var target = (dto?.Stage ?? "Ready").Trim();
            string normalizedStage;
            if (string.Equals(target, "Ready", StringComparison.OrdinalIgnoreCase))
            {
                order.OrderStatus = ProductOrderStatus.Processing;
                order.CourierStatus = "KitchenReady";
                normalizedStage = "Ready";
            }
            else if (string.Equals(target, "Completed", StringComparison.OrdinalIgnoreCase))
            {
                order.OrderStatus = ProductOrderStatus.Completed;
                order.CourierStatus = "KitchenCompleted";
                order.FulfilledAtUtc ??= DateTime.UtcNow;
                normalizedStage = "Completed";
            }
            else
            {
                order.OrderStatus = ProductOrderStatus.Processing;
                order.CourierStatus = "KitchenToCook";
                normalizedStage = "ToCook";
            }
            await _db.SaveChangesAsync();

            await DispatchKitchenStageNotificationsAsync(order, normalizedStage, order.Items.Sum(i => i.Quantity));

            await BroadcastStoreEventAsync("StoreOrderUpdated", new
            {
                order.Id,
                order.OrderNumber,
                order.PickupCode,
                order.OrderChannel,
                order.CashierUserId,
                kitchenStage = normalizedStage,
                orderStatus = order.OrderStatus.ToString()
            });

            return Ok(ApiResponse<object>.SuccessResponse(new { order.Id, stage = normalizedStage }, $"Order marked {normalizedStage}."));
        }

        private async Task DispatchKitchenStageNotificationsAsync(BcpProductOrder order, string stage, int itemCount)
        {
            try
            {
                var recipients = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                string title;
                string message;
                string actionUrl;
                string icon;

                if (stage == "ToCook")
                {
                    var kitchenUsers = await _db.BcpUserFeatureRoles.AsNoTracking()
                        .Where(r => r.IsActive && r.FeatureAreaKey == "Store.Kitchen")
                        .Select(r => r.ProfileId)
                        .ToListAsync();
                    foreach (var uid in kitchenUsers) recipients.Add(uid);

                    title = $"New Kitchen Order — #{order.OrderNumber}";
                    message = $"Pickup #{order.PickupCode} • {itemCount} item(s) to cook.";
                    actionUrl = "/store/console/kitchen";
                    icon = "skillet";
                }
                else if (stage == "Ready")
                {
                    // Notify ONLY the cashier who processed the order (fallback to Store.Orders only if no cashier)
                    if (!string.IsNullOrWhiteSpace(order.CashierUserId))
                    {
                        recipients.Add(order.CashierUserId);
                    }
                    else
                    {
                        var orderStaff = await _db.BcpUserFeatureRoles.AsNoTracking()
                            .Where(r => r.IsActive && r.FeatureAreaKey == "Store.Orders")
                            .Select(r => r.ProfileId)
                            .ToListAsync();
                        foreach (var uid in orderStaff) recipients.Add(uid);
                    }
                    if (!string.IsNullOrWhiteSpace(order.CustomerUserId)) recipients.Add(order.CustomerUserId);

                    title = $"Kitchen Done — #{order.OrderNumber}";
                    message = $"Order #{order.OrderNumber} is ready for pickup or serving.";
                    actionUrl = order.OrderChannel == "CounterPOS" ? "/store/console/pos" : "/store/console/orders";
                    icon = "check_circle";

                    await NotifyCustomerOrderAsync(order, title, message, NotificationSeverity.Success);
                }
                else
                {
                    // Notify ONLY the cashier who processed the order (fallback to Store.Orders if online) + kitchen
                    if (!string.IsNullOrWhiteSpace(order.CashierUserId))
                    {
                        recipients.Add(order.CashierUserId);
                    }
                    else
                    {
                        var orderStaff = await _db.BcpUserFeatureRoles.AsNoTracking()
                            .Where(r => r.IsActive && r.FeatureAreaKey == "Store.Orders")
                            .Select(r => r.ProfileId)
                            .ToListAsync();
                        foreach (var uid in orderStaff) recipients.Add(uid);
                    }
                    var kitchenUsers = await _db.BcpUserFeatureRoles.AsNoTracking()
                        .Where(r => r.IsActive && r.FeatureAreaKey == "Store.Kitchen")
                        .Select(r => r.ProfileId)
                        .ToListAsync();
                    foreach (var uid in kitchenUsers) recipients.Add(uid);
                    if (!string.IsNullOrWhiteSpace(order.CustomerUserId)) recipients.Add(order.CustomerUserId);

                    title = $"Order Completed — #{order.OrderNumber}";
                    message = $"Order #{order.OrderNumber} has been completed and handed over.";
                    actionUrl = order.OrderChannel == "CounterPOS" ? "/store/console/pos" : "/store/console/orders";
                    icon = "task_alt";

                    await NotifyCustomerOrderAsync(order, title, message, NotificationSeverity.Success);
                }

                // Always include global admins if no specific sub-role user was found
                if (recipients.Count == 0)
                {
                    var adminRoleIds = await _db.Roles.AsNoTracking()
                        .Where(r => r.Name == SystemRoles.SuperAdmin || r.Name == SystemRoles.Admin)
                        .Select(r => r.Id)
                        .ToListAsync();
                    var adminUsers = await _db.UserRoles.AsNoTracking()
                        .Where(ur => adminRoleIds.Contains(ur.RoleId))
                        .Select(ur => ur.UserId)
                        .ToListAsync();
                    foreach (var uid in adminUsers) recipients.Add(uid);
                }

                var recipientList = recipients.Where(id => !string.IsNullOrWhiteSpace(id)).Distinct().ToList();
                foreach (var uid in recipientList)
                {
                    _db.BcpNotifications.Add(new BcpNotification
                    {
                        UserId = uid,
                        IsBroadcast = false,
                        Title = title,
                        Message = message,
                        Module = "StoreKitchen",
                        Icon = icon,
                        ActionUrl = actionUrl,
                        IsRead = false,
                        CreatedAt = DateTime.UtcNow
                    });
                }
                if (recipientList.Count > 0)
                {
                    await _db.SaveChangesAsync();
                }

                if (_pushDispatcher != null && recipientList.Count > 0)
                {
                    var tenantKey = _tenantProvider?.CurrentTenant;
                    await _pushDispatcher.SendPushNotificationAsync(
                        title,
                        message,
                        actionUrl,
                        recipientList,
                        tenantKey,
                        new Dictionary<string, string>
                        {
                            ["module"] = "StoreKitchen",
                            ["orderId"] = order.Id.ToString(),
                            ["orderNumber"] = order.OrderNumber,
                            ["stage"] = stage
                        });
                }
            }
            catch
            {
                // Never block POS/KDS stage transitions if push delivery fails
            }
        }

        private async Task NotifyCustomerOrderAsync(BcpProductOrder order, string title, string message, NotificationSeverity severity)
        {
            if (_notificationDispatcher == null) return;
            bool hasEmail = !string.IsNullOrWhiteSpace(order.CustomerEmail) && !string.Equals(order.CustomerEmail, "walkin@counter.local", StringComparison.OrdinalIgnoreCase);
            bool hasPhone = !string.IsNullOrWhiteSpace(order.CustomerPhone);
            bool hasUser = !string.IsNullOrWhiteSpace(order.CustomerUserId);
            if (!hasEmail && !hasPhone && !hasUser) return;

            try
            {
                var channels = NotificationChannels.None;
                if (hasEmail) channels |= NotificationChannels.Email;
                if (hasPhone) channels |= NotificationChannels.Sms | NotificationChannels.WhatsApp;
                if (hasUser) channels |= NotificationChannels.InApp | NotificationChannels.Push;

                await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                {
                    TargetType = NotificationDispatchTarget.SingleUser,
                    TargetUserId = order.CustomerUserId,
                    RecipientEmail = hasEmail ? order.CustomerEmail : null,
                    RecipientName = order.CustomerName,
                    TenantKey = _tenantProvider?.CurrentTenant,
                    Title = title,
                    Message = message,
                    EmailSubject = title,
                    SmsMessage = message.Length > 155 ? message.Substring(0, 152) + "..." : message,
                    WhatsAppMessage = $"*{title}*\n{message}",
                    ActionUrl = "/store",
                    Module = "Commerce",
                    Icon = "shopping_bag",
                    Severity = severity,
                    Channels = channels,
                    SendEmailCopy = hasEmail
                });
            }
            catch
            {
                // Non-fatal customer notification dispatch
            }
        }

        private async Task NotifyStoreAdminsAsync(string title, string message, string actionUrl, string icon, NotificationSeverity severity, bool includeEmail = true)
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
                    var channels = NotificationChannels.InApp | NotificationChannels.Push;
                    if (includeEmail) channels |= NotificationChannels.Email;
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
                        Channels = channels,
                        SendEmailCopy = includeEmail
                    });
                }
            }
            catch
            {
                // Non-fatal admin alert dispatch
            }
        }

        /// <summary>
        /// Opens or resumes an active POS Cashier Session ("Time In") for the currently logged-in user.
        /// </summary>
        [HttpPost("pos-sessions/start")]
        [Authorize(Roles = SystemRoles.StoreFulfillmentPosRoles)]
        [RequireFeaturePermission("Store.Pos", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> StartPosSession()
        {
            await StoreSchemaInitializer.EnsurePhase3SchemaAsync(_db);
            await EnsurePosSessionSchemaAsync();

            var (userId, fullName, isAdmin) = await ResolveCurrentCashierAsync();
            var session = await GetOrCreateOpenPosSessionAsync(userId, fullName, null);
            await _db.SaveChangesAsync();
            await RefreshSessionTotalsAsync(session);

            return Ok(ApiResponse<object>.SuccessResponse(new { session, isAdmin }, "POS session ready."));
        }

        /// <summary>
        /// Closes the cashier's active POS Session ("Time Out") and persists final Cash, Card, Transfer, and order totals.
        /// </summary>
        [HttpPost("pos-sessions/close")]
        [Authorize(Roles = SystemRoles.StoreFulfillmentPosRoles)]
        [RequireFeaturePermission("Store.Pos", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> ClosePosSession([FromBody] ClosePosSessionDto? dto = null)
        {
            await EnsurePosSessionSchemaAsync();
            var (userId, _, _) = await ResolveCurrentCashierAsync();

            var session = await _db.BcpPosSessions
                .Where(s => s.CashierUserId == userId && s.Status == "Open")
                .OrderByDescending(s => s.TimeInUtc)
                .FirstOrDefaultAsync();

            if (session == null)
            {
                return Ok(ApiResponse<object>.SuccessResponse(new { closed = true }, "Register closed."));
            }

            await RefreshSessionTotalsAsync(session);
            session.Status = "Closed";
            session.TimeOutUtc = DateTime.UtcNow;
            if (!string.IsNullOrWhiteSpace(dto?.ClosingNotes))
            {
                session.ClosingNotes = dto.ClosingNotes.Trim();
            }
            await _db.SaveChangesAsync();

            await NotifyStoreAdminsAsync(
                $"POS Register Closed — {session.PosCashierId}",
                $"Cashier: {session.CashierFullName} | Orders: {session.TotalOrders} | Cash: {session.CashTotal:N2} | Card: {session.CardTotal:N2} | Transfer: {session.TransferTotal:N2} | Total: {session.GrandTotal:N2}",
                "/store/console/pos",
                "point_of_sale",
                NotificationSeverity.Update,
                includeEmail: true);

            return Ok(ApiResponse<object>.SuccessResponse(new { session, closed = true }, "Register closed and shift recorded."));
        }

        /// <summary>
        /// Retrieves paginated Counter POS Order History &amp; Daily Summary. Non-admin cashiers only see their own orders;
        /// Admins/Managers see all cashiers and can filter by cashier or POS session.
        /// </summary>
        [HttpGet("pos-history/orders")]
        [Authorize(Roles = SystemRoles.StoreFulfillmentPosRoles)]
        [RequireFeaturePermission("Store.Pos", BcpActionRole.ReadOnly)]
        public async Task<IActionResult> GetPosOrderHistory(
            [FromQuery] DateTime? fromDate = null,
            [FromQuery] DateTime? toDate = null,
            [FromQuery] string? search = null,
            [FromQuery] string? paymentMethod = null,
            [FromQuery] string? cashierUserId = null,
            [FromQuery] Guid? posSessionId = null,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 20)
        {
            await EnsurePosSessionSchemaAsync();
            var (userId, _, isAdmin) = await ResolveCurrentCashierAsync();
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 5, 100);

            var query = _db.BcpProductOrders
                .AsNoTracking()
                .Include(o => o.Items)
                .Where(o => o.OrderChannel == "CounterPOS");

            if (!isAdmin)
            {
                query = query.Where(o => o.CashierUserId == userId);
            }
            else if (!string.IsNullOrWhiteSpace(cashierUserId) && cashierUserId != "All")
            {
                query = query.Where(o => o.CashierUserId == cashierUserId);
            }

            if (posSessionId.HasValue && posSessionId.Value != Guid.Empty)
            {
                query = query.Where(o => o.PosSessionId == posSessionId.Value);
            }
            else
            {
                var startUtc = (fromDate ?? DateTime.UtcNow.Date).Date;
                var endUtc = (toDate ?? DateTime.UtcNow.Date).Date.AddDays(1);
                query = query.Where(o => o.CreatedAtUtc >= startUtc && o.CreatedAtUtc < endUtc);
            }

            if (!string.IsNullOrWhiteSpace(paymentMethod) && paymentMethod != "All")
            {
                query = query.Where(o => o.PaymentProvider == paymentMethod || o.PaymentMethod == paymentMethod);
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(o =>
                    o.OrderNumber.ToLower().Contains(q) ||
                    o.CustomerName.ToLower().Contains(q) ||
                    (o.CashierName != null && o.CashierName.ToLower().Contains(q)) ||
                    (o.PickupCode != null && o.PickupCode.ToLower().Contains(q)) ||
                    o.Items.Any(i => i.ProductTitle.ToLower().Contains(q)));
            }

            var allMatched = await query
                .OrderByDescending(o => o.CreatedAtUtc)
                .ToListAsync();

            var totalCount = allMatched.Count;
            var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)pageSize));
            var paged = allMatched.Skip((page - 1) * pageSize).Take(pageSize).Select(o => new
            {
                o.Id,
                o.OrderNumber,
                o.PickupCode,
                o.CreatedAtUtc,
                o.CustomerName,
                o.CashierUserId,
                cashierName = o.CashierName ?? "Staff",
                o.PosSessionId,
                paymentProvider = o.PaymentProvider ?? o.PaymentMethod ?? "CashAtCounter",
                o.Subtotal,
                o.DiscountAmount,
                o.TaxAmount,
                o.TotalAmount,
                o.Currency,
                o.CustomerOrderNotes,
                orderStatus = o.OrderStatus.ToString(),
                kitchenStage = o.OrderStatus == ProductOrderStatus.Completed ? "Completed"
                    : (string.Equals(o.CourierStatus, "KitchenReady", StringComparison.OrdinalIgnoreCase) ? "Ready"
                    : (string.Equals(o.CourierStatus, "KitchenToCook", StringComparison.OrdinalIgnoreCase) ? "ToCook" : "")),
                itemCount = o.Items.Sum(i => i.Quantity),
                items = o.Items.Select(i => new
                {
                    i.ProductTitle,
                    i.Quantity,
                    i.UnitPrice,
                    i.TotalPrice
                }).ToList()
            }).ToList();

            var summary = new
            {
                totalSales = allMatched.Sum(o => o.TotalAmount),
                totalOrders = allMatched.Count,
                cashTotal = allMatched.Where(o => (o.PaymentProvider ?? o.PaymentMethod) == "CashAtCounter").Sum(o => o.TotalAmount),
                cardTotal = allMatched.Where(o => (o.PaymentProvider ?? o.PaymentMethod) == "CardAtCounter").Sum(o => o.TotalAmount),
                transferTotal = allMatched.Where(o => (o.PaymentProvider ?? o.PaymentMethod) == "BankTransfer").Sum(o => o.TotalAmount)
            };

            var cashiers = isAdmin
                ? await _db.BcpPosSessions.AsNoTracking()
                    .Select(s => new { userId = s.CashierUserId, name = s.CashierFullName })
                    .Distinct()
                    .OrderBy(c => c.name)
                    .ToListAsync()
                : new();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                isAdmin,
                summary,
                cashiers,
                items = paged,
                totalCount,
                page,
                pageSize,
                totalPages
            }));
        }

        /// <summary>
        /// Retrieves paginated POS Cashier Login/Logout Sessions. Non-admin users only see their own sessions;
        /// Admins/Managers see all cashiers' sessions.
        /// </summary>
        [HttpGet("pos-history/sessions")]
        [Authorize(Roles = SystemRoles.StoreFulfillmentPosRoles)]
        [RequireFeaturePermission("Store.Pos", BcpActionRole.ReadOnly)]
        public async Task<IActionResult> GetPosSessionHistory(
            [FromQuery] DateTime? fromDate = null,
            [FromQuery] DateTime? toDate = null,
            [FromQuery] string? search = null,
            [FromQuery] string? cashierUserId = null,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 20)
        {
            await EnsurePosSessionSchemaAsync();
            var (userId, _, isAdmin) = await ResolveCurrentCashierAsync();
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 5, 100);

            var query = _db.BcpPosSessions.AsQueryable();

            if (!isAdmin)
            {
                query = query.Where(s => s.CashierUserId == userId);
            }
            else if (!string.IsNullOrWhiteSpace(cashierUserId) && cashierUserId != "All")
            {
                query = query.Where(s => s.CashierUserId == cashierUserId);
            }

            if (fromDate.HasValue || toDate.HasValue)
            {
                var startUtc = (fromDate ?? DateTime.UtcNow.Date).Date;
                var endUtc = (toDate ?? DateTime.UtcNow.Date).Date.AddDays(1);
                query = query.Where(s => s.TimeInUtc >= startUtc && s.TimeInUtc < endUtc);
            }

            if (!string.IsNullOrWhiteSpace(search))
            {
                var q = search.Trim().ToLower();
                query = query.Where(s =>
                    s.PosCashierId.ToLower().Contains(q) ||
                    s.CashierFullName.ToLower().Contains(q));
            }

            var totalCount = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(totalCount / (double)pageSize));
            var sessions = await query
                .OrderByDescending(s => s.TimeInUtc)
                .Skip((page - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync();

            foreach (var s in sessions.Where(x => x.Status == "Open"))
            {
                await RefreshSessionTotalsAsync(s);
            }

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                isAdmin,
                items = sessions,
                totalCount,
                page,
                pageSize,
                totalPages
            }));
        }

        private async Task<(string userId, string fullName, bool isAdmin)> ResolveCurrentCashierAsync()
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? User.FindFirstValue("sub")
                ?? string.Empty;
            var isAdmin = User.IsInRole("SuperAdmin")
                || User.IsInRole("Admin")
                || User.IsInRole("StoreManager")
                || User.IsInRole("CommerceManager");

            string fullName = User.Identity?.Name ?? "Staff";
            if (!string.IsNullOrWhiteSpace(userId))
            {
                var user = await _db.Users.AsNoTracking()
                    .Where(u => u.Id == userId)
                    .Select(u => new { u.FirstName, u.LastName, u.UserName, u.Email })
                    .FirstOrDefaultAsync();
                if (user != null)
                {
                    var combined = $"{user.FirstName} {user.LastName}".Trim();
                    fullName = !string.IsNullOrWhiteSpace(combined) ? combined : (user.UserName ?? user.Email ?? fullName);
                }
            }
            return (userId, fullName, isAdmin);
        }

        private async Task<BcpPosSession> GetOrCreateOpenPosSessionAsync(string userId, string fullName, Guid? requestedSessionId)
        {
            BcpPosSession? session = null;
            if (requestedSessionId.HasValue && requestedSessionId.Value != Guid.Empty)
            {
                session = await _db.BcpPosSessions.FirstOrDefaultAsync(s => s.Id == requestedSessionId.Value && s.CashierUserId == userId && s.Status == "Open");
            }
            session ??= await _db.BcpPosSessions
                .Where(s => s.CashierUserId == userId && s.Status == "Open")
                .OrderByDescending(s => s.TimeInUtc)
                .FirstOrDefaultAsync();

            if (session == null)
            {
                var todayCount = await _db.BcpPosSessions.CountAsync(s => s.TimeInUtc >= DateTime.UtcNow.Date);
                session = new BcpPosSession
                {
                    PosCashierId = $"POS-SHF-{DateTime.UtcNow:yyyyMMdd}-{(todayCount + 1):0000}",
                    CashierUserId = userId,
                    CashierFullName = fullName,
                    TimeInUtc = DateTime.UtcNow,
                    Status = "Open"
                };
                _db.BcpPosSessions.Add(session);
            }
            return session;
        }

        private async Task RefreshSessionTotalsAsync(BcpPosSession session)
        {
            var orders = await _db.BcpProductOrders.AsNoTracking()
                .Where(o => o.PosSessionId == session.Id)
                .Select(o => new { o.TotalAmount, o.PaymentProvider, o.PaymentMethod })
                .ToListAsync();
            session.TotalOrders = orders.Count;
            session.CashTotal = orders.Where(o => (o.PaymentProvider ?? o.PaymentMethod) == "CashAtCounter").Sum(o => o.TotalAmount);
            session.CardTotal = orders.Where(o => (o.PaymentProvider ?? o.PaymentMethod) == "CardAtCounter").Sum(o => o.TotalAmount);
            session.TransferTotal = orders.Where(o => (o.PaymentProvider ?? o.PaymentMethod) == "BankTransfer").Sum(o => o.TotalAmount);
            session.GrandTotal = orders.Sum(o => o.TotalAmount);
        }

        private async Task EnsurePosSessionSchemaAsync()
        {
            const string sql = @"
IF OBJECT_ID(N'BcpPosSessions', N'U') IS NULL
BEGIN
    CREATE TABLE [BcpPosSessions] (
        [Id] uniqueidentifier NOT NULL,
        [PosCashierId] nvarchar(40) NOT NULL,
        [CashierUserId] nvarchar(450) NOT NULL,
        [CashierFullName] nvarchar(200) NOT NULL,
        [TimeInUtc] datetime2 NOT NULL,
        [TimeOutUtc] datetime2 NULL,
        [Status] nvarchar(20) NOT NULL,
        [TotalOrders] int NOT NULL,
        [CashTotal] decimal(18,2) NOT NULL,
        [CardTotal] decimal(18,2) NOT NULL,
        [TransferTotal] decimal(18,2) NOT NULL,
        [GrandTotal] decimal(18,2) NOT NULL,
        [ClosingNotes] nvarchar(500) NULL,
        CONSTRAINT [PK_BcpPosSessions] PRIMARY KEY ([Id])
    );
    CREATE INDEX [IX_BcpPosSessions_CashierUserId] ON [BcpPosSessions] ([CashierUserId]);
    CREATE INDEX [IX_BcpPosSessions_TimeInUtc] ON [BcpPosSessions] ([TimeInUtc]);
END
IF COL_LENGTH(N'BcpProductOrders', N'PosSessionId') IS NULL
BEGIN
    ALTER TABLE [BcpProductOrders] ADD [PosSessionId] uniqueidentifier NULL;
    CREATE INDEX [IX_BcpProductOrders_PosSessionId] ON [BcpProductOrders] ([PosSessionId]);
END
IF COL_LENGTH(N'BcpProductOrders', N'CashierUserId') IS NULL
BEGIN
    ALTER TABLE [BcpProductOrders] ADD [CashierUserId] nvarchar(450) NULL;
    CREATE INDEX [IX_BcpProductOrders_CashierUserId] ON [BcpProductOrders] ([CashierUserId]);
END
IF COL_LENGTH(N'BcpProductOrders', N'CashierName') IS NULL
BEGIN
    ALTER TABLE [BcpProductOrders] ADD [CashierName] nvarchar(200) NULL;
END";
            await _db.Database.ExecuteSqlRawAsync(sql);
        }

        private async Task<(bool allowPercentDiscount, bool allowCashDiscount, bool allowPriceOverride, bool enableRestaurantMode)> ReadPosControlFlagsAsync()
        {
            try
            {
                var row = await _db.TenantInstalledTemplates
                    .AsNoTracking()
                    .FirstOrDefaultAsync(t => t.TemplateKey == "STORE_DISPLAY_CONFIG");
                if (!string.IsNullOrWhiteSpace(row?.DefaultContentJson))
                {
                    using var doc = System.Text.Json.JsonDocument.Parse(row.DefaultContentJson);
                    bool pct = doc.RootElement.TryGetProperty("allowPosPercentDiscount", out var p1) && p1.ValueKind == System.Text.Json.JsonValueKind.True;
                    bool cash = doc.RootElement.TryGetProperty("allowPosCashDiscount", out var p2) && p2.ValueKind == System.Text.Json.JsonValueKind.True;
                    bool ovr = doc.RootElement.TryGetProperty("allowPosPriceOverride", out var p3) && p3.ValueKind == System.Text.Json.JsonValueKind.True;
                    bool rest = doc.RootElement.TryGetProperty("enableRestaurantMode", out var p4) && p4.ValueKind == System.Text.Json.JsonValueKind.True;
                    return (pct, cash, ovr, rest);
                }
            }
            catch { }
            return (false, false, false, false);
        }
    }

    /// <summary>Request DTO for updating a Kitchen Display order stage.</summary>
    public class UpdateKitchenStageDto
    {
        /// <summary>ToCook, Ready, or Completed.</summary>
        public string Stage { get; set; } = "Ready";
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
        public Guid? PosSessionId { get; set; }
        public bool SendToKitchen { get; set; } = false;
        public string? ServiceMode { get; set; }
        public List<PosSaleItemDto> Items { get; set; } = new();
    }

    /// <summary>Request DTO for closing a POS cashier session.</summary>
    public class ClosePosSessionDto
    {
        public string? ClosingNotes { get; set; }
    }

    /// <summary>Single product line in a Counter POS sale.</summary>
    public class PosSaleItemDto
    {
        public Guid ProductId { get; set; }
        public int Quantity { get; set; } = 1;
        public decimal DiscountPercent { get; set; }
        public decimal? UnitPriceOverride { get; set; }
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
