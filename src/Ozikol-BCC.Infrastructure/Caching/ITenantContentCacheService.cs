using System;
using System.Threading.Tasks;

namespace Ozikol_BCC.Infrastructure.Caching;

/// <summary>
/// Provides fast L1 (in-memory) + L2 (Redis distributed) caching per tenant and scope,
/// with instant versioned invalidation across all API servers via Redis Pub/Sub.
/// </summary>
public interface ITenantContentCacheService
{
    /// <summary>
    /// Reads a cached JSON-serializable payload from L1 or L2, or executes <paramref name="factory"/> on a miss.
    /// </summary>
    Task<T> GetOrCreateAsync<T>(string? tenantKey, string scope, string key, TimeSpan ttl, Func<Task<T>> factory);

    /// <summary>
    /// Reads a pre-serialized JSON string from L1 or L2, or executes <paramref name="jsonFactory"/> on a miss.
    /// Ideal for returning <c>Content(json, "application/json")</c> with zero reflection overhead.
    /// </summary>
    Task<string> GetOrCreateJsonAsync(string? tenantKey, string scope, string key, TimeSpan ttl, Func<Task<string>> jsonFactory);

    /// <summary>
    /// Immediately invalidates one or more scopes (e.g. "settings", "website", "store") for a tenant
    /// across L1 memory, L2 Redis, and all peer server instances via Redis Pub/Sub.
    /// </summary>
    Task InvalidateScopeAsync(string? tenantKey, params string[] scopes);
}
