using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;

namespace Ozikol_BCC.Application.Interfaces.Services
{
    /// <summary>
    /// Supported online payment gateway providers across platform and tenant modules.
    /// </summary>
    public enum PaymentGatewayProvider
    {
        Stripe = 1,
        Paystack = 2,
        Flutterwave = 3,
        PayPal = 4
    }

    /// <summary>
    /// Credential & ledger scope for universal payment execution.
    /// </summary>
    public enum UniversalPaymentScope
    {
        TenantWorkspace = 0,
        CentralPlatform = 1
    }

    /// <summary>
    /// Standardized request to initialize an inline or redirect payment across any provider.
    /// </summary>
    public class UniversalPaymentInitRequest
    {
        public PaymentGatewayProvider Provider { get; set; }
        public UniversalPaymentScope Scope { get; set; } = UniversalPaymentScope.TenantWorkspace;
        public string Email { get; set; } = string.Empty;
        public string CustomerName { get; set; } = string.Empty;
        public string? CustomerPhone { get; set; }
        public decimal Amount { get; set; }
        public string Currency { get; set; } = "GBP";
        public string Reference { get; set; } = string.Empty;
        public string Description { get; set; } = "Order Payment";
        public string CallbackUrl { get; set; } = string.Empty;
        public string? CancelUrl { get; set; }
        public bool PreferInline { get; set; } = true;
        public Dictionary<string, string> Metadata { get; set; } = new();
    }

    /// <summary>
    /// Standardized initialization response supporting both Inline popups/embeds and Hosted Redirects.
    /// </summary>
    public class UniversalPaymentInitResponse
    {
        public bool IsSuccess { get; set; }
        public string Provider { get; set; } = string.Empty;
        public string PublicKey { get; set; } = string.Empty;
        public string ClientSecret { get; set; } = string.Empty;
        public string AccessCode { get; set; } = string.Empty;
        public string CheckoutUrl { get; set; } = string.Empty;
        public string Reference { get; set; } = string.Empty;
        public string GatewaySessionId { get; set; } = string.Empty;
        public decimal Amount { get; set; }
        public string Currency { get; set; } = string.Empty;
        public string ErrorMessage { get; set; } = string.Empty;
    }

    /// <summary>
    /// Standardized server-side verification result returned by a payment provider.
    /// </summary>
    public class UniversalPaymentVerifyResponse
    {
        public bool IsSuccess { get; set; }
        public bool IsPaid { get; set; }
        public string Provider { get; set; } = string.Empty;
        public string Reference { get; set; } = string.Empty;
        public string GatewayTransactionId { get; set; } = string.Empty;
        public decimal AmountPaid { get; set; }
        public string Currency { get; set; } = string.Empty;
        public string RawStatus { get; set; } = string.Empty;
        public string ErrorMessage { get; set; } = string.Empty;
    }

    /// <summary>
    /// Provider-specific implementation contract (Stripe, Paystack, Flutterwave, etc.).
    /// </summary>
    public interface IUniversalPaymentProvider
    {
        PaymentGatewayProvider Provider { get; }

        Task<UniversalPaymentInitResponse> InitializeAsync(
            UniversalPaymentInitRequest request,
            CancellationToken cancellationToken = default);

        Task<UniversalPaymentVerifyResponse> VerifyAsync(
            string reference,
            UniversalPaymentScope scope = UniversalPaymentScope.TenantWorkspace,
            CancellationToken cancellationToken = default);
    }

    /// <summary>
    /// Central router allowing any feature module (Store, Credits, Events, Invoices) to process payments
    /// via any configured gateway provider.
    /// </summary>
    public interface IUniversalPaymentGatewayRouter
    {
        Task<UniversalPaymentInitResponse> InitializeAsync(
            UniversalPaymentInitRequest request,
            CancellationToken cancellationToken = default);

        Task<UniversalPaymentVerifyResponse> VerifyAsync(
            PaymentGatewayProvider provider,
            string reference,
            UniversalPaymentScope scope = UniversalPaymentScope.TenantWorkspace,
            CancellationToken cancellationToken = default);
    }
}
