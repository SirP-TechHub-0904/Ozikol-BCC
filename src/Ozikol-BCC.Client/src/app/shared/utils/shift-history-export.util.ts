/**
 * Shared Shift History & Timesheets utility:
 * - Current Week (7 days, Mon–Sun) and preset date-range calculations
 * - Persistent page-size preference (15, 25, 50, 100, All) in localStorage
 * - Branded PDF (print-ready), Excel (.xls), and Word (.doc) export generators with totals row
 */

export interface ShiftHistoryItem {
  shiftId: string;
  shiftCode: string;
  assignmentId?: string;
  attendanceId?: string;
  userId: string;
  staffFullName: string;
  staffMemberId?: string;
  clientSiteId: string;
  siteName: string;
  jobRoleTitle: string;
  startsAtUtc: string;
  endsAtUtc: string;
  plannedDurationHours: number;
  shiftStatus: string;
  isClockedIn: boolean;
  isClockedOut: boolean;
  clockInUtc?: string;
  clockOutUtc?: string;
  clockInMethod?: string;
  clockOutMethod?: string;
  isClockInGeofenceVerified: boolean;
  clockInDistanceMeters?: number;
  workedHours: number;
  extraMinutes: number;
  extraMinutesHours: number;
  extraMinutesNote?: string;
  extraMinutesStatus?: string;
  totalWorkedHours: number;
  approvedHours?: number | null;
  effectivePayableHours: number;
  isHoursAdjusted: boolean;
  approvalStatus: 'Pending' | 'Approved' | 'Denied' | string;
  supervisorApproved: boolean;
  supervisorApprovedBy?: string;
  supervisorApprovedAtUtc?: string;
  supervisorNotes?: string;
  reportContent?: string;
  reportSubmissionUtc?: string;
  hourlyPayRate: number;
  fineAttached: boolean;
  fineAmount: number;
  fineReason?: string;
  grossAmount: number;
  netAmount: number;
}

export type PageSizeOption = 15 | 25 | 50 | 100 | 'all';
export const PAGE_SIZE_OPTIONS: PageSizeOption[] = [15, 25, 50, 100, 'all'];

/**
 * Loads the user's last selected row count preference (15, 25, 50, 100, or 'all') from localStorage.
 */
export function loadSavedPageSize(storageKey: string, fallback: PageSizeOption = 15): PageSizeOption {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return fallback;
    if (raw === 'all') return 'all';
    const num = Number(raw);
    if (num === 15 || num === 25 || num === 50 || num === 100) return num;
  } catch { /* ignore storage errors */ }
  return fallback;
}

/**
 * Persists the user's selected row count preference in localStorage.
 */
export function savePageSize(storageKey: string, size: PageSizeOption): void {
  try {
    localStorage.setItem(storageKey, String(size));
  } catch { /* ignore storage errors */ }
}

/**
 * Formats a Date object as YYYY-MM-DD in local time for HTML <input type="date"> bindings.
 */
export function toLocalDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Returns a date range { from, to } (YYYY-MM-DD) for standard presets.
 * Default 'this_week' spans Monday through Sunday (7 days).
 */
export function getPresetDateRange(preset: 'this_week' | 'last_7_days' | 'this_month' | 'last_30_days' | 'all'): { from: string; to: string } {
  const now = new Date();
  if (preset === 'all') {
    return { from: '', to: '' };
  }
  if (preset === 'this_week') {
    const dayOfWeek = now.getDay(); // 0=Sun..6=Sat
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMon);
    const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    return { from: toLocalDateInput(monday), to: toLocalDateInput(sunday) };
  }
  if (preset === 'last_7_days') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    return { from: toLocalDateInput(start), to: toLocalDateInput(now) };
  }
  if (preset === 'this_month') {
    const first = new Date(now.getFullYear(), now.getMonth(), 1);
    const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return { from: toLocalDateInput(first), to: toLocalDateInput(last) };
  }
  // last_30_days
  const start30 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
  return { from: toLocalDateInput(start30), to: toLocalDateInput(now) };
}

/**
 * Converts local YYYY-MM-DD From/To inputs into full UTC ISO boundaries for API queries.
 */
export function toUtcRangeBounds(fromDate: string, toDate: string): { from?: string; to?: string } {
  const result: { from?: string; to?: string } = {};
  if (fromDate) {
    const d = new Date(`${fromDate}T00:00:00`);
    if (!isNaN(d.getTime())) result.from = d.toISOString();
  }
  if (toDate) {
    const d = new Date(`${toDate}T23:59:59.999`);
    if (!isNaN(d.getTime())) result.to = d.toISOString();
  }
  return result;
}

/**
 * Computes summary totals for a list of shift history rows.
 */
