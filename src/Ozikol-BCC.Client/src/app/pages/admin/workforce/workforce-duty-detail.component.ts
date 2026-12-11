import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { WorkforceService } from '../../../core/services/workforce.service';
import { ToastService } from '../../../core/services/toast.service';
import { ApiService } from '../../../core/services/api.service';

/**
 * Dedicated Full-Page View for Duty Inspection, Geofence Verification, Post Reports, and Disciplinary Fines.
 * Route: `/workforce/console/shifts/:id/report`
 * Completely replaces slide-out modals with a clean, navigable inspection page.
 */
import { OzCanEditDirective } from '../../../shared/directives/oz-can-edit.directive';

@Component({
  selector: 'app-workforce-duty-detail',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, OzCanEditDirective],
  template: `
    <div class="bcp-page-container">
      <!-- 1. Header & Breadcrumbs -->
      <div class="page-header">
        <div class="header-left">
          <div class="breadcrumb">
            <a routerLink="/admin/dashboard">Command Center</a>
            <span class="sep">/</span>
            <span>Workforce &amp; Shifts</span>
            <span class="sep">/</span>
            <a routerLink="/workforce/console/sites">Client Sites &amp; Geofences</a>
            <span class="sep">/</span>
            <a *ngIf="shift?.clientSiteId" [routerLink]="['/workforce/console/sites', shift?.clientSiteId, 'activity']">
              {{ shift?.siteName || 'Venue Duty Hub' }}
            </a>
            <span class="sep">/</span>
            <span class="current">Shift Details: {{ shift?.shiftCode || 'Shift' }}</span>
          </div>
          <div class="title-row">
            <h1>Shift Details &amp; Duty Inspection</h1>
            <span class="code-badge" *ngIf="shift?.shiftCode">{{ shift?.shiftCode }}</span>
            <span class="status-pill" [ngClass]="getStatusClass(shift)">{{ shift?.status || 'Scheduled' }}</span>
          </div>
          <p class="subtitle" *ngIf="shift">
            Duty inspection records, GPS geofence compliance, post incident report, and fine/penalty deductions for
            <strong>{{ getAssignedStaffSummary() }}</strong> at <strong>{{ shift.siteName }}</strong>.
          </p>
        </div>
        <div class="header-actions">
          <button type="button" class="btn btn-outline" (click)="goBack()">
            <span class="material-symbols-outlined">arrow_back</span>
            <span>Back</span>
          </button>
          <a
            *ozCanEdit="'bcp-staff-rota'"
            [routerLink]="['/workforce/console/schedule/edit', shiftId]"
            class="btn btn-outline"
            title="Manage Shift Details, Venue, Headcount, or Assigned Personnel"
          >
            <span class="material-symbols-outlined">tune</span>
            <span>Manage Shift / Settings</span>
          </a>
          <button
            *ozCanEdit="'bcp-staff-rota'"
            type="button"
            class="btn btn-primary"
            (click)="saveReportAndFines()"
            [disabled]="isSaving || isLoading"
          >
            <span class="material-symbols-outlined" *ngIf="!isSaving">save</span>
            <span class="material-symbols-outlined spin" *ngIf="isSaving">sync</span>
            <span>{{ isSaving ? 'Saving...' : 'Save Report &amp; Fines' }}</span>
          </button>
          <ng-container *ngIf="isUpcomingShift">
            <button
              *ozCanEdit="'bcp-staff-rota'"
              type="button"
              class="btn btn-outline"
              style="border-color: #0050e5; color: #0050e5; background: #eff6ff;"
              (click)="openReminderModal()"
              [disabled]="isLoading"
              title="Send reminder to all staff assigned to this upcoming shift"
            >
              <span class="material-symbols-outlined">notifications_active</span>
              <span>Send Reminder</span>
            </button>
          </ng-container>
        </div>
      </div>

      <!-- Loading State -->
      <div class="cms-loading-card" *ngIf="isLoading">
        <span class="material-symbols-outlined spin">progress_activity</span>
        <p>Loading duty report details and attendance telemetry...</p>
      </div>

      <!-- Main Layout: 2 Columns Responsive -->
      <div class="detail-layout" *ngIf="!isLoading && shift">
        <!-- Left Column: Identity & Attendance Geofence Verification -->
        <div class="column">
          <!-- Card 1: Assigned Personnel & Duty Roster -->
          <div class="cms-card">
            <div class="card-header">
              <div class="card-title-group">
                <span class="material-symbols-outlined text-blue">badge</span>
                <div>
                  <h3>Assigned Personnel &amp; Duty Roster</h3>
                  <p class="card-subtitle">Personnel deployed to this shift, duty post allocations, and confirmation status.</p>
                </div>
              </div>
              <div class="header-roster-meta">
                <span class="headcount-badge" [class.fully-staffed]="isFullyStaffed()">
                  <span class="material-symbols-outlined">{{ getRequiredCount() > 1 ? 'group' : 'person' }}</span>
                  <span>{{ getStaffList().length }} / {{ getRequiredCount() }} Staff Assigned</span>
                </span>
                <button
                  type="button"
                  class="btn btn-sm btn-primary btn-header-assign"
                  *ngIf="!isShiftLocked() && getOpenSlotsCount() > 0"
                  (click)="openAssignStaffModal()"
                >
                  <span class="material-symbols-outlined">person_add</span>
                  <span>Assign Staff</span>
                </button>
              </div>
            </div>

            <div class="card-body">
              <!-- Staff Roster Items List -->
              <div class="roster-list" *ngIf="getStaffList().length > 0">
                <div class="roster-item-card" *ngFor="let staff of getStaffList()">
                  <div class="roster-main-info">
                    <div class="roster-avatar">
                      {{ getInitials(staff.staffFullName || staff.fullName || 'Staff Member') }}
                    </div>
                    <div class="roster-details">
                      <div class="roster-name-row">
                        <strong class="roster-name">{{ staff.staffFullName || staff.fullName || 'Assigned Officer' }}</strong>
                        <span class="lead-badge" *ngIf="staff.isLeadOfficer" title="Designated Lead Officer for this Shift">
                          <span class="material-symbols-outlined">star</span> Lead
                        </span>
                        <span class="confirm-badge confirmed" *ngIf="staff.isConfirmedByGuard || staff.status === 'Confirmed' || staff.status === 'Accepted'">
                          <span class="material-symbols-outlined">check_circle</span> Confirmed
                        </span>
                        <span class="confirm-badge pending" *ngIf="!(staff.isConfirmedByGuard || staff.status === 'Confirmed' || staff.status === 'Accepted')">
                          <span class="material-symbols-outlined">schedule</span> Pending Accept
                        </span>
                      </div>
                      <div class="roster-post-row">
                        <span class="post-pill">{{ staff.dutyPosition || staff.dutyRole || shift.postName || 'General Assignment' }}</span>
                        <span class="staff-id-pill" *ngIf="staff.userId || staff.staffProfileId">ID: {{ (staff.userId || staff.staffProfileId) | slice:0:12 }}</span>
                        <span class="pay-override-pill" *ngIf="staff.hourlyPayRateOverride">
                          Rate: {{ currencySymbol }}{{ staff.hourlyPayRateOverride | number:'1.2-2' }}/hr
                        </span>
                        <span class="overtime-pill pending" *ngIf="staff.extraMinutesRequested > 0 && staff.extraMinutesStatus === 'Pending'">
                          <span class="material-symbols-outlined">more_time</span>
                          +{{ staff.extraMinutesRequested }}m Extra • Pending Client Check
                        </span>
                        <span class="overtime-pill approved" *ngIf="staff.extraMinutesStatus === 'Approved' && (staff.extraMinutesApproved || 0) > 0">
                          <span class="material-symbols-outlined">verified</span>
                          +{{ staff.extraMinutesApproved }}m Overtime Approved
                        </span>
                        <span class="overtime-pill declined" *ngIf="staff.extraMinutesStatus === 'Declined'">
                          <span class="material-symbols-outlined">cancel</span>
                          Extra Time Declined (Main Hours)
                        </span>
                      </div>
                      <div class="overtime-note-callout" *ngIf="staff.extraMinutesRequested > 0 && staff.extraMinutesNote">
                        <span class="material-symbols-outlined">sticky_note_2</span>
                        <span><strong>Extra Time Note:</strong> {{ staff.extraMinutesNote }}</span>
                      </div>
                    </div>
                  </div>
                  <div class="roster-actions">
                    <button
                      type="button"
                      class="btn btn-sm btn-approve-overtime"
                      *ngIf="staff.extraMinutesRequested > 0 && staff.extraMinutesStatus === 'Pending'"
                      (click)="openReviewOvertimeModal(staff)"
                      title="Verify with client and approve or decline extra minutes"
                    >
                      <span class="material-symbols-outlined">more_time</span>
                      <span>Review Overtime</span>
                    </button>
                    <button
                      type="button"
                      class="btn btn-sm btn-report-action"
                      (click)="openStaffReportModal(staff)"
                      title="View Staff Attendance &amp; Duty Report"
                    >
                      <span class="material-symbols-outlined">assignment</span>
                      <span>View Report</span>
                    </button>
                    <a
                      *ngIf="staff.userId || staff.staffProfileId"
                      [routerLink]="['/workforce/console/members', staff.userId || staff.staffProfileId]"
                      class="btn btn-sm btn-outline btn-view-profile"
                      title="View Complete Staff Profile &amp; Performance"
                    >
                      <span class="material-symbols-outlined">person</span>
                      <span>Profile</span>
                    </a>
                    <button
                      type="button"
                      class="btn btn-sm btn-remove-staff"
                      *ngIf="!isShiftLocked()"
                      (click)="removeAssignedStaff(staff)"
                      [disabled]="isUpdatingRoster"
                      title="Remove Staff Member from Shift"
                    >
                      <span class="material-symbols-outlined">person_remove</span>
                    </button>
                  </div>
                </div>
              </div>

              <!-- Open Slots Indicator / Callout (Hidden for past, completed, or cancelled shifts) -->
              <div class="open-slots-banner" *ngIf="!isShiftLocked() && getOpenSlotsCount() > 0">
                <div class="open-slots-left">
                  <div class="open-slots-icon">
                    <span class="material-symbols-outlined">person_add</span>
                  </div>
                  <div class="open-slots-content">
                    <strong>{{ getOpenSlotsCount() }} Open Position{{ getOpenSlotsCount() > 1 ? 's' : '' }} Remaining</strong>
                    <p>Target capacity is {{ getRequiredCount() }} personnel. Assign additional staff directly to this shift.</p>
                  </div>
                </div>
                <button *ozCanEdit="'bcp-staff-rota'" type="button" class="btn btn-sm btn-primary btn-assign-cta" (click)="openAssignStaffModal()">
                  <span class="material-symbols-outlined">person_add</span>
                  <span>Assign Staff</span>
                </button>
              </div>

              <!-- Unassigned Open Shift Notice -->
              <div class="empty-roster-state" *ngIf="getStaffList().length === 0">
                <div class="empty-roster-left">
                  <div class="empty-roster-icon">
                    <span class="material-symbols-outlined">group_off</span>
                  </div>
                  <div class="empty-roster-text">
                    <strong>No Personnel Assigned Yet</strong>
                    <p>
                      {{ isShiftLocked()
                        ? 'This shift ended or was cancelled without any assigned personnel.'
                        : 'This shift is currently open. Assign staff members to begin tracking duty and attendance.' }}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  class="btn btn-sm btn-primary btn-assign-cta"
                  *ngIf="!isShiftLocked()"
                  (click)="openAssignStaffModal()"
                >
                  <span class="material-symbols-outlined">person_add</span>
                  <span>Assign Personnel</span>
                </button>
              </div>

              <div class="info-grid">
                <div class="info-item">
                  <span class="info-label">Operating Venue / Site:</span>
                  <span class="info-value">
                    <a *ngIf="shift.clientSiteId" [routerLink]="['/workforce/console/sites', shift.clientSiteId, 'activity']">
                      {{ shift.siteName }}
                    </a>
                    <span *ngIf="!shift.clientSiteId">{{ shift.siteName }}</span>
                  </span>
                </div>

                <div class="info-item">
                  <span class="info-label">Required Headcount &amp; Capacity:</span>
                  <span class="info-value">
                    <strong>{{ shift.assignedCount || (shift.assignedUserId ? 1 : 0) }} / {{ shift.requiredStaffCount || 1 }} Personnel</strong>
                    <span *ngIf="(shift.requiredStaffCount || 1) > 1 && (shift.openSlotsRemaining ?? ((shift.requiredStaffCount || 1) - (shift.assignedCount || 0))) > 0" class="text-amber" style="margin-left: 6px; font-size: 12px; font-weight: 700;">
                      ({{ shift.openSlotsRemaining ?? ((shift.requiredStaffCount || 1) - (shift.assignedCount || 0)) }} open slots remaining)
                    </span>
                    <span *ngIf="(shift.requiredStaffCount || 1) > 1 && (shift.openSlotsRemaining ?? ((shift.requiredStaffCount || 1) - (shift.assignedCount || 0))) === 0" style="color: #16a34a; margin-left: 6px; font-size: 12px; font-weight: 700;">
                      (Fully Staffed)
                    </span>
                  </span>
                </div>

                <div class="info-item">
                  <span class="info-label">Site Address:</span>
                  <span class="info-value">{{ shift.address || shift.siteAddress || 'No address specified' }}</span>
                </div>

                <div class="info-item">
                  <span class="info-label">Scheduled Duty Window:</span>
                  <span class="info-value">
                    {{ shift.startsAtUtc | date:'EEE, d MMM y' }} &bull;
                    {{ shift.startsAtUtc | date:'shortTime' }} &ndash; {{ shift.endsAtUtc | date:'shortTime' }}
                    <span class="overnight-tag" *ngIf="shift.isOvernight">(Overnight)</span>
                  </span>
                </div>

                <div class="info-item">
                  <span class="info-label">Contracted Planned Duration:</span>
                  <span class="info-value">{{ shift.plannedDurationHours | number:'1.1-1' }} hours (Break: {{ shift.breakMinutes }}m)</span>
                </div>

                <div class="info-item" *ngIf="shift.requiredWorkspaceStationName">
                  <span class="info-label">Designated Workstation:</span>
                  <span class="info-value text-blue">{{ shift.requiredWorkspaceStationName }}</span>
                </div>
              </div>
            </div>
          </div>

          <!-- Card 1B: Blocked Geofence / Out-of-Bounds Location Attempts -->
          <div class="cms-card geofence-violations-card" *ngIf="getGeofenceViolations().length > 0">
            <div class="card-header">
              <div class="card-title-group">
                <span class="material-symbols-outlined" style="color: #dc2626;">location_off</span>
                <div>
                  <h3>Blocked Location &amp; Geofence Attempts</h3>
                  <p class="card-subtitle">Staff attempts to clock in or out from outside the designated site geofence.</p>
                </div>
              </div>
              <span class="violation-count-pill">
                {{ getGeofenceViolations().length }} Blocked Attempt{{ getGeofenceViolations().length > 1 ? 's' : '' }}
              </span>
            </div>

            <div class="card-body">
              <div class="violation-list">
                <div class="violation-item-card" *ngFor="let v of getGeofenceViolations()">
                  <div class="violation-top-row">
                    <div class="violation-who">
                      <span class="violation-avatar">{{ getInitials(v.staffFullName || 'Staff') }}</span>
                      <div>
                        <strong class="violation-name">{{ v.staffFullName || 'Staff Member' }}</strong>
                        <span class="violation-time">{{ v.attemptedAtUtc | date:'EEE, d MMM y • h:mm:ss a' }}</span>
                      </div>
                    </div>
                    <span class="violation-action-badge">{{ v.action || 'Clock-In' }} Blocked</span>
                  </div>

                  <div class="violation-location-row">
                    <div class="violation-meta-pill" *ngIf="v.distanceMeters !== null && v.distanceMeters !== undefined">
                      <span class="material-symbols-outlined">straighten</span>
                      <span><strong>{{ v.distanceMeters | number:'1.0-0' }}m</strong> away (allowed: {{ v.allowedRadiusMeters || 250 }}m)</span>
                    </div>
                    <div class="violation-meta-pill" *ngIf="v.latitude !== null && v.latitude !== undefined && v.longitude !== null && v.longitude !== undefined">
                      <span class="material-symbols-outlined">my_location</span>
                      <span>{{ v.latitude | number:'1.5-5' }}, {{ v.longitude | number:'1.5-5' }}</span>
                    </div>
                    <div class="violation-meta-pill warn" *ngIf="v.latitude === null || v.latitude === undefined">
                      <span class="material-symbols-outlined">gps_off</span>
                      <span>Device GPS unavailable / denied</span>
                    </div>
                  </div>

                  <div class="violation-footer-row" *ngIf="v.latitude !== null && v.latitude !== undefined && v.longitude !== null && v.longitude !== undefined">
                    <a
                      [href]="'https://www.google.com/maps?q=' + v.latitude + ',' + v.longitude"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="btn btn-sm btn-outline btn-open-map"
                    >
                      <span class="material-symbols-outlined">map</span>
                      <span>View Captured Location on Map</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Card 2: Attendance & Geofence Verification Telemetry -->
          <div class="cms-card">
            <div class="card-header">
              <div class="card-title-group">
                <span class="material-symbols-outlined text-blue">radar</span>
                <div>
                  <h3>Attendance &amp; Geofence Telemetry</h3>
                  <p class="card-subtitle">GPS geofence radius validation, clock-in timestamps, and device metrics.</p>
                </div>
              </div>
            </div>

            <div class="card-body">
              <!-- Verification Badges Bar -->
              <div class="telemetry-status-row">
                <div class="telemetry-badge" [class.verified]="shift.isClockInGeofenceVerified" [class.unverified]="shift.isClockedIn && !shift.isClockInGeofenceVerified">
                  <span class="material-symbols-outlined">
                    {{ shift.isClockInGeofenceVerified ? 'verified_user' : 'location_off' }}
                  </span>
                  <div>
                    <strong>{{ shift.isClockInGeofenceVerified ? 'Geofence Verified' : (shift.isClockedIn ? 'Out of Geofence Bounds' : 'Pending Clock-In') }}</strong>
                    <span>{{ shift.isClockInGeofenceVerified ? 'Captured inside site radius' : (shift.clockInDistanceFromSiteMeters ? (shift.clockInDistanceFromSiteMeters | number:'1.0-0') + 'm from site' : 'Awaiting officer arrival') }}</span>
                  </div>
                </div>

                <div class="telemetry-badge" [class.verified]="shift.lateArrivalMinutes === 0 && shift.isClockedIn" [class.unverified]="shift.lateArrivalMinutes > 0">
                  <span class="material-symbols-outlined">
                    {{ shift.lateArrivalMinutes > 0 ? 'alarm_off' : 'alarm_on' }}
                  </span>
                  <div>
                    <strong>{{ shift.lateArrivalMinutes > 0 ? (shift.lateArrivalMinutes + ' Minutes Late') : (shift.isClockedIn ? 'Punctual Arrival' : 'Scheduled Timing') }}</strong>
                    <span>{{ shift.lateArrivalMinutes > 0 ? 'Exceeded grace threshold' : 'Checked in on schedule' }}</span>
                  </div>
                </div>
              </div>

              <!-- Time stamps comparison table -->
              <div class="timing-comparison-grid">
                <div class="timing-box">
                  <span class="timing-lbl">SCHEDULED START</span>
                  <span class="timing-val">{{ shift.startsAtUtc | date:'shortTime' }}</span>
                  <span class="timing-sub">{{ shift.startsAtUtc | date:'mediumDate' }}</span>
                </div>

                <div class="timing-box">
                  <span class="timing-lbl">ACTUAL CLOCK-IN</span>
                  <span class="timing-val text-success" *ngIf="shift.clockInUtc">{{ shift.clockInUtc | date:'h:mm:ss a' }}</span>
                  <span class="timing-val text-muted" *ngIf="!shift.clockInUtc">Not Clocked In</span>
                  <span class="timing-sub" *ngIf="shift.clockInUtc">{{ shift.clockInUtc | date:'mediumDate' }}</span>
                </div>

                <div class="timing-box">
                  <span class="timing-lbl">SCHEDULED END</span>
                  <span class="timing-val">{{ shift.endsAtUtc | date:'shortTime' }}</span>
                  <span class="timing-sub">{{ shift.endsAtUtc | date:'mediumDate' }}</span>
                </div>

                <div class="timing-box">
                  <span class="timing-lbl">ACTUAL CLOCK-OUT</span>
                  <ng-container *ngIf="shift.clockOutMethod === 'SystemAutoClose'; else regularMainClockOut">
                    <span class="timing-val text-danger">Missed Clock-Out</span>
                    <span class="timing-sub text-danger" *ngIf="shift.clockOutUtc">Auto-closed {{ shift.clockOutUtc | date:'h:mm:ss a' }}</span>
                  </ng-container>
                  <ng-template #regularMainClockOut>
                    <span class="timing-val text-primary" *ngIf="shift.clockOutUtc">{{ shift.clockOutUtc | date:'h:mm:ss a' }}</span>
                    <span class="timing-val text-muted" *ngIf="!shift.clockOutUtc">Not Clocked Out</span>
                    <span class="timing-sub" *ngIf="shift.clockOutUtc">{{ shift.clockOutUtc | date:'mediumDate' }}</span>
                  </ng-template>
                </div>
              </div>

              <!-- Hours Summary Row -->
              <div class="hours-summary-box">
                <div class="hour-stat">
                  <span class="hour-val">{{ (shift.actualDurationHours || shift.plannedDurationHours) | number:'1.1-1' }}h</span>
                  <span class="hour-lbl">Actual On-Site Hours</span>
                </div>
                <div class="hour-stat">
                  <span class="hour-val text-success">{{ (shift.billableHours || shift.plannedDurationHours) | number:'1.1-1' }}h</span>
                  <span class="hour-lbl">Approved Billable Hours</span>
                </div>
                <div class="hour-stat">
                  <span class="hour-val text-primary">{{ currencySymbol }}{{ ((shift.hourlyPayRate || 0) * (shift.billableHours || shift.plannedDurationHours)) | number:'1.2-2' }}</span>
                  <span class="hour-lbl">Estimated Duty Wage</span>
                </div>
              </div>

              <!-- Flag Warning if any -->
              <div class="alert-flag-box" *ngIf="shift.isFlagged">
                <span class="material-symbols-outlined text-danger">flag</span>
                <div>
                  <strong>Shift Flagged for Administrative Attention:</strong>
                  <p>{{ shift.flagReason || 'Operational discrepancy detected during duty execution.' }}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Right Column: Duty Submission & Occurrence Book + Disciplinary Fines -->
        <div class="column">
          <!-- Card 3: Duty Report & Occurrence Book Entries -->
          <div class="cms-card">
            <div class="card-header">
              <div class="card-title-group">
                <span class="material-symbols-outlined text-blue">edit_note</span>
                <div>
                  <h3>Duty Report &amp; Occurrence Book</h3>
                  <p class="card-subtitle">Submitted observations, key handover notes, and supervisor feedback.</p>
                </div>
              </div>
              <span class="report-submission-chip" *ngIf="shift.reportSubmissionUtc">
                Submitted {{ shift.reportSubmissionUtc | date:'short' }}
              </span>
            </div>

            <div class="card-body">
              <div class="form-group">
                <label class="form-label">Duty Lifecycle Status</label>
                <select class="form-control" [(ngModel)]="dutyStatus" name="dutyStatus">
                  <option value="Scheduled">Scheduled</option>
                  <option value="Confirmed">Confirmed</option>
                  <option value="InProgress">In Progress</option>
                  <option value="Completed">Completed</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>

              <div class="form-group">
                <label class="form-label">Duty Submission Report / Occurrence Notes</label>
                <textarea
                  class="form-control"
                  rows="6"
                  [(ngModel)]="reportContent"
                  name="reportContent"
                  placeholder="Enter occurrence book entries, security observations, patrol notes, or incident briefing..."
                ></textarea>
                <span class="field-hint">Officer submission log or supervisor post review.</span>
              </div>

              <div class="form-group" *ngIf="shift.notes">
                <label class="form-label">Original Supervisor Shift Briefing / Notes:</label>
                <div class="briefing-box">
                  <span class="material-symbols-outlined">info</span>
                  <p>{{ shift.notes }}</p>
                </div>
              </div>
            </div>
          </div>

          <!-- Card 4: Fines & Disciplinary Penalty Deductions -->
          <div class="cms-card penalty-card" [class.has-fine]="fineAttached">
            <div class="card-header">
              <div class="card-title-group">
                <span class="material-symbols-outlined text-danger">gavel</span>
                <div>
                  <h3>Disciplinary Fines &amp; Penalty Deductions</h3>
                  <p class="card-subtitle">Operational non-compliance fines attached to this duty shift.</p>
                </div>
              </div>
            </div>

            <div class="card-body">
              <!-- Fine Toggle Switch -->
              <div class="toggle-control-box">
                <label class="switch">
                  <input
                    type="checkbox"
                    [(ngModel)]="fineAttached"
                    name="fineAttached"
                  />
                  <span class="slider round"></span>
                </label>
                <div class="toggle-text">
                  <strong>Attach Disciplinary Fine / Penalty to this Shift</strong>
                  <span>When enabled, deducts the specified penalty amount from staff remuneration for this post.</span>
                </div>
              </div>

              <!-- Fine Details (Displayed when fineAttached === true) -->
              <div class="fine-inputs-container" *ngIf="fineAttached">
                <div class="form-row-dual">
                  <div class="form-group">
                    <label class="form-label">Fine Penalty Amount ({{ currencySymbol }}) <span class="required">*</span></label>
                    <input
                      type="number"
                      step="50"
                      min="0"
                      class="form-control"
                      [(ngModel)]="fineAmount"
                      name="fineAmount"
                      placeholder="e.g. 500"
                      required
                    />
                  </div>

                  <div class="form-group">
                    <label class="form-label">Deduction Status</label>
                    <select class="form-control" [(ngModel)]="fineStatus" name="fineStatus">
                      <option value="Applied">Applied (Deducted)</option>
                      <option value="Pending">Pending Review</option>
                      <option value="Waived">Waived / Forgiven</option>
                    </select>
                  </div>
                </div>

                <div class="form-group">
                  <label class="form-label">Reason for Disciplinary Fine <span class="required">*</span></label>
                  <select class="form-control" [(ngModel)]="fineReasonPreset" (change)="onPresetChange()">
                    <option value="">Select standard violation reason...</option>
                    <option value="Late check-in > 30 mins">Late check-in > 30 mins</option>
                    <option value="Uniform / ID Badge violation">Uniform / ID Badge violation</option>
                    <option value="Abandoned post before handover">Abandoned post before handover</option>
                    <option value="Sleeping / inattention on duty">Sleeping / inattention on duty</option>
                    <option value="Failure to submit occurrence report">Failure to submit occurrence report</option>
                    <option value="Out of geofence bounds violation">Out of geofence bounds violation</option>
                    <option value="Custom">Custom Violation Reason</option>
                  </select>
                </div>

                <div class="form-group" *ngIf="fineReasonPreset === 'Custom' || !fineReasonPreset">
                  <label class="form-label">Custom Violation Description</label>
                  <input
                    type="text"
                    class="form-control"
                    [(ngModel)]="fineReason"
                    name="fineReason"
                    placeholder="Describe specific infraction..."
                  />
                </div>

                <div class="form-group">
                  <label class="form-label">Authorized By (Supervisor)</label>
                  <input
                    type="text"
                    class="form-control"
                    [(ngModel)]="fineAuthorizedBy"
                    name="fineAuthorizedBy"
                    placeholder="e.g. First Last"
                  />
                </div>
              </div>

              <!-- Action Bar -->
              <div class="card-footer-actions">
                <button
                  type="button"
                  class="btn btn-primary btn-block"
                  (click)="saveReportAndFines()"
                  [disabled]="isSaving || isLoading"
                >
                  <span class="material-symbols-outlined" *ngIf="!isSaving">save</span>
                  <span class="material-symbols-outlined spin" *ngIf="isSaving">sync</span>
                  <span>{{ isSaving ? 'Saving Records...' : 'Save Duty Report & Fines' }}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Bottom: Administrative Lifecycle & Governance Controls -->
        <div class="cms-card danger-lifecycle-card">
          <div class="card-header danger-header">
            <div class="card-title-group">
              <span class="material-symbols-outlined text-danger">admin_panel_settings</span>
              <div>
                <h3>Administrative Shift Governance &amp; Lifecycle Controls</h3>
                <p class="card-subtitle">Manage shift lifecycle states, suspend duty allocation without destroying logs, or decommission this record.</p>
              </div>
            </div>
            <span class="lifecycle-status-badge" [class.suspended]="shift.status === 'Suspended' || shift.status === 'Cancelled'">
              Status: {{ shift.status || 'Scheduled' }}
            </span>
          </div>

          <div class="card-body danger-body">
            <!-- Action 0: Manage & Edit Shift Schedule Settings -->
            <div class="lifecycle-item">
              <div class="lifecycle-text">
                <strong>Manage Shift Specifications &amp; Rota Settings</strong>
                <p>Modify scheduled duty hours, venue allocation, required headcount, hourly pay rates, and staff assignments.</p>
              </div>
              <a
                [routerLink]="['/workforce/console/schedule/edit', shiftId]"
                class="btn-lifecycle-action btn-manage-action"
              >
                <span class="material-symbols-outlined">edit_calendar</span>
                <span>Edit Shift Settings</span>
              </a>
            </div>

            <!-- Action 1: Suspend / Disable / Reactivate Shift -->
            <div class="lifecycle-item">
              <div class="lifecycle-text">
                <strong *ngIf="shift.status !== 'Suspended' && shift.status !== 'Cancelled'">Suspend / Disable Shift</strong>
                <strong *ngIf="shift.status === 'Suspended' || shift.status === 'Cancelled'">Reactivate Shift Schedule</strong>
                <p>
                  {{ (shift.status === 'Suspended' || shift.status === 'Cancelled')
                    ? 'Reactivate this shift to restore it to the active roster and permit officer assignments.'
                    : 'Suspends the scheduled duty, prevents clock-ins, and marks the shift inactive while safely preserving all historical logs, GPS checks, and audit trails.' }}
                </p>
              </div>
              <button
                type="button"
                class="btn-lifecycle-action"
                [class.btn-warning-outline]="shift.status !== 'Suspended' && shift.status !== 'Cancelled'"
                [class.btn-success-outline]="shift.status === 'Suspended' || shift.status === 'Cancelled'"
                (click)="toggleSuspendShift()"
                [disabled]="isPerformingLifecycle"
              >
                <span class="material-symbols-outlined" *ngIf="!isPerformingLifecycle">{{ (shift.status === 'Suspended' || shift.status === 'Cancelled') ? 'play_circle' : 'pause_circle' }}</span>
                <span class="material-symbols-outlined spin" *ngIf="isPerformingLifecycle">sync</span>
                <span>{{ isPerformingLifecycle ? 'Updating...' : ((shift.status === 'Suspended' || shift.status === 'Cancelled') ? 'Reactivate Shift' : 'Suspend / Disable Shift') }}</span>
              </button>
            </div>

            <!-- Action 2: Smart Lifecycle Action — Delete for Unworked Shifts, Archive / Restore for Worked & Completed Shifts -->
            <div class="lifecycle-item" [class.danger-item]="!isShiftWorkedOrDone">
              <div class="lifecycle-text" *ngIf="!isShiftWorkedOrDone">
                <strong class="text-danger">Delete Unworked Shift Record</strong>
                <p>Permanently deletes this unworked shift schedule and releases any assigned personnel. Requires typing the shift code to confirm.</p>
              </div>
              <div class="lifecycle-text" *ngIf="isShiftWorkedOrDone && !isShiftArchived">
                <strong>Archive Completed Shift</strong>
                <p>Safely archives this worked shift out of active rosters while preserving all attendance logs, GPS proofs, and payroll history.</p>
              </div>
              <div class="lifecycle-text" *ngIf="isShiftArchived">
                <strong>Restore Archived Shift</strong>
                <p>This shift is currently archived. Restore it to make it visible in active shift lists again.</p>
              </div>

              <button
                *ngIf="!isShiftWorkedOrDone"
                type="button"
                class="btn-lifecycle-action btn-danger-action"
                (click)="openDeleteShiftModal()"
                [disabled]="isPerformingLifecycle"
              >
                <span class="material-symbols-outlined">delete_forever</span>
                <span>Delete Shift</span>
              </button>

              <button
                *ngIf="isShiftWorkedOrDone && !isShiftArchived"
                type="button"
                class="btn-lifecycle-action btn-warning-outline"
                (click)="openArchiveShiftModal()"
                [disabled]="isPerformingLifecycle"
              >
                <span class="material-symbols-outlined">inventory_2</span>
                <span>Archive Shift</span>
              </button>

              <button
                *ngIf="isShiftArchived"
                type="button"
                class="btn-lifecycle-action btn-success-outline"
                (click)="executeRestoreShift()"
                [disabled]="isPerformingLifecycle"
              >
                <span class="material-symbols-outlined">unarchive</span>
                <span>Restore Shift</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Branded Modal: Delete Unworked Shift / Archive Completed Shift -->
      <div class="duty-modal-backdrop" *ngIf="showLifecycleModal" (click)="closeLifecycleModal()">
        <div class="duty-modal-card" style="max-width: 460px;" (click)="$event.stopPropagation()">
          <div class="duty-modal-header">
            <div class="duty-modal-title-wrap">
              <div class="duty-modal-icon" [style.background]="lifecycleModalMode === 'delete' ? '#fef2f2' : '#eff6ff'" [style.color]="lifecycleModalMode === 'delete' ? '#dc2626' : '#0050e5'">
                <span class="material-symbols-outlined">{{ lifecycleModalMode === 'delete' ? 'delete_forever' : 'inventory_2' }}</span>
              </div>
              <div>
                <h3>{{ lifecycleModalMode === 'delete' ? 'Delete Unworked Shift' : 'Archive Completed Shift' }}</h3>
                <p>{{ shift?.shiftCode || 'Shift' }}</p>
              </div>
            </div>
            <button type="button" class="duty-modal-close" (click)="closeLifecycleModal()" title="Close">
              <span class="material-symbols-outlined">close</span>
            </button>
          </div>

          <div class="duty-modal-body" style="padding: 18px 22px;">
            <ng-container *ngIf="lifecycleModalMode === 'delete'">
              <p style="margin: 0 0 12px; font-size: 13.5px; color: #334155; line-height: 1.5;">
                This will permanently delete unworked shift <strong>{{ shift?.shiftCode }}</strong> and unassign any allocated personnel. This cannot be undone.
              </p>
              <label style="display: block; font-size: 12px; font-weight: 700; color: #475569; margin-bottom: 6px;">
                Type <code>{{ shift?.shiftCode }}</code> to confirm:
              </label>
              <input
                type="text"
                [(ngModel)]="deleteConfirmCode"
                [placeholder]="shift?.shiftCode || ''"
                style="width: 100%; box-sizing: border-box; height: 40px; padding: 0 12px; border: 1.5px solid #cbd5e1; border-radius: 8px; font-size: 14px; font-weight: 600;"
              />
            </ng-container>

            <ng-container *ngIf="lifecycleModalMode === 'archive'">
              <p style="margin: 0; font-size: 13.5px; color: #334155; line-height: 1.5;">
                Are you sure you want to archive shift <strong>{{ shift?.shiftCode }}</strong>?
                All clock-in/out logs, GPS proofs, and payroll records will remain safely preserved, and you can restore it anytime.
              </p>
            </ng-container>
          </div>

          <div class="duty-modal-footer" style="display: flex; justify-content: flex-end; gap: 10px; padding: 14px 22px; border-top: 1px solid #f1f5f9;">
            <button type="button" class="btn-lifecycle-action" style="background: #fff; border: 1px solid #cbd5e1; color: #475569;" (click)="closeLifecycleModal()" [disabled]="isPerformingLifecycle">
              Cancel
            </button>
            <button
              *ngIf="lifecycleModalMode === 'delete'"
              type="button"
              class="btn-lifecycle-action btn-danger-action"
              (click)="executeDeleteShift()"
              [disabled]="isPerformingLifecycle || deleteConfirmCode.trim() !== (shift?.shiftCode || '')"
            >
              <span class="material-symbols-outlined">delete_forever</span>
              <span>{{ isPerformingLifecycle ? 'Deleting...' : 'Confirm Delete' }}</span>
            </button>
            <button
              *ngIf="lifecycleModalMode === 'archive'"
              type="button"
              class="btn-lifecycle-action"
              style="background: #0050e5; color: #ffffff; border: none;"
              (click)="executeArchiveShift()"
              [disabled]="isPerformingLifecycle"
            >
              <span class="material-symbols-outlined">inventory_2</span>
              <span>{{ isPerformingLifecycle ? 'Archiving...' : 'Confirm Archive' }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Modal 1: Inline Assign Staff to Shift Modal -->
      <div class="duty-modal-backdrop" *ngIf="showAssignStaffModal" (click)="closeAssignStaffModal()">
        <div class="duty-modal-card" style="max-width: 820px; width: 92vw;" (click)="$event.stopPropagation()">
          <div class="duty-modal-header">
            <div class="duty-modal-title-wrap">
              <div class="duty-modal-icon">
                <span class="material-symbols-outlined">person_add</span>
              </div>
              <div>
                <h3>Assign Staff to Shift</h3>
                <p>{{ shift?.shiftCode || 'Shift' }} &bull; {{ getOpenSlotsCount() }} open slot{{ getOpenSlotsCount() !== 1 ? 's' : '' }} remaining</p>
              </div>
            </div>
            <button type="button" class="duty-modal-close" (click)="closeAssignStaffModal()" title="Close">
              <span class="material-symbols-outlined">close</span>
            </button>
          </div>

          <div class="duty-modal-body">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
              <div class="modal-search-box" style="flex: 1; min-width: 220px;">
                <span class="material-symbols-outlined">search</span>
                <input
                  type="text"
                  [(ngModel)]="assignSearchTerm"
                  placeholder="Search staff by name or email..."
                />
              </div>
              <div style="display: flex; align-items: center; gap: 8px;" *ngIf="!isLoadingStaffDirectory && filteredAvailableStaff.length > 0">
                <span style="font-size: 12px; font-weight: 700; color: #0050e5; background: #eff6ff; padding: 4px 10px; border-radius: 999px;">
                  {{ selectedStaffUserIds.length }} selected
                </span>
                <button type="button" class="btn btn-sm btn-outline" (click)="selectAllFilteredStaff()">Select All</button>
                <button type="button" class="btn btn-sm btn-outline" *ngIf="selectedStaffUserIds.length > 0" (click)="selectedStaffUserIds = []">Clear</button>
              </div>
            </div>

            <div class="staff-picker-loading" *ngIf="isLoadingStaffDirectory">
              <span class="material-symbols-outlined spin">sync</span>
              <span>Loading available personnel...</span>
            </div>

            <div class="staff-picker-empty" *ngIf="!isLoadingStaffDirectory && filteredAvailableStaff.length === 0">
              <span class="material-symbols-outlined">person_search</span>
              <span>No unassigned staff members match your search.</span>
            </div>

            <div class="staff-picker-list" *ngIf="!isLoadingStaffDirectory && filteredAvailableStaff.length > 0">
              <label
                class="staff-picker-row"
                *ngFor="let m of filteredAvailableStaff"
                [class.selected]="isStaffSelected(m.id || m.userId)"
                [style.opacity]="!isStaffSelected(m.id || m.userId) && selectedStaffUserIds.length >= getOpenSlotsCount() ? '0.55' : '1'"
              >
                <input
                  type="checkbox"
                  [checked]="isStaffSelected(m.id || m.userId)"
                  [disabled]="!isStaffSelected(m.id || m.userId) && selectedStaffUserIds.length >= getOpenSlotsCount()"
                  (change)="toggleStaffSelection(m.id || m.userId)"
                />
                <div class="picker-avatar">{{ getInitials(m.fullName || m.email || 'Staff') }}</div>
                <div class="picker-info">
                  <strong>{{ m.fullName || m.email }}</strong>
                  <span>{{ m.email || m.jobRoleTitle || 'Active Staff Member' }}</span>
                </div>
              </label>
            </div>

            <div class="assign-options-grid">
              <div class="assign-field">
                <label>Hourly Pay Override (Optional)</label>
                <input
                  type="number"
                  min="0"
                  step="0.50"
                  [(ngModel)]="assignPayOverride"
                  placeholder="e.g. 15.00"
                />
              </div>
              <label class="assign-lead-toggle">
                <input type="checkbox" [(ngModel)]="assignAsLeadOfficer" />
                <div>
                  <strong>Designate as Lead Officer</strong>
                  <span>Primary point of contact for this shift</span>
                </div>
              </label>
              <label class="assign-lead-toggle" style="grid-column: 1 / -1;">
                <input type="checkbox" [(ngModel)]="assignRequiresAcceptance" />
                <div>
                  <strong>Require Staff Acceptance</strong>
                  <span>{{ assignRequiresAcceptance ? 'Staff must Accept or Decline this shift before it is confirmed.' : 'Automatic (Direct Assign) — staff are confirmed immediately without needing to accept.' }}</span>
                </div>
              </label>
            </div>

            <div class="assign-field" *ngIf="assignAsLeadOfficer && selectedStaffObjects.length > 1" style="margin-top: 4px; padding: 10px 12px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 10px;">
              <label style="color: #92400e;">Select Who Is the Lead Officer *</label>
              <select [(ngModel)]="leadOfficerUserId" style="width: 100%; padding: 8px 10px; border: 1px solid #fcd34d; border-radius: 8px; background: #fff; font-size: 13px; font-weight: 600;">
                <option *ngFor="let m of selectedStaffObjects" [value]="m.id || m.userId">
                  {{ m.fullName || m.email }} ({{ m.email || 'Selected Staff' }})
                </option>
              </select>
            </div>
          </div>

          <div class="duty-modal-footer">
            <button type="button" class="btn btn-sm btn-outline" (click)="closeAssignStaffModal()">Cancel</button>
            <button
              type="button"
              class="btn btn-sm btn-primary"
              [disabled]="selectedStaffUserIds.length === 0 || isUpdatingRoster"
              (click)="confirmAssignStaff()"
            >
              <span class="material-symbols-outlined" *ngIf="!isUpdatingRoster">check</span>
              <span class="material-symbols-outlined spin" *ngIf="isUpdatingRoster">sync</span>
              <span>{{ isUpdatingRoster ? 'Assigning...' : ('Assign ' + (selectedStaffUserIds.length > 0 ? selectedStaffUserIds.length + ' ' : '') + 'to Shift') }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Modal 2: Per-Staff Duty Report & Attendance Telemetry Modal -->
      <div class="duty-modal-backdrop" *ngIf="showStaffReportModal && selectedReportStaff" (click)="closeStaffReportModal()">
        <div class="duty-modal-card duty-report-modal-card" (click)="$event.stopPropagation()">
          <div class="duty-modal-header">
            <div class="duty-modal-title-wrap">
              <div class="roster-avatar modal-avatar">
                {{ getInitials(selectedReportStaff.staffFullName || selectedReportStaff.fullName || 'Staff') }}
              </div>
              <div>
                <h3>{{ selectedReportStaff.staffFullName || selectedReportStaff.fullName || 'Assigned Officer' }}</h3>
                <p>
                  <span>{{ selectedReportStaff.dutyPosition || selectedReportStaff.dutyRole || shift?.postName || 'General Assignment' }}</span>
                  <span> &bull; {{ shift?.shiftCode || 'Shift' }}</span>
                </p>
              </div>
            </div>
            <button type="button" class="duty-modal-close" (click)="closeStaffReportModal()" title="Close">
              <span class="material-symbols-outlined">close</span>
            </button>
          </div>

          <div class="duty-modal-body">
            <!-- Telemetry Summary Grid -->
            <div class="report-telemetry-grid">
              <div class="telemetry-tile">
                <span class="t-label">Clock-In</span>
                <strong class="t-val">{{ shift?.clockInUtc ? (shift.clockInUtc | date:'h:mm:ss a') : 'Not Recorded' }}</strong>
              </div>
              <div class="telemetry-tile">
                <span class="t-label">Clock-Out</span>
                <strong
                  class="t-val"
                  [style.color]="shift?.clockOutMethod === 'SystemAutoClose' ? '#dc2626' : ''"
                >
                  <ng-container *ngIf="shift?.clockOutMethod === 'SystemAutoClose'; else actualClockOutTpl">
                    Missed Clock-Out
                    <span style="display: block; font-size: 11px; font-weight: 600; color: #64748b; margin-top: 2px;">
                      Auto-closed {{ shift?.clockOutUtc ? (shift.clockOutUtc | date:'h:mm:ss a') : '' }}
                    </span>
                  </ng-container>
                  <ng-template #actualClockOutTpl>
                    {{ shift?.clockOutUtc ? (shift.clockOutUtc | date:'h:mm:ss a') : 'Not Recorded' }}
                  </ng-template>
                </strong>
              </div>
              <div class="telemetry-tile">
                <span class="t-label">Geofence</span>
                <strong
                  class="t-val"
                  [class.text-emerald]="shift?.isClockInGeofenceVerified ?? shift?.isGeofenceVerified"
                  [class.text-amber]="shift?.clockInUtc && !(shift?.isClockInGeofenceVerified ?? shift?.isGeofenceVerified)"
                >
                  {{ shift?.clockInUtc ? ((shift?.isClockInGeofenceVerified ?? shift?.isGeofenceVerified) ? 'Verified' : 'Out of Bounds') : 'Pending' }}
                </strong>
              </div>
              <div class="telemetry-tile">
                <span class="t-label">Duty Status</span>
                <strong class="t-val">{{ shift?.clockOutMethod === 'SystemAutoClose' ? 'Auto-Closed (Missed Clock-Out)' : (shift?.status || 'Scheduled') }}</strong>
              </div>
            </div>

            <!-- Live Selfie Audit Snapshot (if captured) -->
            <div class="report-modal-section" *ngIf="shift?.clockInPhotoUrl">
              <div class="section-label">
                <span class="material-symbols-outlined">photo_camera</span>
                <span>Clock-In Audit Snapshot</span>
              </div>
              <img [src]="shift.clockInPhotoUrl" alt="Clock-In Selfie Snapshot" class="report-selfie-img" />
            </div>

            <!-- Blocked Location Attempts for this Staff Member -->
            <div class="report-modal-section" *ngIf="getViolationsForStaff(selectedReportStaff).length > 0">
              <div class="section-label" style="color: #b91c1c;">
                <span class="material-symbols-outlined" style="color: #dc2626;">location_off</span>
                <span>Blocked Geofence Attempts ({{ getViolationsForStaff(selectedReportStaff).length }})</span>
              </div>
              <div class="violation-list">
                <div class="violation-item-card" *ngFor="let v of getViolationsForStaff(selectedReportStaff)">
                  <div class="violation-top-row">
                    <span class="violation-time" style="font-weight: 700; color: #0f172a;">{{ v.attemptedAtUtc | date:'EEE, d MMM y • h:mm:ss a' }}</span>
                    <span class="violation-action-badge">{{ v.action || 'Clock-In' }} Blocked</span>
                  </div>
                  <div class="violation-location-row">
                    <div class="violation-meta-pill" *ngIf="v.distanceMeters !== null && v.distanceMeters !== undefined">
                      <span class="material-symbols-outlined">straighten</span>
                      <span><strong>{{ v.distanceMeters | number:'1.0-0' }}m</strong> away (allowed: {{ v.allowedRadiusMeters || 250 }}m)</span>
                    </div>
                    <div class="violation-meta-pill" *ngIf="v.latitude !== null && v.latitude !== undefined && v.longitude !== null && v.longitude !== undefined">
                      <span class="material-symbols-outlined">my_location</span>
                      <span>{{ v.latitude | number:'1.5-5' }}, {{ v.longitude | number:'1.5-5' }}</span>
                    </div>
                    <div class="violation-meta-pill warn" *ngIf="v.latitude === null || v.latitude === undefined">
                      <span class="material-symbols-outlined">gps_off</span>
                      <span>Device GPS unavailable</span>
                    </div>
                    <a
                      *ngIf="v.latitude !== null && v.latitude !== undefined && v.longitude !== null && v.longitude !== undefined"
                      [href]="'https://www.google.com/maps?q=' + v.latitude + ',' + v.longitude"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="violation-map-link"
                    >
                      <span class="material-symbols-outlined">map</span>
                      <span>View Map</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>

            <!-- Duty Occurrence Report & Clock-In Notes -->
            <div class="report-modal-section">
              <div class="section-label">
                <span class="material-symbols-outlined">description</span>
                <span>Shift Occurrence Report &amp; Duty Notes</span>
              </div>
              <div class="report-content-box" *ngIf="shift?.reportContent; else noStaffReportTpl">
                {{ shift.reportContent }}
              </div>
              <ng-template #noStaffReportTpl>
                <div class="report-content-empty">
                  No occurrence report or clock-in notes have been submitted for this shift yet.
                </div>
              </ng-template>
            </div>

            <!-- Recent Duty History for this Staff Member -->
            <div class="report-modal-section">
              <div class="section-label">
                <span class="material-symbols-outlined">history</span>
                <span>Recent Duty History</span>
              </div>
              <div class="staff-picker-loading" *ngIf="isLoadingStaffHistory">
                <span class="material-symbols-outlined spin">sync</span>
                <span>Loading duty history...</span>
              </div>
              <div class="history-mini-list" *ngIf="!isLoadingStaffHistory && selectedStaffDutyHistory.length > 0">
                <div class="history-mini-row" *ngFor="let h of selectedStaffDutyHistory | slice:0:5">
                  <div>
                    <strong>{{ h.shiftCode || 'Shift' }} &mdash; {{ h.siteName || 'Venue' }}</strong>
                    <span>{{ h.startsAtUtc | date:'EEE, d MMM y • HH:mm' }}</span>
                  </div>
                  <span class="history-status-chip">{{ h.status || 'Recorded' }}</span>
                </div>
              </div>
              <div class="report-content-empty" *ngIf="!isLoadingStaffHistory && selectedStaffDutyHistory.length === 0">
                No previous shift history recorded for this staff member.
              </div>
            </div>
          </div>

          <div class="duty-modal-footer">
            <a
              *ngIf="selectedReportStaff.userId || selectedReportStaff.staffProfileId"
              [routerLink]="['/workforce/console/members', selectedReportStaff.userId || selectedReportStaff.staffProfileId]"
              class="btn btn-sm btn-outline"
              (click)="closeStaffReportModal()"
            >
              <span class="material-symbols-outlined">person</span>
              <span>Open Full Profile</span>
            </a>
            <button type="button" class="btn btn-sm btn-primary" (click)="closeStaffReportModal()">Close</button>
          </div>
        </div>
      </div>

      <!-- Modal 3: Admin Per-Staff Overtime Verification & Approval Modal -->
      <div class="duty-modal-backdrop" *ngIf="showOvertimeModal && selectedOvertimeStaff" (click)="closeReviewOvertimeModal()">
        <div class="duty-modal-card" (click)="$event.stopPropagation()">
          <div class="duty-modal-header">
            <div class="duty-modal-title-wrap">
              <div class="duty-modal-icon" style="background: #fffbeb; color: #d97706;">
                <span class="material-symbols-outlined">more_time</span>
              </div>
              <div>
                <h3>Review Extra Time (Overtime)</h3>
                <p>{{ selectedOvertimeStaff.staffFullName || selectedOvertimeStaff.fullName }} &bull; Requested +{{ selectedOvertimeStaff.extraMinutesRequested }} min</p>
              </div>
            </div>
            <button type="button" class="duty-modal-close" (click)="closeReviewOvertimeModal()">
              <span class="material-symbols-outlined">close</span>
            </button>
          </div>

          <div class="duty-modal-body">
            <div class="report-content-box" *ngIf="selectedOvertimeStaff.extraMinutesNote">
              <strong>Officer's Note:</strong> {{ selectedOvertimeStaff.extraMinutesNote }}
            </div>

            <div class="client-verify-strip" *ngIf="shift?.emergencyContactPhone">
              <span class="material-symbols-outlined">call</span>
              <span>Client Contact to Confirm: <strong>{{ shift.emergencyContactPhone }}</strong></span>
            </div>

            <div class="assign-field">
              <label>Approved Extra Minutes (adjust if client confirmed fewer/more minutes)</label>
              <input
                type="number"
                min="1"
                max="480"
                [(ngModel)]="approvedOvertimeMinutes"
                placeholder="e.g. 60"
              />
            </div>
          </div>

          <div class="duty-modal-footer">
            <button
              type="button"
              class="btn btn-sm btn-remove-staff"
              style="padding: 8px 14px; font-weight: 700;"
              [disabled]="isReviewingOvertime"
              (click)="submitOvertimeDecision(false)"
            >
              Decline (Main Hours Only)
            </button>
            <button
              type="button"
              class="btn btn-sm btn-primary"
              [disabled]="isReviewingOvertime || !approvedOvertimeMinutes || approvedOvertimeMinutes < 1"
              (click)="submitOvertimeDecision(true)"
            >
              <span class="material-symbols-outlined" *ngIf="!isReviewingOvertime">check_circle</span>
              <span class="material-symbols-outlined spin" *ngIf="isReviewingOvertime">sync</span>
              <span>{{ isReviewingOvertime ? 'Saving...' : 'Approve +' + (approvedOvertimeMinutes || 0) + ' min' }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Modal 4: Send Shift Reminder Modal (Upcoming Shifts) -->
      <div class="duty-modal-backdrop" *ngIf="showReminderModal" (click)="closeReminderModal()">
        <div class="duty-modal-card" style="max-width: 600px;" (click)="$event.stopPropagation()">
          <div class="duty-modal-header">
            <div class="duty-modal-title-wrap">
              <div class="duty-modal-icon" style="background: #eff6ff; color: #0050e5;">
                <span class="material-symbols-outlined">notifications_active</span>
              </div>
              <div>
                <h3>Send Shift Reminder</h3>
                <p>Sending to {{ getStaffList().length }} assigned personnel &bull; Logged in Message Pool</p>
              </div>
            </div>
            <button type="button" class="duty-modal-close" (click)="closeReminderModal()">
              <span class="material-symbols-outlined">close</span>
            </button>
          </div>

          <div class="duty-modal-body" style="display: flex; flex-direction: column; gap: 14px;">
            <div style="display: flex; flex-direction: column; gap: 6px;">
              <label style="font-size: 12.5px; font-weight: 700; color: #334155;">Email / Notification Subject</label>
              <input
                type="text"
                [(ngModel)]="reminderForm.subject"
                placeholder="Shift Reminder Subject..."
                style="width: 100%; box-sizing: border-box; padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13.5px;"
              />
            </div>

            <div style="display: flex; flex-direction: column; gap: 6px;">
              <label style="font-size: 12.5px; font-weight: 700; color: #334155;">Reminder Message (Edit or add extra notes below)</label>
              <div style="border: 1px solid #cbd5e1; border-radius: 10px; overflow: hidden; background: #fff;">
                <div style="display: flex; align-items: center; gap: 4px; padding: 6px 10px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; flex-wrap: wrap;">
                  <button type="button" (mousedown)="$event.preventDefault()" (click)="execReminderFormat('bold')" title="Bold" style="padding: 4px 8px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; font-weight: 800; font-size: 12.5px; cursor: pointer;">B</button>
                  <button type="button" (mousedown)="$event.preventDefault()" (click)="execReminderFormat('italic')" title="Italic" style="padding: 4px 8px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; font-style: italic; font-size: 12.5px; cursor: pointer;">I</button>
                  <button type="button" (mousedown)="$event.preventDefault()" (click)="execReminderFormat('underline')" title="Underline" style="padding: 4px 8px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; text-decoration: underline; font-size: 12.5px; cursor: pointer;">U</button>
                  <span style="width: 1px; height: 18px; background: #cbd5e1; margin: 0 4px;"></span>
                  <button type="button" (mousedown)="$event.preventDefault()" (click)="execReminderFormat('insertUnorderedList')" title="Bullet List" style="padding: 4px 8px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; font-size: 12px; cursor: pointer;">&bull; List</button>
                  <button type="button" (mousedown)="$event.preventDefault()" (click)="execReminderFormat('insertOrderedList')" title="Numbered List" style="padding: 4px 8px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; font-size: 12px; cursor: pointer;">1. List</button>
                  <button type="button" (mousedown)="$event.preventDefault()" (click)="execReminderFormat('removeFormat')" title="Clear Formatting" style="padding: 4px 8px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; font-size: 12px; color: #64748b; cursor: pointer; margin-left: auto;">Clear</button>
                </div>
                <div
                  #reminderEditor
                  contenteditable="true"
                  (input)="onReminderEditorInput($event)"
                  [innerHTML]="reminderEditorInitialHtml"
                  style="min-height: 200px; max-height: 300px; overflow-y: auto; padding: 12px 14px; font-size: 13.5px; line-height: 1.55; color: #0f172a; outline: none;"
                ></div>
              </div>
            </div>

            <div style="display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px;">
              <span style="font-size: 12px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.4px;">Delivery Channels (Logged to Message Pool)</span>
              <div style="display: flex; flex-wrap: wrap; gap: 16px;">
                <label style="display: inline-flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 600; color: #0f172a; cursor: pointer;">
                  <input type="checkbox" [(ngModel)]="reminderForm.sendEmail" />
                  <span>Email</span>
                </label>
                <label style="display: inline-flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 600; color: #0f172a; cursor: pointer;">
                  <input type="checkbox" [(ngModel)]="reminderForm.sendPush" />
                  <span>Push Notification</span>
                </label>
                <label style="display: inline-flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 600; color: #0f172a; cursor: pointer;">
                  <input type="checkbox" [(ngModel)]="reminderForm.sendInApp" />
                  <span>In-App Notification</span>
                </label>
              </div>
            </div>
          </div>

          <div class="duty-modal-footer">
            <button type="button" class="btn btn-sm btn-outline" (click)="closeReminderModal()" [disabled]="isSendingReminder">Cancel</button>
            <button
              type="button"
              class="btn btn-sm btn-primary"
              [disabled]="isSendingReminder"
              (click)="submitShiftReminder()"
            >
              <span class="material-symbols-outlined" *ngIf="!isSendingReminder">send</span>
              <span class="material-symbols-outlined spin" *ngIf="isSendingReminder">sync</span>
              <span>{{ isSendingReminder ? 'Sending...' : 'Send Reminder' }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .bcp-page-container {
      padding: 1.5rem 2rem;
      background-color: #f8fafc;
      min-height: calc(100vh - 70px);
      box-sizing: border-box;
    }

    .breadcrumb {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      font-size: 0.8125rem;
      color: #64748b;
      margin-bottom: 0.75rem;
    }

    .breadcrumb a {
      color: #64748b;
      text-decoration: none;
      transition: color 0.15s ease;
    }

    .breadcrumb a:hover {
      color: #0050e5;
    }

    .sep {
      color: #cbd5e1;
    }

    .current {
      color: #0f172a;
      font-weight: 600;
    }

    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      background: #ffffff;
      padding: 18px 22px;
      border-radius: 14px;
      border: 1px solid #e2e8f0;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.02);
      margin-bottom: 1.5rem;
      gap: 1.5rem;
    }

    .title-row {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      margin-bottom: 0.35rem;
    }

    .title-row h1 {
      font-size: 1.5rem;
      font-weight: 800;
      color: #0f172a;
      margin: 0;
      letter-spacing: -0.02em;
    }

    .subtitle {
      font-size: 0.875rem;
      color: #64748b;
      margin: 0;
      line-height: 1.4;
    }

    .code-badge {
      display: inline-block;
      padding: 0.2rem 0.5rem;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      color: #0050e5;
      font-size: 0.75rem;
      font-weight: 700;
      border-radius: 0.375rem;
    }

    .status-pill {
      display: inline-block;
      padding: 0.2rem 0.6rem;
      border-radius: 1rem;
      font-size: 0.75rem;
      font-weight: 700;
    }

    .status-completed { background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; font-weight: 700; }
    .status-in-progress { background: #eff6ff; color: #0050e5; }
    .status-scheduled { background: #f8fafc; color: #475569; border: 1px solid #e2e8f0; }
    .status-flagged { background: #fef2f2; color: #dc2626; }

    .header-actions {
      display: flex;
      gap: 0.75rem;
    }

    .btn {
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.55rem 1rem;
      font-size: 0.875rem;
      font-weight: 600;
      border-radius: 0.5rem;
      cursor: pointer;
      text-decoration: none;
      transition: all 0.15s ease;
      border: 1px solid transparent;
    }

    .btn-primary {
      background: #0050e5;
      color: #ffffff;
    }

    .btn-primary:hover {
      background: #0043c0;
    }

    .btn-outline {
      background: #ffffff;
      color: #334155;
      border-color: #cbd5e1;
    }

    .btn-outline:hover {
      background: #f8fafc;
      border-color: #94a3b8;
    }

    .btn-block {
      width: 100%;
      justify-content: center;
    }

    .spin {
      animation: spin 1s linear infinite;
    }

    @keyframes spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }

    /* Layout 2 Columns */
    .detail-layout {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      gap: 1.5rem;
      align-items: start;
    }

    @media (max-width: 1024px) {
      .detail-layout {
        grid-template-columns: 1fr;
      }
    }

    .column {
      display: flex;
      flex-direction: column;
      gap: 1.5rem;
    }

    .cms-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 0.75rem;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
      overflow: hidden;
    }

    .penalty-card.has-fine {
      border-color: #fca5a5;
    }

    .card-header {
      padding: 1.25rem 1.5rem;
      border-bottom: 1px solid #f1f5f9;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .card-title-group {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }

    .card-title-group h3 {
      font-size: 1rem;
      font-weight: 700;
      color: #0f172a;
      margin: 0;
    }

    .card-subtitle {
      font-size: 0.8125rem;
      color: #64748b;
      margin: 0.15rem 0 0 0;
    }

    .text-blue { color: #0050e5; }
    .text-danger { color: #dc2626; }
    .text-success { color: #16a34a; }
    .text-primary { color: #7c3aed; }
    .text-muted { color: #94a3b8; }

    .card-body {
      padding: 1.5rem;
      display: flex;
      flex-direction: column;
      gap: 1.25rem;
    }

    .btn-text-sm {
      background: none;
      border: none;
      color: #0050e5;
      font-size: 0.8125rem;
      font-weight: 600;
      text-decoration: none;
      cursor: pointer;
    }

    .btn-text-sm:hover {
      text-decoration: underline;
    }

    /* Staff Profile Banner */
    .staff-profile-banner {
      display: flex;
      align-items: center;
      gap: 1rem;
      padding: 1rem;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 0.5rem;
    }

    .staff-avatar-lg {
      width: 52px;
      height: 52px;
      border-radius: 50%;
      background: #0050e5;
      color: #ffffff;
      font-size: 1.25rem;
      font-weight: 800;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .staff-details {
      display: flex;
      flex-direction: column;
      gap: 0.2rem;
    }

    .staff-name {
      margin: 0;
      font-size: 1.125rem;
      font-weight: 700;
      color: #0f172a;
    }

    .staff-post-badge {
      font-size: 0.8125rem;
      color: #0050e5;
      font-weight: 600;
    }

    .meta-row {
      display: flex;
      gap: 0.5rem;
      flex-wrap: wrap;
    }

    .meta-pill {
      font-size: 0.6875rem;
      padding: 0.15rem 0.45rem;
      background: #e2e8f0;
      border-radius: 0.25rem;
      color: #334155;
    }

    /* Info Grid */
    .info-grid {
      display: flex;
      flex-direction: column;
      gap: 0.75rem;
    }

    .info-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 0.8125rem;
      padding-bottom: 0.5rem;
      border-bottom: 1px dashed #f1f5f9;
    }

    .info-label {
      color: #64748b;
    }

    .info-value {
      font-weight: 600;
      color: #0f172a;
      text-align: right;
    }

    .info-value a {
      color: #0050e5;
      text-decoration: none;
    }

    .overnight-tag {
      color: #7c3aed;
      font-weight: 700;
      font-size: 0.75rem;
    }

    /* Telemetry */
    .telemetry-status-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.75rem;
    }

    @media (max-width: 640px) {
      .telemetry-status-row {
        grid-template-columns: 1fr;
      }
    }

    .telemetry-badge {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.75rem;
      border-radius: 0.5rem;
      border: 1px solid #e2e8f0;
      background: #f8fafc;
    }

    .telemetry-badge.verified {
      background: #f0fdf4;
      border-color: #bbf7d0;
      color: #166534;
    }

    .telemetry-badge.unverified {
      background: #fef2f2;
      border-color: #fecaca;
      color: #991b1b;
    }

    .telemetry-badge span.material-symbols-outlined {
      font-size: 1.5rem;
    }

    .telemetry-badge strong {
      display: block;
      font-size: 0.8125rem;
    }

    .telemetry-badge span {
      font-size: 0.6875rem;
      color: #64748b;
    }

    .timing-comparison-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 0.75rem;
      text-align: center;
    }

    @media (max-width: 640px) {
      .timing-comparison-grid {
        grid-template-columns: repeat(2, 1fr);
      }
    }

    .timing-box {
      padding: 0.75rem 0.5rem;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 0.5rem;
      display: flex;
      flex-direction: column;
    }

    .timing-lbl {
      font-size: 0.625rem;
      font-weight: 700;
      color: #64748b;
      letter-spacing: 0.04em;
    }

    .timing-val {
      font-size: 1.125rem;
      font-weight: 800;
      color: #0f172a;
      margin: 0.2rem 0;
    }

    .timing-sub {
      font-size: 0.6875rem;
      color: #94a3b8;
    }

    .hours-summary-box {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 0.75rem;
      padding: 0.875rem;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-radius: 0.5rem;
      text-align: center;
    }

    .hour-stat {
      display: flex;
      flex-direction: column;
    }

    .hour-val {
      font-size: 1.35rem;
      font-weight: 800;
      color: #0f172a;
    }

    .hour-lbl {
      font-size: 0.6875rem;
      font-weight: 600;
      color: #475569;
    }

    .alert-flag-box {
      display: flex;
      align-items: flex-start;
      gap: 0.75rem;
      padding: 0.75rem;
      background: #fef2f2;
      border: 1px solid #fecaca;
      border-radius: 0.5rem;
      color: #991b1b;
      font-size: 0.8125rem;
    }

    .alert-flag-box p {
      margin: 0.2rem 0 0 0;
      font-size: 0.75rem;
      color: #b91c1c;
    }

    /* Form Controls */
    .form-group {
      display: flex;
      flex-direction: column;
      gap: 0.35rem;
    }

    .form-label {
      font-size: 0.8125rem;
      font-weight: 600;
      color: #334155;
    }

    .required {
      color: #ef4444;
    }

    .form-control {
      width: 100%;
      padding: 0.625rem 0.875rem;
      border: 1px solid #cbd5e1;
      border-radius: 0.5rem;
      font-size: 0.875rem;
      color: #0f172a;
      background: #ffffff;
      outline: none;
      box-sizing: border-box;
    }

    .form-control:focus {
      border-color: #0050e5;
      box-shadow: 0 0 0 3px rgba(0, 80, 229, 0.1);
    }

    .field-hint {
      font-size: 0.75rem;
      color: #64748b;
    }

    .briefing-box {
      display: flex;
      align-items: flex-start;
      gap: 0.5rem;
      padding: 0.75rem;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 0.5rem;
      font-size: 0.8125rem;
      color: #334155;
    }

    .briefing-box p {
      margin: 0;
      line-height: 1.4;
    }

    .report-submission-chip {
      font-size: 0.75rem;
      color: #166534;
      background: #f0fdf4;
      border: 1px solid #bbf7d0;
      padding: 0.2rem 0.5rem;
      border-radius: 0.375rem;
      font-weight: 600;
    }

    /* Penalty Card & Switch */
    .toggle-control-box {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0.75rem;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 0.5rem;
    }

    .toggle-text {
      display: flex;
      flex-direction: column;
    }

    .toggle-text strong {
      font-size: 0.8125rem;
      color: #0f172a;
    }

    .toggle-text span {
      font-size: 0.6875rem;
      color: #64748b;
    }

    .switch {
      position: relative;
      display: inline-block;
      width: 36px;
      height: 20px;
      flex-shrink: 0;
    }

    .switch input {
      opacity: 0;
      width: 0;
      height: 0;
    }

    .slider {
      position: absolute;
      cursor: pointer;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background-color: #cbd5e1;
      transition: 0.2s;
    }

    .slider:before {
      position: absolute;
      content: "";
      height: 14px;
      width: 14px;
      left: 3px;
      bottom: 3px;
      background-color: white;
      transition: 0.2s;
    }

    input:checked + .slider {
      background-color: #dc2626;
    }

    input:checked + .slider:before {
      transform: translateX(16px);
    }

    .slider.round {
      border-radius: 20px;
    }

    .slider.round:before {
      border-radius: 50%;
    }

    .fine-inputs-container {
      display: flex;
      flex-direction: column;
      gap: 1rem;
      padding: 1rem;
      background: #fff7ed;
      border: 1px solid #ffedd5;
      border-radius: 0.5rem;
    }

    .form-row-dual {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 1rem;
    }

    @media (max-width: 640px) {
      .form-row-dual {
        grid-template-columns: 1fr;
      }
    }

    .card-footer-actions {
      margin-top: 0.5rem;
    }

    .cms-loading-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 0.75rem;
      padding: 3rem;
      text-align: center;
      color: #64748b;
    }

    .cms-loading-card span {
      font-size: 2.5rem;
      color: #0050e5;
      margin-bottom: 0.5rem;
    }

    /* Danger & Lifecycle Governance Controls */
    .danger-lifecycle-card {
      margin-top: 1.5rem;
      border: 1px solid #e2e8f0;
      background: #ffffff;
      border-radius: 0.75rem;
      overflow: hidden;
      box-shadow: 0 1px 3px rgba(0,0,0,0.02);
    }
    .danger-header {
      background: #fafbfc;
      border-bottom: 1px solid #f1f5f9;
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 1rem 1.25rem;
    }
    .text-danger { color: #dc2626 !important; }
    .lifecycle-status-badge {
      font-size: 0.75rem;
      font-weight: 700;
      padding: 0.25rem 0.625rem;
      border-radius: 9999px;
      background: #eff6ff;
      color: #0050e5;
      border: 1px solid #bfdbfe;
    }
    .lifecycle-status-badge.suspended {
      background: #fff7ed;
      color: #c2410c;
      border-color: #ffedd5;
    }
    .danger-body {
      padding: 1.25rem;
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }
    .lifecycle-item {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 1rem;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 0.5rem;
      gap: 1rem;
    }
    .lifecycle-item.danger-item {
      background: #fff5f5;
      border-color: #fed7d7;
    }
    .lifecycle-text strong {
      font-size: 0.875rem;
      color: #0f172a;
      display: block;
      margin-bottom: 0.25rem;
    }
    .lifecycle-text p {
      margin: 0;
      font-size: 0.75rem;
      color: #64748b;
      line-height: 1.4;
    }
    .btn-lifecycle-action {
      display: inline-flex;
      align-items: center;
      gap: 0.375rem;
      padding: 0.5rem 1rem;
      border-radius: 0.5rem;
      font-size: 0.8125rem;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: all 0.15s ease;
      border: 1px solid transparent;
      flex-shrink: 0;
    }
    .btn-warning-outline {
      background: #ffffff;
      color: #c2410c;
      border-color: #fdba74;
    }
    .btn-warning-outline:hover:not(:disabled) {
      background: #fff7ed;
      border-color: #f97316;
    }
    .btn-success-outline {
      background: #ffffff;
      color: #059669;
      border-color: #a7f3d0;
    }
    .btn-success-outline:hover:not(:disabled) {
      background: #ecfdf5;
      border-color: #34d399;
    }
    .btn-danger-action {
      background: #dc2626;
      color: #ffffff;
      border-color: #dc2626;
    }
    .btn-danger-action:hover:not(:disabled) {
      background: #b91c1c;
      border-color: #b91c1c;
    }
    .btn-lifecycle-action:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    /* Assigned Personnel & Duty Roster Polished Styles */
    .header-roster-meta {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .headcount-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      border-radius: 999px;
      background: #eff6ff;
      color: #1d4ed8;
      border: 1px solid #bfdbfe;
      font-size: 12.5px;
      font-weight: 700;
      white-space: nowrap;
    }
    .headcount-badge.fully-staffed {
      background: #ecfdf5;
      color: #047857;
      border-color: #a7f3d0;
    }
    .headcount-badge .material-symbols-outlined {
      font-size: 17px;
    }
    .btn-header-assign {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 6px 12px;
      border-radius: 8px;
      font-size: 12.5px;
      font-weight: 700;
      background: #0050e5;
      color: #ffffff;
      border: none;
      cursor: pointer;
    }
    .btn-header-assign:hover {
      background: #0040bd;
    }
    .roster-list {
      display: flex;
      flex-direction: column;
      gap: 12px;
      margin-bottom: 18px;
    }
    .roster-item-card {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      padding: 14px 16px;
      border-radius: 12px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .roster-item-card:hover {
      border-color: #bfdbfe;
      box-shadow: 0 4px 12px rgba(0, 80, 229, 0.06);
    }
    .roster-main-info {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
      flex: 1;
    }
    .roster-avatar {
      width: 44px;
      height: 44px;
      border-radius: 12px;
      background: linear-gradient(135deg, #0050e5 0%, #2563eb 100%);
      color: #ffffff;
      font-weight: 800;
      font-size: 14px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      letter-spacing: 0.5px;
    }
    .roster-details {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
    }
    .roster-name-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    .roster-name {
      font-size: 14.5px;
      font-weight: 700;
      color: #0f172a;
      text-transform: capitalize;
    }
    .lead-badge {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      padding: 2px 8px;
      border-radius: 999px;
      background: #fef3c7;
      color: #b45309;
      font-size: 11px;
      font-weight: 700;
    }
    .lead-badge .material-symbols-outlined {
      font-size: 13px;
    }
    .confirm-badge {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
    }
    .confirm-badge .material-symbols-outlined {
      font-size: 14px;
    }
    .confirm-badge.confirmed {
      background: #dcfce7;
      color: #15803d;
    }
    .confirm-badge.pending {
      background: #fef3c7;
      color: #b45309;
    }
    .roster-post-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 8px;
    }
    .post-pill {
      display: inline-flex;
      align-items: center;
      padding: 2px 9px;
      border-radius: 6px;
      background: #eff6ff;
      color: #1d4ed8;
      font-size: 11.5px;
      font-weight: 600;
    }
    .staff-id-pill {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: 6px;
      background: #f1f5f9;
      color: #64748b;
      font-family: monospace;
      font-size: 11px;
      font-weight: 600;
    }
    .pay-override-pill {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: 6px;
      background: #ecfdf5;
      color: #047857;
      font-size: 11.5px;
      font-weight: 700;
    }
    .roster-actions {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .btn-report-action {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 7px 12px;
      border-radius: 8px;
      background: #0050e5;
      color: #ffffff;
      border: 1px solid #0050e5;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
    }
    .btn-report-action:hover {
      background: #0040bd;
    }
    .btn-report-action .material-symbols-outlined,
    .btn-view-profile .material-symbols-outlined,
    .btn-remove-staff .material-symbols-outlined {
      font-size: 16px;
    }
    .btn-remove-staff {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      padding: 7px 9px;
      border-radius: 8px;
      background: #ffffff;
      color: #dc2626;
      border: 1px solid #fecaca;
      cursor: pointer;
    }
    .btn-remove-staff:hover:not(:disabled) {
      background: #fef2f2;
      border-color: #f87171;
    }
    .open-slots-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      padding: 14px 16px;
      border-radius: 12px;
      background: #fffbeb;
      border: 1px solid #fde68a;
      margin-bottom: 18px;
    }
    .open-slots-left,
    .empty-roster-left {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }
    .open-slots-icon,
    .empty-roster-icon {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      background: #fef3c7;
      color: #b45309;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .open-slots-content strong,
    .empty-roster-text strong {
      display: block;
      font-size: 13.5px;
      color: #0f172a;
      margin-bottom: 2px;
    }
    .open-slots-content p,
    .empty-roster-text p {
      margin: 0;
      font-size: 12.5px;
      color: #64748b;
    }
    .btn-assign-cta {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .empty-roster-state {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 14px;
      padding: 16px;
      border-radius: 12px;
      background: #f8fafc;
      border: 1px dashed #cbd5e1;
      margin-bottom: 18px;
    }

    /* Modals */
    .duty-modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.65);
      backdrop-filter: blur(3px);
      z-index: 1060;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    .duty-modal-card {
      background: #ffffff;
      border-radius: 16px;
      width: 100%;
      max-width: 540px;
      max-height: 90vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
      border: 1px solid #e2e8f0;
    }
    .duty-report-modal-card {
      max-width: 640px;
    }
    .duty-modal-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 20px;
      border-bottom: 1px solid #e2e8f0;
      background: #f8fafc;
    }
    .duty-modal-title-wrap {
      display: flex;
      align-items: center;
      gap: 12px;
      min-width: 0;
    }
    .duty-modal-icon {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      background: #eff6ff;
      color: #0050e5;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .duty-modal-title-wrap h3 {
      margin: 0;
      font-size: 16px;
      font-weight: 800;
      color: #0f172a;
    }
    .duty-modal-title-wrap p {
      margin: 2px 0 0 0;
      font-size: 12.5px;
      color: #64748b;
    }
    .duty-modal-close {
      background: transparent;
      border: none;
      color: #64748b;
      cursor: pointer;
      width: 34px;
      height: 34px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .duty-modal-close:hover {
      background: #e2e8f0;
      color: #0f172a;
    }
    .duty-modal-body {
      padding: 18px 20px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .duty-modal-footer {
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 10px;
      padding: 14px 20px;
      border-top: 1px solid #e2e8f0;
      background: #f8fafc;
    }
    .modal-search-box {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      background: #ffffff;
    }
    .modal-search-box input {
      border: none;
      outline: none;
      width: 100%;
      font-size: 13.5px;
      color: #0f172a;
    }
    .staff-picker-list {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 10px;
      max-height: 380px;
      overflow-y: auto;
      padding-right: 4px;
    }
    .staff-picker-row {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 10px 12px;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .staff-picker-row.selected {
      background: #eff6ff;
      border-color: #0050e5;
    }
    .picker-avatar {
      width: 34px;
      height: 34px;
      border-radius: 8px;
      background: #0050e5;
      color: #ffffff;
      font-size: 12px;
      font-weight: 700;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .picker-info {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .picker-info strong {
      font-size: 13.5px;
      color: #0f172a;
    }
    .picker-info span {
      font-size: 12px;
      color: #64748b;
    }
    .staff-picker-loading,
    .staff-picker-empty {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 20px;
      color: #64748b;
      font-size: 13px;
      background: #f8fafc;
      border-radius: 10px;
    }
    .assign-options-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      padding-top: 6px;
      border-top: 1px solid #f1f5f9;
    }
    .assign-field label {
      display: block;
      font-size: 12px;
      font-weight: 600;
      color: #334155;
      margin-bottom: 4px;
    }
    .assign-field input {
      width: 100%;
      box-sizing: border-box;
      padding: 8px 10px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-size: 13px;
    }
    .assign-lead-toggle {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 10px;
      border-radius: 8px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      cursor: pointer;
    }
    .assign-lead-toggle strong {
      display: block;
      font-size: 12.5px;
      color: #0f172a;
    }
    .assign-lead-toggle span {
      font-size: 11px;
      color: #64748b;
    }
    .report-telemetry-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
    }
    .telemetry-tile {
      padding: 10px 12px;
      border-radius: 10px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      display: flex;
      flex-direction: column;
      gap: 3px;
    }
    .telemetry-tile .t-label {
      font-size: 11px;
      color: #64748b;
      font-weight: 600;
      text-transform: uppercase;
    }
    .telemetry-tile .t-val {
      font-size: 13px;
      color: #0f172a;
      font-weight: 700;
    }
    .text-emerald { color: #059669 !important; }
    .text-amber { color: #d97706 !important; }
    .report-modal-section {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .section-label {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12.5px;
      font-weight: 700;
      color: #334155;
    }
    .section-label .material-symbols-outlined {
      font-size: 17px;
      color: #0050e5;
    }
    .report-content-box {
      padding: 12px 14px;
      border-radius: 10px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      font-size: 13px;
      color: #1e293b;
      white-space: pre-wrap;
      line-height: 1.5;
    }
    .report-content-empty {
      padding: 12px 14px;
      border-radius: 10px;
      background: #f8fafc;
      border: 1px dashed #cbd5e1;
      font-size: 12.5px;
      color: #64748b;
    }
    .report-selfie-img {
      max-width: 100%;
      max-height: 220px;
      object-fit: cover;
      border-radius: 10px;
      border: 1px solid #e2e8f0;
    }
    .history-mini-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .history-mini-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 8px 12px;
      border-radius: 8px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
    }
    .history-mini-row strong {
      display: block;
      font-size: 12.5px;
      color: #0f172a;
    }
    .history-mini-row span {
      font-size: 11.5px;
      color: #64748b;
    }
    .history-status-chip {
      padding: 2px 8px;
      border-radius: 999px;
      background: #eff6ff;
      color: #1d4ed8 !important;
      font-weight: 700;
      font-size: 11px !important;
      white-space: nowrap;
    }

    .overtime-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 9px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 700;
    }
    .overtime-pill .material-symbols-outlined {
      font-size: 14px;
    }
    .overtime-pill.pending {
      background: #fef3c7;
      color: #b45309;
      border: 1px solid #fde68a;
    }
    .overtime-pill.approved {
      background: #dcfce7;
      color: #15803d;
      border: 1px solid #bbf7d0;
    }
    .overtime-pill.declined {
      background: #ffe4e6;
      color: #be123c;
      border: 1px solid #fecdd3;
    }
    .overtime-note-callout {
      display: flex;
      align-items: flex-start;
      gap: 6px;
      margin-top: 4px;
      padding: 6px 10px;
      border-radius: 8px;
      background: #fffbeb;
      border: 1px solid #fde68a;
      font-size: 12px;
      color: #78350f;
    }
    .overtime-note-callout .material-symbols-outlined {
      font-size: 15px;
      color: #d97706;
      margin-top: 1px;
    }
    .btn-approve-overtime {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 7px 12px;
      border-radius: 8px;
      background: #fef3c7;
      color: #b45309;
      border: 1px solid #f59e0b;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
    }
    .btn-approve-overtime:hover {
      background: #fde68a;
    }
    .client-verify-strip {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 10px 12px;
      border-radius: 8px;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      color: #1e3a8a;
      font-size: 13px;
    }

    /* Blocked Geofence Violations Styles */
    .geofence-violations-card {
      border: 1px solid #fecaca !important;
    }
    .violation-count-pill {
      display: inline-flex;
      align-items: center;
      padding: 4px 10px;
      border-radius: 999px;
      background: #fee2e2;
      color: #b91c1c;
      font-size: 12px;
      font-weight: 700;
      white-space: nowrap;
    }
    .violation-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .violation-item-card {
      padding: 12px 14px;
      border-radius: 10px;
      background: #fef2f2;
      border: 1px solid #fecaca;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .violation-top-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
    }
    .violation-who {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .violation-avatar {
      width: 34px;
      height: 34px;
      border-radius: 8px;
      background: #dc2626;
      color: #ffffff;
      font-size: 12px;
      font-weight: 800;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .violation-name {
      display: block;
      font-size: 13.5px;
      font-weight: 700;
      color: #0f172a;
      text-transform: capitalize;
    }
    .violation-time {
      display: block;
      font-size: 11.5px;
      color: #64748b;
    }
    .violation-action-badge {
      padding: 3px 9px;
      border-radius: 999px;
      background: #dc2626;
      color: #ffffff;
      font-size: 11px;
      font-weight: 700;
      white-space: nowrap;
    }
    .violation-location-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .violation-meta-pill {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 9px;
      border-radius: 6px;
      background: #ffffff;
      border: 1px solid #fecaca;
      color: #334155;
      font-size: 11.5px;
      font-weight: 600;
    }
    .violation-meta-pill.warn {
      background: #fffbeb;
      border-color: #fde68a;
      color: #b45309;
    }
    .violation-meta-pill .material-symbols-outlined {
      font-size: 15px;
      color: #dc2626;
    }
    .violation-footer-row {
      display: flex;
      justify-content: flex-start;
    }
    .btn-open-map,
    .violation-map-link {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 12px;
      font-weight: 700;
      color: #0050e5;
      text-decoration: none;
    }
    .violation-map-link {
      padding: 4px 9px;
      border-radius: 6px;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
    }
    .violation-map-link .material-symbols-outlined {
      font-size: 15px;
    }

    /* Mobile Responsiveness */
    @media (max-width: 900px) {
      .detail-layout {
        grid-template-columns: 1fr !important;
      }
    }
    @media (max-width: 768px) {
      .bcp-page-container {
        padding: 12px !important;
      }
      .card-header {
        flex-direction: column !important;
        align-items: flex-start !important;
        gap: 12px !important;
      }
      .header-roster-meta {
        width: 100%;
        justify-content: space-between;
      }
      .roster-item-card {
        flex-direction: column;
        align-items: stretch;
        gap: 12px;
      }
      .roster-actions {
        width: 100%;
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }
      .roster-actions .btn-report-action,
      .roster-actions .btn-view-profile {
        flex: 1 1 auto;
        justify-content: center;
      }
      .open-slots-banner,
      .empty-roster-state {
        flex-direction: column;
        align-items: stretch;
      }
      .btn-assign-cta {
        width: 100%;
        justify-content: center;
      }
      .assign-options-grid {
        grid-template-columns: 1fr;
      }
      .report-telemetry-grid {
        grid-template-columns: repeat(2, 1fr);
      }
      .lifecycle-item {
        flex-direction: column;
        align-items: flex-start;
      }
      .btn-lifecycle-action {
        width: 100%;
        justify-content: center;
      }
      .duty-modal-footer {
        flex-direction: column-reverse;
        align-items: stretch;
      }
      .duty-modal-footer .btn {
        width: 100%;
        justify-content: center;
      }
    }
  `]
})
export class WorkforceDutyDetailComponent implements OnInit {
  shiftId = '';
  shift: any = null;
  isLoading = false;
  isSaving = false;
  isPerformingLifecycle = false;
  currencySymbol = '';

