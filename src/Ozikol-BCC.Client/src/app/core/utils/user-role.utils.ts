/**
 * Structured model representing a decomposed and normalized tenant user role.
 */
export interface ParsedUserRole {
  /** Raw role string as received from token or storage. */
  raw: string;
  /** Normalized primary role identifier (e.g., 'Admin', 'Member', 'UserManager', 'IdentityManager'). */
  primaryRole: string;
  /** Normalized operational feature scope (e.g., 'UserManager', 'IdentityManager', 'SystemGovernance'). */
  featureScope?: string;
  /** Operational action permission level ('GlobalEditor', 'FeatureEditor', 'ReadOnly'). */
  actionRole?: string;
}

/**
 * Normalizes a raw role token by trimming whitespace, lowercasing, and removing spaces.
 * 
 * @param role - Raw role string
 * @returns Clean, lowercase string key for exact comparison
 */
export function normalizeRoleKey(role: string): string {
  if (!role || typeof role !== 'string') return '';
  // Extract primary segment if colon-delimited (e.g., 'UserManager:UserManager:FeatureEditor' -> 'UserManager')
  const primaryPart = role.includes(':') ? role.split(':')[0] : role;
  return primaryPart.trim().toLowerCase().replace(/[\s\-_]/g, '');
}

/**
 * Parses any role string (simple or colon-delimited) into a structured ParsedUserRole object.
 * 
 * @param roleStr - Raw role string
 * @returns ParsedUserRole structure
 */
export function parseRoleString(roleStr: string): ParsedUserRole {
  if (!roleStr || typeof roleStr !== 'string') {
    return { raw: '', primaryRole: 'Member' };
  }

  const parts = roleStr.split(':').map(p => p.trim());
  if (parts.length >= 3) {
    return {
      raw: roleStr,
      primaryRole: parts[0],
      featureScope: parts[1],
      actionRole: parts[2]
    };
  }

  return {
    raw: roleStr,
    primaryRole: parts[0]
  };
}

/**
 * Retrieves the user's assigned feature keys stored in localStorage (from BcpUserFeatureRoles).
 */
export function getStoredUserFeatureKeys(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem('bcp_user_feature_keys');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map(k => String(k).trim().toLowerCase()).filter(Boolean);
      }
    }
  } catch { }
  return [];
}

/**
 * Checks whether the user holds explicit feature authority (via user_roles or bcp_user_feature_keys)
 * for a specific modular capability.
 */
export function hasFeatureKeyAccess(featureKey: string, roles?: string[]): boolean {
  const userRoles = roles ?? getStoredUserRoles();
  if (isGlobalAdmin(userRoles) || isGlobalEditor(userRoles)) return true;

  const target = (featureKey || '').trim().toLowerCase().replace(/[\s\-_]/g, '');
  if (!target) return false;

  // Check stored feature keys from BcpUserFeatureRoles
  const keys = getStoredUserFeatureKeys();
  if (keys.some(k => k.replace(/[\s\-_]/g, '') === target)) {
    return true;
  }

  // Also check role strings
  return hasFeatureScope(featureKey, userRoles);
}

/**
 * Checks whether the current user is restricted to specific modular features only.
 */
export function isFeatureRestrictedStaff(roles?: string[]): boolean {
  const userRoles = roles ?? getStoredUserRoles();
  if (isGlobalAdmin(userRoles) || isGlobalEditor(userRoles) || isMemberOnly(userRoles)) {
    return false;
  }
  return getStoredUserFeatureKeys().length > 0 || hasScopedFeatureAssignments(userRoles);
}

/**
 * Completely clears all authenticated user session state, identity claims, roles, and mode preferences
 * from browser storage upon sign-out or session expiration, preventing cross-user session pollution.
 */
export function clearUserSessionStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem('access_token');
    localStorage.removeItem('user_roles');
    localStorage.removeItem('user_id');
    localStorage.removeItem('user_name');
    localStorage.removeItem('user_email');
    localStorage.removeItem('bcp_console_mode');
    localStorage.removeItem('bcp_user_feature_keys');
    sessionStorage.removeItem('bcp_setup_modal_dismissed');
  } catch { }
}

/**
 * Retrieves the current user's assigned roles from local storage or decodes the JWT access token.
 * 
 * @returns Array of role strings assigned to the authenticated user
 */
