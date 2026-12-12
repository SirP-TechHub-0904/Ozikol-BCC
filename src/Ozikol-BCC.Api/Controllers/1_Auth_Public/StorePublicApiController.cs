using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Ozikol_BCC.Api.Authorization;
using Ozikol_BCC.Api.Models;
using Ozikol_BCC.Api.Services;
using Ozikol_BCC.Application.Hubs;
using Ozikol_BCC.Application.Interfaces.Services;
using Ozikol_BCC.Application.Services.Cloudflare;
using Ozikol_BCC.Domain.Models;
using System.Text.Json;
using System.Text.Json.Serialization;
using Ozikol_BCC.Infrastructure.Caching;
using Ozikol_BCC.Infrastructure.TenantSupport;
using Ozikol_BCC.Persistence.EF.SQL;
using static Ozikol_BCC.Domain.Enum.Enum;

namespace Ozikol_BCC.Api.Controllers
{
    /// <summary>
    /// Public &amp; Customer-facing Storefront API controller gated at the tenant level by <c>bcp-store-ecommerce</c>.
    /// Serves Store bootstrap config, catalog browsing, delivery fee quotes, server-validated checkout,
    /// live order tracking, and authenticated Customer order history.
    /// </summary>
    [ApiController]
    [Route("api/[controller]")]
    [RequireFeature("bcp-store-ecommerce")]
    [Tags("Storefront Public & Customer API")]
    public class StorePublicApiController : ControllerBase
    {
        private readonly DashboardDbContext _db;
        private readonly IHubContext<NotificationHub>? _hub;
        private readonly ITenantProvider? _tenantProvider;
        private readonly FreeDistanceDeliveryService? _distanceService;
        private readonly StoreLivePresenceService? _presenceService;
        private readonly UserManager<Profile>? _userManager;
        private readonly ICloudflareR2StorageService? _r2Storage;
        private readonly Microsoft.AspNetCore.Hosting.IWebHostEnvironment? _env;
        private readonly IUniversalPaymentGatewayRouter? _paymentRouter;
        private readonly ThirdPartyCourierService? _courierService;
        private readonly ICentralNotificationDispatcher? _notificationDispatcher;
        private readonly ITenantContentCacheService? _contentCache;
        private static readonly JsonSerializerOptions CacheJsonOpts = new()
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            ReferenceHandler = ReferenceHandler.IgnoreCycles
        };

