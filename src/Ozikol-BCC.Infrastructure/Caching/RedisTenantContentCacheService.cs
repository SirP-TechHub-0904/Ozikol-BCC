using System;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.Extensions.Caching.Distributed;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.DependencyInjection;
using StackExchange.Redis;

namespace Ozikol_BCC.Infrastructure.Caching;

/// <summary>
/// L1 (<see cref="IMemoryCache"/>) + L2 (<see cref="IDistributedCache"/> / Redis) versioned tenant content cache.
/// Uses O(1) per-scope version stamps + Redis Pub/Sub so backend edits reflect immediately without scanning keys.
/// </summary>
public sealed class RedisTenantContentCacheService : ITenantContentCacheService
{
    private const string PubSubChannelName = "ozikol:channel:tenant-content-invalidate";
    private static readonly JsonSerializerOptions JsonOpts = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    private readonly IMemoryCache? _memoryCache;
    private readonly IDistributedCache? _distributedCache;
    private readonly IConnectionMultiplexer? _redisMultiplexer;

    public RedisTenantContentCacheService(IServiceProvider serviceProvider)
    {
        _memoryCache = serviceProvider.GetService<IMemoryCache>();
        _distributedCache = serviceProvider.GetService<IDistributedCache>();
        _redisMultiplexer = serviceProvider.GetService<IConnectionMultiplexer>();

        if (_redisMultiplexer != null && _redisMultiplexer.IsConnected)
        {
            try
            {
                var subscriber = _redisMultiplexer.GetSubscriber();
                subscriber.Subscribe(RedisChannel.Literal(PubSubChannelName), (_, msg) =>
                {
                    var raw = msg.ToString();
                    if (string.IsNullOrWhiteSpace(raw)) return;
                    var parts = raw.Split('|', 3);
                    if (parts.Length == 3 && _memoryCache != null)
                    {
                        var verKey = VersionKey(parts[0], parts[1]);
                        SetL1(verKey, parts[2], TimeSpan.FromHours(12));
                    }
                });
            }
            catch
            {
                // Non-blocking safeguard if Redis Pub/Sub is temporarily unreachable
            }
        }
    }

    private static string NormalizeTenant(string? tenantKey) =>
        string.IsNullOrWhiteSpace(tenantKey) ? "_default" : tenantKey.Trim().ToLowerInvariant();

    private static string NormalizeScope(string? scope) =>
        string.IsNullOrWhiteSpace(scope) ? "general" : scope.Trim().ToLowerInvariant();

    private static string VersionKey(string tenant, string scope) =>
        $"oz:tc:ver:{tenant}:{scope}";

    private void SetL1<TItem>(string key, TItem value, TimeSpan ttl)
    {
        if (_memoryCache == null) return;
        _memoryCache.Set(key, value, new MemoryCacheEntryOptions
        {
            AbsoluteExpirationRelativeToNow = ttl,
            Size = 1
        });
    }

    private async Task<string> GetScopeVersionAsync(string tenant, string scope)
    {
        var verKey = VersionKey(tenant, scope);
        if (_memoryCache != null && _memoryCache.TryGetValue(verKey, out string? memVer) && !string.IsNullOrWhiteSpace(memVer))
        {
            return memVer;
        }

        if (_distributedCache != null)
        {
            try
            {
                var distVer = await _distributedCache.GetStringAsync(verKey);
                if (!string.IsNullOrWhiteSpace(distVer))
                {
                    SetL1(verKey, distVer, TimeSpan.FromMinutes(15));
                    return distVer;
                }
            }
            catch { }
        }

        const string initial = "v1";
        SetL1(verKey, initial, TimeSpan.FromMinutes(15));
        return initial;
    }

