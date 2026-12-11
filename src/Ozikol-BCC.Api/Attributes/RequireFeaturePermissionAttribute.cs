using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Ozikol_BCC.Api.Models;
using Ozikol_BCC.Domain.Constants;
using static Ozikol_BCC.Domain.Enum.Enum;

namespace Ozikol_BCC.Api.Attributes
{
    /// <summary>
    /// Authorization filter attribute enforcing granular feature and sub-role permissions
    /// (e.g., <c>Store.OrdersPos</c>, <c>Store.Refunds</c>, <c>Workforce.Shifts</c>, <c>Workspace.Policies</c>)
    /// while automatically honoring Parent Feature Full-Access inheritance and global Admin authority.
    /// </summary>
    [AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true, Inherited = true)]
    public sealed class RequireFeaturePermissionAttribute : Attribute, IAuthorizationFilter
    {
        /// <summary>
        /// Target feature or sub-role permission key (e.g., <c>Store.Refunds</c>).
        /// </summary>
        public string PermissionKey { get; }

        /// <summary>
        /// Minimum required action level (<see cref="BcpActionRole.ReadOnly"/> or <see cref="BcpActionRole.FeatureEditor"/>).
        /// </summary>
        public BcpActionRole RequiredAction { get; }

        /// <summary>
        /// Initializes a new instance of <see cref="RequireFeaturePermissionAttribute"/>.
        /// </summary>
        /// <param name="permissionKey">Canonical feature or sub-role key (e.g., <c>Store.OrdersPos</c>).</param>
        /// <param name="requiredAction">Minimum required action role (defaults to <see cref="BcpActionRole.ReadOnly"/>).</param>
        public RequireFeaturePermissionAttribute(string permissionKey, BcpActionRole requiredAction = BcpActionRole.ReadOnly)
        {
            PermissionKey = permissionKey ?? throw new ArgumentNullException(nameof(permissionKey));
            RequiredAction = requiredAction;
        }

        /// <inheritdoc />
        public void OnAuthorization(AuthorizationFilterContext context)
        {
            var user = context.HttpContext.User;
            if (user?.Identity == null || !user.Identity.IsAuthenticated)
            {
                context.Result = new UnauthorizedResult();
                return;
            }

            if (HasPermission(user, PermissionKey, RequiredAction))
            {
                return;
            }

            var actionLabel = RequiredAction == BcpActionRole.FeatureEditor ? "Editor" : "Read Only";
            context.Result = new ObjectResult(ApiResponse<object>.FailureResponse(
                $"Access denied. Missing required '{PermissionKey}' ({actionLabel}) permission.",
                new List<string> { "ERR-PERMISSION-DENIED" }))
            {
                StatusCode = 403
            };
        }

        /// <summary>
        /// Evaluates whether the given <see cref="ClaimsPrincipal"/> satisfies the required feature/sub-role permission.
        /// </summary>
        /// <param name="user">Authenticated claims principal.</param>
        /// <param name="permissionKey">Target feature or sub-role key.</param>
        /// <param name="requiredAction">Minimum required action role.</param>
        /// <returns><c>true</c> if authorized; otherwise <c>false</c>.</returns>
        public static bool HasPermission(ClaimsPrincipal user, string permissionKey, BcpActionRole requiredAction)
        {
            var roleClaims = user.Claims
                .Where(c => c.Type == ClaimTypes.Role || string.Equals(c.Type, "role", StringComparison.OrdinalIgnoreCase))
                .Select(c => c.Value)
                .Where(v => !string.IsNullOrWhiteSpace(v))
                .ToList();

            if (roleClaims.Count == 0) return false;

            // 1. Global Admin / SuperAdmin / Global Editor always pass
            foreach (var role in roleClaims)
            {
                var norm = NormalizeSimple(role);
                if (norm is "superadmin" or "admin" or "systemadministrator" or "globaleditor" or "globaledit")
                {
                    return true;
                }
            }

            // 2. Build acceptable keys: exact sub-role key + its parent full-access feature code & aliases
            var acceptableKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
            {
                NormalizeKey(permissionKey)
            };
            if (string.Equals(permissionKey, "Store.Orders", StringComparison.OrdinalIgnoreCase)
                || string.Equals(permissionKey, "Store.Pos", StringComparison.OrdinalIgnoreCase))
            {
                acceptableKeys.Add(NormalizeKey("Store.OrdersPos"));
            }

            var parentCode = FeatureSubRoleCatalog.GetParentFeatureCodeForSubRole(permissionKey)
                ?? FeatureSubRoleCatalog.NormalizeParentFeatureCode(permissionKey);

            if (!string.IsNullOrWhiteSpace(parentCode))
            {
                acceptableKeys.Add(NormalizeKey(parentCode));

                if (string.Equals(parentCode, FeatureSubRoleCatalog.StoreFeatureCode, StringComparison.OrdinalIgnoreCase))
                {
                    acceptableKeys.Add("store");
                    acceptableKeys.Add("storemanager");
                    acceptableKeys.Add("commerce");
                    acceptableKeys.Add("commercemanager");
                }
                else if (string.Equals(parentCode, FeatureSubRoleCatalog.WorkforceFeatureCode, StringComparison.OrdinalIgnoreCase))
                {
                    acceptableKeys.Add("workforce");
                    acceptableKeys.Add("workforceshifts");
                    acceptableKeys.Add("staffrota");
                }
                else if (string.Equals(parentCode, FeatureSubRoleCatalog.WorkspaceFeatureCode, StringComparison.OrdinalIgnoreCase))
                {
                    acceptableKeys.Add("workspace");
                    acceptableKeys.Add("workstations");
                }
                else if (string.Equals(parentCode, FeatureSubRoleCatalog.BroadcastFeatureCode, StringComparison.OrdinalIgnoreCase))
                {
                    acceptableKeys.Add("broadcast");
                    acceptableKeys.Add("broadcastcommunications");
                    acceptableKeys.Add("masscommunication");
                    acceptableKeys.Add("marketing");
                    acceptableKeys.Add("communications");
                }
            }

            var requiredRank = FeatureSubRoleCatalog.GetActionRoleRank(requiredAction);

            // 4. Legacy standalone role compatibility (non-colon roles from existing deployments / apps)
            var hasAnyScopedClaim = roleClaims.Any(r => r.Contains(':'));

            foreach (var role in roleClaims)
            {
                if (role.Contains(':')) continue;
                var norm = NormalizeSimple(role);

                // Direct legacy manager roles for each feature suite
                if (string.Equals(parentCode, FeatureSubRoleCatalog.StoreFeatureCode, StringComparison.OrdinalIgnoreCase))
                {
                    if (norm is "storemanager" or "commercemanager" or "commercestudio")
                        return true;
                    if (norm is "storecashier" or "storestaffcashier" &&
                        NormalizeKey(permissionKey) is "store.orderspos")
                        return true;
                }
                else if (string.Equals(parentCode, FeatureSubRoleCatalog.WorkforceFeatureCode, StringComparison.OrdinalIgnoreCase))
                {
                    if (norm is "workforcemanager" or "staffrotashiftsmanager" or "staffrotamanager" or "workforce")
                        return true;
                }
                else if (string.Equals(parentCode, FeatureSubRoleCatalog.WorkspaceFeatureCode, StringComparison.OrdinalIgnoreCase))
                {
                    if (norm is "workspacemanager" or "workstationsmanager" or "workstationmanager")
                        return true;
                }
                else if (string.Equals(parentCode, FeatureSubRoleCatalog.BroadcastFeatureCode, StringComparison.OrdinalIgnoreCase))
                {
                    if (norm is "broadcastmanager" or "communicationsmanager" or "marketingmanager")
                        return true;
                }
            }

            // 5. Check scoped JWT claims emitted by AuthController:
            //    Format A: "FeatureEditor:{FeatureAreaKey}:{ActionName}"
            //    Format B: "FeatureEdit:{FeatureAreaKey}" or "ReadOnly:{FeatureAreaKey}"
            foreach (var claim in roleClaims)
            {
                var parts = claim.Split(':');
                if (parts.Length == 2)
                {
                    var prefix = NormalizeSimple(parts[0]);
                    var scopeKey = NormalizeKey(parts[1]);
                    if (!acceptableKeys.Contains(scopeKey)) continue;

                    var grantedRank = prefix switch
                    {
                        "globaledit" or "globaleditor" => 3,
                        "featureedit" or "featureeditor" => 2,
                        "readonly" => 1,
                        _ => 0
                    };
                    if (grantedRank >= requiredRank) return true;
                }
                else if (parts.Length >= 3)
                {
                    var scopeKey = NormalizeKey(parts[1]);
                    var action = NormalizeSimple(parts[2]);
                    if (!acceptableKeys.Contains(scopeKey)) continue;

                    var grantedRank = action switch
                    {
                        "globaledit" or "globaleditor" => 3,
                        "featureedit" or "featureeditor" => 2,
                        "readonly" => 1,
                        _ => 0
                    };
                    if (grantedRank >= requiredRank) return true;
                }
            }

            // 6. Unscoped legacy Feature Editor / Read Only (accounts with zero colon-scoped blueprint rules)
            if (!hasAnyScopedClaim)
            {
                if (roleClaims.Any(r => NormalizeSimple(r) is "featureeditor" or "featureedit"))
                {
                    return true;
                }
                if (requiredRank <= 1 && roleClaims.Any(r => NormalizeSimple(r) == "readonly"))
                {
                    return true;
                }
            }

            return false;
        }

        private static string NormalizeSimple(string value)
            => (value ?? string.Empty).Trim().ToLowerInvariant().Replace(" ", "").Replace("-", "").Replace("_", "");

        private static string NormalizeKey(string value)
            => (value ?? string.Empty).Trim().ToLowerInvariant().Replace(" ", "").Replace("-", "").Replace("_", "");
    }
}