        /// <summary>
        /// Initializes a new instance of the <see cref="StorePublicApiController"/> class.
        /// </summary>
        public StorePublicApiController(
            DashboardDbContext db,
            IHubContext<NotificationHub>? hub = null,
            ITenantProvider? tenantProvider = null,
            FreeDistanceDeliveryService? distanceService = null,
            StoreLivePresenceService? presenceService = null,
            UserManager<Profile>? userManager = null,
            ICloudflareR2StorageService? r2Storage = null,
            Microsoft.AspNetCore.Hosting.IWebHostEnvironment? env = null,
            IUniversalPaymentGatewayRouter? paymentRouter = null,
            ThirdPartyCourierService? courierService = null,
            ICentralNotificationDispatcher? notificationDispatcher = null,
            ITenantContentCacheService? contentCache = null)
        {
            _db = db;
            _hub = hub;
            _tenantProvider = tenantProvider;
            _distanceService = distanceService;
            _presenceService = presenceService;
            _userManager = userManager;
            _r2Storage = r2Storage;
            _env = env;
            _paymentRouter = paymentRouter;
            _courierService = courierService;
            _notificationDispatcher = notificationDispatcher;
            _contentCache = contentCache;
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

        /// <summary>
        /// Retrieves public Storefront bootstrap configuration (mode, open/pause state, currency, enabled fulfillment &amp; public payment keys only).
        /// </summary>
        [HttpGet("bootstrap")]
        [AllowAnonymous]
        public async Task<IActionResult> GetBootstrap()
        {
            if (_contentCache != null)
            {
                var tenantKey = _tenantProvider?.CurrentTenant ?? HttpContext?.Request.Headers["X-Tenant-Key"].ToString() ?? "_default";
                var json = await _contentCache.GetOrCreateJsonAsync(tenantKey, "store", "bootstrap:v2", TimeSpan.FromMinutes(3), async () =>
                    JsonSerializer.Serialize(await BuildBootstrapResponseAsync(), CacheJsonOpts));
                return Content(json, "application/json");
            }

            return Ok(await BuildBootstrapResponseAsync());
        }

        private async Task<object> BuildBootstrapResponseAsync()
        {
            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            var site = await _db.MisWebsiteSettings.AsNoTracking().FirstOrDefaultAsync();
            BcpTenantDeliverySetting? delivery = null;
            BcpTenantPaymentSetting? payment = null;

            try
            {
                delivery = await _db.BcpTenantDeliverySettings.AsNoTracking().FirstOrDefaultAsync();
                payment = await _db.BcpTenantPaymentSettings.AsNoTracking().FirstOrDefaultAsync();
            }
            catch { }

            delivery ??= new BcpTenantDeliverySetting();
            payment ??= new BcpTenantPaymentSetting();

            StoreBannerDto? activeBanner = null;
            int storeProductsPerRow = 4;
            int menuProductsPerRow = 2;
            try
            {
                var bannerTpl = await _db.TenantInstalledTemplates
                    .AsNoTracking()
                    .Where(t => t.CategoryKey.ToLower() == "store_banner")
                    .OrderByDescending(t => t.IsActive)
                    .FirstOrDefaultAsync();
                if (!string.IsNullOrWhiteSpace(bannerTpl?.DefaultContentJson))
                {
                    activeBanner = System.Text.Json.JsonSerializer.Deserialize<StoreBannerDto>(
                        bannerTpl.DefaultContentJson,
                        new System.Text.Json.JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                }

                var cfgTpl = await _db.TenantInstalledTemplates
                    .AsNoTracking()
                    .FirstOrDefaultAsync(t => t.TemplateKey == "STORE_DISPLAY_CONFIG");
                if (!string.IsNullOrWhiteSpace(cfgTpl?.DefaultContentJson))
                {
                    using var doc = System.Text.Json.JsonDocument.Parse(cfgTpl.DefaultContentJson);
                    if (doc.RootElement.TryGetProperty("storeProductsPerRow", out var sp) && sp.TryGetInt32(out int sCols))
                        storeProductsPerRow = Math.Clamp(sCols, 1, 6);
                    if (doc.RootElement.TryGetProperty("menuProductsPerRow", out var mp) && mp.TryGetInt32(out int mCols))
                        menuProductsPerRow = Math.Clamp(mCols, 1, 6);
                }
            }
            catch { }

            return ApiResponse<object>.SuccessResponse(new
            {
                brandName = !string.IsNullOrWhiteSpace(site?.BrandName) ? site.BrandName : (site?.CompanyName ?? "Store"),
                logoUrl = site?.CompanyLogoUrl ?? site?.LogoUrl,
                currencyCode = currCode,
                currencySymbol = currSymbol,
                storefrontEnabled = delivery.StorefrontEnabled,
                storeOperatingMode = delivery.StoreOperatingMode,
                storeDisplayName = delivery.StoreDisplayName,
                averagePrepTimeMinutes = delivery.AveragePrepTimeMinutes,
                temporarilyPaused = delivery.TemporarilyPaused,
                pauseNoticeMessage = delivery.PauseNoticeMessage,
                activeBanner,
                storeProductsPerRow,
                menuProductsPerRow,
                fulfillment = new
                {
                    delivery.EnableClickAndCollect,
                    delivery.PickupAddressLine1,
                    delivery.PickupCity,
                    delivery.PickupPostalCode,
                    delivery.PickupCountry,
                    delivery.PickupContactPhone,
                    delivery.PickupInstructions,
                    delivery.EnableInHouseDelivery,
                    delivery.InHouseFlatFee,
                    delivery.InHouseMinOrderAmount,
                    delivery.FreeDeliveryThreshold,
                    EnableThirdPartyDelivery = IsThirdPartyDeliveryReady(delivery),
                    ActiveCourierProvider = IsThirdPartyDeliveryReady(delivery) ? delivery.ActiveCourierProvider : "None"
                },
                paymentMethods = new
                {
                    stripe = new { enabled = payment.StripeEnabled && !string.IsNullOrWhiteSpace(payment.StripePublishableKey), publishableKey = payment.StripePublishableKey },
                    paypal = new { enabled = payment.PayPalEnabled && !string.IsNullOrWhiteSpace(payment.PayPalClientId), clientId = payment.PayPalClientId },
                    paystack = new { enabled = payment.PaystackEnabled && !string.IsNullOrWhiteSpace(payment.PaystackPublicKey), publicKey = payment.PaystackPublicKey },
                    flutterwave = new { enabled = payment.FlutterwaveEnabled && !string.IsNullOrWhiteSpace(payment.FlutterwavePublicKey), publicKey = payment.FlutterwavePublicKey },
                    payAtCounter = payment.EnablePayAtCounter,
                    cashOnDelivery = payment.EnableCashOnDelivery,
                    bankTransfer = new { enabled = payment.EnableBankTransfer, instructions = payment.BankTransferInstructions }
                },
                tax = new
                {
                    delivery.TaxEnabled,
                    delivery.TaxLabel,
                    delivery.DefaultTaxRatePercent,
                    delivery.PricesIncludeTax
                },
                refunds = new
                {
                    delivery.RefundWindowDays,
                    delivery.RefundPolicyText
                }
            }, "Storefront configuration retrieved.");
        }

        /// <summary>
        /// Third-party couriers are only offered when the toggle is on AND at least one active provider has credentials.
        /// </summary>
        private static bool IsThirdPartyDeliveryReady(BcpTenantDeliverySetting cfg)
            => ThirdPartyCourierService.IsStuartEnabled(cfg) || ThirdPartyCourierService.IsGophrEnabled(cfg);

        /// <summary>
        /// Calculates local delivery eligibility, fee, and ETA for a buyer's postal code and cart subtotal.
        /// </summary>
        [HttpPost("delivery-quote")]
        [AllowAnonymous]
        public async Task<IActionResult> GetDeliveryQuote([FromBody] StoreDeliveryQuoteRequestDto dto)
        {
            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            BcpTenantDeliverySetting? cfg = null;
            try
            {
                cfg = await _db.BcpTenantDeliverySettings.AsNoTracking().FirstOrDefaultAsync();
            }
            catch { }
            cfg ??= new BcpTenantDeliverySetting();
            var thirdPartyReady = IsThirdPartyDeliveryReady(cfg);

            if (!cfg.EnableInHouseDelivery && !thirdPartyReady)
            {
                return Ok(ApiResponse<object>.SuccessResponse(new
                {
                    eligible = false,
                    message = "Delivery is currently unavailable. Please choose Click & Collect.",
                    currencyCode = currCode,
                    currencySymbol = currSymbol
                }, "Delivery quote evaluated."));
            }

            if (cfg.InHouseMinOrderAmount > 0 && dto.Subtotal < cfg.InHouseMinOrderAmount)
            {
                return Ok(ApiResponse<object>.SuccessResponse(new
                {
                    eligible = false,
                    message = $"Minimum order for delivery is {currSymbol}{cfg.InHouseMinOrderAmount:N2}.",
                    currencyCode = currCode,
                    currencySymbol = currSymbol
                }, "Minimum order not met."));
            }

            // Evaluate optional postal/ZIP prefix restrictions
            if (!string.IsNullOrWhiteSpace(cfg.InHouseAllowedPostalCodes) && !thirdPartyReady)
            {
                var postal = (dto.PostalCode ?? string.Empty).Trim().ToUpperInvariant().Replace(" ", "");
                var allowed = cfg.InHouseAllowedPostalCodes
                    .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
                    .Select(p => p.ToUpperInvariant().Replace(" ", ""))
                    .ToList();

                if (allowed.Count > 0 && !allowed.Any(prefix => postal.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)))
                {
                    return Ok(ApiResponse<object>.SuccessResponse(new
                    {
                        eligible = false,
                        message = $"Sorry, local delivery is currently limited to: {cfg.InHouseAllowedPostalCodes}. Click & Collect is available.",
                        currencyCode = currCode,
                        currencySymbol = currSymbol
                    }, "Address outside local zone."));
                }
            }

            var isFree = cfg.FreeDeliveryThreshold.HasValue && dto.Subtotal >= cfg.FreeDeliveryThreshold.Value;
            decimal fee = isFree ? 0m : cfg.InHouseFlatFee;
            int transitMins = 20;
            double? distanceInUnit = null;
            string distanceUnit = string.Equals(cfg.DistanceUnit, "mi", StringComparison.OrdinalIgnoreCase) ? "mi" : "km";
            string? routingSource = null;

            // Compute real road distance (OSRM + Haversine fallback) when store & customer coordinates are available
            if (_distanceService != null && !thirdPartyReady)
            {
                double? storeLat = cfg.StoreLatitude;
                double? storeLng = cfg.StoreLongitude;
                if ((!storeLat.HasValue || !storeLng.HasValue) &&
                    (!string.IsNullOrWhiteSpace(cfg.PickupPostalCode) || !string.IsNullOrWhiteSpace(cfg.PickupAddressLine1)))
                {
                    var storeGeo = await _distanceService.GeocodeAddressAsync(cfg.PickupAddressLine1, cfg.PickupCity, cfg.PickupPostalCode, cfg.PickupCountry);
                    if (storeGeo != null) { storeLat = storeGeo.Latitude; storeLng = storeGeo.Longitude; }
                }

                double? custLat = dto.CustomerLatitude;
                double? custLng = dto.CustomerLongitude;
                if ((!custLat.HasValue || !custLng.HasValue) &&
                    (!string.IsNullOrWhiteSpace(dto.PostalCode) || !string.IsNullOrWhiteSpace(dto.AddressLine1)))
                {
                    var custGeo = await _distanceService.GeocodeAddressAsync(dto.AddressLine1, dto.City, dto.PostalCode, dto.Country ?? cfg.PickupCountry);
                    if (custGeo != null) { custLat = custGeo.Latitude; custLng = custGeo.Longitude; }
                }

                if (storeLat.HasValue && storeLng.HasValue && custLat.HasValue && custLng.HasValue)
                {
                    var route = await _distanceService.CalculateRouteAsync(storeLat.Value, storeLng.Value, custLat.Value, custLng.Value, distanceUnit);
                    distanceInUnit = route.DistanceInUnit;
                    transitMins = route.EstimatedTransitMinutes;
                    routingSource = route.RoutingSource;

                    if (cfg.InHouseMaxDeliveryDistance.HasValue &&
                        cfg.InHouseMaxDeliveryDistance.Value > 0 &&
                        (decimal)route.DistanceInUnit > cfg.InHouseMaxDeliveryDistance.Value)
                    {
                        return Ok(ApiResponse<object>.SuccessResponse(new
                        {
                            eligible = false,
                            distance = route.DistanceInUnit,
                            distanceUnit,
                            maxDistance = cfg.InHouseMaxDeliveryDistance.Value,
                            routingSource,
                            message = $"Location is {route.DistanceInUnit:0.0} {distanceUnit} away (outside our {cfg.InHouseMaxDeliveryDistance.Value:0.##} {distanceUnit} delivery radius). Click & Collect is available.",
                            currencyCode = currCode,
                            currencySymbol = currSymbol
                        }, "Outside delivery radius."));
                    }

                    if (!isFree && cfg.InHousePerDistanceUnitFee > 0)
                    {
                        fee = cfg.InHouseFlatFee + Math.Round((decimal)route.DistanceInUnit * cfg.InHousePerDistanceUnitFee, 2);
                    }
                }
            }

            var deliveryOptions = new List<CourierDeliveryOption>();
            if (cfg.EnableInHouseDelivery)
            {
                deliveryOptions.Add(new CourierDeliveryOption
                {
                    Provider = "InHouse",
                    DisplayName = "Store Direct Delivery",
                    Fee = fee,
                    RawCourierQuote = fee,
                    IsFree = isFree,
                    EstimatedMinutes = cfg.AveragePrepTimeMinutes + transitMins,
                    IsLiveApiQuote = false,
                    Badge = "Store Rider"
                });
            }

            if (_courierService != null && thirdPartyReady)
            {
                var pickupAddr = string.Join(", ", new[] { cfg.PickupAddressLine1, cfg.PickupCity, cfg.PickupPostalCode, cfg.PickupCountry }.Where(s => !string.IsNullOrWhiteSpace(s)).Select(s => s!.Trim()));
                var dropoffAddr = string.Join(", ", new[] { dto.AddressLine1, dto.City, dto.PostalCode, dto.Country }.Where(s => !string.IsNullOrWhiteSpace(s)).Select(s => s!.Trim()));

                var stuartOpt = await _courierService.GetStuartQuoteAsync(cfg, pickupAddr, dropoffAddr, dto.Subtotal, transitMins, fee > 0 ? fee : 5.99m);
                if (stuartOpt != null) deliveryOptions.Add(stuartOpt);

                var gophrOpt = await _courierService.GetGophrQuoteAsync(cfg, pickupAddr, dropoffAddr, dto.Subtotal, transitMins, fee > 0 ? fee : 5.99m);
                if (gophrOpt != null) deliveryOptions.Add(gophrOpt);
            }

            var selectedOption = !string.IsNullOrWhiteSpace(dto.PreferredCourierProvider)
                ? deliveryOptions.FirstOrDefault(o => o.Provider.Equals(dto.PreferredCourierProvider.Trim(), StringComparison.OrdinalIgnoreCase))
                : null;
            selectedOption ??= deliveryOptions.FirstOrDefault();

            var provider = selectedOption?.Provider ?? (thirdPartyReady ? cfg.ActiveCourierProvider : "InHouse");
            var finalFee = selectedOption?.Fee ?? fee;
            var finalEta = selectedOption?.EstimatedMinutes ?? (cfg.AveragePrepTimeMinutes + transitMins);

            var distLabel = distanceInUnit.HasValue ? $" ({distanceInUnit.Value:0.1} {distanceUnit})" : string.Empty;

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                eligible = true,
                provider,
                fee = finalFee,
                isFree = selectedOption?.IsFree ?? isFree,
                distance = distanceInUnit,
                distanceUnit,
                routingSource,
                estimatedMinutes = finalEta,
                deliveryOptions,
                currencyCode = currCode,
                currencySymbol = currSymbol,
                message = (selectedOption?.IsFree ?? isFree)
                    ? $"Free delivery unlocked!{distLabel}"
                    : $"Delivery available{distLabel} — {currSymbol}{finalFee:N2}."
            }, "Delivery quote calculated."));
        }

        /// <summary>
        /// Validates a promotional coupon code against the current basket subtotal, delivery fee,
        /// fulfillment mode, usage caps, and customer email before placing the order.
        /// </summary>
        [HttpPost("validate-coupon")]
        [AllowAnonymous]
        public async Task<IActionResult> ValidateCoupon([FromBody] StoreValidateCouponRequestDto dto)
        {
            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            if (dto == null || string.IsNullOrWhiteSpace(dto.CouponCode))
                return BadRequest(ApiResponse<object>.FailureResponse("Please enter a coupon code."));

            var isDelivery = string.Equals(dto.FulfillmentType, "LocalDelivery", StringComparison.OrdinalIgnoreCase)
                || string.Equals(dto.FulfillmentType, "ThirdPartyCourier", StringComparison.OrdinalIgnoreCase);

            var eval = await EvaluateStoreCouponAsync(
                dto.CouponCode,
                dto.Subtotal,
                isDelivery ? dto.DeliveryFee : 0m,
                dto.TaxAmount,
                isDelivery,
                dto.CustomerEmail,
                currSymbol);

            if (!eval.IsValid || eval.Coupon == null)
                return BadRequest(ApiResponse<object>.FailureResponse(eval.ErrorMessage ?? "Invalid or expired coupon code."));

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                valid = true,
                couponId = eval.Coupon.Id,
                code = eval.Coupon.Code,
                title = eval.Coupon.Title,
                couponScope = eval.Coupon.CouponScope,
                discountType = eval.Coupon.DiscountType,
                discountValue = eval.Coupon.DiscountValue,
                discountAmount = eval.DiscountAmount,
                currencyCode = currCode,
                currencySymbol = currSymbol,
                message = eval.SuccessMessage
            }, eval.SuccessMessage));
        }

        private async Task<(bool IsValid, BcpStoreCoupon? Coupon, decimal DiscountAmount, string? ErrorMessage, string SuccessMessage)> EvaluateStoreCouponAsync(
            string rawCode,
            decimal subtotal,
            decimal shippingFee,
            decimal addedTax,
            bool isDelivery,
            string? customerEmail,
            string currencySymbol)
        {
            var normalizedCode = rawCode.Trim().ToUpperInvariant();
            var coupon = await _db.BcpStoreCoupons.FirstOrDefaultAsync(c => c.Code.ToUpper() == normalizedCode);
            if (coupon == null)
                return (false, null, 0m, $"Coupon code '{normalizedCode}' was not found.", string.Empty);

            var now = DateTime.UtcNow;
            if (!coupon.IsActive)
                return (false, null, 0m, $"Coupon '{coupon.Code}' is currently inactive.", string.Empty);
            if (coupon.StartsAtUtc.HasValue && coupon.StartsAtUtc.Value > now)
                return (false, null, 0m, $"Coupon '{coupon.Code}' is not active yet.", string.Empty);
            if (coupon.ExpiresAtUtc.HasValue && coupon.ExpiresAtUtc.Value <= now)
                return (false, null, 0m, $"Coupon '{coupon.Code}' has expired.", string.Empty);
            if (coupon.MaxTotalUses.HasValue && coupon.UsedCount >= coupon.MaxTotalUses.Value)
                return (false, null, 0m, $"Coupon '{coupon.Code}' has reached its maximum redemption limit.", string.Empty);
            if (coupon.MinimumOrderAmount.HasValue && subtotal < coupon.MinimumOrderAmount.Value)
                return (false, null, 0m, $"Minimum order of {currencySymbol}{coupon.MinimumOrderAmount.Value:N2} is required to use '{coupon.Code}'.", string.Empty);

            if (coupon.MaxUsesPerCustomer.HasValue && !string.IsNullOrWhiteSpace(customerEmail))
            {
                var normEmail = customerEmail.Trim().ToLowerInvariant();
                int customerUses = await _db.BcpStoreCouponRedemptions
                    .CountAsync(r => r.BcpStoreCouponId == coupon.Id && r.CustomerEmail.ToLower() == normEmail);
                if (customerUses >= coupon.MaxUsesPerCustomer.Value)
                    return (false, null, 0m, $"You have already used coupon '{coupon.Code}' the maximum number of times.", string.Empty);
            }

            decimal targetAmount;
            string scopeLabel;
            if (string.Equals(coupon.CouponScope, "DeliveryFee", StringComparison.OrdinalIgnoreCase))
            {
                if (!isDelivery)
                    return (false, null, 0m, $"Coupon '{coupon.Code}' is a delivery coupon and only applies to delivery orders.", string.Empty);
                if (shippingFee <= 0m)
                    return (false, null, 0m, "Delivery is already free on this order.", string.Empty);

                targetAmount = shippingFee;
                scopeLabel = "delivery fee";
            }
            else if (string.Equals(coupon.CouponScope, "OrderItems", StringComparison.OrdinalIgnoreCase))
            {
                targetAmount = subtotal;
                scopeLabel = "order items";
            }
            else
            {
                targetAmount = subtotal + shippingFee + addedTax;
                scopeLabel = "overall order";
            }

            decimal rawDiscount = string.Equals(coupon.DiscountType, "FixedAmount", StringComparison.OrdinalIgnoreCase)
                ? coupon.DiscountValue
                : Math.Round(targetAmount * (coupon.DiscountValue / 100m), 2);

            if (coupon.MaxDiscountCap.HasValue && coupon.MaxDiscountCap.Value > 0m)
                rawDiscount = Math.Min(rawDiscount, coupon.MaxDiscountCap.Value);

            decimal appliedDiscount = Math.Round(Math.Min(targetAmount, Math.Max(0m, rawDiscount)), 2);
            if (appliedDiscount <= 0m)
                return (false, null, 0m, $"Coupon '{coupon.Code}' does not yield a discount for this order.", string.Empty);

            string successMsg = string.Equals(coupon.CouponScope, "DeliveryFee", StringComparison.OrdinalIgnoreCase) && appliedDiscount >= shippingFee
                ? $"Free delivery applied with '{coupon.Code}' (-{currencySymbol}{appliedDiscount:N2})!"
                : $"Coupon '{coupon.Code}' applied to {scopeLabel}: -{currencySymbol}{appliedDiscount:N2}.";

            return (true, coupon, appliedDiscount, null, successMsg);
        }

        /// <summary>
        /// Places a server-validated Storefront order (supports Guest checkout or logged-in Customer, Click &amp; Collect or Delivery).
        /// </summary>
        [HttpPost("checkout")]
        [AllowAnonymous]
        public async Task<IActionResult> Checkout([FromBody] StorePublicCheckoutDto dto)
        {
            if (dto == null || dto.Items == null || dto.Items.Count == 0)
                return BadRequest(ApiResponse<object>.FailureResponse("Your cart is empty."));
            if (string.IsNullOrWhiteSpace(dto.CustomerName) || string.IsNullOrWhiteSpace(dto.CustomerEmail))
                return BadRequest(ApiResponse<object>.FailureResponse("Customer name and email address are required."));

            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            BcpTenantDeliverySetting? delCfg = null;
            try { delCfg = await _db.BcpTenantDeliverySettings.AsNoTracking().FirstOrDefaultAsync(); } catch { }
            delCfg ??= new BcpTenantDeliverySetting();

            if (!delCfg.StorefrontEnabled || delCfg.TemporarilyPaused)
                return BadRequest(ApiResponse<object>.FailureResponse(delCfg.PauseNoticeMessage ?? "Store is currently not accepting online orders."));

            var productIds = dto.Items.Select(i => i.ProductId).Distinct().ToList();
            var products = await _db.BcpProducts.Where(p => productIds.Contains(p.Id)).ToDictionaryAsync(p => p.Id);

            decimal subtotal = 0m;
            var orderItems = new List<BcpProductOrderItem>();

            foreach (var item in dto.Items)
            {
                if (item.Quantity <= 0) continue;
                if (!products.TryGetValue(item.ProductId, out var prod))
                    return BadRequest(ApiResponse<object>.FailureResponse("A product in your cart is no longer available."));
                if (prod.TrackInventory && prod.StockQuantity < item.Quantity)
                    return BadRequest(ApiResponse<object>.FailureResponse($"Only {prod.StockQuantity} left in stock for '{prod.Title}'."));

                var lineTotal = prod.Price * item.Quantity;
                subtotal += lineTotal;

                if (prod.TrackInventory)
                {
                    prod.StockQuantity = Math.Max(0, prod.StockQuantity - item.Quantity);
                }

                await StoreSchemaInitializer.EnsurePhase3SchemaAsync(_db);
                orderItems.Add(new BcpProductOrderItem
                {
                    BcpProductId = prod.Id,
                    ProductTitle = prod.Title,
                    ProductType = prod.Type,
                    Quantity = item.Quantity,
                    UnitPrice = prod.Price,
                    UnitCostPrice = prod.CostPrice,
                    TotalPrice = lineTotal
                });
            }

            if (orderItems.Count == 0)
                return BadRequest(ApiResponse<object>.FailureResponse("No valid items in order."));

            var isDelivery = string.Equals(dto.FulfillmentType, "LocalDelivery", StringComparison.OrdinalIgnoreCase)
                || string.Equals(dto.FulfillmentType, "ThirdPartyCourier", StringComparison.OrdinalIgnoreCase);

            decimal shippingFee = 0m;
            string? selectedCourierProvider = null;
            if (isDelivery)
            {
                var isFree = delCfg.FreeDeliveryThreshold.HasValue && subtotal >= delCfg.FreeDeliveryThreshold.Value;
                shippingFee = isFree ? 0m : delCfg.InHouseFlatFee;
                int transitMins = 20;

                if (_distanceService != null && !IsThirdPartyDeliveryReady(delCfg))
                {
                    double? storeLat = delCfg.StoreLatitude;
                    double? storeLng = delCfg.StoreLongitude;
                    double? custLat = dto.CustomerLatitude;
                    double? custLng = dto.CustomerLongitude;
                    if ((!custLat.HasValue || !custLng.HasValue) &&
                        (!string.IsNullOrWhiteSpace(dto.ShippingPostalCode) || !string.IsNullOrWhiteSpace(dto.ShippingAddressLine1)))
                    {
                        var custGeo = await _distanceService.GeocodeAddressAsync(
                            dto.ShippingAddressLine1, dto.ShippingCity, dto.ShippingPostalCode, dto.ShippingCountry ?? delCfg.PickupCountry);
                        if (custGeo != null) { custLat = custGeo.Latitude; custLng = custGeo.Longitude; }
                    }

                    if (storeLat.HasValue && storeLng.HasValue && custLat.HasValue && custLng.HasValue)
                    {
                        var route = await _distanceService.CalculateRouteAsync(
                            storeLat.Value, storeLng.Value, custLat.Value, custLng.Value, delCfg.DistanceUnit);
                        transitMins = Math.Max(10, route.EstimatedTransitMinutes);
                        if (delCfg.InHouseMaxDeliveryDistance.HasValue &&
                            delCfg.InHouseMaxDeliveryDistance.Value > 0 &&
                            (decimal)route.DistanceInUnit > delCfg.InHouseMaxDeliveryDistance.Value)
                        {
                            return BadRequest(ApiResponse<object>.FailureResponse(
                                $"Delivery address is {route.DistanceInUnit:0.1} {route.Unit} away, exceeding the {delCfg.InHouseMaxDeliveryDistance.Value:0.##} {route.Unit} delivery radius."));
                        }

                        if (!isFree && delCfg.InHousePerDistanceUnitFee > 0)
                        {
                            shippingFee = delCfg.InHouseFlatFee + Math.Round((decimal)route.DistanceInUnit * delCfg.InHousePerDistanceUnitFee, 2);
                        }
                    }
                }

                var reqCourier = (dto.SelectedCourierProvider ?? string.Empty).Trim();
                if (_courierService != null && IsThirdPartyDeliveryReady(delCfg) &&
                    (reqCourier.Equals("Stuart", StringComparison.OrdinalIgnoreCase) && ThirdPartyCourierService.IsStuartEnabled(delCfg) ||
                     reqCourier.Equals("Gophr", StringComparison.OrdinalIgnoreCase) && ThirdPartyCourierService.IsGophrEnabled(delCfg)))
                {
                    var pickupAddr = string.Join(", ", new[] { delCfg.PickupAddressLine1, delCfg.PickupCity, delCfg.PickupPostalCode, delCfg.PickupCountry }.Where(s => !string.IsNullOrWhiteSpace(s)).Select(s => s!.Trim()));
                    var dropoffAddr = string.Join(", ", new[] { dto.ShippingAddressLine1, dto.ShippingCity, dto.ShippingPostalCode, dto.ShippingCountry }.Where(s => !string.IsNullOrWhiteSpace(s)).Select(s => s!.Trim()));
                    var quoteOpt = reqCourier.Equals("Stuart", StringComparison.OrdinalIgnoreCase)
                        ? await _courierService.GetStuartQuoteAsync(delCfg, pickupAddr, dropoffAddr, subtotal, transitMins, shippingFee > 0 ? shippingFee : 5.99m)
                        : await _courierService.GetGophrQuoteAsync(delCfg, pickupAddr, dropoffAddr, subtotal, transitMins, shippingFee > 0 ? shippingFee : 5.99m);
                    if (quoteOpt != null)
                    {
                        shippingFee = quoteOpt.Fee;
                        selectedCourierProvider = quoteOpt.Provider;
                    }
                }
                else if (IsThirdPartyDeliveryReady(delCfg) && !delCfg.EnableInHouseDelivery)
                {
                    selectedCourierProvider = ThirdPartyCourierService.IsStuartEnabled(delCfg) ? "Stuart"
                        : (ThirdPartyCourierService.IsGophrEnabled(delCfg) ? "Gophr" : null);
                }
                else
                {
                    selectedCourierProvider = "InHouse";
                }
            }

            decimal taxAmount = 0m;
            if (delCfg.TaxEnabled && delCfg.DefaultTaxRatePercent > 0)
            {
                taxAmount = delCfg.PricesIncludeTax
                    ? Math.Round(subtotal - (subtotal / (1m + (delCfg.DefaultTaxRatePercent / 100m))), 2)
                    : Math.Round(subtotal * (delCfg.DefaultTaxRatePercent / 100m), 2);
            }

            decimal addedTax = delCfg.TaxEnabled && !delCfg.PricesIncludeTax ? taxAmount : 0m;
            decimal preDiscountTotal = subtotal + shippingFee + addedTax;

            decimal discountAmount = 0m;
            BcpStoreCoupon? appliedCoupon = null;
            if (!string.IsNullOrWhiteSpace(dto.CouponCode))
            {
                var couponEval = await EvaluateStoreCouponAsync(
                    dto.CouponCode,
                    subtotal,
                    shippingFee,
                    addedTax,
                    isDelivery,
                    dto.CustomerEmail,
                    currSymbol);

                if (!couponEval.IsValid || couponEval.Coupon == null)
                    return BadRequest(ApiResponse<object>.FailureResponse(couponEval.ErrorMessage ?? "Invalid coupon code."));

                appliedCoupon = couponEval.Coupon;
                discountAmount = couponEval.DiscountAmount;
            }

            var totalAmount = Math.Max(0m, Math.Round(preDiscountTotal - discountAmount, 2));

            var userId = User?.FindFirstValue(ClaimTypes.NameIdentifier);
            Profile? customerUser = null;
            if (!string.IsNullOrWhiteSpace(userId))
            {
                customerUser = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId && !u.IsDeleted);
            }
            else if (!string.IsNullOrWhiteSpace(dto.AccountPassword) && _userManager != null)
            {
                if (dto.AccountPassword.Length < 6)
                    return BadRequest(ApiResponse<object>.FailureResponse("Password must be at least 6 characters long."));

                var cleanEmail = dto.CustomerEmail.Trim().ToLowerInvariant();
                var existingUser = await _userManager.FindByEmailAsync(cleanEmail);
                if (existingUser != null)
                    return BadRequest(ApiResponse<object>.FailureResponse("An account with this email already exists. Please sign in or leave the password blank to check out as a guest."));

                var nameParts = dto.CustomerName.Trim().Split(' ', 2, StringSplitOptions.RemoveEmptyEntries);
                var newCustomer = new Profile
                {
                    Id = Guid.NewGuid().ToString(),
                    UserName = cleanEmail,
                    Email = cleanEmail,
                    FirstName = nameParts.Length > 0 ? nameParts[0] : dto.CustomerName.Trim(),
                    LastName = nameParts.Length > 1 ? nameParts[1] : string.Empty,
                    PhoneNumber = dto.CustomerPhone?.Trim(),
                    Designation = "Customer",
                    UserStatus = UserStatus.Active,
                    JoinDate = DateTime.UtcNow,
                    EmailConfirmed = true,
                    PhoneNumberConfirmed = false,
                    MustChangePassword = false,
                    RegistrationSource = "StoreCheckout"
                };

                var createRes = await _userManager.CreateAsync(newCustomer, dto.AccountPassword);
                if (!createRes.Succeeded)
                {
                    var err = string.Join(", ", createRes.Errors.Select(e => e.Description));
                    return BadRequest(ApiResponse<object>.FailureResponse(string.IsNullOrWhiteSpace(err) ? "Unable to create customer account." : err));
                }

                customerUser = newCustomer;
                userId = newCustomer.Id;
            }

            if (isDelivery && customerUser != null && dto.SaveDeliveryAddress && !string.IsNullOrWhiteSpace(dto.ShippingAddressLine1))
            {
                var savedList = ReadSavedAddresses(customerUser);
                var line1 = dto.ShippingAddressLine1.Trim();
                var post = dto.ShippingPostalCode?.Trim() ?? string.Empty;
                var exists = savedList.Any(a =>
                    string.Equals(a.AddressLine1, line1, StringComparison.OrdinalIgnoreCase) &&
                    string.Equals(a.PostalCode, post, StringComparison.OrdinalIgnoreCase));
                if (!exists)
                {
                    savedList.Add(new StoreCustomerAddressDto
                    {
                        Id = Guid.NewGuid().ToString("N"),
                        Title = string.IsNullOrWhiteSpace(dto.DeliveryAddressTitle) ? (savedList.Count == 0 ? "Home" : "Other Address") : dto.DeliveryAddressTitle.Trim(),
                        RecipientName = dto.CustomerName.Trim(),
                        RecipientPhone = dto.CustomerPhone?.Trim() ?? string.Empty,
                        AddressLine1 = line1,
                        AddressLine2 = dto.ShippingAddressLine2?.Trim() ?? string.Empty,
                        City = dto.ShippingCity?.Trim() ?? string.Empty,
                        State = dto.ShippingState?.Trim() ?? string.Empty,
                        PostalCode = post,
                        Country = dto.ShippingCountry?.Trim() ?? string.Empty,
                        DeliveryInstructions = dto.CustomerOrderNotes?.Trim() ?? string.Empty,
                        IsDefault = savedList.Count == 0
                    });
                    WriteSavedAddresses(customerUser, savedList);
                }
            }

            var orderNumber = $"STR-{DateTime.UtcNow:yyyyMMdd}-{Random.Shared.Next(1000, 9999)}";
            var pickupCode = GeneratePickupCode();

            var order = new BcpProductOrder
            {
                OrderNumber = orderNumber,
                PickupCode = pickupCode,
                OrderChannel = "Online",
                FulfillmentType = isDelivery ? ((selectedCourierProvider is "Stuart" or "Gophr") ? "ThirdPartyCourier" : "LocalDelivery") : "ClickAndCollect",
                CourierProvider = isDelivery ? selectedCourierProvider : null,
                CustomerUserId = userId,
                CustomerName = dto.CustomerName.Trim(),
                CustomerEmail = dto.CustomerEmail.Trim().ToLowerInvariant(),
                CustomerPhone = dto.CustomerPhone?.Trim(),
                CustomerOrderNotes = dto.CustomerOrderNotes?.Trim(),
                ShippingAddressLine1 = isDelivery ? dto.ShippingAddressLine1?.Trim() : null,
                ShippingAddressLine2 = isDelivery ? dto.ShippingAddressLine2?.Trim() : null,
                ShippingCity = isDelivery ? dto.ShippingCity?.Trim() : null,
                ShippingState = isDelivery ? dto.ShippingState?.Trim() : null,
                ShippingPostalCode = isDelivery ? dto.ShippingPostalCode?.Trim() : null,
                ShippingCountry = isDelivery ? dto.ShippingCountry?.Trim() : null,
                Subtotal = subtotal,
                DiscountAmount = discountAmount,
                CouponId = appliedCoupon?.Id,
                CouponCode = appliedCoupon?.Code,
                CouponScope = appliedCoupon?.CouponScope,
                ShippingFee = shippingFee,
                TaxAmount = taxAmount,
                TotalAmount = totalAmount,
                Currency = currCode,
                PaymentMethod = string.IsNullOrWhiteSpace(dto.PaymentProvider) ? (isDelivery ? "CashOnDelivery" : "CashAtCounter") : dto.PaymentProvider.Trim(),
                PaymentProvider = string.IsNullOrWhiteSpace(dto.PaymentProvider) ? (isDelivery ? "CashOnDelivery" : "CashAtCounter") : dto.PaymentProvider.Trim(),
                PaymentStatus = PaymentStatus.Pending,
                OrderStatus = ProductOrderStatus.Pending,
                CreatedAtUtc = DateTime.UtcNow,
                Items = orderItems
            };

            _db.BcpProductOrders.Add(order);
            var createdMovements = new List<BcpInventoryMovement>();
            foreach (var item in orderItems)
            {
                if (products.TryGetValue(item.BcpProductId, out var prod))
                {
                    var mov = new BcpInventoryMovement
                    {
                        BcpProductId = prod.Id,
                        ProductTitle = prod.Title,
                        MovementType = "OrderSale",
                        QuantityDelta = -item.Quantity,
                        StockAfter = prod.StockQuantity,
                        UnitCostPrice = item.UnitCostPrice,
                        TotalCost = item.UnitCostPrice * item.Quantity,
                        ReferenceOrderId = order.Id,
                        ReferenceOrderNumber = order.OrderNumber,
                        Notes = "Online Storefront Order",
                        RecordedBy = order.CustomerEmail,
                        CreatedAtUtc = DateTime.UtcNow
                    };
                    createdMovements.Add(mov);
                    _db.BcpInventoryMovements.Add(mov);
                }
            }

            // Record coupon consumption atomically in the same transaction
            BcpStoreCouponRedemption? createdRedemption = null;
            if (appliedCoupon != null && discountAmount > 0m)
            {
                appliedCoupon.UsedCount += 1;
                appliedCoupon.TotalDiscountGranted += discountAmount;
                appliedCoupon.UpdatedAtUtc = DateTime.UtcNow;

                createdRedemption = new BcpStoreCouponRedemption
                {
                    Id = Guid.CreateVersion7(),
                    BcpStoreCouponId = appliedCoupon.Id,
                    BcpProductOrderId = order.Id,
                    OrderNumber = order.OrderNumber,
                    CouponCode = appliedCoupon.Code,
                    CouponScope = appliedCoupon.CouponScope,
                    CustomerName = order.CustomerName,
                    CustomerEmail = order.CustomerEmail,
                    OrderSubtotal = subtotal,
                    ShippingFee = shippingFee,
                    DiscountApplied = discountAmount,
                    RedeemedAtUtc = DateTime.UtcNow
                };
                _db.BcpStoreCouponRedemptions.Add(createdRedemption);
            }

            await _db.SaveChangesAsync();

            var providerName = order.PaymentProvider ?? string.Empty;
            bool isOnlineGateway = Enum.TryParse<PaymentGatewayProvider>(providerName, true, out var parsedProvider)
                && parsedProvider is PaymentGatewayProvider.Stripe or PaymentGatewayProvider.Paystack or PaymentGatewayProvider.Flutterwave;

            UniversalPaymentInitResponse? paymentInit = null;
            if (isOnlineGateway)
            {
                if (_paymentRouter == null)
                {
                    return BadRequest(ApiResponse<object>.FailureResponse("Online payment router is not configured."));
                }

                var baseReturnUrl = !string.IsNullOrWhiteSpace(dto.CallbackUrl)
                    ? dto.CallbackUrl.Trim()
                    : $"{Request.Scheme}://{Request.Host}/store/checkout";
                var sep = baseReturnUrl.Contains('?') ? "&" : "?";
                var callbackUrl = $"{baseReturnUrl}{sep}verify=1&provider={parsedProvider}&orderId={order.Id}&reference={Uri.EscapeDataString(order.OrderNumber)}";
                var cancelUrl = !string.IsNullOrWhiteSpace(dto.CancelUrl) ? dto.CancelUrl.Trim() : $"{baseReturnUrl}{sep}cancelled=1";

                paymentInit = await _paymentRouter.InitializeAsync(new UniversalPaymentInitRequest
                {
                    Provider = parsedProvider,
                    Scope = UniversalPaymentScope.TenantWorkspace,
                    Email = order.CustomerEmail,
                    CustomerName = order.CustomerName,
                    CustomerPhone = order.CustomerPhone,
                    Amount = order.TotalAmount,
                    Currency = currCode,
                    Reference = order.OrderNumber,
                    Description = $"Order {order.OrderNumber}",
                    CallbackUrl = callbackUrl,
                    CancelUrl = cancelUrl,
                    PreferInline = dto.PreferInline,
                    Metadata = new Dictionary<string, string>
                    {
                        ["orderId"] = order.Id.ToString(),
                        ["orderNumber"] = order.OrderNumber
                    }
                });

                if (!paymentInit.IsSuccess)
                {
                    // Restore stock & remove failed pending order + child rows so customer can retry cleanly
                    foreach (var item in orderItems)
                    {
                        if (products.TryGetValue(item.BcpProductId, out var prod) && prod.TrackInventory)
                        {
                            prod.StockQuantity += item.Quantity;
                        }
                    }
                    if (appliedCoupon != null && discountAmount > 0m)
                    {
                        appliedCoupon.UsedCount = Math.Max(0, appliedCoupon.UsedCount - 1);
                        appliedCoupon.TotalDiscountGranted = Math.Max(0m, appliedCoupon.TotalDiscountGranted - discountAmount);
                    }
                    if (createdRedemption != null) _db.BcpStoreCouponRedemptions.Remove(createdRedemption);
                    if (createdMovements.Count > 0) _db.BcpInventoryMovements.RemoveRange(createdMovements);
                    if (orderItems.Count > 0) _db.BcpProductOrderItems.RemoveRange(orderItems);
                    _db.BcpProductOrders.Remove(order);
                    await _db.SaveChangesAsync();
                    return BadRequest(ApiResponse<object>.FailureResponse(paymentInit.ErrorMessage ?? "Unable to initialize online payment."));
                }

                order.PaymentReference = paymentInit.Reference;
                await _db.SaveChangesAsync();

                return Ok(ApiResponse<object>.SuccessResponse(new
                {
                    order.Id,
                    order.OrderNumber,
                    order.PickupCode,
                    order.FulfillmentType,
                    order.Subtotal,
                    order.DiscountAmount,
                    order.CouponCode,
                    order.CouponScope,
                    order.ShippingFee,
                    order.TaxAmount,
                    order.TotalAmount,
                    currencyCode = currCode,
                    currencySymbol = currSymbol,
                    orderStatus = order.OrderStatus.ToString(),
                    paymentStatus = order.PaymentStatus.ToString(),
                    requiresOnlinePayment = true,
                    payment = paymentInit,
                    items = order.Items.Select(i => new { i.ProductTitle, i.Quantity, i.UnitPrice, lineTotal = i.TotalPrice })
                }, "Payment session initialized."));
            }

            try
            {
                var tenantKey = _tenantProvider?.CurrentTenant ?? HttpContext.Request.Headers["X-Tenant-Key"].ToString();
                if (_presenceService != null && !string.IsNullOrWhiteSpace(dto.SessionId))
                {
                    await _presenceService.MarkOrderCompletedAsync(_db, dto.SessionId, order.OrderNumber, order.CustomerName);
                }
                if (!string.IsNullOrWhiteSpace(tenantKey) && _hub != null)
                {
                    await _hub.Clients.Group($"tenant_{tenantKey.Trim().ToLowerInvariant()}").SendAsync("StoreNewOrderReceived", new
                    {
                        order.Id,
                        order.OrderNumber,
                        order.PickupCode,
                        order.CustomerName,
                        order.FulfillmentType,
                        order.TotalAmount,
                        currencySymbol = currSymbol
                    });
                }
            }
            catch { }

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                order.Id,
                order.OrderNumber,
                order.PickupCode,
                order.FulfillmentType,
                order.Subtotal,
                order.DiscountAmount,
                order.CouponCode,
                order.CouponScope,
                order.ShippingFee,
                order.TaxAmount,
                order.TotalAmount,
                currencyCode = currCode,
                currencySymbol = currSymbol,
                orderStatus = order.OrderStatus.ToString(),
                paymentStatus = order.PaymentStatus.ToString(),
                requiresOnlinePayment = false,
                items = order.Items.Select(i => new { i.ProductTitle, i.Quantity, i.UnitPrice, lineTotal = i.TotalPrice })
            }, "Order placed successfully."));
        }

        /// <summary>
        /// Verifies an online payment (Stripe, Paystack, or Flutterwave) server-side and marks the order Paid.
        /// </summary>
        [HttpPost("checkout/verify")]
        [AllowAnonymous]
        public async Task<IActionResult> VerifyCheckoutPayment([FromBody] StoreVerifyCheckoutPaymentDto dto)
        {
            if (dto == null || string.IsNullOrWhiteSpace(dto.Provider))
                return BadRequest(ApiResponse<object>.FailureResponse("Payment provider is required."));

            if (!Enum.TryParse<PaymentGatewayProvider>(dto.Provider, true, out var parsedProvider))
                return BadRequest(ApiResponse<object>.FailureResponse("Unsupported payment provider."));

            BcpProductOrder? order = null;
            if (dto.OrderId.HasValue && dto.OrderId.Value != Guid.Empty)
            {
                order = await _db.BcpProductOrders.Include(o => o.Items).FirstOrDefaultAsync(o => o.Id == dto.OrderId.Value);
            }
            if (order == null && !string.IsNullOrWhiteSpace(dto.Reference))
            {
                var refTrim = dto.Reference.Trim();
                order = await _db.BcpProductOrders.Include(o => o.Items)
                    .FirstOrDefaultAsync(o => o.OrderNumber == refTrim || o.PaymentReference == refTrim);
            }

            if (order == null)
                return NotFound(ApiResponse<object>.FailureResponse("Order not found for payment verification."));

            var (currCode, currSymbol) = await GetTenantCurrencyAsync();

            if (order.PaymentStatus == PaymentStatus.Success)
            {
                return Ok(ApiResponse<object>.SuccessResponse(new
                {
                    order.Id,
                    order.OrderNumber,
                    order.PickupCode,
                    order.FulfillmentType,
                    order.Subtotal,
                    order.DiscountAmount,
                    order.CouponCode,
                    order.CouponScope,
                    order.ShippingFee,
                    order.TaxAmount,
                    order.TotalAmount,
                    currencyCode = currCode,
                    currencySymbol = currSymbol,
                    orderStatus = order.OrderStatus.ToString(),
                    paymentStatus = order.PaymentStatus.ToString(),
                    items = order.Items.Select(i => new { i.ProductTitle, i.Quantity, i.UnitPrice, lineTotal = i.TotalPrice })
                }, "Payment already verified."));
            }

            if (_paymentRouter == null)
                return BadRequest(ApiResponse<object>.FailureResponse("Online payment router is not configured."));

            // Strictly verify against the server-recorded order reference/session (never trust an arbitrary client reference)
            string expectedRef = !string.IsNullOrWhiteSpace(order.PaymentReference) ? order.PaymentReference : order.OrderNumber;
            string verifyRef = parsedProvider == PaymentGatewayProvider.Flutterwave && !string.IsNullOrWhiteSpace(dto.TransactionId)
                ? dto.TransactionId.Trim()
                : expectedRef;

            var verifyRes = await _paymentRouter.VerifyAsync(parsedProvider, verifyRef, UniversalPaymentScope.TenantWorkspace);
            if (!verifyRes.IsSuccess || !verifyRes.IsPaid)
            {
                return BadRequest(ApiResponse<object>.FailureResponse(
                    string.IsNullOrWhiteSpace(verifyRes.ErrorMessage)
                        ? $"Payment has not completed yet (Status: {verifyRes.RawStatus})."
                        : verifyRes.ErrorMessage));
            }

            // Anti-tampering checks: confirm gateway tx_ref/reference, currency, and paid amount match the order
            if (parsedProvider == PaymentGatewayProvider.Flutterwave &&
                !string.Equals(verifyRes.Reference, expectedRef, StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(verifyRes.Reference, order.OrderNumber, StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Transaction reference mismatch."));
            }

            if (!string.IsNullOrWhiteSpace(currCode) &&
                !string.IsNullOrWhiteSpace(verifyRes.Currency) &&
                !string.Equals(verifyRes.Currency, currCode, StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Payment currency mismatch."));
            }

            if (verifyRes.AmountPaid + 0.01m < order.TotalAmount)
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Verified payment amount is less than the order total."));
            }

            order.PaymentStatus = PaymentStatus.Success;
            order.PaidAtUtc = DateTime.UtcNow;
            order.PaymentReference = string.IsNullOrWhiteSpace(verifyRes.GatewayTransactionId) ? verifyRef : verifyRes.GatewayTransactionId;
            await _db.SaveChangesAsync();

            try
            {
                var tenantKey = _tenantProvider?.CurrentTenant ?? HttpContext.Request.Headers["X-Tenant-Key"].ToString();
                if (_presenceService != null && !string.IsNullOrWhiteSpace(dto.SessionId))
                {
                    await _presenceService.MarkOrderCompletedAsync(_db, dto.SessionId, order.OrderNumber, order.CustomerName);
                }
                if (!string.IsNullOrWhiteSpace(tenantKey) && _hub != null)
                {
                    await _hub.Clients.Group($"tenant_{tenantKey.Trim().ToLowerInvariant()}").SendAsync("StoreNewOrderReceived", new
                    {
                        order.Id,
                        order.OrderNumber,
                        order.PickupCode,
                        order.CustomerName,
                        order.FulfillmentType,
                        order.TotalAmount,
                        currencySymbol = currSymbol
                    });
                }
            }
            catch { }

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                order.Id,
                order.OrderNumber,
                order.PickupCode,
                order.FulfillmentType,
                order.Subtotal,
                order.DiscountAmount,
                order.CouponCode,
                order.CouponScope,
                order.ShippingFee,
                order.TaxAmount,
                order.TotalAmount,
                currencyCode = currCode,
                currencySymbol = currSymbol,
                orderStatus = order.OrderStatus.ToString(),
                paymentStatus = order.PaymentStatus.ToString(),
                items = order.Items.Select(i => new { i.ProductTitle, i.Quantity, i.UnitPrice, lineTotal = i.TotalPrice })
            }, "Payment verified and order confirmed."));
        }

        /// <summary>
        /// Creates a hosted Redirect checkout URL for an existing pending online order (fallback when inline/embedded is blocked).
        /// </summary>
        [HttpPost("checkout/redirect-url")]
        [AllowAnonymous]
        public async Task<IActionResult> GetCheckoutRedirectFallback([FromBody] StoreRedirectFallbackDto dto)
        {
            if (dto == null || dto.OrderId == Guid.Empty || _paymentRouter == null)
                return BadRequest(ApiResponse<object>.FailureResponse("Invalid order or payment router."));

            var order = await _db.BcpProductOrders.AsNoTracking().FirstOrDefaultAsync(o => o.Id == dto.OrderId);
            if (order == null)
                return NotFound(ApiResponse<object>.FailureResponse("Order not found."));

            if (!Enum.TryParse<PaymentGatewayProvider>(order.PaymentProvider, true, out var parsedProvider))
                return BadRequest(ApiResponse<object>.FailureResponse("Unsupported payment provider."));

            var (currCode, _) = await GetTenantCurrencyAsync();
            var baseReturnUrl = !string.IsNullOrWhiteSpace(dto.CallbackUrl)
                ? dto.CallbackUrl.Trim()
                : $"{Request.Scheme}://{Request.Host}/store/checkout";
            var sep = baseReturnUrl.Contains('?') ? "&" : "?";
            var callbackUrl = $"{baseReturnUrl}{sep}verify=1&provider={parsedProvider}&orderId={order.Id}&reference={Uri.EscapeDataString(order.OrderNumber)}";

            var initRes = await _paymentRouter.InitializeAsync(new UniversalPaymentInitRequest
            {
                Provider = parsedProvider,
                Scope = UniversalPaymentScope.TenantWorkspace,
                Email = order.CustomerEmail,
                CustomerName = order.CustomerName,
                CustomerPhone = order.CustomerPhone,
                Amount = order.TotalAmount,
                Currency = currCode,
                Reference = order.OrderNumber,
                Description = $"Order {order.OrderNumber}",
                CallbackUrl = callbackUrl,
                CancelUrl = $"{baseReturnUrl}{sep}cancelled=1",
                PreferInline = false
            });

            if (!initRes.IsSuccess || string.IsNullOrWhiteSpace(initRes.CheckoutUrl))
                return BadRequest(ApiResponse<object>.FailureResponse(initRes.ErrorMessage ?? "Unable to generate redirect URL."));

            return Ok(ApiResponse<object>.SuccessResponse(new { checkoutUrl = initRes.CheckoutUrl, reference = initRes.Reference }));
        }

        /// <summary>
        /// Public live order tracker by OrderNumber or PaymentReference (returns pickup code, status stepper, discount/refund details, items, and live courier link).
        /// </summary>
        [HttpGet("track/{orderNumber}")]
        [AllowAnonymous]
        public async Task<IActionResult> TrackOrder(string orderNumber)
        {
            if (string.IsNullOrWhiteSpace(orderNumber))
                return BadRequest(ApiResponse<object>.FailureResponse("Please enter an order number or payment reference."));

            var q = orderNumber.Trim().ToLower();
            var order = await _db.BcpProductOrders
                .Include(o => o.Items)
                .FirstOrDefaultAsync(o =>
                    o.OrderNumber.ToLower() == q ||
                    (o.PaymentReference != null && o.PaymentReference.ToLower() == q));

            if (order == null)
                return NotFound(ApiResponse<object>.FailureResponse("No order matched that order number or payment reference."));

            if (order.OrderStatus == ProductOrderStatus.Processing &&
                !string.IsNullOrWhiteSpace(order.ExternalCourierJobId) &&
                !string.IsNullOrWhiteSpace(order.CourierProvider))
            {
                await SyncAndApplyCourierStatusAsync(order, order.CourierProvider, order.ExternalCourierJobId);
            }

            return Ok(ApiResponse<object>.SuccessResponse(await BuildPublicTrackPayloadAsync(order), "Order tracking retrieved."));
        }

        /// <summary>
        /// Receives Stuart v2 webhook events and verifies live job state before updating the order.
        /// </summary>
        [HttpPost("webhooks/stuart")]
        [AllowAnonymous]
        public async Task<IActionResult> StuartWebhook([FromBody] System.Text.Json.JsonElement payload)
            => await HandleCourierWebhookAsync("Stuart", payload);

        /// <summary>
        /// Receives Gophr Commercial v3 webhook events and verifies live job state before updating the order.
        /// </summary>
        [HttpPost("webhooks/gophr")]
        [AllowAnonymous]
        public async Task<IActionResult> GophrWebhook([FromBody] System.Text.Json.JsonElement payload)
            => await HandleCourierWebhookAsync("Gophr", payload);

        private async Task<IActionResult> HandleCourierWebhookAsync(string provider, System.Text.Json.JsonElement payload)
        {
            string? jobId = ExtractWebhookJobId(payload);
            if (string.IsNullOrWhiteSpace(jobId))
                return Ok(ApiResponse<object>.SuccessResponse(new { ignored = true, reason = "No job id in payload" }, "Webhook ignored."));

            var order = await _db.BcpProductOrders.FirstOrDefaultAsync(o => o.ExternalCourierJobId == jobId);
            if (order == null)
                return Ok(ApiResponse<object>.SuccessResponse(new { ignored = true, jobId }, "No matching order."));

            var synced = await SyncAndApplyCourierStatusAsync(order, provider, jobId);
            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                synced,
                order.OrderNumber,
                order.CourierStatus,
                orderStatus = order.OrderStatus.ToString()
            }, "Courier webhook processed."));
        }

        private static string? ExtractWebhookJobId(System.Text.Json.JsonElement el)
        {
            if (el.ValueKind != System.Text.Json.JsonValueKind.Object) return null;
            if (el.TryGetProperty("data", out var dataEl) && dataEl.ValueKind == System.Text.Json.JsonValueKind.Object)
            {
                var nested = ExtractWebhookJobId(dataEl);
                if (!string.IsNullOrWhiteSpace(nested)) return nested;
            }
            if (el.TryGetProperty("job", out var jobEl) && jobEl.ValueKind == System.Text.Json.JsonValueKind.Object)
            {
                var nested = ExtractWebhookJobId(jobEl);
                if (!string.IsNullOrWhiteSpace(nested)) return nested;
            }
            foreach (var key in new[] { "job_id", "jobId", "id" })
            {
                if (el.TryGetProperty(key, out var valEl) && valEl.ValueKind != System.Text.Json.JsonValueKind.Null)
                {
                    var s = valEl.ToString().Trim();
                    if (!string.IsNullOrWhiteSpace(s)) return s;
                }
            }
            return null;
        }

        private async Task<bool> SyncAndApplyCourierStatusAsync(BcpProductOrder order, string provider, string externalJobId)
        {
            if (_courierService == null) return false;
            try
            {
                var delCfg = await _db.BcpTenantDeliverySettings.AsNoTracking().FirstOrDefaultAsync();
                if (delCfg == null) return false;

                var statusRes = await _courierService.GetJobStatusAsync(delCfg, provider, externalJobId);
                if (!statusRes.Success) return false;

                var prevCourierStatus = order.CourierStatus;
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

                if (!string.Equals(prevCourierStatus, order.CourierStatus, StringComparison.OrdinalIgnoreCase))
                {
                    if (_notificationDispatcher != null && (order.CourierStatus is "Out for Delivery" or "Delivered"))
                    {
                        bool hasEmail = !string.IsNullOrWhiteSpace(order.CustomerEmail) && !string.Equals(order.CustomerEmail, "walkin@counter.local", StringComparison.OrdinalIgnoreCase);
                        bool hasPhone = !string.IsNullOrWhiteSpace(order.CustomerPhone);
                        bool hasUser = !string.IsNullOrWhiteSpace(order.CustomerUserId);
                        if (hasEmail || hasPhone || hasUser)
                        {
                            var channels = NotificationChannels.None;
                            if (hasEmail) channels |= NotificationChannels.Email;
                            if (hasPhone) channels |= NotificationChannels.Sms | NotificationChannels.WhatsApp;
                            if (hasUser) channels |= NotificationChannels.InApp | NotificationChannels.Push;

                            string title = order.CourierStatus == "Delivered"
                                ? $"Order #{order.OrderNumber} Delivered"
                                : $"Order #{order.OrderNumber} is Out for Delivery";
                            string msg = order.CourierStatus == "Delivered"
                                ? $"Your order #{order.OrderNumber} has been delivered. Thank you for shopping with us!"
                                : $"Your {order.CourierProvider} rider has picked up order #{order.OrderNumber} and is on the way!{(string.IsNullOrWhiteSpace(order.CourierTrackingUrl) ? "" : " Track live: " + order.CourierTrackingUrl)}";

                            try
                            {
                                await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                                {
                                    TargetType = NotificationDispatchTarget.SingleUser,
                                    TargetUserId = order.CustomerUserId,
                                    RecipientEmail = hasEmail ? order.CustomerEmail : null,
                                    RecipientName = order.CustomerName,
                                    TenantKey = _tenantProvider?.CurrentTenant,
                                    Title = title,
                                    Message = msg,
                                    EmailSubject = title,
                                    SmsMessage = msg.Length > 155 ? msg.Substring(0, 152) + "..." : msg,
                                    WhatsAppMessage = $"*{title}*\n{msg}",
                                    ActionUrl = $"/store/track/{order.OrderNumber}",
                                    Module = "Commerce",
                                    Icon = "local_shipping",
                                    Severity = NotificationSeverity.Success,
                                    Channels = channels,
                                    SendEmailCopy = hasEmail
                                });
                            }
                            catch { }
                        }
                    }

                    var tenantKey = _tenantProvider?.CurrentTenant ?? HttpContext.Request.Headers["X-Tenant-Key"].ToString();
                    if (!string.IsNullOrWhiteSpace(tenantKey) && _hub != null)
                    {
                        try
                        {
                            await _hub.Clients.Group($"tenant:{tenantKey}").SendAsync("StoreOrderStatusUpdated", new
                            {
                                order.Id,
                                order.OrderNumber,
                                orderStatus = order.OrderStatus.ToString(),
                                paymentStatus = order.PaymentStatus.ToString(),
                                order.CourierStatus,
                                order.CourierTrackingUrl
                            });
                        }
                        catch { }
                    }
                }

                return true;
            }
            catch
            {
                return false;
            }
        }

        /// <summary>
        /// Secure public lookup by short PickupCode (e.g. "U44") verified with the buyer's email or phone number.
        /// </summary>
        [HttpGet("track-lookup")]
        [AllowAnonymous]
        public async Task<IActionResult> TrackOrderByPickupCode([FromQuery] string? pickupCode, [FromQuery] string? contact)
        {
            var cleanCode = (pickupCode ?? string.Empty).Trim().TrimStart('#').ToLower();
            var cleanContact = (contact ?? string.Empty).Trim().ToLower();

            if (string.IsNullOrWhiteSpace(cleanCode) || string.IsNullOrWhiteSpace(cleanContact))
                return BadRequest(ApiResponse<object>.FailureResponse("Please enter both your pickup code and your email or phone number."));

            var candidates = await _db.BcpProductOrders
                .AsNoTracking()
                .Include(o => o.Items)
                .Where(o => o.PickupCode != null && o.PickupCode.ToLower() == cleanCode)
                .OrderByDescending(o => o.CreatedAtUtc)
                .Take(10)
                .ToListAsync();

            var cleanDigits = new string(cleanContact.Where(char.IsDigit).ToArray());
            var match = candidates.FirstOrDefault(o =>
                (!string.IsNullOrWhiteSpace(o.CustomerEmail) && o.CustomerEmail.Trim().ToLower() == cleanContact) ||
                (!string.IsNullOrWhiteSpace(o.CustomerPhone) && cleanDigits.Length >= 4 &&
                 new string(o.CustomerPhone.Where(char.IsDigit).ToArray()).EndsWith(cleanDigits, StringComparison.Ordinal)));

            if (match == null)
                return NotFound(ApiResponse<object>.FailureResponse("No order matched that pickup code and contact details."));

            return Ok(ApiResponse<object>.SuccessResponse(await BuildPublicTrackPayloadAsync(match), "Order tracking retrieved."));
        }

        private async Task<object> BuildPublicTrackPayloadAsync(BcpProductOrder order)
        {
            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            return new
            {
                order.OrderNumber,
                order.PickupCode,
                order.PaymentReference,
                order.FulfillmentType,
                order.CustomerName,
                order.Subtotal,
                order.DiscountAmount,
                order.CouponCode,
                order.ShippingFee,
                order.TaxAmount,
                order.TotalAmount,
                order.RefundedAmount,
                order.RefundReason,
                currencyCode = string.IsNullOrWhiteSpace(order.Currency) ? currCode : order.Currency,
                currencySymbol = currSymbol,
                orderStatus = order.OrderStatus.ToString(),
                paymentStatus = order.PaymentStatus.ToString(),
                order.PaymentProvider,
                order.CourierProvider,
                order.CourierStatus,
                order.CourierTrackingUrl,
                order.CreatedAtUtc,
                order.FulfilledAtUtc,
                items = order.Items.Select(i => new { i.ProductTitle, i.Quantity, i.UnitPrice, lineTotal = i.TotalPrice })
            };
        }

        /// <summary>
        /// Retrieves order history for the currently authenticated Customer or User.
        /// </summary>
        [HttpGet("my-orders")]
        [Authorize]
        [AllowMemberAccess]
        public async Task<IActionResult> GetMyOrders()
        {
            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var userEmail = User.FindFirstValue(ClaimTypes.Email)?.ToLowerInvariant();

            var orders = await _db.BcpProductOrders
                .AsNoTracking()
                .Include(o => o.Items)
                .Where(o => (userId != null && o.CustomerUserId == userId)
                         || (userEmail != null && o.CustomerEmail.ToLower() == userEmail))
                .OrderByDescending(o => o.CreatedAtUtc)
                .Take(50)
                .ToListAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                currencyCode = currCode,
                currencySymbol = currSymbol,
                orders = orders.Select(o => new
                {
                    o.OrderNumber,
                    o.PickupCode,
                    o.FulfillmentType,
                    o.TotalAmount,
                    o.RefundedAmount,
                    orderStatus = o.OrderStatus.ToString(),
                    paymentStatus = o.PaymentStatus.ToString(),
                    o.CourierTrackingUrl,
                    o.CreatedAtUtc,
                    items = o.Items.Select(i => new { i.ProductTitle, i.Quantity, i.UnitPrice, lineTotal = i.TotalPrice })
                })
            }, "Customer orders retrieved."));
        }

        /// <summary>
        /// Retrieves the signed-in Store Customer's profile details and latest saved delivery address.
        /// </summary>
        [HttpGet("my-profile")]
        [Authorize]
        [AllowMemberAccess]
        public async Task<IActionResult> GetMyProfile()
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var userEmail = User.FindFirstValue(ClaimTypes.Email);

            Profile? user = null;
            if (!string.IsNullOrWhiteSpace(userId))
                user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId);
            if (user == null && !string.IsNullOrWhiteSpace(userEmail))
                user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Email != null && u.Email.ToLower() == userEmail.ToLower());

            if (user == null)
                return NotFound(ApiResponse<object>.FailureResponse("Customer profile not found."));

            var latestDeliveryOrder = await _db.BcpProductOrders
                .AsNoTracking()
                .Where(o => (o.CustomerUserId == user.Id || (user.Email != null && o.CustomerEmail.ToLower() == user.Email.ToLower()))
                         && !string.IsNullOrWhiteSpace(o.ShippingAddressLine1))
                .OrderByDescending(o => o.CreatedAtUtc)
                .FirstOrDefaultAsync();

            var fullName = $"{user.FirstName} {user.LastName}".Trim();
            if (string.IsNullOrWhiteSpace(fullName)) fullName = user.Email ?? user.UserName ?? "Customer";
            var savedAddresses = ReadSavedAddresses(user);

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                id = user.Id,
                firstName = user.FirstName ?? string.Empty,
                lastName = user.LastName ?? string.Empty,
                fullName,
                email = user.Email ?? string.Empty,
                phoneNumber = user.PhoneNumber ?? string.Empty,
                lastLoginUtc = user.LastLogin,
                savedAddresses,
                lastDeliveryAddress = latestDeliveryOrder == null ? null : new
                {
                    addressLine1 = latestDeliveryOrder.ShippingAddressLine1,
                    addressLine2 = latestDeliveryOrder.ShippingAddressLine2,
                    city = latestDeliveryOrder.ShippingCity,
                    state = latestDeliveryOrder.ShippingState,
                    postalCode = latestDeliveryOrder.ShippingPostalCode,
                    country = latestDeliveryOrder.ShippingCountry
                }
            }, "Customer profile retrieved."));
        }

        /// <summary>
        /// Updates the signed-in Store Customer's name and phone number.
        /// </summary>
        [HttpPut("my-profile")]
        [Authorize]
        [AllowMemberAccess]
        public async Task<IActionResult> UpdateMyProfile([FromBody] StoreCustomerProfileUpdateDto dto)
        {
            if (dto == null)
                return BadRequest(ApiResponse<object>.FailureResponse("Profile data is required."));

            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (string.IsNullOrWhiteSpace(userId))
                return Unauthorized(ApiResponse<object>.FailureResponse("Please sign in to update your profile."));

            var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == userId);
            if (user == null)
                return NotFound(ApiResponse<object>.FailureResponse("Customer profile not found."));

            user.FirstName = dto.FirstName?.Trim();
            user.LastName = dto.LastName?.Trim();
            user.PhoneNumber = dto.PhoneNumber?.Trim();

            await _db.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                firstName = user.FirstName ?? string.Empty,
                lastName = user.LastName ?? string.Empty,
                phoneNumber = user.PhoneNumber ?? string.Empty
            }, "Profile updated successfully."));
        }

        private async Task<Profile?> GetCurrentStoreUserAsync(bool asTracking = false)
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var userEmail = User.FindFirstValue(ClaimTypes.Email);
            IQueryable<Profile> q = asTracking ? _db.Users : _db.Users.AsNoTracking();
            Profile? user = null;
            if (!string.IsNullOrWhiteSpace(userId))
                user = await q.FirstOrDefaultAsync(u => u.Id == userId);
            if (user == null && !string.IsNullOrWhiteSpace(userEmail))
                user = await q.FirstOrDefaultAsync(u => u.Email != null && u.Email.ToLower() == userEmail.ToLower());
            return user;
        }

        private static List<StoreCustomerAddressDto> ReadSavedAddresses(Profile user)
        {
            if (string.IsNullOrWhiteSpace(user.CustomAttributesJson))
                return new List<StoreCustomerAddressDto>();

            try
            {
                var root = System.Text.Json.Nodes.JsonNode.Parse(user.CustomAttributesJson)?.AsObject();
                var arrNode = root?["deliveryAddresses"];
                if (arrNode == null) return new List<StoreCustomerAddressDto>();

                var list = System.Text.Json.JsonSerializer.Deserialize<List<StoreCustomerAddressDto>>(
                    arrNode.ToJsonString(),
                    new System.Text.Json.JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                return list ?? new List<StoreCustomerAddressDto>();
            }
            catch
            {
                return new List<StoreCustomerAddressDto>();
            }
        }

        private static void WriteSavedAddresses(Profile user, List<StoreCustomerAddressDto> addresses)
        {
            System.Text.Json.Nodes.JsonObject root;
            try
            {
                root = (!string.IsNullOrWhiteSpace(user.CustomAttributesJson)
                    ? System.Text.Json.Nodes.JsonNode.Parse(user.CustomAttributesJson)?.AsObject()
                    : null) ?? new System.Text.Json.Nodes.JsonObject();
            }
            catch
            {
                root = new System.Text.Json.Nodes.JsonObject();
            }

            var jsonOpts = new System.Text.Json.JsonSerializerOptions { PropertyNamingPolicy = System.Text.Json.JsonNamingPolicy.CamelCase };
            root["deliveryAddresses"] = System.Text.Json.JsonSerializer.SerializeToNode(addresses, jsonOpts);
            user.CustomAttributesJson = root.ToJsonString();
        }

        /// <summary>
        /// Retrieves the signed-in Store Customer's saved delivery addresses.
        /// </summary>
        [HttpGet("my-addresses")]
        [Authorize]
        [AllowMemberAccess]
        public async Task<IActionResult> GetMyAddresses()
        {
            var user = await GetCurrentStoreUserAsync(false);
            if (user == null)
                return Unauthorized(ApiResponse<object>.FailureResponse("Please sign in to view saved addresses."));

            return Ok(ApiResponse<object>.SuccessResponse(ReadSavedAddresses(user), "Saved delivery addresses retrieved."));
        }

        /// <summary>
        /// Adds a new titled delivery address to the signed-in Store Customer's address book.
        /// </summary>
        [HttpPost("my-addresses")]
        [Authorize]
        [AllowMemberAccess]
        public async Task<IActionResult> AddMyAddress([FromBody] StoreCustomerAddressDto dto)
        {
            if (dto == null || string.IsNullOrWhiteSpace(dto.Title) || string.IsNullOrWhiteSpace(dto.AddressLine1) || string.IsNullOrWhiteSpace(dto.City) || string.IsNullOrWhiteSpace(dto.PostalCode))
                return BadRequest(ApiResponse<object>.FailureResponse("Address title, street address, city, and postal code are required."));

            var user = await GetCurrentStoreUserAsync(true);
            if (user == null)
                return Unauthorized(ApiResponse<object>.FailureResponse("Please sign in to save addresses."));

            var list = ReadSavedAddresses(user);
            var item = new StoreCustomerAddressDto
            {
                Id = Guid.NewGuid().ToString("N"),
                Title = dto.Title.Trim(),
                RecipientName = dto.RecipientName?.Trim() ?? string.Empty,
                RecipientPhone = dto.RecipientPhone?.Trim() ?? string.Empty,
                AddressLine1 = dto.AddressLine1.Trim(),
                AddressLine2 = dto.AddressLine2?.Trim() ?? string.Empty,
                City = dto.City.Trim(),
                State = dto.State?.Trim() ?? string.Empty,
                PostalCode = dto.PostalCode.Trim(),
                Country = dto.Country?.Trim() ?? string.Empty,
                DeliveryInstructions = dto.DeliveryInstructions?.Trim() ?? string.Empty,
                IsDefault = dto.IsDefault || list.Count == 0
            };

            if (item.IsDefault)
            {
                foreach (var a in list) a.IsDefault = false;
            }
            list.Add(item);
            WriteSavedAddresses(user, list);
            await _db.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(list, "Delivery address saved."));
        }

        /// <summary>
        /// Updates an existing saved delivery address for the signed-in Store Customer.
        /// </summary>
        [HttpPut("my-addresses/{id}")]
        [Authorize]
        [AllowMemberAccess]
        public async Task<IActionResult> UpdateMyAddress(string id, [FromBody] StoreCustomerAddressDto dto)
        {
            if (dto == null || string.IsNullOrWhiteSpace(dto.Title) || string.IsNullOrWhiteSpace(dto.AddressLine1) || string.IsNullOrWhiteSpace(dto.City) || string.IsNullOrWhiteSpace(dto.PostalCode))
                return BadRequest(ApiResponse<object>.FailureResponse("Address title, street address, city, and postal code are required."));

            var user = await GetCurrentStoreUserAsync(true);
            if (user == null)
                return Unauthorized(ApiResponse<object>.FailureResponse("Please sign in to update addresses."));

            var list = ReadSavedAddresses(user);
            var existing = list.FirstOrDefault(a => string.Equals(a.Id, id, StringComparison.OrdinalIgnoreCase));
            if (existing == null)
                return NotFound(ApiResponse<object>.FailureResponse("Delivery address not found."));

            existing.Title = dto.Title.Trim();
            existing.RecipientName = dto.RecipientName?.Trim() ?? string.Empty;
            existing.RecipientPhone = dto.RecipientPhone?.Trim() ?? string.Empty;
            existing.AddressLine1 = dto.AddressLine1.Trim();
            existing.AddressLine2 = dto.AddressLine2?.Trim() ?? string.Empty;
            existing.City = dto.City.Trim();
            existing.State = dto.State?.Trim() ?? string.Empty;
            existing.PostalCode = dto.PostalCode.Trim();
            existing.Country = dto.Country?.Trim() ?? string.Empty;
            existing.DeliveryInstructions = dto.DeliveryInstructions?.Trim() ?? string.Empty;

            if (dto.IsDefault)
            {
                foreach (var a in list) a.IsDefault = false;
                existing.IsDefault = true;
            }
            else if (!list.Any(a => a.IsDefault) && list.Count > 0)
            {
                list[0].IsDefault = true;
            }

            WriteSavedAddresses(user, list);
            await _db.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(list, "Delivery address updated."));
        }

        /// <summary>
        /// Sets one of the signed-in Store Customer's saved addresses as the default delivery address.
        /// </summary>
        [HttpPut("my-addresses/{id}/default")]
        [Authorize]
        [AllowMemberAccess]
        public async Task<IActionResult> SetDefaultMyAddress(string id)
        {
            var user = await GetCurrentStoreUserAsync(true);
            if (user == null)
                return Unauthorized(ApiResponse<object>.FailureResponse("Please sign in to update addresses."));

            var list = ReadSavedAddresses(user);
            var target = list.FirstOrDefault(a => string.Equals(a.Id, id, StringComparison.OrdinalIgnoreCase));
            if (target == null)
                return NotFound(ApiResponse<object>.FailureResponse("Delivery address not found."));

            foreach (var a in list) a.IsDefault = false;
            target.IsDefault = true;
            WriteSavedAddresses(user, list);
            await _db.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(list, "Default delivery address updated."));
        }

        /// <summary>
        /// Deletes a saved delivery address from the signed-in Store Customer's address book.
        /// </summary>
        [HttpDelete("my-addresses/{id}")]
        [Authorize]
        [AllowMemberAccess]
        public async Task<IActionResult> DeleteMyAddress(string id)
        {
            var user = await GetCurrentStoreUserAsync(true);
            if (user == null)
                return Unauthorized(ApiResponse<object>.FailureResponse("Please sign in to delete addresses."));

            var list = ReadSavedAddresses(user);
            var removed = list.RemoveAll(a => string.Equals(a.Id, id, StringComparison.OrdinalIgnoreCase));
            if (removed == 0)
                return NotFound(ApiResponse<object>.FailureResponse("Delivery address not found."));

            if (list.Count > 0 && !list.Any(a => a.IsDefault))
                list[0].IsDefault = true;

            WriteSavedAddresses(user, list);
            await _db.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(list, "Delivery address removed."));
        }

        /// <summary>
        /// Retrieves the signed-in Store Customer's coupon redemption history and total savings.
        /// </summary>
        [HttpGet("my-coupons")]
        [Authorize]
        [AllowMemberAccess]
        public async Task<IActionResult> GetMyCouponHistory()
        {
            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var userEmail = User.FindFirstValue(ClaimTypes.Email)?.ToLowerInvariant();

            var customerOrderIds = await _db.BcpProductOrders
                .AsNoTracking()
                .Where(o => (userId != null && o.CustomerUserId == userId)
                         || (userEmail != null && o.CustomerEmail.ToLower() == userEmail))
                .Select(o => o.Id)
                .ToListAsync();

            var redemptions = await _db.BcpStoreCouponRedemptions
                .AsNoTracking()
                .Include(r => r.Coupon)
                .Where(r => (userEmail != null && r.CustomerEmail.ToLower() == userEmail)
                         || (r.BcpProductOrderId.HasValue && customerOrderIds.Contains(r.BcpProductOrderId.Value)))
                .OrderByDescending(r => r.RedeemedAtUtc)
                .Take(100)
                .ToListAsync();

            var totalSavings = redemptions.Sum(r => r.DiscountApplied);

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                currencyCode = currCode,
                currencySymbol = currSymbol,
                totalSavings,
                redemptions = redemptions.Select(r => new
                {
                    id = r.Id,
                    couponCode = r.CouponCode,
                    couponTitle = r.Coupon?.Title ?? r.CouponCode,
                    couponScope = r.Coupon?.CouponScope ?? "OverallOrder",
                    orderNumber = r.OrderNumber,
                    discountApplied = r.DiscountApplied,
                    redeemedAtUtc = r.RedeemedAtUtc
                })
            }, "Customer coupon history retrieved."));
        }

        /// <summary>
        /// Retrieves the signed-in Store Customer's payment and refund transaction history.
        /// </summary>
        [HttpGet("my-transactions")]
        [Authorize]
        [AllowMemberAccess]
        public async Task<IActionResult> GetMyTransactions()
        {
            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var userEmail = User.FindFirstValue(ClaimTypes.Email)?.ToLowerInvariant();

            var orders = await _db.BcpProductOrders
                .AsNoTracking()
                .Where(o => (userId != null && o.CustomerUserId == userId)
                         || (userEmail != null && o.CustomerEmail.ToLower() == userEmail))
                .OrderByDescending(o => o.CreatedAtUtc)
                .Take(100)
                .ToListAsync();

            var totalSpent = orders
                .Where(o => o.OrderStatus != ProductOrderStatus.Cancelled)
                .Sum(o => Math.Max(0m, o.TotalAmount - o.RefundedAmount));

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                currencyCode = currCode,
                currencySymbol = currSymbol,
                totalSpent,
                transactions = orders.Select(o => new
                {
                    orderNumber = o.OrderNumber,
                    paymentReference = o.PaymentReference,
                    paymentProvider = o.PaymentProvider,
                    paymentStatus = o.PaymentStatus.ToString(),
                    orderStatus = o.OrderStatus.ToString(),
                    subtotal = o.Subtotal,
                    shippingFee = o.ShippingFee,
                    discountAmount = o.DiscountAmount,
                    couponCode = o.CouponCode,
                    taxAmount = o.TaxAmount,
                    totalAmount = o.TotalAmount,
                    refundedAmount = o.RefundedAmount,
                    netPaid = Math.Max(0m, o.TotalAmount - o.RefundedAmount),
                    createdAtUtc = o.CreatedAtUtc
                })
            }, "Customer transactions retrieved."));
        }

        /// <summary>
        /// Changes the password for the signed-in Store Customer directly within the Storefront UI.
        /// </summary>
        [HttpPost("change-password")]
        [Authorize]
        [AllowMemberAccess]
        public async Task<IActionResult> ChangeMyPassword([FromBody] StoreCustomerChangePasswordDto dto)
        {
            if (dto == null || string.IsNullOrWhiteSpace(dto.CurrentPassword) || string.IsNullOrWhiteSpace(dto.NewPassword))
                return BadRequest(ApiResponse<object>.FailureResponse("Current password and new password are required."));

            if (dto.NewPassword.Length < 6)
                return BadRequest(ApiResponse<object>.FailureResponse("New password must be at least 6 characters long."));

            if (_userManager == null)
                return StatusCode(500, ApiResponse<object>.FailureResponse("Identity service is unavailable."));

            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            var user = !string.IsNullOrWhiteSpace(userId) ? await _userManager.FindByIdAsync(userId) : null;
            if (user == null)
                return Unauthorized(ApiResponse<object>.FailureResponse("Customer account not found."));

            var result = await _userManager.ChangePasswordAsync(user, dto.CurrentPassword, dto.NewPassword);
            if (!result.Succeeded)
            {
                var err = string.Join(" ", result.Errors.Select(e => e.Description));
                return BadRequest(ApiResponse<object>.FailureResponse(string.IsNullOrWhiteSpace(err) ? "Failed to change password." : err));
            }

            return Ok(ApiResponse<object>.SuccessResponse(new { changed = true }, "Password changed successfully."));
        }

        /// <summary>
        /// Lightweight in-memory storefront visitor heartbeat (zero SQL writes).
        /// Tracks live shoppers, current page, cart items/value, and daily visit->cart->checkout funnel.
        /// </summary>
        [HttpPost("heartbeat")]
        [AllowAnonymous]
        public async Task<IActionResult> Heartbeat([FromBody] StoreVisitorHeartbeatDto dto)
        {
            var tenantKey = _tenantProvider?.CurrentTenant ?? HttpContext.Request.Headers["X-Tenant-Key"].ToString();
            if (_presenceService != null && !string.IsNullOrWhiteSpace(tenantKey) && dto != null && !string.IsNullOrWhiteSpace(dto.SessionId))
            {
                var isAuth = User?.Identity?.IsAuthenticated == true;
                var userName = isAuth
                    ? (User?.FindFirstValue(ClaimTypes.Name) ?? User?.FindFirstValue(ClaimTypes.Email))
                    : dto.VisitorName;

                var req = HttpContext.Request;
                string? cityHdr = req.Headers["CF-IPCity"].FirstOrDefault()
                               ?? req.Headers["X-AppEngine-City"].FirstOrDefault()
                               ?? req.Headers["CloudFront-Viewer-City"].FirstOrDefault();
                string? regionHdr = req.Headers["CF-Region"].FirstOrDefault()
                                 ?? req.Headers["CloudFront-Viewer-Country-Region-Name"].FirstOrDefault();
                string? countryHdr = req.Headers["CF-IPCountry"].FirstOrDefault()
                                  ?? req.Headers["CloudFront-Viewer-Country"].FirstOrDefault()
                                  ?? req.Headers["X-Country-Code"].FirstOrDefault();
                string? clientIp = req.Headers["CF-Connecting-IP"].FirstOrDefault()
                                ?? req.Headers["X-Forwarded-For"].FirstOrDefault()
                                ?? HttpContext.Connection.RemoteIpAddress?.ToString();
                string? ua = req.Headers["User-Agent"].FirstOrDefault();

                await _presenceService.RecordHeartbeatAsync(
                    _db,
                    dto.SessionId,
                    userName,
                    dto.CurrentPath,
                    dto.PageTitle,
                    dto.CartItemCount,
                    dto.CartValue,
                    isAuth,
                    cityHdr,
                    regionHdr,
                    countryHdr,
                    clientIp,
                    ua,
                    dto.TimeZone,
                    dto.Locale,
                    dto.Referrer,
                    dto.CartSummary);

                if (_hub != null)
                {
                    try
                    {
                        var today = DateTime.UtcNow.Date;
                        var snap = await _presenceService.GetRangeSnapshotAsync(_db, today, today.AddDays(1).AddTicks(-1));
                        await _hub.Clients.Group($"tenant_{tenantKey.Trim().ToLowerInvariant()}").SendAsync("StorePresenceUpdated", new
                        {
                            activeVisitors = snap.ActiveVisitors,
                            todaySessions = snap.RangeSessions,
                            todayVisits = snap.RangeVisits,
                            todayAddedToCart = snap.RangeAddedToCart,
                            todayReachedCheckout = snap.RangeReachedCheckout
                        });
                    }
                    catch { }
                }
            }

            return Ok(ApiResponse<object>.SuccessResponse(new { ok = true }));
        }
    }

    /// <summary>Request DTO for public Store delivery quote lookup.</summary>
    public class StoreDeliveryQuoteRequestDto
    {
        public string? AddressLine1 { get; set; }
        public string? City { get; set; }
        public string? PostalCode { get; set; }
        public string? Country { get; set; }
        public double? CustomerLatitude { get; set; }
        public double? CustomerLongitude { get; set; }
        public decimal Subtotal { get; set; }
        public string? PreferredCourierProvider { get; set; }
    }

    /// <summary>Request DTO for validating a store coupon at checkout.</summary>
    public class StoreValidateCouponRequestDto
    {
        public string CouponCode { get; set; } = string.Empty;
        public decimal Subtotal { get; set; }
        public decimal DeliveryFee { get; set; }
        public decimal TaxAmount { get; set; }
        public string FulfillmentType { get; set; } = "ClickAndCollect";
        public string? CustomerEmail { get; set; }
    }

    /// <summary>Request DTO for public Storefront checkout.</summary>
    public class StorePublicCheckoutDto
    {
        public string CustomerName { get; set; } = string.Empty;
        public string CustomerEmail { get; set; } = string.Empty;
        public string? CustomerPhone { get; set; }
        public string? CustomerOrderNotes { get; set; }
        public string FulfillmentType { get; set; } = "ClickAndCollect";
        public string? ShippingAddressLine1 { get; set; }
        public string? ShippingAddressLine2 { get; set; }
        public string? ShippingCity { get; set; }
        public string? ShippingState { get; set; }
        public string? ShippingPostalCode { get; set; }
        public string? ShippingCountry { get; set; }
        public double? CustomerLatitude { get; set; }
        public double? CustomerLongitude { get; set; }
        public string? SessionId { get; set; }
        public string? CouponCode { get; set; }
        public string PaymentProvider { get; set; } = "CashAtCounter";
        public string? SelectedCourierProvider { get; set; }
        public string? CallbackUrl { get; set; }
        public string? CancelUrl { get; set; }
        public bool PreferInline { get; set; } = true;
        public string? AccountPassword { get; set; }
        public bool SaveDeliveryAddress { get; set; }
        public string? DeliveryAddressTitle { get; set; }
        public List<PosSaleItemDto> Items { get; set; } = new();
    }

    public class StoreVerifyCheckoutPaymentDto
    {
        public Guid? OrderId { get; set; }
        public string Provider { get; set; } = string.Empty;
        public string? Reference { get; set; }
        public string? SessionId { get; set; }
        public string? TransactionId { get; set; }
    }

    public class StoreRedirectFallbackDto
    {
        public Guid OrderId { get; set; }
        public string? CallbackUrl { get; set; }
    }

    /// <summary>Lightweight heartbeat payload sent by storefront pages for real-time live visitor presence.</summary>
    public class StoreVisitorHeartbeatDto
    {
        /// <summary>Client-generated browser session ID.</summary>
        public string SessionId { get; set; } = string.Empty;
        /// <summary>Optional authenticated or locally remembered buyer display name.</summary>
        public string? VisitorName { get; set; }
        /// <summary>Active route path on the storefront.</summary>
        public string? CurrentPath { get; set; }
        /// <summary>Human-friendly page or product title.</summary>
        public string? PageTitle { get; set; }
        /// <summary>Total item quantity currently in cart.</summary>
        public int CartItemCount { get; set; }
        /// <summary>Total monetary value currently in cart.</summary>
        public decimal CartValue { get; set; }
        /// <summary>Browser IANA timezone (e.g. "Europe/London", "Africa/Lagos").</summary>
        public string? TimeZone { get; set; }
        /// <summary>Browser locale tag (e.g. "en-GB", "en-NG").</summary>
        public string? Locale { get; set; }
        /// <summary>External traffic referrer or UTM source.</summary>
        public string? Referrer { get; set; }
        /// <summary>Brief preview of items inside the shopper's cart.</summary>
        public string? CartSummary { get; set; }
    }

    /// <summary>Request DTO for updating Store Customer profile information.</summary>
    public class StoreCustomerProfileUpdateDto
    {
        /// <summary>Customer first name.</summary>
        public string? FirstName { get; set; }
        /// <summary>Customer last name.</summary>
        public string? LastName { get; set; }
        /// <summary>Customer contact phone number.</summary>
        public string? PhoneNumber { get; set; }
    }

    /// <summary>Request DTO for Store Customer password change.</summary>
    public class StoreCustomerChangePasswordDto
    {
        /// <summary>Current account password.</summary>
        public string CurrentPassword { get; set; } = string.Empty;
        /// <summary>Desired new account password.</summary>
        public string NewPassword { get; set; } = string.Empty;
    }

    /// <summary>Represents a titled delivery address saved in a Store Customer's address book.</summary>
    public class StoreCustomerAddressDto
    {
        /// <summary>Unique identifier of the saved address.</summary>
        public string Id { get; set; } = string.Empty;
        /// <summary>Short label for the address (e.g., Home, Office, Mom's House).</summary>
        public string Title { get; set; } = string.Empty;
        /// <summary>Optional recipient full name when delivering to someone else.</summary>
        public string? RecipientName { get; set; }
        /// <summary>Optional recipient contact phone number.</summary>
        public string? RecipientPhone { get; set; }
        /// <summary>Street address line 1.</summary>
        public string AddressLine1 { get; set; } = string.Empty;
        /// <summary>Optional apartment, suite, or building details.</summary>
        public string? AddressLine2 { get; set; }
        /// <summary>City or town name.</summary>
        public string City { get; set; } = string.Empty;
        /// <summary>Optional state, county, or province.</summary>
        public string? State { get; set; }
        /// <summary>Postal or ZIP code.</summary>
        public string PostalCode { get; set; } = string.Empty;
        /// <summary>Optional country name.</summary>
        public string? Country { get; set; }
        /// <summary>Optional delivery notes or gate/buzzer instructions.</summary>
        public string? DeliveryInstructions { get; set; }
        /// <summary>Indicates whether this address is the customer's default delivery address.</summary>
        public bool IsDefault { get; set; }
    }
}
