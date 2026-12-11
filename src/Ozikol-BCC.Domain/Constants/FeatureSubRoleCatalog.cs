using System;
using System.Collections.Generic;
using System.Linq;
using static Ozikol_BCC.Domain.Enum.Enum;

namespace Ozikol_BCC.Domain.Constants
{
    /// <summary>
    /// Describes an individual granular sub-role nested beneath a subscribed paid feature add-on.
    /// </summary>
    public sealed class FeatureSubRoleDefinition
    {
        /// <summary>
        /// Canonical permission key stored in <c>BcpUserGroupPermissions.FeatureAreaKey</c>
        /// and <c>BcpUserFeatureRoles.FeatureAreaKey</c> (e.g., <c>Store.OrdersPos</c>).
        /// </summary>
        public string Key { get; init; } = string.Empty;

        /// <summary>
        /// Parent paid feature code (e.g., <c>bcp-store-ecommerce</c>, <c>bcp-staff-rota</c>, <c>bcp-workspace</c>).
        /// </summary>
        public string ParentFeatureCode { get; init; } = string.Empty;

        /// <summary>
        /// Human-readable display title shown in the User Group blueprint matrix.
        /// </summary>
        public string Name { get; init; } = string.Empty;

        /// <summary>
        /// Concise summary of Read Only vs Feature Editor capabilities for this sub-role.
        /// </summary>
        public string Description { get; init; } = string.Empty;

        /// <summary>
        /// Material Symbols icon name rendered next to the sub-role.
        /// </summary>
        public string Icon { get; init; } = "tune";
    }

    /// <summary>
    /// Single source of truth for hierarchical Paid Feature sub-roles and multi-group
    /// effective permission resolution across Store, Workforce, and Workspace.
    /// </summary>
    public static class FeatureSubRoleCatalog
    {
        /// <summary>
        /// Canonical paid feature code for the Store &amp; Commerce suite.
        /// </summary>
        public const string StoreFeatureCode = "bcp-store-ecommerce";

        /// <summary>
        /// Canonical paid feature code for the Workforce, Shifts &amp; Rotas suite.
        /// </summary>
        public const string WorkforceFeatureCode = "bcp-staff-rota";

        /// <summary>
        /// Canonical paid feature code for the Workspace (Desktop only) suite.
        /// </summary>
        public const string WorkspaceFeatureCode = "bcp-workspace";

        /// <summary>
        /// Canonical paid feature code for the Broadcast &amp; Mass Communication suite.
        /// </summary>
        public const string BroadcastFeatureCode = "bcp-mass-communication";