export function computeShiftHistoryTotals(rows: ShiftHistoryItem[]) {
  let workedHours = 0;
  let extraMinutes = 0;
  let totalWorkedHours = 0;
  let effectivePayableHours = 0;
  let totalFines = 0;
  let totalAmount = 0;
  let approvedCount = 0;
  let pendingCount = 0;
  let deniedCount = 0;

  for (const r of rows) {
    workedHours += Number(r.workedHours || 0);
    extraMinutes += Number(r.extraMinutes || 0);
    totalWorkedHours += Number(r.totalWorkedHours || 0);
    effectivePayableHours += Number(r.effectivePayableHours || 0);
    totalFines += Number(r.fineAttached ? (r.fineAmount || 0) : 0);
    totalAmount += Number(r.netAmount || 0);
    if (r.approvalStatus === 'Approved') approvedCount++;
    else if (r.approvalStatus === 'Denied') deniedCount++;
    else pendingCount++;
  }

  return {
    count: rows.length,
    workedHours: Math.round(workedHours * 100) / 100,
    extraMinutes,
    totalWorkedHours: Math.round(totalWorkedHours * 100) / 100,
    effectivePayableHours: Math.round(effectivePayableHours * 100) / 100,
    totalFines: Math.round(totalFines * 100) / 100,
    totalAmount: Math.round(totalAmount * 100) / 100,
    approvedCount,
    pendingCount,
    deniedCount
  };
}

