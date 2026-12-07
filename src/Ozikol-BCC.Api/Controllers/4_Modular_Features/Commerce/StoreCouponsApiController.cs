using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Ozikol_BCC.Api.Authorization;
using Ozikol_BCC.Api.Attributes;
using Ozikol_BCC.Api.Models;
using static Ozikol_BCC.Domain.Enum.Enum;
using Ozikol_BCC.Domain.Constants;
using Ozikol_BCC.Domain.Models;
using Ozikol_BCC.Persistence.EF.SQL;

namespace Ozikol_BCC.Api.Controllers
{
    /// <summary>
    /// Tenant Store Coupons &amp; Consumption API supporting Order Items coupons,
    /// Delivery Fee coupons (including Free Delivery), Overall Order Discount coupons,
    /// usage limits, and full redemption audit logs.
    /// </summary>
    [ApiController]
    [Route("api/[controller]")]
    [Route("api/v1/[controller]")]
    [Authorize(Policy = AuthPolicies.CommerceStudio)]
    public class StoreCouponsApiController : ControllerBase
    {
        private readonly DashboardDbContext _context;

        /// <summary>
        /// Initializes a new instance of the <see cref="StoreCouponsApiController"/> class.
        /// </summary>
        public StoreCouponsApiController(DashboardDbContext context)
        {
            _context = context;
        }

        private async Task<(string Code, string Symbol)> GetActiveCurrencyAsync()
        {
            try
            {
                var config = await _context.MisConfigurationSettings.AsNoTracking().FirstOrDefaultAsync();
                if (config != null)
                {
                    return (
                        string.IsNullOrWhiteSpace(config.CurrencyCode) ? string.Empty : config.CurrencyCode.Trim(),
                        string.IsNullOrWhiteSpace(config.CurrencySymbol) ? string.Empty : config.CurrencySymbol.Trim()
                    );
                }
            }
            catch { }
            return (string.Empty, string.Empty);
        }

