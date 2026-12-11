using System;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Ozikol.MasterPersistence.EF.MasterSQL;
using Ozikol_BCC.Application.Interfaces.Services;
using Ozikol_BCC.Persistence.EF.SQL;

namespace Ozikol_BCC.PaymentServices.Flutterwave
{
    /// <summary>
    /// Flutterwave v3 payment gateway engine (<c>Ozikol-BCC.PaymentServices.Flutterwave</c>).
    /// Supports both Inline modal (<c>FLWPUBK</c> + <c>tx_ref</c>) and Standard Redirect (<c>data.link</c>)
    /// across Tenant Store (<c>BcpTenantPaymentSettings</c>) and Central Platform scopes.
    /// </summary>
    public sealed class FlutterwavePaymentGatewayService : IUniversalPaymentProvider
    {
        private readonly HttpClient _httpClient;
        private readonly DashboardDbContext? _tenantDb;
        private readonly MasterCatalogDbContext? _masterDb;
        private readonly IDataProtectionProvider? _dataProtectionProvider;

        public PaymentGatewayProvider Provider => PaymentGatewayProvider.Flutterwave;

        public FlutterwavePaymentGatewayService(
            HttpClient httpClient,
            DashboardDbContext? tenantDb = null,
            MasterCatalogDbContext? masterDb = null,
            IDataProtectionProvider? dataProtectionProvider = null)
        {
            _httpClient = httpClient;
            _tenantDb = tenantDb;
            _masterDb = masterDb;
            _dataProtectionProvider = dataProtectionProvider;
        }

        private async Task<(bool Enabled, string PublicKey, string SecretKey)> ResolveCredentialsAsync(
            UniversalPaymentScope scope,
            CancellationToken ct)
        {
            if (scope == UniversalPaymentScope.CentralPlatform && _masterDb != null)
            {
                var master = await _masterDb.MasterPlatformSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Id == 1, ct);
                if (master != null)
                {
                    return (
                        master.EnableFlutterwave,
                        master.FlutterwavePublicKey?.Trim() ?? string.Empty,
                        StoreCredentialUnprotector.Unprotect(_dataProtectionProvider, master.FlutterwaveSecretKey)
                    );
                }
            }

            if (_tenantDb != null)
            {
                var storePay = await _tenantDb.BcpTenantPaymentSettings.AsNoTracking().FirstOrDefaultAsync(ct);
                if (storePay != null && storePay.FlutterwaveEnabled && !string.IsNullOrWhiteSpace(storePay.FlutterwaveSecretKey))
                {
                    return (
                        true,
                        storePay.FlutterwavePublicKey?.Trim() ?? string.Empty,
                        StoreCredentialUnprotector.Unprotect(_dataProtectionProvider, storePay.FlutterwaveSecretKey)
                    );
                }

                var mis = await _tenantDb.MisConfigurationSettings.AsNoTracking().FirstOrDefaultAsync(ct);
                if (mis != null && mis.EnableFlutterwave && !string.IsNullOrWhiteSpace(mis.FlutterwaveSecretKey))
                {
                    return (
                        true,
                        mis.FlutterwavePublicKey?.Trim() ?? string.Empty,
                        StoreCredentialUnprotector.Unprotect(_dataProtectionProvider, mis.FlutterwaveSecretKey)
                    );
                }
            }

            return (false, string.Empty, string.Empty);
        }

        public async Task<UniversalPaymentInitResponse> InitializeAsync(
            UniversalPaymentInitRequest request,
            CancellationToken cancellationToken = default)
        {
            var (enabled, pubKey, secretKey) = await ResolveCredentialsAsync(request.Scope, cancellationToken);
            if (!enabled || string.IsNullOrWhiteSpace(secretKey))
            {
                return new UniversalPaymentInitResponse
                {
                    IsSuccess = false,
                    Provider = "Flutterwave",
                    ErrorMessage = "Flutterwave is not enabled or its Secret Key is not configured."
                };
            }

            if (request.Amount <= 0)
            {
                return new UniversalPaymentInitResponse
                {
                    IsSuccess = false,
                    Provider = "Flutterwave",
                    ErrorMessage = "Payment amount must be greater than zero."
                };
            }

            var currency = string.IsNullOrWhiteSpace(request.Currency) ? "NGN" : request.Currency.Trim().ToUpperInvariant();
            var payload = new
            {
                tx_ref = request.Reference,
                amount = request.Amount,
                currency,
                redirect_url = request.CallbackUrl,
                customer = new
                {
                    email = request.Email.Trim(),
                    phonenumber = request.CustomerPhone ?? string.Empty,
                    name = string.IsNullOrWhiteSpace(request.CustomerName) ? request.Email.Trim() : request.CustomerName.Trim()
                },
                customizations = new
                {
                    title = string.IsNullOrWhiteSpace(request.Description) ? "Store Checkout" : request.Description
                },
                meta = request.Metadata
            };

            using var httpReq = new HttpRequestMessage(HttpMethod.Post, "https://api.flutterwave.com/v3/payments");
            httpReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", secretKey);
            httpReq.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

            using var httpRes = await _httpClient.SendAsync(httpReq, cancellationToken);
            var body = await httpRes.Content.ReadAsStringAsync(cancellationToken);

            using var doc = JsonDocument.Parse(body);
            var root = doc.RootElement;

            string status = root.TryGetProperty("status", out var stEl) ? (stEl.GetString() ?? string.Empty) : string.Empty;
            if (!httpRes.IsSuccessStatusCode || !string.Equals(status, "success", StringComparison.OrdinalIgnoreCase))
            {
                string msg = root.TryGetProperty("message", out var mEl) ? (mEl.GetString() ?? "Flutterwave initialization failed.") : "Flutterwave initialization failed.";
                return new UniversalPaymentInitResponse
                {
                    IsSuccess = false,
                    Provider = "Flutterwave",
                    ErrorMessage = msg
                };
            }

            string checkoutUrl = string.Empty;
            if (root.TryGetProperty("data", out var dataEl) && dataEl.TryGetProperty("link", out var linkEl))
            {
                checkoutUrl = linkEl.GetString() ?? string.Empty;
            }

            return new UniversalPaymentInitResponse
            {
                IsSuccess = true,
                Provider = "Flutterwave",
                PublicKey = pubKey,
                CheckoutUrl = checkoutUrl,
                Reference = request.Reference,
                Amount = request.Amount,
                Currency = currency
            };
        }