    public async Task<T> GetOrCreateAsync<T>(string? tenantKey, string scope, string key, TimeSpan ttl, Func<Task<T>> factory)
    {
        var tenant = NormalizeTenant(tenantKey);
        var normScope = NormalizeScope(scope);
        var ver = await GetScopeVersionAsync(tenant, normScope);
        var fullKey = $"oz:tc:{tenant}:{normScope}:{ver}:{key}";

        if (_memoryCache != null && _memoryCache.TryGetValue(fullKey, out T? memVal) && memVal != null)
        {
            return memVal;
        }

        if (_distributedCache != null)
        {
            try
            {
                var json = await _distributedCache.GetStringAsync(fullKey);
                if (!string.IsNullOrWhiteSpace(json))
                {
                    var parsed = JsonSerializer.Deserialize<T>(json, JsonOpts);
                    if (parsed != null)
                    {
                        var l1Ttl = ttl > TimeSpan.FromMinutes(2) ? TimeSpan.FromMinutes(2) : ttl;
                        SetL1(fullKey, parsed, l1Ttl);
                        return parsed;
                    }
                }
            }
            catch { }
        }

        var fresh = await factory();
        if (fresh != null)
        {
            var l1Ttl = ttl > TimeSpan.FromMinutes(2) ? TimeSpan.FromMinutes(2) : ttl;
            SetL1(fullKey, fresh, l1Ttl);

            if (_distributedCache != null)
            {
                try
                {
                    var json = JsonSerializer.Serialize(fresh, JsonOpts);
                    await _distributedCache.SetStringAsync(fullKey, json, new DistributedCacheEntryOptions
                    {
                        AbsoluteExpirationRelativeToNow = ttl
                    });
                }
                catch { }
            }
        }

        return fresh;
    }

    public async Task<string> GetOrCreateJsonAsync(string? tenantKey, string scope, string key, TimeSpan ttl, Func<Task<string>> jsonFactory)
    {
        var tenant = NormalizeTenant(tenantKey);
        var normScope = NormalizeScope(scope);
        var ver = await GetScopeVersionAsync(tenant, normScope);
        var fullKey = $"oz:tcj:{tenant}:{normScope}:{ver}:{key}";

        if (_memoryCache != null && _memoryCache.TryGetValue(fullKey, out string? memJson) && !string.IsNullOrEmpty(memJson))
        {
            return memJson;
        }

        if (_distributedCache != null)
        {
            try
            {
                var distJson = await _distributedCache.GetStringAsync(fullKey);
                if (!string.IsNullOrEmpty(distJson))
                {
                    var l1Ttl = ttl > TimeSpan.FromMinutes(2) ? TimeSpan.FromMinutes(2) : ttl;
                    SetL1(fullKey, distJson, l1Ttl);
                    return distJson;
                }
            }
            catch { }
        }

        var fresh = await jsonFactory();
        if (!string.IsNullOrEmpty(fresh))
        {
            var l1Ttl = ttl > TimeSpan.FromMinutes(2) ? TimeSpan.FromMinutes(2) : ttl;
            SetL1(fullKey, fresh, l1Ttl);

            if (_distributedCache != null)
            {
                try
                {
                    await _distributedCache.SetStringAsync(fullKey, fresh, new DistributedCacheEntryOptions
                    {
                        AbsoluteExpirationRelativeToNow = ttl
                    });
                }
                catch { }
            }
        }

        return fresh;
    }

    public async Task InvalidateScopeAsync(string? tenantKey, params string[] scopes)
    {
        if (scopes == null || scopes.Length == 0) return;
        var tenant = NormalizeTenant(tenantKey);

        foreach (var rawScope in scopes)
        {
            var normScope = NormalizeScope(rawScope);
            var newVer = Guid.NewGuid().ToString("N")[..8];
            var verKey = VersionKey(tenant, normScope);

            SetL1(verKey, newVer, TimeSpan.FromHours(12));

            if (_distributedCache != null)
            {
                try
                {
                    await _distributedCache.SetStringAsync(verKey, newVer, new DistributedCacheEntryOptions
                    {
                        AbsoluteExpirationRelativeToNow = TimeSpan.FromHours(12)
                    });
                }
                catch { }
            }

            if (_redisMultiplexer != null && _redisMultiplexer.IsConnected)
            {
                try
                {
                    var subscriber = _redisMultiplexer.GetSubscriber();
                    await subscriber.PublishAsync(
                        RedisChannel.Literal(PubSubChannelName),
                        $"{tenant}|{normScope}|{newVer}");
                }
                catch { }
            }
        }
    }
}
