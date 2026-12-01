using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Ozikol_BCC.Api.Models;

namespace Ozikol_BCC.Api.Filters
{
    /// <summary>
    /// Action filter attribute that rejects mutating HTTP requests (<c>POST</c>, <c>PUT</c>, <c>PATCH</c>, <c>DELETE</c>)
    /// with <c>403 Forbidden</c> whenever the authenticated caller only holds Read-Only authority for the target feature scope.
    /// </summary>
    [AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = false, Inherited = true)]
    public sealed class BlockReadOnlyWritesAttribute : Attribute, IAsyncActionFilter
    {
        private readonly string _featureScope;

        /// <summary>
        /// Initializes a new instance of <see cref="BlockReadOnlyWritesAttribute"/>.
        /// </summary>
        /// <param name="featureScope">Canonical feature scope key (e.g. <c>bcp-staff-rota</c>, <c>usermanager</c>).</param>
        public BlockReadOnlyWritesAttribute(string featureScope = "")
        {
            _featureScope = (featureScope ?? string.Empty).Trim().ToLowerInvariant().Replace(" ", "").Replace("-", "").Replace("_", "");
        }

        /// <inheritdoc />
        public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
        {
            var method = context.HttpContext.Request.Method;
            bool isMutation = HttpMethods.IsPost(method) ||
                              HttpMethods.IsPut(method) ||
                              HttpMethods.IsPatch(method) ||
                              HttpMethods.IsDelete(method);

            if (isMutation && IsReadOnlyForScope(context.HttpContext.User, _featureScope))
            {
                context.Result = new ObjectResult(ApiResponse<object>.FailureResponse(
                    "Read-only access: your user group does not have permission to create, modify, or delete records in this module."))
                {
                    StatusCode = StatusCodes.Status403Forbidden
                };
                return;
            }

            await next();
        }

        /// <summary>
        /// Evaluates whether the caller's role claims restrict them to Read-Only access for the given feature scope.
        /// </summary>
        public static bool IsReadOnlyForScope(ClaimsPrincipal? user, string normalizedScope)
        {
            if (user?.Identity?.IsAuthenticated != true) return false;

            var roles = user.Claims
                .Where(c => c.Type == ClaimTypes.Role || string.Equals(c.Type, "role", StringComparison.OrdinalIgnoreCase))
                .Select(c => (c.Value ?? string.Empty).Trim())
                .Where(v => !string.IsNullOrWhiteSpace(v))
                .ToList();

            if (roles.Count == 0) return false;

            var normalized = roles
                .Select(r => r.ToLowerInvariant().Replace(" ", "").Replace("-", "").Replace("_", ""))
                .ToList();

            var fullEditRoles = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            {
                "superadmin", "admin", "administrator", "tenantadmin", "organizationadmin",
                "systemadmin", "globaladmin", "editor", "globaleditor", "featureeditor", "featureedit"
            };
            if (normalized.Any(r => fullEditRoles.Contains(r))) return false;

            if (!string.IsNullOrEmpty(normalizedScope))
            {
                foreach (var r in roles)
                {
                    var parts = r.Split(':');
                    if (parts.Length >= 2)
                    {
                        var scope = parts[0].ToLowerInvariant().Replace(" ", "").Replace("-", "").Replace("_", "");
                        var level = parts[parts.Length - 1].ToLowerInvariant().Replace(" ", "").Replace("-", "").Replace("_", "");
                        bool scopeMatches = scope == normalizedScope || scope.Contains(normalizedScope) || normalizedScope.Contains(scope);
                        if (scopeMatches && (level == "edit" || level == "write" || level == "admin" || level == "manage" || level == "full"))
                        {
                            return false;
                        }
                    }
                }
            }

            return normalized.Any(r => r == "readonly" || r.EndsWith(":readonly") || r.EndsWith(":read") || r.EndsWith(":view"));
        }
    }
}