export function getStoredUserRoles(): string[] {
  if (typeof window === 'undefined') return [];

  const collectedRoles: string[] = [];

  // 1. Check user_roles cache in localStorage
  const rolesJson = localStorage.getItem('user_roles');
  if (rolesJson) {
    try {
      const parsed = JSON.parse(rolesJson);
      if (Array.isArray(parsed)) {
        collectedRoles.push(...parsed.filter((r): r is string => typeof r === 'string' && !!r.trim()));
      }
    } catch {
      // Fallback if not valid JSON
    }
  }

  // 2. Fallback to decoding active JWT access token if user_roles cache is empty
  if (collectedRoles.length === 0) {
    const token = localStorage.getItem('access_token');
    if (token) {
      try {
        const parts = token.split('.');
        if (parts.length === 3) {
          let payloadStr = parts[1];
          switch (payloadStr.length % 4) {
            case 2: payloadStr += '=='; break;
            case 3: payloadStr += '='; break;
          }
          const decoded = JSON.parse(atob(payloadStr.replace(/-/g, '+').replace(/_/g, '/')));
          const roleClaim = decoded['role'] || decoded['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'];
          if (Array.isArray(roleClaim)) {
            collectedRoles.push(...roleClaim);
          } else if (typeof roleClaim === 'string' && roleClaim.trim()) {
            collectedRoles.push(roleClaim);
          }
        }
      } catch {
        // Token decode error
      }
    }
  }

  return Array.from(new Set(collectedRoles));
}

/**
 * Determines whether the user possesses global administrative or global editorial authority across all BCC modules.
 * 
 * @param roles - Optional array of roles to evaluate (defaults to stored roles)
 * @returns True if the user is a SuperAdmin, Admin, or SystemAdministrator
 */
export function isGlobalAdmin(roles?: string[]): boolean {
  const userRoles = roles ?? getStoredUserRoles();
  const normalized = userRoles.map(normalizeRoleKey);
  return normalized.some(r => ['superadmin', 'admin', 'systemadministrator'].includes(r));
}

/**
 * Determines whether the user possesses root Super Administrator authority.
 * 
 * @param roles - Optional array of roles to evaluate (defaults to stored roles)
 * @returns True if the user is a SuperAdmin or SystemAdministrator
 */
export function isSuperAdmin(roles?: string[]): boolean {
  const userRoles = roles ?? getStoredUserRoles();
  const normalized = userRoles.map(normalizeRoleKey);
  return normalized.some(r => ['superadmin', 'systemadministrator'].includes(r));
}

/**
 * Determines whether the user holds the Global Editor operational role across all active workspace modules.
 *
 * @param roles - Optional array of roles to evaluate (defaults to stored roles)
 * @returns True if the user is a Global Editor
 */
export function isGlobalEditor(roles?: string[]): boolean {
  const userRoles = roles ?? getStoredUserRoles();
  const normalized = userRoles.map(normalizeRoleKey);
  return normalized.some(r => ['globaleditor', 'globaledit'].includes(r));
}

/**
 * Determines whether the user has any explicit per-feature scope assignments
 * (e.g., 'FeatureEdit:UserManager', 'ReadOnly:ContentManager', or 'UserManager:UserManager:FeatureEditor').
 *
 * @param roles - Optional array of roles to evaluate (defaults to stored roles)
 * @returns True if at least one colon-scoped feature role claim is present
 */
export function hasScopedFeatureAssignments(roles?: string[]): boolean {
  const userRoles = roles ?? getStoredUserRoles();
  return userRoles.some(r => typeof r === 'string' && r.includes(':'));
}

/**
 * Determines whether the user is a Read-Only Auditor with view-only access.
 *
 * @param roles - Optional array of roles to evaluate (defaults to stored roles)
 * @returns True if the user holds a Read Only role without Global Admin or Global Editor authority
 */
export function isReadOnlyUser(roles?: string[]): boolean {
  const userRoles = roles ?? getStoredUserRoles();
  if (isGlobalAdmin(userRoles) || isGlobalEditor(userRoles)) return false;
  const normalized = userRoles.map(normalizeRoleKey);
  if (normalized.includes('featureeditor') || normalized.includes('featureedit')) return false;
  return normalized.includes('readonly');
}

/**
 * Normalizes a feature scope alias so variations (e.g. 'cms', 'cmsmanager', 'contentmanager')
 * resolve to canonical equivalence groups.
 */
