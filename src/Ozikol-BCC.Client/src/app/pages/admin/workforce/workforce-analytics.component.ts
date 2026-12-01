import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule, Router, ActivatedRoute } from '@angular/router';
import { WorkforceService } from '../../../core/services/workforce.service';
import { ToastService } from '../../../core/services/toast.service';

/**
 * Administrator Graphical Analytics & Workforce Roster Dashboard (`/workforce/console/analytics`).
 * High-fidelity executive cockpit displaying KPI metrics, venue labor spend breakdowns,
 * attendance compliance distribution, and interactive staff directory with rating scorecards.
 */
import { OzCanEditDirective } from '../../../shared/directives/oz-can-edit.directive';

@Component({
  selector: 'app-workforce-analytics',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, OzCanEditDirective],
  template: `
    <div class="bcp-page-container">
      <!-- 1. Canonical Page Header -->
      <div class="page-header">
        <div class="header-left">
          <div class="breadcrumb">
            <a routerLink="/admin/dashboard">Command Center</a>
            <span class="sep">/</span>
            <span>Workforce &amp; Shifts</span>
            <span class="sep">/</span>
            <span class="current">Staff Rota &amp; Analytics</span>
          </div>
          <div class="title-row">
            <h1>Workforce Analytics &amp; Staff Directory</h1>
            <span class="badge-suite">Suite: Workforce &amp; Shifts</span>
          </div>
          <p class="subtitle">Graphical fulfillment trends, labor spend, punctuality ratings, and staff roster management.</p>
        </div>
        <div class="header-actions">
          <button type="button" class="btn btn-outline" (click)="loadAll()">
            <span class="material-symbols-outlined" [class.spin]="isLoading">refresh</span>
            <span>Refresh</span>
          </button>
          <a routerLink="/workforce/console/staff" class="btn btn-outline" title="Open Staff Manager">
            <span class="material-symbols-outlined">badge</span>
            <span>Staff Manager</span>
          </a>
          <a routerLink="/workforce/console/shifts" class="btn btn-outline" title="Open Shift Manager">
            <span class="material-symbols-outlined">event_note</span>
            <span>Shift Manager</span>
          </a>
          <a *ozCanEdit="'bcp-staff-rota'" routerLink="/workforce/console/enroll" class="btn btn-outline" title="Send One-Time Registration Invitation">
            <span class="material-symbols-outlined">mail</span>
            <span>Invite to Register</span>
          </a>
          <a *ozCanEdit="'bcp-staff-rota'" routerLink="/workforce/console/staff/create" class="btn btn-primary" title="Register Staff In-House">
            <span class="material-symbols-outlined">person_add</span>
            <span>Full Staff Registration</span>
          </a>
        </div>
      </div>

      <!-- Loading State -->
      <div class="loading-state-card" *ngIf="isLoading && !analytics">
        <div class="spinner-ring"></div>
        <p>Loading workforce analytics and roster intelligence...</p>
      </div>

      <!-- Main Content -->
      <ng-container *ngIf="!isLoading || analytics">
        <!-- 2. Five Comprehensive Smart Metric Cards (Clickable) -->
        <div class="metrics-grid">
          <!-- Card 1: Shift Fulfillment Rate -->
          <div
            class="metric-card clickable"
            (click)="navigateTo('/workforce/console/schedule')"
            title="Click to view and schedule shifts in Rota Calendar"
          >
            <div class="card-top">
              <div class="card-icon bg-blue">
                <span class="material-symbols-outlined">event_available</span>
              </div>
              <span class="card-chip chip-blue">
                {{ (analytics?.totalShiftsCount || 0) > 0 ? 'Target 95%' : 'No Shifts' }}
              </span>
            </div>
            <div class="card-value">
              {{ (analytics?.totalShiftsCount || 0) > 0 ? (analytics?.shiftFulfillmentRatePercent || 0) + '%' : '0%' }}
            </div>
            <div class="card-label">Shift Fulfillment Rate</div>
            <div class="card-progress-track">
              <div
                class="card-progress-bar bg-blue"
                [style.width.%]="(analytics?.totalShiftsCount || 0) > 0 ? (analytics?.shiftFulfillmentRatePercent || 0) : 0"
              ></div>
            </div>
            <div class="card-sub-info">
              <span>
                {{ (analytics?.totalShiftsCount || 0) > 0
                    ? (analytics?.totalShiftsCount - analytics?.openShiftsCount) + ' of ' + analytics?.totalShiftsCount + ' staffed'
                    : 'No planned shifts recorded' }}
              </span>
            </div>
          </div>

          <!-- Card 2: Punctuality Score -->
          <div
            class="metric-card clickable"
            (click)="navigateTo('/workforce/console/live')"
            title="Click to view live duty attendance and clock-in logs"
          >
            <div class="card-top">
              <div class="card-icon bg-green">
                <span class="material-symbols-outlined">schedule</span>
              </div>
              <span class="card-chip chip-teal">
                {{ (analytics?.completedShiftsCount || 0) > 0 ? 'On-Time Ratio' : 'No Check-Ins' }}
              </span>
            </div>
            <div class="card-value">
              {{ (analytics?.completedShiftsCount || 0) > 0 ? (analytics?.overallPunctualityPercent || 0) + '%' : '0%' }}
            </div>
            <div class="card-label">Overall Punctuality Score</div>
            <div class="card-progress-track">
              <div
                class="card-progress-bar bg-green"
                [style.width.%]="(analytics?.completedShiftsCount || 0) > 0 ? (analytics?.overallPunctualityPercent || 0) : 0"
              ></div>
            </div>
            <div class="card-sub-info">
              <span>
                {{ (analytics?.completedShiftsCount || 0) > 0
                    ? 'Clock-ins within grace window'
                    : 'No verified check-ins recorded' }}
              </span>
            </div>
          </div>

          <!-- Card 3: Active Duty Strength -->
          <div
            class="metric-card clickable"
            (click)="navigateTo('/workforce/console/live')"
            title="Click to view personnel active on site now"
          >
            <div class="card-top">
              <div class="card-icon bg-teal">
                <span class="material-symbols-outlined">security</span>
              </div>
              <span class="card-chip chip-teal live-chip">
                <span class="live-dot"></span> Live Duty
              </span>
            </div>
            <div class="card-value">{{ analytics?.activeOnDutyCount ?? 0 }}</div>
            <div class="card-label">Guards On Duty Now</div>
            <div class="card-sub-info mt-auto">
              <strong>{{ analytics?.completedShiftsCount ?? 0 }}</strong> shifts fulfilled (30d)
            </div>
          </div>

          <!-- Card 4: Gross Labor Spend -->
          <div
            class="metric-card clickable"
            (click)="navigateTo('/workforce/console/schedule')"
            title="Click to review shift hours, timesheets, and pay rates"
          >
            <div class="card-top">
              <div class="card-icon bg-amber">
                <span class="material-symbols-outlined">payments</span>
              </div>
              <span class="card-chip chip-amber">30-Day Period</span>
            </div>
            <div class="card-value">{{ currencySymbol }}{{ (analytics?.totalGrossLaborSpend ?? 0) | number:'1.2-2' }}</div>
            <div class="card-label">Gross Labor Spend</div>
            <div class="card-sub-info mt-auto">
              <strong>{{ (analytics?.totalWorkedHours ?? 0) | number:'1.1-1' }} hrs</strong> worked / {{ (analytics?.totalScheduledHours ?? 0) | number:'1.1-1' }} planned
            </div>
          </div>

          <!-- Card 5: Enrolled Talent Pool -->
          <div
            class="metric-card clickable"
            (click)="navigateTo('/workforce/console/staff')"
            title="Click to open Staff Manager"
          >
            <div class="card-top">
              <div class="card-icon bg-purple">
                <span class="material-symbols-outlined">groups</span>
              </div>
              <span class="card-chip chip-purple">Talent Pool</span>
            </div>
            <div class="card-value">{{ staffMembers.length }}</div>
            <div class="card-label">Enrolled Staff Members</div>
            <div class="card-sub-info mt-auto">
              <span class="text-teal">● Active duty profiles</span>
            </div>
          </div>
        </div>

        <!-- 3. Next 5 Upcoming Scheduled Shifts Card -->
        <div class="upcoming-shifts-card">
          <div class="card-header-bar">
            <div class="header-bar-left">
              <div class="header-icon-box">
                <span class="material-symbols-outlined text-blue">event_upcoming</span>
              </div>
              <div>
                <h3>Active &amp; Upcoming Shifts</h3>
                <p class="card-sub">Live on-duty, extended, and next upcoming operational shift deployments.</p>
              </div>
            </div>
            <div class="header-bar-right">
              <span class="counter-pill" *ngIf="upcomingShifts.length > 0">
                {{ upcomingShifts.length }} Active / Upcoming
              </span>
              <a routerLink="/workforce/console/schedule" class="btn btn-outline" title="Open Master Rota Calendar">
                <span class="material-symbols-outlined">calendar_month</span>
                <span>Rota Calendar</span>
              </a>
              <a *ozCanEdit="'bcp-staff-rota'" routerLink="/workforce/console/schedule/create" class="btn btn-primary" title="Schedule New Work Assignment">
                <span class="material-symbols-outlined">add</span>
                <span>Schedule Shift</span>
              </a>
            </div>
          </div>

          <!-- Loading State -->
          <div class="upcoming-loading" *ngIf="isLoadingUpcomingShifts">
            <span class="material-symbols-outlined spin text-blue">progress_activity</span>
            <span>Loading upcoming shift queue...</span>
          </div>

          <!-- Empty State -->
          <div class="upcoming-empty" *ngIf="!isLoadingUpcomingShifts && upcomingShifts.length === 0">
            <span class="material-symbols-outlined empty-icon">event_available</span>
            <h4>No Upcoming Shifts in Queue</h4>
            <p>All planned shifts are completed or no future duties have been scheduled yet.</p>
            <a *ozCanEdit="'bcp-staff-rota'" routerLink="/workforce/console/schedule/create" class="btn btn-primary btn-sm">
              <span class="material-symbols-outlined">add</span>
              <span>Schedule New Shift</span>
            </a>
          </div>

          <!-- 5 Shifts List Table -->
          <div class="upcoming-shifts-table-wrap" *ngIf="!isLoadingUpcomingShifts && upcomingShifts.length > 0">
            <table class="upcoming-table">
              <thead>
                <tr>
                  <th style="width: 140px;">SHIFT CODE</th>
                  <th>CLIENT VENUE &amp; POST</th>
                  <th>SCHEDULED DUTY WINDOW</th>
                  <th>ASSIGNED PERSONNEL</th>
                  <th>AGREED RATE</th>
                  <th style="text-align: right;">ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let shift of upcomingShifts; let i = index" [ngClass]="getShiftRowClass(shift)">
                  <td>
                    <div class="shift-code-group">
                      <span class="shift-idx-badge">#{{ i + 1 }}</span>
                      <strong class="shift-code-label">{{ shift.shiftCode || 'NS-00001' }}</strong>
                      <span class="shift-status-tag" [ngClass]="getShiftStatusTagClass(shift)">
                        {{ getDisplayStatus(shift) }}
                      </span>
                      <span
                        *ngIf="getShiftExtraMinutes(shift) > 0"
                        style="display: inline-flex; align-items: center; gap: 3px; background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; padding: 2px 7px; border-radius: 999px; font-size: 10.5px; font-weight: 700; white-space: nowrap;"
                      >
                        +{{ getShiftExtraMinutes(shift) }}m Extended
                      </span>
                    </div>
                  </td>
                  <td>
                    <div class="venue-cell-info">
                      <strong class="venue-name-bold">{{ shift.siteName || shift.facilityName || 'Unassigned Venue' }}</strong>
                      <span class="venue-post-line">
                        <span class="material-symbols-outlined icon-post">security</span>
                        {{ shift.postName || shift.jobRoleTitle || 'Static Security Guard' }}
                      </span>
                    </div>
                  </td>
                  <td>
                    <div class="timing-cell-info">
                      <div class="timing-date">
                        <span class="material-symbols-outlined icon-time">calendar_today</span>
                        <strong>{{ shift.startsAtUtc | date:'EEE, d MMM y' }}</strong>
                      </div>
                      <div class="timing-hours">
                        <span class="material-symbols-outlined icon-time">schedule</span>
                        <span>{{ shift.startsAtUtc | date:'HH:mm' }} &ndash; {{ shift.endsAtUtc | date:'HH:mm' }}</span>
                        <span class="duration-pill" *ngIf="getShiftDurationHours(shift)">({{ getShiftDurationHours(shift) }})</span>
                        <span class="overnight-pill" *ngIf="shift.isOvernight">Overnight</span>
                      </div>
                      <div
                        *ngIf="getShiftExtraMinutes(shift) > 0"
                        style="display: inline-flex; align-items: center; gap: 4px; margin-top: 3px; font-size: 11px; font-weight: 700; color: #b45309; background: #fffbeb; border: 1px solid #fde68a; padding: 2px 7px; border-radius: 6px; width: fit-content;"
                      >
                        <span class="material-symbols-outlined" style="font-size: 13px;">more_time</span>
                        <span>Extended until {{ getShiftEffectiveEndDate(shift) | date:'HH:mm' }} (+{{ getShiftExtraMinutes(shift) }}m max)</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div class="guard-cell-info">
                      <div class="guard-main-row">
                        <span class="material-symbols-outlined icon-guard" [class.unassigned]="isOpenShift(shift)">
                          {{ isOpenShift(shift) ? 'person_add' : 'person' }}
                        </span>
                        <span class="guard-name-text" [class.unassigned-text]="isOpenShift(shift)">
                          {{ getShiftStaffDisplay(shift) }}
                        </span>
                      </div>
                      <div class="headcount-badge" *ngIf="getRequiredCount(shift) > 1">
                        {{ getAssignedCount(shift) }}/{{ getRequiredCount(shift) }} Staffed
                        <span class="open-sub" *ngIf="getOpenSlots(shift) > 0">({{ getOpenSlots(shift) }} open)</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div class="rate-cell-info">
                      <strong class="rate-val">{{ currencySymbol }}{{ (shift.hourlyPayRate || 0) | number:'1.2-2' }}<span class="rate-unit">/hr</span></strong>
                      <span class="rate-gross" *ngIf="shift.hourlyPayRate && shift.plannedDurationHours">
                        Est: {{ currencySymbol }}{{ (shift.hourlyPayRate * shift.plannedDurationHours) | number:'1.2-2' }}
                      </span>
                    </div>
                  </td>
                  <td style="text-align: right;">
                    <div class="action-btn-group">
                      <a *ngIf="canEditShift(shift)" [routerLink]="['/workforce/console/schedule/edit', shift.id]" class="btn btn-outline btn-xs" title="Edit Shift">
                        <span class="material-symbols-outlined">edit</span>
                        <span>Edit</span>
                      </a>
                      <a [routerLink]="['/workforce/console/shifts', shift.id, 'report']" class="btn btn-primary btn-xs" title="View Shift Details">
                        <span class="material-symbols-outlined">visibility</span>
                        <span>Details</span>
                      </a>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- 4. Graphical Analytics Row: Venue Spend & Compliance Breakdown -->
        <div class="analytics-row">
          <!-- Client Venue Spend Breakdown (Clickable) -->
          <div
            class="analytics-card flex-3 clickable"
            (click)="navigateTo('/workforce/console/sites')"
            title="Click to manage operating client sites & geofences"
          >
            <div class="card-header-bar">
              <div>
                <h3>Labor Hours &amp; Spend by Client Venue</h3>
                <p class="card-sub">Shift deployment density and wage distribution across operating customer sites.</p>
              </div>
              <span class="counter-pill" *ngIf="analytics?.siteBreakdowns?.length">
                {{ analytics.siteBreakdowns.length }} Active Sites
              </span>
            </div>

            <div class="venue-bars-list" *ngIf="analytics?.siteBreakdowns?.length">
              <div class="venue-bar-item" *ngFor="let site of analytics.siteBreakdowns">
                <div class="venue-meta">
                  <div class="venue-title-row">
                    <span class="venue-name">{{ site.siteName }}</span>
                    <span class="venue-stats">
                      <strong>{{ site.totalHours | number:'1.1-1' }} hrs</strong>
                      <span class="bullet">&bull;</span>
                      {{ site.shiftCount }} shifts
                      <span class="bullet">&bull;</span>
                      {{ currencySymbol }}{{ site.totalSpend | number:'1.2-2' }}
                    </span>
                  </div>
                </div>
                <div class="venue-track">
                  <div class="venue-fill" [style.width.%]="getSitePercent(site.totalHours)"></div>
                </div>
              </div>
            </div>

            <div class="venue-empty-state" *ngIf="!analytics?.siteBreakdowns?.length">
              <span class="material-symbols-outlined">location_city</span>
              <h4>No Site Duty Hours Recorded</h4>
              <p>Completed shifts will aggregate hours and labor spend here automatically.</p>
            </div>
          </div>

          <!-- Attendance Compliance Breakdown (Balanced 2x2 Grid & Clickable) -->
          <div class="analytics-card flex-2">
            <div class="card-header-bar">
              <div>
                <h3>Attendance Compliance</h3>
                <p class="card-sub">Real-time check-in adherence &amp; audit status.</p>
              </div>
            </div>

            <div class="compliance-cards-grid">
              <!-- On-Time Check-Ins (Clickable) -->
              <div
                class="compliance-metric-box box-green clickable"
                (click)="navigateTo('/workforce/console/live')"
                title="View on-time check-in logs in Live Duty Monitor"
              >
                <div class="compliance-box-top">
                  <span class="material-symbols-outlined">check_circle</span>
                  <span class="compliance-title">On-Time Check-In</span>
                </div>
                <div class="compliance-count">{{ analytics?.attendanceDistribution?.onTime ?? analytics?.attendanceDistribution?.OnTime ?? 0 }}</div>
              </div>

              <!-- Late Arrivals (Clickable) -->
              <div
                class="compliance-metric-box box-amber clickable"
                (click)="navigateTo('/workforce/console/live')"
                title="View late arrivals in Live Duty Monitor"
              >
                <div class="compliance-box-top">
                  <span class="material-symbols-outlined">schedule</span>
                  <span class="compliance-title">Late Arrivals (&gt;5m)</span>
                </div>
                <div class="compliance-count">{{ analytics?.attendanceDistribution?.lateArrivals ?? analytics?.attendanceDistribution?.LateArrivals ?? 0 }}</div>
              </div>

              <!-- Geofence Violations (Clickable) -->
              <div
                class="compliance-metric-box box-rose clickable"
                (click)="navigateTo('/workforce/console/live')"
                title="View geofence violation alerts in Live Duty Monitor"
              >
                <div class="compliance-box-top">
                  <span class="material-symbols-outlined">wrong_location</span>
                  <span class="compliance-title">Geofence Violations</span>
                </div>
                <div class="compliance-count">{{ analytics?.attendanceDistribution?.geofenceViolations ?? analytics?.attendanceDistribution?.GeofenceViolations ?? 0 }}</div>
              </div>

              <!-- No-Shows (Clickable) -->
              <div
                class="compliance-metric-box box-muted clickable"
                (click)="navigateTo('/workforce/console/schedule')"
                title="Inspect unassigned & absent shifts in Rota Schedule"
              >
                <div class="compliance-box-top">
                  <span class="material-symbols-outlined">person_off</span>
                  <span class="compliance-title">Unexcused No-Shows</span>
                </div>
                <div class="compliance-count">{{ analytics?.attendanceDistribution?.noShows ?? analytics?.attendanceDistribution?.NoShows ?? 0 }}</div>
              </div>
            </div>
          </div>
        </div>

        <!-- 4. Active Staff On Duty Table -->
        <div class="cms-card" id="staffRosterSection">
          <div class="table-toolbar">
            <div class="toolbar-left">
              <h3>Active Staff On Duty Now</h3>
              <span class="count-badge">{{ filteredActiveDuty.length }} Active On Duty</span>
            </div>
            <div class="toolbar-right">
              <div class="search-input-box">
                <span class="material-symbols-outlined">search</span>
                <input
                  type="text"
                  [(ngModel)]="searchQuery"
                  placeholder="Search active staff, venue, or shift code..."
                  class="search-input"
                />
                <button type="button" class="clear-search-btn" *ngIf="searchQuery" (click)="searchQuery = ''">
                  &times;
                </button>
              </div>
              <button
                *ngIf="filteredActiveDuty.length > 0"
                type="button"
                class="btn btn-primary"
                (click)="openNotifyModal(null)"
              >
                <span class="material-symbols-outlined">campaign</span>
                <span>Broadcast to On-Duty Staff</span>
              </button>
              <a routerLink="/workforce/console/live" class="btn btn-outline">
                <span class="material-symbols-outlined">radar</span>
                <span>Open Live Monitor</span>
              </a>
            </div>
          </div>

          <div class="table-responsive">
            <table class="cms-table">
              <thead>
                <tr>
                  <th>ON-DUTY STAFF MEMBER</th>
                  <th>CLIENT VENUE &amp; POST</th>
                  <th>SHIFT WINDOW</th>
                  <th>CLOCK-IN STATUS</th>
                  <th>GEOFENCE &amp; SAFETY</th>
                  <th style="text-align: right;">ACTIONS</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let item of filteredActiveDuty">
                  <td>
                    <div class="staff-user-cell">
                      <div class="avatar-circle">
                        <span class="material-symbols-outlined avatar-icon">shield_person</span>
                      </div>
                      <div class="user-info">
                        <a *ngIf="item.guardId" [routerLink]="['/workforce/console/members', item.guardId]" class="user-name clickable-profile-link">
                          {{ item.guardName || 'Staff Member' }}
                        </a>
                        <span *ngIf="!item.guardId" class="user-name">{{ item.guardName || 'Unassigned' }}</span>
                        <div class="user-email">Shift: {{ item.shiftCode }}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <span class="job-title-pill">{{ item.siteName }}</span>
                    <span class="staff-type-pill" *ngIf="item.postName">{{ item.postName }}</span>
                  </td>
                  <td>
                    <span class="rate-text">{{ item.startsAtUtc | date:'d MMM, HH:mm' }} &ndash; {{ item.endsAtUtc | date:'HH:mm' }}</span>
                    <div
                      *ngIf="item.extraMinutesRequested > 0"
                      style="display: inline-flex; align-items: center; gap: 4px; margin-top: 4px; background: #fef3c7; color: #92400e; border: 1px solid #fcd34d; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700;"
                    >
                      <span class="material-symbols-outlined" style="font-size: 13px;">more_time</span>
                      <span>Extended +{{ item.extraMinutesRequested }}m (until {{ (item.effectiveEndsAtUtc || item.endsAtUtc) | date:'HH:mm' }})</span>
                    </div>
                  </td>
                  <td>
                    <span
                      class="punctuality-pill"
                      [class.good]="!!item.clockInUtc"
                      [class.warning]="!item.clockInUtc"
                    >
                      {{ item.clockInUtc ? ('Clocked In: ' + (item.clockInUtc | date:'HH:mm')) : (item.isMissedClockIn ? 'Missed (>15m)' : 'Awaiting Clock-In') }}
                    </span>
                  </td>
                  <td>
                    <span
                      class="punctuality-pill"
                      [class.good]="item.isGeofenceVerified"
                      [class.warning]="!item.isGeofenceVerified"
                    >
                      {{ item.isGeofenceVerified ? 'Geofence Verified' : (item.clockInUtc ? 'Out of Range' : 'GPS Standby') }}
                    </span>
                  </td>
                  <td style="text-align: right;">
                    <div class="actions-group">
                      <button
                        *ngIf="item.guardId"
                        type="button"
                        class="btn-action-sm"
                        (click)="openNotifyModal(item)"
                        title="Send Push, Email, WhatsApp, or SMS Alert"
                      >
                        <span class="material-symbols-outlined">notifications_active</span>
                        <span>Notify</span>
                      </button>
                      <a [routerLink]="['/workforce/console/shifts', item.shiftId, 'report']" class="btn-action-sm" title="View Shift Duty Report">
                        <span class="material-symbols-outlined">assignment</span>
                        <span>Report</span>
                      </a>
                    </div>
                  </td>
                </tr>
                <tr *ngIf="filteredActiveDuty.length === 0">
                  <td colspan="6" class="empty-cell">
                    <div class="empty-roster-box">
                      <span class="material-symbols-outlined">sensors</span>
                      <h4>No Staff Currently Active On Duty</h4>
                      <p>There are no staff members clocked in or on an active shift at this moment.</p>
                      <div style="display:flex; gap:10px; justify-content:center; margin-top:8px;">
                        <a routerLink="/workforce/console/shifts" class="btn btn-outline">
                          <span class="material-symbols-outlined">event_note</span>
                          <span>View Shift Manager</span>
                        </a>
                        <a *ozCanEdit="'bcp-staff-rota'" routerLink="/workforce/console/schedule/create" class="btn btn-primary">
                          <span class="material-symbols-outlined">add</span>
                          <span>Schedule Shift</span>
                        </a>
                      </div>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </ng-container>

      <!-- Multi-Channel Notify Active Staff Modal -->
      <div class="modal-backdrop" *ngIf="showNotifyModal" (click)="showNotifyModal = false">
        <div class="modal-card" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <div class="modal-title-group">
              <span class="material-symbols-outlined text-blue">campaign</span>
              <div>
                <h3>{{ notifyTarget ? ('Notify On-Duty Staff: ' + notifyTarget.guardName) : 'Broadcast Alert to All Active On-Duty Staff' }}</h3>
                <p class="modal-subtitle">Dispatch instant alert via Push Notification, Email, WhatsApp, or SMS.</p>
              </div>
            </div>
            <button type="button" class="btn-close" (click)="showNotifyModal = false">&times;</button>
          </div>
          <div class="modal-body">
            <div class="form-group">
              <label class="form-label">Delivery Channels</label>
              <div style="display:flex; gap:14px; flex-wrap:wrap; padding:8px 0;">
                <label style="display:inline-flex; align-items:center; gap:6px; font-size:13px; font-weight:600; cursor:pointer;">
                  <input type="checkbox" [(ngModel)]="notifyForm.sendPush" />
                  <span>Push / In-App</span>
                </label>
                <label style="display:inline-flex; align-items:center; gap:6px; font-size:13px; font-weight:600; cursor:pointer;">
                  <input type="checkbox" [(ngModel)]="notifyForm.sendEmail" />
                  <span>Email</span>
                </label>
                <label style="display:inline-flex; align-items:center; gap:6px; font-size:13px; font-weight:600; cursor:pointer;">
                  <input type="checkbox" [(ngModel)]="notifyForm.sendWhatsApp" />
                  <span>WhatsApp</span>
                </label>
                <label style="display:inline-flex; align-items:center; gap:6px; font-size:13px; font-weight:600; cursor:pointer;">
                  <input type="checkbox" [(ngModel)]="notifyForm.sendSms" />
                  <span>SMS</span>
                </label>
              </div>
            </div>

            <div class="form-group">
              <label class="form-label">Alert Subject / Title *</label>
              <input
                type="text"
                class="form-control"
                [(ngModel)]="notifyForm.title"
                placeholder="e.g. Urgent Duty Welfare Check & Site Update"
              />
            </div>

            <div class="form-group">
              <label class="form-label">Message Content *</label>
              <textarea
                class="form-control"
                rows="4"
                [(ngModel)]="notifyForm.message"
                placeholder="Enter operational instructions or welfare check request for on-duty personnel..."
              ></textarea>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline" (click)="showNotifyModal = false">Cancel</button>
            <button type="button" class="btn btn-primary" [disabled]="isDispatchingNotify" (click)="sendActiveNotification()">
              <span class="material-symbols-outlined" *ngIf="!isDispatchingNotify">send</span>
              <span>{{ isDispatchingNotify ? 'Dispatching...' : 'Send Notification' }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- 5. Rate Member Modal -->
      <div class="modal-backdrop" *ngIf="showRateModal" (click)="showRateModal = false">
        <div class="modal-card" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <div class="modal-title-group">
              <span class="material-symbols-outlined text-amber">rate_review</span>
              <div>
                <h3>Submit Duty Rating: {{ targetMember?.fullName }}</h3>
                <p class="modal-subtitle">Record supervisor scorecard and punctuality feedback for completed duty.</p>
              </div>
            </div>
            <button type="button" class="btn-close" (click)="showRateModal = false">&times;</button>
          </div>

          <div class="modal-body">
            <div class="form-group">
              <label class="form-label">Overall Performance Rating</label>
              <div class="star-rating-selector">
                <span
                  *ngFor="let star of [1,2,3,4,5]"
                  class="material-symbols-outlined star-select-icon"
                  [class.active]="star <= ratingForm.ratingStars"
                  (click)="ratingForm.ratingStars = star"
                >
                  {{ star <= ratingForm.ratingStars ? 'star' : 'star_border' }}
                </span>
                <span class="star-score-text">{{ ratingForm.ratingStars }} of 5 Stars</span>
              </div>
            </div>

            <div class="form-group">
              <label class="form-label">Punctuality Score</label>
              <select class="form-control" [(ngModel)]="ratingForm.punctualityScore">
                <option [value]="5">5 - Arrived Early / Prompt</option>
                <option [value]="4">4 - On-Time (Within Grace)</option>
                <option [value]="3">3 - Slight Delay (5-10m)</option>
                <option [value]="2">2 - Moderately Late (10-20m)</option>
                <option [value]="1">1 - Severely Late / Poor</option>
              </select>
            </div>

            <div class="form-group">
              <label class="form-label">Supervisory Feedback &amp; Notes</label>
              <textarea
                class="form-control"
                rows="3"
                [(ngModel)]="ratingForm.feedbackNotes"
                placeholder="Record qualitative performance feedback..."
              ></textarea>
            </div>
          </div>

          <div class="modal-footer">
            <button type="button" class="btn btn-outline" (click)="showRateModal = false">Cancel</button>
            <button type="button" class="btn btn-primary" (click)="saveRating()" [disabled]="isSubmitting">
              <span class="material-symbols-outlined" *ngIf="!isSubmitting">save</span>
              <span>{{ isSubmitting ? 'Saving...' : 'Submit Rating' }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- 7. Contextual Info Guide Modal (i) -->
      <div class="modal-backdrop" *ngIf="showInfoModal" (click)="showInfoModal = false">
        <div class="modal-card modal-large" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <div class="modal-title-group">
              <span class="material-symbols-outlined text-blue">info</span>
              <div>
                <h3>Workforce Analytics &amp; Staff Intelligence Guide</h3>
                <p class="modal-subtitle">How shifts, attendance metrics, and compliance scorecards are computed.</p>
              </div>
            </div>
            <button type="button" class="btn-close" (click)="showInfoModal = false">&times;</button>
          </div>

          <div class="modal-body info-guide-body">
            <div class="info-guide-section">
              <h4><span class="material-symbols-outlined text-blue">monitoring</span> Real-Time Fulfillment &amp; Spend</h4>
              <p>
                <strong>Shift Fulfillment Rate:</strong> Evaluates the ratio between total planned shifts and fulfilled shifts. Maintains a 95% threshold for operational SLA compliance.
              </p>
              <p>
                <strong>Gross Labor Spend:</strong> Computes the real-time monetary liability based on confirmed clocked hours multiplied by each staff member's designated hourly rate.
              </p>
            </div>

            <div class="info-guide-section">
              <h4><span class="material-symbols-outlined text-green">verified</span> Punctuality &amp; Geofence Adherence</h4>
              <p>
                <strong>Clock-In Grace Period:</strong> Clock-ins within 5 minutes of designated shift start times are recognized as 100% on-time.
              </p>
              <p>
                <strong>Geofence Coordinates:</strong> Every attendance timestamp captures device latitude and longitude, validating physical proximity against the client site's arbitrary geofence perimeter.
              </p>
            </div>

            <div class="info-guide-section">
              <h4><span class="material-symbols-outlined text-purple">badge</span> Staff Performance Scorecards</h4>
              <p>
                Supervisors can record post-duty performance ratings (1 to 5 stars) alongside qualitative notes. Aggregate scores update live on the staff member's duty card.
              </p>
            </div>
          </div>

          <div class="modal-footer">
            <button type="button" class="btn btn-primary" (click)="showInfoModal = false">Got it</button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .bcp-page-container {
      display: flex;
      flex-direction: column;
      gap: 24px;
      padding: 0 4px 32px 4px;
    }

    /* Page Header */
    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 16px;
      background: var(--md-sys-color-surface, #ffffff);
      padding: 18px 22px;
      border-radius: 14px;
      border: 1px solid var(--md-sys-color-outline, #e2e8f0);
      box-shadow: 0 2px 10px rgba(0,0,0,0.02);
    }
    .breadcrumb {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      color: #64748b;
      margin-bottom: 6px;
    }
    .breadcrumb a {
      color: #0050e5;
      text-decoration: none;
      font-weight: 600;
    }
    .breadcrumb .sep {
      color: #cbd5e1;
    }
    .breadcrumb .current {
      color: #334155;
      font-weight: 600;
    }
    .title-row {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 4px;
      flex-wrap: wrap;
    }
    .title-row h1 {
      font-size: 26px;
      font-weight: 800;
      color: var(--md-sys-color-on-surface, #0f172a);
      margin: 0;
      letter-spacing: -0.5px;
    }
    .badge-suite {
      font-size: 11px;
      font-weight: 700;
      background: #eff6ff;
      color: #0050e5;
      padding: 3px 10px;
      border-radius: 20px;
      border: 1px solid #bfdbfe;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }
    .info-trigger-btn {
      background: none;
      border: none;
      padding: 0;
      cursor: pointer;
      color: #64748b;
      display: inline-flex;
      align-items: center;
      transition: color 0.2s;
    }
    .info-trigger-btn:hover {
      color: #0050e5;
    }
    .subtitle {
      color: #64748b;
      font-size: 14px;
      margin: 0;
    }
    .header-actions {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }

    /* Buttons */
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      height: 34px;
      padding: 0 12px;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
      flex-shrink: 0;
      cursor: pointer;
      text-decoration: none;
      transition: all 0.15s ease;
    }
    .btn .material-symbols-outlined {
      font-size: 16px;
    }
    .btn-primary {
      background: #0050e5;
      color: #ffffff;
      border: 1px solid #0050e5;
    }
    .btn-primary:hover:not(:disabled) {
      background: #003ebd;
      transform: translateY(-1px);
      box-shadow: 0 4px 12px rgba(0, 80, 229, 0.25);
    }
    .btn-primary:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
    .btn-outline {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      color: #334155;
    }
    .btn-outline:hover {
      background: #f8fafc;
      border-color: #94a3b8;
    }
    .spin {
      animation: spin 1s linear infinite;
    }
    @keyframes spin {
      100% { transform: rotate(360deg); }
    }

    /* Metrics Grid */
    .metrics-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 18px;
    }
    .metric-card {
      background: var(--md-sys-color-surface, #ffffff);
      border: 1px solid var(--md-sys-color-outline, #e2e8f0);
      border-radius: 16px;
      padding: 20px;
      box-shadow: 0 4px 15px rgba(0,0,0,0.02);
      display: flex;
      flex-direction: column;
      transition: transform 0.2s, box-shadow 0.2s, border-color 0.2s;
    }
    .metric-card.clickable {
      cursor: pointer;
    }
    .metric-card.clickable:hover {
      transform: translateY(-3px);
      box-shadow: 0 10px 25px rgba(0, 80, 229, 0.12);
      border-color: #0050e5;
    }
    .card-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }
    .card-icon {
      width: 44px;
      height: 44px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #ffffff;
    }
    .bg-blue { background: linear-gradient(135deg, #0050e5, #3b82f6); }
    .bg-green { background: linear-gradient(135deg, #16a34a, #22c55e); }
    .bg-teal { background: linear-gradient(135deg, #0d9488, #14b8a6); }
    .bg-amber { background: linear-gradient(135deg, #d97706, #f59e0b); }
    .bg-purple { background: linear-gradient(135deg, #9333ea, #a855f7); }

    .card-chip {
      font-size: 11px;
      font-weight: 700;
      padding: 3px 8px;
      border-radius: 6px;
      text-transform: uppercase;
      letter-spacing: 0.3px;
    }
    .chip-blue { background: #eff6ff; color: #1d4ed8; }
    .chip-teal { background: #f0fdf4; color: #15803d; }
    .chip-amber { background: #fffbeb; color: #b45309; }
    .chip-purple { background: #faf5ff; color: #7e22ce; }
    .live-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .live-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #16a34a;
      display: inline-block;
      animation: pulse 1.5s infinite;
    }
    @keyframes pulse {
      0% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.4; transform: scale(0.85); }
      100% { opacity: 1; transform: scale(1); }
    }

    .card-value {
      font-size: 28px;
      font-weight: 800;
      color: var(--md-sys-color-on-surface, #0f172a);
      line-height: 1.2;
    }
    .card-label {
      font-size: 13px;
      font-weight: 600;
      color: #64748b;
      margin-top: 2px;
      margin-bottom: 10px;
    }
    .card-progress-track {
      height: 6px;
      background: #f1f5f9;
      border-radius: 4px;
      overflow: hidden;
      margin-bottom: 8px;
    }
    .card-progress-bar {
      height: 100%;
      border-radius: 4px;
      transition: width 0.4s ease;
    }
    .card-sub-info {
      font-size: 12px;
      color: #64748b;
    }

    /* Analytics Row */
    .analytics-row {
      display: flex;
      gap: 20px;
      flex-wrap: wrap;
    }
    .flex-3 { flex: 3 1 480px; }
    .flex-2 { flex: 2 1 340px; }

    .analytics-card {
      background: var(--md-sys-color-surface, #ffffff);
      border: 1px solid var(--md-sys-color-outline, #e2e8f0);
      border-radius: 16px;
      padding: 24px;
      box-shadow: 0 4px 15px rgba(0,0,0,0.02);
      display: flex;
      flex-direction: column;
      transition: transform 0.2s, box-shadow 0.2s, border-color 0.2s;
    }
    .analytics-card.clickable {
      cursor: pointer;
    }
    .analytics-card.clickable:hover {
      border-color: #0050e5;
      box-shadow: 0 8px 24px rgba(0, 80, 229, 0.08);
      transform: translateY(-2px);
    }
    .card-header-bar {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 20px;
      gap: 12px;
    }
    .card-header-bar h3 {
      font-size: 17px;
      font-weight: 800;
      color: #0f172a;
      margin: 0 0 4px 0;
    }
    .card-sub {
      font-size: 13px;
      color: #64748b;
      margin: 0;
    }
    .counter-pill {
      font-size: 12px;
      font-weight: 700;
      background: #f1f5f9;
      color: #334155;
      padding: 4px 12px;
      border-radius: 12px;
      border: 1px solid #e2e8f0;
      white-space: nowrap;
    }

    /* Venue Bars */
    .venue-bars-list {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .venue-title-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 6px;
      font-size: 13px;
      flex-wrap: wrap;
      gap: 6px;
    }
    .venue-name {
      font-weight: 700;
      color: #1e293b;
    }
    .venue-stats {
      color: #64748b;
    }
    .venue-stats .bullet {
      margin: 0 4px;
      color: #cbd5e1;
    }
    .venue-track {
      height: 8px;
      background: #f1f5f9;
      border-radius: 4px;
      overflow: hidden;
    }
    .venue-fill {
      height: 100%;
      background: linear-gradient(90deg, #0050e5, #3b82f6);
      border-radius: 4px;
      transition: width 0.4s ease;
    }
    .venue-empty-state {
      text-align: center;
      padding: 40px 20px;
      color: #94a3b8;
    }
    .venue-empty-state .material-symbols-outlined {
      font-size: 44px;
      color: #cbd5e1;
      margin-bottom: 8px;
    }
    .venue-empty-state h4 {
      font-size: 15px;
      font-weight: 700;
      color: #475569;
      margin: 0 0 4px 0;
    }
    .venue-empty-state p {
      font-size: 13px;
      color: #94a3b8;
      margin: 0;
    }

    /* Compliance Metric Boxes (Clean 2x2 Grid) */
    .compliance-cards-grid {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 12px;
    }
    .compliance-metric-box {
      padding: 16px;
      border-radius: 12px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 10px;
      border: 1px solid transparent;
      transition: transform 0.2s, box-shadow 0.2s, filter 0.2s;
    }
    .compliance-metric-box.clickable {
      cursor: pointer;
    }
    .compliance-metric-box.clickable:hover {
      transform: translateY(-2px);
      box-shadow: 0 6px 16px rgba(0, 0, 0, 0.08);
      filter: brightness(0.97);
    }
    .compliance-box-top {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .compliance-box-top .material-symbols-outlined {
      font-size: 20px;
      flex-shrink: 0;
    }
    .compliance-title {
      font-size: 12px;
      font-weight: 700;
      line-height: 1.3;
    }
    .compliance-count {
      font-size: 26px;
      font-weight: 800;
    }
    .box-green {
      background: #f0fdf4;
      border-color: #bbf7d0;
      color: #166534;
    }
    .box-amber {
      background: #fffbeb;
      border-color: #fde68a;
      color: #92400e;
    }
    .box-rose {
      background: #fff1f2;
      border-color: #fecdd3;
      color: #9f1239;
    }
    .box-muted {
      background: #f8fafc;
      border-color: #e2e8f0;
      color: #475569;
    }

    /* CMS Card & Table */
    .cms-card {
      background: var(--md-sys-color-surface, #ffffff);
      border: 1px solid var(--md-sys-color-outline, #e2e8f0);
      border-radius: 16px;
      box-shadow: 0 4px 15px rgba(0,0,0,0.02);
      overflow: hidden;
    }
    .table-toolbar {
      padding: 20px 24px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      border-bottom: 1px solid #e2e8f0;
      flex-wrap: wrap;
    }
    .toolbar-left {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .toolbar-left h3 {
      font-size: 17px;
      font-weight: 800;
      color: #0f172a;
      margin: 0;
    }
    .count-badge {
      font-size: 12px;
      font-weight: 700;
      background: #eff6ff;
      color: #0050e5;
      padding: 3px 10px;
      border-radius: 12px;
      border: 1px solid #bfdbfe;
    }
    .toolbar-right {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .search-input-box {
      position: relative;
      display: flex;
      align-items: center;
    }
    .search-input-box .material-symbols-outlined {
      position: absolute;
      left: 12px;
      color: #94a3b8;
      font-size: 18px;
    }
    .search-input {
      padding: 8px 32px 8px 36px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-size: 13px;
      width: 240px;
      outline: none;
      transition: border-color 0.2s;
    }
    .search-input:focus {
      border-color: #0050e5;
      box-shadow: 0 0 0 3px rgba(0, 80, 229, 0.1);
    }
    .clear-search-btn {
      position: absolute;
      right: 10px;
      background: none;
      border: none;
      font-size: 18px;
      color: #94a3b8;
      cursor: pointer;
    }
    .filter-dropdown {
      padding: 8px 12px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-size: 13px;
      color: #334155;
      background: #ffffff;
      outline: none;
    }

    .table-responsive {
      overflow-x: auto;
    }
    .cms-table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;
    }
    .cms-table thead th {
      background: #f8fafc;
      padding: 14px 20px;
      font-size: 11px;
      font-weight: 700;
      color: #64748b;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      border-bottom: 1px solid #e2e8f0;
      white-space: nowrap;
    }
    .cms-table tbody tr {
      border-bottom: 1px solid #f1f5f9;
      transition: background 0.15s;
    }
    .cms-table tbody tr:hover {
      background: #f8fafc;
    }
    .cms-table tbody td {
      padding: 16px 20px;
      font-size: 13px;
      color: #334155;
      vertical-align: middle;
    }

    .staff-user-cell {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 200px;
    }
    .avatar-circle {
      width: 40px;
      height: 40px;
      border-radius: 50%;
      background: #eff6ff;
      color: #0050e5;
      font-weight: 700;
      font-size: 13px;
      display: flex;
      align-items: center;
      justify-content: center;
      border: 1.5px solid #bfdbfe;
      flex-shrink: 0;
      overflow: hidden;
      position: relative;
    }
    .avatar-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: 50%;
      display: block;
    }
    .avatar-icon {
      font-size: 22px;
      color: #0050e5;
      display: flex;
      align-items: center;
      justify-content: center;
      line-height: 1;
    }
    .user-name {
      font-weight: 700;
      color: #0f172a;
    }
    .user-email {
      font-size: 12px;
      color: #64748b;
    }
    .job-title-pill {
      display: inline-block;
      font-size: 12px;
      font-weight: 600;
      background: #f1f5f9;
      color: #0050e5;
      padding: 4px 10px;
      border-radius: 6px;
      border: 1px solid #e2e8f0;
    }
    .staff-type-pill {
      display: inline-block;
      font-size: 11px;
      font-weight: 700;
      padding: 3px 8px;
      border-radius: 6px;
      margin-left: 6px;
      background: #eff6ff;
      color: #0050e5;
      border: 1px solid #dbeafe;
    }
    .staff-type-pill.type-temp {
      background: #fef3c7;
      color: #d97706;
      border-color: #fde68a;
    }
    .staff-type-pill.type-contract {
      background: #f5f3ff;
      color: #7c3aed;
      border-color: #ddd6fe;
    }
    .rate-text {
      font-weight: 600;
      color: #0f172a;
    }
    .shifts-count {
      font-weight: 700;
      color: #334155;
    }
    .rating-display {
      display: flex;
      align-items: center;
      gap: 4px;
    }
    .star-icon {
      color: #f59e0b;
      font-size: 18px;
    }
    .ratings-sub {
      font-size: 12px;
      color: #94a3b8;
    }
    .punctuality-pill {
      display: inline-block;
      font-size: 12px;
      font-weight: 700;
      padding: 3px 10px;
      border-radius: 12px;
    }
    .punctuality-pill.good {
      background: #f0fdf4;
      color: #15803d;
      border: 1px solid #bbf7d0;
    }
    .punctuality-pill.warning {
      background: #fffbeb;
      color: #b45309;
      border: 1px solid #fde68a;
    }

    .actions-group {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      justify-content: flex-end;
    }
    .btn-action-sm {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 14px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-size: 12.5px;
      font-weight: 600;
      color: #334155;
      cursor: pointer;
      text-decoration: none;
      transition: all 0.2s;
      white-space: nowrap;
    }
    .btn-action-sm .material-symbols-outlined {
      font-size: 16px;
      color: #0050e5;
    }
    .btn-action-sm:hover {
      background: #eff6ff;
      border-color: #0050e5;
      color: #0050e5;
      box-shadow: 0 2px 6px rgba(0, 80, 229, 0.08);
    }

    .empty-cell {
      text-align: center;
      padding: 48px 20px !important;
    }
    .empty-roster-box {
      max-width: 440px;
      margin: 0 auto;
      color: #64748b;
    }
    .empty-roster-box .material-symbols-outlined {
      font-size: 48px;
      color: #cbd5e1;
      margin-bottom: 8px;
    }
    .empty-roster-box h4 {
      font-size: 16px;
      font-weight: 800;
      color: #1e293b;
      margin: 0 0 6px 0;
    }
    .empty-roster-box p {
      font-size: 13px;
      color: #64748b;
      margin: 0 0 16px 0;
      line-height: 1.5;
    }

    /* Modals */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.6);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 2000;
      padding: 20px;
    }
    .modal-card {
      background: #ffffff;
      border-radius: 16px;
      width: 100%;
      max-width: 520px;
      box-shadow: 0 25px 60px rgba(0,0,0,0.3);
      overflow: hidden;
      animation: modalSlide 0.2s ease-out;
    }
    .modal-card.modal-large {
      max-width: 640px;
    }
    @keyframes modalSlide {
      from { transform: translateY(12px); opacity: 0; }
      to { transform: translateY(0); opacity: 1; }
    }
    .modal-header {
      padding: 20px 24px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 1px solid #e2e8f0;
    }
    .modal-title-group {
      display: flex;
      align-items: flex-start;
      gap: 12px;
    }
    .modal-title-group .material-symbols-outlined {
      font-size: 26px;
      margin-top: 2px;
    }
    .text-blue { color: #0050e5; }
    .text-amber { color: #d97706; }
    .modal-title-group h3 {
      font-size: 18px;
      font-weight: 800;
      color: #0f172a;
      margin: 0 0 4px 0;
    }
    .modal-subtitle {
      font-size: 13px;
      color: #64748b;
      margin: 0;
    }
    .btn-close {
      background: none;
      border: none;
      font-size: 24px;
      color: #94a3b8;
      cursor: pointer;
      line-height: 1;
    }
    .btn-close:hover {
      color: #334155;
    }
    .modal-body {
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      max-height: 70vh;
      overflow-y: auto;
    }
    .form-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .form-row-dual {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
    }
    .form-label {
      font-size: 13px;
      font-weight: 700;
      color: #334155;
    }
    .form-label .required {
      color: #ef4444;
    }
    .form-control {
      padding: 10px 14px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-size: 13.5px;
      color: #0f172a;
      outline: none;
      transition: border-color 0.2s;
      font-family: inherit;
    }
    .form-control:focus {
      border-color: #0050e5;
      box-shadow: 0 0 0 3px rgba(0, 80, 229, 0.1);
    }
    .star-rating-selector {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .star-select-icon {
      font-size: 32px;
      color: #cbd5e1;
      cursor: pointer;
      transition: color 0.15s;
    }
    .star-select-icon.active {
      color: #f59e0b;
    }
    .star-score-text {
      font-size: 13px;
      font-weight: 700;
      color: #334155;
      margin-left: 8px;
    }
    .modal-footer {
      padding: 16px 24px;
      background: #f8fafc;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: flex-end;
      gap: 12px;
    }

    /* Info Guide */
    .info-guide-body {
      gap: 20px;
    }
    .info-guide-section h4 {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 15px;
      font-weight: 700;
      color: #0f172a;
      margin: 0 0 6px 0;
    }
    .info-guide-section p {
      font-size: 13px;
      color: #475569;
      line-height: 1.55;
      margin: 0 0 6px 0;
    }

    /* Loading state */
    .loading-state-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 60px 20px;
      text-align: center;
      color: #64748b;
    }
    .spinner-ring {
      width: 36px;
      height: 36px;
      border: 3px solid #e2e8f0;
      border-top-color: #0050e5;
      border-radius: 50%;
      margin: 0 auto 16px auto;
      animation: spin 0.8s linear infinite;
    }

    /* Mobile & Tablet Responsiveness */
    @media (max-width: 900px) {
      .page-header {
        flex-direction: column;
        gap: 16px;
        padding: 20px;
      }
      .header-actions {
        width: 100%;
        justify-content: flex-start;
      }
      .analytics-row {
        flex-direction: column;
      }
      .flex-3, .flex-2 {
        flex: 1 1 100%;
      }
      .table-toolbar {
        flex-direction: column;
        align-items: flex-start;
      }
      .toolbar-right {
        width: 100%;
      }
      .search-input-box, .search-input {
        width: 100%;
      }
      .filter-dropdown {
        width: 100%;
      }
    }

    /* Next 5 Upcoming Shifts Card */
    .upcoming-shifts-card {
      background: var(--md-sys-color-surface, #ffffff);
      border: 1px solid var(--md-sys-color-outline, #e2e8f0);
      border-radius: 16px;
      padding: 24px;
      box-shadow: 0 4px 15px rgba(0, 0, 0, 0.02);
      display: flex;
      flex-direction: column;
      margin-bottom: 24px;
    }
    .header-bar-left {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .header-bar-right {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .header-icon-box {
      width: 42px;
      height: 42px;
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #eff6ff;
      flex-shrink: 0;
    }
    .upcoming-loading {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      padding: 36px 20px;
      color: #64748b;
      font-size: 13.5px;
    }
    .upcoming-empty {
      text-align: center;
      padding: 40px 20px;
      color: #64748b;
    }
    .upcoming-empty .empty-icon {
      font-size: 40px;
      color: #94a3b8;
      margin-bottom: 8px;
    }
    .upcoming-empty h4 {
      font-size: 15px;
      font-weight: 700;
      color: #1e293b;
      margin: 0 0 4px;
    }
    .upcoming-empty p {
      font-size: 13px;
      margin: 0 0 16px;
    }
    .upcoming-shifts-table-wrap {
      overflow-x: auto;
      border: 1px solid #f1f5f9;
      border-radius: 12px;
    }
    .upcoming-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    .upcoming-table th {
      background: #f8fafc;
      padding: 10px 14px;
      text-align: left;
      font-size: 11px;
      font-weight: 700;
      color: #64748b;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      border-bottom: 1px solid #e2e8f0;
      white-space: nowrap;
    }
    .upcoming-table td {
      padding: 13px 14px;
      border-bottom: 1px solid #f1f5f9;
      vertical-align: middle;
    }
    .upcoming-table tbody tr:hover {
      filter: brightness(0.985);
    }
    .upcoming-table tbody tr.shift-row-upcoming {
      background: #f0f7ff;
      border-left: 4px solid #3b82f6;
    }
    .upcoming-table tbody tr.shift-row-open {
      background: #fffbeb;
      border-left: 4px solid #f59e0b;
    }
    .upcoming-table tbody tr.shift-row-active {
      background: #ecfeff;
      border-left: 4px solid #06b6d4;
    }
    .upcoming-table tbody tr.shift-row-completed {
      background: #ecfdf5;
      border-left: 4px solid #10b981;
    }
    .upcoming-table tbody tr.shift-row-missed {
      background: #fef2f2;
      border-left: 4px solid #ef4444;
    }
    .upcoming-table tbody tr.shift-row-cancelled {
      background: #fff1f2;
      border-left: 4px solid #e11d48;
      opacity: 0.88;
    }
    .upcoming-table tbody tr.shift-row-cancelled .shift-code-label,
    .upcoming-table tbody tr.shift-row-cancelled .venue-name-bold {
      text-decoration: line-through;
      color: #64748b;
    }
    .shift-code-group {
      display: flex;
      align-items: center;
      gap: 8px;
      white-space: nowrap;
    }
    .shift-idx-badge {
      font-size: 11px;
      font-weight: 800;
      color: #64748b;
      background: #f1f5f9;
      padding: 2px 6px;
      border-radius: 6px;
    }
    .shift-code-label {
      color: #0f172a;
      font-weight: 700;
      font-size: 12.5px;
    }
    .shift-status-tag {
      font-size: 11px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 999px;
      white-space: nowrap;
    }
    .status-tag-scheduled { background: #eff6ff; color: #1d4ed8; }
    .status-tag-active { background: #ecfdf5; color: #047857; }
    .status-tag-completed { background: #dcfce7; color: #15803d; }
    .status-tag-open { background: #fef3c7; color: #b45309; }
    .status-tag-accepted { background: #f0fdf4; color: #15803d; }
    .status-tag-missed { background: #fee2e2; color: #b91c1c; }
    .status-tag-cancelled { background: #ffe4e6; color: #be123c; border: 1px solid #fecdd3; }
    .status-tag-pending { background: #f8fafc; color: #475569; }

    .venue-cell-info {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 160px;
    }
    .venue-name-bold {
      color: #0f172a;
      font-weight: 700;
    }
    .venue-post-line {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 11.5px;
      color: #0050e5;
      font-weight: 600;
    }
    .icon-post {
      font-size: 14px;
    }
    .timing-cell-info {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 170px;
    }
    .timing-date {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 12.5px;
      color: #1e293b;
    }
    .timing-hours {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 12px;
      color: #64748b;
    }
    .duration-pill {
      font-weight: 600;
      color: #475569;
    }
    .overnight-pill {
      background: #f5f3ff;
      color: #6d28d9;
      font-size: 10px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 4px;
    }
    .guard-cell-info {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 150px;
    }
    .guard-main-row {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .icon-guard {
      font-size: 16px;
      color: #0050e5;
    }
    .icon-guard.unassigned {
      color: #d97706;
    }
    .guard-name-text {
      font-weight: 600;
      color: #0f172a;
    }
    .guard-name-text.unassigned-text {
      color: #d97706;
      font-style: italic;
    }
    .headcount-badge {
      font-size: 11px;
      color: #64748b;
    }
    .headcount-badge .open-sub {
      color: #d97706;
      font-weight: 600;
    }
    .rate-cell-info {
      display: flex;
      flex-direction: column;
      gap: 2px;
      white-space: nowrap;
    }
    .rate-val {
      font-weight: 700;
      color: #0f172a;
    }
    .rate-unit {
      font-size: 11px;
      font-weight: 500;
      color: #64748b;
    }
    .rate-gross {
      font-size: 11px;
      color: #059669;
      font-weight: 600;
    }
    .action-btn-group {
      display: flex;
      justify-content: flex-end;
      gap: 6px;
    }
    .btn-xs {
      height: 28px;
      padding: 0 9px;
      font-size: 11.5px;
      gap: 4px;
    }
    .btn-xs .material-symbols-outlined {
      font-size: 14px;
    }

    @media (max-width: 600px) {
      .metrics-grid {
        grid-template-columns: 1fr;
      }
      .form-row-dual {
        grid-template-columns: 1fr;
      }
      .compliance-cards-grid {
        grid-template-columns: 1fr;
      }
    }
  `]
})
export class WorkforceAnalyticsComponent implements OnInit {
  isLoading = true;
  isSubmitting = false;
  analytics: any = null;
  staffMembers: any[] = [];
  liveDutyFeed: any[] = [];
  upcomingShifts: any[] = [];
  isLoadingUpcomingShifts = false;