        /// <summary>
        /// Complete ordered list of all granular sub-roles across the 3 developed paid features.
        /// </summary>
        public static readonly IReadOnlyList<FeatureSubRoleDefinition> AllSubRoles = new List<FeatureSubRoleDefinition>
        {
            // --- 1. Store (bcp-store-ecommerce) ---
            new()
            {
                Key = "Store.Dashboard",
                ParentFeatureCode = StoreFeatureCode,
                Name = "Store Dashboard & Analytics",
                Description = "View Live Overview, Statistical Analysis, Product Analytics, and Customer Statistics.",
                Icon = "space_dashboard"
            },
            new()
            {
                Key = "Store.Orders",
                ParentFeatureCode = StoreFeatureCode,
                Name = "Live Orders Queue",
                Description = "Read Only: view online order queue & order details. Editor: accept, prepare, complete & cancel online orders (excludes POS & refunds).",
                Icon = "receipt_long"
            },
            new()
            {
                Key = "Store.Pos",
                ParentFeatureCode = StoreFeatureCode,
                Name = "Walk-In Counter POS",
                Description = "Read Only: view Counter POS & products. Editor: ring up walk-in Counter POS sales, apply discounts & print receipts.",
                Icon = "point_of_sale"
            },
            new()
            {
                Key = "Store.Kitchen",
                ParentFeatureCode = StoreFeatureCode,
                Name = "Kitchen Display Board",
                Description = "Read Only: view Kitchen Display (To Cook, Ready, Completed). Editor: mark orders Ready, Completed, or Recall (shown when Restaurant Mode is ON).",
                Icon = "skillet"
            },
            new()
            {
                Key = "Store.Refunds",
                ParentFeatureCode = StoreFeatureCode,
                Name = "Order Refunds",
                Description = "Read Only: view refund history. Editor: issue full or partial refunds on paid orders (subject to Store Settings).",
                Icon = "currency_exchange"
            },
            new()
            {
                Key = "Store.Catalog",
                ParentFeatureCode = StoreFeatureCode,
                Name = "Products, Categories & Stock",
                Description = "Read Only: browse catalog & stock. Editor: create/edit/delete products, categories, prices, stock, and media.",
                Icon = "inventory_2"
            },
            new()
            {
                Key = "Store.Inventory",
                ParentFeatureCode = StoreFeatureCode,
                Name = "Inventory & Stock Movements",
                Description = "Read Only: view stock levels & movement ledger. Editor: record restock purchases (Cash/Bank/External), in-house usage, spoilage & stock adjustments.",
                Icon = "warehouse"
            },
            new()
            {
                Key = "Store.AccountBalance",
                ParentFeatureCode = StoreFeatureCode,
                Name = "Account Balance (Cash & Bank)",
                Description = "Read Only: view Cash Drawer vs. Business Bank balances & ledger. Editor: record bank deposits, owner withdrawals & manual adjustments.",
                Icon = "account_balance"
            },
            new()
            {
                Key = "Store.Expenses",
                ParentFeatureCode = StoreFeatureCode,
                Name = "Expenses & Recurring Bills",
                Description = "Read Only: view expense categories, bills & history. Editor: manage expense categories, record one-time/recurring bills & post due bills.",
                Icon = "payments"
            },
            new()
            {
                Key = "Store.Coupons",
                ParentFeatureCode = StoreFeatureCode,
                Name = "Coupons & Discounts",
                Description = "Read Only: view coupon codes & usage. Editor: create, edit, toggle, and delete discount codes.",
                Icon = "confirmation_number"
            },
            new()
            {
                Key = "Store.Customers",
                ParentFeatureCode = StoreFeatureCode,
                Name = "Store Customers",
                Description = "Read Only: view customer directory & order history. Editor: manage store customer profiles & notes.",
                Icon = "group"
            },
            new()
            {
                Key = "Store.Transactions",
                ParentFeatureCode = StoreFeatureCode,
                Name = "Transactions & Refunds History",
                Description = "Read Only: inspect financial ledger & gateway logs. Editor: reconcile & export transaction history.",
                Icon = "receipt_long"
            },
            new()
            {
                Key = "Store.Settings",
                ParentFeatureCode = StoreFeatureCode,
                Name = "Store Settings",
                Description = "Read Only: view configuration (keys masked). Editor: modify Storefront mode, Payment Gateways, Delivery, Tax, Refunds & POS Cash Calculator.",
                Icon = "tune"
            },

            // --- 2. Workforce, Shifts & Rotas (bcp-staff-rota) ---
            new()
            {
                Key = "Workforce.Analytics",
                ParentFeatureCode = WorkforceFeatureCode,
                Name = "Workforce Analytics",
                Description = "View Workforce KPIs, hours worked, shift coverage, and attendance reports.",
                Icon = "analytics"
            },
            new()
            {
                Key = "Workforce.Staff",
                ParentFeatureCode = WorkforceFeatureCode,
                Name = "Staff / User Manager",
                Description = "Read Only: view staff roster & onboarding. Editor: update workforce profiles, qualifications, documents & pay details.",
                Icon = "badge"
            },
            new()
            {
                Key = "Workforce.Shifts",
                ParentFeatureCode = WorkforceFeatureCode,
                Name = "Shift Manager & Rota Calendar",
                Description = "Read Only: view shifts, rota calendar & shift history. Editor: create, edit, publish, assign & delete shifts.",
                Icon = "calendar_month"
            },
            new()
            {
                Key = "Workforce.LiveAttendance",
                ParentFeatureCode = WorkforceFeatureCode,
                Name = "Live Duty & Attendance",
                Description = "Read Only: monitor live clock-ins & shift history. Editor: override clock-ins/outs & approve timesheets.",
                Icon = "radar"
            },
            new()
            {
                Key = "Workforce.Messages",
                ParentFeatureCode = WorkforceFeatureCode,
                Name = "Message Pool",
                Description = "Read Only: read staff message threads. Editor: reply to staff, resolve threads & post announcements.",
                Icon = "forum"
            },
            new()
            {
                Key = "Workforce.Sites",
                ParentFeatureCode = WorkforceFeatureCode,
                Name = "Client Sites & Geofences",
                Description = "Read Only: view client sites & geofence zones. Editor: create/edit sites, GPS geofences & site instructions.",
                Icon = "location_on"
            },
            new()
            {
                Key = "Workforce.Settings",
                ParentFeatureCode = WorkforceFeatureCode,
                Name = "Rota Settings",
                Description = "Read Only: view rota policies. Editor: configure grace periods, geofence rules, overtime & break policies.",
                Icon = "tune"
            },

            // --- 3. Workspace (Desktop only) (bcp-workspace) ---
            new()
            {
                Key = "Workspace.Stations",
                ParentFeatureCode = WorkspaceFeatureCode,
                Name = "Connected Workstations",
                Description = "Read Only: monitor live station status & active windows. Editor: remote lock/unlock, assign users & enforce Kiosk mode.",
                Icon = "devices"
            },
            new()
            {
                Key = "Workspace.Policies",
                ParentFeatureCode = WorkspaceFeatureCode,
                Name = "App Whitelist & Directory Policy",
                Description = "Read Only: view allowed apps & sandbox rules. Editor: manage app whitelist, USB blocking & directory policies.",
                Icon = "rule"
            },
            new()
            {
                Key = "Workspace.AccessRequests",
                ParentFeatureCode = WorkspaceFeatureCode,
                Name = "Access Requests",
                Description = "Read Only: view pending & historical app requests. Editor: approve (timed) or deny staff app access requests.",
                Icon = "notification_important"
            },
            new()
            {
                Key = "Workspace.Logs",
                ParentFeatureCode = WorkspaceFeatureCode,
                Name = "Violations & Activity Logs",
                Description = "Read Only: inspect interception violations & activity screenshots. Editor: review & export tamper-proof audit logs.",
                Icon = "shield_with_heart"
            },

            // --- 4. Broadcast & Communications (bcp-mass-communication) ---
            new()
            {
                Key = "Broadcast.Studio",
                ParentFeatureCode = BroadcastFeatureCode,
                Name = "Broadcast Studio",
                Description = "Read Only: preview broadcast composer & templates. Editor: dispatch multi-channel In-App, Push, Email, SMS & WhatsApp broadcasts.",
                Icon = "campaign"
            },
            new()
            {
                Key = "Broadcast.Logs",
                ParentFeatureCode = BroadcastFeatureCode,
                Name = "Broadcast Logs & Delivery",
                Description = "Read Only: view broadcast delivery receipts & audit logs. Editor: manage & clean up dispatched broadcast history.",
                Icon = "mark_email_read"
            }
        };