function getEquivalentScopeKeys(targetScope: string): string[] {
  const clean = (targetScope || '').trim().toLowerCase().replace(/[\s\-_]/g, '');
  switch (clean) {
    case 'dashboard':
    case 'consoledashboard':
    case 'corecommand':
      return ['dashboard', 'consoledashboard', 'corecommand'];
    case 'broadcast':
    case 'broadcastcommunications':
    case 'broadcaststudio':
    case 'systembroadcast':
    case 'systembroadcasts':
    case 'bcpmasscommunication':
    case 'masscommunication':
      return ['broadcast', 'broadcastcommunications', 'broadcaststudio', 'systembroadcast', 'systembroadcasts', 'bcpmasscommunication', 'masscommunication'];
    case 'workforceshifts':
    case 'workforcerotascheduling':
    case 'bcpstaffrota':
    case 'staffrota':
    case 'workforce':
      return ['workforceshifts', 'workforcerotascheduling', 'bcpstaffrota', 'staffrota', 'workforce'];
    case 'cms':
    case 'cmsmanager':
    case 'cmsstudiomanager':
    case 'content':
    case 'contentmanager':
    case 'websitecms':
      return ['cms', 'cmsmanager', 'cmsstudiomanager', 'content', 'contentmanager', 'websitecms'];
    case 'usermanager':
    case 'usermanagement':
    case 'users':
      return ['usermanager', 'usermanagement', 'users'];
    case 'identity':
    case 'identitymanager':
    case 'identityaccesscontrol':
    case 'securityaudit':
      return ['identity', 'identitymanager', 'identityaccesscontrol', 'securityaudit'];
    case 'commerce':
    case 'commercemanager':
    case 'store':
    case 'storemanager':
    case 'commercestore':
    case 'bcpstoreecommerce':
      return ['commerce', 'commercemanager', 'store', 'storemanager', 'commercestore', 'bcpstoreecommerce'];
    case 'workspace':
    case 'workstations':
    case 'bcpworkspace':
      return ['workspace', 'workstations', 'bcpworkspace'];
    case 'crm':
    case 'crmmanager':
    case 'peoplecommunity':
    case 'communicationsupport':
    case 'operationsworkflows':
      return ['crm', 'crmmanager', 'peoplecommunity', 'communicationsupport'];
    case 'events':
    case 'eventsmanager':
    case 'eventsticketing':
      return ['events', 'eventsmanager', 'eventsticketing'];
    case 'forms':
    case 'formsmanager':
    case 'formsintelligence':
      return ['forms', 'formsmanager', 'formsintelligence', 'contentmanager', 'cms', 'cmsstudiomanager'];
    case 'billing':
    case 'billingmanager':
    case 'financebanking':
      return ['billing', 'billingmanager', 'financebanking'];
    case 'settings':
    case 'settingsmanager':
    case 'systemsettings':
      return ['settings', 'settingsmanager', 'systemsettings'];
    case 'telemetry':
    case 'telemetrymanager':
    case 'demographicscensus':
      return ['telemetry', 'telemetrymanager', 'demographicscensus'];
    default:
      return [clean];
  }
}

/**
 * Checks whether the user has view or edit permission (`FeatureEdit` or `ReadOnly`) for a specific feature scope.
 * If the user is not SuperAdmin, Admin, or Global Editor, ONLY their assigned feature scopes return true.
 *
 * @param targetScope - Target feature scope (e.g., 'usermanager', 'cms', 'identitymanager', 'storemanager')
 * @param roles - Optional array of roles to evaluate (defaults to stored roles)
 * @returns True if the user is authorized to view/access that feature scope
 */
export function hasFeatureScope(targetScope: string, roles?: string[]): boolean {
  const userRoles = roles ?? getStoredUserRoles();
  if (isSuperAdmin(userRoles)) return true;

  const cleanTarget = (targetScope || '').trim().toLowerCase().replace(/[\s\-_]/g, '');

  // Broadcast requires explicit grant or root SuperAdmin authority
  const isBroadcastCheck = ['broadcast', 'broadcastcommunications', 'broadcaststudio', 'systembroadcast', 'systembroadcasts'].includes(cleanTarget);

  // If unscoped global admin / editor (and not checking strict broadcast), grant standard admin access
  const hasScoped = hasScopedFeatureAssignments(userRoles) || getStoredUserFeatureKeys().length > 0;
  if (!hasScoped && !isBroadcastCheck && (isGlobalAdmin(userRoles) || isGlobalEditor(userRoles))) {
    return true;
  }

  // An unscoped Read-Only Auditor (no specific FeatureAreaKey rows) can view console suites except Settings/Billing/Broadcast
  if (isReadOnlyUser(userRoles) && !hasScoped) {
    return cleanTarget !== 'settings' && cleanTarget !== 'billingsubscriptions' && !isBroadcastCheck;
  }

  const equivalentTargets = getEquivalentScopeKeys(targetScope);

  // If checking a parent paid feature (Store, Workforce, Workspace), having ANY child sub-role under it grants menu/parent access
  const parentSubPrefix =
    equivalentTargets.includes('bcpstoreecommerce') ? 'store.' :
    equivalentTargets.includes('bcpstaffrota') ? 'workforce.' :
    equivalentTargets.includes('bcpworkspace') ? 'workspace.' : null;

  for (const r of userRoles) {
    if (!r || typeof r !== 'string') continue;
    const parts = r.split(':').map(p => p.trim().toLowerCase().replace(/[\s\-_]/g, ''));

    // Format 1: 'FeatureEdit:UserManager' or 'ReadOnly:ContentManager' or 'GlobalEdit:UserManager'
    if (parts.length === 2) {
      const [prefix, scopeKey] = parts;
      if (['featureedit', 'featureeditor', 'readonly', 'globaledit', 'globaleditor'].includes(prefix) &&
        (equivalentTargets.includes(scopeKey) || (parentSubPrefix && scopeKey.startsWith(parentSubPrefix)))) {
        return true;
      }
    }

    // Format 2: 'UserManager:UserManager:FeatureEditor'
    if (parts.length >= 3) {
      const scopeKey = parts[1];
      const actionKey = parts[2];
      if (actionKey !== 'none' && (equivalentTargets.includes(scopeKey) || (parentSubPrefix && scopeKey.startsWith(parentSubPrefix)))) {
        return true;
      }
    }

    // Format 3: Direct manager role (e.g., 'UserManager', 'IdentityManager', 'ContentManager')
    if (parts.length === 1 && equivalentTargets.includes(parts[0])) {
      return true;
    }
  }

  return false;
}

