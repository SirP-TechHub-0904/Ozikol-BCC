/**
 * Utility for formatting raw or legacy security/activity audit log descriptions
 * into clean, human-readable summaries free of raw JSON blobs, URLs, or internal column names.
 */

const PROPERTY_LABELS: Record<string, string> = {
  DateOfBirth: 'Date of Birth',
  AvatarUrl: 'Profile Photo',
  ProfilePictureUrl: 'Profile Photo',
  PhotoUrl: 'Photo',
  LogoUrl: 'Brand Logo',
  ImageUrl: 'Image',
  CustomAttributesJson: 'Profile Details',
  CustomQuestionsJson: 'Onboarding Questions',
  EmergencyCategoriesJson: 'Emergency Categories',
  MetadataJson: 'Additional Details',
  FirstName: 'First Name',
  LastName: 'Last Name',
  FullName: 'Full Name',
  PhoneNumber: 'Phone Number',
  EmailConfirmed: 'Email Verification',
  LockoutEnabled: 'Account Lockout',
  TwoFactorEnabled: 'Two-Factor Authentication',
  HtmlTemplate: 'Template Layout',
  CssCode: 'Custom Styles',
  HourlyRate: 'Hourly Pay Rate',
  StartsAtUtc: 'Shift Start Time',
  EndsAtUtc: 'Shift End Time',
  JobRoleTitle: 'Job Role',
  IsActive: 'Active Status'
};

/**
 * Converts a PascalCase or snake_case property name into a clean human-readable label.
 *
 * @param propName Raw property name from an audit record.
 * @returns Human-readable field label.
 */
function toFriendlyFieldLabel(propName: string): string {
  if (!propName) return 'Field';
  if (PROPERTY_LABELS[propName]) return PROPERTY_LABELS[propName];
  // Remove trailing Json/Url/Utc technical suffixes
  const cleaned = propName.replace(/(?:Json|Utc)$/i, '');
  return cleaned
    .replace(/_/g, ' ')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Formats an individual value token (handling nulls, dates, and long URLs).
 *
 * @param raw Raw value string from an audit diff.
 * @returns Clean human-readable value string.
 */
function formatValueToken(raw: string): string {
  const val = raw.trim();
  if (!val || val.toLowerCase() === 'null' || val.toLowerCase() === 'undefined') {
    return 'Not set';
  }
  // Format midnight timestamps like "11/30/2026 00:00:00" or ISO dates cleanly
  const midnightMatch = val.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+00:00:00$/);
  if (midnightMatch) {
    const dt = new Date(Number(midnightMatch[3]), Number(midnightMatch[1]) - 1, Number(midnightMatch[2]));
    if (!isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    }
  }
  const isoDateMatch = val.match(/^(\d{4})-(\d{2})-(\d{2})(?:T00:00:00.*)?$/);
  if (isoDateMatch) {
    const dt = new Date(Number(isoDateMatch[1]), Number(isoDateMatch[2]) - 1, Number(isoDateMatch[3]));
    if (!isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    }
  }
  return val;
}

/**
 * Transforms a single raw property diff segment (e.g. `DateOfBirth: 'null' ➔ '11/30/2026 00:00:00'`)
 * into a concise, human-friendly phrase.
 *
 * @param propName Raw property name.
 * @param oldVal Previous raw value.
 * @param newVal Updated raw value.
 * @returns Friendly human-readable summary phrase.
 */
