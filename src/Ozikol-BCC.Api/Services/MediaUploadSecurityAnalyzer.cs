using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;

namespace Ozikol_BCC.Api.Services
{
    /// <summary>
    /// Security inspection result returned by <see cref="MediaUploadSecurityAnalyzer"/>.
    /// </summary>
    public sealed class MediaSecurityAnalysisResult
    {
        /// <summary>Indicates whether the file passed all security checks.</summary>
        public bool IsSafe { get; init; }

        /// <summary>Normalized media category ("image" or "video") when safe.</summary>
        public string MediaType { get; init; } = "image";

        /// <summary>Normalized safe MIME type derived from verified magic bytes.</summary>
        public string VerifiedContentType { get; init; } = "application/octet-stream";

        /// <summary>Reason why the file was rejected when <see cref="IsSafe"/> is <c>false</c>.</summary>
        public string? RejectionReason { get; init; }
    }

    /// <summary>
    /// Defense-in-depth binary security analyzer for uploaded Store product images and videos.
    /// Blocks spoofed extensions, executable/archive headers, SVG/HTML XSS payloads, double extensions,
    /// path traversal, and polyglot embedded server-side scripts (PHP/ASP/JS) before any cloud upload occurs.
    /// </summary>
    public static class MediaUploadSecurityAnalyzer
    {
        /// <summary>Maximum allowed size for a product image (10 MB).</summary>
        public const long MaxImageBytes = 10L * 1024 * 1024;

        /// <summary>Maximum allowed size for a product video (50 MB).</summary>
        public const long MaxVideoBytes = 50L * 1024 * 1024;

        private static readonly Dictionary<string, string> AllowedImageExtensions = new(StringComparer.OrdinalIgnoreCase)
        {
            [".png"] = "image/png",
            [".jpg"] = "image/jpeg",
            [".jpeg"] = "image/jpeg",
            [".webp"] = "image/webp",
            [".gif"] = "image/gif"
        };

        private static readonly Dictionary<string, string> AllowedVideoExtensions = new(StringComparer.OrdinalIgnoreCase)
        {
            [".mp4"] = "video/mp4",
            [".webm"] = "video/webm",
            [".mov"] = "video/quicktime"
        };

        private static readonly string[] DangerousInnerExtensions =
        {
            ".php", ".phtml", ".phar", ".asp", ".aspx", ".ashx", ".asmx", ".jsp", ".jspx",
            ".exe", ".dll", ".com", ".bat", ".cmd", ".ps1", ".vbs", ".vbe", ".scr", ".msi",
            ".sh", ".bash", ".zsh", ".py", ".rb", ".pl", ".cgi", ".jar", ".war",
            ".js", ".mjs", ".cjs", ".html", ".htm", ".xhtml", ".svg", ".svgz", ".xml", ".htaccess"
        };

        private static readonly string[] MaliciousTextSignatures =
        {
            "<?php", "<?=", "<script", "</script>", "javascript:", "vbscript:",
            "<svg", "onerror=", "onload=", "onclick=", "<iframe", "<object", "<embed",
            "<%@", "eval(", "base64_decode(", "shell_exec(", "passthru(", "#!/bin/", "#!/usr/bin/"
        };

