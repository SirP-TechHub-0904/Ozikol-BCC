using System;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Amazon.Runtime;
using Amazon.S3;
using Amazon.S3.Model;
using Amazon.S3.Transfer;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Ozikol_BCC.Application.Configuration;

namespace Ozikol_BCC.Application.Services.Cloudflare
{
    /// <summary>
    /// Service implementation for managing and delivering static assets via Cloudflare R2 Object Storage
    /// and Cloudflare CDN. Cloudflare R2 is 100% S3-compatible with $0 egress bandwidth costs.
    /// </summary>
    public class CloudflareR2StorageService : ICloudflareR2StorageService
    {
        private readonly CloudflareR2Settings _settings;
        private readonly ILogger<CloudflareR2StorageService> _logger;

        /// <summary>
        /// Initializes a new instance of the <see cref="CloudflareR2StorageService"/> class.
        /// </summary>
        /// <param name="settingsOptions">Options wrapper containing Cloudflare R2 configuration.</param>
        /// <param name="logger">Logger instance for operational and diagnostic telemetry.</param>
        public CloudflareR2StorageService(
            IOptions<CloudflareR2Settings> settingsOptions,
            ILogger<CloudflareR2StorageService> logger)
        {
            _settings = settingsOptions?.Value ?? new CloudflareR2Settings();
            _logger = logger;
        }

