import { Component, Input, OnChanges, OnInit, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { WorkforceService } from '../../../core/services/workforce.service';
import { SettingsService } from '../../../core/services/settings.service';
import { ToastService } from '../../../core/services/toast.service';
import { canEditFeatureScope, isReadOnlyUser } from '../../../core/utils/user-role.utils';
import {
  ShiftHistoryItem,
  PageSizeOption,
  PAGE_SIZE_OPTIONS,
  loadSavedPageSize,
  savePageSize,
  getPresetDateRange,
  toUtcRangeBounds,
  computeShiftHistoryTotals,
  exportShiftHistoryToPdf,
  exportShiftHistoryToExcel,
  exportShiftHistoryToWord
} from '../../utils/shift-history-export.util';

/**
 * Reusable, zero-freeze Shift History & Timesheets board powering:
 * - Admin Console → Shift History (mode="admin-all")
 * - Admin Console → Staff Profile → Shift History & Timesheets (mode="admin-member")
 * - Staff Workspace → Timesheets & Pay (mode="staff-self")
 *
 * Features:
 * - Current Week (7 days) default date range with quick presets & custom From/To
 * - Dynamic tenant user terminology alias (Officer/Member/Guard/Staff)
 * - Worked Hrs + Extra Mins = Total Hrs, plus Admin Approved Hrs (strikethrough original when overridden)
 * - Approve / Adjust Hours modal & Shift Details modal (extra-min reason, handover report, admin reason)
 * - PDF, Excel (.xls), and Word (.doc) exports with totals footer
 * - Pagination with persistent row count (15, 25, 50, 100, All) in localStorage
 */
@Component({
  selector: 'app-shift-history-board',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <div class="shb-wrapper">
      <!-- Top Reporting Period & Date Range Bar (drives both KPI Cards and Shift History Table) -->
      <div class="shb-period-bar">
        <div class="shb-period-left">
          <span class="material-symbols-outlined shb-period-icon">date_range</span>
          <div>
            <div class="shb-period-title">Reporting Period</div>
            <div class="shb-period-sub">
              {{ fromDate && toDate ? (fromDate + ' to ' + toDate) : 'All Time' }}
              &bull; Updates KPI summary cards and shift records below
            </div>
          </div>
        </div>
        <div class="shb-period-controls">
          <div class="shb-filter-group">
            <label class="shb-filter-lbl">Time Frame</label>
            <select class="shb-select" [(ngModel)]="datePreset" (ngModelChange)="onPresetChange($event)">
              <option value="this_week">Current Week (7d)</option>
              <option value="last_7_days">Last 7 Days</option>
              <option value="this_month">This Month</option>
              <option value="last_30_days">Last 30 Days</option>
              <option value="all">All Time</option>
              <option value="custom">Custom Range</option>
            </select>
          </div>
          <div class="shb-filter-group">
            <label class="shb-filter-lbl">From</label>
            <input type="date" class="shb-input" [(ngModel)]="fromDate" (change)="onCustomDateChange()">
          </div>
          <div class="shb-filter-group">
            <label class="shb-filter-lbl">To</label>
            <input type="date" class="shb-input" [(ngModel)]="toDate" (change)="onCustomDateChange()">
          </div>
        </div>
      </div>

      <!-- KPI Summary Strip -->
      <div class="shb-kpi-grid" *ngIf="showKpis">
        <div class="shb-kpi-card">
          <div class="shb-kpi-top">
            <span class="shb-kpi-icon blue"><span class="material-symbols-outlined">event_available</span></span>
            <span class="shb-kpi-pill blue">{{ totals.count }} RECORD(S)</span>
          </div>
          <div class="shb-kpi-val">{{ totals.count }}</div>
          <div class="shb-kpi-lbl">Shifts in Period</div>
          <div class="shb-kpi-sub">{{ totals.approvedCount }} Approved &bull; {{ totals.pendingCount }} Pending &bull; {{ totals.deniedCount }} Denied</div>
        </div>

        <div class="shb-kpi-card">
          <div class="shb-kpi-top">
            <span class="shb-kpi-icon green"><span class="material-symbols-outlined">schedule</span></span>
            <span class="shb-kpi-pill green">WORKED + EXTRA</span>
          </div>
          <div class="shb-kpi-val">{{ totals.totalWorkedHours | number:'1.2-2' }}h</div>
          <div class="shb-kpi-lbl">Total Worked Hours</div>
          <div class="shb-kpi-sub">{{ totals.workedHours | number:'1.2-2' }}h base &bull; +{{ formatExtraMinutes(totals.extraMinutes) }} extra</div>
        </div>

        <div class="shb-kpi-card">
          <div class="shb-kpi-top">
            <span class="shb-kpi-icon indigo"><span class="material-symbols-outlined">verified</span></span>
            <span class="shb-kpi-pill indigo">PAYABLE HRS</span>
          </div>
          <div class="shb-kpi-val">{{ totals.effectivePayableHours | number:'1.2-2' }}h</div>
          <div class="shb-kpi-lbl">Approved / Payable Hours</div>
          <div class="shb-kpi-sub">Reflects admin overrides &amp; denials</div>
        </div>

        <div class="shb-kpi-card">
          <div class="shb-kpi-top">
            <span class="shb-kpi-icon amber"><span class="material-symbols-outlined">payments</span></span>
            <span class="shb-kpi-pill amber">{{ mode === 'staff-self' ? 'NET PAY' : 'PAYROLL COST' }}</span>
          </div>
          <div class="shb-kpi-val">{{ currencySymbol }}{{ totals.totalAmount | number:'1.2-2' }}</div>
          <div class="shb-kpi-lbl">{{ mode === 'staff-self' ? 'Estimated Net Pay' : 'Total Shift Cost' }}</div>
          <div class="shb-kpi-sub" *ngIf="totals.totalFines > 0">After {{ currencySymbol }}{{ totals.totalFines | number:'1.2-2' }} fines</div>
          <div class="shb-kpi-sub" *ngIf="totals.totalFines === 0">No disciplinary deductions</div>
        </div>
      </div>

      <!-- Main Card -->
      <div class="shb-card">
        <!-- Header Bar -->
        <div class="shb-card-header">
          <div class="shb-title-block">
            <div class="shb-title-row">
              <span class="material-symbols-outlined shb-title-icon">history</span>
              <h3 class="shb-title">{{ title }}</h3>
              <span class="shb-count-badge">{{ filteredRows.length }} Record{{ filteredRows.length === 1 ? '' : 's' }}</span>
            </div>
            <p class="shb-subtitle">{{ subtitle }}</p>
          </div>

          <div class="shb-header-actions">
            <!-- Export Buttons -->
            <div class="shb-export-group">
              <button type="button" class="shb-btn-export" (click)="exportPdf()" [disabled]="filteredRows.length === 0" title="Export filtered rows to PDF">
                <span class="material-symbols-outlined">picture_as_pdf</span> PDF
              </button>
              <button type="button" class="shb-btn-export" (click)="exportExcel()" [disabled]="filteredRows.length === 0" title="Export filtered rows to Excel">
                <span class="material-symbols-outlined">table_view</span> Excel
              </button>
              <button type="button" class="shb-btn-export" (click)="exportWord()" [disabled]="filteredRows.length === 0" title="Export filtered rows to Word">
                <span class="material-symbols-outlined">description</span> Word
              </button>
            </div>

            <!-- List / Cards Toggle -->
            <div class="shb-view-toggle">
              <button type="button" [class.active]="viewMode === 'list'" (click)="viewMode = 'list'">
                <span class="material-symbols-outlined">view_list</span> List
              </button>
              <button type="button" [class.active]="viewMode === 'cards'" (click)="viewMode = 'cards'">
                <span class="material-symbols-outlined">grid_view</span> Cards
              </button>
            </div>

            <button type="button" class="shb-btn-refresh" (click)="loadHistory()" [disabled]="isLoading" title="Refresh records">
              <span class="material-symbols-outlined" [class.spin]="isLoading">refresh</span>
            </button>
          </div>
        </div>

        <!-- Filter & Search Toolbar -->
        <div class="shb-toolbar">
          <div class="shb-filter-group" *ngIf="mode === 'admin-all'">
            <label class="shb-filter-lbl">{{ staffAliasSingular }}</label>
            <select class="shb-select" [(ngModel)]="selectedStaffId" (ngModelChange)="onFilterChange()">
              <option value="">All {{ staffAliasPlural }}</option>
              <option *ngFor="let st of staffOptions" [value]="st.id">{{ st.name }}</option>
            </select>
          </div>

          <div class="shb-filter-group" *ngIf="mode === 'admin-all'">
            <label class="shb-filter-lbl">Work Location</label>
            <select class="shb-select" [(ngModel)]="selectedSiteId" (ngModelChange)="onFilterChange()">
              <option value="">All Locations</option>
              <option *ngFor="let site of siteOptions" [value]="site.id">{{ site.name }}</option>
            </select>
          </div>

          <div class="shb-filter-group">
            <label class="shb-filter-lbl">Admin Status</label>
            <select class="shb-select" [(ngModel)]="selectedApprovalStatus" (ngModelChange)="onFilterChange()">
              <option value="All">All Statuses</option>
              <option value="Pending">Pending</option>
              <option value="Approved">Approved</option>
              <option value="Denied">Denied</option>
            </select>
          </div>

          <div class="shb-filter-group">
            <label class="shb-filter-lbl">Sort By</label>
            <select class="shb-select" [(ngModel)]="sortBy" (ngModelChange)="recomputeView()">
              <option value="date_desc">Date (Newest)</option>
              <option value="date_asc">Date (Oldest)</option>
              <option value="staff_asc" *ngIf="mode === 'admin-all'">{{ staffAliasSingular }} (A–Z)</option>
              <option value="hours_desc">Approved Hrs (High–Low)</option>
              <option value="amount_desc">Amount (High–Low)</option>
            </select>
          </div>

          <div class="shb-filter-group shb-search-group">
            <label class="shb-filter-lbl">Search</label>
            <input
              type="text"
              class="shb-input"
              [(ngModel)]="searchTerm"
              (ngModelChange)="onSearchChange()"
              [placeholder]="'Search ' + staffAliasSingular.toLowerCase() + ', site, or code...'">
          </div>
        </div>

        <!-- Loading State -->
        <div class="shb-empty" *ngIf="isLoading && allRows.length === 0">
          <span class="material-symbols-outlined spin" style="font-size: 32px; color: #0050e5;">progress_activity</span>
          <p>Loading shift history records...</p>
        </div>

        <!-- Empty State -->
        <div class="shb-empty" *ngIf="!isLoading && filteredRows.length === 0">
          <span class="material-symbols-outlined" style="font-size: 40px; color: #94a3b8;">event_busy</span>
          <h4>No shift records in this period</h4>
          <p>Adjust your date range, filters, or switch to <strong>All Time</strong> to view older shifts.</p>
        </div>

        <!-- LIST VIEW -->
        <div class="shb-table-scroll" *ngIf="filteredRows.length > 0 && viewMode === 'list'">
          <table class="shb-table">
            <thead>
              <tr>
                <th style="width: 44px;">#</th>
                <th *ngIf="mode === 'admin-all'">{{ staffAliasSingular }}</th>
                <th>Work Location / Post</th>
                <th>Duty Date &amp; Clock-In / Out</th>
                <th>GPS</th>
                <th class="num">Worked</th>
                <th class="num">Extra</th>
                <th class="num">Total</th>
                <th class="num">Approved Hrs</th>
                <th>Admin Status</th>
                <th class="num">Amount</th>
                <th style="text-align: right;">Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let r of pagedRows; let i = index; trackBy: trackByRow">
                <td class="muted">{{ pageStartIndex + i + 1 }}</td>

                <td *ngIf="mode === 'admin-all'">
                  <div class="cell-primary">{{ r.staffFullName }}</div>
                  <div class="cell-sub" *ngIf="r.staffMemberId">{{ r.staffMemberId }}</div>
                </td>

                <td>
                  <div class="cell-primary">{{ r.siteName }}</div>
                  <div class="cell-sub">{{ r.shiftCode }} &bull; {{ r.jobRoleTitle }}</div>
                </td>

                <td>
                  <div class="cell-primary">{{ r.startsAtUtc | date:'EEE, dd MMM yyyy' }}</div>
                  <div class="cell-sub">
                    <span>Sched: {{ r.startsAtUtc | date:'HH:mm' }}&ndash;{{ r.endsAtUtc | date:'HH:mm' }}</span>
                  </div>
                  <div class="cell-clock">
                    <span *ngIf="r.clockInUtc" class="clock-in-txt">In: {{ r.clockInUtc | date:'h:mm:ss a' }}</span>
                    <span *ngIf="!r.clockInUtc" class="muted">No Clock-In</span>
                    <span class="sep">&bull;</span>
                    <ng-container *ngIf="r.clockOutMethod === 'SystemAutoClose'; else normalClockOutCell">
                      <span class="missed-txt" [title]="'Auto-closed at ' + (r.clockOutUtc | date:'h:mm:ss a')">Missed Clock-Out</span>
                    </ng-container>
                    <ng-template #normalClockOutCell>
                      <span *ngIf="r.clockOutUtc" class="clock-out-txt">Out: {{ r.clockOutUtc | date:'h:mm:ss a' }}</span>
                      <span *ngIf="!r.clockOutUtc && r.isClockedIn" class="live-txt">Active</span>
                      <span *ngIf="!r.clockOutUtc && !r.isClockedIn" class="muted">—</span>
                    </ng-template>
                  </div>
                </td>

                <td>
                  <span class="chip success" *ngIf="r.isClockInGeofenceVerified">
                    <span class="material-symbols-outlined">verified</span> Verified
                  </span>
                  <span class="chip warning" *ngIf="(r.isClockedIn || r.isClockedOut) && !r.isClockInGeofenceVerified">
                    <span class="material-symbols-outlined">warning</span> Out of Bounds
                  </span>
                  <span class="muted" *ngIf="!r.isClockedIn && !r.isClockedOut && !r.isClockInGeofenceVerified">Pending</span>
                </td>

                <td class="num">{{ r.workedHours | number:'1.2-2' }}h</td>

                <td class="num">
                  <span class="extra-badge" *ngIf="r.extraMinutes > 0" [title]="r.extraMinutesNote || 'Extra time logged'">
                    +{{ r.extraMinutes }}m
                  </span>
                  <span class="muted" *ngIf="r.extraMinutes <= 0">&mdash;</span>
                </td>

                <td class="num strong">{{ r.totalWorkedHours | number:'1.2-2' }}h</td>

                <td class="num">
                  <ng-container *ngIf="r.isHoursAdjusted; else unadjustedHrs">
                    <span class="strike-hrs">{{ r.totalWorkedHours | number:'1.2-2' }}h</span>
                    <span class="adjusted-hrs">{{ r.effectivePayableHours | number:'1.2-2' }}h</span>
                  </ng-container>
                  <ng-template #unadjustedHrs>
                    <span class="strong">{{ r.effectivePayableHours | number:'1.2-2' }}h</span>
                  </ng-template>
                </td>

                <td>
                  <span class="status-pill approved" *ngIf="r.approvalStatus === 'Approved'">
                    Approved{{ r.isHoursAdjusted ? ' (Adj.)' : '' }}
                  </span>
                  <span class="status-pill pending" *ngIf="r.approvalStatus === 'Pending'">Pending</span>
                  <span class="status-pill denied" *ngIf="r.approvalStatus === 'Denied'">Denied</span>
                </td>

                <td class="num">
                  <div class="amount-val" [class.denied-amt]="r.approvalStatus === 'Denied'">
                    {{ currencySymbol }}{{ r.netAmount | number:'1.2-2' }}
                  </div>
                  <div class="cell-sub" *ngIf="r.fineAttached && r.fineAmount > 0" style="color:#dc2626;">
                    Fine: -{{ currencySymbol }}{{ r.fineAmount | number:'1.2-2' }}
                  </div>
                </td>

                <td class="actions-cell">
                  <button type="button" class="btn-row-detail" (click)="openDetailsModal(r)" title="View shift details, extra time & admin notes">
                    <span class="material-symbols-outlined">visibility</span> Details
                  </button>
                  <button
                    *ngIf="canApprove"
                    type="button"
                    class="btn-row-approve"
                    [class.is-adjust]="r.approvalStatus !== 'Pending'"
                    (click)="openApproveModal(r)"
                    title="Approve, deny, or adjust worked hours">
                    <span class="material-symbols-outlined">{{ r.approvalStatus === 'Pending' ? 'check_circle' : 'tune' }}</span>
                    {{ r.approvalStatus === 'Pending' ? 'Approve' : 'Adjust' }}
                  </button>
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr class="shb-totals-row">
                <td [attr.colspan]="mode === 'admin-all' ? 5 : 4">
                  <strong>TOTALS ({{ totals.count }} Shift{{ totals.count === 1 ? '' : 's' }} in Selected Period)</strong>
                  <span class="totals-breakdown">
                    &bull; {{ totals.approvedCount }} Approved, {{ totals.pendingCount }} Pending, {{ totals.deniedCount }} Denied
                  </span>
                </td>
                <td class="num"><strong>{{ totals.workedHours | number:'1.2-2' }}h</strong></td>
                <td class="num"><strong>{{ totals.extraMinutes > 0 ? ('+' + formatExtraMinutes(totals.extraMinutes)) : '0m' }}</strong></td>
                <td class="num"><strong>{{ totals.totalWorkedHours | number:'1.2-2' }}h</strong></td>
                <td class="num"><strong style="color:#0050e5;">{{ totals.effectivePayableHours | number:'1.2-2' }}h</strong></td>
                <td></td>
                <td class="num"><strong style="color:#059669;">{{ currencySymbol }}{{ totals.totalAmount | number:'1.2-2' }}</strong></td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>

        <!-- CARDS VIEW -->
        <div class="shb-cards-grid" *ngIf="filteredRows.length > 0 && viewMode === 'cards'">
          <div class="shb-shift-card" *ngFor="let r of pagedRows; trackBy: trackByRow">
            <div class="sc-top">
              <div>
                <div class="sc-site">{{ r.siteName }}</div>
                <div class="sc-meta">
                  <span *ngIf="mode === 'admin-all'"><strong>{{ r.staffFullName }}</strong> &bull; </span>
                  {{ r.shiftCode }} &bull; {{ r.jobRoleTitle }}
                </div>
              </div>
              <span class="status-pill approved" *ngIf="r.approvalStatus === 'Approved'">Approved</span>
              <span class="status-pill pending" *ngIf="r.approvalStatus === 'Pending'">Pending</span>
              <span class="status-pill denied" *ngIf="r.approvalStatus === 'Denied'">Denied</span>
            </div>

            <div class="sc-time-row">
              <span><span class="material-symbols-outlined">calendar_today</span> {{ r.startsAtUtc | date:'EEE, dd MMM yyyy' }}</span>
              <span>{{ r.startsAtUtc | date:'HH:mm' }}&ndash;{{ r.endsAtUtc | date:'HH:mm' }}</span>
            </div>

            <div class="sc-metrics">
              <div>
                <span class="m-lbl">Worked</span>
                <span class="m-val">{{ r.workedHours | number:'1.2-2' }}h</span>
              </div>
              <div>
                <span class="m-lbl">Extra</span>
                <span class="m-val">{{ r.extraMinutes > 0 ? ('+' + r.extraMinutes + 'm') : '—' }}</span>
              </div>
              <div>
                <span class="m-lbl">Approved</span>
                <span class="m-val">
                  <span class="strike-hrs" *ngIf="r.isHoursAdjusted">{{ r.totalWorkedHours | number:'1.2-2' }}h</span>
                  {{ r.effectivePayableHours | number:'1.2-2' }}h
                </span>
              </div>
              <div>
                <span class="m-lbl">Amount</span>
                <span class="m-val amount">{{ currencySymbol }}{{ r.netAmount | number:'1.2-2' }}</span>
              </div>
            </div>

            <div class="sc-actions">
              <button type="button" class="btn-row-detail" (click)="openDetailsModal(r)">
                <span class="material-symbols-outlined">visibility</span> Details
              </button>
              <button *ngIf="canApprove" type="button" class="btn-row-approve" (click)="openApproveModal(r)">
                <span class="material-symbols-outlined">{{ r.approvalStatus === 'Pending' ? 'check_circle' : 'tune' }}</span>
                {{ r.approvalStatus === 'Pending' ? 'Approve' : 'Adjust' }}
              </button>
            </div>
          </div>
        </div>

        <!-- Totals Bar for Cards View -->
        <div class="shb-cards-totals" *ngIf="filteredRows.length > 0 && viewMode === 'cards'">
          <span><strong>Period Totals ({{ totals.count }} Shifts):</strong></span>
          <span>Worked: <strong>{{ totals.workedHours | number:'1.2-2' }}h</strong></span>
          <span>Extra: <strong>+{{ formatExtraMinutes(totals.extraMinutes) }}</strong></span>
          <span>Approved: <strong style="color:#0050e5;">{{ totals.effectivePayableHours | number:'1.2-2' }}h</strong></span>
          <span>Total Amount: <strong style="color:#059669;">{{ currencySymbol }}{{ totals.totalAmount | number:'1.2-2' }}</strong></span>
        </div>

        <!-- Pagination & Page Size Footer -->
        <div class="shb-pagination-bar" *ngIf="filteredRows.length > 0">
          <div class="shb-page-size">
            <span>Rows per page:</span>
            <select class="shb-select-sm" [ngModel]="pageSize" (ngModelChange)="onPageSizeChange($event)">
              <option *ngFor="let opt of pageSizeOptions" [ngValue]="opt">{{ opt === 'all' ? 'All' : opt }}</option>
            </select>
            <span class="shb-range-info">
              Showing {{ pageStartIndex + 1 }}&ndash;{{ pageEndIndex }} of {{ filteredRows.length }}
            </span>
          </div>

          <div class="shb-page-controls" *ngIf="pageSize !== 'all' && totalPages > 1">
            <button type="button" class="pg-btn" [disabled]="currentPage <= 1" (click)="goToPage(1)" title="First page">
              <span class="material-symbols-outlined">first_page</span>
            </button>
            <button type="button" class="pg-btn" [disabled]="currentPage <= 1" (click)="goToPage(currentPage - 1)" title="Previous page">
              <span class="material-symbols-outlined">chevron_left</span>
            </button>
            <span class="pg-indicator">Page {{ currentPage }} of {{ totalPages }}</span>
            <button type="button" class="pg-btn" [disabled]="currentPage >= totalPages" (click)="goToPage(currentPage + 1)" title="Next page">
              <span class="material-symbols-outlined">chevron_right</span>
            </button>
            <button type="button" class="pg-btn" [disabled]="currentPage >= totalPages" (click)="goToPage(totalPages)" title="Last page">
              <span class="material-symbols-outlined">last_page</span>
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- =================================================================== -->
    <!-- MODAL 1: APPROVE / ADJUST SHIFT HOURS (ADMIN ONLY)                  -->
    <!-- =================================================================== -->
    <div class="shb-modal-backdrop" *ngIf="approveModalRow" (click)="closeApproveModal()">
      <div class="shb-modal-card" (click)="$event.stopPropagation()">
        <div class="shb-modal-header">
          <div>
            <h3>Approve / Adjust Shift Hours</h3>
            <p>{{ approveModalRow.staffFullName }} &bull; {{ approveModalRow.shiftCode }} &bull; {{ approveModalRow.siteName }}</p>
          </div>
          <button type="button" class="shb-modal-close" (click)="closeApproveModal()">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>

        <div class="shb-modal-summary">
          <div>
            <span class="ms-lbl">WORKED HRS</span>
            <span class="ms-val">{{ approveModalRow.workedHours | number:'1.2-2' }}h</span>
          </div>
          <div>
            <span class="ms-lbl">EXTRA MINS</span>
            <span class="ms-val">{{ approveModalRow.extraMinutes > 0 ? ('+' + approveModalRow.extraMinutes + 'm') : '0m' }}</span>
          </div>
          <div>
            <span class="ms-lbl">CALCULATED TOTAL</span>
            <span class="ms-val strong">{{ approveModalRow.totalWorkedHours | number:'1.2-2' }}h</span>
          </div>
          <div>
            <span class="ms-lbl">RATE</span>
            <span class="ms-val">{{ currencySymbol }}{{ approveModalRow.hourlyPayRate | number:'1.2-2' }}/hr</span>
          </div>
        </div>

        <div class="shb-modal-body">
          <div class="shb-field">
            <label>Admin Decision</label>
            <div class="decision-row">
              <button type="button" class="dec-btn approve" [class.active]="approveFormDecision === 'Approved'" (click)="onDecisionSelect('Approved')">
                <span class="material-symbols-outlined">check_circle</span> Approve
              </button>
              <button type="button" class="dec-btn deny" [class.active]="approveFormDecision === 'Denied'" (click)="onDecisionSelect('Denied')">
                <span class="material-symbols-outlined">cancel</span> Deny
              </button>
              <button type="button" class="dec-btn pending" [class.active]="approveFormDecision === 'Pending'" (click)="onDecisionSelect('Pending')">
                <span class="material-symbols-outlined">hourglass_empty</span> Pending
              </button>
            </div>
          </div>

          <div class="shb-field" *ngIf="approveFormDecision === 'Approved'">
            <label for="shb-approved-hrs">
              Approved Work Hours
              <span class="hint-inline">(Leave as {{ approveModalRow.totalWorkedHours | number:'1.2-2' }}h for no adjustment)</span>
            </label>
            <input
              id="shb-approved-hrs"
              type="number"
              step="0.05"
              min="0"
              max="72"
              class="shb-modal-input"
              [(ngModel)]="approveFormHours">

            <!-- Live Strikethrough Preview -->
            <div class="preview-strip">
              <span>Payable Preview:</span>
              <ng-container *ngIf="isPreviewAdjusted; else previewSame">
                <span class="strike-hrs">{{ approveModalRow.totalWorkedHours | number:'1.2-2' }}h</span>
                <span class="material-symbols-outlined" style="font-size:15px;color:#0050e5;">arrow_forward</span>
                <strong style="color:#0050e5;">{{ (approveFormHours || 0) | number:'1.2-2' }}h</strong>
                <span class="preview-cost">({{ currencySymbol }}{{ previewCost | number:'1.2-2' }})</span>
              </ng-container>
              <ng-template #previewSame>
                <strong>{{ approveModalRow.totalWorkedHours | number:'1.2-2' }}h (Worked + Extra)</strong>
                <span class="preview-cost">({{ currencySymbol }}{{ previewCost | number:'1.2-2' }})</span>
              </ng-template>
            </div>
          </div>

          <div class="shb-field">
            <label for="shb-admin-note">
              Reason / Admin Note
              <span class="hint-inline">{{ (isPreviewAdjusted || approveFormDecision === 'Denied') ? '(Required when adjusting or denying)' : '(Optional)' }}</span>
            </label>
            <textarea
              id="shb-admin-note"
              rows="3"
              class="shb-modal-textarea"
              [(ngModel)]="approveFormNote"
              placeholder="e.g. Approved full shift + 30m handover extension, or adjusted due to late arrival..."></textarea>
          </div>
        </div>

        <div class="shb-modal-footer">
          <button type="button" class="shb-btn-cancel" [disabled]="isSavingApproval" (click)="closeApproveModal()">Cancel</button>
          <button type="button" class="shb-btn-save" [disabled]="isSavingApproval" (click)="submitApproval()">
            {{ isSavingApproval ? 'Saving...' : 'Save Decision' }}
          </button>
        </div>
      </div>
    </div>

    <!-- =================================================================== -->
    <!-- MODAL 2: SHIFT RECORD DETAILS (ADMIN & STAFF)                       -->
    <!-- =================================================================== -->
    <div class="shb-modal-backdrop" *ngIf="detailModalRow" (click)="detailModalRow = null">
      <div class="shb-modal-card wide" (click)="$event.stopPropagation()">
        <div class="shb-modal-header">
          <div>
            <h3>Shift Record Details &mdash; {{ detailModalRow.shiftCode }}</h3>
            <p>{{ detailModalRow.staffFullName }} &bull; {{ detailModalRow.siteName }} ({{ detailModalRow.jobRoleTitle }})</p>
          </div>
          <button type="button" class="shb-modal-close" (click)="detailModalRow = null">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>

        <div class="shb-modal-body">
          <div class="detail-grid">
            <div class="detail-box">
              <span class="db-lbl">SCHEDULED WINDOW</span>
              <span class="db-val">{{ detailModalRow.startsAtUtc | date:'EEE, dd MMM yyyy' }}</span>
              <span class="db-sub">{{ detailModalRow.startsAtUtc | date:'h:mm a' }} &ndash; {{ detailModalRow.endsAtUtc | date:'h:mm a' }}</span>
            </div>
            <div class="detail-box">
              <span class="db-lbl">CLOCK-IN</span>
              <span class="db-val">{{ detailModalRow.clockInUtc ? (detailModalRow.clockInUtc | date:'h:mm:ss a') : 'Not Recorded' }}</span>
              <span class="db-sub">{{ detailModalRow.isClockInGeofenceVerified ? 'Verified inside Geofence' : 'Geofence Unverified' }}</span>
            </div>
            <div class="detail-box">
              <span class="db-lbl">CLOCK-OUT</span>
              <ng-container *ngIf="detailModalRow.clockOutMethod === 'SystemAutoClose'; else detailNormalOut">
                <span class="db-val" style="color:#dc2626;">Missed Clock-Out</span>
                <span class="db-sub" style="color:#dc2626;">Auto-closed {{ detailModalRow.clockOutUtc | date:'h:mm:ss a' }}</span>
              </ng-container>
              <ng-template #detailNormalOut>
                <span class="db-val">{{ detailModalRow.clockOutUtc ? (detailModalRow.clockOutUtc | date:'h:mm:ss a') : 'Not Recorded' }}</span>
                <span class="db-sub">{{ detailModalRow.clockOutMethod || '—' }}</span>
              </ng-template>
            </div>
            <div class="detail-box">
              <span class="db-lbl">HOURS &amp; PAY</span>
              <span class="db-val">
                <span class="strike-hrs" *ngIf="detailModalRow.isHoursAdjusted">{{ detailModalRow.totalWorkedHours | number:'1.2-2' }}h</span>
                {{ detailModalRow.effectivePayableHours | number:'1.2-2' }}h &bull; {{ currencySymbol }}{{ detailModalRow.netAmount | number:'1.2-2' }}
              </span>
              <span class="db-sub">
                Base {{ detailModalRow.workedHours | number:'1.2-2' }}h + Extra {{ detailModalRow.extraMinutes }}m &bull; {{ currencySymbol }}{{ detailModalRow.hourlyPayRate | number:'1.2-2' }}/hr
              </span>
            </div>
          </div>

          <!-- Extra Minutes Reason -->
          <div class="detail-section">
            <div class="ds-title">
              <span class="material-symbols-outlined">more_time</span> Extra Minutes Request &amp; Reason
            </div>
            <div class="ds-box">
              <ng-container *ngIf="detailModalRow.extraMinutes > 0; else noExtraDetail">
                <strong>+{{ detailModalRow.extraMinutes }} minutes ({{ detailModalRow.extraMinutesHours | number:'1.2-2' }}h)</strong>
                <span class="muted" *ngIf="detailModalRow.extraMinutesStatus"> &bull; {{ detailModalRow.extraMinutesStatus }}</span>
                <p style="margin: 6px 0 0;">{{ detailModalRow.extraMinutesNote || 'No explanation provided.' }}</p>
              </ng-container>
              <ng-template #noExtraDetail>
                <span class="muted">No extra minutes were requested for this shift.</span>
              </ng-template>
            </div>
          </div>

          <!-- Duty Report / Handover Note -->
          <div class="detail-section">
            <div class="ds-title">
              <span class="material-symbols-outlined">assignment</span> Duty Report &amp; Handover Note
            </div>
            <div class="ds-box">
              <ng-container *ngIf="detailModalRow.reportContent; else noReportDetail">
                <p style="margin: 0;">{{ detailModalRow.reportContent }}</p>
                <small class="muted" *ngIf="detailModalRow.reportSubmissionUtc">Submitted {{ detailModalRow.reportSubmissionUtc | date:'medium' }}</small>
              </ng-container>
              <ng-template #noReportDetail>
                <span class="muted">No handover note or occurrence report submitted.</span>
              </ng-template>
            </div>
          </div>

          <!-- Admin Approval & Adjustment Reason -->
          <div class="detail-section">
            <div class="ds-title">
              <span class="material-symbols-outlined">admin_panel_settings</span> Admin Approval &amp; Adjustment Reason
            </div>
            <div class="ds-box">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                <span class="status-pill approved" *ngIf="detailModalRow.approvalStatus === 'Approved'">Approved</span>
                <span class="status-pill pending" *ngIf="detailModalRow.approvalStatus === 'Pending'">Pending Review</span>
                <span class="status-pill denied" *ngIf="detailModalRow.approvalStatus === 'Denied'">Denied</span>
                <span class="muted" *ngIf="detailModalRow.supervisorApprovedBy">
                  Reviewed by <strong>{{ detailModalRow.supervisorApprovedBy }}</strong>
                  <span *ngIf="detailModalRow.supervisorApprovedAtUtc"> on {{ detailModalRow.supervisorApprovedAtUtc | date:'medium' }}</span>
                </span>
              </div>
              <p style="margin: 0;" *ngIf="detailModalRow.supervisorNotes">{{ detailModalRow.supervisorNotes }}</p>
              <span class="muted" *ngIf="!detailModalRow.supervisorNotes">No administrator note recorded.</span>
            </div>
          </div>

          <!-- Fines (if any) -->
          <div class="detail-section" *ngIf="detailModalRow.fineAttached && detailModalRow.fineAmount > 0">
            <div class="ds-title" style="color:#dc2626;">
              <span class="material-symbols-outlined">gavel</span> Disciplinary Fine
            </div>
            <div class="ds-box" style="border-color:#fecaca;background:#fef2f2;">
              <strong style="color:#dc2626;">-{{ currencySymbol }}{{ detailModalRow.fineAmount | number:'1.2-2' }}</strong>
              <p style="margin: 4px 0 0;">{{ detailModalRow.fineReason || 'Fine attached to shift.' }}</p>
            </div>
          </div>
        </div>

        <div class="shb-modal-footer">
          <a *ngIf="canApprove" [routerLink]="['/workforce/console/shifts', detailModalRow.shiftId, 'report']" class="shb-btn-cancel" style="text-decoration:none;">
            Open Full Duty Report
          </a>
          <button *ngIf="canApprove" type="button" class="shb-btn-save" (click)="openApproveFromDetails()">
            Approve / Adjust Hours
          </button>
          <button type="button" class="shb-btn-cancel" (click)="detailModalRow = null">Close</button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .shb-wrapper { display: flex; flex-direction: column; gap: 16px; }
    .shb-period-bar {
      display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 14px;
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px 18px;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.03);
    }
    .shb-period-left { display: flex; align-items: center; gap: 10px; }
    .shb-period-icon {
      width: 38px; height: 38px; border-radius: 10px; background: #eff6ff; color: #0050e5;
      display: inline-flex; align-items: center; justify-content: center; font-size: 20px; flex-shrink: 0;
    }
    .shb-period-title { font-size: 14px; font-weight: 700; color: #0f172a; }
    .shb-period-sub { font-size: 12px; color: #64748b; margin-top: 2px; }
    .shb-period-controls { display: flex; align-items: flex-end; gap: 10px; flex-wrap: wrap; }
    .shb-kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 14px;
    }
    .shb-kpi-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 16px 18px;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.03);
    }
    .shb-kpi-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
    .shb-kpi-icon {
      width: 36px; height: 36px; border-radius: 10px;
      display: inline-flex; align-items: center; justify-content: center;
    }
    .shb-kpi-icon.blue { background: #eff6ff; color: #0050e5; }
    .shb-kpi-icon.green { background: #ecfdf5; color: #059669; }
    .shb-kpi-icon.indigo { background: #eef2ff; color: #4f46e5; }
    .shb-kpi-icon.amber { background: #fffbeb; color: #d97706; }
    .shb-kpi-pill {
      font-size: 10px; font-weight: 700; padding: 3px 8px; border-radius: 999px; letter-spacing: 0.04em;
    }
    .shb-kpi-pill.blue { background: #eff6ff; color: #0050e5; }
    .shb-kpi-pill.green { background: #ecfdf5; color: #059669; }
    .shb-kpi-pill.indigo { background: #eef2ff; color: #4f46e5; }
    .shb-kpi-pill.amber { background: #fffbeb; color: #b45309; }
    .shb-kpi-val { font-size: 24px; font-weight: 800; color: #0f172a; line-height: 1.2; }
    .shb-kpi-lbl { font-size: 13px; font-weight: 600; color: #475569; margin-top: 2px; }
    .shb-kpi-sub { font-size: 11px; color: #94a3b8; margin-top: 4px; }

    .shb-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.04);
    }
    .shb-card-header {
      display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; flex-wrap: wrap;
      padding: 18px 20px; border-bottom: 1px solid #f1f5f9;
    }
    .shb-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .shb-title-icon { color: #0050e5; font-size: 22px; }
    .shb-title { margin: 0; font-size: 17px; font-weight: 700; color: #0f172a; }
    .shb-count-badge {
      background: #eff6ff; color: #0050e5; font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 999px;
    }
    .shb-subtitle { margin: 4px 0 0; font-size: 12.5px; color: #64748b; }

    .shb-header-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .shb-export-group { display: inline-flex; gap: 6px; }
    .shb-btn-export {
      height: 34px; padding: 0 10px; border-radius: 8px; border: 1px solid #cbd5e1;
      background: #ffffff; color: #334155; font-size: 12px; font-weight: 600;
      display: inline-flex; align-items: center; gap: 4px; cursor: pointer;
    }
    .shb-btn-export:hover:not(:disabled) { border-color: #0050e5; color: #0050e5; background: #eff6ff; }
    .shb-btn-export:disabled { opacity: 0.45; cursor: not-allowed; }
    .shb-btn-export .material-symbols-outlined { font-size: 16px; }

    .shb-view-toggle {
      display: inline-flex; background: #f1f5f9; border-radius: 8px; padding: 2px;
    }
    .shb-view-toggle button {
      border: none; background: transparent; color: #64748b; font-size: 12px; font-weight: 600;
      padding: 5px 10px; border-radius: 6px; display: inline-flex; align-items: center; gap: 4px; cursor: pointer;
    }
    .shb-view-toggle button.active { background: #ffffff; color: #0050e5; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.1); }
    .shb-view-toggle .material-symbols-outlined { font-size: 16px; }

    .shb-btn-refresh {
      width: 34px; height: 34px; border-radius: 8px; border: 1px solid #cbd5e1;
      background: #ffffff; color: #334155; display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
    }
    .shb-btn-refresh:hover { border-color: #0050e5; color: #0050e5; }

    .shb-toolbar {
      display: flex; align-items: flex-end; gap: 10px; flex-wrap: wrap;
      padding: 14px 20px; background: #f8fafc; border-bottom: 1px solid #e2e8f0;
    }
    .shb-filter-group { display: flex; flex-direction: column; gap: 4px; min-width: 130px; }
    .shb-search-group { flex: 1 1 200px; min-width: 180px; }
    .shb-filter-lbl { font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.03em; }
    .shb-select, .shb-input {
      height: 36px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0 10px;
      font-size: 12.5px; color: #0f172a; background: #ffffff; outline: none;
    }
    .shb-select:focus, .shb-input:focus { border-color: #0050e5; box-shadow: 0 0 0 3px rgba(0, 80, 229, 0.1); }

    .shb-empty { padding: 48px 20px; text-align: center; color: #64748b; }
    .shb-empty h4 { margin: 10px 0 4px; color: #0f172a; font-size: 15px; }
    .shb-empty p { margin: 0; font-size: 13px; }

    .shb-table-scroll { overflow-x: auto; }
    .shb-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    .shb-table th {
      background: #f8fafc; color: #475569; font-size: 11px; font-weight: 700;
      text-transform: uppercase; letter-spacing: 0.04em; padding: 11px 12px;
      border-bottom: 1px solid #e2e8f0; text-align: left; white-space: nowrap;
    }
    .shb-table td {
      padding: 11px 12px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; color: #0f172a;
    }
    .shb-table tbody tr:hover { background: #f8fafc; }
    .shb-table th.num, .shb-table td.num { text-align: right; white-space: nowrap; }
    .cell-primary { font-weight: 700; color: #0f172a; }
    .cell-sub { font-size: 11px; color: #64748b; margin-top: 2px; }
    .cell-clock { font-size: 11px; margin-top: 3px; display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
    .clock-in-txt { color: #059669; font-weight: 600; }
    .clock-out-txt { color: #0050e5; font-weight: 600; }
    .missed-txt { color: #dc2626; font-weight: 700; }
    .live-txt { color: #d97706; font-weight: 700; }
    .sep { color: #cbd5e1; }
    .muted { color: #94a3b8; }
    .strong { font-weight: 700; }

    .chip {
      display: inline-flex; align-items: center; gap: 3px; font-size: 11px; font-weight: 700;
      padding: 3px 8px; border-radius: 999px; white-space: nowrap;
    }
    .chip .material-symbols-outlined { font-size: 14px; }
    .chip.success { background: #ecfdf5; color: #059669; }
    .chip.warning { background: #fffbeb; color: #d97706; }

    .extra-badge {
      display: inline-block; background: #eff6ff; color: #0050e5; font-size: 11px; font-weight: 700;
      padding: 2px 7px; border-radius: 6px;
    }
    .strike-hrs {
      text-decoration: line-through; color: #94a3b8; font-size: 11.5px; margin-right: 5px;
    }
    .adjusted-hrs { font-weight: 800; color: #0050e5; }

    .status-pill {
      display: inline-block; font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 999px; white-space: nowrap;
    }
    .status-pill.approved { background: #ecfdf5; color: #059669; }
    .status-pill.pending { background: #fffbeb; color: #b45309; }
    .status-pill.denied { background: #fef2f2; color: #dc2626; }

    .amount-val { font-weight: 700; color: #059669; }
    .amount-val.denied-amt { color: #94a3b8; text-decoration: line-through; }

    .actions-cell { text-align: right; white-space: nowrap; }
    .btn-row-detail, .btn-row-approve {
      height: 30px; padding: 0 9px; border-radius: 7px; font-size: 11.5px; font-weight: 600;
      display: inline-flex; align-items: center; gap: 4px; cursor: pointer; margin-left: 5px;
    }
    .btn-row-detail { border: 1px solid #cbd5e1; background: #ffffff; color: #334155; }
    .btn-row-detail:hover { border-color: #0050e5; color: #0050e5; }
    .btn-row-approve { border: 1px solid #0050e5; background: #0050e5; color: #ffffff; }
    .btn-row-approve:hover { background: #003ec2; }
    .btn-row-approve.is-adjust { background: #eff6ff; color: #0050e5; border-color: #bfdbfe; }
    .btn-row-approve.is-adjust:hover { background: #dbeafe; }
    .btn-row-detail .material-symbols-outlined, .btn-row-approve .material-symbols-outlined { font-size: 15px; }

    .shb-totals-row td {
      background: #eff6ff !important;
      border-top: 2px solid #0050e5;
      border-bottom: none;
      padding: 13px 12px;
      color: #0f172a;
    }
    .totals-breakdown { font-size: 11.5px; color: #475569; font-weight: 500; margin-left: 6px; }

    /* Cards View */
    .shb-cards-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
      gap: 14px; padding: 18px 20px;
    }
    .shb-shift-card {
      border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px 16px; background: #ffffff;
      display: flex; flex-direction: column; gap: 10px;
    }
    .sc-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
    .sc-site { font-weight: 700; color: #0f172a; font-size: 14px; }
    .sc-meta { font-size: 11.5px; color: #64748b; margin-top: 2px; }
    .sc-time-row {
      display: flex; justify-content: space-between; font-size: 12px; color: #475569;
      padding: 6px 10px; background: #f8fafc; border-radius: 8px;
    }
    .sc-time-row .material-symbols-outlined { font-size: 14px; vertical-align: middle; margin-right: 4px; }
    .sc-metrics { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; text-align: center; }
    .m-lbl { display: block; font-size: 10px; font-weight: 700; color: #94a3b8; text-transform: uppercase; }
    .m-val { display: block; font-size: 13px; font-weight: 700; color: #0f172a; margin-top: 2px; }
    .m-val.amount { color: #059669; }
    .sc-actions { display: flex; justify-content: flex-end; gap: 6px; padding-top: 6px; border-top: 1px solid #f1f5f9; }
    .shb-cards-totals {
      display: flex; flex-wrap: wrap; gap: 16px; align-items: center; justify-content: space-between;
      padding: 13px 20px; background: #eff6ff; border-top: 2px solid #0050e5; font-size: 13px;
    }

    /* Pagination */
    .shb-pagination-bar {
      display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;
      padding: 12px 20px; background: #ffffff; border-top: 1px solid #e2e8f0; font-size: 12.5px; color: #475569;
    }
    .shb-page-size { display: flex; align-items: center; gap: 8px; }
    .shb-select-sm {
      height: 30px; border: 1px solid #cbd5e1; border-radius: 7px; padding: 0 8px; font-size: 12px; background: #ffffff;
    }
    .shb-range-info { color: #64748b; margin-left: 6px; }
    .shb-page-controls { display: flex; align-items: center; gap: 6px; }
    .pg-btn {
      width: 30px; height: 30px; border-radius: 7px; border: 1px solid #cbd5e1; background: #ffffff;
      color: #334155; display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
    }
    .pg-btn:hover:not(:disabled) { border-color: #0050e5; color: #0050e5; }
    .pg-btn:disabled { opacity: 0.4; cursor: not-allowed; }
    .pg-indicator { font-weight: 600; padding: 0 6px; }

    /* Modals */
    .shb-modal-backdrop {
      position: fixed; inset: 0; z-index: 10960; background: rgba(15, 23, 42, 0.56);
      backdrop-filter: blur(3px); display: flex; align-items: center; justify-content: center; padding: 16px;
    }
    .shb-modal-card {
      width: 100%; max-width: 500px; max-height: 90vh; overflow-y: auto;
      background: #ffffff; border-radius: 16px; box-shadow: 0 24px 60px rgba(15, 23, 42, 0.28);
    }
    .shb-modal-card.wide { max-width: 640px; }
    .shb-modal-header {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
      padding: 18px 20px; border-bottom: 1px solid #f1f5f9;
    }
    .shb-modal-header h3 { margin: 0; font-size: 16px; font-weight: 700; color: #0f172a; }
    .shb-modal-header p { margin: 3px 0 0; font-size: 12px; color: #64748b; }
    .shb-modal-close {
      border: none; background: transparent; color: #64748b; cursor: pointer; padding: 4px; border-radius: 8px;
    }
    .shb-modal-close:hover { background: #f1f5f9; color: #0f172a; }

    .shb-modal-summary {
      display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px;
      padding: 12px 20px; background: #f8fafc; border-bottom: 1px solid #e2e8f0;
    }
    .ms-lbl { display: block; font-size: 10px; font-weight: 700; color: #64748b; }
    .ms-val { display: block; font-size: 13.5px; font-weight: 700; color: #0f172a; margin-top: 2px; }

    .shb-modal-body { padding: 18px 20px; display: flex; flex-direction: column; gap: 14px; }
    .shb-field { display: flex; flex-direction: column; gap: 6px; }
    .shb-field label { font-size: 12.5px; font-weight: 700; color: #334155; }
    .hint-inline { font-weight: 500; color: #64748b; font-size: 11.5px; }
    .decision-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .dec-btn {
      height: 38px; border-radius: 9px; border: 1px solid #cbd5e1; background: #ffffff;
      color: #475569; font-size: 12.5px; font-weight: 700;
      display: inline-flex; align-items: center; justify-content: center; gap: 5px; cursor: pointer;
    }
    .dec-btn .material-symbols-outlined { font-size: 17px; }
    .dec-btn.approve.active { background: #059669; border-color: #059669; color: #ffffff; }
    .dec-btn.deny.active { background: #dc2626; border-color: #dc2626; color: #ffffff; }
    .dec-btn.pending.active { background: #d97706; border-color: #d97706; color: #ffffff; }

    .shb-modal-input, .shb-modal-textarea {
      width: 100%; box-sizing: border-box; border: 1px solid #cbd5e1; border-radius: 9px;
      padding: 9px 12px; font-size: 13px; color: #0f172a; outline: none;
    }
    .shb-modal-input:focus, .shb-modal-textarea:focus { border-color: #0050e5; box-shadow: 0 0 0 3px rgba(0, 80, 229, 0.12); }

    .preview-strip {
      display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
      padding: 8px 12px; border-radius: 8px; background: #eff6ff; font-size: 12.5px; color: #334155;
    }
    .preview-cost { color: #059669; font-weight: 700; margin-left: auto; }

    .shb-modal-footer {
      display: flex; justify-content: flex-end; gap: 10px;
      padding: 14px 20px; border-top: 1px solid #f1f5f9; background: #f8fafc;
    }
    .shb-btn-cancel {
      height: 38px; padding: 0 16px; border-radius: 9px; border: 1px solid #cbd5e1;
      background: #ffffff; color: #334155; font-size: 13px; font-weight: 600;
      display: inline-flex; align-items: center; cursor: pointer;
    }
    .shb-btn-save {
      height: 38px; padding: 0 18px; border-radius: 9px; border: none;
      background: #0050e5; color: #ffffff; font-size: 13px; font-weight: 700; cursor: pointer;
    }
    .shb-btn-save:hover:not(:disabled) { background: #003ec2; }
    .shb-btn-save:disabled { opacity: 0.6; cursor: not-allowed; }

    .detail-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
    .detail-box {
      padding: 10px 12px; border-radius: 10px; border: 1px solid #e2e8f0; background: #f8fafc;
      display: flex; flex-direction: column; gap: 2px;
    }
    .db-lbl { font-size: 10px; font-weight: 700; color: #64748b; letter-spacing: 0.04em; }
    .db-val { font-size: 13.5px; font-weight: 700; color: #0f172a; }
    .db-sub { font-size: 11.5px; color: #64748b; }
    .detail-section { display: flex; flex-direction: column; gap: 6px; }
    .ds-title {
      display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: #334155;
    }
    .ds-title .material-symbols-outlined { font-size: 16px; color: #0050e5; }
    .ds-box {
      padding: 10px 12px; border-radius: 10px; border: 1px solid #e2e8f0; background: #ffffff; font-size: 12.5px; color: #0f172a;
    }

    @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
    .spin { animation: spin 0.9s linear infinite; }
  `]
})
export class ShiftHistoryBoardComponent implements OnInit, OnChanges {
  /** Operational mode determining API source, columns, and admin approval controls. */
  @Input() mode: 'admin-all' | 'admin-member' | 'staff-self' = 'admin-all';

  /** Fixed userId when embedded inside an Admin Staff Member Profile tab. */
  @Input() fixedUserId?: string;

  /** Card title shown in the board header. */
  @Input() title = 'Shift History & Timesheets';

  /** Card subtitle shown under the header title. */
  @Input() subtitle = 'Review worked shifts, extra minutes, admin approval status, and payroll totals.';

  /** Whether to display the 4-card KPI strip above the table. */
  @Input() showKpis = true;

  /** Optional currency symbol override (defaults to tenant SettingsService currency). */
  @Input() currencyOverride?: string;

  /** When true, hides all admin approval/adjustment mutation controls (used for Read-Only user groups). */
  @Input() readOnly = false;

  readonly pageSizeOptions: PageSizeOption[] = PAGE_SIZE_OPTIONS;

  viewMode: 'list' | 'cards' = 'list';
  isLoading = false;

  // Date range (default Current Week — 7 days)
  datePreset: 'this_week' | 'last_7_days' | 'this_month' | 'last_30_days' | 'all' | 'custom' = 'this_week';
  fromDate = '';
  toDate = '';

  // Filters & sorting
  selectedStaffId = '';
  selectedSiteId = '';
  selectedApprovalStatus = 'All';
  sortBy: 'date_desc' | 'date_asc' | 'staff_asc' | 'hours_desc' | 'amount_desc' = 'date_desc';
  searchTerm = '';

  // Pagination (persisted in localStorage)
  pageSize: PageSizeOption = 15;
  currentPage = 1;
  totalPages = 1;
  pageStartIndex = 0;
  pageEndIndex = 0;

  // Data collections (explicitly recomputed — zero uncached getters)
  allRows: ShiftHistoryItem[] = [];
  filteredRows: ShiftHistoryItem[] = [];
  pagedRows: ShiftHistoryItem[] = [];
  staffOptions: { id: string; name: string }[] = [];
  siteOptions: { id: string; name: string }[] = [];
  totals = computeShiftHistoryTotals([]);

  // Modals
  approveModalRow: ShiftHistoryItem | null = null;
  approveFormDecision: 'Approved' | 'Denied' | 'Pending' = 'Approved';
  approveFormHours: number | null = null;
  approveFormNote = '';
  isSavingApproval = false;

  detailModalRow: ShiftHistoryItem | null = null;

  constructor(
    private workforceService: WorkforceService,
    private settingsService: SettingsService,
    private toast: ToastService
  ) {}

  get canApprove(): boolean {
    if (this.readOnly) return false;
    if (this.mode !== 'admin-all' && this.mode !== 'admin-member') return false;
    return canEditFeatureScope('bcp-staff-rota') && !isReadOnlyUser();
  }

  get staffAliasSingular(): string {
    return this.settingsService.userTermSingular || 'Staff';
  }

  get staffAliasPlural(): string {
    return this.settingsService.userTermPlural || 'Staff';
  }

  get currencySymbol(): string {
    return this.currencyOverride || this.settingsService.currentRegional?.currencySymbol || '₦';
  }

  private get pageSizeStorageKey(): string {
    return `ozikol_shift_history_page_size_${this.mode}`;
  }

  get isPreviewAdjusted(): boolean {
    if (!this.approveModalRow || this.approveFormDecision !== 'Approved') return false;
    const h = Number(this.approveFormHours ?? this.approveModalRow.totalWorkedHours);
    return Math.abs(h - this.approveModalRow.totalWorkedHours) >= 0.01;
  }

  get previewCost(): number {
    if (!this.approveModalRow) return 0;
    if (this.approveFormDecision === 'Denied') return 0;
    const hrs = Number(this.approveFormHours ?? this.approveModalRow.totalWorkedHours);
    const gross = Math.max(0, hrs) * (this.approveModalRow.hourlyPayRate || 0);
    const fine = this.approveModalRow.fineAttached ? (this.approveModalRow.fineAmount || 0) : 0;
    return Math.max(0, Math.round((gross - fine) * 100) / 100);
  }

  ngOnInit(): void {
    this.pageSize = loadSavedPageSize(this.pageSizeStorageKey, 15);
    const range = getPresetDateRange('this_week');
    this.fromDate = range.from;
    this.toDate = range.to;
    this.loadHistory();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['fixedUserId'] && !changes['fixedUserId'].firstChange) {
      this.loadHistory();
    }
  }

  onPresetChange(preset: 'this_week' | 'last_7_days' | 'this_month' | 'last_30_days' | 'all' | 'custom'): void {
    this.datePreset = preset;
    if (preset !== 'custom') {
      const range = getPresetDateRange(preset);
      this.fromDate = range.from;
      this.toDate = range.to;
      this.currentPage = 1;
      this.loadHistory();
    }
  }

  onCustomDateChange(): void {
    this.datePreset = 'custom';
    this.currentPage = 1;
    this.loadHistory();
  }

  onFilterChange(): void {
    this.currentPage = 1;
    this.recomputeView();
  }

  onSearchChange(): void {
    this.currentPage = 1;
    this.recomputeView();
  }

  onPageSizeChange(size: PageSizeOption): void {
    this.pageSize = size;
    savePageSize(this.pageSizeStorageKey, size);
    this.currentPage = 1;
    this.recomputeView();
  }

  goToPage(page: number): void {
    this.currentPage = Math.max(1, Math.min(page, this.totalPages));
    this.recomputeView();
  }

  /**
   * Loads shift history rows from the backend for the selected date range.
   */
  loadHistory(): void {
    this.isLoading = true;
    const bounds = toUtcRangeBounds(this.fromDate, this.toDate);

    const req$ = this.mode === 'staff-self'
      ? this.workforceService.getMyShiftHistory({ from: bounds.from, to: bounds.to })
      : this.workforceService.getShiftHistory({
          from: bounds.from,
          to: bounds.to,
          userId: this.mode === 'admin-member' ? this.fixedUserId : undefined
        });

    req$.subscribe({
      next: (res: any) => {
        this.isLoading = false;
        const rows: ShiftHistoryItem[] = Array.isArray(res?.data) ? res.data : [];
        this.allRows = rows;
        this.rebuildFilterDropdowns(rows);
        this.recomputeView();
      },
      error: () => {
        this.isLoading = false;
        this.toast.error('Unable to load shift history records.');
      }
    });
  }

  private rebuildFilterDropdowns(rows: ShiftHistoryItem[]): void {
    const staffMap = new Map<string, string>();
    const siteMap = new Map<string, string>();
    for (const r of rows) {
      if (r.userId && r.staffFullName) staffMap.set(r.userId, r.staffFullName);
      if (r.clientSiteId && r.siteName) siteMap.set(r.clientSiteId, r.siteName);
    }
    this.staffOptions = Array.from(staffMap.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
    this.siteOptions = Array.from(siteMap.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  /**
   * Recomputes filteredRows, totals, and pagedRows explicitly (0 template getters).
   */
  recomputeView(): void {
    const q = (this.searchTerm || '').trim().toLowerCase();

    let rows = this.allRows.filter(r => {
      if (this.mode === 'admin-all' && this.selectedStaffId && r.userId !== this.selectedStaffId) return false;
      if (this.mode === 'admin-all' && this.selectedSiteId && r.clientSiteId !== this.selectedSiteId) return false;
      if (this.selectedApprovalStatus !== 'All' && r.approvalStatus !== this.selectedApprovalStatus) return false;
      if (q) {
        const hay = `${r.staffFullName} ${r.staffMemberId || ''} ${r.siteName} ${r.shiftCode} ${r.jobRoleTitle}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    rows = [...rows].sort((a, b) => {
      switch (this.sortBy) {
        case 'date_asc':
          return new Date(a.startsAtUtc).getTime() - new Date(b.startsAtUtc).getTime();
        case 'staff_asc':
          return (a.staffFullName || '').localeCompare(b.staffFullName || '');
        case 'hours_desc':
          return (b.effectivePayableHours || 0) - (a.effectivePayableHours || 0);
        case 'amount_desc':
          return (b.netAmount || 0) - (a.netAmount || 0);
        case 'date_desc':
        default:
          return new Date(b.startsAtUtc).getTime() - new Date(a.startsAtUtc).getTime();
      }
    });

    this.filteredRows = rows;
    this.totals = computeShiftHistoryTotals(rows);

    if (this.pageSize === 'all') {
      this.totalPages = 1;
      this.currentPage = 1;
      this.pageStartIndex = 0;
      this.pageEndIndex = rows.length;
      this.pagedRows = rows;
    } else {
      const size = Number(this.pageSize) || 15;
      this.totalPages = Math.max(1, Math.ceil(rows.length / size));
      if (this.currentPage > this.totalPages) this.currentPage = this.totalPages;
      this.pageStartIndex = (this.currentPage - 1) * size;
      this.pageEndIndex = Math.min(rows.length, this.pageStartIndex + size);
      this.pagedRows = rows.slice(this.pageStartIndex, this.pageEndIndex);
    }
  }

  // --- Modals ---
  openApproveModal(row: ShiftHistoryItem): void {
    this.approveModalRow = row;
    this.approveFormDecision = (row.approvalStatus === 'Denied' ? 'Denied' : 'Approved');
    this.approveFormHours = row.approvedHours ?? row.totalWorkedHours;
    this.approveFormNote = row.supervisorNotes || '';
  }

  closeApproveModal(): void {
    this.approveModalRow = null;
    this.isSavingApproval = false;
  }

  onDecisionSelect(decision: 'Approved' | 'Denied' | 'Pending'): void {
    this.approveFormDecision = decision;
    if (decision === 'Approved' && this.approveModalRow && (this.approveFormHours === null || this.approveFormHours === 0)) {
      this.approveFormHours = this.approveModalRow.totalWorkedHours;
    }
  }

  submitApproval(): void {
    if (!this.approveModalRow || this.isSavingApproval) return;

    const note = (this.approveFormNote || '').trim();
    if ((this.isPreviewAdjusted || this.approveFormDecision === 'Denied') && !note) {
      this.toast.error('Please enter a reason when adjusting hours or denying a shift.');
      return;
    }

    const row = this.approveModalRow;
    const overrideHours = this.approveFormDecision === 'Approved' && this.isPreviewAdjusted
      ? Number(this.approveFormHours)
      : null;

    this.isSavingApproval = true;
    this.workforceService.approveOrAdjustShift({
      shiftId: row.shiftId,
      userId: row.userId,
      decision: this.approveFormDecision,
      approvedHours: overrideHours,
      supervisorNotes: note || undefined
    }).subscribe({
      next: (res: any) => {
        this.isSavingApproval = false;
        const updated: ShiftHistoryItem | undefined = res?.data;
        if (updated) {
          const idx = this.allRows.findIndex(x => x.shiftId === row.shiftId && x.userId === row.userId);
          if (idx >= 0) {
            this.allRows[idx] = updated;
          }
          this.recomputeView();
        } else {
          this.loadHistory();
        }
        this.toast.success(res?.message || `Shift ${row.shiftCode} updated.`);
        this.closeApproveModal();
      },
      error: (err: any) => {
        this.isSavingApproval = false;
        this.toast.error(err?.error?.message || 'Unable to save shift approval.');
      }
    });
  }

  openDetailsModal(row: ShiftHistoryItem): void {
    this.detailModalRow = row;
  }

  openApproveFromDetails(): void {
    if (!this.detailModalRow) return;
    const target = this.detailModalRow;
    this.detailModalRow = null;
    this.openApproveModal(target);
  }

  // --- Exports ---
  private get exportCompanyName(): string {
    const b: any = this.settingsService.currentBrand;
    return (b?.brandName || b?.organizationName || b?.siteTitle || b?.companyName || '').trim();
  }

  private get exportStaffName(): string | undefined {
    if (this.mode === 'admin-all') return undefined;
    return this.filteredRows[0]?.staffFullName || this.allRows[0]?.staffFullName || undefined;
  }

  private buildExportSubtitle(): string {
    const rangeTxt = this.fromDate && this.toDate ? `${this.fromDate} to ${this.toDate}` : 'All Time';
    return `Period: ${rangeTxt} • Status: ${this.selectedApprovalStatus}`;
  }

  exportPdf(): void {
    exportShiftHistoryToPdf({
      companyName: this.exportCompanyName,
      staffName: this.exportStaffName,
      title: this.title,
      subtitle: this.buildExportSubtitle(),
      staffAliasSingular: this.staffAliasSingular,
      currencySymbol: this.currencySymbol,
      includeStaffColumn: this.mode === 'admin-all',
      rows: this.filteredRows
    });
  }

  exportExcel(): void {
    exportShiftHistoryToExcel({
      filename: `shift-history-${this.fromDate || 'all'}-${this.toDate || 'all'}`,
      companyName: this.exportCompanyName,
      staffName: this.exportStaffName,
      title: this.title,
      subtitle: this.buildExportSubtitle(),
      staffAliasSingular: this.staffAliasSingular,
      currencySymbol: this.currencySymbol,
      includeStaffColumn: this.mode === 'admin-all',
      rows: this.filteredRows
    });
  }

  exportWord(): void {
    exportShiftHistoryToWord({
      filename: `shift-history-${this.fromDate || 'all'}-${this.toDate || 'all'}`,
      companyName: this.exportCompanyName,
      staffName: this.exportStaffName,
      title: this.title,
      subtitle: this.buildExportSubtitle(),
      staffAliasSingular: this.staffAliasSingular,
      currencySymbol: this.currencySymbol,
      includeStaffColumn: this.mode === 'admin-all',
      rows: this.filteredRows
    });
  }

  formatExtraMinutes(totalMins: number): string {
    if (!totalMins || totalMins <= 0) return '0m';
    if (totalMins < 60) return `${totalMins}m`;
    const h = Math.floor(totalMins / 60);
    const m = totalMins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }

  trackByRow(_index: number, item: ShiftHistoryItem): string {
    return `${item.shiftId}_${item.userId}`;
  }
}