        /// <summary>
        /// Inspects an uploaded <see cref="IFormFile"/> for extension spoofing, executable headers,
        /// polyglot scripts, path traversal, and size violations.
        /// </summary>
        /// <param name="file">The uploaded file from multipart form data.</param>
        /// <param name="maxImageBytes">Optional per-tenant maximum image size in bytes (defaults to <see cref="MaxImageBytes"/>).</param>
        /// <param name="maxVideoBytes">Optional per-tenant maximum video size in bytes (defaults to <see cref="MaxVideoBytes"/>).</param>
        /// <returns>A <see cref="MediaSecurityAnalysisResult"/> indicating whether the file is safe to upload.</returns>
        public static async Task<MediaSecurityAnalysisResult> AnalyzeAsync(
            IFormFile? file,
            long? maxImageBytes = null,
            long? maxVideoBytes = null)
        {
            if (file == null || file.Length == 0)
                return Reject("No file content was provided.");

            var rawFileName = file.FileName ?? string.Empty;
            if (string.IsNullOrWhiteSpace(rawFileName))
                return Reject("File name is missing.");

            // 1. Block path traversal, null bytes, and control characters
            if (rawFileName.Contains('\0') ||
                rawFileName.Contains("..") ||
                rawFileName.Any(c => char.IsControl(c)))
            {
                return Reject("File name contains disallowed path or control characters.");
            }

            // Strip harmless relative folder prefix sent by browser webkitdirectory uploads (e.g. "folder/image.jpg" -> "image.jpg")
            var cleanFileName = Path.GetFileName(rawFileName.Replace('\\', '/'));
            if (string.IsNullOrWhiteSpace(cleanFileName))
                return Reject("File name is missing.");

            var ext = Path.GetExtension(cleanFileName).ToLowerInvariant();
            if (string.IsNullOrWhiteSpace(ext))
                return Reject("File must have a valid image or video extension.");

            // 2. Block hidden double-extension attacks (e.g. webshell.php.jpg or malware.exe.png)
            var lowerName = cleanFileName.ToLowerInvariant();
            foreach (var badExt in DangerousInnerExtensions)
            {
                if (lowerName.Contains(badExt + ".", StringComparison.Ordinal) ||
                    lowerName.EndsWith(badExt, StringComparison.Ordinal))
                {
                    return Reject($"Security policy blocked dangerous file pattern ('{badExt}').");
                }
            }

            // 3. Enforce strict allowlist & size cap
            bool isImage = AllowedImageExtensions.TryGetValue(ext, out var verifiedImageMime);
            bool isVideo = AllowedVideoExtensions.TryGetValue(ext, out var verifiedVideoMime);

            if (!isImage && !isVideo)
            {
                return Reject("Unsupported file format. Only PNG, JPG, WebP, GIF images and MP4, WebM, MOV videos are permitted.");
            }

            var effectiveMaxImage = maxImageBytes.HasValue && maxImageBytes.Value > 0 ? maxImageBytes.Value : MaxImageBytes;
            var effectiveMaxVideo = maxVideoBytes.HasValue && maxVideoBytes.Value > 0 ? maxVideoBytes.Value : MaxVideoBytes;

            if (isImage && file.Length > effectiveMaxImage)
                return Reject($"Image exceeds the {Math.Max(1, effectiveMaxImage / (1024L * 1024L))} MB file size limit configured for this workspace.");

            if (isVideo && file.Length > effectiveMaxVideo)
                return Reject($"Video exceeds the {Math.Max(1, effectiveMaxVideo / (1024L * 1024L))} MB file size limit configured for this workspace.");

            // 4. Cross-check declared Content-Type (block SVG/HTML/JS masquerading)
            var declaredMime = (file.ContentType ?? string.Empty).Trim().ToLowerInvariant();
            if (declaredMime.Contains("svg") || declaredMime.Contains("html") || declaredMime.Contains("javascript") || declaredMime.Contains("php"))
            {
                return Reject($"Blocked unsafe MIME type '{declaredMime}'.");
            }

            if (isImage && !string.IsNullOrWhiteSpace(declaredMime) && !declaredMime.StartsWith("image/") && declaredMime != "application/octet-stream")
            {
                return Reject("Declared content type does not match an image file.");
            }

            if (isVideo && !string.IsNullOrWhiteSpace(declaredMime) && !declaredMime.StartsWith("video/") && declaredMime != "application/octet-stream")
            {
                return Reject("Declared content type does not match a video file.");
            }

            // 5. Read binary header (up to 64 KB) + trailer (last 8 KB) to verify magic bytes & scan for embedded scripts
            const int headerScanLimit = 64 * 1024;
            const int trailerScanLimit = 8 * 1024;

            using var stream = file.OpenReadStream();
            var headerLen = (int)Math.Min(headerScanLimit, file.Length);
            var headerBytes = new byte[headerLen];
            var readHeader = await ReadExactUpToAsync(stream, headerBytes, headerLen);

            if (readHeader < 12)
                return Reject("File is truncated or malformed.");

            // 6. Explicitly reject executable & archive magic headers (PE/EXE, ELF, ZIP/JAR/APK, Mach-O, Shebang)
            if (HasDangerousBinaryHeader(headerBytes, readHeader))
            {
                return Reject("Executable or archive binary signature detected. Upload blocked.");
            }

            // 7. Verify true magic bytes match the declared extension
            if (!MatchesExpectedMagicBytes(ext, headerBytes, readHeader))
            {
                return Reject($"File content does not match the '{ext}' format signature. Possible spoofed file blocked.");
            }

            // 8. Scan header & trailer windows for embedded webshell/XSS/polyglot payloads
            if (ContainsMaliciousPayload(headerBytes, readHeader))
            {
                return Reject("Embedded script or executable payload detected inside file metadata/header. Upload blocked.");
            }

            if (file.Length > headerScanLimit && stream.CanSeek)
            {
                var tailLen = (int)Math.Min(trailerScanLimit, file.Length - headerScanLimit);
                stream.Seek(-tailLen, SeekOrigin.End);
                var tailBytes = new byte[tailLen];
                var readTail = await ReadExactUpToAsync(stream, tailBytes, tailLen);
                if (ContainsMaliciousPayload(tailBytes, readTail))
                {
                    return Reject("Embedded script or polyglot payload detected in file trailer. Upload blocked.");
                }
            }

            return new MediaSecurityAnalysisResult
            {
                IsSafe = true,
                MediaType = isVideo ? "video" : "image",
                VerifiedContentType = isVideo ? verifiedVideoMime! : verifiedImageMime!
            };
        }