        /// <summary>
        /// Checks whether valid Cloudflare R2 credentials are fully configured.
        /// </summary>
        /// <returns><c>true</c> if AccountId, AccessKeyId, SecretAccessKey, and BucketName are populated; otherwise, <c>false</c>.</returns>
        public bool IsConfigured()
        {
            return !string.IsNullOrWhiteSpace(_settings.AccountId) &&
                   !string.IsNullOrWhiteSpace(_settings.AccessKeyId) &&
                   !string.IsNullOrWhiteSpace(_settings.SecretAccessKey) &&
                   !string.IsNullOrWhiteSpace(_settings.BucketName) &&
                   !_settings.AccountId.StartsWith("xxx", StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// Uploads a generic asset stream to Cloudflare R2 and returns its public CDN URL.
        /// </summary>
        /// <param name="contentStream">The readable stream containing asset data.</param>
        /// <param name="fileName">The original file name including extension.</param>
        /// <param name="contentType">The MIME content type.</param>
        /// <param name="folder">Optional target folder path within the bucket.</param>
        /// <returns>A <see cref="CloudflareR2UploadResult"/> with status and public URL.</returns>
        public async Task<CloudflareR2UploadResult> UploadAssetAsync(
            Stream contentStream, 
            string fileName, 
            string contentType, 
            string? folder = null)
        {
            if (!IsConfigured())
            {
                _logger.LogWarning("Cloudflare R2 is not fully configured. Please populate CloudflareR2 settings in .env or appsettings.json.");
                return new CloudflareR2UploadResult
                {
                    Success = false,
                    Message = "Cloudflare R2 storage credentials are not configured. Please define CloudflareR2:AccountId, AccessKeyId, SecretAccessKey, and BucketName in your environment."
                };
            }

            try
            {
                // Generate a sanitized unique filename to avoid collision and ensure safe URLs
                var rawBaseName = Path.GetFileNameWithoutExtension(fileName).Replace(" ", "-").ToLowerInvariant();
                var safeBaseName = Regex.Replace(rawBaseName, @"[^a-z0-9\-_]", "");
                if (string.IsNullOrWhiteSpace(safeBaseName)) safeBaseName = "asset";

                var extension = Path.GetExtension(fileName).ToLowerInvariant();
                var uniqueFileName = $"{safeBaseName}-{Guid.NewGuid().ToString("N")[..8]}{extension}";

                // Build bucket object key with optional folder prefix
                var cleanFolder = string.IsNullOrWhiteSpace(folder) ? "" : folder.Trim().Trim('/') + "/";
                var objectKey = $"{cleanFolder}{uniqueFileName}";

                // Cloudflare R2 S3-compatible client initialization
                // Cloudflare R2 S3-compatible client initialization
                // Note: Cloudflare R2 does not implement STREAMING-AWS4-HMAC-SHA256-PAYLOAD,
                // so UseChunkEncoding must be set to false and DisablePayloadSigning to true.
                var credentials = new BasicAWSCredentials(_settings.AccessKeyId, _settings.SecretAccessKey);
                var s3Config = new AmazonS3Config
                {
                    // R2 endpoint format: https://<account_id>.r2.cloudflarestorage.com
                    ServiceURL = $"https://{_settings.AccountId.Trim()}.r2.cloudflarestorage.com",
                    AuthenticationRegion = "auto",
                    ForcePathStyle = true
                };

                using var s3Client = new AmazonS3Client(credentials, s3Config);

                // Capture stream length before PutObjectAsync because AWS S3 SDK may close/advance the stream
                long fileSizeBytes = contentStream.CanSeek ? contentStream.Length : 0;

                // Use PutObjectRequest with DisablePayloadSigning = true to ensure standard S3 payload hashing
                var putRequest = new PutObjectRequest
                {
                    InputStream = contentStream,
                    AutoCloseStream = false,
                    Key = objectKey,
                    BucketName = _settings.BucketName,
                    ContentType = contentType,
                    CannedACL = S3CannedACL.NoACL,
                    DisablePayloadSigning = true,
                    UseChunkEncoding = false
                };

                // Enable 1-year immutable edge caching for hashed static assets on Cloudflare CDN
                putRequest.Headers.CacheControl = "public, max-age=31536000, immutable";

                await s3Client.PutObjectAsync(putRequest);

                var cdnUrl = GetPublicCdnUrl(objectKey);

                _logger.LogInformation("Successfully uploaded static asset {Key} to Cloudflare R2. Public CDN: {Url}", objectKey, cdnUrl);

                return new CloudflareR2UploadResult
                {
                    Success = true,
                    Url = cdnUrl,
                    Key = objectKey,
                    BucketName = _settings.BucketName,
                    OriginalFileName = fileName,
                    SafeFileName = uniqueFileName,
                    FileSizeBytes = fileSizeBytes,
                    Message = "Asset uploaded successfully to Cloudflare R2 and distributed via Cloudflare CDN."
                };
            }
            catch (AmazonS3Exception s3Ex)
            {
                _logger.LogError(s3Ex, "Cloudflare R2 S3 error occurred while uploading asset {FileName}", fileName);
                return new CloudflareR2UploadResult
                {
                    Success = false,
                    Message = $"Cloudflare R2 S3 error ({s3Ex.StatusCode}): {s3Ex.Message}"
                };
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Unexpected error occurred while uploading asset {FileName} to Cloudflare R2", fileName);
                return new CloudflareR2UploadResult
                {
                    Success = false,
                    Message = $"Failed to upload asset to Cloudflare R2: {ex.Message}"
                };
            }
        }

        /// <summary>
        /// Uploads a CSS stylesheet file to Cloudflare R2 under a tenant-specific folder, applies immutable edge caching headers,
        /// and returns the public Cloudflare CDN URL.
        /// </summary>
        /// <param name="contentStream">The readable stream containing the CSS stylesheet.</param>
        /// <param name="fileName">The CSS file name (must end in .css).</param>
        /// <param name="tenantSlug">Optional tenant slug or identifier for multi-tenant asset isolation.</param>
        /// <returns>A <see cref="CloudflareR2UploadResult"/> containing the public CDN URL and raw CSS content.</returns>
        public async Task<CloudflareR2UploadResult> UploadCssAsync(
            Stream contentStream, 
            string fileName, 
            string? tenantSlug = null)
        {
            // Read CSS content to support inline fallback / preview in frontend
            string cssContent;
            using (var reader = new StreamReader(contentStream, Encoding.UTF8, detectEncodingFromByteOrderMarks: true, bufferSize: 4096, leaveOpen: true))
            {
                cssContent = await reader.ReadToEndAsync();
                contentStream.Position = 0; // Rewind for S3 upload
            }

            // Namespace the asset by tenant to prevent cross-tenant collisions
            var targetFolder = string.IsNullOrWhiteSpace(tenantSlug) 
                ? "css" 
                : $"tenants/{tenantSlug.Trim().ToLowerInvariant()}/css";

            var result = await UploadAssetAsync(contentStream, fileName, "text/css", targetFolder);
            result.ContentPreview = cssContent;
            return result;
        }

        /// <summary>
        /// Deletes an asset from the Cloudflare R2 bucket by its object key.
        /// </summary>
        /// <param name="key">The unique object key inside the bucket.</param>
        /// <returns><c>true</c> if successfully deleted; otherwise, <c>false</c>.</returns>
        public async Task<bool> DeleteAssetAsync(string key)
        {
            if (!IsConfigured() || string.IsNullOrWhiteSpace(key)) return false;

            try
            {
                var credentials = new BasicAWSCredentials(_settings.AccessKeyId, _settings.SecretAccessKey);
                var s3Config = new AmazonS3Config
                {
                    ServiceURL = $"https://{_settings.AccountId.Trim()}.r2.cloudflarestorage.com",
                    AuthenticationRegion = "auto",
                    ForcePathStyle = true
                };

                using var s3Client = new AmazonS3Client(credentials, s3Config);
                var deleteRequest = new DeleteObjectRequest
                {
                    BucketName = _settings.BucketName,
                    Key = key
                };

                await s3Client.DeleteObjectAsync(deleteRequest);
                _logger.LogInformation("Deleted asset {Key} from Cloudflare R2 bucket {Bucket}", key, _settings.BucketName);
                return true;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to delete asset {Key} from Cloudflare R2", key);
                return false;
            }
        }

        /// <inheritdoc />
        public async Task<bool> MoveToTrashAsync(string keyOrUrl)
        {
            if (!IsConfigured() || string.IsNullOrWhiteSpace(keyOrUrl)) return false;

            var sourceKey = ExtractObjectKey(keyOrUrl);
            if (string.IsNullOrWhiteSpace(sourceKey) ||
                sourceKey == "asset" ||
                sourceKey.StartsWith("trash/", StringComparison.OrdinalIgnoreCase))
            {
                return false;
            }

            var trashKey = $"trash/{DateTime.UtcNow:yyyy-MM-dd}/{sourceKey.TrimStart('/')}";

            try
            {
                var credentials = new BasicAWSCredentials(_settings.AccessKeyId, _settings.SecretAccessKey);
                var s3Config = new AmazonS3Config
                {
                    ServiceURL = $"https://{_settings.AccountId.Trim()}.r2.cloudflarestorage.com",
                    AuthenticationRegion = "auto",
                    ForcePathStyle = true
                };

                using var s3Client = new AmazonS3Client(credentials, s3Config);

                await s3Client.CopyObjectAsync(new CopyObjectRequest
                {
                    SourceBucket = _settings.BucketName,
                    SourceKey = sourceKey,
                    DestinationBucket = _settings.BucketName,
                    DestinationKey = trashKey
                });

                await s3Client.DeleteObjectAsync(new DeleteObjectRequest
                {
                    BucketName = _settings.BucketName,
                    Key = sourceKey
                });

                _logger.LogInformation("Moved Cloudflare R2 asset {SourceKey} to trash bin {TrashKey}", sourceKey, trashKey);
                return true;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to move asset {SourceKey} to Cloudflare R2 trash bin", sourceKey);
                return false;
            }
        }

        /// <inheritdoc />
        public async Task<int> DeleteTenantFolderAsync(string tenantKey)
        {
            if (!IsConfigured() || string.IsNullOrWhiteSpace(tenantKey)) return 0;

            var safeKey = Regex.Replace(tenantKey.Trim().ToLowerInvariant(), @"[^a-z0-9\-_]", "");
            if (string.IsNullOrWhiteSpace(safeKey)) return 0;

            var prefix = $"tenants/{safeKey}/";
            int deletedCount = 0;

            try
            {
                var credentials = new BasicAWSCredentials(_settings.AccessKeyId, _settings.SecretAccessKey);
                var s3Config = new AmazonS3Config
                {
                    ServiceURL = $"https://{_settings.AccountId.Trim()}.r2.cloudflarestorage.com",
                    AuthenticationRegion = "auto",
                    ForcePathStyle = true
                };

                using var s3Client = new AmazonS3Client(credentials, s3Config);
                string? continuationToken = null;

                do
                {
                    var listResponse = await s3Client.ListObjectsV2Async(new ListObjectsV2Request
                    {
                        BucketName = _settings.BucketName,
                        Prefix = prefix,
                        ContinuationToken = continuationToken
                    });

                    var objects = listResponse.S3Objects?
                        .Where(o => !string.IsNullOrWhiteSpace(o.Key))
                        .Select(o => new KeyVersion { Key = o.Key })
                        .ToList();

                    if (objects != null && objects.Count > 0)
                    {
                        await s3Client.DeleteObjectsAsync(new DeleteObjectsRequest
                        {
                            BucketName = _settings.BucketName,
                            Objects = objects
                        });
                        deletedCount += objects.Count;
                    }

                    continuationToken = listResponse.IsTruncated == true ? listResponse.NextContinuationToken : null;
                }
                while (!string.IsNullOrWhiteSpace(continuationToken));

                _logger.LogInformation("Deleted {Count} Cloudflare R2 objects under tenant folder {Prefix}", deletedCount, prefix);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to delete Cloudflare R2 folder {Prefix} during tenant purge.", prefix);
            }

            return deletedCount;
        }

        /// <summary>
        /// Retrieves the raw text content of an asset from Cloudflare R2 given its object key or public CDN URL.
        /// </summary>
        /// <param name="keyOrUrl">The object key or public CDN URL of the asset.</param>
        /// <returns>The raw text content, or <c>null</c> if not found or unreadable.</returns>
        public async Task<string?> GetAssetTextAsync(string keyOrUrl)
        {
            if (string.IsNullOrWhiteSpace(keyOrUrl)) return null;

            var objectKey = ExtractObjectKey(keyOrUrl);

            if (IsConfigured())
            {
                try
                {
                    var credentials = new BasicAWSCredentials(_settings.AccessKeyId, _settings.SecretAccessKey);
                    var s3Config = new AmazonS3Config
                    {
                        ServiceURL = $"https://{_settings.AccountId.Trim()}.r2.cloudflarestorage.com",
                        AuthenticationRegion = "auto",
                        ForcePathStyle = true
                    };

                    using var s3Client = new AmazonS3Client(credentials, s3Config);
                    var getRequest = new GetObjectRequest
                    {
                        BucketName = _settings.BucketName,
                        Key = objectKey
                    };

                    using var response = await s3Client.GetObjectAsync(getRequest);
                    using var reader = new StreamReader(response.ResponseStream, Encoding.UTF8);
                    return await reader.ReadToEndAsync();
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Failed to read asset directly from Cloudflare R2 S3: {Key}. Attempting CDN fallback.", objectKey);
                }
            }

            // Fallback: If URL is public or R2 direct S3 read fails, try HTTP GET
            if (Uri.TryCreate(keyOrUrl, UriKind.Absolute, out var uri) && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps))
            {
                try
                {
                    using var httpClient = new System.Net.Http.HttpClient();
                    httpClient.Timeout = TimeSpan.FromSeconds(10);
                    return await httpClient.GetStringAsync(uri);
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "HTTP fallback fetch failed for asset URL: {Url}", keyOrUrl);
                }
            }

            return null;
        }