  get currencySymbol(): string {
    return this.analytics?.currencySymbol || '';
  }

  // Filter & Search states
  searchQuery = '';
  selectedRoleFilter = '';
  availableJobRoles: string[] = [];

  // Modals
  showRateModal = false;
  showInfoModal = false;
  targetMember: any = null;

  showNotifyModal = false;
  isDispatchingNotify = false;
  notifyTarget: any = null;
  notifyForm = {
    title: 'Urgent Duty Welfare Check & Site Update',
    message: 'Please confirm your current post status and check your workspace terminal for any updates.',
    sendPush: true,
    sendEmail: true,
    sendWhatsApp: false,
    sendSms: false
  };

  ratingForm = {
    shiftId: '00000000-0000-0000-0000-000000000000',
    ratingStars: 5,
    punctualityScore: 5,
    feedbackNotes: ''
  };

  constructor(
    private readonly workforceService: WorkforceService,
    private readonly toast: ToastService,
    private readonly router: Router,
    private readonly route: ActivatedRoute
  ) { }

  ngOnInit(): void {
    this.loadAll();
  }

  loadAll(): void {
    this.isLoading = true;
    this.loadJobRoles();
    this.loadLiveDuty();
    this.loadUpcomingShifts();
    this.workforceService.getAnalytics().subscribe({
      next: (res: any) => {
        if (res.isSuccess) {
          this.analytics = res.data;
        }
        this.loadMembers();
      },
      error: () => {
        this.loadMembers();
      }
    });
  }