/**
 * Resolves the parent paid feature scope key for a dotted sub-role key
 * (e.g., 'Store.OrdersPos' -> 'bcp-store-ecommerce', 'Workforce.Shifts' -> 'bcp-staff-rota', 'Workspace.Policies' -> 'bcp-workspace').
 */
export function getParentFeatureForSubRole(subRoleKey: string): string | null {
  const lower = (subRoleKey || '').trim().toLowerCase();
  if (lower.startsWith('store.')) return 'bcp-store-ecommerce';
  if (lower.startsWith('workforce.')) return 'bcp-staff-rota';
  if (lower.startsWith('workspace.')) return 'bcp-workspace';
  if (lower.startsWith('broadcast.')) return 'bcp-mass-communication';
  return null;
}

/**
 * Checks whether the user has at least Read-Only access to a specific paid feature sub-role
 * (either directly via that sub-role OR inherited from the parent feature's Full Access grant).
 */
export function hasSubRoleAccess(subRoleKey: string, roles?: string[]): boolean {
  const userRoles = roles ?? getStoredUserRoles();
  if (isSuperAdmin(userRoles)) return true;

  const hasScoped = hasScopedFeatureAssignments(userRoles) || getStoredUserFeatureKeys().length > 0;
  if (!hasScoped && (isGlobalAdmin(userRoles) || isGlobalEditor(userRoles) || isReadOnlyUser(userRoles))) {
    return true;
  }

  // 1. Direct sub-role check (exact key match + legacy Store.OrdersPos compatibility)
  const cleanSub = (subRoleKey || '').trim().toLowerCase().replace(/[\s\-_]/g, '');
  const validSubMatches = new Set<string>([cleanSub]);
  if (cleanSub === 'store.orders' || cleanSub === 'store.pos') {
    validSubMatches.add('store.orderspos');
  }
  for (const r of userRoles) {
    if (!r || typeof r !== 'string') continue;
    const parts = r.split(':').map(p => p.trim().toLowerCase().replace(/[\s\-_]/g, ''));
    if (parts.length === 2 && ['featureedit', 'featureeditor', 'readonly', 'globaledit', 'globaleditor'].includes(parts[0]) && validSubMatches.has(parts[1])) {
      return true;
    }
    if (parts.length >= 3 && parts[2] !== 'none' && validSubMatches.has(parts[1])) {
      return true;
    }
  }

  // 2. Parent Full-Access inheritance check (exact parent keys only — NOT sibling sub-roles)
  const parentCode = getParentFeatureForSubRole(subRoleKey);
  if (parentCode) {
    const parentAliases = getEquivalentScopeKeys(parentCode);
    for (const r of userRoles) {
      if (!r || typeof r !== 'string') continue;
      const parts = r.split(':').map(p => p.trim().toLowerCase().replace(/[\s\-_]/g, ''));
      if (parts.length === 2 && ['featureedit', 'featureeditor', 'readonly', 'globaledit', 'globaleditor'].includes(parts[0]) && parentAliases.includes(parts[1])) {
        return true;
      }
      if (parts.length >= 3 && parts[2] !== 'none' && parentAliases.includes(parts[1])) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Checks whether the user has Feature Editor (mutation) authority for a specific paid feature sub-role
 * (either directly via FeatureEdit on that sub-role OR inherited from FeatureEdit on the parent feature).
 */
export function canEditSubRole(subRoleKey: string, roles?: string[]): boolean {
  const userRoles = roles ?? getStoredUserRoles();
  if (isGlobalAdmin(userRoles) || isGlobalEditor(userRoles)) return true;

  const cleanSub = (subRoleKey || '').trim().toLowerCase().replace(/[\s\-_]/g, '');
  const parentCode = getParentFeatureForSubRole(subRoleKey);
  const parentAliases = parentCode ? getEquivalentScopeKeys(parentCode) : [];
  const validTargets = new Set<string>([cleanSub, ...parentAliases]);
  if (cleanSub === 'store.orders' || cleanSub === 'store.pos') {
    validTargets.add('store.orderspos');
  }

  for (const r of userRoles) {
    if (!r || typeof r !== 'string') continue;
    const parts = r.split(':').map(p => p.trim().toLowerCase().replace(/[\s\-_]/g, ''));
    if (parts.length === 2 && ['featureedit', 'featureeditor', 'globaledit', 'globaleditor'].includes(parts[0]) && validTargets.has(parts[1])) {
      return true;
    }
    if (parts.length >= 3 && ['featureedit', 'featureeditor', 'globaledit', 'globaleditor'].includes(parts[2]) && validTargets.has(parts[1])) {
      return true;
    }
  }

  return false;
}

/**
 * Checks whether the user has mutation/edit authority (`GlobalEdit` or `FeatureEdit`) for a specific feature scope.
 * Returns FALSE if the user only has `ReadOnly` for that scope or has no access to that scope.
 *
 * @param targetScope - Target feature scope (e.g., 'usermanager', 'cms', 'identitymanager', 'storemanager')
 * @param roles - Optional array of roles to evaluate (defaults to stored roles)
 * @returns True ONLY if the user holds GlobalAdmin, GlobalEditor, or FeatureEdit on the target scope
 */
export function canEditFeatureScope(targetScope: string, roles?: string[]): boolean {
  const userRoles = roles ?? getStoredUserRoles();
  if (isGlobalAdmin(userRoles) || isGlobalEditor(userRoles)) return true;

  const equivalentTargets = getEquivalentScopeKeys(targetScope);
  let hasExplicitEdit = false;
  let hasExplicitReadOnly = false;

  for (const r of userRoles) {
    if (!r || typeof r !== 'string') continue;
    const parts = r.split(':').map(p => p.trim().toLowerCase().replace(/[\s\-_]/g, ''));

    // Format 1: 'FeatureEdit:UserManager' vs 'ReadOnly:UserManager'
    if (parts.length === 2) {
      const [prefix, scopeKey] = parts;
      if (equivalentTargets.includes(scopeKey)) {
        if (['featureedit', 'featureeditor', 'globaledit', 'globaleditor'].includes(prefix)) {
          hasExplicitEdit = true;
        } else if (prefix === 'readonly') {
          hasExplicitReadOnly = true;
        }
      }
    }

    // Format 2: 'UserManager:UserManager:FeatureEditor' vs 'UserManager:UserManager:ReadOnly'
    if (parts.length >= 3) {
      const scopeKey = parts[1];
      const actionKey = parts[2];
      if (equivalentTargets.includes(scopeKey)) {
        if (['featureedit', 'featureeditor', 'globaledit', 'globaleditor'].includes(actionKey)) {
          hasExplicitEdit = true;
        } else if (actionKey === 'readonly') {
          hasExplicitReadOnly = true;
        }
      }
    }

    // Format 3: Direct standalone manager role (e.g., 'UserManager', 'IdentityManager') without ReadOnly restriction
    if (parts.length === 1 && equivalentTargets.includes(parts[0]) && !isReadOnlyUser(userRoles)) {
      hasExplicitEdit = true;
    }
  }

  if (hasExplicitEdit) return true;
  if (hasExplicitReadOnly) return false;
  return false;
}

/**
 * Determines whether the authenticated user has console-level access to any BCC management module.
 * Members do not have console access.
 * 
 * @param roles - Optional array of roles to evaluate (defaults to stored roles)
 * @returns True if the user has any admin, editor, read-only auditor, or feature management role
 */
export function canAccessConsole(roles?: string[]): boolean {
  const userRoles = roles ?? getStoredUserRoles();
  if (userRoles.length === 0) return false;
  if (isGlobalAdmin(userRoles)) return true;

  const normalized = userRoles.map(normalizeRoleKey);

  // A pure member account NEVER accesses the admin console
  if (normalized.length === 1 && normalized[0] === 'member') {
    return false;
  }
  if (normalized.every(r => r === 'member')) {
    return false;
  }

  const assignedKeys = getStoredUserFeatureKeys();
  if (assignedKeys.length > 0) return true;

  return normalized.some(r => [
    'superadmin',
    'admin',
    'systemadministrator',
    'usermanager',
    'identitymanager',
    'cmsstudiomanager',
    'cmsmanager',
    'contentmanager',
    'commercemanager',
    'globaleditor',
    'globaledit',
    'featureeditor',
    'featureedit',
    'readonly'
  ].includes(r));
}

/**
 * Checks whether the user is exclusively a Member without administrative or feature manager roles.
 * 
 * @param roles - Optional array of roles to evaluate (defaults to stored roles)
 * @returns True if the user only possesses Member authority
 */
export function isMemberOnly(roles?: string[]): boolean {
  const userRoles = roles ?? getStoredUserRoles();
  if (userRoles.length === 0) return true;
  return !canAccessConsole(userRoles);
}

/**
 * Checks whether the user possesses a specific role by name or normalized key.
 * 
 * @param targetRole - Role name to test (e.g., 'UserManager', 'IdentityManager', 'Admin', 'Member')
 * @param roles - Optional array of roles to evaluate (defaults to stored roles)
 * @returns True if the user has the specified role
 */
export function hasUserRole(targetRole: string, roles?: string[]): boolean {
  const userRoles = roles ?? getStoredUserRoles();
  if (isGlobalAdmin(userRoles)) return true;

  const targetKey = normalizeRoleKey(targetRole);
  const normalized = userRoles.map(normalizeRoleKey);
  return normalized.includes(targetKey);
}

/**
 * Resolves the canonical feature scope key associated with a console route URL.
 *
 * @param cleanUrl - Lowercase route path without query string
 * @returns Canonical feature scope key (or null if not a feature-scoped console route)
 */
export function resolveFeatureScopeFromUrl(cleanUrl: string): string | null {
  if (!cleanUrl) return null;
  if (cleanUrl.startsWith('/dashboard/console') || cleanUrl === '/dashboard/console' || cleanUrl === '/admin/dashboard') return 'dashboard';
  if (cleanUrl.startsWith('/broadcast/logs')) return 'Broadcast.Logs';
  if (cleanUrl.startsWith('/broadcast') || cleanUrl.startsWith('/admin/broadcast')) return 'Broadcast.Studio';
  if (!cleanUrl.startsWith('/workforce/workspace') &&
      !cleanUrl.startsWith('/workforce/onboarding') &&
      !cleanUrl.startsWith('/workforce/my-shifts') &&
      (cleanUrl.startsWith('/workforce/console') || cleanUrl.startsWith('/admin/workforce') || cleanUrl.startsWith('/admin/shifts') || cleanUrl === '/workforce' || cleanUrl === '/workforce/')) {
    return 'workforceshifts';
  }
  if (cleanUrl.startsWith('/settings') || cleanUrl.startsWith('/admin/settings')) return 'settingsmanager';
  if (cleanUrl.startsWith('/billing') || cleanUrl.startsWith('/admin/billing')) return 'billingmanager';
  if (cleanUrl.startsWith('/identity/console') || cleanUrl.startsWith('/admin/identity')) return 'identitymanager';
  if (cleanUrl.startsWith('/content/console/forms') || cleanUrl.startsWith('/admin/forms')) return 'formsmanager';
  if (cleanUrl.startsWith('/content/console') || cleanUrl.startsWith('/admin/cms')) return 'contentmanager';
  if (cleanUrl.startsWith('/users/console') || cleanUrl.startsWith('/admin/users')) return 'usermanager';
  if (cleanUrl.startsWith('/store/console/orders') || cleanUrl.startsWith('/products/console/orders')) return 'Store.OrdersPos';
  if (cleanUrl.startsWith('/store/console/products') || cleanUrl.startsWith('/store/console/categories') || cleanUrl.startsWith('/products/console') || cleanUrl.startsWith('/admin/products')) return 'Store.Catalog';
  if (cleanUrl.startsWith('/store/console/coupons')) return 'Store.Coupons';
  if (cleanUrl.startsWith('/store/console/customers')) return 'Store.Customers';
  if (cleanUrl.startsWith('/store/console/transactions')) return 'Store.Transactions';
  if (cleanUrl.startsWith('/store/console/settings')) return 'Store.Settings';
  if (cleanUrl.startsWith('/store/console')) return 'Store.Dashboard';
  if (cleanUrl.startsWith('/workspace/stations') || cleanUrl.startsWith('/admin/workspace')) return 'bcp-workspace';
  if (cleanUrl.startsWith('/groups/console') || cleanUrl.startsWith('/admin/groups') || cleanUrl.startsWith('/admin/alumni') || cleanUrl.startsWith('/admin/messenger')) return 'crmmanager';
  if (cleanUrl.startsWith('/committees/console') || cleanUrl.startsWith('/admin/committees')) return 'bcp-committees';
  return null;
}

/**
 * Evaluates whether a user with the provided roles is authorized to access a given route.
 * Enforces:
 * 1. Non-Admin / Non-SuperAdmin users can ONLY access routes belonging to their assigned feature roles.
 * 2. Create / Edit / Delete routes are blocked unless the user has `GlobalEdit` or `FeatureEdit` on that feature (blocked for `ReadOnly`).
 * 
 * @param requiredRoles - Optional list of authorized role names defined in route data
 * @param targetUrl - The target route URL to evaluate
 * @param roles - Optional array of user roles (defaults to stored roles)
 * @returns True if access is permitted; false if access should be denied
 */
export function canAccessRoute(requiredRoles?: string[], targetUrl?: string, roles?: string[]): boolean {
  const userRoles = roles ?? getStoredUserRoles();
  const cleanUrl = targetUrl ? targetUrl.toLowerCase().split('?')[0] : '';

  // Detect whether the target route is a mutation (Create / Edit / Delete) screen
  const isMutationRoute = cleanUrl.endsWith('/create')
    || cleanUrl.includes('/create/')
    || cleanUrl.endsWith('/edit')
    || cleanUrl.includes('/edit/')
    || cleanUrl.endsWith('/delete')
    || cleanUrl.includes('/delete/')
    || cleanUrl.endsWith('/new');

  const routeScope = resolveFeatureScopeFromUrl(cleanUrl);

  // SuperAdmin and Admin have full access to all routes
  if (isGlobalAdmin(userRoles)) {
    return true;
  }

  // Allow CMS Studio Manager to access Brand & Settings and Link Domain under Website & CMS
  if ((cleanUrl === '/settings/console' || cleanUrl.startsWith('/settings/console/custom-domain') || cleanUrl === '/admin/settings') &&
    hasFeatureScope('cmsstudiomanager', userRoles)) {
    return true;
  }

  // Settings & Billing require administrative authority or explicit assigned feature scope
  if (routeScope === 'settingsmanager' && !hasFeatureScope('settings', userRoles) && !hasFeatureScope('settingsmanager', userRoles)) {
    return false;
  }
  if (routeScope === 'billingmanager' && !hasFeatureScope('billingmanager', userRoles)) {
    return false;
  }

  // Global Editor can view and edit all non-Settings/non-Billing console features
  if (isGlobalEditor(userRoles)) {
    return true;
  }

  // Rule 2: Any Create / Edit / Delete route requires GlobalEdit or FeatureEdit on that feature (ReadOnly is blocked)
  if (isMutationRoute) {
    if (isReadOnlyUser(userRoles) && !hasScopedFeatureAssignments(userRoles)) {
      return false;
    }
    if (routeScope && !canEditFeatureScope(routeScope, userRoles)) {
      return false;
    }
  }

  // Unscoped Read-Only Auditor can view (GET) console routes (mutations already blocked above)
  if (isReadOnlyUser(userRoles) && !hasScopedFeatureAssignments(userRoles)) {
    return true;
  }

  const normalizedUserRoles = userRoles.map(normalizeRoleKey);
  const isMember = isMemberOnly(userRoles);

  // 1. Console Isolation: Members cannot access any console or admin routes
  const isConsoleRoute = cleanUrl.includes('/console')
    || cleanUrl.startsWith('/admin')
    || cleanUrl.startsWith('/content')
    || cleanUrl.startsWith('/products')
    || cleanUrl.startsWith('/billing')
    || cleanUrl.startsWith('/settings')
    || cleanUrl.startsWith('/identity')
    || cleanUrl.startsWith('/groups/console')
    || cleanUrl.startsWith('/dashboard/mxmails')
    || cleanUrl.startsWith('/dashboard/mxsms')
    || cleanUrl === '/dashboard/console';

  if (isConsoleRoute && isMember) {
    return false;
  }

  // 2. Rule 1: Non-Admin / Non-SuperAdmin users can ONLY access routes for their assigned feature scope
  if (routeScope) {
    const hasSub = routeScope.includes('.') ? hasSubRoleAccess(routeScope, userRoles) : false;
    // Self-service account route under /identity/console/account is allowed for any console user
    if (!cleanUrl.startsWith('/identity/console/account') && !hasSub && !hasFeatureScope(routeScope, userRoles) && !hasFeatureKeyAccess(routeScope, userRoles)) {
      return false;
    }
  }

  // 3. Specific Route Role Requirement from app.routes.ts
  if (requiredRoles && requiredRoles.length > 0) {
    const normalizedRequired = requiredRoles.map(normalizeRoleKey);
    const hasDirectRole = normalizedUserRoles.some(r =>
      normalizedRequired.includes(r) && !['featureeditor', 'featureedit', 'readonly'].includes(r)
    );
    const hasScopedMatch = routeScope
      ? (isMutationRoute ? canEditFeatureScope(routeScope, userRoles) : hasFeatureScope(routeScope, userRoles))
      : requiredRoles.some(req => isMutationRoute ? canEditFeatureScope(req, userRoles) : hasFeatureScope(req, userRoles));

    if (!hasDirectRole && !hasScopedMatch) {
      return false;
    }
  }

  return true;
}

/**
 * Returns a human-friendly display label representing the user's primary active role.
 * 
 * @param roles - Optional array of roles to evaluate (defaults to stored roles)
 * @returns Professional role title (e.g., 'Administrator', 'User Manager', 'Identity Manager', 'Member')
 */
export function getUserPrimaryRoleName(roles?: string[]): string {
  const userRoles = roles ?? getStoredUserRoles();
  if (userRoles.length === 0) return 'Member';

  const normalized = userRoles.map(normalizeRoleKey);

  if (normalized.some(r => r === 'superadmin' || r === 'systemadministrator')) return 'Super Administrator';
  if (normalized.includes('admin')) return 'Administrator';
  if (normalized.includes('identitymanager')) return 'Identity Manager';
  if (normalized.includes('usermanager')) return 'User Manager';
  if (normalized.includes('cmsstudiomanager')) return 'CMS Studio Manager';
  if (normalized.includes('cmsmanager') || normalized.includes('contentmanager')) return 'CMS Manager';
  if (normalized.includes('commercemanager')) return 'Commerce Manager';
  if (normalized.includes('globaleditor') || normalized.includes('globaledit')) return 'Global Editor';
  if (normalized.includes('featureeditor') || normalized.includes('featureedit')) return 'Feature Editor';
  if (normalized.includes('readonly')) return 'Read Only Auditor';

  return 'Member';
}

/**
 * Computes the optimal post-login or return dashboard URL tailored to the user's authority scope.
 * If Central Command / Dashboard Console is enabled, returns '/dashboard/console'.
 * If Central Command is disabled (or not assigned), dynamically lands on the first enabled
 * feature system dashboard (e.g. User Management, CMS Studio, Workforce & Shifts, Identity, etc.).
 * Standard self-service members land on '/dashboard/workspace'.
 * 
 * @param roles - Optional array of roles to evaluate (defaults to stored roles)
 * @returns Appropriate dashboard route path
 */
export function getReturnUrlForRole(roles?: string[]): string {
  const userRoles = roles ?? getStoredUserRoles();

  if (isMemberOnly(userRoles)) {
    return '/dashboard/workspace';
  }

  // 1. If Central Command / Executive Dashboard is accessible, use it
  const hasScoped = hasScopedFeatureAssignments(userRoles) || getStoredUserFeatureKeys().length > 0;
  const canAccessCentralCommand = isSuperAdmin(userRoles) || (!hasScoped && isGlobalAdmin(userRoles)) || hasFeatureScope('dashboard', userRoles);

  if (canAccessCentralCommand) {
    return '/dashboard/console';
  }

  // 2. Central Command is disabled: dynamically resolve the first enabled feature system dashboard
  if (hasFeatureScope('usermanager', userRoles)) {
    return '/users/console/dashboard';
  }

  if (hasFeatureScope('contentmanager', userRoles) || hasFeatureScope('cms', userRoles)) {
    return '/content/console';
  }

  if (hasFeatureScope('workforceshifts', userRoles) || hasFeatureScope('bcp-staff-rota', userRoles)) {
    return '/workforce/console';
  }

  if (hasFeatureScope('identitymanager', userRoles) || hasFeatureScope('identity', userRoles)) {
    return '/identity/console/dashboard';
  }

  if (hasFeatureScope('broadcast', userRoles) || hasFeatureScope('bcp-mass-communication', userRoles)) {
    return '/broadcast/studio';
  }

  if (hasFeatureScope('billingmanager', userRoles) || hasFeatureScope('billing', userRoles)) {
    return '/billing/console';
  }

  if (hasFeatureScope('eventsmanager', userRoles)) {
    return '/events/console';
  }

  if (hasFeatureScope('storemanager', userRoles)) {
    return '/store/console';
  }

  if (hasFeatureScope('settingsmanager', userRoles) || hasFeatureScope('settings', userRoles)) {
    return '/settings/console';
  }

  // Fallback for global admin without scoped feature overrides
  if (isGlobalAdmin(userRoles) || isGlobalEditor(userRoles)) {
    return '/dashboard/console';
  }

  return '/dashboard/workspace';
}