        /// <summary>
        /// Saves updated raw text content to Cloudflare R2, overwriting or creating the object key with appropriate cache headers.
        /// </summary>
        /// <param name="keyOrUrl">The object key or public CDN URL of the asset to overwrite/update.</param>
        /// <param name="textContent">The updated raw text content (CSS, JS, SVG, etc.).</param>
        /// <param name="contentType">The MIME content type (e.g., text/css, application/javascript).</param>
        /// <returns>A <see cref="CloudflareR2UploadResult"/> containing the updated CDN URL and metadata.</returns>
        public async Task<CloudflareR2UploadResult> SaveAssetTextAsync(string keyOrUrl, string textContent, string contentType)
        {
            if (!IsConfigured())
            {
                return new CloudflareR2UploadResult
                {
                    Success = false,
                    Message = "Cloudflare R2 storage credentials are not configured."
                };
            }

            try
            {
                var objectKey = ExtractObjectKey(keyOrUrl);
                var contentBytes = Encoding.UTF8.GetBytes(textContent ?? string.Empty);
                using var memoryStream = new MemoryStream(contentBytes);

                var credentials = new BasicAWSCredentials(_settings.AccessKeyId, _settings.SecretAccessKey);
                var s3Config = new AmazonS3Config
                {
                    ServiceURL = $"https://{_settings.AccountId.Trim()}.r2.cloudflarestorage.com",
                    AuthenticationRegion = "auto",
                    ForcePathStyle = true
                };

                using var s3Client = new AmazonS3Client(credentials, s3Config);
                var putRequest = new PutObjectRequest
                {
                    InputStream = memoryStream,
                    Key = objectKey,
                    BucketName = _settings.BucketName,
                    ContentType = string.IsNullOrWhiteSpace(contentType) ? "text/plain" : contentType,
                    CannedACL = S3CannedACL.NoACL,
                    DisablePayloadSigning = true,
                    UseChunkEncoding = false
                };

                // Enable public edge cache with revalidation
                putRequest.Headers.CacheControl = "public, max-age=300, must-revalidate";

                await s3Client.PutObjectAsync(putRequest);
                var cdnUrl = GetPublicCdnUrl(objectKey);

                _logger.LogInformation("Successfully saved updated text asset to Cloudflare R2: {Key}", objectKey);

                return new CloudflareR2UploadResult
                {
                    Success = true,
                    Url = cdnUrl,
                    Key = objectKey,
                    BucketName = _settings.BucketName,
                    OriginalFileName = Path.GetFileName(objectKey),
                    SafeFileName = Path.GetFileName(objectKey),
                    FileSizeBytes = contentBytes.Length,
                    ContentPreview = textContent,
                    Message = "Asset content updated and published to Cloudflare CDN successfully."
                };
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to save asset text content to Cloudflare R2 for {KeyOrUrl}", keyOrUrl);
                return new CloudflareR2UploadResult
                {
                    Success = false,
                    Message = $"Failed to save asset: {ex.Message}"
                };
            }
        }