  /**
   * Returns the highest requested/approved extra minutes across all staff assignments on a shift
   * (e.g., if 4 staff are assigned and their extensions are +0m, +30m, +60m, +120m, returns 120).
   */
  getShiftExtraMinutes(shift: any): number {
    if (!shift) return 0;
    const direct = Number(shift.extraMinutesApproved || shift.extraMinutesRequested || 0);
    const assignMax = Array.isArray(shift.assignments)
      ? shift.assignments.reduce((max: number, a: any) => {
          const val = Number(a?.extraMinutesApproved || a?.extraMinutesRequested || 0);
          return val > max ? val : max;
        }, 0)
      : 0;
    return Math.max(direct, assignMax);
  }

  /**
   * Returns the effective end timestamp (scheduled end + highest staff extra minutes) for a shift.
   */
  getShiftEffectiveEndDate(shift: any): Date | null {
    if (!shift?.endsAtUtc) return null;
    const extraMins = this.getShiftExtraMinutes(shift);
    return new Date(new Date(shift.endsAtUtc).getTime() + extraMins * 60 * 1000);
  }

  /**
   * Determines whether a shift is actively on duty (clocked in / InProgress and not clocked out).
   */
  isShiftActivelyOnDuty(shift: any): boolean {
    const st = (shift?.status || '').toLowerCase();
    return !this.isShiftDone(shift) && !this.isShiftCancelled(shift) && !shift?.isClockedOut &&
      (st === 'inprogress' || st === 'active' || !!shift?.isClockedIn || (!!shift?.clockInUtc && !shift?.clockOutUtc));
  }