        /// <summary>
        /// Returns all granular sub-roles registered under the given parent paid feature code.
        /// </summary>
        /// <param name="parentFeatureCode">Canonical paid feature code (e.g., <c>bcp-store-ecommerce</c>).</param>
        /// <returns>Ordered list of sub-role definitions.</returns>
        public static IReadOnlyList<FeatureSubRoleDefinition> GetSubRolesForFeature(string? parentFeatureCode)
        {
            if (string.IsNullOrWhiteSpace(parentFeatureCode)) return Array.Empty<FeatureSubRoleDefinition>();
            var canonical = NormalizeParentFeatureCode(parentFeatureCode);
            return AllSubRoles
                .Where(s => string.Equals(s.ParentFeatureCode, canonical, StringComparison.OrdinalIgnoreCase))
                .ToList();
        }

        /// <summary>
        /// Resolves the canonical parent paid feature code for a given sub-role key (e.g., <c>Store.OrdersPos</c> -&gt; <c>bcp-store-ecommerce</c>).
        /// </summary>
        /// <param name="subRoleKey">Sub-role permission key.</param>
        /// <returns>Parent feature code if matched; otherwise null.</returns>
        public static string? GetParentFeatureCodeForSubRole(string? subRoleKey)
        {
            if (string.IsNullOrWhiteSpace(subRoleKey)) return null;
            var clean = subRoleKey.Trim();
            var match = AllSubRoles.FirstOrDefault(s => string.Equals(s.Key, clean, StringComparison.OrdinalIgnoreCase));
            if (match != null) return match.ParentFeatureCode;

            if (clean.StartsWith("Store.", StringComparison.OrdinalIgnoreCase)) return StoreFeatureCode;
            if (clean.StartsWith("Workforce.", StringComparison.OrdinalIgnoreCase)) return WorkforceFeatureCode;
            if (clean.StartsWith("Workspace.", StringComparison.OrdinalIgnoreCase)) return WorkspaceFeatureCode;
            if (clean.StartsWith("Broadcast.", StringComparison.OrdinalIgnoreCase)) return BroadcastFeatureCode;
            return null;
        }