        /// <summary>
        /// Computes the public Cloudflare CDN URL for an object key.
        /// Uses the configured custom domain or pub-*.r2.dev edge domain.
        /// </summary>
        /// <param name="key">The unique object key inside the bucket.</param>
        /// <returns>The fully qualified public CDN URL.</returns>
        public string GetPublicCdnUrl(string key)
        {
            var cleanKey = key.TrimStart('/');
            if (!string.IsNullOrWhiteSpace(_settings.PublicCdnUrl))
            {
                return $"{_settings.PublicCdnUrl.TrimEnd('/')}/{cleanKey}";
            }

            // Fallback to standard Cloudflare R2 dev URL pattern if PublicCdnUrl is not yet set
            return $"https://pub-{_settings.AccountId}.r2.dev/{cleanKey}";
        }

        /// <summary>
        /// Extracts the bucket object key from a full URL or relative path.
        /// </summary>
        /// <param name="keyOrUrl">Input URL or key string.</param>
        /// <returns>Cleaned bucket object key.</returns>
        private static string ExtractObjectKey(string keyOrUrl)
        {
            if (string.IsNullOrWhiteSpace(keyOrUrl)) return "asset";

            var trimmed = keyOrUrl.Trim();
            if (Uri.TryCreate(trimmed, UriKind.Absolute, out var uri))
            {
                return uri.AbsolutePath.TrimStart('/');
            }

            return trimmed.TrimStart('/');
        }
    }
}