  /**
   * Loads active (including extended) and upcoming operational shifts, excluding completed,
   * cancelled, missed, and non-active past shifts. Active shifts appear first.
   */
  loadUpcomingShifts(): void {
    this.isLoadingUpcomingShifts = true;
    this.workforceService.getShifts().subscribe({
      next: (res: any) => {
        this.isLoadingUpcomingShifts = false;
        const list = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
        this.upcomingShifts = list
          .filter((s: any) => {
            if (this.isShiftDone(s) || this.isShiftCancelled(s) || this.isShiftMissed(s)) return false;
            // Always keep currently active / clocked-in shifts (including extended shifts past original end time)
            if (this.isShiftActivelyOnDuty(s)) return true;
            // Keep upcoming shifts whose effective end time (including extra minutes) is still in the future
            const extraMs = this.getShiftExtraMinutes(s) * 60 * 1000;
            const effEnd = s.endsAtUtc ? new Date(s.endsAtUtc).getTime() + extraMs : 0;
            return effEnd > Date.now();
          })
          .sort((a: any, b: any) => {
            const aAct = this.isShiftActivelyOnDuty(a) ? 1 : 0;
            const bAct = this.isShiftActivelyOnDuty(b) ? 1 : 0;
            if (aAct !== bAct) return bAct - aAct;
            return new Date(a.startsAtUtc).getTime() - new Date(b.startsAtUtc).getTime();
          })
          .slice(0, 5);
      },
      error: () => {
        this.isLoadingUpcomingShifts = false;
      }
    });
  }

