using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Ozikol_BCC.Api.Authorization;
using Ozikol_BCC.Api.Attributes;
using Ozikol_BCC.Api.Filters;
using Ozikol_BCC.Api.Models;
using Ozikol_BCC.Api.Services;
using Ozikol_BCC.Domain.Constants;
using Ozikol_BCC.Domain.Models;
using Ozikol_BCC.Persistence.EF.SQL;
using Ozikol_BCC.Persistence.EF.SQL.Infrastructure;
using static Ozikol_BCC.Domain.Enum.Enum;

namespace Ozikol_BCC.Api.Controllers
{
    /// <summary>
    /// Administrative API controller for Store operating mode (Landing Page vs /store Page),
    /// plug-and-play payment gateway credentials, delivery/pickup rules, and global tax &amp; refund policy.
    /// </summary>
    [ApiController]
    [Route("api/[controller]")]
    [RequireFeature("bcp-store-ecommerce")]
    [Authorize(Policy = AuthPolicies.CommerceStudio)]
    [InvalidateTenantCache("store", "website")]
    [Tags("Store Studio - Settings, Payment Gateways & Delivery")]
    public class StoreSettingsApiController : ControllerBase
    {
        private const string MaskedPlaceholder = "••••••••";
        private readonly DashboardDbContext _db;
        private readonly IDataProtector _protector;
        private readonly FreeDistanceDeliveryService? _distanceService;
        private readonly IHttpClientFactory? _httpClientFactory;

        /// <summary>
        /// Initializes a new instance of the <see cref="StoreSettingsApiController"/> class.
        /// </summary>
        /// <param name="db">Tenant database context.</param>
        /// <param name="dataProtectionProvider">ASP.NET Core Data Protection provider for encrypting gateway secrets at rest.</param>
        /// <param name="distanceService">Optional free geocoding &amp; distance service for resolving store dispatch coordinates.</param>
        /// <param name="httpClientFactory">Optional HTTP client factory for testing gateway &amp; courier connections.</param>
        public StoreSettingsApiController(
            DashboardDbContext db,
            IDataProtectionProvider dataProtectionProvider,
            FreeDistanceDeliveryService? distanceService = null,
            IHttpClientFactory? httpClientFactory = null)
        {
            _db = db;
            _protector = dataProtectionProvider.CreateProtector("Ozikol.Store.Credentials.v1");
            _distanceService = distanceService;
            _httpClientFactory = httpClientFactory;
        }

        private string? ProtectSecret(string? rawValue, string? existingEncrypted)
        {
            if (string.IsNullOrWhiteSpace(rawValue)) return existingEncrypted;
            if (rawValue.Trim() == MaskedPlaceholder) return existingEncrypted;
            return _protector.Protect(rawValue.Trim());
        }

        private string ResolveSecretForTest(string? rawValue, string? existingEncrypted)
        {
            if (!string.IsNullOrWhiteSpace(rawValue) && rawValue.Trim() != MaskedPlaceholder)
                return rawValue.Trim();
            if (string.IsNullOrWhiteSpace(existingEncrypted)) return string.Empty;
            try { return _protector.Unprotect(existingEncrypted.Trim()); }
            catch { return existingEncrypted.Trim(); }
        }

        private static string MaskIfSet(string? value) =>
            string.IsNullOrWhiteSpace(value) ? string.Empty : MaskedPlaceholder;

        /// <summary>
        /// Maps a <see cref="StoreSupportedProductTypes"/> bitmask into ordered <see cref="ProductType"/> integer values.
        /// </summary>
        public static List<int> ResolveEnabledProductTypes(StoreSupportedProductTypes flags)
        {
            var list = new List<int>();
            if (flags.HasFlag(StoreSupportedProductTypes.Physical) || flags.HasFlag(StoreSupportedProductTypes.FoodAndBeverage))
                list.Add((int)ProductType.Physical);
            if (flags.HasFlag(StoreSupportedProductTypes.Digital)) list.Add((int)ProductType.Software);
            if (flags.HasFlag(StoreSupportedProductTypes.Service)) list.Add((int)ProductType.Service);
            if (flags.HasFlag(StoreSupportedProductTypes.Subscription)) list.Add((int)ProductType.Subscription);
            if (list.Count == 0) list.Add((int)ProductType.Physical);
            return list;
        }

        /// <summary>
        /// Indicates whether the tenant Store is configured with the Food &amp; Beverage / Café &amp; Restaurant mode.
        /// </summary>
        public static bool IsFoodAndBeverageMode(StoreSupportedProductTypes flags) =>
            flags.HasFlag(StoreSupportedProductTypes.FoodAndBeverage);

        private async Task<(string Code, string Symbol)> GetTenantCurrencyAsync()
        {
            var cfg = await _db.MisConfigurationSettings.AsNoTracking().FirstOrDefaultAsync();
            var code = string.IsNullOrWhiteSpace(cfg?.CurrencyCode) ? string.Empty : cfg.CurrencyCode.Trim().ToUpperInvariant();
            var symbol = string.IsNullOrWhiteSpace(cfg?.CurrencySymbol) ? string.Empty : cfg.CurrencySymbol.Trim();
            return (code, symbol);
        }

