using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Ozikol.MasterDomain.Security;
using Ozikol.MasterPersistence.EF.MasterSQL;
using Ozikol_BCC.Api.Authorization;
using Ozikol_BCC.Api.Attributes;
using Ozikol_BCC.Api.Filters;
using Ozikol_BCC.Api.Models;
using Ozikol_BCC.Api.Services;
using Ozikol_BCC.Application.Interfaces.Services;
using Ozikol_BCC.Application.Services.Cloudflare;
using Ozikol_BCC.Application.Services.Cloudinary;
using Ozikol_BCC.Domain.Constants;
using Ozikol_BCC.Domain.Models;
using Ozikol_BCC.Infrastructure.TenantSupport;
using Ozikol_BCC.Persistence.EF.SQL;
using System.Security.Claims;
using System.Text.Json;
using System.Text.RegularExpressions;
using static Ozikol_BCC.Domain.Enum.Enum;

namespace Ozikol_BCC.Api.Controllers
{
    [ApiController]
    [Route("api/[controller]")]
    [RequireFeature("bcp-store-ecommerce")]
    [InvalidateTenantCache("store")]
    [Tags("Store - Products, Categories & Orders")]
    public class ProductsApiController : ControllerBase
    {
        private readonly DashboardDbContext _context;
        private readonly ICloudinaryService _cloudinaryService;
        private readonly ICentralNotificationDispatcher? _notificationDispatcher;
        private readonly ICloudflareR2StorageService? _r2Storage;
        private readonly ITenantProvider? _tenantProvider;
        private readonly ILogger<ProductsApiController>? _logger;
        private readonly MasterCatalogDbContext? _masterDb;

        /// <summary>
        /// Initializes a new instance of the <see cref="ProductsApiController"/> class.
        /// </summary>
        public ProductsApiController(
            DashboardDbContext context,
            ICloudinaryService cloudinaryService,
            ICentralNotificationDispatcher? notificationDispatcher = null,
            ICloudflareR2StorageService? r2Storage = null,
            ITenantProvider? tenantProvider = null,
            ILogger<ProductsApiController>? logger = null,
            MasterCatalogDbContext? masterDb = null)
        {
            _context = context;
            _cloudinaryService = cloudinaryService;
            _notificationDispatcher = notificationDispatcher;
            _r2Storage = r2Storage;
            _tenantProvider = tenantProvider;
            _logger = logger;
            _masterDb = masterDb;
        }

        private async Task<(string Code, string Symbol)> GetActiveCurrencyAsync()
        {
            var setting = await _context.MisConfigurationSettings.AsNoTracking().FirstOrDefaultAsync();
            string code = string.IsNullOrWhiteSpace(setting?.CurrencyCode) ? string.Empty : setting.CurrencyCode.Trim().ToUpperInvariant();
            string symbol = string.IsNullOrWhiteSpace(setting?.CurrencySymbol) ? string.Empty : setting.CurrencySymbol.Trim();
            return (code, symbol);
        }

        private async Task<(List<int> EnabledTypes, bool EnableProductWeight, bool EnableProductSkuAndBarcode, bool IsFoodAndBeverage, bool EnableDelivery, bool EnablePickup, bool EnableCounterSales)> GetStoreProductCapabilitiesAsync()
        {
            try
            {
                var delCfg = await _context.BcpTenantDeliverySettings.AsNoTracking().FirstOrDefaultAsync();
                var payCfg = await _context.BcpTenantPaymentSettings.AsNoTracking().FirstOrDefaultAsync();
                if (delCfg != null)
                {
                    var types = (int)delCfg.SupportedProductTypes > 0
                        ? StoreSettingsApiController.ResolveEnabledProductTypes(delCfg.SupportedProductTypes)
                        : new List<int> { (int)ProductType.Physical };
                    return (
                        types,
                        delCfg.EnableProductWeight,
                        delCfg.EnableProductSkuAndBarcode,
                        StoreSettingsApiController.IsFoodAndBeverageMode(delCfg.SupportedProductTypes),
                        delCfg.EnableInHouseDelivery || delCfg.EnableThirdPartyDelivery,
                        delCfg.EnableClickAndCollect,
                        payCfg?.EnablePayAtCounter ?? true);
                }
            }
            catch
            {
                // Defensive fallback if store settings migration is pending
            }
            return (new List<int> { (int)ProductType.Physical }, false, false, false, true, true, true);
        }

        private async Task<List<int>> GetEnabledProductTypesAsync()
        {
            var (types, _, _, _, _, _, _) = await GetStoreProductCapabilitiesAsync();
            return types;
        }

        private string GenerateSlug(string title)
        {
            string slug = title.ToLowerInvariant().Trim();
            slug = Regex.Replace(slug, @"[^a-z0-9\s-]", "");
            slug = Regex.Replace(slug, @"\s+", "-").Trim('-');
            return string.IsNullOrWhiteSpace(slug) ? Guid.NewGuid().ToString("N")[..8] : slug;
        }

        // ==========================================
        // 0. MEDIA UPLOAD (Security-Scanned: Tenant BYOS Override -> Cloudflare R2 -> Central Cloudinary)
        // ==========================================

        /// <summary>
        /// Analyzes an uploaded product image or video for malicious signatures, spoofed headers,
        /// and embedded scripts, then uploads safely using Tenant Custom Storage (when configured)
        /// or Cloudflare R2 (primary platform storage).
        /// </summary>
        [HttpPost("upload-media")]
        [Consumes("multipart/form-data")]
        [RequestSizeLimit(210_000_000)]
        [RequestFormLimits(MultipartBodyLengthLimit = 210_000_000)]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        public async Task<IActionResult> UploadMedia([FromForm] ProductMediaUploadRequest request)
        {
            if (!RequireFeaturePermissionAttribute.HasPermission(User, "Store.Catalog", BcpActionRole.FeatureEditor)
                && !RequireFeaturePermissionAttribute.HasPermission(User, "Store.Inventory", BcpActionRole.FeatureEditor))
            {
                return StatusCode(403, ApiResponse<object>.FailureResponse(
                    "Access denied. Missing Store Catalog or Inventory Editor permission."));
            }
            var file = request.File;
            if (file == null || file.Length == 0)
                return BadRequest(ApiResponse<object>.FailureResponse("No file was uploaded."));

            // Resolve tenant-specific Master media file size limits (MaxImageFileSizeMb / MaxVideoFileSizeMb)
            var tenantKey = (_tenantProvider?.CurrentTenant ?? HttpContext.Request.Headers["X-Tenant-Key"].ToString() ?? "default")
                .Trim().ToLowerInvariant();
            var safeTenantKey = Regex.Replace(tenantKey, @"[^a-z0-9\-_]", "");
            if (string.IsNullOrWhiteSpace(safeTenantKey)) safeTenantKey = "default";

            long maxImageBytes = MediaUploadSecurityAnalyzer.MaxImageBytes;
            long maxVideoBytes = MediaUploadSecurityAnalyzer.MaxVideoBytes;
            if (_masterDb != null && !string.IsNullOrWhiteSpace(safeTenantKey))
            {
                try
                {
                    var mtLimits = await _masterDb.MasterTenantCatalogs.AsNoTracking()
                        .Where(t => t.TenantKey.ToLower() == safeTenantKey)
                        .Select(t => new { t.MaxImageFileSizeMb, t.MaxVideoFileSizeMb })
                        .FirstOrDefaultAsync();
                    if (mtLimits != null)
                    {
                        if (mtLimits.MaxImageFileSizeMb > 0) maxImageBytes = mtLimits.MaxImageFileSizeMb * 1024L * 1024L;
                        if (mtLimits.MaxVideoFileSizeMb > 0) maxVideoBytes = mtLimits.MaxVideoFileSizeMb * 1024L * 1024L;
                    }
                }
                catch { /* Fall back to analyzer defaults if Master lookup is transiently unavailable */ }
            }

            // 1. Deep Security Analysis (Extension allowlist, double-ext, magic bytes, executable/XSS/polyglot scan + tenant Master size limits)
            var analysis = await MediaUploadSecurityAnalyzer.AnalyzeAsync(file, maxImageBytes, maxVideoBytes);
            if (!analysis.IsSafe)
            {
                _logger?.LogWarning(
                    "[StoreUploadSecurity] Blocked unsafe upload '{FileName}' ({ContentType}, {Size} bytes): {Reason}",
                    file.FileName, file.ContentType, file.Length, analysis.RejectionReason);
                return BadRequest(ApiResponse<object>.FailureResponse(
                    analysis.RejectionReason ?? "Uploaded file failed security verification.",
                    errorCode: "ERR-UNSAFE-FILE"));
            }

            // Sanitize folder segment strictly to prevent path traversal across buckets/tenants
            var safeFolder = Regex.Replace(request.Folder ?? "store-products", @"[^a-zA-Z0-9\-_]", "").Trim();
            if (string.IsNullOrWhiteSpace(safeFolder)) safeFolder = "store-products";

            bool isVideo = analysis.MediaType == "video";

            try
            {
                // 2. Priority 1: Tenant BYOS Override (Custom Cloudinary credentials in MisConfigurationSettings)
                var config = await _context.MisConfigurationSettings.AsNoTracking().FirstOrDefaultAsync();
                if (config?.UseCustomStorage == true &&
                    !string.IsNullOrWhiteSpace(config.CustomCloudinaryCloudName) &&
                    !string.IsNullOrWhiteSpace(config.CustomCloudinaryApiKey) &&
                    !string.IsNullOrWhiteSpace(config.CustomCloudinaryApiSecret))
                {
                    var customCloud = config.CustomCloudinaryCloudName.Trim();
                    var customKey = OzikolDataCipher.DecryptIfNeeded(config.CustomCloudinaryApiKey)?.Trim();
                    var customSecret = OzikolDataCipher.DecryptIfNeeded(config.CustomCloudinaryApiSecret)?.Trim();

                    var (secureUrl, publicId) = isVideo
                        ? await _cloudinaryService.UploadVideoWithPublicIdAsync(file, safeFolder, customCloud, customKey, customSecret)
                        : await _cloudinaryService.UploadImageWithPublicIdAsync(file, safeFolder, customCloud, customKey, customSecret);

                    await RecordStoreMediaUsageAsync(file, secureUrl, publicId, analysis.VerifiedContentType, "TenantCloudinary", safeTenantKey);

                    return Ok(ApiResponse<object>.SuccessResponse(new
                    {
                        url = secureUrl,
                        key = publicId,
                        fileName = file.FileName,
                        fileSize = file.Length,
                        contentType = analysis.VerifiedContentType,
                        mediaType = analysis.MediaType,
                        storageProvider = "tenant_custom_cloudinary"
                    }, "Product media uploaded to tenant custom cloud storage."));
                }

                // Enforce platform storage quota when using Ozikol Central's shared storage
                try
                {
                    long currentUsedBytes = await _context.CmsMediaFiles.SumAsync(f => (long?)f.FileSizeBytes) ?? 0;
                    int quotaMb = 500;
                    if (_masterDb != null && !string.IsNullOrWhiteSpace(safeTenantKey))
                    {
                        var mt = await _masterDb.MasterTenantCatalogs.AsNoTracking()
                            .FirstOrDefaultAsync(t => t.TenantKey.ToLower() == safeTenantKey);
                        if (mt != null && mt.MaxStorageQuotaMb > 0) quotaMb = mt.MaxStorageQuotaMb;
                    }
                    if (currentUsedBytes + file.Length > quotaMb * 1024L * 1024L)
                    {
                        return BadRequest(ApiResponse<object>.FailureResponse(
                            $"Platform storage quota ({quotaMb} MB) reached. Connect your own cloud storage in System Settings or free up space.",
                            errorCode: "ERR-STORAGE-QUOTA"));
                    }
                }
                catch { }

                var safeFileName = Path.GetFileName((file.FileName ?? "upload").Replace('\\', '/'));
                string? r2FailureReason = null;

                // 3. Priority 2: Central Cloudflare R2 Storage (Primary Platform CDN, $0 egress, supports image & video)
                if (_r2Storage != null && _r2Storage.IsConfigured())
                {
                    var r2Folder = $"tenants/{safeTenantKey}/{safeFolder}";
                    await using var stream = file.OpenReadStream();
                    var r2Result = await _r2Storage.UploadAssetAsync(stream, safeFileName, analysis.VerifiedContentType, r2Folder);
                    if (r2Result.Success && !string.IsNullOrWhiteSpace(r2Result.Url))
                    {
                        await RecordStoreMediaUsageAsync(file, r2Result.Url, r2Result.Key ?? string.Empty, analysis.VerifiedContentType, "CloudflareR2", safeTenantKey);

                        return Ok(ApiResponse<object>.SuccessResponse(new
                        {
                            url = r2Result.Url,
                            key = r2Result.Key,
                            fileName = safeFileName,
                            fileSize = file.Length,
                            contentType = analysis.VerifiedContentType,
                            mediaType = analysis.MediaType,
                            storageProvider = "cloudflare_r2"
                        }, "Product media uploaded to Cloudflare R2 storage."));
                    }

                    r2FailureReason = r2Result.Message;
                    _logger?.LogWarning("[StoreUpload] Cloudflare R2 upload failed for '{FileName}': {Msg}", safeFileName, r2Result.Message);
                }

                // 4. Priority 3: Central Platform Cloudinary Fallback (only when R2 is unavailable/unconfigured)
                try
                {
                    var (fallbackUrl, fallbackId) = isVideo
                        ? await _cloudinaryService.UploadVideoWithPublicIdAsync(file, $"{safeTenantKey}/{safeFolder}")
                        : await _cloudinaryService.UploadImageWithPublicIdAsync(file, $"{safeTenantKey}/{safeFolder}");

                    await RecordStoreMediaUsageAsync(file, fallbackUrl, fallbackId, analysis.VerifiedContentType, "Cloudinary", safeTenantKey);

                    return Ok(ApiResponse<object>.SuccessResponse(new
                    {
                        url = fallbackUrl,
                        key = fallbackId,
                        fileName = safeFileName,
                        fileSize = file.Length,
                        contentType = analysis.VerifiedContentType,
                        mediaType = analysis.MediaType,
                        storageProvider = "platform_cloudinary"
                    }, "Product media uploaded successfully."));
                }
                catch (Exception fallbackEx) when (!string.IsNullOrWhiteSpace(r2FailureReason))
                {
                    throw new InvalidOperationException($"R2 error: {r2FailureReason} | Cloudinary fallback error: {fallbackEx.Message}", fallbackEx);
                }
            }
            catch (Exception ex)
            {
                _logger?.LogError(ex, "[StoreUpload] Failed to upload verified media '{FileName}'", file.FileName);
                return StatusCode(500, ApiResponse<object>.FailureResponse($"Cloud storage upload failed: {ex.Message}"));
            }
        }

        private async Task RecordStoreMediaUsageAsync(
            IFormFile file,
            string url,
            string storageKey,
            string contentType,
            string storageProvider,
            string tenantKey)
        {
            try
            {
                var ext = Path.GetExtension(file.FileName).TrimStart('.').ToUpperInvariant();
                _context.CmsMediaFiles.Add(new CmsMediaFile
                {
                    Id = Guid.NewGuid(),
                    FileName = Path.GetFileName(file.FileName),
                    FileUrl = url,
                    StorageKey = storageKey,
                    FileType = string.IsNullOrWhiteSpace(ext) ? "MEDIA" : ext,
                    ContentType = contentType,
                    FileSizeBytes = file.Length,
                    StorageProvider = storageProvider,
                    UploadedBy = User?.Identity?.Name ?? User?.FindFirst(ClaimTypes.Email)?.Value,
                    CreatedAtUtc = DateTime.UtcNow
                });
                await _context.SaveChangesAsync();

                long totalBytes = await _context.CmsMediaFiles.SumAsync(f => (long?)f.FileSizeBytes) ?? 0;
                if (_masterDb != null && !string.IsNullOrWhiteSpace(tenantKey))
                {
                    var mt = await _masterDb.MasterTenantCatalogs
                        .FirstOrDefaultAsync(t => t.TenantKey.ToLower() == tenantKey);
                    if (mt != null)
                    {
                        mt.StorageUsedBytes = totalBytes;
                        await _masterDb.SaveChangesAsync();
                    }
                }
            }
            catch
            {
                // Storage telemetry failures never block successful media uploads
            }
        }

        // ==========================================
        // 1. PRODUCTS MANAGEMENT (CRUD)
        // ==========================================

