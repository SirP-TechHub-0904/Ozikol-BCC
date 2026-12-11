using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.DataProtection;
using Ozikol_BCC.Application.Interfaces.Services;

namespace Ozikol_BCC.PaymentServices
{
    /// <summary>
    /// Routes payment initialization and verification requests to the appropriate provider class library
    /// (<c>Stripe</c>, <c>Paystack</c>, <c>Flutterwave</c>, etc.).
    /// </summary>
    public sealed class UniversalPaymentGatewayRouter : IUniversalPaymentGatewayRouter
    {
        private readonly IReadOnlyDictionary<PaymentGatewayProvider, IUniversalPaymentProvider> _providers;

        public UniversalPaymentGatewayRouter(IEnumerable<IUniversalPaymentProvider> providers)
        {
            _providers = providers.ToDictionary(p => p.Provider);
        }

        public async Task<UniversalPaymentInitResponse> InitializeAsync(
            UniversalPaymentInitRequest request,
            CancellationToken cancellationToken = default)
        {
            if (!_providers.TryGetValue(request.Provider, out var provider))
            {
                return new UniversalPaymentInitResponse
                {
                    IsSuccess = false,
                    Provider = request.Provider.ToString(),
                    ErrorMessage = $"Payment provider '{request.Provider}' is not registered."
                };
            }

            return await provider.InitializeAsync(request, cancellationToken);
        }

        public async Task<UniversalPaymentVerifyResponse> VerifyAsync(
            PaymentGatewayProvider providerType,
            string reference,
            UniversalPaymentScope scope = UniversalPaymentScope.TenantWorkspace,
            CancellationToken cancellationToken = default)
        {
            if (!_providers.TryGetValue(providerType, out var provider))
            {
                return new UniversalPaymentVerifyResponse
                {
                    IsSuccess = false,
                    Provider = providerType.ToString(),
                    Reference = reference,
                    ErrorMessage = $"Payment provider '{providerType}' is not registered."
                };
            }

            return await provider.VerifyAsync(reference, scope, cancellationToken);
        }
    }

    /// <summary>
    /// Shared helper to unprotect tenant Store gateway secrets encrypted with
    /// <c>Ozikol.Store.Credentials.v1</c>.
    /// </summary>
    public static class StoreCredentialUnprotector
    {
        public static string Unprotect(IDataProtectionProvider? provider, string? storedValue)
        {
            if (string.IsNullOrWhiteSpace(storedValue)) return string.Empty;
            var trimmed = storedValue.Trim();
            if (provider == null) return trimmed;

            try
            {
                var protector = provider.CreateProtector("Ozikol.Store.Credentials.v1");
                return protector.Unprotect(trimmed);
            }
            catch
            {
                // Value may be stored in plaintext (e.g., from MasterPlatformSettings or MisConfigurationSettings)
                return trimmed;
            }
        }
    }
}
