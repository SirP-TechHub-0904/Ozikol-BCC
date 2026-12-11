using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;

namespace Ozikol_BCC.Application.Repository.NotifyRegister
{
    public enum SmsSendResult
    {
        Success,
        ProviderUnconfigured,
        Failed
    }

    public sealed record KudiCountryItem(string CountryId, string CountryName, string DialCode);

    public sealed record KudiSmsDispatchResult(
        bool Success,
        string Route,
        string? CountryId,
        string NormalizedRecipient,
        string SenderId,
        string? ProviderResponse,
        string? ErrorMessage);

    /// <summary>
    /// Central System SMS delivery contract backed by Kudi SMS (Nigeria Domestic + International).
    /// </summary>
    public interface ISmsSendService
    {
        Task SendSms(string contact, string message);
        Task<bool> SendSmsWithResult(string contact, string message);
        Task<SmsSendResult> SendCampaignSmsAsync(string contact, string message, string senderId);

        Task<KudiSmsDispatchResult> SendSystemSmsAsync(
            string phoneNumber,
            string message,
            string? senderIdOverride = null,
            CancellationToken ct = default);

        Task<IReadOnlyList<KudiCountryItem>> GetSupportedCountriesAsync(CancellationToken ct = default);
    }
}