  isShiftDone(shift: any): boolean {
    const status = (shift?.status || '').toLowerCase();
    return status === 'completed' || status === 'done' || status === 'closed';
  }

  isOpenShift(shift: any): boolean {
    const assigned = this.getAssignedCount(shift);
    const req = this.getRequiredCount(shift);
    if (assigned < req) return true;
    return !shift?.assignedUserId || String(shift.assignedUserId).trim() === '' || (shift.status || '').toLowerCase() === 'open';
  }

  getAssignedCount(shift: any): number {
    if (typeof shift?.assignedCount === 'number') return shift.assignedCount;
    if (Array.isArray(shift?.assignments)) return shift.assignments.length;
    return shift?.assignedUserId ? 1 : 0;
  }

  getRequiredCount(shift: any): number {
    if (typeof shift?.requiredStaffCount === 'number' && shift.requiredStaffCount > 0) {
      return Math.floor(shift.requiredStaffCount);
    }
    return 1;
  }

  getOpenSlots(shift: any): number {
    if (typeof shift?.openSlotsRemaining === 'number') return shift.openSlotsRemaining;
    const req = this.getRequiredCount(shift);
    const assigned = this.getAssignedCount(shift);
    return Math.max(0, req - assigned);
  }

  /**
   * Determines whether a shift has been cancelled.
   *
   * @param shift Target shift record.
   * @returns True if the shift status is Cancelled.
   */
  isShiftCancelled(shift: any): boolean {
    return (shift?.status || '').toLowerCase() === 'cancelled';
  }