        /// <summary>
        /// Normalizes legacy aliases (e.g., <c>Workforce</c>, <c>Store</c>, <c>Commerce</c>) to canonical parent feature codes.
        /// </summary>
        /// <param name="key">Raw feature area key or feature code.</param>
        /// <returns>Canonical feature code if recognized; otherwise the trimmed input.</returns>
        public static string NormalizeParentFeatureCode(string key)
        {
            var clean = (key ?? string.Empty).Trim();
            var lower = clean.ToLowerInvariant().Replace("_", "-").Replace(" ", "");
            if (lower is "bcp-store-ecommerce" or "store" or "storemanager" or "commerce" or "commercemanager")
                return StoreFeatureCode;
            if (lower is "bcp-staff-rota" or "workforce" or "workforceshifts" or "staffrota" or "staff-rota")
                return WorkforceFeatureCode;
            if (lower is "bcp-workspace" or "workspace" or "workstations")
                return WorkspaceFeatureCode;
            if (lower is "bcp-mass-communication" or "broadcast" or "broadcastcommunications" or "masscommunication")
                return BroadcastFeatureCode;
            return clean;
        }

        /// <summary>
        /// Ranks a <see cref="BcpActionRole"/> by authority level:
        /// <c>None (0) &lt; ReadOnly (1) &lt; FeatureEditor (2) &lt; GlobalEditor (3)</c>.
        /// </summary>
        /// <param name="role">Action role to rank.</param>
        /// <returns>Integer authority precedence.</returns>
        public static int GetActionRoleRank(BcpActionRole role)
        {
            return role switch
            {
                BcpActionRole.GlobalEditor => 3,
                BcpActionRole.FeatureEditor => 2,
                BcpActionRole.ReadOnly => 1,
                _ => 0
            };
        }

        /// <summary>
        /// Returns the higher-privilege action role between two permissions when merging multiple User Groups.
        /// </summary>
        /// <param name="a">First action role.</param>
        /// <param name="b">Second action role.</param>
        /// <returns>The higher-ranked <see cref="BcpActionRole"/>.</returns>
        public static BcpActionRole GetHighestActionRole(BcpActionRole a, BcpActionRole b)
        {
            return GetActionRoleRank(a) >= GetActionRoleRank(b) ? a : b;
        }

        /// <summary>
        /// Merges permission entries across multiple User Groups by taking the highest privilege
        /// per <c>FeatureAreaKey</c> (<c>None &lt; ReadOnly &lt; FeatureEditor &lt; GlobalEditor</c>).
        /// </summary>
        /// <param name="permissions">All active permissions collected from every User Group assigned to a user.</param>
        /// <returns>Deduplicated dictionary of canonical <c>FeatureAreaKey</c> -&gt; highest <see cref="BcpActionRole"/>.</returns>
        public static Dictionary<string, BcpActionRole> MergePermissions(IEnumerable<(string FeatureAreaKey, BcpActionRole ActionRole)> permissions)
        {
            var merged = new Dictionary<string, BcpActionRole>(StringComparer.OrdinalIgnoreCase);
            foreach (var (rawKey, actionRole) in permissions)
            {
                if (string.IsNullOrWhiteSpace(rawKey) || actionRole == BcpActionRole.None) continue;
                var key = rawKey.Trim();
                if (merged.TryGetValue(key, out var existing))
                {
                    merged[key] = GetHighestActionRole(existing, actionRole);
                }
                else
                {
                    merged[key] = actionRole;
                }
            }
            return merged;
        }
    }
}