        /// <summary>
        /// Lists all store coupons with summary consumption KPIs and active tenant currency metadata.
        /// </summary>
        [HttpGet]
        [RequireFeaturePermission("Store.Coupons", BcpActionRole.ReadOnly)]
        public async Task<IActionResult> GetCoupons(
            [FromQuery] string? search,
            [FromQuery] string? scope,
            [FromQuery] string? status)
        {
            var (currCode, currSymbol) = await GetActiveCurrencyAsync();
            var now = DateTime.UtcNow;

            var allCoupons = await _context.BcpStoreCoupons
                .AsNoTracking()
                .OrderByDescending(c => c.CreatedAtUtc)
                .ToListAsync();

            var activeCount = allCoupons.Count(c =>
                c.IsActive &&
                (!c.ExpiresAtUtc.HasValue || c.ExpiresAtUtc.Value > now) &&
                (!c.MaxTotalUses.HasValue || c.UsedCount < c.MaxTotalUses.Value));
            var totalRedemptions = allCoupons.Sum(c => c.UsedCount);
            var totalDiscountGranted = allCoupons.Sum(c => c.TotalDiscountGranted);
            var exhaustedOrExpiredCount = allCoupons.Count(c =>
                (c.ExpiresAtUtc.HasValue && c.ExpiresAtUtc.Value <= now) ||
                (c.MaxTotalUses.HasValue && c.UsedCount >= c.MaxTotalUses.Value));

            IEnumerable<BcpStoreCoupon> filtered = allCoupons;

            if (!string.IsNullOrWhiteSpace(search))
            {
                var s = search.Trim().ToLowerInvariant();
                filtered = filtered.Where(c =>
                    c.Code.ToLowerInvariant().Contains(s) ||
                    c.Title.ToLowerInvariant().Contains(s) ||
                    (c.Description != null && c.Description.ToLowerInvariant().Contains(s)));
            }

            if (!string.IsNullOrWhiteSpace(scope) && !string.Equals(scope, "all", StringComparison.OrdinalIgnoreCase))
            {
                filtered = filtered.Where(c => string.Equals(c.CouponScope, scope.Trim(), StringComparison.OrdinalIgnoreCase));
            }

            if (!string.IsNullOrWhiteSpace(status) && !string.Equals(status, "all", StringComparison.OrdinalIgnoreCase))
            {
                if (status.Equals("active", StringComparison.OrdinalIgnoreCase))
                {
                    filtered = filtered.Where(c => c.IsActive && (!c.ExpiresAtUtc.HasValue || c.ExpiresAtUtc.Value > now));
                }
                else if (status.Equals("inactive", StringComparison.OrdinalIgnoreCase))
                {
                    filtered = filtered.Where(c => !c.IsActive);
                }
                else if (status.Equals("expired", StringComparison.OrdinalIgnoreCase))
                {
                    filtered = filtered.Where(c =>
                        (c.ExpiresAtUtc.HasValue && c.ExpiresAtUtc.Value <= now) ||
                        (c.MaxTotalUses.HasValue && c.UsedCount >= c.MaxTotalUses.Value));
                }
            }

            var items = filtered.Select(c => new
            {
                c.Id,
                c.Code,
                c.Title,
                c.Description,
                c.CouponScope,
                c.DiscountType,
                c.DiscountValue,
                c.MaxDiscountCap,
                c.MinimumOrderAmount,
                c.MaxTotalUses,
                c.MaxUsesPerCustomer,
                c.UsedCount,
                c.TotalDiscountGranted,
                c.StartsAtUtc,
                c.ExpiresAtUtc,
                c.IsActive,
                c.CreatedAtUtc,
                IsExpired = c.ExpiresAtUtc.HasValue && c.ExpiresAtUtc.Value <= now,
                IsExhausted = c.MaxTotalUses.HasValue && c.UsedCount >= c.MaxTotalUses.Value
            }).ToList();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                items,
                summary = new
                {
                    totalCoupons = allCoupons.Count,
                    activeCount,
                    totalRedemptions,
                    totalDiscountGranted,
                    exhaustedOrExpiredCount
                },
                currencyCode = currCode,
                currencySymbol = currSymbol
            }));
        }

        /// <summary>
        /// Creates a new store promotional coupon (OrderItems, DeliveryFee, or OverallOrder).
        /// </summary>
        [HttpPost]
        [RequireFeaturePermission("Store.Coupons", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> CreateCoupon([FromBody] UpsertStoreCouponDto dto)
        {
            var validationError = ValidateCouponDto(dto, out var normalizedCode, out var normalizedScope, out var normalizedDiscountType);
            if (validationError != null)
                return BadRequest(ApiResponse<object>.FailureResponse(validationError));

            bool exists = await _context.BcpStoreCoupons.AnyAsync(c => c.Code.ToUpper() == normalizedCode);
            if (exists)
                return BadRequest(ApiResponse<object>.FailureResponse($"Coupon code '{normalizedCode}' already exists."));

            var coupon = new BcpStoreCoupon
            {
                Id = Guid.CreateVersion7(),
                Code = normalizedCode,
                Title = dto.Title.Trim(),
                Description = string.IsNullOrWhiteSpace(dto.Description) ? null : dto.Description.Trim(),
                CouponScope = normalizedScope,
                DiscountType = normalizedDiscountType,
                DiscountValue = Math.Round(dto.DiscountValue, 2),
                MaxDiscountCap = dto.MaxDiscountCap.HasValue && dto.MaxDiscountCap.Value > 0 ? Math.Round(dto.MaxDiscountCap.Value, 2) : null,
                MinimumOrderAmount = dto.MinimumOrderAmount.HasValue && dto.MinimumOrderAmount.Value > 0 ? Math.Round(dto.MinimumOrderAmount.Value, 2) : null,
                MaxTotalUses = dto.MaxTotalUses.HasValue && dto.MaxTotalUses.Value > 0 ? dto.MaxTotalUses.Value : null,
                MaxUsesPerCustomer = dto.MaxUsesPerCustomer.HasValue && dto.MaxUsesPerCustomer.Value > 0 ? dto.MaxUsesPerCustomer.Value : null,
                StartsAtUtc = dto.StartsAtUtc,
                ExpiresAtUtc = dto.ExpiresAtUtc,
                IsActive = dto.IsActive,
                CreatedAtUtc = DateTime.UtcNow
            };

            _context.BcpStoreCoupons.Add(coupon);
            await _context.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(coupon, $"Coupon '{coupon.Code}' created successfully."));
        }

        /// <summary>
        /// Updates an existing store promotional coupon.
        /// </summary>
        [HttpPut("{id:guid}")]
        [RequireFeaturePermission("Store.Coupons", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> UpdateCoupon(Guid id, [FromBody] UpsertStoreCouponDto dto)
        {
            var coupon = await _context.BcpStoreCoupons.FirstOrDefaultAsync(c => c.Id == id);
            if (coupon == null)
                return NotFound(ApiResponse<object>.FailureResponse("Coupon not found."));

            var validationError = ValidateCouponDto(dto, out var normalizedCode, out var normalizedScope, out var normalizedDiscountType);
            if (validationError != null)
                return BadRequest(ApiResponse<object>.FailureResponse(validationError));

            bool duplicate = await _context.BcpStoreCoupons.AnyAsync(c => c.Code.ToUpper() == normalizedCode && c.Id != id);
            if (duplicate)
                return BadRequest(ApiResponse<object>.FailureResponse($"Coupon code '{normalizedCode}' is already in use."));

            coupon.Code = normalizedCode;
            coupon.Title = dto.Title.Trim();
            coupon.Description = string.IsNullOrWhiteSpace(dto.Description) ? null : dto.Description.Trim();
            coupon.CouponScope = normalizedScope;
            coupon.DiscountType = normalizedDiscountType;
            coupon.DiscountValue = Math.Round(dto.DiscountValue, 2);
            coupon.MaxDiscountCap = dto.MaxDiscountCap.HasValue && dto.MaxDiscountCap.Value > 0 ? Math.Round(dto.MaxDiscountCap.Value, 2) : null;
            coupon.MinimumOrderAmount = dto.MinimumOrderAmount.HasValue && dto.MinimumOrderAmount.Value > 0 ? Math.Round(dto.MinimumOrderAmount.Value, 2) : null;
            coupon.MaxTotalUses = dto.MaxTotalUses.HasValue && dto.MaxTotalUses.Value > 0 ? dto.MaxTotalUses.Value : null;
            coupon.MaxUsesPerCustomer = dto.MaxUsesPerCustomer.HasValue && dto.MaxUsesPerCustomer.Value > 0 ? dto.MaxUsesPerCustomer.Value : null;
            coupon.StartsAtUtc = dto.StartsAtUtc;
            coupon.ExpiresAtUtc = dto.ExpiresAtUtc;
            coupon.IsActive = dto.IsActive;
            coupon.UpdatedAtUtc = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(ApiResponse<object>.SuccessResponse(coupon, $"Coupon '{coupon.Code}' updated successfully."));
        }

        /// <summary>
        /// Toggles a coupon's active status on or off.
        /// </summary>
        [HttpPatch("{id:guid}/toggle")]
        [RequireFeaturePermission("Store.Coupons", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> ToggleCoupon(Guid id)
        {
            var coupon = await _context.BcpStoreCoupons.FirstOrDefaultAsync(c => c.Id == id);
            if (coupon == null)
                return NotFound(ApiResponse<object>.FailureResponse("Coupon not found."));

            coupon.IsActive = !coupon.IsActive;
            coupon.UpdatedAtUtc = DateTime.UtcNow;
            await _context.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new { coupon.Id, coupon.IsActive },
                coupon.IsActive ? $"Coupon '{coupon.Code}' activated." : $"Coupon '{coupon.Code}' paused."));
        }

        /// <summary>
        /// Deletes a coupon if never redeemed, or safely deactivates it if consumption history exists.
        /// </summary>
        [HttpDelete("{id:guid}")]
        [RequireFeaturePermission("Store.Coupons", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> DeleteCoupon(Guid id)
        {
            var coupon = await _context.BcpStoreCoupons.FirstOrDefaultAsync(c => c.Id == id);
            if (coupon == null)
                return NotFound(ApiResponse<object>.FailureResponse("Coupon not found."));

            if (coupon.UsedCount > 0 || await _context.BcpStoreCouponRedemptions.AnyAsync(r => r.BcpStoreCouponId == id))
            {
                coupon.IsActive = false;
                coupon.UpdatedAtUtc = DateTime.UtcNow;
                await _context.SaveChangesAsync();
                return Ok(ApiResponse<object>.SuccessResponse(new { archived = true },
                    $"Coupon '{coupon.Code}' has redemption history and was safely deactivated to preserve audit records."));
            }

            _context.BcpStoreCoupons.Remove(coupon);
            await _context.SaveChangesAsync();
            return Ok(ApiResponse<object>.SuccessResponse(new { deleted = true }, $"Coupon '{coupon.Code}' deleted."));
        }

        /// <summary>
        /// Returns the full consumption / redemption history across all store coupons (optionally filtered by couponId or search).
        /// </summary>
        [HttpGet("redemptions")]
        [RequireFeaturePermission("Store.Coupons", BcpActionRole.ReadOnly)]
        public async Task<IActionResult> GetRedemptions([FromQuery] Guid? couponId, [FromQuery] string? search)
        {
            var (currCode, currSymbol) = await GetActiveCurrencyAsync();

            var query = _context.BcpStoreCouponRedemptions.AsNoTracking().AsQueryable();

            if (couponId.HasValue && couponId.Value != Guid.Empty)
                query = query.Where(r => r.BcpStoreCouponId == couponId.Value);

            if (!string.IsNullOrWhiteSpace(search))
            {
                var s = search.Trim().ToLower();
                query = query.Where(r =>
                    r.CouponCode.ToLower().Contains(s) ||
                    r.OrderNumber.ToLower().Contains(s) ||
                    r.CustomerName.ToLower().Contains(s) ||
                    r.CustomerEmail.ToLower().Contains(s));
            }

            var items = await query
                .OrderByDescending(r => r.RedeemedAtUtc)
                .Take(500)
                .Select(r => new
                {
                    r.Id,
                    r.BcpStoreCouponId,
                    r.BcpProductOrderId,
                    r.OrderNumber,
                    r.CouponCode,
                    r.CouponScope,
                    r.CustomerName,
                    r.CustomerEmail,
                    r.OrderSubtotal,
                    r.ShippingFee,
                    r.DiscountApplied,
                    r.RedeemedAtUtc
                })
                .ToListAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                items,
                currencyCode = currCode,
                currencySymbol = currSymbol
            }));
        }

        private static string? ValidateCouponDto(
            UpsertStoreCouponDto? dto,
            out string normalizedCode,
            out string normalizedScope,
            out string normalizedDiscountType)
        {
            normalizedCode = string.Empty;
            normalizedScope = "OverallOrder";
            normalizedDiscountType = "Percentage";

            if (dto == null) return "Invalid coupon payload.";
            if (string.IsNullOrWhiteSpace(dto.Code)) return "Coupon code is required.";
            if (string.IsNullOrWhiteSpace(dto.Title)) return "Coupon title is required.";

            normalizedCode = Regex.Replace(dto.Code.Trim().ToUpperInvariant(), @"[^A-Z0-9\-_]", "");
            if (normalizedCode.Length < 3 || normalizedCode.Length > 40)
                return "Coupon code must be between 3 and 40 letters, numbers, dashes, or underscores.";

            var scope = (dto.CouponScope ?? "OverallOrder").Trim();
            normalizedScope = scope switch
            {
                "OrderItems" => "OrderItems",
                "DeliveryFee" => "DeliveryFee",
                "OverallOrder" => "OverallOrder",
                _ => "OverallOrder"
            };

            var dtype = (dto.DiscountType ?? "Percentage").Trim();
            normalizedDiscountType = dtype.Equals("FixedAmount", StringComparison.OrdinalIgnoreCase)
                ? "FixedAmount"
                : "Percentage";

            if (dto.DiscountValue <= 0)
                return "Discount value must be greater than zero.";
            if (normalizedDiscountType == "Percentage" && dto.DiscountValue > 100)
                return "Percentage discount cannot exceed 100%.";
            if (dto.StartsAtUtc.HasValue && dto.ExpiresAtUtc.HasValue && dto.ExpiresAtUtc.Value <= dto.StartsAtUtc.Value)
                return "Expiry date must be later than the start date.";

            return null;
        }
    }

    /// <summary>
    /// Request DTO for creating or updating a tenant store coupon.
    /// </summary>
    public sealed class UpsertStoreCouponDto
    {
        /// <summary>Unique coupon code (e.g. SAVE10, FREEDEL).</summary>
        public string Code { get; set; } = string.Empty;

        /// <summary>Friendly title of the promotion.</summary>
        public string Title { get; set; } = string.Empty;

        /// <summary>Optional description or promo terms.</summary>
        public string? Description { get; set; }

        /// <summary>Coupon scope: "OrderItems", "DeliveryFee", or "OverallOrder".</summary>
        public string CouponScope { get; set; } = "OverallOrder";

        /// <summary>Discount type: "Percentage" or "FixedAmount".</summary>
        public string DiscountType { get; set; } = "Percentage";

        /// <summary>Numeric percentage (1-100) or fixed discount amount.</summary>
        public decimal DiscountValue { get; set; }

        /// <summary>Optional max monetary discount cap for percentage coupons.</summary>
        public decimal? MaxDiscountCap { get; set; }

        /// <summary>Optional minimum order subtotal required.</summary>
        public decimal? MinimumOrderAmount { get; set; }

        /// <summary>Optional global usage limit (null = unlimited).</summary>
        public int? MaxTotalUses { get; set; }

        /// <summary>Optional per-customer email usage limit (null = unlimited).</summary>
        public int? MaxUsesPerCustomer { get; set; }

        /// <summary>Optional activation start timestamp (UTC).</summary>
        public DateTime? StartsAtUtc { get; set; }

        /// <summary>Optional expiry timestamp (UTC).</summary>
        public DateTime? ExpiresAtUtc { get; set; }

        /// <summary>Whether the coupon is active.</summary>
        public bool IsActive { get; set; } = true;
    }
}