        private static async Task<int> ReadExactUpToAsync(Stream stream, byte[] buffer, int count)
        {
            int totalRead = 0;
            while (totalRead < count)
            {
                int n = await stream.ReadAsync(buffer.AsMemory(totalRead, count - totalRead));
                if (n == 0) break;
                totalRead += n;
            }
            return totalRead;
        }

        private static bool HasDangerousBinaryHeader(byte[] bytes, int len)
        {
            // Windows PE / DOS executable (MZ)
            if (len >= 2 && bytes[0] == 0x4D && bytes[1] == 0x5A) return true;
            // Linux ELF binary (\x7FELF)
            if (len >= 4 && bytes[0] == 0x7F && bytes[1] == 0x45 && bytes[2] == 0x4C && bytes[3] == 0x46) return true;
            // ZIP / JAR / APK / Office macro archive (PK\x03\x04)
            if (len >= 4 && bytes[0] == 0x50 && bytes[1] == 0x4B && bytes[2] == 0x03 && bytes[3] == 0x04) return true;
            // Mach-O executables
            if (len >= 4 && ((bytes[0] == 0xFE && bytes[1] == 0xED && bytes[2] == 0xFA && (bytes[3] == 0xCE || bytes[3] == 0xCF)) ||
                             (bytes[0] == 0xCF && bytes[1] == 0xFA && bytes[2] == 0xED && bytes[3] == 0xFE))) return true;
            // Shell script shebang (#!)
            if (len >= 2 && bytes[0] == 0x23 && bytes[1] == 0x21) return true;
            return false;
        }

        private static bool MatchesExpectedMagicBytes(string ext, byte[] b, int len)
        {
            switch (ext)
            {
                case ".png":
                    return len >= 8 &&
                           b[0] == 0x89 && b[1] == 0x50 && b[2] == 0x4E && b[3] == 0x47 &&
                           b[4] == 0x0D && b[5] == 0x0A && b[6] == 0x1A && b[7] == 0x0A;

                case ".jpg":
                case ".jpeg":
                    return len >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF;

                case ".gif":
                    return len >= 6 &&
                           b[0] == 0x47 && b[1] == 0x49 && b[2] == 0x46 && b[3] == 0x38 &&
                           (b[4] == 0x37 || b[4] == 0x39) && b[5] == 0x61;

                case ".webp":
                    return len >= 12 &&
                           b[0] == 0x52 && b[1] == 0x49 && b[2] == 0x46 && b[3] == 0x46 &&
                           b[8] == 0x57 && b[9] == 0x45 && b[10] == 0x42 && b[11] == 0x50;

                case ".mp4":
                case ".mov":
                    // ISO Base Media container has 'ftyp' at byte offset 4 (or 'moov'/'wide'/'mdat' in rare QuickTime files)
                    if (len < 12) return false;
                    bool isFtyp = b[4] == 0x66 && b[5] == 0x74 && b[6] == 0x79 && b[7] == 0x70;
                    bool isMoov = b[4] == 0x6D && b[5] == 0x6F && b[6] == 0x6F && b[7] == 0x76;
                    bool isWide = b[4] == 0x77 && b[5] == 0x69 && b[6] == 0x64 && b[7] == 0x65;
                    return isFtyp || (ext == ".mov" && (isMoov || isWide));

                case ".webm":
                    // EBML Matroska/WebM signature
                    return len >= 4 && b[0] == 0x1A && b[1] == 0x45 && b[2] == 0xDF && b[3] == 0xA3;

                default:
                    return false;
            }
        }

        private static bool ContainsMaliciousPayload(byte[] bytes, int len)
        {
            // Decode printable ASCII window to detect embedded scripts/webshells inside EXIF/comment/trailer chunks
            var text = Encoding.Latin1.GetString(bytes, 0, len).ToLowerInvariant();
            foreach (var sig in MaliciousTextSignatures)
            {
                if (text.Contains(sig, StringComparison.Ordinal))
                {
                    return true;
                }
            }
            return false;
        }

        private static MediaSecurityAnalysisResult Reject(string reason) => new()
        {
            IsSafe = false,
            RejectionReason = reason
        };
    }
}
