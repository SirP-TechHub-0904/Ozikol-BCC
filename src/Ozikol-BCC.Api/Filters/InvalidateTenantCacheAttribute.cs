using System;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.Extensions.DependencyInjection;
using Ozikol_BCC.Infrastructure.Caching;
using Ozikol_BCC.Infrastructure.TenantSupport;

namespace Ozikol_BCC.Api.Filters;

/// <summary>
/// Automatically invalidates the specified tenant content cache scopes (L1 + L2 Redis + Pub/Sub)
/// whenever a mutating request (POST/PUT/PATCH/DELETE) succeeds.
/// </summary>
[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public sealed class InvalidateTenantCacheAttribute : Attribute, IAsyncActionFilter
{
    private readonly string[] _scopes;

    public InvalidateTenantCacheAttribute(params string[] scopes)
    {
        _scopes = scopes ?? Array.Empty<string>();
    }

    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var executed = await next();
        if (executed.Exception != null && !executed.ExceptionHandled)
            return;

        var method = context.HttpContext.Request.Method;
        if (HttpMethods.IsGet(method) || HttpMethods.IsHead(method) || HttpMethods.IsOptions(method))
            return;

        int statusCode = context.HttpContext.Response.StatusCode;
        if (executed.Result is Microsoft.AspNetCore.Mvc.Infrastructure.IStatusCodeActionResult sc && sc.StatusCode.HasValue)
        {
            statusCode = sc.StatusCode.Value;
        }
        if (statusCode >= 400)
            return;

        var cache = context.HttpContext.RequestServices.GetService<ITenantContentCacheService>();
        if (cache == null || _scopes.Length == 0)
            return;

        var tenantProvider = context.HttpContext.RequestServices.GetService<ITenantProvider>();
        var tenantKey = tenantProvider?.CurrentTenant ?? context.HttpContext.Request.Headers["X-Tenant-Key"].ToString();
        await cache.InvalidateScopeAsync(tenantKey, _scopes);
    }
}