  /**
   * Determines whether a shift's effective end time (scheduled end + extra minutes) has already passed.
   *
   * @param shift Target shift record.
   * @returns True if the shift effective end time is in the past.
   */
  isShiftPast(shift: any): boolean {
    if (!shift?.endsAtUtc) return false;
    const extraMs = this.getShiftExtraMinutes(shift) * 60 * 1000;
    return (new Date(shift.endsAtUtc).getTime() + extraMs) < Date.now();
  }

  /**
   * Determines whether a past shift was missed (ended without completion, clock-in, or duty report).
   *
   * @param shift Target shift record.
   * @returns True if the shift is missed.
   */
  isShiftMissed(shift: any): boolean {
    if (this.isShiftCancelled(shift) || this.isShiftDone(shift)) return false;
    const st = (shift?.status || '').toLowerCase();
    if (st === 'missed' || st === 'noshow' || st === 'no-show') return true;
    return this.isShiftPast(shift) && !shift?.clockInUtc && !shift?.isClockedIn && !shift?.reportSubmittedAtUtc;
  }

  /**
   * Determines whether the Edit action should be visible for a shift.
   * Cancelled, completed, and past shifts are locked from editing.
   *
   * @param shift Target shift record.
   * @returns True if the shift can be edited.
   */
  canEditShift(shift: any): boolean {
    return !this.isShiftCancelled(shift) && !this.isShiftDone(shift) && !this.isShiftPast(shift);
  }

