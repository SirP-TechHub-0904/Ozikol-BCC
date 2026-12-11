using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Ozikol.MasterPersistence.EF.MasterSQL;
using Ozikol_BCC.Api.Models;
using Ozikol_BCC.Application.Repository.NotifyRegister;

namespace Ozikol_BCC.Api.Controllers;

/// <summary>
/// Central System SMS API available across all tenants (Nigeria Domestic + International via Kudi SMS).
/// </summary>
[ApiController]
[Route("api/[controller]")]
[Authorize]
public class SystemSmsApiController : ControllerBase
{
    private readonly ISmsSendService _smsService;
    private readonly MasterCatalogDbContext _masterDb;

    public SystemSmsApiController(ISmsSendService smsService, MasterCatalogDbContext masterDb)
    {
        _smsService = smsService;
        _masterDb = masterDb;
    }

    [HttpGet("status")]
    public async Task<IActionResult> GetStatus(CancellationToken ct)
    {
        var cfg = await _masterDb.MasterPlatformSettings
            .AsNoTracking()
            .Select(s => new
            {
                s.PlatformKudiSmsToken,
                s.PlatformKudiDomesticSenderId,
                s.PlatformKudiInternationalSenderId
            })
            .FirstOrDefaultAsync(ct);

        var configured = !string.IsNullOrWhiteSpace(cfg?.PlatformKudiSmsToken);
        return Ok(ApiResponse<object>.SuccessResponse(new
        {
            configured,
            domesticSenderId = cfg?.PlatformKudiDomesticSenderId ?? "Ozikol",
            internationalSenderId = cfg?.PlatformKudiInternationalSenderId ?? cfg?.PlatformKudiDomesticSenderId ?? "Ozikol"
        }, "System SMS status retrieved."));
    }

    [HttpGet("countries")]
    public async Task<IActionResult> GetSupportedCountries(CancellationToken ct)
    {
        var countries = await _smsService.GetSupportedCountriesAsync(ct);
        return Ok(ApiResponse<IReadOnlyList<KudiCountryItem>>.SuccessResponse(countries, "Supported Kudi SMS countries retrieved."));
    }

    [HttpPost("send")]
    [Authorize(Roles = "SuperAdmin,Admin,IdentityManager,UserManager,Management")]
    public async Task<IActionResult> SendSystemSms([FromBody] SendSystemSmsDto dto, CancellationToken ct)
    {
        if (dto == null || string.IsNullOrWhiteSpace(dto.PhoneNumber) || string.IsNullOrWhiteSpace(dto.Message))
            return BadRequest(ApiResponse<object>.FailureResponse("PhoneNumber and Message are required."));

        var result = await _smsService.SendSystemSmsAsync(dto.PhoneNumber, dto.Message, dto.SenderId, ct);
        if (!result.Success)
            return BadRequest(ApiResponse<KudiSmsDispatchResult>.FailureResponse(result.ErrorMessage ?? "Failed to send system SMS."));

        return Ok(ApiResponse<KudiSmsDispatchResult>.SuccessResponse(result, $"System SMS sent via {result.Route}."));
    }
}

public sealed class SendSystemSmsDto
{
    public string PhoneNumber { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string? SenderId { get; set; }
}
