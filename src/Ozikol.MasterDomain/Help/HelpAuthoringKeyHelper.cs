using System;
using System.Security.Cryptography;
using System.Text;

namespace Ozikol.MasterDomain.Help
{
    /// <summary>
    /// Cryptographic helper for generating and verifying Central Help Authoring API security codes.
    /// </summary>
    public static class HelpAuthoringKeyHelper
    {
        public static (string RawKey, string Prefix, string Hash) GenerateKey()
        {
            var bytes = RandomNumberGenerator.GetBytes(24);
            var token = Convert.ToBase64String(bytes)
                .Replace("+", "-")
                .Replace("/", "_")
                .TrimEnd('=');
            var rawKey = $"ozhelp_{token}";
            var prefix = rawKey.Length > 14 ? rawKey[..14] : rawKey;
            var hash = ComputeSha256Hex(rawKey);
            return (rawKey, prefix, hash);
        }

        public static string ComputeSha256Hex(string rawKey)
        {
            var bytes = SHA256.HashData(Encoding.UTF8.GetBytes((rawKey ?? string.Empty).Trim()));
            return Convert.ToHexString(bytes);
        }

        public static bool VerifyHash(string rawKey, string expectedHexHash)
        {
            if (string.IsNullOrWhiteSpace(rawKey) || string.IsNullOrWhiteSpace(expectedHexHash))
                return false;

            var actualHex = ComputeSha256Hex(rawKey);
            var actualBytes = Encoding.UTF8.GetBytes(actualHex);
            var expectedBytes = Encoding.UTF8.GetBytes(expectedHexHash.Trim().ToUpperInvariant());
            return actualBytes.Length == expectedBytes.Length &&
                   CryptographicOperations.FixedTimeEquals(actualBytes, expectedBytes);
        }
    }
}