  /**
   * Computes the semantic row background CSS class for visual status separation.
   *
   * @param shift Target shift record.
   * @returns CSS class name for the table row.
   */
  getShiftRowClass(shift: any): string {
    if (this.isShiftCancelled(shift)) return 'shift-row-cancelled';
    if (this.isShiftDone(shift)) return 'shift-row-completed';
    if (this.isShiftActivelyOnDuty(shift)) return 'shift-row-active';
    if (this.isShiftPast(shift)) {
      const hasClockInOrReport = !!(shift?.clockInUtc || shift?.isClockedIn || shift?.reportContent || shift?.reportSubmissionUtc || shift?.reportSubmittedAtUtc);
      return hasClockInOrReport ? 'shift-row-completed' : 'shift-row-missed';
    }
    if (this.isShiftMissed(shift)) return 'shift-row-missed';
    const st = (shift?.status || '').toLowerCase();
    if (st === 'inprogress' || st === 'active') return 'shift-row-active';
    if (this.isOpenShift(shift)) return 'shift-row-open';
    return 'shift-row-upcoming';
  }

  getDisplayStatus(shift: any): string {
    if (this.isShiftCancelled(shift)) return 'Cancelled';
    if (this.isShiftDone(shift)) return 'Completed';
    if (this.isShiftActivelyOnDuty(shift)) return 'On Duty';
    if (this.isShiftPast(shift)) {
      const hasClockInOrReport = !!(shift?.clockInUtc || shift?.isClockedIn || shift?.reportContent || shift?.reportSubmissionUtc || shift?.reportSubmittedAtUtc);
      return hasClockInOrReport ? 'Completed' : 'Missed';
    }
    if (this.isShiftMissed(shift)) return 'Missed';
    const st = (shift?.status || '').toLowerCase();
    if (st === 'inprogress' || st === 'active') return 'On Duty';
    if (st === 'claimpending' || st === 'pendingclaim') return 'Claim Pending';
    if (this.isOpenShift(shift)) return 'Open Shift';
    if (shift?.isConfirmedByGuard || st === 'confirmed') return 'Accepted';
    if (shift?.assignmentMode === 'Mandatory') return 'Mandatory';
    return 'Scheduled';
  }