function escapeHtml(val: any): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString([], { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
}

function fmtTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? '—' : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function buildExportHtml(options: {
  companyName?: string;
  staffName?: string;
  title: string;
  subtitle: string;
  staffAliasSingular: string;
  currencySymbol: string;
  includeStaffColumn: boolean;
  rows: ShiftHistoryItem[];
}): string {
  const { companyName, staffName, title, subtitle, staffAliasSingular, currencySymbol, includeStaffColumn, rows } = options;
  const totals = computeShiftHistoryTotals(rows);
  const orgName = (companyName || '').trim();
  const docTitle = orgName ? `${orgName} — ${title}` : title;

  const bodyRows = rows.map((r, idx) => {
    const clockOutLabel = r.clockOutMethod === 'SystemAutoClose'
      ? `Missed (Auto-closed ${fmtTime(r.clockOutUtc)})`
      : (r.clockOutUtc ? fmtTime(r.clockOutUtc) : '—');
    const extraLabel = r.extraMinutes > 0 ? `+${r.extraMinutes}m` : '—';
    const approvedCell = r.isHoursAdjusted
      ? `<span style="text-decoration:line-through;color:#94a3b8;">${r.totalWorkedHours.toFixed(2)}h</span> <strong>${r.effectivePayableHours.toFixed(2)}h</strong>`
      : `<strong>${r.effectivePayableHours.toFixed(2)}h</strong>`;

    return `
      <tr>
        <td>${idx + 1}</td>
        ${includeStaffColumn ? `<td><strong>${escapeHtml(r.staffFullName)}</strong>${r.staffMemberId ? `<br/><small style="color:#64748b;">${escapeHtml(r.staffMemberId)}</small>` : ''}</td>` : ''}
        <td><strong>${escapeHtml(r.siteName)}</strong><br/><small style="color:#64748b;">${escapeHtml(r.shiftCode)} &bull; ${escapeHtml(r.jobRoleTitle)}</small></td>
        <td>${escapeHtml(fmtDate(r.startsAtUtc))}</td>
        <td>${escapeHtml(fmtTime(r.clockInUtc))} &ndash; ${escapeHtml(clockOutLabel)}</td>
        <td style="text-align:right;">${r.workedHours.toFixed(2)}h</td>
        <td style="text-align:right;">${extraLabel}</td>
        <td style="text-align:right;">${r.totalWorkedHours.toFixed(2)}h</td>
        <td style="text-align:right;">${approvedCell}</td>
        <td>${escapeHtml(r.approvalStatus)}</td>
        <td style="text-align:right;">${escapeHtml(currencySymbol)}${r.fineAmount.toFixed(2)}</td>
        <td style="text-align:right;"><strong>${escapeHtml(currencySymbol)}${r.netAmount.toFixed(2)}</strong></td>
      </tr>`;
  }).join('');

  const extraTotalLabel = totals.extraMinutes > 0
    ? (totals.extraMinutes >= 60 ? `+${Math.floor(totals.extraMinutes / 60)}h ${totals.extraMinutes % 60}m` : `+${totals.extraMinutes}m`)
    : '0m';

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8" />
      <title>${escapeHtml(docTitle)}</title>
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 24px; font-size: 12px; }
        .report-header { border-bottom: 3px solid #0050e5; padding-bottom: 12px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
        .org-name { font-size: 13px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #0050e5; margin: 0 0 4px; }
        h1 { margin: 0 0 4px; color: #0f172a; font-size: 21px; font-weight: 800; }
        .staff-line { font-size: 13px; font-weight: 700; color: #334155; margin: 2px 0 4px; }
        .sub { color: #64748b; margin: 0; font-size: 11.5px; }
        .meta-right { text-align: right; font-size: 11px; color: #64748b; white-space: nowrap; }
        .meta-right strong { color: #0f172a; display: block; font-size: 12px; margin-bottom: 2px; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; }
        th, td { border: 1px solid #cbd5e1; padding: 7px 8px; text-align: left; vertical-align: top; }
        th { background: #f1f5f9; font-weight: 700; font-size: 11px; text-transform: uppercase; color: #334155; }
        tfoot td { background: #eff6ff; font-weight: 700; border-top: 2px solid #0050e5; }
        @media print { body { margin: 10px; } }
      </style>
    </head>
    <body>
      <div class="report-header">
        <div>
          ${orgName ? `<div class="org-name">${escapeHtml(orgName)}</div>` : ''}
          <h1>${escapeHtml(title)}</h1>
          ${staffName ? `<div class="staff-line">${escapeHtml(staffAliasSingular)}: ${escapeHtml(staffName)}</div>` : ''}
          <div class="sub">${escapeHtml(subtitle)}</div>
        </div>
        <div class="meta-right">
          <strong>Official Shift &amp; Payroll Report</strong>
          <span>Generated: ${escapeHtml(new Date().toLocaleString())}</span>
        </div>
      </div>
      <table>
        <thead>
          <tr>
            <th>#</th>
            ${includeStaffColumn ? `<th>${escapeHtml(staffAliasSingular)}</th>` : ''}
            <th>Work Location / Post</th>
            <th>Duty Date</th>
            <th>Clock-In / Out</th>
            <th style="text-align:right;">Worked</th>
            <th style="text-align:right;">Extra</th>
            <th style="text-align:right;">Total</th>
            <th style="text-align:right;">Approved Hrs</th>
            <th>Admin Status</th>
            <th style="text-align:right;">Fines</th>
            <th style="text-align:right;">Amount</th>
          </tr>
        </thead>
        <tbody>${bodyRows}</tbody>
        <tfoot>
          <tr>
            <td colspan="${includeStaffColumn ? 5 : 4}">TOTALS (${totals.count} Shift(s) &bull; ${totals.approvedCount} Approved, ${totals.pendingCount} Pending, ${totals.deniedCount} Denied)</td>
            <td style="text-align:right;">${totals.workedHours.toFixed(2)}h</td>
            <td style="text-align:right;">${extraTotalLabel}</td>
            <td style="text-align:right;">${totals.totalWorkedHours.toFixed(2)}h</td>
            <td style="text-align:right;">${totals.effectivePayableHours.toFixed(2)}h</td>
            <td></td>
            <td style="text-align:right;">${escapeHtml(currencySymbol)}${totals.totalFines.toFixed(2)}</td>
            <td style="text-align:right;">${escapeHtml(currencySymbol)}${totals.totalAmount.toFixed(2)}</td>
          </tr>
        </tfoot>
      </table>
    </body>
    </html>`;
}

/**
 * Exports shift history rows to PDF via a clean print-to-PDF window.
 */
export function exportShiftHistoryToPdf(options: {
  companyName?: string;
  staffName?: string;
  title: string;
  subtitle: string;
  staffAliasSingular: string;
  currencySymbol: string;
  includeStaffColumn: boolean;
  rows: ShiftHistoryItem[];
}): void {
  const html = buildExportHtml(options);
  const win = window.open('', '_blank', 'width=1100,height=780');
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 300);
}

/**
 * Exports shift history rows to an Excel-compatible .xls spreadsheet with totals row.
 */
export function exportShiftHistoryToExcel(options: {
  filename: string;
  companyName?: string;
  staffName?: string;
  title: string;
  subtitle: string;
  staffAliasSingular: string;
  currencySymbol: string;
  includeStaffColumn: boolean;
  rows: ShiftHistoryItem[];
}): void {
  const html = buildExportHtml(options);
  const blob = new Blob(['\ufeff', html], { type: 'application/vnd.ms-excel;charset=utf-8' });
  triggerBlobDownload(blob, `${options.filename}.xls`);
}

/**
 * Exports shift history rows to a Word-compatible .doc document with totals row.
 */
export function exportShiftHistoryToWord(options: {
  filename: string;
  companyName?: string;
  staffName?: string;
  title: string;
  subtitle: string;
  staffAliasSingular: string;
  currencySymbol: string;
  includeStaffColumn: boolean;
  rows: ShiftHistoryItem[];
}): void {
  const html = buildExportHtml(options);
  const blob = new Blob(['\ufeff', html], { type: 'application/msword;charset=utf-8' });
  triggerBlobDownload(blob, `${options.filename}.doc`);
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
