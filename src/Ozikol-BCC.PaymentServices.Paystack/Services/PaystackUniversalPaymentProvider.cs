using System.Threading;
using System.Threading.Tasks;
using Ozikol_BCC.Application.Interfaces.Services;

namespace Ozikol_BCC.PaymentServices.Paystack.Services
{
    /// <summary>
    /// Adapts <see cref="IPaymentGatewayService"/> (Paystack) into the unified
    /// <see cref="IUniversalPaymentProvider"/> contract so any feature module can route to Paystack.
    /// </summary>
    public sealed class PaystackUniversalPaymentProvider : IUniversalPaymentProvider
    {
        private readonly IPaymentGatewayService _paystack;

        public PaymentGatewayProvider Provider => PaymentGatewayProvider.Paystack;

        public PaystackUniversalPaymentProvider(IPaymentGatewayService paystack)
        {
            _paystack = paystack;
        }

        public async Task<UniversalPaymentInitResponse> InitializeAsync(
            UniversalPaymentInitRequest request,
            CancellationToken cancellationToken = default)
        {
            var res = await _paystack.InitializeInlinePaymentAsync(new PaymentInitRequestDto
            {
                Scope = request.Scope == UniversalPaymentScope.CentralPlatform
                    ? PaystackPaymentScope.CentralPlatform
                    : PaystackPaymentScope.TenantWorkspace,
                Email = request.Email,
                Amount = request.Amount,
                Currency = string.IsNullOrWhiteSpace(request.Currency) ? "NGN" : request.Currency,
                Reference = request.Reference,
                CallbackUrl = request.CallbackUrl,
                Metadata = request.Metadata
            }, cancellationToken);

            return new UniversalPaymentInitResponse
            {
                IsSuccess = res.IsSuccess,
                Provider = "Paystack",
                PublicKey = res.PublicKey,
                AccessCode = res.AccessCode,
                CheckoutUrl = res.AuthorizationUrl,
                Reference = res.Reference,
                Amount = request.Amount,
                Currency = string.IsNullOrWhiteSpace(request.Currency) ? "NGN" : request.Currency.ToUpperInvariant(),
                ErrorMessage = res.ErrorMessage
            };
        }

        public async Task<UniversalPaymentVerifyResponse> VerifyAsync(
            string reference,
            UniversalPaymentScope scope = UniversalPaymentScope.TenantWorkspace,
            CancellationToken cancellationToken = default)
        {
            var paystackScope = scope == UniversalPaymentScope.CentralPlatform
                ? PaystackPaymentScope.CentralPlatform
                : PaystackPaymentScope.TenantWorkspace;

            var res = await _paystack.VerifyPaymentAsync(reference, paystackScope, cancellationToken);
            return new UniversalPaymentVerifyResponse
            {
                IsSuccess = res.IsSuccess,
                IsPaid = res.IsSuccess && string.Equals(res.Status, "success", System.StringComparison.OrdinalIgnoreCase),
                Provider = "Paystack",
                Reference = string.IsNullOrWhiteSpace(res.TransactionReference) ? reference : res.TransactionReference,
                GatewayTransactionId = string.IsNullOrWhiteSpace(res.TransactionReference) ? reference : res.TransactionReference,
                AmountPaid = res.AmountPaid,
                Currency = res.Currency,
                RawStatus = res.Status,
                ErrorMessage = res.ErrorMessage
            };
        }
    }
}