  getShiftStatusTagClass(shift: any): string {
    const display = this.getDisplayStatus(shift);
    switch (display) {
      case 'Cancelled': return 'status-tag-cancelled';
      case 'Completed': return 'status-tag-completed';
      case 'Missed': return 'status-tag-missed';
      case 'On Duty': return 'status-tag-active';
      case 'Accepted': return 'status-tag-accepted';
      case 'Open Shift': return 'status-tag-open';
      case 'Claim Pending': return 'status-tag-open';
      default: return 'status-tag-scheduled';
    }
  }

  getShiftStaffDisplay(shift: any): string {
    if (shift.assignedGuardName && shift.assignedGuardName.trim()) {
      return shift.assignedGuardName.trim();
    }
    if (Array.isArray(shift.assignments) && shift.assignments.length > 0) {
      const names = shift.assignments.map((a: any) => a.fullName || a.userName || a.userEmail).filter(Boolean);
      if (names.length > 0) return names.join(', ');
    }
    if (shift.assignedUserName && shift.assignedUserName.trim()) {
      return shift.assignedUserName.trim();
    }
    return 'Unassigned / Open Slot';
  }

  getShiftDurationHours(shift: any): string {
    if (shift.plannedDurationHours) return `${shift.plannedDurationHours}h`;
    if (shift.startsAtUtc && shift.endsAtUtc) {
      const ms = new Date(shift.endsAtUtc).getTime() - new Date(shift.startsAtUtc).getTime();
      if (ms > 0) {
        const hrs = Math.round((ms / (1000 * 60 * 60)) * 10) / 10;
        return `${hrs}h`;
      }
    }
    return '';
  }

  loadLiveDuty(): void {
    this.workforceService.getLiveDutyMonitor().subscribe({
      next: (res: any) => {
        this.liveDutyFeed = Array.isArray(res?.data) ? res.data : [];
      },
      error: () => {}
    });
  }

  /**
   * Returns active on-duty staff members (excluding already clocked-out or completed shifts),
   * sorted so actively clocked-in personnel appear first.
   */
  get filteredActiveDuty(): any[] {
    const active = this.liveDutyFeed
      .filter(i =>
        !i.clockOutUtc &&
        i.shiftStatus !== 'Completed' &&
        i.shiftStatus !== 'Cancelled' &&
        (i.guardId || i.clockInUtc) &&
        (i.clockInUtc || i.shiftStatus === 'InProgress' || i.shiftStatus === 'Scheduled' || i.shiftStatus === 'Confirmed')
      )
      .sort((a, b) => {
        const aIn = a.clockInUtc ? 1 : 0;
        const bIn = b.clockInUtc ? 1 : 0;
        return bIn - aIn;
      });
    if (!this.searchQuery || !this.searchQuery.trim()) return active;
    const q = this.searchQuery.toLowerCase().trim();
    return active.filter(i =>
      (i.guardName || '').toLowerCase().includes(q) ||
      (i.siteName || '').toLowerCase().includes(q) ||
      (i.postName || '').toLowerCase().includes(q) ||
      (i.shiftCode || '').toLowerCase().includes(q)
    );
  }

  openNotifyModal(item: any | null): void {
    this.notifyTarget = item;
    this.notifyForm = {
      title: item ? `Duty Check: ${item.siteName} (${item.shiftCode})` : 'Urgent Duty Broadcast — All Active Staff',
      message: item
        ? `Hello ${item.guardName}, please confirm your status at ${item.siteName} (${item.postName || 'Assigned Post'}).`
        : 'Attention all on-duty personnel: Please confirm your post status and review your shift instructions.',
      sendPush: true,
      sendEmail: true,
      sendWhatsApp: false,
      sendSms: false
    };
    this.showNotifyModal = true;
  }

  sendActiveNotification(): void {
    if (!this.notifyForm.title.trim() || !this.notifyForm.message.trim()) {
      this.toast.warning('Subject title and message are required.');
      return;
    }
    this.isDispatchingNotify = true;
    this.workforceService.notifyActiveDutyStaff({
      targetUserId: this.notifyTarget ? this.notifyTarget.guardId : 'all',
      shiftId: this.notifyTarget ? this.notifyTarget.shiftId : null,
      title: this.notifyForm.title.trim(),
      message: this.notifyForm.message.trim(),
      sendPush: this.notifyForm.sendPush,
      sendEmail: this.notifyForm.sendEmail,
      sendWhatsApp: this.notifyForm.sendWhatsApp,
      sendSms: this.notifyForm.sendSms
    }).subscribe({
      next: (res: any) => {
        this.isDispatchingNotify = false;
        this.showNotifyModal = false;
        this.toast.success(res?.message || 'Notification dispatched to active staff.');
      },
      error: (err: any) => {
        this.isDispatchingNotify = false;
        this.toast.error(err?.error?.message || 'Failed to dispatch notification.');
      }
    });
  }

  loadJobRoles(): void {
    this.workforceService.getJobRoles().subscribe({
      next: (res: any) => {
        if (res?.data && Array.isArray(res.data)) {
          this.availableJobRoles = res.data.map((r: any) => r.title);
        }
      },
      error: () => {}
    });
  }

  loadMembers(): void {
    this.workforceService.getMembers().subscribe({
      next: (res: any) => {
        this.isLoading = false;
        if (res.isSuccess) {
          this.staffMembers = res.data || [];
          if (this.availableJobRoles.length === 0) {
            const roleSet = new Set<string>();
            this.staffMembers.forEach(m => { if (m.jobTitle) roleSet.add(m.jobTitle); });
            this.availableJobRoles = Array.from(roleSet);
          }
        }
        if (this.route.snapshot.data['view'] === 'staff') {
          setTimeout(() => {
            document.getElementById('staffRosterSection')?.scrollIntoView({ behavior: 'smooth' });
          }, 150);
        }
      },
      error: () => {
        this.isLoading = false;
        if (this.route.snapshot.data['view'] === 'staff') {
          setTimeout(() => {
            document.getElementById('staffRosterSection')?.scrollIntoView({ behavior: 'smooth' });
          }, 150);
        }
      }
    });
  }

  navigateTo(route: string): void {
    this.router.navigateByUrl(route);
  }

  scrollToRoster(): void {
    const el = document.getElementById('staffRosterSection');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  }

  get filteredStaffMembers(): any[] {
    let list = this.staffMembers;
    if (this.selectedRoleFilter) {
      list = list.filter(m => m.jobTitle === this.selectedRoleFilter);
    }
    if (this.searchQuery && this.searchQuery.trim()) {
      const q = this.searchQuery.toLowerCase().trim();
      list = list.filter(m =>
        (m.fullName && m.fullName.toLowerCase().includes(q)) ||
        (m.email && m.email.toLowerCase().includes(q)) ||
        (m.jobTitle && m.jobTitle.toLowerCase().includes(q))
      );
    }
    return list;
  }

  getSitePercent(hours: number): number {
    if (!this.analytics || !this.analytics.totalWorkedHours || this.analytics.totalWorkedHours === 0) return 0;
    return Math.min(100, Math.round((hours / this.analytics.totalWorkedHours) * 100));
  }

  getInitials(name?: string): string {
    if (!name || name.trim().toLowerCase().includes('undefined')) return 'ST';
    const parts = name.trim().split(' ').filter(p => p.length > 0 && !p.toLowerCase().includes('undefined'));
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    if (parts.length === 1 && parts[0].length >= 2) return parts[0].substring(0, 2).toUpperCase();
    if (parts.length === 1 && parts[0].length === 1) return parts[0].toUpperCase();
    return 'ST';
  }

  openRateModal(member: any): void {
    this.targetMember = member;
    this.ratingForm = {
      shiftId: '00000000-0000-0000-0000-000000000000',
      ratingStars: 5,
      punctualityScore: 5,
      feedbackNotes: ''
    };
    this.showRateModal = true;
  }

  saveRating(): void {
    if (!this.targetMember) return;
    this.isSubmitting = true;
    this.workforceService.submitRating({
      shiftId: this.ratingForm.shiftId,
      userId: this.targetMember.userId,
      ratingStars: this.ratingForm.ratingStars,
      punctualityScore: this.ratingForm.punctualityScore,
      feedbackNotes: this.ratingForm.feedbackNotes
    }).subscribe({
      next: (res: any) => {
        this.isSubmitting = false;
        if (res.isSuccess) {
          this.toast.success('Rating recorded successfully.');
          this.showRateModal = false;
          this.loadMembers();
        } else {
          this.toast.error(res.message || 'Failed to submit rating.');
        }
      },
      error: (err: any) => {
        this.isSubmitting = false;
        this.toast.error(err?.error?.message || 'Failed to submit rating.');
      }
    });
  }
}