        [HttpGet]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        public async Task<IActionResult> GetProducts(
            [FromQuery] string? search,
            [FromQuery] Guid? categoryId,
            [FromQuery] string? categoryName,
            [FromQuery] string? stockFilter,
            [FromQuery] ProductType? type,
            [FromQuery] ProductPublishStatus? status,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 20,
            [FromQuery] int? skip = null)
        {
            var query = _context.BcpProducts.Include(p => p.Category).AsNoTracking().AsQueryable();

            if (!string.IsNullOrWhiteSpace(search))
            {
                string s = search.Trim().ToLower();
                query = query.Where(p => p.Title.ToLower().Contains(s) || (p.Sku != null && p.Sku.ToLower().Contains(s)) || (p.ShortDescription != null && p.ShortDescription.ToLower().Contains(s)));
            }

            if (categoryId.HasValue && categoryId.Value != Guid.Empty)
                query = query.Where(p => p.BcpProductCategoryId == categoryId.Value);
            else if (!string.IsNullOrWhiteSpace(categoryName))
            {
                string cn = categoryName.Trim().ToLower();
                if (cn == "uncategorized")
                    query = query.Where(p => p.BcpProductCategoryId == null);
                else
                    query = query.Where(p => p.Category != null && p.Category.Title.ToLower() == cn);
            }

            if (!string.IsNullOrWhiteSpace(stockFilter))
            {
                var sf = stockFilter.Trim().ToLowerInvariant();
                if (sf == "low-stock")
                {
                    query = query.Where(p => p.TrackInventory && p.StockQuantity <= p.LowStockThreshold);
                }
                else if (sf == "zero-sale")
                {
                    query = query.Where(p => !_context.BcpProductOrderItems.Any(i =>
                        i.BcpProductId == p.Id &&
                        i.Order != null &&
                        i.Order.OrderStatus != ProductOrderStatus.Cancelled &&
                        i.Order.OrderStatus != ProductOrderStatus.Refunded));
                }
                else if (sf == "selling")
                {
                    query = query.Where(p => _context.BcpProductOrderItems.Any(i =>
                        i.BcpProductId == p.Id &&
                        i.Order != null &&
                        i.Order.OrderStatus != ProductOrderStatus.Cancelled &&
                        i.Order.OrderStatus != ProductOrderStatus.Refunded));
                }
            }

            if (type.HasValue)
                query = query.Where(p => p.Type == type.Value);

            if (status.HasValue)
                query = query.Where(p => p.PublishStatus == status.Value);

            await StoreSchemaInitializer.EnsurePhase1SchemaAsync(_context);
            var displayConfig = await ReadStoreDisplayConfigAsync();

            int totalCount = await query.CountAsync();
            var items = await query
                .OrderByDescending(p => p.IsFeatured)
                .ThenBy(p => p.SortOrder == 0 ? int.MaxValue : p.SortOrder)
                .ThenBy(p => p.Category != null ? p.Category.SortOrder : int.MaxValue)
                .ThenByDescending(p => p.CreatedAtUtc)
                .Skip(skip.HasValue && skip.Value >= 0 ? skip.Value : (page - 1) * pageSize)
                .Take(pageSize)
                .Select(p => new
                {
                    p.Id,
                    p.Title,
                    p.Slug,
                    p.ShortDescription,
                    p.Type,
                    TypeName = p.Type.ToString(),
                    p.PublishStatus,
                    StatusName = p.PublishStatus.ToString(),
                    p.Price,
                    p.CostPrice,
                    p.CompareAtPrice,
                    p.Currency,
                    p.Sku,
                    p.Barcode,
                    p.CoverImageUrl,
                    p.StockQuantity,
                    p.TrackInventory,
                    p.ExpiryDate,
                    p.IsFeatured,
                    p.IsScheduled,
                    p.ScheduledReleaseUtc,
                    p.PublishedAtUtc,
                    p.CreatedAtUtc,
                    p.BcpProductCategoryId,
                    CategoryTitle = p.Category != null ? p.Category.Title : "Uncategorized",
                    OrderCount = _context.BcpProductOrderItems.Count(i => i.BcpProductId == p.Id),
                    sortOrder = p.SortOrder
                })
                .ToListAsync();

            var (currCode, currSymbol) = await GetActiveCurrencyAsync();
            var categories = await _context.BcpProductCategories
                .AsNoTracking()
                .Where(c => c.Publish)
                .OrderBy(c => c.SortOrder)
                .ThenBy(c => c.Title)
                .Select(c => new
                {
                    c.Id,
                    c.Title,
                    c.Slug,
                    c.Icon,
                    ProductCount = _context.BcpProducts.Count(p => p.BcpProductCategoryId == c.Id && p.PublishStatus == ProductPublishStatus.Published)
                })
                .ToListAsync();

            var enabledProductTypes = await GetEnabledProductTypesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                items,
                categories,
                enabledProductTypes,
                totalCount,
                page,
                pageSize,
                currencyCode = currCode,
                currencySymbol = currSymbol,
                displayConfig = new
                {
                    storeProductsPerRow = displayConfig.StoreProductsPerRow,
                    menuProductsPerRow = displayConfig.MenuProductsPerRow
                }
            }));
        }

        /// <summary>
        /// Sanitizes and normalizes a JSON array of related product GUIDs, removing duplicates and self-references.
        /// </summary>
        private static string? NormalizeRelatedProductIdsJson(string? rawJson, Guid selfId)
        {
            if (string.IsNullOrWhiteSpace(rawJson)) return null;
            try
            {
                var parsed = JsonSerializer.Deserialize<List<string>>(rawJson);
                if (parsed == null || parsed.Count == 0) return null;

                var clean = new List<string>();
                var seen = new HashSet<Guid>();
                foreach (var entry in parsed)
                {
                    if (Guid.TryParse(entry, out var g) && g != Guid.Empty && g != selfId && seen.Add(g))
                    {
                        clean.Add(g.ToString());
                        if (clean.Count >= 12) break;
                    }
                }
                return clean.Count > 0 ? JsonSerializer.Serialize(clean) : null;
            }
            catch
            {
                return null;
            }
        }

        /// <summary>
        /// Resolves only the manually curated related / add-on products linked to an item,
        /// preserving the merchant's selected order so unrelated products are never shown.
        /// </summary>
        private async Task<(List<object> Items, bool HasManualPicks)> ResolveRelatedProductsAsync(
            BcpProduct product,
            bool publishedOnly,
            int maxCount = 12)
        {
            var manualIds = new List<Guid>();
            if (!string.IsNullOrWhiteSpace(product.RelatedProductIdsJson))
            {
                try
                {
                    var rawIds = JsonSerializer.Deserialize<List<string>>(product.RelatedProductIdsJson);
                    if (rawIds != null)
                    {
                        foreach (var raw in rawIds)
                        {
                            if (Guid.TryParse(raw, out var gid) && gid != Guid.Empty && gid != product.Id && !manualIds.Contains(gid))
                            {
                                manualIds.Add(gid);
                                if (manualIds.Count >= maxCount) break;
                            }
                        }
                    }
                }
                catch { }
            }

            var results = new List<object>();
            var usedIds = new HashSet<Guid> { product.Id };

            if (manualIds.Count > 0)
            {
                var manualQuery = _context.BcpProducts
                    .Include(p => p.Category)
                    .AsNoTracking()
                    .Where(p => manualIds.Contains(p.Id));

                if (publishedOnly)
                    manualQuery = manualQuery.Where(p => p.PublishStatus == ProductPublishStatus.Published);

                var manualMap = (await manualQuery.ToListAsync()).ToDictionary(p => p.Id);
                foreach (var mid in manualIds)
                {
                    if (manualMap.TryGetValue(mid, out var rp) && usedIds.Add(rp.Id))
                    {
                        results.Add(new
                        {
                            rp.Id,
                            rp.Title,
                            rp.Slug,
                            rp.ShortDescription,
                            rp.Price,
                            rp.CompareAtPrice,
                            rp.CoverImageUrl,
                            rp.Type,
                            rp.PublishStatus,
                            rp.StockQuantity,
                            rp.TrackInventory,
                            CategoryTitle = rp.Category != null ? rp.Category.Title : "General",
                            IsManual = true
                        });
                    }
                }
            }

            return (results, results.Count > 0);
        }

        /// <summary>
        /// Request payload for updating manually linked related / add-on products from Product Details.
        /// </summary>
        public sealed class UpdateRelatedProductsRequest
        {
            /// <summary>Ordered list of related product IDs to link to the target product.</summary>
            public List<Guid>? RelatedProductIds { get; set; }
        }

        /// <summary>
        /// Saves the manually curated related / add-on products for a specific product directly from Admin Details.
        /// </summary>
        [HttpPut("{id:guid}/related-products")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Catalog", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> UpdateRelatedProducts(Guid id, [FromBody] UpdateRelatedProductsRequest request)
        {
            var product = await _context.BcpProducts.FirstOrDefaultAsync(p => p.Id == id);
            if (product == null)
                return NotFound(ApiResponse<object>.FailureResponse("Product not found."));

            var cleanIds = (request?.RelatedProductIds ?? new List<Guid>())
                .Where(g => g != Guid.Empty && g != id)
                .Distinct()
                .Take(12)
                .Select(g => g.ToString())
                .ToList();

            product.RelatedProductIdsJson = cleanIds.Count > 0 ? JsonSerializer.Serialize(cleanIds) : null;
            product.UpdatedAtUtc = DateTime.UtcNow;
            await _context.SaveChangesAsync();

            var (relatedProducts, hasManualRelated) = await ResolveRelatedProductsAsync(product, publishedOnly: false, maxCount: 12);

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                relatedProductIds = cleanIds,
                relatedProducts,
                hasManualRelated
            }, cleanIds.Count > 0 ? $"{cleanIds.Count} related product(s) saved." : "Related products cleared."));
        }

        /// <summary>
        /// Request payload for updating a product's cover image, gallery images, and demo video directly from Admin Product Details.
        /// </summary>
        public sealed class UpdateProductMediaRequest
        {
            /// <summary>Primary/default cover image URL.</summary>
            public string? CoverImageUrl { get; set; }

            /// <summary>Optional storage key of the primary cover image.</summary>
            public string? CoverImageKey { get; set; }

            /// <summary>JSON array of additional gallery image URLs.</summary>
            public string? GalleryImagesJson { get; set; }

            /// <summary>Optional product demo video URL.</summary>
            public string? DemoVideoUrl { get; set; }
        }

        /// <summary>
        /// Updates a product's default cover image, gallery images, and video directly from the Admin Product Details view.
        /// </summary>
        [HttpPut("{id:guid}/media")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Catalog", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> UpdateProductMedia(Guid id, [FromBody] UpdateProductMediaRequest request)
        {
            var product = await _context.BcpProducts.FirstOrDefaultAsync(p => p.Id == id);
            if (product == null)
                return NotFound(ApiResponse<object>.FailureResponse("Product not found."));

            product.CoverImageUrl = string.IsNullOrWhiteSpace(request?.CoverImageUrl) ? null : request.CoverImageUrl.Trim();
            if (request?.CoverImageKey != null)
            {
                product.CoverImageKey = string.IsNullOrWhiteSpace(request.CoverImageKey) ? null : request.CoverImageKey.Trim();
            }
            product.GalleryImagesJson = string.IsNullOrWhiteSpace(request?.GalleryImagesJson) ? null : request.GalleryImagesJson.Trim();
            product.DemoVideoUrl = string.IsNullOrWhiteSpace(request?.DemoVideoUrl) ? null : request.DemoVideoUrl.Trim();
            product.UpdatedAtUtc = DateTime.UtcNow;

            await _context.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                product.CoverImageUrl,
                product.CoverImageKey,
                product.GalleryImagesJson,
                product.DemoVideoUrl
            }, "Product media updated."));
        }

        [HttpGet("{id:guid}")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        public async Task<IActionResult> GetProductById(Guid id)
        {
            var product = await _context.BcpProducts.Include(p => p.Category).AsNoTracking().FirstOrDefaultAsync(p => p.Id == id);
            if (product == null)
                return NotFound(ApiResponse<object>.FailureResponse("Product not found."));

            int orderCount = await _context.BcpProductOrderItems.CountAsync(i => i.BcpProductId == id);
            var (currCode, currSymbol) = await GetActiveCurrencyAsync();
            var (enabledProductTypes, enableProductWeight, enableProductSkuAndBarcode, isFoodAndBeverage, enableDelivery, enablePickup, enableCounterSales) = await GetStoreProductCapabilitiesAsync();
            var enableProductExpiryDate = await _context.BcpTenantDeliverySettings.AsNoTracking().Select(s => s.EnableProductExpiryDate).FirstOrDefaultAsync();
            var (relatedProducts, hasManualRelated) = await ResolveRelatedProductsAsync(product, publishedOnly: false, maxCount: 12);

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                product,
                orderCount,
                canDelete = orderCount == 0,
                relatedProducts,
                hasManualRelated,
                enabledProductTypes,
                enableProductWeight,
                enableProductSkuAndBarcode,
                enableProductExpiryDate,
                isFoodAndBeverage,
                enableDelivery,
                enablePickup,
                enableCounterSales,
                currencyCode = currCode,
                currencySymbol = currSymbol
            }));
        }

        [HttpGet("by-slug/{slug}")]
        [HttpGet("public/{slug}")]
        [AllowAnonymous]
        public async Task<IActionResult> GetProductBySlug(string slug)
        {
            var product = await _context.BcpProducts
                .Include(p => p.Category)
                .AsNoTracking()
                .FirstOrDefaultAsync(p => p.Slug.ToLower() == slug.ToLower() && p.PublishStatus == ProductPublishStatus.Published);

            if (product == null)
                return NotFound(ApiResponse<object>.FailureResponse("Product not found or unavailable."));

            var (currCode, currSymbol) = await GetActiveCurrencyAsync();
            var (relatedProducts, _) = await ResolveRelatedProductsAsync(product, publishedOnly: true, maxCount: 12);
            var enabledProductTypes = await GetEnabledProductTypesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                product = new
                {
                    product.Id,
                    product.Title,
                    product.Slug,
                    product.ShortDescription,
                    product.FullDescription,
                    product.Type,
                    TypeName = product.Type.ToString(),
                    product.Price,
                    product.CompareAtPrice,
                    product.Currency,
                    product.Sku,
                    product.CoverImageUrl,
                    product.GalleryImagesJson,
                    product.DemoVideoUrl,
                    product.ProductOptionsJson,
                    product.ProductAttributesJson,
                    product.RelatedProductIdsJson,
                    product.AvailableForDelivery,
                    product.AvailableForPickup,
                    product.AvailableForPos,
                    product.ExpiryDate,
                    product.StockQuantity,
                    product.TrackInventory,
                    product.RequiresShipping,
                    product.DeliveryTimeframeDays,
                    product.RequiresBookingSchedule,
                    product.ConsultationDurationMinutes,
                    product.DeliverablesSummary,
                    product.VersionTag,
                    product.FileSize,
                    product.RequiresLicenseKey,
                    product.BillingInterval,
                    product.TrialPeriodDays,
                    product.Category,
                    product.Tags,
                    product.IsFeatured,
                    product.MetaTitle,
                    product.MetaDescription,
                    product.CreatedAtUtc
                },
                relatedProducts,
                enabledProductTypes,
                currencyCode = currCode,
                currencySymbol = currSymbol
            }));
        }

        [HttpGet("public/catalog")]
        [AllowAnonymous]
        public async Task<IActionResult> GetPublicCatalog(
            [FromQuery] string? search,
            [FromQuery] Guid? categoryId,
            [FromQuery] ProductType? type,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 24,
            [FromQuery] int? skip = null)
        {
            var query = _context.BcpProducts
                .Include(p => p.Category)
                .AsNoTracking()
                .Where(p => p.PublishStatus == ProductPublishStatus.Published);

            if (!string.IsNullOrWhiteSpace(search))
            {
                string s = search.Trim().ToLower();
                query = query.Where(p => p.Title.ToLower().Contains(s) || (p.ShortDescription != null && p.ShortDescription.ToLower().Contains(s)) || (p.Tags != null && p.Tags.ToLower().Contains(s)));
            }

            if (categoryId.HasValue && categoryId.Value != Guid.Empty)
                query = query.Where(p => p.BcpProductCategoryId == categoryId.Value);

            if (type.HasValue)
                query = query.Where(p => p.Type == type.Value);

            await StoreSchemaInitializer.EnsurePhase1SchemaAsync(_context);
            var displayConfig = await ReadStoreDisplayConfigAsync();

            int totalCount = await query.CountAsync();
            int effectiveSkip = skip.HasValue ? Math.Max(0, skip.Value) : Math.Max(0, page - 1) * pageSize;
            var items = await query
                .OrderByDescending(p => p.IsFeatured)
                .ThenBy(p => p.SortOrder == 0 ? int.MaxValue : p.SortOrder)
                .ThenBy(p => p.Category != null ? p.Category.SortOrder : int.MaxValue)
                .ThenByDescending(p => p.CreatedAtUtc)
                .Skip(effectiveSkip)
                .Take(pageSize)
                .Select(p => new
                {
                    p.Id,
                    p.Title,
                    p.Slug,
                    p.ShortDescription,
                    p.Type,
                    TypeName = p.Type.ToString(),
                    p.Price,
                    p.CompareAtPrice,
                    p.Currency,
                    p.CoverImageUrl,
                    p.StockQuantity,
                    p.TrackInventory,
                    p.ExpiryDate,
                    p.IsFeatured,
                    p.Tags,
                    categoryId = p.BcpProductCategoryId,
                    CategoryTitle = p.Category != null ? p.Category.Title : "General",
                    sortOrder = p.SortOrder
                })
                .ToListAsync();

            var (currCode, currSymbol) = await GetActiveCurrencyAsync();
            var categories = await _context.BcpProductCategories
                .AsNoTracking()
                .Where(c => c.Publish)
                .OrderBy(c => c.SortOrder)
                .ThenBy(c => c.Title)
                .Select(c => new
                {
                    c.Id,
                    c.Title,
                    c.Slug,
                    c.Icon,
                    ProductCount = _context.BcpProducts.Count(p => p.BcpProductCategoryId == c.Id && p.PublishStatus == ProductPublishStatus.Published)
                })
                .ToListAsync();

            var enabledProductTypes = await GetEnabledProductTypesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                items,
                categories,
                enabledProductTypes,
                totalCount,
                page,
                pageSize,
                currencyCode = currCode,
                currencySymbol = currSymbol,
                storeProductsPerRow = displayConfig.StoreProductsPerRow,
                menuProductsPerRow = displayConfig.MenuProductsPerRow
            }));
        }

        /// <summary>
        /// High-speed indexed POS lookup for 200,000+ SKU supermarkets: supports exact Barcode/SKU scan
        /// (<paramref name="code"/>) and paginated server-side search (<paramref name="search"/>).
        /// </summary>
        [HttpGet("pos-lookup")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        public async Task<IActionResult> PosLookup(
            [FromQuery] string? code,
            [FromQuery] string? search,
            [FromQuery] Guid? categoryId,
            [FromQuery] int pageSize = 24)
        {
            await StoreSchemaInitializer.EnsurePhase1SchemaAsync(_context);
            pageSize = Math.Clamp(pageSize, 1, 100);

            if (!string.IsNullOrWhiteSpace(code))
            {
                string c = code.Trim();
                var exact = await _context.BcpProducts
                    .AsNoTracking()
                    .Where(p => p.PublishStatus != ProductPublishStatus.Archived && p.AvailableForPos && (p.Barcode == c || p.Sku == c))
                    .Select(p => new
                    {
                        p.Id,
                        p.Title,
                        p.Slug,
                        p.Price,
                        p.CostPrice,
                        p.Sku,
                        p.Barcode,
                        p.CoverImageUrl,
                        p.StockQuantity,
                        p.TrackInventory,
                        p.TaxCategory,
                        CategoryTitle = p.Category != null ? p.Category.Title : "General"
                    })
                    .FirstOrDefaultAsync();

                return Ok(ApiResponse<object>.SuccessResponse(new
                {
                    exactMatch = exact,
                    items = exact != null ? new[] { exact } : Array.Empty<object>()
                }));
            }

            var q = _context.BcpProducts
                .AsNoTracking()
                .Where(p => p.PublishStatus != ProductPublishStatus.Archived && p.AvailableForPos);

            if (categoryId.HasValue && categoryId.Value != Guid.Empty)
                q = q.Where(p => p.BcpProductCategoryId == categoryId.Value);

            if (!string.IsNullOrWhiteSpace(search))
            {
                string s = search.Trim();
                q = q.Where(p => p.Title.Contains(s) || (p.Barcode != null && p.Barcode.Contains(s)) || (p.Sku != null && p.Sku.Contains(s)));
            }

            var list = await q
                .OrderByDescending(p => p.IsFeatured)
                .ThenBy(p => p.SortOrder == 0 ? int.MaxValue : p.SortOrder)
                .ThenBy(p => p.Title)
                .Take(pageSize)
                .Select(p => new
                {
                    p.Id,
                    p.Title,
                    p.Slug,
                    p.Price,
                    p.CostPrice,
                    p.Sku,
                    p.Barcode,
                    p.CoverImageUrl,
                    p.StockQuantity,
                    p.TrackInventory,
                    p.TaxCategory,
                    CategoryTitle = p.Category != null ? p.Category.Title : "General"
                })
                .ToListAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new { exactMatch = (object?)null, items = list }));
        }

        [HttpPost]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Catalog", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> CreateProduct([FromBody] BcpProduct dto)
        {
            await StoreSchemaInitializer.EnsurePhase1SchemaAsync(_context);
            if (string.IsNullOrWhiteSpace(dto.Title))
                return BadRequest(ApiResponse<object>.FailureResponse("Product title is required."));

            var (currCode, _) = await GetActiveCurrencyAsync();
            int nextSort = dto.SortOrder > 0
                ? dto.SortOrder
                : ((await _context.BcpProducts.AsNoTracking().Select(p => (int?)p.SortOrder).MaxAsync()) ?? 0) + 1;

            string baseSlug = string.IsNullOrWhiteSpace(dto.Slug) ? GenerateSlug(dto.Title) : GenerateSlug(dto.Slug);
            string finalSlug = baseSlug;
            int counter = 1;
            while (await _context.BcpProducts.AnyAsync(p => p.Slug.ToLower() == finalSlug.ToLower()))
            {
                finalSlug = $"{baseSlug}-{counter++}";
            }

            var product = new BcpProduct
            {
                Id = Guid.CreateVersion7(),
                Title = dto.Title.Trim(),
                Slug = finalSlug,
                ShortDescription = dto.ShortDescription,
                FullDescription = dto.FullDescription,
                Type = dto.Type,
                PublishStatus = dto.PublishStatus,
                Price = dto.Price,
                CompareAtPrice = dto.CompareAtPrice,
                Currency = currCode,
                Sku = dto.Sku?.Trim(),
                Barcode = dto.Barcode?.Trim(),
                CoverImageUrl = dto.CoverImageUrl,
                CoverImageKey = dto.CoverImageKey,
                GalleryImagesJson = dto.GalleryImagesJson,
                DemoVideoUrl = dto.DemoVideoUrl,
                IsScheduled = dto.IsScheduled,
                ScheduledReleaseUtc = dto.IsScheduled ? dto.ScheduledReleaseUtc : null,
                PublishedAtUtc = dto.PublishStatus == ProductPublishStatus.Published ? DateTime.UtcNow : null,
                DownloadFileUrl = dto.DownloadFileUrl,
                VersionTag = dto.VersionTag,
                FileSize = dto.FileSize,
                RequiresLicenseKey = dto.RequiresLicenseKey,
                LicenseKeyPattern = dto.LicenseKeyPattern,
                DeliveryTimeframeDays = dto.DeliveryTimeframeDays,
                RequiresBookingSchedule = dto.RequiresBookingSchedule,
                ConsultationDurationMinutes = dto.ConsultationDurationMinutes,
                DeliverablesSummary = dto.DeliverablesSummary,
                TrackInventory = dto.TrackInventory,
                StockQuantity = dto.StockQuantity,
                LowStockThreshold = dto.LowStockThreshold,
                WeightKg = dto.WeightKg,
                RequiresShipping = dto.AvailableForDelivery || dto.AvailableForPickup,
                AvailableForDelivery = dto.AvailableForDelivery,
                AvailableForPickup = dto.AvailableForPickup,
                AvailableForPos = dto.AvailableForPos,
                ExpiryDate = dto.ExpiryDate,
                ProductOptionsJson = dto.ProductOptionsJson,
                ProductAttributesJson = dto.ProductAttributesJson,
                RelatedProductIdsJson = NormalizeRelatedProductIdsJson(dto.RelatedProductIdsJson, Guid.Empty),
                BillingInterval = dto.BillingInterval,
                TrialPeriodDays = dto.TrialPeriodDays,
                AutoRenew = dto.AutoRenew,
                BcpProductCategoryId = dto.BcpProductCategoryId != Guid.Empty ? dto.BcpProductCategoryId : null,
                Tags = dto.Tags,
                IsFeatured = dto.IsFeatured,
                CostPrice = Math.Max(0m, dto.CostPrice),
                SortOrder = nextSort,
                MetaTitle = dto.MetaTitle,
                MetaDescription = dto.MetaDescription,
                CreatedAtUtc = DateTime.UtcNow
            };

            _context.BcpProducts.Add(product);

            // If scheduled release, enqueue to JobQueue (BcpScheduledJobQueue)
            if (product.IsScheduled && product.ScheduledReleaseUtc.HasValue)
            {
                _context.BcpScheduledJobQueues.Add(new BcpScheduledJobQueue
                {
                    Id = Guid.CreateVersion7(),
                    SourceId = product.Id.ToString(),
                    SourceModel = "Product",
                    ActionType = "PublishScheduledProduct",
                    ScheduledAt = product.ScheduledReleaseUtc.Value,
                    Status = BcpQueueStatus.Queued,
                    Payload = JsonSerializer.Serialize(new { ProductId = product.Id, product.Title }),
                    CreatedAt = DateTime.UtcNow
                });
            }

            await _context.SaveChangesAsync();
            return Ok(ApiResponse<object>.SuccessResponse(product, "Product created successfully."));
        }

        [HttpPut("{id:guid}")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Catalog", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> UpdateProduct(Guid id, [FromBody] BcpProduct dto)
        {
            await StoreSchemaInitializer.EnsurePhase1SchemaAsync(_context);
            var product = await _context.BcpProducts.FirstOrDefaultAsync(p => p.Id == id);
            if (product == null)
                return NotFound(ApiResponse<object>.FailureResponse("Product not found."));

            if (string.IsNullOrWhiteSpace(dto.Title))
                return BadRequest(ApiResponse<object>.FailureResponse("Product title is required."));

            string baseSlug = string.IsNullOrWhiteSpace(dto.Slug) ? GenerateSlug(dto.Title) : GenerateSlug(dto.Slug);
            string finalSlug = baseSlug;
            int counter = 1;
            while (await _context.BcpProducts.AnyAsync(p => p.Slug.ToLower() == finalSlug.ToLower() && p.Id != id))
            {
                finalSlug = $"{baseSlug}-{counter++}";
            }

            product.Title = dto.Title.Trim();
            product.Slug = finalSlug;
            product.ShortDescription = dto.ShortDescription;
            product.FullDescription = dto.FullDescription;
            product.Type = dto.Type;
            product.PublishStatus = dto.PublishStatus;
            product.Price = dto.Price;
            product.CostPrice = Math.Max(0m, dto.CostPrice);
            product.CompareAtPrice = dto.CompareAtPrice;
            product.Sku = dto.Sku?.Trim();
            product.Barcode = dto.Barcode?.Trim();
            if (dto.SortOrder > 0) product.SortOrder = dto.SortOrder;
            product.CoverImageUrl = dto.CoverImageUrl;
            product.CoverImageKey = dto.CoverImageKey;
            product.GalleryImagesJson = dto.GalleryImagesJson;
            product.DemoVideoUrl = dto.DemoVideoUrl;
            product.IsScheduled = dto.IsScheduled;
            product.ScheduledReleaseUtc = dto.IsScheduled ? dto.ScheduledReleaseUtc : null;
            product.PublishedAtUtc = dto.PublishStatus == ProductPublishStatus.Published && product.PublishedAtUtc == null ? DateTime.UtcNow : product.PublishedAtUtc;
            product.DownloadFileUrl = dto.DownloadFileUrl;
            product.VersionTag = dto.VersionTag;
            product.FileSize = dto.FileSize;
            product.RequiresLicenseKey = dto.RequiresLicenseKey;
            product.LicenseKeyPattern = dto.LicenseKeyPattern;
            product.DeliveryTimeframeDays = dto.DeliveryTimeframeDays;
            product.RequiresBookingSchedule = dto.RequiresBookingSchedule;
            product.ConsultationDurationMinutes = dto.ConsultationDurationMinutes;
            product.DeliverablesSummary = dto.DeliverablesSummary;
            product.TrackInventory = dto.TrackInventory;
            product.StockQuantity = dto.StockQuantity;
            product.LowStockThreshold = dto.LowStockThreshold;
            product.WeightKg = dto.WeightKg;
            product.RequiresShipping = dto.AvailableForDelivery || dto.AvailableForPickup;
            product.AvailableForDelivery = dto.AvailableForDelivery;
            product.AvailableForPickup = dto.AvailableForPickup;
            product.AvailableForPos = dto.AvailableForPos;
            if (product.ExpiryDate != dto.ExpiryDate)
            {
                product.ExpiryDate = dto.ExpiryDate;
                product.ExpiryAlertSentAtUtc = null;
            }
            product.ProductOptionsJson = dto.ProductOptionsJson;
            product.ProductAttributesJson = dto.ProductAttributesJson;
            product.RelatedProductIdsJson = NormalizeRelatedProductIdsJson(dto.RelatedProductIdsJson, product.Id);
            product.BillingInterval = dto.BillingInterval;
            product.TrialPeriodDays = dto.TrialPeriodDays;
            product.AutoRenew = dto.AutoRenew;
            product.BcpProductCategoryId = dto.BcpProductCategoryId != Guid.Empty ? dto.BcpProductCategoryId : null;
            product.Tags = dto.Tags;
            product.IsFeatured = dto.IsFeatured;
            product.MetaTitle = dto.MetaTitle;
            product.MetaDescription = dto.MetaDescription;
            product.UpdatedAtUtc = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(ApiResponse<object>.SuccessResponse(product, "Product updated successfully."));
        }

        [HttpDelete("{id:guid}")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Catalog", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> DeleteProduct(Guid id)
        {
            var product = await _context.BcpProducts.FirstOrDefaultAsync(p => p.Id == id);
            if (product == null)
                return NotFound(ApiResponse<object>.FailureResponse("Product not found."));

            // ⚠️ STRICT ORDER-LINKED DELETION SAFEGUARD
            int orderCount = await _context.BcpProductOrderItems.CountAsync(i => i.BcpProductId == id);
            if (orderCount > 0)
            {
                return BadRequest(ApiResponse<object>.FailureResponse(
                    $"This product cannot be deleted because it is linked to {orderCount} customer order record(s). To preserve historical financial integrity, please disable or archive the product instead."));
            }

            _context.BcpProducts.Remove(product);
            await _context.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(null, $"Product '{product.Title}' deleted successfully."));
        }

        [HttpPut("{id:guid}/disable")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Catalog", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> DisableProduct(Guid id)
        {
            var product = await _context.BcpProducts.FirstOrDefaultAsync(p => p.Id == id);
            if (product == null)
                return NotFound(ApiResponse<object>.FailureResponse("Product not found."));

            product.PublishStatus = ProductPublishStatus.Archived;
            product.UpdatedAtUtc = DateTime.UtcNow;
            await _context.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(product, $"Product '{product.Title}' has been disabled and archived."));
        }

        // ==========================================
        // 2. CATEGORIES MANAGEMENT (CRUD)
        // ==========================================

        [HttpGet("categories")]
        [AllowAnonymous]
        public async Task<IActionResult> GetCategories()
        {
            var categories = await _context.BcpProductCategories
                .AsNoTracking()
                .OrderBy(c => c.SortOrder)
                .ThenBy(c => c.Title)
                .Select(c => new
                {
                    c.Id,
                    c.Title,
                    c.Slug,
                    c.Description,
                    c.Icon,
                    c.BannerUrl,
                    c.ParentId,
                    c.SortOrder,
                    c.Publish,
                    c.CreatedAtUtc,
                    ProductCount = _context.BcpProducts.Count(p => p.BcpProductCategoryId == c.Id)
                })
                .ToListAsync();

            return Ok(ApiResponse<object>.SuccessResponse(categories));
        }

        [HttpGet("categories/{id:guid}")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        public async Task<IActionResult> GetCategoryById(Guid id)
        {
            var category = await _context.BcpProductCategories.AsNoTracking().FirstOrDefaultAsync(c => c.Id == id);
            if (category == null)
                return NotFound(ApiResponse<object>.FailureResponse("Category not found."));

            int productCount = await _context.BcpProducts.CountAsync(p => p.BcpProductCategoryId == id);
            return Ok(ApiResponse<object>.SuccessResponse(new { category, productCount }));
        }

        [HttpPost("categories")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Catalog", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> CreateCategory([FromBody] BcpProductCategory dto)
        {
            if (string.IsNullOrWhiteSpace(dto.Title))
                return BadRequest(ApiResponse<object>.FailureResponse("Category title is required."));

            string baseSlug = string.IsNullOrWhiteSpace(dto.Slug) ? GenerateSlug(dto.Title) : GenerateSlug(dto.Slug);
            string finalSlug = baseSlug;
            int counter = 1;
            while (await _context.BcpProductCategories.AnyAsync(c => c.Slug.ToLower() == finalSlug.ToLower()))
            {
                finalSlug = $"{baseSlug}-{counter++}";
            }

            int sortOrder = dto.SortOrder;
            if (sortOrder <= 0)
            {
                var maxSortOrder = await _context.BcpProductCategories
                    .AsNoTracking()
                    .Select(c => (int?)c.SortOrder)
                    .MaxAsync() ?? 0;
                sortOrder = maxSortOrder + 1;
            }

            var category = new BcpProductCategory
            {
                Id = Guid.CreateVersion7(),
                Title = dto.Title.Trim(),
                Slug = finalSlug,
                Description = dto.Description,
                Icon = string.IsNullOrWhiteSpace(dto.Icon) ? "category" : dto.Icon.Trim(),
                BannerUrl = dto.BannerUrl,
                BannerKey = dto.BannerKey,
                ParentId = dto.ParentId != Guid.Empty ? dto.ParentId : null,
                SortOrder = sortOrder,
                Publish = dto.Publish,
                CreatedAtUtc = DateTime.UtcNow
            };

            _context.BcpProductCategories.Add(category);
            await _context.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(category, "Category created successfully."));
        }

        [HttpPut("categories/{id:guid}")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Catalog", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> UpdateCategory(Guid id, [FromBody] BcpProductCategory dto)
        {
            var category = await _context.BcpProductCategories.FirstOrDefaultAsync(c => c.Id == id);
            if (category == null)
                return NotFound(ApiResponse<object>.FailureResponse("Category not found."));

            if (string.IsNullOrWhiteSpace(dto.Title))
                return BadRequest(ApiResponse<object>.FailureResponse("Category title is required."));

            string baseSlug = string.IsNullOrWhiteSpace(dto.Slug) ? GenerateSlug(dto.Title) : GenerateSlug(dto.Slug);
            string finalSlug = baseSlug;
            int counter = 1;
            while (await _context.BcpProductCategories.AnyAsync(c => c.Slug.ToLower() == finalSlug.ToLower() && c.Id != id))
            {
                finalSlug = $"{baseSlug}-{counter++}";
            }

            category.Title = dto.Title.Trim();
            category.Slug = finalSlug;
            category.Description = dto.Description;
            category.Icon = string.IsNullOrWhiteSpace(dto.Icon) ? "category" : dto.Icon.Trim();
            category.BannerUrl = dto.BannerUrl;
            category.BannerKey = dto.BannerKey;
            category.ParentId = dto.ParentId != Guid.Empty ? dto.ParentId : null;
            category.SortOrder = dto.SortOrder;
            category.Publish = dto.Publish;
            category.UpdatedAtUtc = DateTime.UtcNow;

            await _context.SaveChangesAsync();
            return Ok(ApiResponse<object>.SuccessResponse(category, "Category updated successfully."));
        }

        [HttpDelete("categories/{id:guid}")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Catalog", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> DeleteCategory(Guid id)
        {
            var category = await _context.BcpProductCategories.FirstOrDefaultAsync(c => c.Id == id);
            if (category == null)
                return NotFound(ApiResponse<object>.FailureResponse("Category not found."));

            // Safely unlink products
            var products = await _context.BcpProducts.Where(p => p.BcpProductCategoryId == id).ToListAsync();
            foreach (var p in products)
            {
                p.BcpProductCategoryId = null;
            }

            _context.BcpProductCategories.Remove(category);
            await _context.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(null, $"Category '{category.Title}' deleted and {products.Count} product(s) unlinked."));
        }

        // ==========================================
        // 3. PRODUCT EMAIL BROADCAST & MARKETING
        // ==========================================

        public class ProductBroadcastRequest
        {
            public string CampaignName { get; set; } = string.Empty;
            public string EmailSubject { get; set; } = string.Empty;
            public Guid? ProductId { get; set; }
            public string TemplateType { get; set; } = "ProductLaunch";
            public string HtmlContent { get; set; } = string.Empty;
            public string? AudienceFilter { get; set; } // "AllMembers", "Category:Guid", "ManualUpload"
            public List<string>? ManualEmails { get; set; }
        }

        [HttpPost("marketing/dispatch")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        public async Task<IActionResult> DispatchMarketingCampaign([FromBody] ProductBroadcastRequest req)
        {
            if (string.IsNullOrWhiteSpace(req.CampaignName) || string.IsNullOrWhiteSpace(req.EmailSubject))
                return BadRequest(ApiResponse<object>.FailureResponse("Campaign Name and Subject are required."));

            var recipients = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            // 1. Gather Manual / CSV Emails
            if (req.ManualEmails != null && req.ManualEmails.Count > 0)
            {
                foreach (var em in req.ManualEmails)
                {
                    string clean = em.Trim();
                    if (!string.IsNullOrWhiteSpace(clean) && clean.Contains('@'))
                        recipients.Add(clean);
                }
            }

            // 2. Gather from Member Audience Filter
            if (req.AudienceFilter == "AllMembers")
            {
                var userEmails = await _context.Users.AsNoTracking().Where(u => !string.IsNullOrEmpty(u.Email)).Select(u => u.Email!).ToListAsync();
                foreach (var em in userEmails) recipients.Add(em);
            }
            else if (!string.IsNullOrEmpty(req.AudienceFilter) && req.AudienceFilter.StartsWith("Category:"))
            {
                if (Guid.TryParse(req.AudienceFilter.Replace("Category:", ""), out var catId))
                {
                    var catUserEmails = await _context.Users.AsNoTracking().Where(u => u.BcpUserCategoryId == catId && !string.IsNullOrEmpty(u.Email)).Select(u => u.Email!).ToListAsync();
                    foreach (var em in catUserEmails) recipients.Add(em);
                }
            }

            if (recipients.Count == 0)
                return BadRequest(ApiResponse<object>.FailureResponse("No valid recipient email addresses found for this campaign."));

            string userId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? "System";

            var campaign = new BcpMarketingCampaign
            {
                Id = Guid.CreateVersion7(),
                CampaignName = req.CampaignName.Trim(),
                EmailSubject = req.EmailSubject.Trim(),
                BcpProductId = req.ProductId,
                TemplateType = req.TemplateType,
                HtmlContent = req.HtmlContent,
                AudienceFilter = req.AudienceFilter ?? "Manual",
                TotalRecipients = recipients.Count,
                SentCount = 0,
                FailedCount = 0,
                Status = "Queued",
                CreatedByUserId = userId,
                CreatedAtUtc = DateTime.UtcNow
            };

            _context.BcpMarketingCampaigns.Add(campaign);
            await _context.SaveChangesAsync();

            // Dispatch campaign emails via unified CentralNotificationDispatcher + BcpMessagePools
            int sentCount = 0;
            int failedCount = 0;
            if (_notificationDispatcher != null)
            {
                foreach (var email in recipients)
                {
                    var dispatchRes = await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                    {
                        TargetType = NotificationDispatchTarget.SingleUser,
                        RecipientEmail = email,
                        Title = req.EmailSubject.Trim(),
                        Message = req.EmailSubject.Trim(),
                        EmailSubject = req.EmailSubject.Trim(),
                        EmailHtmlBody = req.HtmlContent,
                        Category = BcpMessageCategory.Marketing,
                        Priority = BcpMessagePriority.Normal,
                        Severity = NotificationSeverity.NewFeature,
                        Channels = NotificationChannels.Email,
                        SendEmailCopy = true
                    });

                    if (dispatchRes.DispatchedEmailCount > 0) sentCount++;
                    else failedCount++;
                }

                campaign.SentCount = sentCount;
                campaign.FailedCount = failedCount;
                campaign.Status = failedCount == recipients.Count ? "Failed" : "Sent";
                await _context.SaveChangesAsync();
            }

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                campaignId = campaign.Id,
                totalRecipients = recipients.Count,
                sentCount,
                failedCount
            }, $"Campaign '{campaign.CampaignName}' dispatched to {sentCount}/{recipients.Count} recipient(s)."));
        }

        [HttpGet("marketing/campaigns")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        public async Task<IActionResult> GetMarketingCampaigns([FromQuery] int page = 1, [FromQuery] int pageSize = 20)
        {
            var query = _context.BcpMarketingCampaigns.Include(c => c.Product).AsNoTracking().OrderByDescending(c => c.CreatedAtUtc);
            int totalCount = await query.CountAsync();
            var items = await query.Skip((page - 1) * pageSize).Take(pageSize).ToListAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new { items, totalCount, page, pageSize }));
        }

        // ==========================================
        // 4. STOREFRONT CHECKOUT & ORDERS
        // ==========================================

        public class CheckoutItemRequest
        {
            public Guid ProductId { get; set; }
            public int Quantity { get; set; } = 1;
        }

        public class CheckoutRequest
        {
            public string CustomerName { get; set; } = string.Empty;
            public string CustomerEmail { get; set; } = string.Empty;
            public string? CustomerPhone { get; set; }
            public string? ShippingAddressLine1 { get; set; }
            public string? ShippingAddressLine2 { get; set; }
            public string? ShippingCity { get; set; }
            public string? ShippingState { get; set; }
            public string? ShippingCountry { get; set; }
            public string? ShippingPostalCode { get; set; }
            public string PaymentMethod { get; set; } = "Manual"; // "Manual", "Card", "BankTransfer"
            public List<CheckoutItemRequest> Items { get; set; } = new();
        }

        [HttpPost("orders/checkout")]
        [AllowAnonymous]
        public async Task<IActionResult> CheckoutOrder([FromBody] CheckoutRequest req)
        {
            if (string.IsNullOrWhiteSpace(req.CustomerName) || string.IsNullOrWhiteSpace(req.CustomerEmail))
                return BadRequest(ApiResponse<object>.FailureResponse("Customer Name and Email are required."));

            if (req.Items == null || req.Items.Count == 0)
                return BadRequest(ApiResponse<object>.FailureResponse("Your cart is empty."));

            var (currCode, currSymbol) = await GetActiveCurrencyAsync();
            var productIds = req.Items.Select(i => i.ProductId).Distinct().ToList();
            var products = await _context.BcpProducts.Where(p => productIds.Contains(p.Id)).ToListAsync();

            if (products.Count == 0)
                return BadRequest(ApiResponse<object>.FailureResponse("Products not found in catalog."));

            string orderNumber = $"ORD-{DateTime.UtcNow:yyyyMMdd}-{Guid.NewGuid().ToString("N")[..6].ToUpper()}";
            string? customerUserId = User.Identity?.IsAuthenticated == true ? User.FindFirstValue(ClaimTypes.NameIdentifier) : null;

            decimal subtotal = 0;
            var orderItems = new List<BcpProductOrderItem>();

            foreach (var itemReq in req.Items)
            {
                var prod = products.FirstOrDefault(p => p.Id == itemReq.ProductId);
                if (prod == null) continue;

                int qty = Math.Max(1, itemReq.Quantity);
                decimal lineTotal = prod.Price * qty;
                subtotal += lineTotal;

                // Inventory decrement for physical goods
                if (prod.Type == ProductType.Physical && prod.TrackInventory)
                {
                    prod.StockQuantity = Math.Max(0, prod.StockQuantity - qty);
                }

                // Generate license key if required
                string? licenseKey = null;
                if (prod.Type == ProductType.Software && prod.RequiresLicenseKey)
                {
                    licenseKey = $"LIC-{Guid.NewGuid().ToString("N")[..4].ToUpper()}-{Guid.NewGuid().ToString("N")[..4].ToUpper()}-{Guid.NewGuid().ToString("N")[..4].ToUpper()}";
                }

                orderItems.Add(new BcpProductOrderItem
                {
                    Id = Guid.CreateVersion7(),
                    BcpProductId = prod.Id,
                    ProductTitle = prod.Title,
                    ProductType = prod.Type,
                    UnitPrice = prod.Price,
                    Quantity = qty,
                    TotalPrice = lineTotal,
                    GeneratedLicenseKey = licenseKey,
                    DownloadAccessToken = prod.Type == ProductType.Software ? Guid.NewGuid().ToString("N") : null,
                    CreatedAtUtc = DateTime.UtcNow
                });
            }

            var order = new BcpProductOrder
            {
                Id = Guid.CreateVersion7(),
                OrderNumber = orderNumber,
                CustomerUserId = customerUserId,
                CustomerName = req.CustomerName.Trim(),
                CustomerEmail = req.CustomerEmail.Trim(),
                CustomerPhone = req.CustomerPhone,
                ShippingAddressLine1 = req.ShippingAddressLine1,
                ShippingAddressLine2 = req.ShippingAddressLine2,
                ShippingCity = req.ShippingCity,
                ShippingState = req.ShippingState,
                ShippingCountry = req.ShippingCountry,
                ShippingPostalCode = req.ShippingPostalCode,
                Subtotal = subtotal,
                TotalAmount = subtotal,
                Currency = currCode,
                PaymentMethod = req.PaymentMethod,
                PaymentStatus = PaymentStatus.Pending,
                OrderStatus = ProductOrderStatus.Pending,
                CreatedAtUtc = DateTime.UtcNow,
                Items = orderItems
            };

            _context.BcpProductOrders.Add(order);

            // Central Financial Ledger Integration: Write to BcpFinanceTransactions with Feature = "ProductCatalog"
            _context.BcpFinanceTransactions.Add(new BcpFinanceTransaction
            {
                Id = Guid.CreateVersion7(),
                UserId = customerUserId,
                DonorName = req.CustomerName.Trim(),
                DonorEmail = req.CustomerEmail.Trim(),
                DonorPhone = req.CustomerPhone,
                Amount = subtotal,
                Currency = currCode,
                TransactionReference = orderNumber,
                PaymentProvider = req.PaymentMethod,
                Feature = "ProductCatalog",
                SourceId = order.Id.ToString(),
                Status = PaymentStatus.Pending,
                CreatedAt = DateTime.UtcNow,
                Notes = $"Commerce Order #{orderNumber} for {orderItems.Count} item(s)."
            });

            await _context.SaveChangesAsync();

            // Dispatch Order Confirmation Email to Customer & New Order Alert to Store Admins
            if (_notificationDispatcher != null)
            {
                try
                {
                    var confirmationHtml = $@"
                        <div style='font-family:Arial,sans-serif; max-width:600px; margin:0 auto; padding:20px; border:1px solid #e2e8f0; border-radius:8px;'>
                            <h2 style='color:#0050e5;'>Thank You for Your Order!</h2>
                            <p>Hi <strong>{System.Net.WebUtility.HtmlEncode(order.CustomerName)}</strong>, your order <strong>#{orderNumber}</strong> has been received.</p>
                            <hr style='border:0; border-top:1px solid #eee; margin:16px 0;'/>
                            <table style='width:100%; border-collapse:collapse;'>
                                <thead>
                                    <tr style='background:#f8fafc; text-align:left;'>
                                        <th style='padding:8px;'>Item</th>
                                        <th style='padding:8px; text-align:center;'>Qty</th>
                                        <th style='padding:8px; text-align:right;'>Price</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {string.Join("", orderItems.Select(i => $"<tr><td style='padding:8px; border-bottom:1px solid #eee;'>{System.Net.WebUtility.HtmlEncode(i.ProductTitle)}</td><td style='padding:8px; border-bottom:1px solid #eee; text-align:center;'>{i.Quantity}</td><td style='padding:8px; border-bottom:1px solid #eee; text-align:right;'>{currSymbol}{i.TotalPrice:N2}</td></tr>"))}
                                </tbody>
                            </table>
                            <h3 style='text-align:right; margin-top:16px;'>Total: {currSymbol}{subtotal:N2} {currCode}</h3>
                            <p style='color:#64748b; font-size:13px; margin-top:20px;'>If you have any questions, simply reply to this email.</p>
                        </div>";

                    var custChannels = NotificationChannels.Email;
                    if (!string.IsNullOrWhiteSpace(customerUserId)) custChannels |= NotificationChannels.InApp | NotificationChannels.Push;
                    if (!string.IsNullOrWhiteSpace(order.CustomerPhone)) custChannels |= NotificationChannels.Sms | NotificationChannels.WhatsApp;

                    await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                    {
                        TargetType = NotificationDispatchTarget.SingleUser,
                        TargetUserId = customerUserId,
                        RecipientEmail = order.CustomerEmail,
                        RecipientName = order.CustomerName,
                        Title = $"Order Confirmation #{orderNumber}",
                        Message = $"Your order #{orderNumber} ({currSymbol}{subtotal:N2} {currCode}) has been received.",
                        EmailSubject = $"Order Confirmation #{orderNumber}",
                        EmailHtmlBody = confirmationHtml,
                        SmsMessage = $"Order #{orderNumber} ({currSymbol}{subtotal:N2} {currCode}) confirmed! Thank you.",
                        WhatsAppMessage = $"*Order Confirmation #{orderNumber}*\nAmount: {currSymbol}{subtotal:N2} {currCode}\nStatus: Received",
                        Category = BcpMessageCategory.Account,
                        Priority = BcpMessagePriority.High,
                        Severity = NotificationSeverity.Success,
                        Channels = custChannels,
                        SendEmailCopy = true,
                        Module = "Commerce"
                    });

                    // Notify Store Admins of New Order
                    await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                    {
                        TargetType = NotificationDispatchTarget.BroadcastAll,
                        Title = $"New Storefront Order #{orderNumber}",
                        Message = $"{order.CustomerName} placed an order for {orderItems.Count} item(s) totaling {currSymbol}{subtotal:N2} {currCode}.",
                        ActionUrl = "/store/console/orders",
                        Module = "Commerce",
                        Icon = "shopping_bag",
                        Category = BcpMessageCategory.General,
                        Priority = BcpMessagePriority.High,
                        Severity = NotificationSeverity.NewFeature,
                        Channels = NotificationChannels.InApp | NotificationChannels.Push
                    });
                }
                catch
                {
                    // Non-fatal notification dispatch
                }
            }

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                orderId = order.Id,
                orderNumber = order.OrderNumber,
                totalAmount = subtotal,
                currencyCode = currCode,
                currencySymbol = currSymbol,
                items = orderItems.Select(i => new
                {
                    i.ProductTitle,
                    i.ProductType,
                    i.Quantity,
                    i.TotalPrice,
                    i.GeneratedLicenseKey,
                    i.DownloadAccessToken
                })
            }, "Order placed successfully."));
        }

        [HttpGet("my-orders")]
        [Authorize]
        public async Task<IActionResult> GetMyOrders()
        {
            var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
            if (string.IsNullOrEmpty(userId))
                return Unauthorized(ApiResponse<object>.FailureResponse("Unauthorized access."));

            var orders = await _context.BcpProductOrders
                .Include(o => o.Items)
                .AsNoTracking()
                .Where(o => o.CustomerUserId == userId)
                .OrderByDescending(o => o.CreatedAtUtc)
                .ToListAsync();

            var (currCode, currSymbol) = await GetActiveCurrencyAsync();
            return Ok(ApiResponse<object>.SuccessResponse(new { items = orders, currencyCode = currCode, currencySymbol = currSymbol }));
        }

        [HttpGet("orders")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Orders", BcpActionRole.ReadOnly)]
        public async Task<IActionResult> GetOrders(
            [FromQuery] string? search,
            [FromQuery] ProductOrderStatus? status,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 20,
            [FromQuery] int? skip = null)
        {
            var query = _context.BcpProductOrders.Include(o => o.Items).AsNoTracking().AsQueryable();

            if (!string.IsNullOrWhiteSpace(search))
            {
                string s = search.Trim().ToLower();
                query = query.Where(o => o.OrderNumber.ToLower().Contains(s) || o.CustomerName.ToLower().Contains(s) || o.CustomerEmail.ToLower().Contains(s));
            }

            if (status.HasValue)
                query = query.Where(o => o.OrderStatus == status.Value);

            int totalCount = await query.CountAsync();
            var items = await query.OrderByDescending(o => o.CreatedAtUtc)
                .Skip(skip.HasValue && skip.Value >= 0 ? skip.Value : (page - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync();

            var (currCode, currSymbol) = await GetActiveCurrencyAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new { items, totalCount, page, pageSize, currencyCode = currCode, currencySymbol = currSymbol }));
        }

        [HttpGet("orders/{id:guid}")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Orders", BcpActionRole.ReadOnly)]
        public async Task<IActionResult> GetOrderById(Guid id)
        {
            var order = await _context.BcpProductOrders.Include(o => o.Items).ThenInclude(i => i.Product).AsNoTracking().FirstOrDefaultAsync(o => o.Id == id);
            if (order == null)
                return NotFound(ApiResponse<object>.FailureResponse("Order not found."));

            var (currCode, currSymbol) = await GetActiveCurrencyAsync();
            return Ok(ApiResponse<object>.SuccessResponse(new { order, currencyCode = currCode, currencySymbol = currSymbol }));
        }

        [HttpPut("orders/{id:guid}/status")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Orders", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> UpdateOrderStatus(Guid id, [FromBody] BcpProductOrder dto)
        {
            var order = await _context.BcpProductOrders.FirstOrDefaultAsync(o => o.Id == id);
            if (order == null)
                return NotFound(ApiResponse<object>.FailureResponse("Order not found."));

            // If order status is changing to Refunded, log a reverse ledger entry
            if (dto.OrderStatus == ProductOrderStatus.Refunded && order.OrderStatus != ProductOrderStatus.Refunded)
            {
                _context.BcpFinanceTransactions.Add(new BcpFinanceTransaction
                {
                    Id = Guid.CreateVersion7(),
                    UserId = order.CustomerUserId,
                    DonorName = order.CustomerName,
                    DonorEmail = order.CustomerEmail,
                    DonorPhone = order.CustomerPhone,
                    Amount = -order.TotalAmount,
                    Currency = order.Currency,
                    TransactionReference = $"REF-{order.OrderNumber}",
                    PaymentProvider = order.PaymentMethod ?? "Refund",
                    Feature = "ProductCatalog",
                    SourceId = order.Id.ToString(),
                    Status = PaymentStatus.Success,
                    CreatedAt = DateTime.UtcNow,
                    Notes = $"Refund for Order #{order.OrderNumber}"
                });

                // Also update the original transaction status to Failed or Refunded?
                // Let's find the original transaction and mark it
                var origTx = await _context.BcpFinanceTransactions.FirstOrDefaultAsync(t => t.SourceId == order.Id.ToString() && t.Amount > 0);
                if (origTx != null)
                {
                    origTx.Notes = (origTx.Notes ?? "") + " (Refunded)";
                }
            }

            order.OrderStatus = dto.OrderStatus;
            order.PaymentStatus = dto.PaymentStatus;
            order.TrackingNumber = dto.TrackingNumber;
            order.CourierName = dto.CourierName;
            order.AdminNotes = dto.AdminNotes;

            if (dto.OrderStatus == ProductOrderStatus.Completed && order.FulfilledAtUtc == null)
                order.FulfilledAtUtc = DateTime.UtcNow;

            if (dto.PaymentStatus == PaymentStatus.Success && order.PaidAtUtc == null)
                order.PaidAtUtc = DateTime.UtcNow;

            await _context.SaveChangesAsync();

            // Notify customer of Order Status Update
            if (_notificationDispatcher != null && (!string.IsNullOrWhiteSpace(order.CustomerEmail) || !string.IsNullOrWhiteSpace(order.CustomerUserId)))
            {
                try
                {
                    var trackingSnippet = !string.IsNullOrWhiteSpace(order.TrackingNumber)
                        ? $"<p><strong>Courier:</strong> {System.Net.WebUtility.HtmlEncode(order.CourierName ?? "Standard")}<br/><strong>Tracking Number:</strong> {System.Net.WebUtility.HtmlEncode(order.TrackingNumber)}</p>"
                        : string.Empty;

                    await _notificationDispatcher.DispatchAsync(new NotificationDispatchPayload
                    {
                        TargetType = NotificationDispatchTarget.SingleUser,
                        TargetUserId = order.CustomerUserId,
                        RecipientEmail = order.CustomerEmail,
                        RecipientName = order.CustomerName,
                        Title = $"Order #{order.OrderNumber} Updated: {order.OrderStatus}",
                        Message = $"Your order #{order.OrderNumber} is now {order.OrderStatus}." + (!string.IsNullOrWhiteSpace(order.TrackingNumber) ? $" Tracking: {order.TrackingNumber}" : string.Empty),
                        EmailSubject = $"Order #{order.OrderNumber} Status Update: {order.OrderStatus}",
                        EmailHtmlBody = $@"
                            <p>Hi <strong>{System.Net.WebUtility.HtmlEncode(order.CustomerName)}</strong>,</p>
                            <p>Your order <strong>#{order.OrderNumber}</strong> status has been updated to <strong>{order.OrderStatus}</strong> (Payment: {order.PaymentStatus}).</p>
                            {trackingSnippet}",
                        Category = BcpMessageCategory.Account,
                        Priority = BcpMessagePriority.High,
                        Severity = order.OrderStatus == ProductOrderStatus.Cancelled || order.OrderStatus == ProductOrderStatus.Refunded
                            ? NotificationSeverity.Warning
                            : NotificationSeverity.Success,
                        Channels = string.IsNullOrWhiteSpace(order.CustomerUserId)
                            ? NotificationChannels.Email
                            : (NotificationChannels.InApp | NotificationChannels.Email),
                        SendEmailCopy = !string.IsNullOrWhiteSpace(order.CustomerEmail),
                        Module = "Commerce"
                    });
                }
                catch
                {
                    // Non-fatal notification dispatch
                }
            }

            return Ok(ApiResponse<object>.SuccessResponse(order, "Order status updated successfully."));
        }

        // ==========================================
        // 5. FEATURE TRANSACTION HISTORY (Central Ledger Filtered)
        // ==========================================

        [HttpGet("transactions")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Transactions", BcpActionRole.ReadOnly)]
        public async Task<IActionResult> GetProductTransactions(
            [FromQuery] string? search,
            [FromQuery] PaymentStatus? status,
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 20,
            [FromQuery] int? skip = null)
        {
            var query = _context.BcpFinanceTransactions.AsNoTracking().Where(t => t.Feature == "ProductCatalog");

            if (!string.IsNullOrWhiteSpace(search))
            {
                string s = search.Trim().ToLower();
                query = query.Where(t => (t.TransactionReference != null && t.TransactionReference.ToLower().Contains(s)) ||
                                         (t.DonorName != null && t.DonorName.ToLower().Contains(s)) ||
                                         (t.DonorEmail != null && t.DonorEmail.ToLower().Contains(s)));
            }

            if (status.HasValue)
                query = query.Where(t => t.Status == status.Value);

            int totalCount = await query.CountAsync();
            decimal totalRevenue = await query.Where(t => t.Status == PaymentStatus.Success).SumAsync(t => (decimal?)t.Amount) ?? 0;

            var items = await query.OrderByDescending(t => t.CreatedAt)
                .Skip(skip.HasValue && skip.Value >= 0 ? skip.Value : (page - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync();

            var (currCode, currSymbol) = await GetActiveCurrencyAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                items,
                totalCount,
                totalRevenue,
                page,
                pageSize,
                currencyCode = currCode,
                currencySymbol = currSymbol
            }));
        }

        // ==========================================
        // 6. QUEUES MONITOR (Email, SMS, Scheduled Jobs)
        // ==========================================

        [HttpGet("queues/summary")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        public async Task<IActionResult> GetQueuesSummary()
        {
            var emailPool = _context.BcpMessagePools.AsNoTracking().Where(q => q.Channel == BcpMessageChannel.Email);
            int pendingEmails = await emailPool.CountAsync(q => q.Status == BcpQueueStatus.Queued || q.Status == BcpQueueStatus.Processing);
            int failedEmails = await emailPool.CountAsync(q => q.Status == BcpQueueStatus.Failed);
            int sentEmails = await emailPool.CountAsync(q => q.Status == BcpQueueStatus.Sent);

            var smsPool = _context.BcpMessagePools.AsNoTracking().Where(q => q.Channel == BcpMessageChannel.Sms);
            int pendingSms = await smsPool.CountAsync(q => q.Status == BcpQueueStatus.Queued || q.Status == BcpQueueStatus.Processing);
            int failedSms = await smsPool.CountAsync(q => q.Status == BcpQueueStatus.Failed);
            int sentSms = await smsPool.CountAsync(q => q.Status == BcpQueueStatus.Sent);

            int pendingJobs = await _context.BcpScheduledJobQueues.CountAsync(q => q.Status == BcpQueueStatus.Queued || q.Status == BcpQueueStatus.Processing);
            int failedJobs = await _context.BcpScheduledJobQueues.CountAsync(q => q.Status == BcpQueueStatus.Failed);
            int completedJobs = await _context.BcpScheduledJobQueues.CountAsync(q => q.Status == BcpQueueStatus.Sent);

            var recentEmailQueue = await emailPool.OrderByDescending(q => q.CreatedAt).Take(15).Select(q => new
            {
                q.Id,
                RecipientEmail = q.RecipientAddress,
                q.RecipientName,
                q.Subject,
                q.Status,
                StatusName = q.Status.ToString(),
                q.Retries,
                q.LastError,
                q.ScheduledAt,
                q.SentAt,
                q.CreatedAt
            }).ToListAsync();

            var recentJobQueue = await _context.BcpScheduledJobQueues.AsNoTracking().OrderByDescending(q => q.CreatedAt).Take(15).Select(q => new
            {
                q.Id,
                q.SourceId,
                q.SourceModel,
                q.ActionType,
                q.Status,
                StatusName = q.Status.ToString(),
                q.ScheduledAt,
                q.ExecutedAt,
                q.Retries,
                q.LastError,
                q.CreatedAt
            }).ToListAsync();



            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                emailQueue = new { pending = pendingEmails, failed = failedEmails, completed = sentEmails, recent = recentEmailQueue },
                smsQueue = new { pending = pendingSms, failed = failedSms, completed = sentSms },
                jobQueue = new { pending = pendingJobs, failed = failedJobs, completed = completedJobs, recent = recentJobQueue }
            }));
        }

        // ==========================================
        // 7. DUPLICATE-SAFE CATALOG BULK IMPORT
        // ==========================================

        /// <summary>
        /// Bulk imports Store categories and products from structured JSON with strict duplicate checking.
        /// Existing categories are matched case-insensitively by Title or Slug and reused;
        /// existing products are matched by (Category + Title), Slug, or SKU and either skipped or updated based on <c>DuplicateMode</c>.
        /// </summary>
        [HttpPost("bulk-import")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Catalog", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> BulkImportCatalog([FromBody] StoreBulkImportRequestDto request)
        {
            if (request == null || ((request.Categories == null || request.Categories.Count == 0) && (request.Products == null || request.Products.Count == 0)))
            {
                return BadRequest(ApiResponse<object>.FailureResponse("Import payload must contain at least one category or product."));
            }

            bool updateDuplicates = string.Equals(request.DuplicateMode, "update", StringComparison.OrdinalIgnoreCase);
            var (currCode, _) = await GetActiveCurrencyAsync();
            var (_, _, _, isFoodAndBeverage, enableDelivery, enablePickup, enableCounterSales) = await GetStoreProductCapabilitiesAsync();

            // 1. Load existing categories for duplicate detection & reuse
            var existingCategories = await _context.BcpProductCategories.ToListAsync();
            var categoryByTitle = new Dictionary<string, BcpProductCategory>(StringComparer.OrdinalIgnoreCase);
            var categoryBySlug = new Dictionary<string, BcpProductCategory>(StringComparer.OrdinalIgnoreCase);
            int nextSortOrder = 0;

            foreach (var c in existingCategories)
            {
                if (!string.IsNullOrWhiteSpace(c.Title)) categoryByTitle[c.Title.Trim()] = c;
                if (!string.IsNullOrWhiteSpace(c.Slug)) categoryBySlug[c.Slug.Trim()] = c;
                if (c.SortOrder > nextSortOrder) nextSortOrder = c.SortOrder;
            }

            int categoriesCreated = 0;
            int categoriesReused = 0;
            var warnings = new List<string>();
            var skippedItems = new List<string>();

            BcpProductCategory EnsureCategory(string title, string? description, string? icon, int? sortOrder, bool publish)
            {
                var cleanTitle = title.Trim();
                var baseSlug = GenerateSlug(cleanTitle);

                if (categoryByTitle.TryGetValue(cleanTitle, out var byTitle))
                {
                    categoriesReused++;
                    return byTitle;
                }
                if (categoryBySlug.TryGetValue(baseSlug, out var bySlug))
                {
                    categoriesReused++;
                    return bySlug;
                }

                string finalSlug = baseSlug;
                int counter = 1;
                while (categoryBySlug.ContainsKey(finalSlug))
                {
                    finalSlug = $"{baseSlug}-{counter++}";
                }

                int resolvedSort = (sortOrder.HasValue && sortOrder.Value > 0) ? sortOrder.Value : ++nextSortOrder;
                if (resolvedSort > nextSortOrder) nextSortOrder = resolvedSort;

                var cat = new BcpProductCategory
                {
                    Id = Guid.CreateVersion7(),
                    Title = cleanTitle,
                    Slug = finalSlug,
                    Description = description?.Trim(),
                    Icon = string.IsNullOrWhiteSpace(icon) ? "category" : icon.Trim(),
                    SortOrder = resolvedSort,
                    Publish = publish,
                    CreatedAtUtc = DateTime.UtcNow
                };

                _context.BcpProductCategories.Add(cat);
                categoryByTitle[cleanTitle] = cat;
                categoryBySlug[finalSlug] = cat;
                categoriesCreated++;
                return cat;
            }

            if (request.Categories != null)
            {
                foreach (var cDto in request.Categories)
                {
                    if (string.IsNullOrWhiteSpace(cDto.Title)) continue;
                    EnsureCategory(cDto.Title, cDto.Description, cDto.Icon, cDto.SortOrder, cDto.Publish);
                }
            }

            // 2. Load existing products for duplicate detection
            var existingProducts = await _context.BcpProducts.ToListAsync();
            var productByCatTitle = new Dictionary<string, BcpProduct>(StringComparer.OrdinalIgnoreCase);
            var productBySlug = new Dictionary<string, BcpProduct>(StringComparer.OrdinalIgnoreCase);
            var productBySku = new Dictionary<string, BcpProduct>(StringComparer.OrdinalIgnoreCase);

            static string CatTitleKey(Guid? catId, string title) => $"{catId?.ToString() ?? "none"}::{title.Trim().ToLowerInvariant()}";

            foreach (var p in existingProducts)
            {
                productByCatTitle[CatTitleKey(p.BcpProductCategoryId, p.Title)] = p;
                if (!string.IsNullOrWhiteSpace(p.Slug)) productBySlug[p.Slug.Trim()] = p;
                if (!string.IsNullOrWhiteSpace(p.Sku)) productBySku[p.Sku.Trim()] = p;
            }

            int productsCreated = 0;
            int productsUpdated = 0;
            int productsSkipped = 0;
            var batchSeenKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

            if (request.Products != null)
            {
                foreach (var pDto in request.Products)
                {
                    var cleanTitle = (pDto.Title ?? string.Empty).Trim();
                    if (string.IsNullOrWhiteSpace(cleanTitle))
                    {
                        warnings.Add("Skipped a product entry with an empty title.");
                        continue;
                    }

                    if (pDto.Price < 0)
                    {
                        warnings.Add($"Skipped '{cleanTitle}' due to invalid negative price ({pDto.Price}).");
                        continue;
                    }

                    Guid? categoryId = null;
                    if (!string.IsNullOrWhiteSpace(pDto.Category))
                    {
                        var catKey = pDto.Category.Trim();
                        if (categoryByTitle.TryGetValue(catKey, out var foundCat))
                        {
                            categoryId = foundCat.Id;
                        }
                        else
                        {
                            var createdCat = EnsureCategory(catKey, null, null, null, true);
                            categoryId = createdCat.Id;
                        }
                    }

                    var ctKey = CatTitleKey(categoryId, cleanTitle);
                    if (!batchSeenKeys.Add(ctKey))
                    {
                        productsSkipped++;
                        skippedItems.Add($"{cleanTitle} (duplicate inside upload file)");
                        continue;
                    }

                    var baseSlug = GenerateSlug(cleanTitle);
                    BcpProduct? existingMatch = null;
                    if (productByCatTitle.TryGetValue(ctKey, out var m1)) existingMatch = m1;
                    else if (!string.IsNullOrWhiteSpace(pDto.Sku) && productBySku.TryGetValue(pDto.Sku.Trim(), out var m2)) existingMatch = m2;
                    else if (productBySlug.TryGetValue(baseSlug, out var m3) && m3.BcpProductCategoryId == categoryId) existingMatch = m3;

                    var optionsJson = pDto.Options != null && pDto.Options.Count > 0
                        ? JsonSerializer.Serialize(pDto.Options)
                        : null;
                    var attributesJson = pDto.Attributes != null && pDto.Attributes.Count > 0
                        ? JsonSerializer.Serialize(pDto.Attributes.Where(a => !string.IsNullOrWhiteSpace(a)).Select(a => a.Trim()).Distinct(StringComparer.OrdinalIgnoreCase))
                        : null;

                    if (existingMatch != null)
                    {
                        if (!updateDuplicates)
                        {
                            productsSkipped++;
                            skippedItems.Add(cleanTitle);
                            continue;
                        }

                        existingMatch.Price = Math.Round(pDto.Price, 2);
                        if (pDto.CompareAtPrice.HasValue) existingMatch.CompareAtPrice = Math.Round(pDto.CompareAtPrice.Value, 2);
                        if (!string.IsNullOrWhiteSpace(pDto.ShortDescription)) existingMatch.ShortDescription = pDto.ShortDescription.Trim();
                        if (!string.IsNullOrWhiteSpace(pDto.FullDescription)) existingMatch.FullDescription = pDto.FullDescription.Trim();
                        if (!string.IsNullOrWhiteSpace(pDto.CoverImageUrl))
                        {
                            existingMatch.CoverImageUrl = pDto.CoverImageUrl.Trim();
                            existingMatch.CoverImageKey = pDto.CoverImageKey?.Trim();
                        }
                        if (!string.IsNullOrWhiteSpace(optionsJson)) existingMatch.ProductOptionsJson = optionsJson;
                        if (!string.IsNullOrWhiteSpace(attributesJson)) existingMatch.ProductAttributesJson = attributesJson;
                        existingMatch.UpdatedAtUtc = DateTime.UtcNow;
                        productsUpdated++;
                        continue;
                    }

                    string finalSlug = baseSlug;
                    int slugSuffix = 1;
                    while (productBySlug.ContainsKey(finalSlug))
                    {
                        finalSlug = $"{baseSlug}-{slugSuffix++}";
                    }

                    var product = new BcpProduct
                    {
                        Id = Guid.CreateVersion7(),
                        Title = cleanTitle,
                        Slug = finalSlug,
                        ShortDescription = pDto.ShortDescription?.Trim(),
                        FullDescription = pDto.FullDescription?.Trim(),
                        Type = pDto.ProductType.HasValue ? (ProductType)pDto.ProductType.Value : ProductType.Physical,
                        PublishStatus = pDto.Publish ? ProductPublishStatus.Published : ProductPublishStatus.Draft,
                        Price = Math.Round(pDto.Price, 2),
                        CompareAtPrice = pDto.CompareAtPrice.HasValue ? Math.Round(pDto.CompareAtPrice.Value, 2) : null,
                        Currency = currCode,
                        Sku = pDto.Sku?.Trim(),
                        CoverImageUrl = pDto.CoverImageUrl?.Trim(),
                        CoverImageKey = pDto.CoverImageKey?.Trim(),
                        TrackInventory = pDto.TrackInventory ?? !isFoodAndBeverage,
                        StockQuantity = pDto.StockQuantity ?? 0,
                        LowStockThreshold = 5,
                        RequiresShipping = enableDelivery || enablePickup,
                        AvailableForDelivery = enableDelivery,
                        AvailableForPickup = enablePickup,
                        AvailableForPos = enableCounterSales,
                        ProductOptionsJson = optionsJson,
                        ProductAttributesJson = attributesJson,
                        BcpProductCategoryId = categoryId,
                        PublishedAtUtc = pDto.Publish ? DateTime.UtcNow : null,
                        CreatedAtUtc = DateTime.UtcNow
                    };

                    _context.BcpProducts.Add(product);
                    productByCatTitle[ctKey] = product;
                    productBySlug[finalSlug] = product;
                    if (!string.IsNullOrWhiteSpace(product.Sku)) productBySku[product.Sku] = product;
                    productsCreated++;
                }
            }

            await _context.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                categoriesCreated,
                categoriesReused,
                productsCreated,
                productsUpdated,
                productsSkipped,
                warnings,
                skippedItems
            }, $"Import complete: {categoriesCreated} categories created, {productsCreated} products created, {productsUpdated} updated, {productsSkipped} skipped."));
        }

        private async Task<StoreDisplayConfigPayload> ReadStoreDisplayConfigAsync()
        {
            var cfg = new StoreDisplayConfigPayload();
            try
            {
                var row = await _context.TenantInstalledTemplates
                    .AsNoTracking()
                    .FirstOrDefaultAsync(t => t.TemplateKey == "STORE_DISPLAY_CONFIG");

                if (!string.IsNullOrWhiteSpace(row?.DefaultContentJson))
                {
                    var parsed = JsonSerializer.Deserialize<StoreDisplayConfigPayload>(
                        row.DefaultContentJson,
                        new JsonSerializerOptions { PropertyNameCaseInsensitive = true });
                    if (parsed != null)
                    {
                        cfg.StoreProductsPerRow = Math.Clamp(parsed.StoreProductsPerRow <= 0 ? 4 : parsed.StoreProductsPerRow, 1, 6);
                        cfg.MenuProductsPerRow = Math.Clamp(parsed.MenuProductsPerRow <= 0 ? 2 : parsed.MenuProductsPerRow, 1, 6);
                        cfg.LockInventoryEdits = parsed.LockInventoryEdits;
                        cfg.AllowExpenseDelete = parsed.AllowExpenseDelete;
                        cfg.EnableRestaurantMode = parsed.EnableRestaurantMode;
                        cfg.AllowPosPercentDiscount = parsed.AllowPosPercentDiscount;
                        cfg.AllowPosCashDiscount = parsed.AllowPosCashDiscount;
                        cfg.AllowPosPriceOverride = parsed.AllowPosPriceOverride;
                        cfg.PosInitialLoadLimit = Math.Clamp(parsed.PosInitialLoadLimit <= 0 ? 40 : parsed.PosInitialLoadLimit, 10, 200);
                        if (parsed.ProductSortOrder != null)
                            cfg.ProductSortOrder = new Dictionary<string, int>(parsed.ProductSortOrder, StringComparer.OrdinalIgnoreCase);
                    }
                }
            }
            catch { /* safe defaults */ }
            return cfg;
        }

        private async Task SaveStoreDisplayConfigAsync(StoreDisplayConfigPayload cfg)
        {
            var row = await _context.TenantInstalledTemplates
                .FirstOrDefaultAsync(t => t.TemplateKey == "STORE_DISPLAY_CONFIG");

            string json = JsonSerializer.Serialize(cfg, new JsonSerializerOptions
            {
                PropertyNamingPolicy = JsonNamingPolicy.CamelCase
            });

            if (row == null)
            {
                row = new TenantInstalledTemplate
                {
                    Id = Guid.NewGuid(),
                    TemplateKey = "STORE_DISPLAY_CONFIG",
                    CategoryKey = "store_display_config",
                    Name = "Store Display & Sort Configuration",
                    VariantCode = "STORE_DISPLAY_CONFIG",
                    HtmlTemplate = string.Empty,
                    CssStyles = string.Empty,
                    DefaultContentJson = json,
                    InstalledVersion = "1.0.0",
                    IsCustomized = true,
                    IsActive = false,
                    InstalledUtc = DateTime.UtcNow,
                    LastUpdatedUtc = DateTime.UtcNow
                };
                _context.TenantInstalledTemplates.Add(row);
            }
            else
            {
                row.DefaultContentJson = json;
                row.IsActive = false;
                row.LastUpdatedUtc = DateTime.UtcNow;
            }

            await _context.SaveChangesAsync();
        }

        private async Task<Dictionary<Guid, int>> ResolveProductOrderMapAsync(StoreDisplayConfigPayload cfg)
        {
            var allProds = await _context.BcpProducts
                .AsNoTracking()
                .Select(p => new
                {
                    p.Id,
                    CategorySort = p.Category != null ? p.Category.SortOrder : int.MaxValue,
                    p.CreatedAtUtc
                })
                .ToListAsync();

            var ordered = allProds
                .OrderBy(p => cfg.ProductSortOrder.TryGetValue(p.Id.ToString(), out int ord) && ord > 0 ? ord : int.MaxValue)
                .ThenBy(p => p.CategorySort)
                .ThenByDescending(p => p.CreatedAtUtc)
                .ToList();

            var map = new Dictionary<Guid, int>(ordered.Count);
            for (int i = 0; i < ordered.Count; i++)
            {
                map[ordered[i].Id] = i + 1;
            }
            return map;
        }

        /// <summary>
        /// Saves unique sequential sort order (1, 2, 3...) for products without allowing duplicate numbers.
        /// </summary>
        [HttpPut("sort-order")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Catalog", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> UpdateProductSortOrder([FromBody] UpdateProductSortOrderDto dto)
        {
            await StoreSchemaInitializer.EnsurePhase1SchemaAsync(_context);
            if (dto?.OrderedProductIds == null || dto.OrderedProductIds.Count == 0)
                return BadRequest(ApiResponse<object>.FailureResponse("OrderedProductIds is required."));

            var incoming = dto.OrderedProductIds.Where(id => id != Guid.Empty).Distinct().ToList();
            if (incoming.Count == 0)
                return BadRequest(ApiResponse<object>.FailureResponse("OrderedProductIds is required."));

            // Read current SQL SortOrders for the incoming subset so we swap strictly within their existing rank slots (zero duplicates)
            var existingRows = await _context.BcpProducts
                .Where(p => incoming.Contains(p.Id))
                .Select(p => new { p.Id, p.SortOrder })
                .ToListAsync();

            var rankSlots = existingRows
                .Select(r => r.SortOrder)
                .OrderBy(s => s)
                .ToList();

            // Ensure every slot is strictly sequential & unique if any were 0
            int maxGlobal = await _context.BcpProducts.AsNoTracking().Select(p => (int?)p.SortOrder).MaxAsync() ?? 0;
            for (int i = 0; i < rankSlots.Count; i++)
            {
                if (rankSlots[i] <= 0 || (i > 0 && rankSlots[i] <= rankSlots[i - 1]))
                {
                    rankSlots[i] = i == 0 ? (maxGlobal + 1) : (rankSlots[i - 1] + 1);
                }
            }

            for (int i = 0; i < incoming.Count && i < rankSlots.Count; i++)
            {
                var pid = incoming[i];
                var newSort = rankSlots[i];
                await _context.BcpProducts
                    .Where(p => p.Id == pid)
                    .ExecuteUpdateAsync(s => s.SetProperty(p => p.SortOrder, newSort));
            }

            return Ok(ApiResponse<object>.SuccessResponse(new { totalOrdered = incoming.Count }, "Product sort order updated."));
        }

        /// <summary>
        /// Saves unique sequential sort order (1, 2, 3...) for product categories.
        /// </summary>
        [HttpPut("categories/sort-order")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Catalog", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> UpdateCategorySortOrder([FromBody] UpdateCategorySortOrderDto dto)
        {
            if (dto?.OrderedCategoryIds == null || dto.OrderedCategoryIds.Count == 0)
                return BadRequest(ApiResponse<object>.FailureResponse("OrderedCategoryIds is required."));

            var allCats = await _context.BcpProductCategories
                .OrderBy(c => c.SortOrder)
                .ThenBy(c => c.Title)
                .ToListAsync();

            var incoming = dto.OrderedCategoryIds.Where(id => id != Guid.Empty).Distinct().ToList();
            var incomingSet = incoming.ToHashSet();

            var orderedCats = new List<BcpProductCategory>();
            foreach (var id in incoming)
            {
                var found = allCats.FirstOrDefault(c => c.Id == id);
                if (found != null) orderedCats.Add(found);
            }
            foreach (var c in allCats)
            {
                if (!incomingSet.Contains(c.Id)) orderedCats.Add(c);
            }

            for (int i = 0; i < orderedCats.Count; i++)
            {
                orderedCats[i].SortOrder = i + 1;
            }

            await _context.SaveChangesAsync();
            return Ok(ApiResponse<object>.SuccessResponse(new { totalOrdered = orderedCats.Count }, "Category sort order updated."));
        }

        /// <summary>
        /// Quickly toggles or sets a product's Featured status directly from the Products table.
        /// </summary>
        [HttpPut("{id:guid}/featured")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Catalog", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> ToggleFeaturedProduct(Guid id, [FromBody] ToggleFeaturedProductDto? dto)
        {
            var product = await _context.BcpProducts.FirstOrDefaultAsync(p => p.Id == id);
            if (product == null)
                return NotFound(ApiResponse<object>.FailureResponse("Product not found."));

            product.IsFeatured = dto?.IsFeatured ?? !product.IsFeatured;
            product.UpdatedAtUtc = DateTime.UtcNow;
            await _context.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new { product.Id, product.IsFeatured },
                product.IsFeatured ? "Product marked as Featured." : "Product removed from Featured."));
        }

        /// <summary>
        /// Saves products-per-row display settings for the Store Catalog page and Store Menu page.
        /// </summary>
        [HttpPut("display-settings")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Catalog", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> UpdateStoreDisplaySettings([FromBody] UpdateStoreDisplaySettingsDto dto)
        {
            if (dto == null)
                return BadRequest(ApiResponse<object>.FailureResponse("Invalid display settings payload."));

            var cfg = await ReadStoreDisplayConfigAsync();
            cfg.StoreProductsPerRow = Math.Clamp(dto.StoreProductsPerRow, 1, 6);
            cfg.MenuProductsPerRow = Math.Clamp(dto.MenuProductsPerRow, 1, 6);
            await SaveStoreDisplayConfigAsync(cfg);

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                storeProductsPerRow = cfg.StoreProductsPerRow,
                menuProductsPerRow = cfg.MenuProductsPerRow
            }, "Storefront grid layout settings updated."));
        }

        /// <summary>
        /// Retrieves active internal inventory categories.
        /// </summary>
        [HttpGet("inventory-categories")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Inventory", BcpActionRole.ReadOnly)]
        public async Task<IActionResult> GetInventoryCategories()
        {
            await StoreSchemaInitializer.EnsurePhase3SchemaAsync(_context);
            var cats = await _context.BcpInventoryCategories
                .AsNoTracking()
                .Where(c => c.IsActive)
                .OrderBy(c => c.Name)
                .ToListAsync();
            return Ok(ApiResponse<object>.SuccessResponse(cats));
        }

        /// <summary>
        /// Creates a new internal inventory category (e.g., Bakery &amp; Bread, Meat &amp; Poultry, Packaging).
        /// </summary>
        [HttpPost("inventory-categories")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Inventory", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> CreateInventoryCategory([FromBody] CreateInventoryCategoryDto dto)
        {
            await StoreSchemaInitializer.EnsurePhase3SchemaAsync(_context);
            if (dto == null || string.IsNullOrWhiteSpace(dto.Name))
                return BadRequest(ApiResponse<object>.FailureResponse("Category name is required."));

            var cleanName = dto.Name.Trim();
            var existing = await _context.BcpInventoryCategories
                .FirstOrDefaultAsync(c => c.IsActive && c.Name.ToLower() == cleanName.ToLower());
            if (existing != null)
                return Ok(ApiResponse<object>.SuccessResponse(existing, "Inventory category already exists."));

            var cat = new BcpInventoryCategory
            {
                Name = cleanName,
                Description = dto.Description?.Trim(),
                IsActive = true,
                CreatedAtUtc = DateTime.UtcNow
            };
            _context.BcpInventoryCategories.Add(cat);
            await _context.SaveChangesAsync();
            return Ok(ApiResponse<object>.SuccessResponse(cat, "Inventory category created."));
        }

        /// <summary>
        /// Deactivates an internal inventory category.
        /// </summary>
        [HttpDelete("inventory-categories/{id:guid}")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Inventory", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> DeleteInventoryCategory(Guid id)
        {
            await StoreSchemaInitializer.EnsurePhase3SchemaAsync(_context);
            var cat = await _context.BcpInventoryCategories.FirstOrDefaultAsync(c => c.Id == id);
            if (cat == null)
                return NotFound(ApiResponse<object>.FailureResponse("Inventory category not found."));

            cat.IsActive = false;
            await _context.SaveChangesAsync();
            return Ok(ApiResponse<object>.SuccessResponse(new { deleted = true }, "Inventory category removed."));
        }

        /// <summary>
        /// Product sale / refund stock logs. These belong to Products, not the Inventory purchases ledger.
        /// </summary>
        private static readonly string[] SalesMovementTypes = { "OrderSale", "PosSale", "RefundRestock" };

        /// <summary>
        /// Retrieves paginated inventory purchases &amp; movements filtered by date range (defaults to This Week),
        /// search text, category, funding source, and sort order, along with date-range summary totals.
        /// </summary>
        [HttpGet("inventory-movements")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Inventory", BcpActionRole.ReadOnly)]
        public async Task<IActionResult> GetInventoryMovements(
            [FromQuery] Guid? productId,
            [FromQuery] Guid? categoryId,
            [FromQuery] string? movementType,
            [FromQuery] string? fundingSource,
            [FromQuery] string? search,
            [FromQuery] DateTime? startDate,
            [FromQuery] DateTime? endDate,
            [FromQuery] string? sortBy = "date_desc",
            [FromQuery] int page = 1,
            [FromQuery] int pageSize = 20,
            [FromQuery] int? skip = null,
            [FromQuery] bool includeSales = false)
        {
            await StoreSchemaInitializer.EnsurePhase3SchemaAsync(_context);
            page = Math.Max(1, page);
            pageSize = Math.Clamp(pageSize, 1, 100);

            var nowUtc = DateTime.UtcNow;
            var diffToMonday = ((int)nowUtc.DayOfWeek - (int)DayOfWeek.Monday + 7) % 7;
            var defaultStart = nowUtc.Date.AddDays(-diffToMonday);
            var winStart = startDate?.Date ?? defaultStart;
            var winEnd = endDate?.Date.AddDays(1).AddTicks(-1) ?? nowUtc.Date.AddDays(1).AddTicks(-1);

            var q = _context.BcpInventoryMovements.AsNoTracking()
                .Where(m => m.PurchasedAtUtc >= winStart && m.PurchasedAtUtc <= winEnd);

            if (productId.HasValue && productId.Value != Guid.Empty)
                q = q.Where(m => m.BcpProductId == productId.Value);
            if (categoryId.HasValue && categoryId.Value != Guid.Empty)
                q = q.Where(m => m.BcpInventoryCategoryId == categoryId.Value);
            if (!string.IsNullOrWhiteSpace(movementType))
                q = q.Where(m => m.MovementType == movementType.Trim());
            else if (!includeSales && !(productId.HasValue && productId.Value != Guid.Empty))
                // Inventory (purchases ledger) is separate from Products: never list product-linked stock logs, storefront/POS sales or refund restocks here.
                q = q.Where(m => m.BcpProductId == null && !SalesMovementTypes.Contains(m.MovementType));
            if (!string.IsNullOrWhiteSpace(fundingSource))
                q = q.Where(m => m.FundingSource == fundingSource.Trim());
            if (!string.IsNullOrWhiteSpace(search))
            {
                var s = search.Trim();
                q = q.Where(m => m.ProductTitle.Contains(s)
                    || (m.ReferenceCode != null && m.ReferenceCode.Contains(s))
                    || (m.CategoryName != null && m.CategoryName.Contains(s))
                    || (m.Notes != null && m.Notes.Contains(s))
                    || (m.UnitOfMeasure != null && m.UnitOfMeasure.Contains(s)));
            }

            var purchaseRows = await q
                .Where(m => m.MovementType == "MarketPurchase" || m.MovementType == "RestockPurchase")
                .Select(m => new { m.TotalCost, m.FundingSource })
                .ToListAsync();

            var summary = new
            {
                windowStartUtc = winStart,
                windowEndUtc = winEnd,
                totalBoughtAmount = purchaseRows.Sum(x => x.TotalCost),
                totalPurchasesCount = purchaseRows.Count,
                cashSpent = purchaseRows.Where(x => x.FundingSource == "CashDrawer").Sum(x => x.TotalCost),
                bankSpent = purchaseRows.Where(x => x.FundingSource == "Bank").Sum(x => x.TotalCost),
                externalSpent = purchaseRows.Where(x => x.FundingSource != "CashDrawer" && x.FundingSource != "Bank").Sum(x => x.TotalCost)
            };

            q = (sortBy ?? "date_desc").ToLowerInvariant() switch
            {
                "date_asc" => q.OrderBy(m => m.PurchasedAtUtc).ThenBy(m => m.CreatedAtUtc),
                "amount_desc" => q.OrderByDescending(m => m.TotalCost).ThenByDescending(m => m.PurchasedAtUtc),
                "amount_asc" => q.OrderBy(m => m.TotalCost).ThenByDescending(m => m.PurchasedAtUtc),
                "name_asc" => q.OrderBy(m => m.ProductTitle).ThenByDescending(m => m.PurchasedAtUtc),
                "name_desc" => q.OrderByDescending(m => m.ProductTitle).ThenByDescending(m => m.PurchasedAtUtc),
                "qty_desc" => q.OrderByDescending(m => m.QuantityDelta).ThenByDescending(m => m.PurchasedAtUtc),
                "qty_asc" => q.OrderBy(m => m.QuantityDelta).ThenByDescending(m => m.PurchasedAtUtc),
                _ => q.OrderByDescending(m => m.PurchasedAtUtc).ThenByDescending(m => m.CreatedAtUtc)
            };

            var cfg = await ReadStoreDisplayConfigAsync();
            bool isGlobalAdmin = User.IsInRole(SystemRoles.SuperAdmin) || User.IsInRole(SystemRoles.Admin);

            int totalCount = await q.CountAsync();
            var items = await q
                .Skip(skip.HasValue && skip.Value >= 0 ? skip.Value : (page - 1) * pageSize)
                .Take(pageSize)
                .ToListAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                items,
                totalCount,
                page,
                pageSize,
                summary,
                lockInventoryEdits = cfg.LockInventoryEdits,
                canToggleInventoryLock = isGlobalAdmin
            }));
        }

        /// <summary>
        /// Returns distinct saved market/supply item titles so staff can pick existing items without spelling mistakes.
        /// </summary>
        [HttpGet("inventory-items")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Inventory", BcpActionRole.ReadOnly)]
        public async Task<IActionResult> GetSavedInventoryItems()
        {
            await StoreSchemaInitializer.EnsurePhase3SchemaAsync(_context);
            var rows = await _context.BcpInventoryMovements
                .AsNoTracking()
                .Where(m => m.MovementType == "MarketPurchase" || m.MovementType == "RestockPurchase")
                .OrderByDescending(m => m.PurchasedAtUtc)
                .ToListAsync();

            var grouped = rows
                .GroupBy(m => (m.ProductTitle ?? string.Empty).Trim().ToLowerInvariant())
                .Where(g => !string.IsNullOrWhiteSpace(g.Key))
                .Select(g =>
                {
                    var latest = g.First();
                    return new
                    {
                        title = latest.ProductTitle.Trim(),
                        categoryId = latest.BcpInventoryCategoryId,
                        categoryName = latest.CategoryName,
                        defaultUnit = latest.UnitOfMeasure ?? "Piece",
                        defaultFunding = latest.FundingSource ?? "CashDrawer",
                        purchaseCount = g.Count(),
                        totalQuantity = g.Sum(x => x.QuantityDelta),
                        totalSpent = g.Sum(x => x.TotalCost),
                        lastPurchasedAtUtc = latest.PurchasedAtUtc
                    };
                })
                .OrderBy(x => x.title)
                .ToList();

            return Ok(ApiResponse<object>.SuccessResponse(grouped));
        }

        /// <summary>
        /// Retrieves a single inventory entry, its audit log, and all historical purchases matching the same item title.
        /// </summary>
        [HttpGet("inventory-movements/{id:guid}")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Inventory", BcpActionRole.ReadOnly)]
        public async Task<IActionResult> GetInventoryMovementById(Guid id)
        {
            await StoreSchemaInitializer.EnsurePhase3SchemaAsync(_context);
            var item = await _context.BcpInventoryMovements.AsNoTracking().FirstOrDefaultAsync(m => m.Id == id);
            if (item == null)
                return NotFound(ApiResponse<object>.FailureResponse("Inventory entry not found."));

            var cfg = await ReadStoreDisplayConfigAsync();
            bool isGlobalAdmin = User.IsInRole(SystemRoles.SuperAdmin) || User.IsInRole(SystemRoles.Admin);

            var cleanTitle = (item.ProductTitle ?? string.Empty).Trim().ToLowerInvariant();
            var itemHistory = await _context.BcpInventoryMovements
                .AsNoTracking()
                .Where(m => m.ProductTitle.ToLower() == cleanTitle)
                .Where(m => item.BcpProductId != null || (m.BcpProductId == null && !SalesMovementTypes.Contains(m.MovementType)))
                .OrderByDescending(m => m.PurchasedAtUtc)
                .ThenByDescending(m => m.CreatedAtUtc)
                .Take(100)
                .ToListAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                item,
                itemHistory,
                itemTotalSpent = itemHistory.Sum(x => x.TotalCost),
                itemTotalQuantity = itemHistory.Sum(x => x.QuantityDelta),
                itemPurchaseCount = itemHistory.Count,
                lockInventoryEdits = cfg.LockInventoryEdits,
                canToggleInventoryLock = isGlobalAdmin
            }));
        }

        /// <summary>
        /// Records a simple market/supply purchase (what was bought, quantity, unit, date/time, amount, funding source, note)
        /// or an optional product-linked stock adjustment in <c>BcpInventoryMovements</c>.
        /// </summary>
        [HttpPost("inventory-adjust")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Inventory", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> AdjustInventory([FromBody] InventoryAdjustDto dto)
        {
            await StoreSchemaInitializer.EnsurePhase3SchemaAsync(_context);
            if (dto == null || dto.Quantity <= 0)
                return BadRequest(ApiResponse<object>.FailureResponse("A positive quantity is required."));

            var purchasedUtc = dto.PurchasedAtUtc.HasValue
                ? DateTime.SpecifyKind(dto.PurchasedAtUtc.Value, DateTimeKind.Utc)
                : DateTime.UtcNow;

            var todayStart = DateTime.UtcNow.Date;
            int seqToday = await _context.BcpInventoryMovements.CountAsync(m => m.CreatedAtUtc >= todayStart) + 1;
            string refCode = $"INV-{DateTime.UtcNow:yyyyMMdd}-{seqToday:D4}";
            var actor = User?.FindFirstValue(System.Security.Claims.ClaimTypes.Email) ?? User?.Identity?.Name ?? "Admin";

            // Simple Market / Supply Purchase (no catalog product required)
            if (!dto.ProductId.HasValue || dto.ProductId.Value == Guid.Empty)
            {
                if (string.IsNullOrWhiteSpace(dto.ItemName))
                    return BadRequest(ApiResponse<object>.FailureResponse("Please enter what was bought."));

                decimal totalAmt = Math.Round(Math.Max(0m, dto.TotalPurchaseCost ?? 0m), 2);
                decimal unitAmt = dto.Quantity > 0 ? Math.Round(totalAmt / dto.Quantity, 2) : 0m;
                var invCat = dto.BcpInventoryCategoryId.HasValue && dto.BcpInventoryCategoryId.Value != Guid.Empty
                    ? await _context.BcpInventoryCategories.AsNoTracking().FirstOrDefaultAsync(c => c.Id == dto.BcpInventoryCategoryId.Value)
                    : null;

                var createdLog = System.Text.Json.JsonSerializer.Serialize(new[]
                {
                    new
                    {
                        action = "Created",
                        actor,
                        timestampUtc = DateTime.UtcNow,
                        reason = "Initial purchase recorded",
                        after = new
                        {
                            itemName = dto.ItemName.Trim(),
                            categoryName = invCat?.Name ?? dto.CategoryName?.Trim(),
                            quantity = dto.Quantity,
                            unitOfMeasure = string.IsNullOrWhiteSpace(dto.UnitOfMeasure) ? "Piece" : dto.UnitOfMeasure.Trim(),
                            totalCost = totalAmt,
                            fundingSource = string.IsNullOrWhiteSpace(dto.FundingSource) ? "CashDrawer" : dto.FundingSource.Trim(),
                            purchasedAtUtc = purchasedUtc,
                            notes = dto.Notes?.Trim()
                        }
                    }
                });

                var purchase = new BcpInventoryMovement
                {
                    BcpProductId = null,
                    BcpInventoryCategoryId = invCat?.Id ?? dto.BcpInventoryCategoryId,
                    CategoryName = invCat?.Name ?? dto.CategoryName?.Trim(),
                    ReferenceCode = refCode,
                    UnitOfMeasure = string.IsNullOrWhiteSpace(dto.UnitOfMeasure) ? "Piece" : dto.UnitOfMeasure.Trim(),
                    ProductTitle = dto.ItemName.Trim(),
                    MovementType = "MarketPurchase",
                    QuantityDelta = dto.Quantity,
                    StockAfter = dto.Quantity,
                    UnitCostPrice = unitAmt,
                    TotalCost = totalAmt,
                    FundingSource = string.IsNullOrWhiteSpace(dto.FundingSource) ? "CashDrawer" : dto.FundingSource.Trim(),
                    Notes = dto.Notes?.Trim(),
                    InvoiceImageUrl = string.IsNullOrWhiteSpace(dto.InvoiceImageUrl) ? null : dto.InvoiceImageUrl.Trim(),
                    RecordedBy = actor,
                    EditHistoryJson = createdLog,
                    PurchasedAtUtc = purchasedUtc,
                    CreatedAtUtc = DateTime.UtcNow
                };

                _context.BcpInventoryMovements.Add(purchase);
                await _context.SaveChangesAsync();

                return Ok(ApiResponse<object>.SuccessResponse(new { movement = purchase }, "Purchase recorded."));
            }

            var product = await _context.BcpProducts.FirstOrDefaultAsync(p => p.Id == dto.ProductId.Value);
            if (product == null)
                return NotFound(ApiResponse<object>.FailureResponse("Product not found."));

            var type = dto.MovementType?.Trim() ?? "Adjustment";
            int delta;
            decimal unitCost = product.CostPrice;
            decimal totalCost;

            if (type is "RestockPurchase" or "MarketPurchase")
            {
                delta = dto.Quantity;
                if (dto.TotalPurchaseCost.HasValue && dto.TotalPurchaseCost.Value > 0)
                {
                    unitCost = Math.Round(dto.TotalPurchaseCost.Value / dto.Quantity, 2);
                    totalCost = Math.Round(dto.TotalPurchaseCost.Value, 2);
                    if (dto.UpdateCostPrice)
                    {
                        product.CostPrice = unitCost;
                    }
                }
                else
                {
                    totalCost = unitCost * dto.Quantity;
                }
                product.TrackInventory = true;
                product.StockQuantity += delta;
            }
            else if (type is "InHouseUsage" or "Spoilage")
            {
                if (product.TrackInventory && product.StockQuantity < dto.Quantity)
                    return BadRequest(ApiResponse<object>.FailureResponse($"Insufficient stock for '{product.Title}'. Available: {product.StockQuantity}."));

                delta = -dto.Quantity;
                product.StockQuantity = Math.Max(0, product.StockQuantity + delta);
                totalCost = unitCost * dto.Quantity;
            }
            else
            {
                type = "Adjustment";
                delta = dto.IsDecrease ? -dto.Quantity : dto.Quantity;
                product.StockQuantity = Math.Max(0, product.StockQuantity + delta);
                totalCost = unitCost * Math.Abs(delta);
            }

            product.UpdatedAtUtc = DateTime.UtcNow;

            var movement = new BcpInventoryMovement
            {
                BcpProductId = product.Id,
                ReferenceCode = refCode,
                UnitOfMeasure = string.IsNullOrWhiteSpace(dto.UnitOfMeasure) ? "Piece" : dto.UnitOfMeasure.Trim(),
                ProductTitle = product.Title,
                MovementType = type,
                QuantityDelta = delta,
                StockAfter = product.StockQuantity,
                UnitCostPrice = unitCost,
                TotalCost = totalCost,
                FundingSource = type is "RestockPurchase" or "MarketPurchase" ? (string.IsNullOrWhiteSpace(dto.FundingSource) ? "CashDrawer" : dto.FundingSource.Trim()) : null,
                Notes = dto.Notes?.Trim(),
                RecordedBy = actor,
                PurchasedAtUtc = purchasedUtc,
                CreatedAtUtc = DateTime.UtcNow
            };

            _context.BcpInventoryMovements.Add(movement);
            await _context.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                product.Id,
                product.StockQuantity,
                product.CostPrice,
                movement
            }, "Inventory movement recorded."));
        }

        /// <summary>
        /// Reads the current Inventory Edit Lock setting and whether the caller is allowed to change it.
        /// </summary>
        [HttpGet("inventory-settings")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        public async Task<IActionResult> GetInventorySettings()
        {
            var cfg = await ReadStoreDisplayConfigAsync();
            bool isGlobalAdmin = User.IsInRole(SystemRoles.SuperAdmin) || User.IsInRole(SystemRoles.Admin);
            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                lockInventoryEdits = cfg.LockInventoryEdits,
                allowExpenseDelete = cfg.AllowExpenseDelete,
                enableRestaurantMode = cfg.EnableRestaurantMode,
                allowPosPercentDiscount = cfg.AllowPosPercentDiscount,
                allowPosCashDiscount = cfg.AllowPosCashDiscount,
                allowPosPriceOverride = cfg.AllowPosPriceOverride,
                posInitialLoadLimit = cfg.PosInitialLoadLimit,
                canToggleInventoryLock = isGlobalAdmin
            }));
        }

        /// <summary>
        /// Toggles governance settings for Inventory Edits, Expense Deletion, Restaurant Mode, and Counter POS controls.
        /// </summary>
        [HttpPut("inventory-settings")]
        [Authorize(Roles = SystemRoles.GlobalAdminRoles)]
        public async Task<IActionResult> UpdateInventorySettings([FromBody] InventoryLockSettingsDto dto)
        {
            if (dto == null)
                return BadRequest(ApiResponse<object>.FailureResponse("Invalid settings payload."));

            var cfg = await ReadStoreDisplayConfigAsync();
            if (dto.LockInventoryEdits.HasValue) cfg.LockInventoryEdits = dto.LockInventoryEdits.Value;
            if (dto.AllowExpenseDelete.HasValue) cfg.AllowExpenseDelete = dto.AllowExpenseDelete.Value;
            if (dto.EnableRestaurantMode.HasValue) cfg.EnableRestaurantMode = dto.EnableRestaurantMode.Value;
            if (dto.AllowPosPercentDiscount.HasValue) cfg.AllowPosPercentDiscount = dto.AllowPosPercentDiscount.Value;
            if (dto.AllowPosCashDiscount.HasValue) cfg.AllowPosCashDiscount = dto.AllowPosCashDiscount.Value;
            if (dto.AllowPosPriceOverride.HasValue) cfg.AllowPosPriceOverride = dto.AllowPosPriceOverride.Value;
            if (dto.PosInitialLoadLimit.HasValue) cfg.PosInitialLoadLimit = Math.Clamp(dto.PosInitialLoadLimit.Value, 10, 200);
            await SaveStoreDisplayConfigAsync(cfg);

            return Ok(ApiResponse<object>.SuccessResponse(new
            {
                lockInventoryEdits = cfg.LockInventoryEdits,
                allowExpenseDelete = cfg.AllowExpenseDelete,
                enableRestaurantMode = cfg.EnableRestaurantMode,
                allowPosPercentDiscount = cfg.AllowPosPercentDiscount,
                allowPosCashDiscount = cfg.AllowPosCashDiscount,
                allowPosPriceOverride = cfg.AllowPosPriceOverride,
                posInitialLoadLimit = cfg.PosInitialLoadLimit
            }, "Store governance settings updated."));
        }

        /// <summary>
        /// Edits a recorded inventory purchase entry, enforcing the Owner/Admin consent lock and appending a full before/after audit log entry.
        /// </summary>
        [HttpPut("inventory-movements/{id:guid}")]
        [Authorize(Policy = AuthPolicies.CommerceStudio)]
        [RequireFeaturePermission("Store.Inventory", BcpActionRole.FeatureEditor)]
        public async Task<IActionResult> UpdateInventoryMovement(Guid id, [FromBody] InventoryAdjustDto dto)
        {
            await StoreSchemaInitializer.EnsurePhase3SchemaAsync(_context);
            if (dto == null || dto.Quantity <= 0 || string.IsNullOrWhiteSpace(dto.ItemName))
                return BadRequest(ApiResponse<object>.FailureResponse("Item name and a positive quantity are required."));

            var cfg = await ReadStoreDisplayConfigAsync();
            if (cfg.LockInventoryEdits)
            {
                return StatusCode(403, ApiResponse<object>.FailureResponse(
                    "Inventory edits are locked. Unlock 'Lock Inventory Edits' in Store Settings to allow edits."));
            }

            var movement = await _context.BcpInventoryMovements.FirstOrDefaultAsync(m => m.Id == id);
            if (movement == null)
                return NotFound(ApiResponse<object>.FailureResponse("Inventory entry not found."));

            var actor = User?.FindFirstValue(System.Security.Claims.ClaimTypes.Email) ?? User?.Identity?.Name ?? "Admin";
            var nowUtc = DateTime.UtcNow;

            var beforeSnapshot = new
            {
                itemName = movement.ProductTitle,
                quantity = movement.QuantityDelta,
                unitOfMeasure = movement.UnitOfMeasure,
                totalCost = movement.TotalCost,
                fundingSource = movement.FundingSource,
                purchasedAtUtc = movement.PurchasedAtUtc,
                notes = movement.Notes
            };

            decimal newTotal = Math.Round(Math.Max(0m, dto.TotalPurchaseCost ?? 0m), 2);
            decimal newUnitCost = dto.Quantity > 0 ? Math.Round(newTotal / dto.Quantity, 2) : 0m;
            var newPurchasedUtc = dto.PurchasedAtUtc.HasValue
                ? DateTime.SpecifyKind(dto.PurchasedAtUtc.Value, DateTimeKind.Utc)
                : movement.PurchasedAtUtc;
            var newUnit = string.IsNullOrWhiteSpace(dto.UnitOfMeasure) ? "Piece" : dto.UnitOfMeasure.Trim();
            var newFunding = string.IsNullOrWhiteSpace(dto.FundingSource) ? "CashDrawer" : dto.FundingSource.Trim();

            var invCat = dto.BcpInventoryCategoryId.HasValue && dto.BcpInventoryCategoryId.Value != Guid.Empty
                ? await _context.BcpInventoryCategories.AsNoTracking().FirstOrDefaultAsync(c => c.Id == dto.BcpInventoryCategoryId.Value)
                : null;

            movement.ProductTitle = dto.ItemName.Trim();
            movement.BcpInventoryCategoryId = invCat?.Id ?? dto.BcpInventoryCategoryId;
            movement.CategoryName = invCat?.Name ?? dto.CategoryName?.Trim();
            movement.UnitOfMeasure = newUnit;
            movement.QuantityDelta = dto.Quantity;
            movement.StockAfter = dto.Quantity;
            movement.TotalCost = newTotal;
            movement.UnitCostPrice = newUnitCost;
            movement.FundingSource = newFunding;
            movement.PurchasedAtUtc = newPurchasedUtc;
            movement.Notes = dto.Notes?.Trim();
            movement.InvoiceImageUrl = string.IsNullOrWhiteSpace(dto.InvoiceImageUrl) ? null : dto.InvoiceImageUrl.Trim();
            movement.LastEditedBy = actor;
            movement.LastEditedAtUtc = nowUtc;

            var history = new List<object>();
            if (!string.IsNullOrWhiteSpace(movement.EditHistoryJson))
            {
                try
                {
                    var existing = System.Text.Json.JsonSerializer.Deserialize<List<object>>(movement.EditHistoryJson);
                    if (existing != null) history.AddRange(existing);
                }
                catch { /* ignore malformed legacy json */ }
            }
            else
            {
                history.Add(new
                {
                    action = "Created",
                    actor = movement.RecordedBy ?? "System",
                    timestampUtc = movement.CreatedAtUtc,
                    reason = "Initial entry",
                    after = beforeSnapshot
                });
            }

            history.Add(new
            {
                action = "Edited",
                actor,
                timestampUtc = nowUtc,
                reason = string.IsNullOrWhiteSpace(dto.EditReason) ? "Updated purchase details" : dto.EditReason.Trim(),
                before = beforeSnapshot,
                after = new
                {
                    itemName = movement.ProductTitle,
                    quantity = movement.QuantityDelta,
                    unitOfMeasure = movement.UnitOfMeasure,
                    totalCost = movement.TotalCost,
                    fundingSource = movement.FundingSource,
                    purchasedAtUtc = movement.PurchasedAtUtc,
                    notes = movement.Notes
                }
            });

            movement.EditHistoryJson = System.Text.Json.JsonSerializer.Serialize(history);
            await _context.SaveChangesAsync();

            return Ok(ApiResponse<object>.SuccessResponse(new { movement }, "Inventory entry updated and logged."));
        }
    }

    /// <summary>Multipart request model for product media uploads.</summary>
    public class ProductMediaUploadRequest
    {
        public IFormFile File { get; set; } = null!;
        public string Folder { get; set; } = "store-products";
    }

    /// <summary>Request payload for duplicate-safe bulk importing Store categories and products.</summary>
    public class StoreBulkImportRequestDto
    {
        /// <summary>Duplicate handling policy: "skip" (default) or "update".</summary>
        public string DuplicateMode { get; set; } = "skip";
        public List<StoreBulkCategoryItemDto> Categories { get; set; } = new();
        public List<StoreBulkProductItemDto> Products { get; set; } = new();
    }

    /// <summary>Category entry inside a Store bulk import payload.</summary>
    public class StoreBulkCategoryItemDto
    {
        public string Title { get; set; } = string.Empty;
        public string? Description { get; set; }
        public string? Icon { get; set; }
        public int? SortOrder { get; set; }
        public bool Publish { get; set; } = true;
    }

    /// <summary>Product entry inside a Store bulk import payload.</summary>
    public class StoreBulkProductItemDto
    {
        public string? Category { get; set; }
        public string Title { get; set; } = string.Empty;
        public string? ShortDescription { get; set; }
        public string? FullDescription { get; set; }
        public decimal Price { get; set; }
        public decimal? CompareAtPrice { get; set; }
        public string? Sku { get; set; }
        public string? CoverImageUrl { get; set; }
        public string? CoverImageKey { get; set; }
        public bool? TrackInventory { get; set; }
        public int? StockQuantity { get; set; }
        public int? ProductType { get; set; }
        public List<string>? Attributes { get; set; }
        public List<object>? Options { get; set; }
        public bool Publish { get; set; } = true;
    }

    /// <summary>Request payload for saving unique sequential product sort order.</summary>
    public class UpdateProductSortOrderDto
    {
        /// <summary>Ordered list of product IDs representing their new display sequence.</summary>
        public List<Guid> OrderedProductIds { get; set; } = new();
    }

    /// <summary>Request payload for saving unique sequential category sort order.</summary>
    public class UpdateCategorySortOrderDto
    {
        /// <summary>Ordered list of category IDs representing their new display sequence.</summary>
        public List<Guid> OrderedCategoryIds { get; set; } = new();
    }

    /// <summary>Request payload for toggling a product's Featured flag.</summary>
    public class ToggleFeaturedProductDto
    {
        /// <summary>Desired Featured state; if null, flips the current value.</summary>
        public bool? IsFeatured { get; set; }
    }

    /// <summary>Request payload for configuring products per row on Store and Menu pages.</summary>
    public class UpdateStoreDisplaySettingsDto
    {
        /// <summary>Number of product cards per row on the Store page (1-6).</summary>
        public int StoreProductsPerRow { get; set; } = 4;
        /// <summary>Number of product cards per row on the Store Menu page (1-6).</summary>
        public int MenuProductsPerRow { get; set; } = 2;
    }

    /// <summary>Request payload for recording a market/supply purchase or optional product-linked stock adjustment.</summary>
    public class InventoryAdjustDto
    {
        /// <summary>Optional target product ID (null for general market/supply purchases).</summary>
        public Guid? ProductId { get; set; }
        /// <summary>Item name bought when recording a general market/supply purchase.</summary>
        public string? ItemName { get; set; }
        /// <summary>Unit or pack format (e.g. Carton, Bag (kg), Pack, Litre, Kg, Crate, Box, Dozen, Piece).</summary>
        public string? UnitOfMeasure { get; set; }
        /// <summary>Optional exact UTC date/time when bought (defaults to now).</summary>
        public DateTime? PurchasedAtUtc { get; set; }
        /// <summary>Movement type: MarketPurchase, RestockPurchase, InHouseUsage, Spoilage, or Adjustment.</summary>
        public string MovementType { get; set; } = "MarketPurchase";
        /// <summary>Positive quantity of units/packs bought.</summary>
        public int Quantity { get; set; }
        /// <summary>For Adjustment only: true to deduct stock, false to add.</summary>
        public bool IsDecrease { get; set; }
        /// <summary>Total amount paid for the purchase.</summary>
        public decimal? TotalPurchaseCost { get; set; }
        /// <summary>Whether to update the product's unit CostPrice from TotalPurchaseCost / Quantity.</summary>
        public bool UpdateCostPrice { get; set; } = true;
        /// <summary>Funding source: CashDrawer, Bank, or External.</summary>
        public string? FundingSource { get; set; }
        /// <summary>Optional notes or supplier name.</summary>
        public string? Notes { get; set; }
        /// <summary>Optional uploaded invoice/receipt image URL.</summary>
        public string? InvoiceImageUrl { get; set; }
        /// <summary>Optional inventory category ID.</summary>
        public Guid? BcpInventoryCategoryId { get; set; }
        /// <summary>Optional inventory category name.</summary>
        public string? CategoryName { get; set; }
        /// <summary>Optional reason for editing a recorded inventory entry.</summary>
        public string? EditReason { get; set; }
    }

    /// <summary>Request payload for creating an internal inventory category.</summary>
    public class CreateInventoryCategoryDto
    {
        /// <summary>Category name (e.g. Bakery &amp; Bread, Meat &amp; Poultry).</summary>
        public string Name { get; set; } = string.Empty;
        /// <summary>Optional short description.</summary>
        public string? Description { get; set; }
    }

    /// <summary>Request payload for toggling Store governance settings (Inventory lock, Expense delete, Restaurant mode, POS controls).</summary>
    public class InventoryLockSettingsDto
    {
        /// <summary>When true, recorded inventory purchases cannot be edited.</summary>
        public bool? LockInventoryEdits { get; set; }
        /// <summary>When true, Delete button is enabled on Expense History.</summary>
        public bool? AllowExpenseDelete { get; set; }
        /// <summary>When true, Kitchen Display sidebar item and Tables in POS are enabled.</summary>
        public bool? EnableRestaurantMode { get; set; }
        /// <summary>When true, cashiers can apply percentage discounts on POS cart lines.</summary>
        public bool? AllowPosPercentDiscount { get; set; }
        /// <summary>When true, cashiers can apply fixed cash discounts on POS orders.</summary>
        public bool? AllowPosCashDiscount { get; set; }
        /// <summary>When true, cashiers can override product unit prices on POS cart lines.</summary>
        public bool? AllowPosPriceOverride { get; set; }
        /// <summary>Initial product count loaded in Counter POS before infinite scroll (10 to 200).</summary>
        public int? PosInitialLoadLimit { get; set; }
    }

    internal class StoreDisplayConfigPayload
    {
        public int StoreProductsPerRow { get; set; } = 4;
        public int MenuProductsPerRow { get; set; } = 2;
        public bool LockInventoryEdits { get; set; } = true;
        public bool AllowExpenseDelete { get; set; } = false;
        public bool EnableRestaurantMode { get; set; } = false;
        public bool AllowPosPercentDiscount { get; set; } = false;
        public bool AllowPosCashDiscount { get; set; } = false;
        public bool AllowPosPriceOverride { get; set; } = false;
        public int PosInitialLoadLimit { get; set; } = 40;
        public Dictionary<string, int> ProductSortOrder { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    }
}