function formatPropertyDiff(propName: string, oldVal: string, newVal: string): string {
  const lowerProp = propName.toLowerCase();

  // 1. CustomAttributesJson: distinguish push notification preferences from profile/custom fields
  if (lowerProp === 'customattributesjson') {
    const combined = `${oldVal} ${newVal}`.toLowerCase();
    if (combined.includes('push_enabled') || combined.includes('push_updated_at') || combined.includes('push_subscription')) {
      return 'Push notification preferences updated';
    }
    return 'Profile details & custom fields updated';
  }

  // 2. Any other JSON or code blob property
  if (lowerProp.endsWith('json') || lowerProp === 'htmltemplate' || lowerProp === 'csscode' || lowerProp === 'rawhtml' || lowerProp === 'htmlbody') {
    return `${toFriendlyFieldLabel(propName)} updated`;
  }

  // 3. Avatar / Photo / Image URLs — never show raw Cloudinary/S3 URLs
  if (lowerProp.includes('avatar') || lowerProp.includes('photo') || lowerProp.includes('imageurl') || lowerProp.includes('logourl')) {
    const label = toFriendlyFieldLabel(propName);
    const isRemoved = !newVal || newVal.toLowerCase() === 'null';
    return isRemoved ? `${label} removed` : `${label} updated`;
  }

  // 4. Standard field changes
  const label = toFriendlyFieldLabel(propName);
  const formattedOld = formatValueToken(oldVal);
  const formattedNew = formatValueToken(newVal);

  if (formattedOld === 'Not set' && formattedNew !== 'Not set') {
    return `${label} set to ${formattedNew}`;
  }
  if (formattedNew === 'Not set' && formattedOld !== 'Not set') {
    return `${label} cleared`;
  }
  return `${label} changed from ${formattedOld} to ${formattedNew}`;
}

/**
 * Transforms raw/legacy audit log descriptions into clean, human-friendly operational summaries.
 *
 * @param details Raw description text stored in the audit log.
 * @param action Optional action type for fallback context.
 * @returns Clean human-readable summary string.
 */
export function formatFriendlyAuditDetails(details?: string, action?: string): string {
  if (!details) return action || '';
  let text = details.trim();

  // Strip internal timestamp & row-version noise
  text = text.replace(/(?:,\s*)?(?:UpdatedAtUtc|LastUpdatedUtc|UpdatedUtc|ModifiedAt|CreatedAt|CreatedUtc|RowVersion):\s*'[^']*'\s*(?:➔|→|->)\s*'[^']*'/gi, '');

  // Match structured EF Core diff pattern: "Updated <Entity> '<Identifier>': [<diffs>]"
  const updatedMatch = text.match(/^Updated\s+([^']+?)\s+'([^']+)':\s*\[(.*)\]$/s);
  if (updatedMatch) {
    const rawEntity = updatedMatch[1].trim()
      .replace(/SiteCodeInjectionTag/g, 'Custom Code & Styles')
      .replace(/TenantInstalledTemplate/g, 'Section Template');
    const identifier = updatedMatch[2].trim();
    const diffBody = updatedMatch[3].trim();

    const friendlyChanges: string[] = [];
    // Parse all `PropName: 'old' ➔ 'new'` segments (handles commas inside JSON safely)
    const diffRegex = /([A-Za-z0-9_]+):\s*'([^']*)'\s*(?:➔|→|->)\s*'([^']*)'/g;
    let m: RegExpExecArray | null;
    while ((m = diffRegex.exec(diffBody)) !== null) {
      const phrase = formatPropertyDiff(m[1], m[2], m[3]);
      if (phrase && !friendlyChanges.includes(phrase)) {
        friendlyChanges.push(phrase);
      }
    }

    // Also catch already-shortened blob notes like "HtmlTemplate updated"
    if (friendlyChanges.length === 0 && diffBody) {
      const simpleParts = diffBody.split(',').map(p => p.trim()).filter(Boolean);
      for (const part of simpleParts) {
        const upd = part.match(/^([A-Za-z0-9_]+)\s+updated$/i);
        if (upd) {
          friendlyChanges.push(`${toFriendlyFieldLabel(upd[1])} updated`);
        } else if (!part.includes('{') && !part.includes('}')) {
          friendlyChanges.push(part);
        }
      }
    }

    const subject = rawEntity.toLowerCase() === 'user profile'
      ? `Updated ${identifier}'s profile`
      : `Updated ${rawEntity} (${identifier})`;

    return friendlyChanges.length > 0
      ? `${subject} — ${friendlyChanges.join('; ')}`
      : subject;
  }

  // Fallback cleanup for any remaining raw entity names or arrows
  text = text
    .replace(/SiteCodeInjectionTag/g, 'Custom Code & Styles')
    .replace(/TenantInstalledTemplate/g, 'Section Template')
    .replace(/\[,\s*/g, '[')
    .replace(/\[\]/g, '')
    .replace(/\[:\s*\]/g, '')
    .trim();

  if (text.endsWith(':')) {
    text = text.slice(0, -1).trim();
  }

  return text;
}