        /// <summary>
        /// Retrieves the complete Store settings bundle (mode, masked payment keys, masked delivery/courier keys, tax &amp; refund rules).
        /// Implements pending-migration defensive fallback so unmigrated tenant databases return safe defaults.
        /// </summary>
        [HttpGet("summary")]
        [RequireFeaturePermission("Store.Settings", BcpActionRole.ReadOnly)]
        public async Task<IActionResult> GetSummary()
        {
            var (currCode, currSymbol) = await GetTenantCurrencyAsync();
            BcpTenantDeliverySetting? delivery = null;
            BcpTenantPaymentSetting? payment = null;

            try
            {
                delivery = await _db.BcpTenantDeliverySettings.AsNoTracking().FirstOrDefaultAsync();
                payment = await _db.BcpTenantPaymentSettings.AsNoTracking().FirstOrDefaultAsync();
            }
            catch
            {
                // Defensive fallback when AddStorePaymentDeliveryAndFulfillmentFields migration has not yet been applied
            }

            delivery ??= new BcpTenantDeliverySetting();
            payment ??= new BcpTenantPaymentSetting();

            var banner = await ReadStoreBannerConfigAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                currencyCode = currCode,
                currencySymbol = currSymbol,
                banner,
                mode = new
                {
                    delivery.StorefrontEnabled,
                    delivery.StoreOperatingMode,
                    supportedProductTypes = (int)delivery.SupportedProductTypes,
                    enabledProductTypes = ResolveEnabledProductTypes(delivery.SupportedProductTypes),
                    isFoodAndBeverage = IsFoodAndBeverageMode(delivery.SupportedProductTypes),
                    delivery.EnableProductWeight,
                    delivery.EnableProductSkuAndBarcode,
                    delivery.StoreBusinessCategory,
                    delivery.EnableProductExpiryDate,
                    delivery.ExpiryAlertMonthsBefore,
                    delivery.ExpiryAlertEmail,
                    delivery.ExpiryAlertPush,
                    delivery.ExpiryAlertInApp,
                    delivery.HasCompletedModeSetup,
                    delivery.StoreDisplayName,
                    delivery.ShowInNavbar,
                    delivery.ShowInFooter,
                    delivery.AveragePrepTimeMinutes,
                    delivery.TemporarilyPaused,
                    delivery.PauseNoticeMessage,
                    delivery.OpeningHoursJson
                },
                payments = new
                {
                    payment.StripeEnabled,
                    payment.StripePublishableKey,
                    stripeSecretKey = MaskIfSet(payment.StripeSecretKey),
                    stripeWebhookSecret = MaskIfSet(payment.StripeWebhookSecret),
                    hasStripeSecret = !string.IsNullOrWhiteSpace(payment.StripeSecretKey),
                    payment.StripeMode,
                    payment.PayPalEnabled,
                    payment.PayPalClientId,
                    payPalClientSecret = MaskIfSet(payment.PayPalClientSecret),
                    hasPayPalSecret = !string.IsNullOrWhiteSpace(payment.PayPalClientSecret),
                    payment.PayPalEnvironment,
                    payment.PaystackEnabled,
                    payment.PaystackPublicKey,
                    paystackSecretKey = MaskIfSet(payment.PaystackSecretKey),
                    hasPaystackSecret = !string.IsNullOrWhiteSpace(payment.PaystackSecretKey),
                    payment.FlutterwaveEnabled,
                    payment.FlutterwavePublicKey,
                    flutterwaveSecretKey = MaskIfSet(payment.FlutterwaveSecretKey),
                    flutterwaveEncryptionKey = MaskIfSet(payment.FlutterwaveEncryptionKey),
                    hasFlutterwaveSecret = !string.IsNullOrWhiteSpace(payment.FlutterwaveSecretKey),
                    payment.EnablePayAtCounter,
                    payment.EnableCashOnDelivery,
                    payment.EnableBankTransfer,
                    payment.BankTransferInstructions
                },
                delivery = new
                {
                    delivery.EnableClickAndCollect,
                    delivery.EnablePosCashChangeCalculator,
                    delivery.PickupAddressLine1,
                    delivery.PickupCity,
                    delivery.PickupPostalCode,
                    delivery.PickupCountry,
                    delivery.PickupContactPhone,
                    delivery.PickupInstructions,
                    delivery.StoreLatitude,
                    delivery.StoreLongitude,
                    delivery.DistanceUnit,
                    delivery.EnableInHouseDelivery,
                    delivery.InHouseAllowedPostalCodes,
                    delivery.InHouseFlatFee,
                    delivery.InHousePerDistanceUnitFee,
                    delivery.InHouseMaxDeliveryDistance,
                    delivery.InHouseMinOrderAmount,
                    delivery.FreeDeliveryThreshold,
                    delivery.EnableThirdPartyDelivery,
                    delivery.ActiveCourierProvider,
                    stuartClientId = MaskIfSet(delivery.StuartClientId),
                    stuartClientSecret = MaskIfSet(delivery.StuartClientSecret),
                    hasStuartKeys = !string.IsNullOrWhiteSpace(delivery.StuartClientId) && !string.IsNullOrWhiteSpace(delivery.StuartClientSecret),
                    delivery.StuartEnvironment,
                    gophrApiKey = MaskIfSet(delivery.GophrApiKey),
                    hasGophrKey = !string.IsNullOrWhiteSpace(delivery.GophrApiKey),
                    delivery.GophrEnvironment,
                    delivery.CourierFeeRule,
                    delivery.CourierCustomerFeeAdjustment,
                    delivery.AutoDispatchCourier
                },
                taxAndRefunds = new
                {
                    delivery.TaxEnabled,
                    delivery.TaxLabel,
                    delivery.TaxRegistrationNumber,
                    delivery.DefaultTaxRatePercent,
                    delivery.PricesIncludeTax,
                    delivery.RefundWindowDays,
                    delivery.RefundPolicyText
                }
            }, "Store settings retrieved."));
        }

        /// <summary>
        /// Saves Store operating mode ("page" vs "landing"), visibility, prep time, and operating hours.
        /// </summary>
        [HttpPut("mode")]
        [Authorize(Roles = SystemRoles.StoreMutateRoles)]
        [RequireFeaturePermission("Store.Settings", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> UpdateMode([FromBody] UpdateStoreModeDto dto)
        {
            if (dto == null) return BadRequest(ApiResponse<object>.FailureResponse("Invalid payload."));

            var mode = string.Equals(dto.StoreOperatingMode, "landing", StringComparison.OrdinalIgnoreCase)
                ? "landing"
                : "page";

            try
            {
                var setting = await _db.BcpTenantDeliverySettings.FirstOrDefaultAsync();
                if (setting == null)
                {
                    setting = new BcpTenantDeliverySetting();
                    _db.BcpTenantDeliverySettings.Add(setting);
                }

                setting.StorefrontEnabled = dto.StorefrontEnabled;
                setting.StoreOperatingMode = mode;
                if (dto.SupportedProductTypes > 0)
                {
                    setting.SupportedProductTypes = (StoreSupportedProductTypes)dto.SupportedProductTypes;
                }
                setting.EnableProductWeight = dto.EnableProductWeight;
                setting.EnableProductSkuAndBarcode = dto.EnableProductSkuAndBarcode;
                if (!string.IsNullOrWhiteSpace(dto.StoreBusinessCategory))
                    setting.StoreBusinessCategory = dto.StoreBusinessCategory.Trim();
                setting.EnableProductExpiryDate = dto.EnableProductExpiryDate;
                setting.ExpiryAlertMonthsBefore = Math.Clamp(dto.ExpiryAlertMonthsBefore, 0, 24);
                setting.ExpiryAlertEmail = dto.ExpiryAlertEmail;
                setting.ExpiryAlertPush = dto.ExpiryAlertPush;
                setting.ExpiryAlertInApp = dto.ExpiryAlertInApp;
                setting.HasCompletedModeSetup = true;
                setting.StoreDisplayName = string.IsNullOrWhiteSpace(dto.StoreDisplayName) ? "Store" : dto.StoreDisplayName.Trim();
                setting.ShowInNavbar = dto.ShowInNavbar;
                setting.ShowInFooter = dto.ShowInFooter;
                setting.AveragePrepTimeMinutes = Math.Clamp(dto.AveragePrepTimeMinutes, 0, 1440);
                setting.TemporarilyPaused = dto.TemporarilyPaused;
                setting.PauseNoticeMessage = dto.PauseNoticeMessage?.Trim();
                setting.OpeningHoursJson = dto.OpeningHoursJson;
                setting.UpdatedAtUtc = DateTime.UtcNow;

                await _db.SaveChangesAsync();

                // Auto-seed the 6 Store Suite templates (store_nav, store_banner, store_catalog, store_product_detail, store_cart, store_checkout)
                // on first setup if not yet installed, so Storefront immediately renders using templates instead of the built-in fallback.
                try
                {
                    await TenantDefaultWebsiteSeeder.SeedStoreSuiteTemplatesAsync(_db, overwriteExisting: false);
                }
                catch
                {
                    // Non-blocking
                }

                return Ok(ApiResponse<object>.SuccessResponse(new { storeOperatingMode = mode, hasCompletedModeSetup = true }, "Store operating mode updated."));
            }
            catch (Exception ex)
            {
                return StatusCode(500, ApiResponse<object>.FailureResponse($"Unable to save store mode: {ex.Message}"));
            }
        }

        /// <summary>
        /// Saves encrypted tenant payment gateway credentials (Stripe, PayPal, Paystack, Flutterwave, and Pay at Counter).
        /// </summary>
        [HttpPut("payments")]
        [Authorize(Roles = SystemRoles.StoreMutateRoles)]
        [RequireFeaturePermission("Store.Settings", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> UpdatePayments([FromBody] UpdateStorePaymentsDto dto)
        {
            if (dto == null) return BadRequest(ApiResponse<object>.FailureResponse("Invalid payload."));

            try
            {
                var setting = await _db.BcpTenantPaymentSettings.FirstOrDefaultAsync();
                if (setting == null)
                {
                    setting = new BcpTenantPaymentSetting();
                    _db.BcpTenantPaymentSettings.Add(setting);
                }

                setting.StripeEnabled = dto.StripeEnabled;
                setting.StripePublishableKey = dto.StripePublishableKey?.Trim();
                setting.StripeSecretKey = ProtectSecret(dto.StripeSecretKey, setting.StripeSecretKey);
                setting.StripeWebhookSecret = ProtectSecret(dto.StripeWebhookSecret, setting.StripeWebhookSecret);
                setting.StripeMode = dto.StripeMode == "live" ? "live" : "test";

                setting.PayPalEnabled = dto.PayPalEnabled;
                setting.PayPalClientId = dto.PayPalClientId?.Trim();
                setting.PayPalClientSecret = ProtectSecret(dto.PayPalClientSecret, setting.PayPalClientSecret);
                setting.PayPalEnvironment = dto.PayPalEnvironment == "live" ? "live" : "sandbox";

                setting.PaystackEnabled = dto.PaystackEnabled;
                setting.PaystackPublicKey = dto.PaystackPublicKey?.Trim();
                setting.PaystackSecretKey = ProtectSecret(dto.PaystackSecretKey, setting.PaystackSecretKey);

                setting.FlutterwaveEnabled = dto.FlutterwaveEnabled;
                setting.FlutterwavePublicKey = dto.FlutterwavePublicKey?.Trim();
                setting.FlutterwaveSecretKey = ProtectSecret(dto.FlutterwaveSecretKey, setting.FlutterwaveSecretKey);
                setting.FlutterwaveEncryptionKey = ProtectSecret(dto.FlutterwaveEncryptionKey, setting.FlutterwaveEncryptionKey);

                setting.EnablePayAtCounter = dto.EnablePayAtCounter;
                setting.EnableCashOnDelivery = dto.EnableCashOnDelivery;
                setting.EnableBankTransfer = dto.EnableBankTransfer;
                setting.BankTransferInstructions = dto.BankTransferInstructions?.Trim();
                setting.UpdatedAtUtc = DateTime.UtcNow;

                await _db.SaveChangesAsync();
                return Ok(ApiResponse<object>.SuccessResponse(new { saved = true }, "Payment gateway settings updated."));
            }
            catch (Exception ex)
            {
                return StatusCode(500, ApiResponse<object>.FailureResponse($"Unable to save payment settings: {ex.Message}"));
            }
        }

        /// <summary>
        /// Saves Click &amp; Collect, In-House delivery zones, encrypted third-party courier credentials (Stuart / Gophr), and tax/refund policy.
        /// </summary>
        [HttpPut("delivery")]
        [Authorize(Roles = SystemRoles.StoreMutateRoles)]
        [RequireFeaturePermission("Store.Settings", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> UpdateDelivery([FromBody] UpdateStoreDeliveryDto dto)
        {
            if (dto == null) return BadRequest(ApiResponse<object>.FailureResponse("Invalid payload."));

            try
            {
                var setting = await _db.BcpTenantDeliverySettings.FirstOrDefaultAsync();
                if (setting == null)
                {
                    setting = new BcpTenantDeliverySetting();
                    _db.BcpTenantDeliverySettings.Add(setting);
                }

                setting.EnableClickAndCollect = dto.EnableClickAndCollect;
                setting.EnablePosCashChangeCalculator = dto.EnablePosCashChangeCalculator;
                if (dto.EnableCounterSales.HasValue)
                {
                    var paySetting = await _db.BcpTenantPaymentSettings.FirstOrDefaultAsync();
                    if (paySetting == null)
                    {
                        paySetting = new BcpTenantPaymentSetting();
                        _db.BcpTenantPaymentSettings.Add(paySetting);
                    }
                    paySetting.EnablePayAtCounter = dto.EnableCounterSales.Value;
                    paySetting.UpdatedAtUtc = DateTime.UtcNow;
                }
                setting.PickupAddressLine1 = dto.PickupAddressLine1?.Trim();
                setting.PickupCity = dto.PickupCity?.Trim();
                setting.PickupPostalCode = dto.PickupPostalCode?.Trim();
                setting.PickupCountry = dto.PickupCountry?.Trim();
                setting.PickupContactPhone = dto.PickupContactPhone?.Trim();
                setting.PickupInstructions = dto.PickupInstructions?.Trim();
                setting.DistanceUnit = string.Equals(dto.DistanceUnit, "mi", StringComparison.OrdinalIgnoreCase) ? "mi" : "km";

                if (dto.StoreLatitude.HasValue && dto.StoreLongitude.HasValue)
                {
                    setting.StoreLatitude = dto.StoreLatitude.Value;
                    setting.StoreLongitude = dto.StoreLongitude.Value;
                }
                else if (_distanceService != null &&
                    (!string.IsNullOrWhiteSpace(setting.PickupPostalCode) || !string.IsNullOrWhiteSpace(setting.PickupAddressLine1)))
                {
                    var geo = await _distanceService.GeocodeAddressAsync(
                        setting.PickupAddressLine1, setting.PickupCity, setting.PickupPostalCode, setting.PickupCountry);
                    if (geo != null)
                    {
                        setting.StoreLatitude = geo.Latitude;
                        setting.StoreLongitude = geo.Longitude;
                    }
                }

                setting.EnableInHouseDelivery = dto.EnableInHouseDelivery;
                setting.InHouseAllowedPostalCodes = dto.InHouseAllowedPostalCodes?.Trim();
                setting.InHouseFlatFee = Math.Max(0m, dto.InHouseFlatFee ?? 0m);
                setting.InHousePerDistanceUnitFee = Math.Max(0m, dto.InHousePerDistanceUnitFee ?? 0m);
                setting.InHouseMaxDeliveryDistance = dto.InHouseMaxDeliveryDistance.HasValue && dto.InHouseMaxDeliveryDistance.Value > 0
                    ? dto.InHouseMaxDeliveryDistance.Value
                    : null;
                setting.InHouseMinOrderAmount = Math.Max(0m, dto.InHouseMinOrderAmount ?? 0m);
                setting.FreeDeliveryThreshold = dto.FreeDeliveryThreshold.HasValue && dto.FreeDeliveryThreshold.Value > 0
                    ? dto.FreeDeliveryThreshold.Value
                    : null;

                setting.EnableThirdPartyDelivery = dto.EnableThirdPartyDelivery;
                setting.ActiveCourierProvider = dto.ActiveCourierProvider is "Stuart" or "Gophr" or "Both" ? dto.ActiveCourierProvider : "None";
                setting.StuartClientId = ProtectSecret(dto.StuartClientId, setting.StuartClientId);
                setting.StuartClientSecret = ProtectSecret(dto.StuartClientSecret, setting.StuartClientSecret);
                setting.StuartEnvironment = dto.StuartEnvironment == "production" ? "production" : "sandbox";
                setting.GophrApiKey = ProtectSecret(dto.GophrApiKey, setting.GophrApiKey);
                setting.GophrEnvironment = dto.GophrEnvironment == "production" ? "production" : "sandbox";
                setting.CourierFeeRule = dto.CourierFeeRule is "PassThrough" or "Subsidized" or "FlatRate" or "Markup" ? dto.CourierFeeRule : "PassThrough";
                setting.CourierCustomerFeeAdjustment = Math.Max(0m, dto.CourierCustomerFeeAdjustment ?? 0m);
                setting.AutoDispatchCourier = dto.AutoDispatchCourier;

                setting.TaxEnabled = dto.TaxEnabled;
                setting.TaxLabel = string.IsNullOrWhiteSpace(dto.TaxLabel) ? "Tax" : dto.TaxLabel.Trim();
                setting.TaxRegistrationNumber = dto.TaxRegistrationNumber?.Trim();
                setting.DefaultTaxRatePercent = Math.Clamp(dto.DefaultTaxRatePercent ?? 0m, 0m, 100m);
                setting.PricesIncludeTax = dto.PricesIncludeTax;
                setting.RefundWindowDays = Math.Clamp(dto.RefundWindowDays ?? 14, 0, 365);
                setting.RefundPolicyText = dto.RefundPolicyText?.Trim();
                setting.UpdatedAtUtc = DateTime.UtcNow;

                await _db.SaveChangesAsync();
                return Ok(ApiResponse<object>.SuccessResponse(new { saved = true }, "Delivery, tax, and refund settings updated."));
            }
            catch (Exception ex)
            {
                return StatusCode(500, ApiResponse<object>.FailureResponse($"Unable to save delivery settings: {ex.Message}"));
            }
        }

        private async Task<StoreBannerDto> ReadStoreBannerConfigAsync()
        {
            var result = new StoreBannerDto();
            try
            {
                var tpl = await _db.TenantInstalledTemplates
                    .AsNoTracking()
                    .Where(t => t.CategoryKey.ToLower() == "store_banner")
                    .OrderByDescending(t => t.IsActive)
                    .FirstOrDefaultAsync();

                if (!string.IsNullOrWhiteSpace(tpl?.DefaultContentJson))
                {
                    var parsed = JsonSerializer.Deserialize<StoreBannerDto>(
                        tpl.DefaultContentJson,
                        new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                    if (parsed != null) result = parsed;
                }
            }
            catch
            {
                // Fallback to safe defaults if template JSON is malformed or table unavailable
            }
            return result;
        }

        /// <summary>
        /// Saves the tenant's Store Promotional Banner toggle, uploaded images, text, CTA, and coupon code
        /// into the active <c>store_banner</c> template configuration.
        /// </summary>
        [HttpPut("banner")]
        [Authorize(Roles = SystemRoles.StoreMutateRoles)]
        [RequireFeaturePermission("Store.Settings", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> UpdateBanner([FromBody] StoreBannerDto dto)
        {
            if (dto == null) return BadRequest(ApiResponse<object>.FailureResponse("Invalid banner payload."));

            try
            {
                var tpl = await _db.TenantInstalledTemplates
                    .Where(t => t.CategoryKey.ToLower() == "store_banner")
                    .OrderByDescending(t => t.IsActive)
                    .FirstOrDefaultAsync();

                if (tpl == null)
                {
                    return BadRequest(ApiResponse<object>.FailureResponse(
                        "No Store Banner (store_banner) template is installed yet. Install or activate one in Content Console → Templates first."));
                }

                var clean = new StoreBannerDto
                {
                    Enabled = dto.Enabled,
                    Badge = dto.Badge?.Trim() ?? string.Empty,
                    Title = dto.Title?.Trim() ?? string.Empty,
                    Subtitle = dto.Subtitle?.Trim() ?? string.Empty,
                    ImageUrl = dto.ImageUrl?.Trim() ?? string.Empty,
                    MobileImageUrl = dto.MobileImageUrl?.Trim() ?? string.Empty,
                    CtaText = string.IsNullOrWhiteSpace(dto.CtaText) ? "Shop Now" : dto.CtaText.Trim(),
                    CtaUrl = string.IsNullOrWhiteSpace(dto.CtaUrl) ? "/store" : dto.CtaUrl.Trim(),
                    CouponCode = dto.CouponCode?.Trim() ?? string.Empty
                };

                tpl.DefaultContentJson = JsonSerializer.Serialize(clean, new JsonSerializerOptions
                {
                    PropertyNamingPolicy = JsonNamingPolicy.CamelCase
                });
                tpl.LastUpdatedUtc = DateTime.UtcNow;

                await _db.SaveChangesAsync();
                return Ok(ApiResponse<object>.SuccessResponse(clean, "Store promotional banner updated."));
            }
            catch (Exception ex)
            {
                return StatusCode(500, ApiResponse<object>.FailureResponse($"Unable to save store banner: {ex.Message}"));
            }
        }

        /// <summary>
        /// Tests live API connectivity for Stripe, PayPal, Paystack, Flutterwave, Stuart, or Gophr
        /// using either the submitted form keys or the encrypted keys stored in the tenant database.
        /// </summary>
        [HttpPost("test-connection")]
        [Authorize(Roles = SystemRoles.StoreMutateRoles)]
        [RequireFeaturePermission("Store.Settings", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> TestProviderConnection([FromBody] TestProviderConnectionDto dto)
        {
            if (dto == null || string.IsNullOrWhiteSpace(dto.Provider))
                return BadRequest(ApiResponse<object>.FailureResponse("Provider name is required."));

            if (_httpClientFactory == null)
                return StatusCode(500, ApiResponse<object>.FailureResponse("HTTP client factory is not available."));

            var provider = dto.Provider.Trim();
            var pay = await _db.BcpTenantPaymentSettings.AsNoTracking().FirstOrDefaultAsync();
            var del = await _db.BcpTenantDeliverySettings.AsNoTracking().FirstOrDefaultAsync();
            var client = _httpClientFactory.CreateClient();

            try
            {
                if (provider.Equals("Stripe", StringComparison.OrdinalIgnoreCase))
                {
                    var secret = ResolveSecretForTest(dto.SecretKey, pay?.StripeSecretKey);
                    if (string.IsNullOrWhiteSpace(secret))
                        return BadRequest(ApiResponse<object>.FailureResponse("Enter a Stripe Secret Key first."));

                    using var req = new HttpRequestMessage(HttpMethod.Get, "https://api.stripe.com/v1/balance");
                    req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", secret);
                    using var res = await client.SendAsync(req);
                    if (res.StatusCode == System.Net.HttpStatusCode.Forbidden && secret.StartsWith("rk_", StringComparison.OrdinalIgnoreCase))
                    {
                        using var rkReq = new HttpRequestMessage(HttpMethod.Get, "https://api.stripe.com/v1/checkout/sessions?limit=1");
                        rkReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", secret);
                        using var rkRes = await client.SendAsync(rkReq);
                        if (!rkRes.IsSuccessStatusCode)
                            return BadRequest(ApiResponse<object>.FailureResponse($"Stripe rejected restricted key ({(int)rkRes.StatusCode})."));
                    }
                    else if (!res.IsSuccessStatusCode)
                    {
                        return BadRequest(ApiResponse<object>.FailureResponse($"Stripe rejected credentials ({(int)res.StatusCode})."));
                    }

                    var modeLabel = secret.StartsWith("sk_live_", StringComparison.OrdinalIgnoreCase) || secret.StartsWith("rk_live_", StringComparison.OrdinalIgnoreCase)
                        ? "Live"
                        : "Test/Sandbox";
                    return Ok(ApiResponse<object>.SuccessResponse(new { connected = true, provider = "Stripe", mode = modeLabel }, $"Stripe connected ({modeLabel}) ✓"));
                }

                if (provider.Equals("PayPal", StringComparison.OrdinalIgnoreCase))
                {
                    var clientId = !string.IsNullOrWhiteSpace(dto.PublicKey) ? dto.PublicKey.Trim() : (pay?.PayPalClientId ?? string.Empty);
                    var secret = ResolveSecretForTest(dto.SecretKey, pay?.PayPalClientSecret);
                    if (string.IsNullOrWhiteSpace(clientId) || string.IsNullOrWhiteSpace(secret))
                        return BadRequest(ApiResponse<object>.FailureResponse("Enter PayPal Client ID and Client Secret first."));

                    var env = (dto.Environment ?? pay?.PayPalEnvironment ?? "sandbox").ToLowerInvariant();
                    var baseUrl = env == "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
                    using var req = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/v1/oauth2/token");
                    var basic = Convert.ToBase64String(Encoding.UTF8.GetBytes($"{clientId}:{secret}"));
                    req.Headers.Authorization = new AuthenticationHeaderValue("Basic", basic);
                    req.Content = new FormUrlEncodedContent(new[] { new KeyValuePair<string, string>("grant_type", "client_credentials") });
                    using var res = await client.SendAsync(req);
                    if (!res.IsSuccessStatusCode)
                        return BadRequest(ApiResponse<object>.FailureResponse($"PayPal rejected credentials ({(int)res.StatusCode})."));

                    return Ok(ApiResponse<object>.SuccessResponse(new { connected = true, provider = "PayPal" }, $"PayPal connected ({env}) ✓"));
                }

                if (provider.Equals("Paystack", StringComparison.OrdinalIgnoreCase))
                {
                    var secret = ResolveSecretForTest(dto.SecretKey, pay?.PaystackSecretKey);
                    if (string.IsNullOrWhiteSpace(secret))
                        return BadRequest(ApiResponse<object>.FailureResponse("Enter a Paystack Secret Key first."));

                    using var req = new HttpRequestMessage(HttpMethod.Get, "https://api.paystack.co/bank?perPage=1");
                    req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", secret);
                    using var res = await client.SendAsync(req);
                    if (!res.IsSuccessStatusCode)
                        return BadRequest(ApiResponse<object>.FailureResponse($"Paystack rejected credentials ({(int)res.StatusCode})."));

                    var modeLabel = secret.StartsWith("sk_live_", StringComparison.OrdinalIgnoreCase) ? "Live" : "Test";
                    return Ok(ApiResponse<object>.SuccessResponse(new { connected = true, provider = "Paystack", mode = modeLabel }, $"Paystack connected ({modeLabel}) ✓"));
                }

                if (provider.Equals("Flutterwave", StringComparison.OrdinalIgnoreCase))
                {
                    var secret = ResolveSecretForTest(dto.SecretKey, pay?.FlutterwaveSecretKey);
                    if (string.IsNullOrWhiteSpace(secret))
                        return BadRequest(ApiResponse<object>.FailureResponse("Enter a Flutterwave Secret Key first."));

                    using var req = new HttpRequestMessage(HttpMethod.Get, "https://api.flutterwave.com/v3/balances");
                    req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", secret);
                    using var res = await client.SendAsync(req);
                    if (!res.IsSuccessStatusCode)
                        return BadRequest(ApiResponse<object>.FailureResponse($"Flutterwave rejected credentials ({(int)res.StatusCode})."));

                    return Ok(ApiResponse<object>.SuccessResponse(new { connected = true, provider = "Flutterwave" }, "Flutterwave connected ✓"));
                }

                if (provider.Equals("Stuart", StringComparison.OrdinalIgnoreCase))
                {
                    var clientId = ResolveSecretForTest(dto.PublicKey, del?.StuartClientId);
                    var secret = ResolveSecretForTest(dto.SecretKey, del?.StuartClientSecret);
                    if (string.IsNullOrWhiteSpace(clientId) || string.IsNullOrWhiteSpace(secret))
                        return BadRequest(ApiResponse<object>.FailureResponse("Enter Stuart Client ID and Client Secret first."));

                    var env = (dto.Environment ?? del?.StuartEnvironment ?? "sandbox").ToLowerInvariant();
                    var baseUrl = env == "production" ? "https://api.stuart.com" : "https://api.sandbox.stuart.com";
                    using var req = new HttpRequestMessage(HttpMethod.Post, $"{baseUrl}/oauth/token");
                    req.Content = new FormUrlEncodedContent(new[]
                    {
                        new KeyValuePair<string, string>("grant_type", "client_credentials"),
                        new KeyValuePair<string, string>("client_id", clientId),
                        new KeyValuePair<string, string>("client_secret", secret)
                    });
                    using var res = await client.SendAsync(req);
                    if (!res.IsSuccessStatusCode)
                        return BadRequest(ApiResponse<object>.FailureResponse($"Stuart rejected credentials ({(int)res.StatusCode})."));

                    return Ok(ApiResponse<object>.SuccessResponse(new { connected = true, provider = "Stuart" }, $"Stuart connected ({env}) ✓"));
                }

                if (provider.Equals("Gophr", StringComparison.OrdinalIgnoreCase))
                {
                    var apiKey = ResolveSecretForTest(dto.SecretKey, del?.GophrApiKey);
                    if (string.IsNullOrWhiteSpace(apiKey))
                        return BadRequest(ApiResponse<object>.FailureResponse("Enter a Gophr API Key first."));

                    var env = (dto.Environment ?? del?.GophrEnvironment ?? "sandbox").ToLowerInvariant();
                    var baseUrl = env == "production" ? "https://api.gophr.com/v3-commercial-api" : "https://api-sandbox.gophr.com/v3-commercial-api";
                    using var req = new HttpRequestMessage(HttpMethod.Get, $"{baseUrl}/jobs?limit=1");
                    req.Headers.Add("API-KEY", apiKey);
                    using var res = await client.SendAsync(req);
                    if (res.StatusCode == System.Net.HttpStatusCode.Unauthorized || res.StatusCode == System.Net.HttpStatusCode.Forbidden)
                        return BadRequest(ApiResponse<object>.FailureResponse($"Gophr rejected API key ({(int)res.StatusCode})."));

                    return Ok(ApiResponse<object>.SuccessResponse(new { connected = true, provider = "Gophr" }, $"Gophr connected ({env}) ✓"));
                }

                return BadRequest(ApiResponse<object>.FailureResponse($"Unknown provider '{provider}'."));
            }
            catch (Exception ex)
            {
                return BadRequest(ApiResponse<object>.FailureResponse($"Connection error: {ex.Message}"));
            }
        }

        /// <summary>
        /// Decrypts and returns a single saved Store gateway or courier secret on demand
        /// exclusively for authorized Store Settings editors.
        /// </summary>
        [HttpPost("reveal-secret")]
        [Authorize(Roles = SystemRoles.StoreMutateRoles)]
        [RequireFeaturePermission("Store.Settings", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> RevealSecret([FromBody] RevealStoreSecretDto dto)
        {
            var field = (dto?.Field ?? string.Empty).Trim();
            if (string.IsNullOrWhiteSpace(field))
                return BadRequest(ApiResponse<object>.FailureResponse("Secret field name is required."));

            var pay = await _db.BcpTenantPaymentSettings.AsNoTracking().FirstOrDefaultAsync();
            var del = await _db.BcpTenantDeliverySettings.AsNoTracking().FirstOrDefaultAsync();

            string? encrypted = field switch
            {
                "stripeSecretKey" => pay?.StripeSecretKey,
                "stripeWebhookSecret" => pay?.StripeWebhookSecret,
                "payPalClientSecret" => pay?.PayPalClientSecret,
                "paystackSecretKey" => pay?.PaystackSecretKey,
                "flutterwaveSecretKey" => pay?.FlutterwaveSecretKey,
                "flutterwaveEncryptionKey" => pay?.FlutterwaveEncryptionKey,
                "stuartClientId" => del?.StuartClientId,
                "stuartClientSecret" => del?.StuartClientSecret,
                "gophrApiKey" => del?.GophrApiKey,
                _ => null
            };

            var plain = ResolveSecretForTest(null, encrypted);
            return Ok(ApiResponse<object>.SuccessResponse(new { field, value = plain }));
        }
    }

    /// <summary>DTO representing the Store Promotional Banner configuration and placeholders.</summary>
    public class StoreBannerDto
    {
        /// <summary>Gets or sets whether the promotional banner is shown on the storefront.</summary>
        public bool Enabled { get; set; } = true;
        /// <summary>Gets or sets the eyebrow badge label (<c>{{ BannerBadge }}</c>).</summary>
        public string Badge { get; set; } = string.Empty;
        /// <summary>Gets or sets the main banner headline (<c>{{ BannerTitle }}</c>).</summary>
        public string Title { get; set; } = string.Empty;
        /// <summary>Gets or sets the supporting banner description (<c>{{ BannerSubtitle }}</c>).</summary>
        public string Subtitle { get; set; } = string.Empty;
        /// <summary>Gets or sets the desktop banner image URL (<c>{{ BannerImageUrl }}</c>).</summary>
        public string ImageUrl { get; set; } = string.Empty;
        /// <summary>Gets or sets the optional mobile banner image URL (<c>{{ BannerMobileImageUrl }}</c>).</summary>
        public string MobileImageUrl { get; set; } = string.Empty;
        /// <summary>Gets or sets the CTA button label (<c>{{ BannerCtaText }}</c>).</summary>
        public string CtaText { get; set; } = "Shop Now";
        /// <summary>Gets or sets the CTA button link (<c>{{ BannerCtaUrl }}</c>).</summary>
        public string CtaUrl { get; set; } = "/store";
        /// <summary>Gets or sets the optional promo/coupon code (<c>{{ BannerCouponCode }}</c>).</summary>
        public string CouponCode { get; set; } = string.Empty;
    }

    /// <summary>Request DTO for updating Store operating mode and hours.</summary>
    public class UpdateStoreModeDto
    {
        public bool StorefrontEnabled { get; set; } = true;
        public string StoreOperatingMode { get; set; } = "page";
        public int SupportedProductTypes { get; set; } = (int)StoreSupportedProductTypes.Physical;
        public bool EnableProductWeight { get; set; } = false;
        public bool EnableProductSkuAndBarcode { get; set; } = false;
        public string StoreBusinessCategory { get; set; } = "GeneralRetail";
        public bool EnableProductExpiryDate { get; set; } = false;
        public int ExpiryAlertMonthsBefore { get; set; } = 1;
        public bool ExpiryAlertEmail { get; set; } = true;
        public bool ExpiryAlertPush { get; set; } = true;
        public bool ExpiryAlertInApp { get; set; } = true;
        public string StoreDisplayName { get; set; } = "Store";
        public bool ShowInNavbar { get; set; } = true;
        public bool ShowInFooter { get; set; } = true;
        public int AveragePrepTimeMinutes { get; set; } = 15;
        public bool TemporarilyPaused { get; set; }
        public string? PauseNoticeMessage { get; set; }
        public string? OpeningHoursJson { get; set; }
    }

    /// <summary>Request DTO for updating Store payment gateway credentials.</summary>
    public class UpdateStorePaymentsDto
    {
        public bool StripeEnabled { get; set; }
        public string? StripePublishableKey { get; set; }
        public string? StripeSecretKey { get; set; }
        public string? StripeWebhookSecret { get; set; }
        public string StripeMode { get; set; } = "test";
        public bool PayPalEnabled { get; set; }
        public string? PayPalClientId { get; set; }
        public string? PayPalClientSecret { get; set; }
        public string PayPalEnvironment { get; set; } = "sandbox";
        public bool PaystackEnabled { get; set; }
        public string? PaystackPublicKey { get; set; }
        public string? PaystackSecretKey { get; set; }
        public bool FlutterwaveEnabled { get; set; }
        public string? FlutterwavePublicKey { get; set; }
        public string? FlutterwaveSecretKey { get; set; }
        public string? FlutterwaveEncryptionKey { get; set; }
        public bool EnablePayAtCounter { get; set; } = true;
        public bool EnableCashOnDelivery { get; set; }
        public bool EnableBankTransfer { get; set; }
        public string? BankTransferInstructions { get; set; }
    }

    /// <summary>Request DTO for updating Store delivery, pickup, courier, and tax/refund policy settings.</summary>
    public class UpdateStoreDeliveryDto
    {
        public bool? EnableCounterSales { get; set; }
        public bool EnableClickAndCollect { get; set; } = true;
        public bool EnablePosCashChangeCalculator { get; set; } = true;
        public string? PickupAddressLine1 { get; set; }
        public string? PickupCity { get; set; }
        public string? PickupPostalCode { get; set; }
        public string? PickupCountry { get; set; }
        public string? PickupContactPhone { get; set; }
        public string? PickupInstructions { get; set; }
        public double? StoreLatitude { get; set; }
        public double? StoreLongitude { get; set; }
        public string DistanceUnit { get; set; } = "km";
        public bool EnableInHouseDelivery { get; set; } = true;
        public string? InHouseAllowedPostalCodes { get; set; }
        public decimal? InHouseFlatFee { get; set; }
        public decimal? InHousePerDistanceUnitFee { get; set; }
        public decimal? InHouseMaxDeliveryDistance { get; set; }
        public decimal? InHouseMinOrderAmount { get; set; }
        public decimal? FreeDeliveryThreshold { get; set; }
        public bool EnableThirdPartyDelivery { get; set; }
        public string ActiveCourierProvider { get; set; } = "None";
        public string? StuartClientId { get; set; }
        public string? StuartClientSecret { get; set; }
        public string StuartEnvironment { get; set; } = "sandbox";
        public string? GophrApiKey { get; set; }
        public string GophrEnvironment { get; set; } = "sandbox";
        public string CourierFeeRule { get; set; } = "PassThrough";
        public decimal? CourierCustomerFeeAdjustment { get; set; }
        public bool AutoDispatchCourier { get; set; }
        public bool TaxEnabled { get; set; }
        public string TaxLabel { get; set; } = "Tax";
        public string? TaxRegistrationNumber { get; set; }
        public decimal? DefaultTaxRatePercent { get; set; }
        public bool PricesIncludeTax { get; set; } = true;
        public int? RefundWindowDays { get; set; } = 14;
        public string? RefundPolicyText { get; set; }
    }

    public class TestProviderConnectionDto
    {
        public string Provider { get; set; } = string.Empty;
        public string? Environment { get; set; }
        public string? PublicKey { get; set; }
        public string? SecretKey { get; set; }
    }

    public class RevealStoreSecretDto
    {
        public string Field { get; set; } = string.Empty;
    }
}