  // Form State
  dutyStatus = 'Completed';
  reportContent = '';

  // Fine State
  fineAttached = false;
  fineAmount: number | null = null;
  fineReasonPreset = '';
  fineReason = '';
  fineAuthorizedBy = '';
  fineStatus = 'Applied';

  // Inline Staff Assignment Modal State
  showAssignStaffModal = false;
  isLoadingStaffDirectory = false;
  isUpdatingRoster = false;
  allStaffMembers: any[] = [];
  assignSearchTerm = '';
  selectedStaffUserIds: string[] = [];
  assignAsLeadOfficer = false;
  assignRequiresAcceptance = true;
  leadOfficerUserId = '';
  assignPayOverride: number | null = null;

  // Per-Staff Report Modal State
  showStaffReportModal = false;
  selectedReportStaff: any = null;
  isLoadingStaffHistory = false;
  selectedStaffDutyHistory: any[] = [];

  // Per-Staff Overtime Approval Modal State
  showOvertimeModal = false;
  selectedOvertimeStaff: any = null;
  approvedOvertimeMinutes = 0;
  isReviewingOvertime = false;

  // Send Shift Reminder Modal State (Upcoming Shifts)
  showReminderModal = false;
  isSendingReminder = false;
  reminderForm = {
    subject: '',
    message: '',
    sendEmail: true,
    sendPush: false,
    sendInApp: false
  };

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private workforceService: WorkforceService,
    private toast: ToastService,
    private api: ApiService
  ) { }

  ngOnInit(): void {
    this.workforceService.getTenantCurrency().subscribe({
      next: (res: any) => {
        if (res?.data?.currencySymbol) {
          this.currencySymbol = res.data.currencySymbol;
        }
      },
      error: () => { }
    });

    this.route.params.subscribe((params) => {
      if (params['id']) {
        this.shiftId = params['id'];
        this.loadShiftReport();
      }
    });
  }

  loadShiftReport(): void {
    this.isLoading = true;
    this.workforceService.getShiftReport(this.shiftId).subscribe({
      next: (res: any) => {
        this.isLoading = false;
        const data = res?.data || res;
        if (!data) return;

        this.shift = data;
        this.dutyStatus = data.status || 'Completed';
        this.reportContent = data.reportContent || '';

        this.fineAttached = !!data.fineAttached;
        this.fineAmount = data.fineAmount;
        this.fineReason = data.fineReason || '';
        this.fineAuthorizedBy = data.fineAuthorizedBy || '';
        this.fineStatus = data.fineStatus || 'Applied';

        // Check if preset matches
        const presets = [
          'Late check-in > 30 mins',
          'Uniform / ID Badge violation',
          'Abandoned post before handover',
          'Sleeping / inattention on duty',
          'Failure to submit occurrence report',
          'Out of geofence bounds violation'
        ];
        if (presets.includes(this.fineReason)) {
          this.fineReasonPreset = this.fineReason;
        } else if (this.fineReason) {
          this.fineReasonPreset = 'Custom';
        }
      },
      error: (err) => {
        this.isLoading = false;
        this.toast.error(err?.error?.message || 'Failed to load duty report.');
      }
    });
  }

  onPresetChange(): void {
    if (this.fineReasonPreset && this.fineReasonPreset !== 'Custom') {
      this.fineReason = this.fineReasonPreset;
    }
  }

  saveReportAndFines(): void {
    if (this.fineAttached && (!this.fineAmount || this.fineAmount <= 0)) {
      this.toast.error('Please enter a valid fine amount greater than zero.');
      return;
    }

    if (this.fineAttached && !this.fineReason) {
      this.toast.error('Please specify a violation reason for the attached fine.');
      return;
    }

    this.isSaving = true;

    const payload = {
      reportContent: this.reportContent,
      dutyStatus: this.dutyStatus,
      fineAttached: this.fineAttached,
      fineAmount: this.fineAttached ? this.fineAmount : null,
      fineReason: this.fineAttached ? (this.fineReasonPreset === 'Custom' ? this.fineReason : (this.fineReasonPreset || this.fineReason)) : null,
      fineAuthorizedBy: this.fineAuthorizedBy,
      fineStatus: this.fineAttached ? this.fineStatus : null
    };

    this.workforceService.submitShiftReport(this.shiftId, payload).subscribe({
      next: () => {
        this.isSaving = false;
        this.toast.success('Duty report and fine records saved successfully.');
        // Refresh shift state
        this.loadShiftReport();
      },
      error: (err) => {
        this.isSaving = false;
        this.toast.error(err?.error?.message || 'Failed to save duty report.');
      }
    });
  }

  goBack(): void {
    this.router.navigate(['/workforce/console/shifts']);
  }

  toggleSuspendShift(): void {
    if (!this.shift) return;
    const isCurrentlySuspended = this.shift.status === 'Suspended' || this.shift.status === 'Cancelled';
    const newStatus = isCurrentlySuspended ? 'Scheduled' : 'Suspended';
    const actionLabel = isCurrentlySuspended ? 'reactivate' : 'suspend';

    if (!confirm(`Are you sure you want to ${actionLabel} shift ${this.shift.shiftCode || ''}?`)) {
      return;
    }

    this.isPerformingLifecycle = true;
    const updated = {
      ...this.shift,
      status: newStatus
    };

    this.workforceService.updateShift(this.shift.id, updated).subscribe({
      next: () => {
        this.isPerformingLifecycle = false;
        this.shift.status = newStatus;
        this.dutyStatus = newStatus;
        this.toast.success(`Shift ${this.shift.shiftCode || ''} ${actionLabel}d successfully.`);
      },
      error: (err) => {
        this.isPerformingLifecycle = false;
        this.toast.error(err?.error?.message || `Failed to ${actionLabel} shift.`);
      }
    });
  }

  showLifecycleModal = false;
  lifecycleModalMode: 'delete' | 'archive' = 'archive';
  deleteConfirmCode = '';

  /**
   * True when the shift is Completed/Done/Archived or already has clock-in/clock-out attendance records.
   * Worked/done shifts show Archive (protecting payroll & audit logs); unworked shifts show Delete.
   */
  get isShiftWorkedOrDone(): boolean {
    if (!this.shift) return false;
    const st = (this.shift.status || '').toLowerCase();
    return st === 'completed' || st === 'done' || st === 'closed' || st === 'archived'
      || !!this.shift.isClockedIn
      || !!this.shift.isClockedOut
      || !!this.shift.clockInUtc
      || !!this.shift.clockOutUtc
      || !!this.shift.actualClockInUtc
      || !!this.shift.actualClockOutUtc;
  }

  get isShiftArchived(): boolean {
    return (this.shift?.status || '').toLowerCase() === 'archived';
  }

  openDeleteShiftModal(): void {
    this.deleteConfirmCode = '';
    this.lifecycleModalMode = 'delete';
    this.showLifecycleModal = true;
  }

  openArchiveShiftModal(): void {
    this.lifecycleModalMode = 'archive';
    this.showLifecycleModal = true;
  }

  closeLifecycleModal(): void {
    if (this.isPerformingLifecycle) return;
    this.showLifecycleModal = false;
    this.deleteConfirmCode = '';
  }

  executeDeleteShift(): void {
    if (!this.shift) return;
    const code = this.shift.shiftCode || '';
    if (this.deleteConfirmCode.trim() !== code) {
      this.toast.warning('Shift code did not match.');
      return;
    }

    this.isPerformingLifecycle = true;
    this.workforceService.deleteShift(this.shift.id).subscribe({
      next: (res: any) => {
        this.isPerformingLifecycle = false;
        this.showLifecycleModal = false;
        this.toast.success(res?.message || `Shift ${code} deleted successfully.`);
        this.router.navigate(['/workforce/console/shifts']);
      },
      error: (err) => {
        this.isPerformingLifecycle = false;
        this.toast.error(err?.error?.message || 'Failed to delete shift.');
      }
    });
  }

  executeArchiveShift(): void {
    if (!this.shift) return;
    const code = this.shift.shiftCode || '';
    this.isPerformingLifecycle = true;
    this.api.post<any>(`workforce/shifts/${this.shift.id}/archive`, {}).subscribe({
      next: (res: any) => {
        this.isPerformingLifecycle = false;
        this.showLifecycleModal = false;
        this.shift.status = 'Archived';
        this.dutyStatus = 'Archived';
        this.toast.success(res?.message || `Shift ${code} archived safely.`);
      },
      error: (err) => {
        this.isPerformingLifecycle = false;
        this.toast.error(err?.error?.message || 'Failed to archive shift.');
      }
    });
  }

  executeRestoreShift(): void {
    if (!this.shift) return;
    const code = this.shift.shiftCode || '';
    this.isPerformingLifecycle = true;
    this.api.post<any>(`workforce/shifts/${this.shift.id}/restore`, {}).subscribe({
      next: (res: any) => {
        this.isPerformingLifecycle = false;
        const restored = res?.data || 'Completed';
        this.shift.status = restored;
        this.dutyStatus = restored;
        this.toast.success(res?.message || `Shift ${code} restored to ${restored}.`);
      },
      error: (err) => {
        this.isPerformingLifecycle = false;
        this.toast.error(err?.error?.message || 'Failed to restore shift.');
      }
    });
  }

  getStatusClass(s: any): string {
    if (!s) return 'status-scheduled';
    const st = (s.status || '').toLowerCase();
    if (s.isFlagged || s.fineAttached) return 'status-flagged';
    if (st === 'completed' || st === 'done' || st === 'closed' || s.isClockedOut) return 'status-completed';
    if (st === 'inprogress' || st === 'active') return 'status-in-progress';
    if (st === 'suspended' || st === 'cancelled') return 'status-flagged';
    return 'status-scheduled';
  }

  getStaffList(): any[] {
    if (!this.shift) return [];
    if (this.shift.assignments && Array.isArray(this.shift.assignments) && this.shift.assignments.length > 0) {
      return this.shift.assignments;
    }
    if (this.shift.assignedUserId || this.shift.assignedUserName) {
      return [{
        userId: this.shift.assignedUserId,
        staffFullName: this.shift.assignedUserName || 'Assigned Officer',
        dutyPosition: this.shift.postName || 'Security Officer',
        isConfirmedByGuard: this.shift.isConfirmedByGuard,
        isLeadOfficer: true,
        status: this.shift.isConfirmedByGuard ? 'Confirmed' : 'Pending'
      }];
    }
    return [];
  }

  getRequiredCount(): number {
    return this.shift?.requiredStaffCount || 1;
  }

  getOpenSlotsCount(): number {
    if (!this.shift) return 0;
    const required = this.getRequiredCount();
    const assigned = this.getStaffList().length;
    if (this.shift.openSlotsRemaining !== undefined && this.shift.openSlotsRemaining !== null) {
      return Math.max(0, this.shift.openSlotsRemaining);
    }
    return Math.max(0, required - assigned);
  }

  isFullyStaffed(): boolean {
    return this.getStaffList().length >= this.getRequiredCount();
  }

  getAssignedStaffSummary(): string {
    const list = this.getStaffList();
    if (list.length === 0) return 'Unassigned Post';
    if (list.length === 1) return list[0].staffFullName || list[0].fullName || this.shift.assignedUserName || 'Assigned Officer';
    const first = list[0].staffFullName || list[0].fullName || this.shift.assignedUserName || 'Assigned Officer';
    return `${first} (+${list.length - 1} more personnel)`;
  }

  getInitials(name: string): string {
    if (!name) return '??';
    const parts = name.trim().split(' ');
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  }

  /**
   * Determines whether the shift is locked from roster changes (Completed, Cancelled, or Past).
   *
   * @returns True if staff assignments can no longer be modified.
   */
  isShiftLocked(): boolean {
    if (!this.shift) return true;
    const st = (this.shift.status || '').toLowerCase();
    if (st === 'completed' || st === 'done' || st === 'closed' || st === 'cancelled' || st === 'missed') {
      return true;
    }
    if (this.shift.endsAtUtc && new Date(this.shift.endsAtUtc).getTime() < Date.now()) {
      return true;
    }
    return false;
  }

  /**
   * Returns unassigned organization staff filtered by search term for the Assign Staff modal.
   */
  get filteredAvailableStaff(): any[] {
    const assignedIds = new Set(
      this.getStaffList().map(s => (s.userId || s.staffProfileId || '').toLowerCase()).filter(Boolean)
    );
    const term = (this.assignSearchTerm || '').toLowerCase().trim();
    return this.allStaffMembers.filter(m => {
      const uid = (m.id || m.userId || '').toLowerCase();
      if (uid && assignedIds.has(uid)) return false;
      if (!term) return true;
      return (m.fullName || '').toLowerCase().includes(term) ||
             (m.email || '').toLowerCase().includes(term) ||
             (m.jobRoleTitle || '').toLowerCase().includes(term);
    });
  }

  /**
   * Opens the inline Assign Staff modal and loads the tenant staff directory if needed.
   */
  openAssignStaffModal(): void {
    this.showAssignStaffModal = true;
    this.assignSearchTerm = '';
    this.selectedStaffUserIds = [];
    this.leadOfficerUserId = '';
    this.assignAsLeadOfficer = this.getStaffList().length === 0;
    this.assignRequiresAcceptance = (this.shift?.assignmentMode || 'Offer') !== 'Mandatory';
    this.assignPayOverride = null;

    if (this.allStaffMembers.length === 0) {
      this.isLoadingStaffDirectory = true;
      this.workforceService.getMembers().subscribe({
        next: (res: any) => {
          this.isLoadingStaffDirectory = false;
          this.allStaffMembers = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
        },
        error: () => {
          this.isLoadingStaffDirectory = false;
          this.toast.error('Failed to load staff directory.');
        }
      });
    }
  }

  get selectedStaffObjects(): any[] {
    return this.allStaffMembers.filter(m => this.selectedStaffUserIds.includes(m.id || m.userId));
  }

  isStaffSelected(userId: string): boolean {
    return !!userId && this.selectedStaffUserIds.includes(userId);
  }

  toggleStaffSelection(userId: string): void {
    if (!userId) return;
    if (this.selectedStaffUserIds.includes(userId)) {
      this.selectedStaffUserIds = this.selectedStaffUserIds.filter(id => id !== userId);
    } else {
      const maxSlots = this.getOpenSlotsCount();
      if (this.selectedStaffUserIds.length >= maxSlots) {
        this.toast.warning(`This shift only has ${maxSlots} open slot${maxSlots === 1 ? '' : 's'} remaining.`);
        return;
      }
      this.selectedStaffUserIds = [...this.selectedStaffUserIds, userId];
    }
    this.syncLeadOfficerSelection();
  }

  selectAllFilteredStaff(): void {
    const maxSlots = this.getOpenSlotsCount();
    const ids = this.filteredAvailableStaff.map((m: any) => m.id || m.userId).filter(Boolean);
    const merged = Array.from(new Set([...this.selectedStaffUserIds, ...ids])).slice(0, maxSlots);
    this.selectedStaffUserIds = merged;
    if (ids.length > maxSlots) {
      this.toast.info(`Selected ${merged.length} staff member(s) to match the ${maxSlots} open slot(s) remaining.`);
    }
    this.syncLeadOfficerSelection();
  }

  private syncLeadOfficerSelection(): void {
    if (this.selectedStaffUserIds.length === 0) {
      this.leadOfficerUserId = '';
    } else if (!this.leadOfficerUserId || !this.selectedStaffUserIds.includes(this.leadOfficerUserId)) {
      this.leadOfficerUserId = this.selectedStaffUserIds[0];
    }
  }

  /**
   * Closes the inline Assign Staff modal.
   */
  closeAssignStaffModal(): void {
    this.showAssignStaffModal = false;
  }

  /**
   * Assigns the selected staff member(s) to this shift via updateShift and refreshes the roster.
   */
  confirmAssignStaff(): void {
    if (!this.shift || this.selectedStaffUserIds.length === 0) return;
    const existing = this.getStaffList().map(s => ({
      userId: s.userId || s.staffProfileId,
      staffFullName: s.staffFullName || null,
      dutyPosition: s.dutyPosition || s.dutyRole || this.shift.postName || 'General Assignment',
      isLeadOfficer: !!s.isLeadOfficer,
      hourlyPayRateOverride: s.hourlyPayRateOverride ?? null
    }));

    const designatedLeadId = this.assignAsLeadOfficer
      ? (this.leadOfficerUserId && this.selectedStaffUserIds.includes(this.leadOfficerUserId)
          ? this.leadOfficerUserId
          : this.selectedStaffUserIds[0])
      : '';

    const existingIds = new Set(existing.map(e => e.userId));
    let addedCount = 0;
    this.selectedStaffUserIds.forEach((uid) => {
      if (!existingIds.has(uid)) {
        const m = this.allStaffMembers.find(x => (x.id || x.userId) === uid);
        existing.push({
          userId: uid,
          staffFullName: m?.fullName || m?.email || null,
          dutyPosition: this.shift.postName || 'General Assignment',
          isLeadOfficer: this.assignAsLeadOfficer && uid === designatedLeadId,
          hourlyPayRateOverride: this.assignPayOverride && this.assignPayOverride > 0 ? this.assignPayOverride : null
        });
        existingIds.add(uid);
        addedCount++;
      }
    });

    if (addedCount === 0) return;

    const reqCount = this.getRequiredCount();
    if (existing.length > reqCount) {
      this.toast.error(`Cannot assign ${existing.length} staff member(s) because Required Headcount is ${reqCount}.`);
      return;
    }

    this.isUpdatingRoster = true;
    const payload = {
      ...this.shift,
      assignmentMode: this.assignRequiresAcceptance ? 'Offer' : 'Mandatory',
      assignments: existing,
      assignedUserIds: existing.map(a => a.userId).filter(Boolean)
    };

    this.workforceService.updateShift(this.shift.id, payload).subscribe({
      next: () => {
        this.isUpdatingRoster = false;
        this.showAssignStaffModal = false;
        this.toast.success(`${addedCount} staff member(s) assigned to shift.`);
        this.loadShiftReport();
      },
      error: (err: any) => {
        this.isUpdatingRoster = false;
        this.toast.error(err?.error?.message || 'Failed to assign staff member(s).');
      }
    });
  }

  /**
   * Removes an assigned staff member from an upcoming shift roster.
   *
   * @param staff The staff assignment record to remove.
   */
  removeAssignedStaff(staff: any): void {
    if (!this.shift || this.isShiftLocked()) return;
    const name = staff.staffFullName || staff.fullName || 'this staff member';
    if (!confirm(`Remove ${name} from shift ${this.shift.shiftCode || ''}?`)) {
      return;
    }

    const targetId = staff.userId || staff.staffProfileId;
    const remaining = this.getStaffList()
      .filter(s => (s.userId || s.staffProfileId) !== targetId)
      .map(s => ({
        userId: s.userId || s.staffProfileId,
        dutyPosition: s.dutyPosition || s.dutyRole || this.shift.postName || 'General Assignment',
        isLeadOfficer: !!s.isLeadOfficer,
        hourlyPayRateOverride: s.hourlyPayRateOverride ?? null
      }));

    this.isUpdatingRoster = true;
    const payload = {
      ...this.shift,
      assignments: remaining,
      assignedUserIds: remaining.map(a => a.userId).filter(Boolean)
    };

    this.workforceService.updateShift(this.shift.id, payload).subscribe({
      next: () => {
        this.isUpdatingRoster = false;
        this.toast.success(`${name} removed from shift.`);
        this.loadShiftReport();
      },
      error: (err: any) => {
        this.isUpdatingRoster = false;
        this.toast.error(err?.error?.message || 'Failed to remove staff member.');
      }
    });
  }

  /**
   * Opens the per-staff Duty Report & Attendance Telemetry modal and loads recent duty history.
   *
   * @param staff Selected assigned staff member record.
   */
  openStaffReportModal(staff: any): void {
    this.selectedReportStaff = staff;
    this.showStaffReportModal = true;
    this.selectedStaffDutyHistory = [];

    const uid = staff.userId || staff.staffProfileId;
    if (uid) {
      this.isLoadingStaffHistory = true;
      this.workforceService.getStaffDutyHistory(uid).subscribe({
        next: (res: any) => {
          this.isLoadingStaffHistory = false;
          this.selectedStaffDutyHistory = Array.isArray(res?.data) ? res.data : (Array.isArray(res) ? res : []);
        },
        error: () => {
          this.isLoadingStaffHistory = false;
        }
      });
    }
  }

  /**
   * Closes the per-staff Duty Report modal.
   */
  closeStaffReportModal(): void {
    this.showStaffReportModal = false;
    this.selectedReportStaff = null;
  }

  /**
   * Returns all blocked out-of-geofence Clock-In/Out attempts recorded against this shift.
   */
  getGeofenceViolations(): any[] {
    return Array.isArray(this.shift?.geofenceViolations) ? this.shift.geofenceViolations : [];
  }

  /**
   * Filters blocked geofence attempts belonging to a specific staff member for the per-staff report modal.
   *
   * @param staff Target staff assignment object.
   * @returns Matching geofence violation attempts for that staff member.
   */
  getViolationsForStaff(staff: any): any[] {
    const all = this.getGeofenceViolations();
    if (!staff) return [];
    const uid = (staff.userId || staff.staffProfileId || '').toLowerCase();
    const name = (staff.staffFullName || staff.fullName || '').toLowerCase().trim();
    return all.filter(v =>
      (uid && (v.staffUserId || '').toLowerCase() === uid) ||
      (name && (v.staffFullName || '').toLowerCase().trim() === name)
    );
  }

  /**
   * Opens the per-staff Overtime Review modal so an administrator can confirm or adjust approved minutes
   * after verifying with the client, or decline the request.
   *
   * @param staff Selected staff assignment record.
   */
  openReviewOvertimeModal(staff: any): void {
    this.selectedOvertimeStaff = staff;
    this.approvedOvertimeMinutes = staff.extraMinutesRequested || 30;
    this.showOvertimeModal = true;
  }

  /**
   * Closes the Overtime Review modal.
   */
  closeReviewOvertimeModal(): void {
    this.showOvertimeModal = false;
    this.selectedOvertimeStaff = null;
  }

  /**
   * Submits the administrator's Approve or Decline decision for a staff member's extra minutes.
   *
   * @param approve True to approve the specified minutes; false to decline and keep main scheduled hours only.
   */
  submitOvertimeDecision(approve: boolean): void {
    if (!this.shift || !this.selectedOvertimeStaff?.id) return;
    this.isReviewingOvertime = true;

    this.workforceService.reviewAssignmentOvertime(this.shift.id, this.selectedOvertimeStaff.id, {
      approve,
      approvedMinutes: approve ? Math.floor(this.approvedOvertimeMinutes) : 0
    }).subscribe({
      next: (res: any) => {
        this.isReviewingOvertime = false;
        this.showOvertimeModal = false;
        this.selectedOvertimeStaff = null;
        this.toast.success(res?.message || (approve ? 'Extra minutes approved.' : 'Extra time request declined.'));
        this.loadShiftReport();
      },
      error: (err: any) => {
        this.isReviewingOvertime = false;
        this.toast.error(err?.error?.message || 'Failed to save overtime review.');
      }
    });
  }

  get isUpcomingShift(): boolean {
    if (!this.shift?.startsAtUtc) return false;
    const startMs = new Date(this.shift.startsAtUtc).getTime();
    return !Number.isNaN(startMs) && startMs > Date.now();
  }

  openReminderModal(): void {
    if (!this.shift) return;
    const siteName = this.shift.siteName || this.shift.facilityName || 'Assigned Site';
    const start = new Date(this.shift.startsAtUtc);
    const end = new Date(this.shift.endsAtUtc);
    const dateStr = start.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const startStr = start.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    const endStr = end.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    const briefing = this.shift.notes ? `<p><strong>Shift Briefing:</strong><br/>${this.shift.notes}</p>` : '';

    const initialHtml = `<p>Hello,</p><p>This is a reminder for your upcoming scheduled shift:</p><ul><li><strong>Shift Code:</strong> ${this.shift.shiftCode || 'N/A'}</li><li><strong>Site / Location:</strong> ${siteName}</li><li><strong>Date:</strong> ${dateStr}</li><li><strong>Time:</strong> ${startStr} &ndash; ${endStr}</li></ul>${briefing}<p>Please ensure you arrive on time and clock in via the portal upon arrival.</p><p><strong>Additional Notes:</strong><br/></p>`;

    this.reminderEditorInitialHtml = initialHtml;
    this.reminderForm = {
      subject: `Upcoming Shift Reminder: ${this.shift.shiftCode || ''} at ${siteName}`.trim(),
      message: initialHtml,
      sendEmail: true,
      sendPush: false,
      sendInApp: false
    };
    this.showReminderModal = true;
  }

  reminderEditorInitialHtml = '';

  execReminderFormat(command: string): void {
    document.execCommand(command, false);
  }

  onReminderEditorInput(event: Event): void {
    const el = event.target as HTMLElement;
    this.reminderForm.message = el?.innerHTML || '';
  }

  closeReminderModal(): void {
    this.showReminderModal = false;
  }

  submitShiftReminder(): void {
    if (!this.shift?.id) return;
    if (!this.reminderForm.message.trim()) {
      this.toast.error('Please enter a reminder message.');
      return;
    }
    if (!this.reminderForm.sendEmail && !this.reminderForm.sendPush && !this.reminderForm.sendInApp) {
      this.toast.error('Select at least one channel (Email, Push, or In-App).');
      return;
    }

    this.isSendingReminder = true;
    this.api.post<any>(`workforce/shifts/${this.shift.id}/send-reminder`, this.reminderForm).subscribe({
      next: (res: any) => {
        this.isSendingReminder = false;
        this.showReminderModal = false;
        this.toast.success(res?.message || 'Shift reminder sent and logged in Message Pool.');
      },
      error: (err: any) => {
        this.isSendingReminder = false;
        this.toast.error(err?.error?.message || 'Failed to send shift reminder.');
      }
    });
  }
}

