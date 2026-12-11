using System;
using System.Collections.Generic;
using System.Globalization;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Ozikol.MasterPersistence.EF.MasterSQL;
using Ozikol_BCC.Application.Interfaces.Services;
using Ozikol_BCC.Persistence.EF.SQL;

namespace Ozikol_BCC.PaymentServices.Stripe
{
    /// <summary>
    /// Stripe payment gateway engine (<c>Ozikol-BCC.PaymentServices.Stripe</c>).
    /// Supports Embedded Checkout (inline on-site) and Hosted Checkout (redirect) across
    /// both Tenant Store (<c>BcpTenantPaymentSettings</c>) and Central Platform scopes.
    /// </summary>
    public sealed class StripePaymentGatewayService : IUniversalPaymentProvider
    {
        private readonly HttpClient _httpClient;
        private readonly DashboardDbContext? _tenantDb;
        private readonly MasterCatalogDbContext? _masterDb;
        private readonly IDataProtectionProvider? _dataProtectionProvider;

        public PaymentGatewayProvider Provider => PaymentGatewayProvider.Stripe;

        public StripePaymentGatewayService(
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

        private async Task<(bool Enabled, string PublishableKey, string SecretKey)> ResolveCredentialsAsync(
            UniversalPaymentScope scope,
            CancellationToken ct)
        {
            if (scope == UniversalPaymentScope.CentralPlatform && _masterDb != null)
            {
                var master = await _masterDb.MasterPlatformSettings.AsNoTracking().FirstOrDefaultAsync(s => s.Id == 1, ct);
                if (master != null)
                {
                    return (
                        master.EnableStripe,
                        master.StripePublishableKey?.Trim() ?? string.Empty,
                        StoreCredentialUnprotector.Unprotect(_dataProtectionProvider, master.StripeSecretKey)
                    );
                }
            }

            if (_tenantDb != null)
            {
                var storePay = await _tenantDb.BcpTenantPaymentSettings.AsNoTracking().FirstOrDefaultAsync(ct);
                if (storePay != null && storePay.StripeEnabled && !string.IsNullOrWhiteSpace(storePay.StripeSecretKey))
                {
                    return (
                        true,
                        storePay.StripePublishableKey?.Trim() ?? string.Empty,
                        StoreCredentialUnprotector.Unprotect(_dataProtectionProvider, storePay.StripeSecretKey)
                    );
                }

                var mis = await _tenantDb.MisConfigurationSettings.AsNoTracking().FirstOrDefaultAsync(ct);
                if (mis != null && mis.EnableStripe && !string.IsNullOrWhiteSpace(mis.StripeSecretKey))
                {
                    return (
                        true,
                        mis.StripePublishableKey?.Trim() ?? string.Empty,
                        StoreCredentialUnprotector.Unprotect(_dataProtectionProvider, mis.StripeSecretKey)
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
                    Provider = "Stripe",
                    ErrorMessage = "Stripe is not enabled or its Secret Key is not configured."
                };
            }

            if (request.Amount <= 0)
            {
                return new UniversalPaymentInitResponse
                {
                    IsSuccess = false,
                    Provider = "Stripe",
                    ErrorMessage = "Payment amount must be greater than zero."
                };
            }

            var currency = string.IsNullOrWhiteSpace(request.Currency) ? "gbp" : request.Currency.Trim().ToLowerInvariant();
            long unitAmount = Convert.ToInt64(Math.Round(request.Amount * 100m, MidpointRounding.AwayFromZero));

            var form = new List<KeyValuePair<string, string>>
            {
                new("mode", "payment"),
                new("customer_email", request.Email.Trim()),
                new("client_reference_id", request.Reference),
                new("line_items[0][price_data][currency]", currency),
                new("line_items[0][price_data][unit_amount]", unitAmount.ToString(CultureInfo.InvariantCulture)),
                new("line_items[0][price_data][product_data][name]", string.IsNullOrWhiteSpace(request.Description) ? $"Order {request.Reference}" : request.Description),
                new("line_items[0][quantity]", "1")
            };

            string separator = request.CallbackUrl.Contains('?') ? "&" : "?";
            string returnWithSession = $"{request.CallbackUrl}{separator}session_id={{CHECKOUT_SESSION_ID}}";

            if (request.PreferInline && !string.IsNullOrWhiteSpace(pubKey))
            {
                form.Add(new("ui_mode", "embedded_page"));
                form.Add(new("return_url", returnWithSession));
            }
            else
            {
                form.Add(new("success_url", returnWithSession));
                form.Add(new("cancel_url", string.IsNullOrWhiteSpace(request.CancelUrl) ? request.CallbackUrl : request.CancelUrl!));
            }

            foreach (var kvp in request.Metadata)
            {
                if (!string.IsNullOrWhiteSpace(kvp.Key) && !string.IsNullOrWhiteSpace(kvp.Value))
                {
                    form.Add(new($"metadata[{kvp.Key}]", kvp.Value));
                }
            }

            using var httpReq = new HttpRequestMessage(HttpMethod.Post, "https://api.stripe.com/v1/checkout/sessions");
            httpReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", secretKey);
            httpReq.Content = new FormUrlEncodedContent(form);

            using var httpRes = await _httpClient.SendAsync(httpReq, cancellationToken);
            var body = await httpRes.Content.ReadAsStringAsync(cancellationToken);

            using var doc = JsonDocument.Parse(body);
            var root = doc.RootElement;

            if (!httpRes.IsSuccessStatusCode)
            {
                string errMsg = root.TryGetProperty("error", out var errObj) && errObj.TryGetProperty("message", out var msgEl)
                    ? (msgEl.GetString() ?? "Stripe checkout initialization failed.")
                    : "Stripe checkout initialization failed.";
                return new UniversalPaymentInitResponse
                {
                    IsSuccess = false,
                    Provider = "Stripe",
                    ErrorMessage = errMsg
                };
            }

            string sessionId = root.TryGetProperty("id", out var idEl) ? (idEl.GetString() ?? string.Empty) : string.Empty;
            string clientSecret = root.TryGetProperty("client_secret", out var csEl) ? (csEl.GetString() ?? string.Empty) : string.Empty;
            string checkoutUrl = root.TryGetProperty("url", out var urlEl) ? (urlEl.GetString() ?? string.Empty) : string.Empty;

            return new UniversalPaymentInitResponse
            {
                IsSuccess = true,
                Provider = "Stripe",
                PublicKey = pubKey,
                ClientSecret = clientSecret,
                CheckoutUrl = checkoutUrl,
                GatewaySessionId = sessionId,
                Reference = string.IsNullOrWhiteSpace(sessionId) ? request.Reference : sessionId,
                Amount = request.Amount,
                Currency = currency.ToUpperInvariant()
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
                    Provider = "Stripe",
                    Reference = reference,
                    ErrorMessage = "Stripe Secret Key is not configured."
                };
            }

            using var httpReq = new HttpRequestMessage(HttpMethod.Get, $"https://api.stripe.com/v1/checkout/sessions/{Uri.EscapeDataString(reference)}");
            httpReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", secretKey);

            using var httpRes = await _httpClient.SendAsync(httpReq, cancellationToken);
            var body = await httpRes.Content.ReadAsStringAsync(cancellationToken);

            using var doc = JsonDocument.Parse(body);
            var root = doc.RootElement;

            if (!httpRes.IsSuccessStatusCode)
            {
                string errMsg = root.TryGetProperty("error", out var errObj) && errObj.TryGetProperty("message", out var msgEl)
                    ? (msgEl.GetString() ?? "Unable to verify Stripe session.")
                    : "Unable to verify Stripe session.";
                return new UniversalPaymentVerifyResponse
                {
                    IsSuccess = false,
                    IsPaid = false,
                    Provider = "Stripe",
                    Reference = reference,
                    ErrorMessage = errMsg
                };
            }

            string paymentStatus = root.TryGetProperty("payment_status", out var psEl) ? (psEl.GetString() ?? string.Empty) : string.Empty;
            string sessionStatus = root.TryGetProperty("status", out var stEl) ? (stEl.GetString() ?? string.Empty) : string.Empty;
            string paymentIntent = root.TryGetProperty("payment_intent", out var piEl) ? (piEl.GetString() ?? string.Empty) : string.Empty;
            string currency = root.TryGetProperty("currency", out var curEl) ? (curEl.GetString() ?? string.Empty).ToUpperInvariant() : string.Empty;
            decimal amountPaid = root.TryGetProperty("amount_total", out var amtEl) && amtEl.TryGetInt64(out var minor)
                ? minor / 100m
                : 0m;

            bool isPaid = string.Equals(paymentStatus, "paid", StringComparison.OrdinalIgnoreCase);

            return new UniversalPaymentVerifyResponse
            {
                IsSuccess = true,
                IsPaid = isPaid,
                Provider = "Stripe",
                Reference = reference,
                GatewayTransactionId = string.IsNullOrWhiteSpace(paymentIntent) ? reference : paymentIntent,
                AmountPaid = amountPaid,
                Currency = currency,
                RawStatus = $"{sessionStatus}:{paymentStatus}"
            };
        }
    }
}