        public async Task<UniversalPaymentVerifyResponse> VerifyAsync(
            string reference,
            UniversalPaymentScope scope = UniversalPaymentScope.TenantWorkspace,
            CancellationToken cancellationToken = default)
        {
            var (_, _, secretKey) = await ResolveCredentialsAsync(scope, cancellationToken);
            if (string.IsNullOrWhiteSpace(secretKey))
            {
                return new UniversalPaymentVerifyResponse
                {
                    IsSuccess = false,
                    IsPaid = false,
                    Provider = "Flutterwave",
                    Reference = reference,
                    ErrorMessage = "Flutterwave Secret Key is not configured."
                };
            }

            string url = long.TryParse(reference, out _)
                ? $"https://api.flutterwave.com/v3/transactions/{reference}/verify"
                : $"https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref={Uri.EscapeDataString(reference)}";

            using var httpReq = new HttpRequestMessage(HttpMethod.Get, url);
            httpReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", secretKey);

            using var httpRes = await _httpClient.SendAsync(httpReq, cancellationToken);
            var body = await httpRes.Content.ReadAsStringAsync(cancellationToken);

            using var doc = JsonDocument.Parse(body);
            var root = doc.RootElement;

            string apiStatus = root.TryGetProperty("status", out var stEl) ? (stEl.GetString() ?? string.Empty) : string.Empty;
            if (!httpRes.IsSuccessStatusCode || !string.Equals(apiStatus, "success", StringComparison.OrdinalIgnoreCase))
            {
                string msg = root.TryGetProperty("message", out var mEl) ? (mEl.GetString() ?? "Flutterwave verification failed.") : "Flutterwave verification failed.";
                return new UniversalPaymentVerifyResponse
                {
                    IsSuccess = false,
                    IsPaid = false,
                    Provider = "Flutterwave",
                    Reference = reference,
                    ErrorMessage = msg
                };
            }

            if (!root.TryGetProperty("data", out var dataEl))
            {
                return new UniversalPaymentVerifyResponse
                {
                    IsSuccess = false,
                    IsPaid = false,
                    Provider = "Flutterwave",
                    Reference = reference,
                    ErrorMessage = "Missing transaction data from Flutterwave."
                };
            }

            string txStatus = dataEl.TryGetProperty("status", out var dsEl) ? (dsEl.GetString() ?? string.Empty) : string.Empty;
            string txRef = dataEl.TryGetProperty("tx_ref", out var trEl) ? (trEl.GetString() ?? reference) : reference;
            string flwId = dataEl.TryGetProperty("id", out var idEl) ? idEl.ToString() : reference;
            string currency = dataEl.TryGetProperty("currency", out var curEl) ? (curEl.GetString() ?? string.Empty).ToUpperInvariant() : string.Empty;
            decimal amountPaid = dataEl.TryGetProperty("amount", out var amtEl) && amtEl.TryGetDecimal(out var dec) ? dec : 0m;

            bool isPaid = string.Equals(txStatus, "successful", StringComparison.OrdinalIgnoreCase);

            return new UniversalPaymentVerifyResponse
            {
                IsSuccess = true,
                IsPaid = isPaid,
                Provider = "Flutterwave",
                Reference = txRef,
                GatewayTransactionId = flwId,
                AmountPaid = amountPaid,
                Currency = currency,
                RawStatus = txStatus
            };
        }
    }
}
