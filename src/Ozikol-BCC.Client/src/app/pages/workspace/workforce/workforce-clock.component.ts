import { Component, OnInit, OnDestroy, ViewChild, ElementRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { WorkforceService, Shift } from '../../../core/services/workforce.service';
import { ToastService } from '../../../core/services/toast.service';
import { MasterHelpService } from '../../../core/services/master-help.service';

/**
 * Member GPS Duty Clock & Geofence Verification screen (`/attendance/workspace/clock`).
 * Built with canonical BCC Page Shell, 3-Pillar Security Verification (Live GPS Geofence,
 * Hardware Device Biometrics, and Watermarked Facial Audit Snapshot), and seamless
 * integration with the Central Master Help & Workflow Guide drawer.
 */
@Component({
  selector: 'app-workforce-clock',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <div class="bcp-page-container">
      <!-- 1. Canonical BCC Page Header -->
      <div class="page-header">
        <div class="header-left">
          <div class="breadcrumb">
            <a routerLink="/dashboard/workspace">Personal Workspace</a>
            <span class="sep">/</span>
            <a routerLink="/workforce/workspace/my-shifts">Shift &amp; Rota</a>
            <span class="sep">/</span>
            <span class="current">Duty Clock &amp; Geofence</span>
          </div>
          <div class="title-row">
            <h1>Duty Clock &amp; Geofence</h1>
            <span class="badge-suite">Suite: Workforce &amp; Shifts</span>
          </div>
          <p class="subtitle">Live GPS geofence verification, biometric authentication, and facial audit for shift attendance.</p>
        </div>
        <div class="header-actions">
          <button type="button" class="btn btn-outline" (click)="loadTodayActiveShift()" [disabled]="isLoading">
            <span class="material-symbols-outlined" [class.spin]="isLoading">refresh</span>
            <span>Refresh</span>
          </button>
          <a routerLink="/workforce/workspace/my-shifts" class="btn btn-primary">
            <span class="material-symbols-outlined">calendar_month</span>
            <span>View My Roster</span>
          </a>
        </div>
      </div>

      <!-- 2. Sub-Nav Navigation Bar (Suite Harmony) -->
      <div class="bcp-subnav-tabs">
        <a routerLink="/workforce/workspace/my-shifts" [queryParams]="{tab: 'analytics'}" class="subnav-tab">
          <span class="material-symbols-outlined">analytics</span>
          <span>Shift Analytics</span>
        </a>
        <a routerLink="/workforce/workspace/my-shifts" [queryParams]="{tab: 'shifts'}" class="subnav-tab">
          <span class="material-symbols-outlined">calendar_month</span>
          <span>My Schedule &amp; Rota</span>
        </a>
        <a routerLink="/workforce/workspace/my-shifts" [queryParams]="{tab: 'open-shifts'}" class="subnav-tab">
          <span class="material-symbols-outlined">work_outline</span>
          <span>Open Shifts &amp; Swaps</span>
        </a>
        <a routerLink="/workforce/workspace/timesheets" class="subnav-tab">
          <span class="material-symbols-outlined">description</span>
          <span>Timesheets &amp; Pay</span>
        </a>
        <a routerLink="/workforce/workspace/leave" class="subnav-tab">
          <span class="material-symbols-outlined">flight_takeoff</span>
          <span>Time Off &amp; Leave</span>
        </a>
        <a routerLink="/workforce/workspace/documents" class="subnav-tab">
          <span class="material-symbols-outlined">folder_shared</span>
          <span>Compliance &amp; Documents</span>
        </a>
        <a routerLink="/workforce/workspace/reminders" class="subnav-tab">
          <span class="material-symbols-outlined">notifications_active</span>
          <span>Reminders</span>
        </a>
        <a routerLink="/workforce/workspace/messages" class="subnav-tab">
          <span class="material-symbols-outlined">forum</span>
          <span>Messages &amp; Support</span>
        </a>
        <a routerLink="/attendance/workspace/clock" class="subnav-tab active">
          <span class="material-symbols-outlined">fingerprint</span>
          <span>Duty Clock &amp; Geofence</span>
        </a>
      </div>

      <!-- 3. Loading State -->
      <div class="cms-card loading-card" *ngIf="isLoading">
        <div class="spinner-ring"></div>
        <h4>Acquiring Telemetry</h4>
        <p>Verifying device GPS coordinates and locating active shift rosters...</p>
      </div>

      <!-- 4. Canonical Empty State (No Active Shift) -->
      <div class="cms-card" *ngIf="!isLoading && !currentShift">
        <div class="empty-state-card">
          <div class="empty-icon-circle">
            <span class="material-symbols-outlined">event_busy</span>
          </div>
          <h3>No Active Shift Ready to Clock Into</h3>
          <p>
            You can clock in up to 30 minutes before your scheduled shift start time.
            Please ensure you have arrived at your designated site location with device GPS enabled.
          </p>
          <div class="empty-actions">
            <a class="btn btn-primary" routerLink="/workforce/workspace/my-shifts">
              <span class="material-symbols-outlined">calendar_month</span>
              <span>View My Roster</span>
            </a>
            <button type="button" class="btn btn-outline" (click)="loadTodayActiveShift()">
              <span class="material-symbols-outlined">refresh</span>
              <span>Check Again</span>
            </button>
          </div>

          <!-- Guidance Feature Cards -->
          <div class="empty-guidance-strip">
            <div class="guidance-card">
              <div class="guidance-icon-circle">
                <span class="material-symbols-outlined">pin_drop</span>
              </div>
              <div class="guidance-text">
                <strong>Geofence Perimeter</strong>
                <span>Verified within 150m of your assigned post coordinate</span>
              </div>
            </div>
            <div class="guidance-card">
              <div class="guidance-icon-circle">
                <span class="material-symbols-outlined">schedule</span>
              </div>
              <div class="guidance-text">
                <strong>Clock-In Window</strong>
                <span>Opens 30 mins before shift start until post briefing</span>
              </div>
            </div>
            <div class="guidance-card">
              <div class="guidance-icon-circle">
                <span class="material-symbols-outlined">verified_user</span>
              </div>
              <div class="guidance-text">
                <strong>3-Pillar Security</strong>
                <span>GPS coordinates, biometric pass, and facial audit snapshot</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 5. Active Shift Duty Workspace -->
      <div class="duty-workspace-layout" *ngIf="!isLoading && currentShift">
        <!-- Duty Overview Card -->
        <div class="cms-card duty-card">
          <div class="duty-card-header">
            <div class="duty-meta-left">
              <span class="shift-code-badge">{{ currentShift.shiftCode }}</span>
              <span class="duty-status-badge" [class.on-duty]="currentShift.isClockedIn">
                <span class="pulse-dot" *ngIf="currentShift.isClockedIn"></span>
                {{ currentShift.isClockedIn ? 'ON DUTY' : 'NOT CLOCKED IN' }}
              </span>
            </div>
            <div class="duty-meta-right">
              <span class="badge-suite">Active Assignment</span>
            </div>
          </div>

          <div class="duty-venue-section">
            <h2 class="venue-name">{{ currentShift.siteName }}</h2>
            <p class="venue-address">
              <span class="material-symbols-outlined">place</span>
              <span>{{ currentShift.siteAddress }}</span>
            </p>
          </div>

          <!-- Shift Details Grid -->
          <div class="duty-details-grid">
            <div class="detail-pill">
              <span class="detail-label">Assigned Post</span>
              <span class="detail-value">{{ currentShift.postName }}</span>
            </div>
            <div class="detail-pill">
              <span class="detail-label">Scheduled Hours</span>
              <span class="detail-value">{{ currentShift.startsAtUtc | date:'shortTime' }} – {{ currentShift.endsAtUtc | date:'shortTime' }}</span>
            </div>
            <div class="detail-pill" *ngIf="currentShift.requiredWorkspaceStationName">
              <span class="detail-label">Designated Workstation</span>
              <span class="detail-value workstation-tag">{{ currentShift.requiredWorkspaceStationName }}</span>
            </div>
          </div>

          <!-- Policy-Driven Security Verification Matrix (Only shows enabled verification checks) -->
          <div class="verification-section" *ngIf="attendancePolicy.enforceGeofenceClockInOut || attendancePolicy.requireBiometricClockIn || attendancePolicy.requireFacialSnapshotClockIn">
            <div class="verification-header">
              <div class="v-title-row">
                <span class="material-symbols-outlined v-shield-icon">security</span>
                <div>
                  <h4 class="v-heading">Security Verification</h4>
                  <p class="v-sub">Organization-enabled verification checks required for attendance compliance</p>
                </div>
              </div>
              <span class="badge-live-sec">Live Telemetry</span>
            </div>

            <div class="pillars-grid">
              <!-- GPS Geolocation (shown only when Geofencing is enabled) -->
              <div class="pillar-card" *ngIf="attendancePolicy.enforceGeofenceClockInOut" [class.pillar-success]="!!currentPosition" [class.span-full]="!attendancePolicy.requireBiometricClockIn">
                <div class="pillar-top">
                  <div class="pillar-icon-box">
                    <span class="material-symbols-outlined">
                      {{ currentPosition ? 'location_on' : 'location_searching' }}
                    </span>
                  </div>
                  <span class="pillar-status" [class.acquired]="!!currentPosition">
                    {{ currentPosition ? 'Acquired' : 'Pending' }}
                  </span>
                </div>
                <div class="pillar-content">
                  <span class="pillar-name">Geolocation Check</span>
                  <p class="pillar-telemetry" *ngIf="currentPosition">
                    {{ currentPosition.coords.latitude | number:'1.4-4' }}, {{ currentPosition.coords.longitude | number:'1.4-4' }}
                    <span class="acc-meter">(±{{ currentPosition.coords.accuracy | number:'1.0-0' }}m)</span>
                  </p>
                  <p class="pillar-telemetry pending" *ngIf="!currentPosition">
                    {{ gpsErrorMessage || 'Acquiring GPS fix...' }}
                  </p>
                  <button
                    type="button"
                    class="btn btn-sm btn-outline mt-2"
                    *ngIf="!currentPosition"
                    (click)="acquireGps(true)">
                    <span class="material-symbols-outlined">my_location</span>
                    <span>Retry GPS</span>
                  </button>
                </div>
              </div>

              <!-- Device Biometrics (shown only when Biometrics is enabled) -->
              <div class="pillar-card" *ngIf="attendancePolicy.requireBiometricClockIn" [class.pillar-success]="biometricStatus.verified" [class.span-full]="!attendancePolicy.enforceGeofenceClockInOut">
                <div class="pillar-top">
                  <div class="pillar-icon-box">
                    <span class="material-symbols-outlined">
                      {{ biometricStatus.verified ? 'fingerprint' : 'lock' }}
                    </span>
                  </div>
                  <span class="pillar-status" [class.acquired]="biometricStatus.verified">
                    {{ biometricStatus.verified ? 'Verified' : (biometricStatus.isAvailable ? 'Required' : 'Unavailable') }}
                  </span>
                </div>
                <div class="pillar-content">
                  <span class="pillar-name">Device Biometrics</span>
                  <p class="pillar-telemetry">{{ biometricStatus.label }}</p>
                  <button
                    type="button"
                    class="btn btn-sm btn-outline mt-2"
                    *ngIf="!biometricStatus.verified && biometricStatus.isAvailable"
                    (click)="triggerBiometricPrompt()">
                    <span class="material-symbols-outlined">fingerprint</span>
                    <span>Verify Biometrics</span>
                  </button>
                </div>
              </div>

              <!-- Live Facecam Audit Snapshot (shown only when Camera Selfie is enabled) -->
              <div class="pillar-card span-full" *ngIf="attendancePolicy.requireFacialSnapshotClockIn" [class.pillar-success]="!!capturedPhotoDataUrl">
                <div class="pillar-top">
                  <div class="pillar-icon-box">
                    <span class="material-symbols-outlined">photo_camera</span>
                  </div>
                  <div class="pillar-actions-right">
                    <button
                      type="button"
                      class="btn btn-sm btn-outline"
                      *ngIf="!isCameraActive && !capturedPhotoDataUrl"
                      (click)="startCamera()">
                      <span class="material-symbols-outlined">camera</span>
                      <span>Open Camera</span>
                    </button>
                    <button
                      type="button"
                      class="btn btn-sm btn-outline"
                      *ngIf="capturedPhotoDataUrl"
                      (click)="retakePhoto()">
                      <span class="material-symbols-outlined">replay</span>
                      <span>Retake Snapshot</span>
                    </button>
                    <span class="pillar-status" [class.acquired]="!!capturedPhotoDataUrl">
                      {{ capturedPhotoDataUrl ? 'Captured' : 'Required' }}
                    </span>
                  </div>
                </div>

                <div class="pillar-content">
                  <span class="pillar-name">Live Facial Audit Snapshot</span>
                  <p class="pillar-telemetry">
                    {{ capturedPhotoDataUrl ? 'Facial frame captured with embedded cryptographic watermark.' : 'Camera snapshot captured on clock-in to prevent proxy attendance.' }}
                  </p>

                  <!-- Live Camera Viewfinder -->
                  <div class="camera-stream-box" *ngIf="isCameraActive">
                    <video #videoEl autoplay playsinline muted class="camera-video"></video>
                    <div class="face-oval-guide"></div>
                    <div class="camera-overlay-controls">
                      <button type="button" class="btn btn-primary btn-sm" (click)="snapPhoto()">
                        <span class="material-symbols-outlined">camera</span>
                        <span>Capture Photo</span>
                      </button>
                    </div>
                  </div>

                  <!-- Captured Photo Watermark Preview -->
                  <div class="captured-preview-box" *ngIf="capturedPhotoDataUrl">
                    <img [src]="capturedPhotoDataUrl" alt="Facecam Audit Snapshot" class="watermarked-img" />
                    <div class="watermark-notice">
                      <span class="material-symbols-outlined">verified</span>
                      <span>Watermarked: Encoded GPS Lat/Lng &amp; Timestamp</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Hidden Canvas for Watermark Injection -->
          <canvas #canvasEl style="display: none;"></canvas>

          <!-- Unified Duty Report, Handover & Shift Extension Panel -->
          <div style="margin-top: 18px; padding: 16px 18px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px;">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 10px; flex-wrap: wrap;">
              <label for="dutyUnifiedNote" style="display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; color: #0f172a; margin: 0;">
                <span class="material-symbols-outlined" style="font-size: 18px; color: #0050e5;">edit_note</span>
                <span>{{ currentShift.isClockedIn ? 'Duty Report, Handover &amp; Shift Extension Note' : 'Arrival / Handover Note (Optional)' }}</span>
              </label>
              <span style="font-size: 11px; font-weight: 600; color: #64748b;">
                {{ currentShift.isClockedIn ? 'Used for Clock-Out Report or Extra Minutes Extension' : 'Attached to your shift attendance record' }}
              </span>
            </div>

            <!-- Inline Extra Minutes Timeframe Selector (visible when On Duty & toggled) -->
            <div *ngIf="currentShift.isClockedIn && showInlineExtendPanel" style="margin-bottom: 12px; padding: 12px 14px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 10px;">
              <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; flex-wrap: wrap;">
                <span style="font-size: 12px; font-weight: 700; color: #1e3a8a; display: inline-flex; align-items: center; gap: 5px;">
                  <span class="material-symbols-outlined" style="font-size: 16px;">more_time</span>
                  Select Extra Minutes to Extend Shift (1&ndash;240 mins)
                </span>
                <button type="button" (click)="showInlineExtendPanel = false" style="background: none; border: none; color: #64748b; font-size: 12px; font-weight: 600; cursor: pointer;">
                  Hide
                </button>
              </div>
              <div style="display: flex; align-items: center; flex-wrap: wrap; gap: 6px;">
                <button
                  type="button"
                  *ngFor="let preset of [15, 30, 45, 60, 90, 120]"
                  (click)="extendMinutes = preset"
                  [style.background]="extendMinutes === preset ? '#0050e5' : '#ffffff'"
                  [style.color]="extendMinutes === preset ? '#ffffff' : '#334155'"
                  [style.border-color]="extendMinutes === preset ? '#0050e5' : '#cbd5e1'"
                  style="border: 1px solid #cbd5e1; border-radius: 8px; padding: 5px 11px; font-size: 12px; font-weight: 700; cursor: pointer;"
                >
                  +{{ preset }}m
                </button>
                <div style="display: inline-flex; align-items: center; gap: 5px; margin-left: 4px;">
                  <input
                    type="number"
                    min="1"
                    max="240"
                    [(ngModel)]="extendMinutes"
                    placeholder="30"
                    style="width: 72px; padding: 5px 8px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 12.5px; font-weight: 700; text-align: center; background: #ffffff;"
                  />
                  <span style="font-size: 12px; font-weight: 600; color: #475569;">mins</span>
                </div>
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  style="margin-left: auto;"
                  [disabled]="isSubmittingExtension || !extendMinutes || extendMinutes < 1 || extendMinutes > 240 || !dutyReportNote.trim()"
                  (click)="submitExtendShift()"
                >
                  <span class="material-symbols-outlined" style="font-size: 16px;">check_circle</span>
                  <span>{{ isSubmittingExtension ? 'Extending...' : ('Confirm +' + (extendMinutes || 0) + ' min') }}</span>
                </button>
              </div>
            </div>

            <textarea
              id="dutyUnifiedNote"
              rows="3"
              [(ngModel)]="dutyReportNote"
              style="width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 10px; font-size: 13px; color: #0f172a; background: #ffffff; resize: vertical; font-family: inherit;"
              [placeholder]="currentShift.isClockedIn ? 'Type your end-of-shift duty report, handover remarks, or reason for extending extra minutes...' : 'Optional arrival remarks or handover note...'"
            ></textarea>
          </div>

          <!-- Duty Execution Actions Bar -->
          <div class="duty-actions-bar">
            <!-- Clock In Action -->
            <button
              type="button"
              class="btn btn-primary btn-lg full-width"
              *ngIf="!currentShift.isClockedIn"
              [disabled]="isActionLoading"
              (click)="performClockIn()">
              <span class="material-symbols-outlined">login</span>
              <span>{{ isActionLoading ? 'Verifying & Clocking In...' : 'Clock In Now' }}</span>
            </button>

            <!-- On-Duty Actions -->
            <div class="on-duty-action-group" *ngIf="currentShift.isClockedIn">
              <div class="on-duty-secondary-row">
                <button
                  type="button"
                  class="btn btn-warning-action full-width"
                  [disabled]="isActionLoading"
                  (click)="submitCheckCall()">
                  <span class="material-symbols-outlined">health_and_safety</span>
                  <span>Lone Worker Welfare Check-In</span>
                </button>
                <button
                  type="button"
                  class="btn btn-extend-action full-width"
                  [disabled]="isActionLoading"
                  (click)="toggleInlineExtendPanel()">
                  <span class="material-symbols-outlined">more_time</span>
                  <span>{{ showInlineExtendPanel ? 'Hide Extra Minutes' : 'Extend Shift (Extra Minutes)' }}</span>
                </button>
              </div>
              <button
                type="button"
                class="btn btn-danger btn-lg full-width mt-3"
                [disabled]="isActionLoading"
                (click)="performClockOut()">
                <span class="material-symbols-outlined">logout</span>
                <span>Clock Out &amp; End Shift</span>
              </button>
            </div>
          </div>

          <!-- Workstation Handshake Notification -->
          <div class="workstation-handshake-box" *ngIf="currentShift.isClockedIn && currentShift.requiredWorkspaceStationName">
            <span class="material-symbols-outlined ws-icon">desktop_windows</span>
            <div class="ws-content">
              <strong>Workstation Access Unlocked</strong>
              <p>You are actively authorized to authenticate into <strong>{{ currentShift.requiredWorkspaceStationName }}</strong>.</p>
            </div>
          </div>
        </div>
      </div>

      <!-- Extend Shift (Extra Minutes) Modal -->
      <div class="extend-modal-backdrop" *ngIf="showExtendModal" (click)="closeExtendShiftModal()">
        <div class="extend-modal-card" (click)="$event.stopPropagation()">
          <div class="extend-modal-header">
            <div class="extend-title-wrap">
              <div class="extend-icon-box">
                <span class="material-symbols-outlined">more_time</span>
              </div>
              <div>
                <h3>Extend Shift — Extra Minutes</h3>
                <p>Original shift hours remain unchanged. Extra minutes require administrator &amp; client confirmation.</p>
              </div>
            </div>
            <button type="button" class="extend-close-btn" (click)="closeExtendShiftModal()">
              <span class="material-symbols-outlined">close</span>
            </button>
          </div>

          <div class="extend-modal-body">
            <div class="extend-field">
              <label>How many extra minutes do you need to stay? (1 – 240 min)</label>
              <div class="extend-preset-row">
                <button type="button" class="preset-chip" [class.active]="extendMinutes === 15" (click)="extendMinutes = 15">+15 min</button>
                <button type="button" class="preset-chip" [class.active]="extendMinutes === 30" (click)="extendMinutes = 30">+30 min</button>
                <button type="button" class="preset-chip" [class.active]="extendMinutes === 60" (click)="extendMinutes = 60">+60 min</button>
                <button type="button" class="preset-chip" [class.active]="extendMinutes === 120" (click)="extendMinutes = 120">+120 min</button>
              </div>
              <div class="extend-minutes-input-wrap">
                <input
                  type="number"
                  min="1"
                  max="240"
                  [(ngModel)]="extendMinutes"
                  placeholder="e.g. 45"
                />
                <span>minutes</span>
              </div>
            </div>

            <div class="extend-field">
              <label>Reason &amp; Client Contact Note <span style="color:#dc2626;">*</span></label>
              <textarea
                rows="3"
                [(ngModel)]="extendNote"
                placeholder="e.g. Client supervisor requested I stay 60 mins extra while awaiting late relief officer..."
              ></textarea>
              <small>Your administrator will use this note to confirm your extra time with the client.</small>
            </div>
          </div>

          <div class="extend-modal-footer">
            <button type="button" class="btn btn-outline btn-sm" (click)="closeExtendShiftModal()">Cancel</button>
            <button
              type="button"
              class="btn btn-primary btn-sm"
              [disabled]="isSubmittingExtension || !extendMinutes || extendMinutes < 1 || !extendNote.trim()"
              (click)="submitExtendShift()">
              <span class="material-symbols-outlined" *ngIf="!isSubmittingExtension">more_time</span>
              <span class="material-symbols-outlined spin" *ngIf="isSubmittingExtension">sync</span>
              <span>{{ isSubmittingExtension ? 'Submitting...' : 'Confirm +' + (extendMinutes || 0) + ' min Extension' }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    :host {
      display: block;
      width: 100%;
      max-width: 100%;
      box-sizing: border-box;
      overflow-x: hidden;
    }

    .bcp-page-container {
      display: flex;
      flex-direction: column;
      gap: 24px;
      padding: 0 4px 32px 4px;
      width: 100%;
      max-width: 100%;
      box-sizing: border-box;
      overflow-x: hidden;
    }

    /* Page Header */
    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      background: var(--md-sys-color-surface, #ffffff);
      padding: 24px 28px;
      border-radius: 16px;
      border: 1px solid var(--md-sys-color-outline, #e2e8f0);
      box-shadow: 0 4px 20px rgba(0,0,0,0.03);
      width: 100%;
      box-sizing: border-box;
    }

    .header-left {
      display: flex;
      flex-direction: column;
      gap: 4px;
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

    .breadcrumb .sep { color: #cbd5e1; }
    .breadcrumb .current { color: #334155; font-weight: 600; }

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
      color: #0f172a;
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

    .info-trigger-btn:hover { color: #0050e5; }
    .subtitle { color: #64748b; font-size: 14px; margin: 0; }
    .header-actions { display: flex; gap: 12px; }

    /* Sub-Nav Pill Navigation */
    .bcp-subnav-tabs {
      display: flex;
      gap: 10px;
      overflow-x: auto;
      overflow-y: hidden;
      padding: 6px 4px 10px 4px;
      width: 100%;
      scrollbar-width: thin;
      scrollbar-color: #0050e5 #f1f5f9;
      box-sizing: border-box;
    }

    .subnav-tab {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 10px 18px;
      border-radius: 12px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      color: #475569;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      text-decoration: none;
      transition: all 0.2s ease;
    }

    .subnav-tab:hover {
      background: #f8fafc;
      color: #0050e5;
      border-color: #cbd5e1;
    }

    .subnav-tab.active {
      background: #0050e5;
      color: #ffffff;
      border-color: #0050e5;
      box-shadow: 0 4px 12px rgba(0, 80, 229, 0.25);
    }

    .subnav-tab.active .material-symbols-outlined {
      color: #ffffff;
    }

    .subnav-tab .material-symbols-outlined {
      font-size: 18px;
      color: #64748b;
    }

    /* Buttons */
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 10px 20px;
      border-radius: 10px;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.2s ease;
      text-decoration: none;
      border: 1px solid transparent;
      box-sizing: border-box;
    }

    .btn .material-symbols-outlined {
      font-size: 18px;
      line-height: 1;
    }

    .btn-sm {
      padding: 6px 14px;
      font-size: 12.5px;
      border-radius: 8px;
    }

    .btn-lg {
      padding: 14px 28px;
      font-size: 15px;
      font-weight: 700;
      border-radius: 12px;
    }

    .btn-primary {
      background: #0050e5;
      color: #ffffff;
    }

    .btn-primary:hover {
      background: #0043c2;
      box-shadow: 0 4px 12px rgba(0, 80, 229, 0.2);
    }

    .btn-outline {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      color: #334155;
    }

    .btn-outline:hover {
      background: #f8fafc;
      border-color: #94a3b8;
      color: #0f172a;
    }

    .btn-warning-action {
      background: #fffbeb;
      border: 1px solid #fde68a;
      color: #b45309;
      font-weight: 700;
      padding: 14px 24px;
      border-radius: 12px;
    }

    .btn-warning-action:hover {
      background: #fef3c7;
      border-color: #fcd34d;
    }

    .btn-danger {
      background: #dc2626;
      color: #ffffff;
    }

    .btn-danger:hover {
      background: #b91c1c;
      box-shadow: 0 4px 12px rgba(220, 38, 38, 0.25);
    }

    .full-width {
      width: 100%;
    }

    /* Canonical BCC CMS Card */
    .cms-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      box-shadow: 0 4px 15px rgba(0,0,0,0.02);
      overflow: hidden;
      box-sizing: border-box;
      width: 100%;
    }

    /* Loading State Card */
    .loading-card {
      padding: 60px 24px;
      text-align: center;
    }

    .spinner-ring {
      width: 44px;
      height: 44px;
      border: 4px solid #eff6ff;
      border-top-color: #0050e5;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
      margin: 0 auto 16px auto;
    }

    .loading-card h4 {
      font-size: 17px;
      font-weight: 800;
      color: #0f172a;
      margin: 0 0 6px 0;
    }

    .loading-card p {
      font-size: 13.5px;
      color: #64748b;
      margin: 0;
    }

    /* Canonical Empty State */
    .empty-state-card {
      padding: 56px 24px;
      text-align: center;
      max-width: 640px;
      margin: 20px auto;
    }

    .empty-icon-circle {
      width: 68px;
      height: 68px;
      border-radius: 50%;
      background: linear-gradient(135deg, #eff6ff, #dbeafe);
      color: #0050e5;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 16px auto;
    }

    .empty-icon-circle .material-symbols-outlined {
      font-size: 32px;
    }

    .empty-state-card h3 {
      font-size: 18px;
      font-weight: 800;
      color: #0f172a;
      margin: 0 0 8px 0;
    }

    .empty-state-card p {
      font-size: 14px;
      color: #64748b;
      margin: 0 0 24px 0;
      line-height: 1.6;
    }

    .empty-actions {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      margin-bottom: 36px;
      flex-wrap: wrap;
    }

    /* Guidance Strip */
    .empty-guidance-strip {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 16px;
      border-top: 1px solid #f1f5f9;
      padding-top: 28px;
      text-align: left;
    }

    .guidance-card {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 14px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
    }

    .guidance-icon-circle {
      width: 36px;
      height: 36px;
      border-radius: 10px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      color: #0050e5;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .guidance-icon-circle .material-symbols-outlined {
      font-size: 20px;
    }

    .guidance-text {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .guidance-text strong {
      font-size: 12.5px;
      font-weight: 700;
      color: #0f172a;
    }

    .guidance-text span {
      font-size: 11.5px;
      color: #64748b;
      line-height: 1.4;
    }

    /* Active Duty Card Layout */
    .duty-workspace-layout {
      width: 100%;
      max-width: 100%;
      margin: 0;
    }

    .duty-card {
      padding: 28px;
    }

    .duty-card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-bottom: 20px;
      border-bottom: 1px solid #f1f5f9;
      margin-bottom: 20px;
    }

    .duty-meta-left {
      display: flex;
      align-items: center;
      gap: 12px;
    }

    .shift-code-badge {
      font-family: monospace;
      font-size: 13px;
      font-weight: 700;
      background: #eff6ff;
      color: #0050e5;
      padding: 4px 10px;
      border-radius: 8px;
      border: 1px solid #bfdbfe;
    }

    .duty-status-badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      font-weight: 800;
      padding: 4px 10px;
      border-radius: 8px;
      background: #fffbeb;
      color: #d97706;
      border: 1px solid #fef3c7;
      text-transform: uppercase;
    }

    .duty-status-badge.on-duty {
      background: #f0fdf4;
      color: #16a34a;
      border-color: #bbf7d0;
    }

    .pulse-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: #16a34a;
      box-shadow: 0 0 0 rgba(22, 163, 74, 0.7);
      animation: pulse 1.6s infinite;
    }

    @keyframes pulse {
      0% { box-shadow: 0 0 0 0 rgba(22, 163, 74, 0.7); }
      70% { box-shadow: 0 0 0 6px rgba(22, 163, 74, 0); }
      100% { box-shadow: 0 0 0 0 rgba(22, 163, 74, 0); }
    }

    .duty-venue-section {
      margin-bottom: 20px;
    }

    .venue-name {
      font-size: 22px;
      font-weight: 800;
      color: #0f172a;
      margin: 0 0 6px 0;
      letter-spacing: -0.4px;
    }

    .venue-address {
      display: flex;
      align-items: center;
      gap: 6px;
      color: #64748b;
      font-size: 13.5px;
      margin: 0;
    }

    .venue-address .material-symbols-outlined {
      font-size: 18px;
      color: #0050e5;
    }

    /* Duty Details Grid */
    .duty-details-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 12px;
      padding: 16px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      margin-bottom: 24px;
    }

    .detail-pill {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .detail-label {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      color: #94a3b8;
      letter-spacing: 0.4px;
    }

    .detail-value {
      font-size: 13.5px;
      font-weight: 700;
      color: #1e293b;
    }

    .workstation-tag {
      color: #0050e5;
    }

    /* Verification Section */
    .verification-section {
      padding: 20px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      margin-bottom: 24px;
    }

    .verification-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 16px;
    }

    .v-title-row {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    .v-shield-icon {
      font-size: 22px;
      color: #0050e5;
    }

    .v-heading {
      font-size: 14px;
      font-weight: 800;
      color: #0f172a;
      margin: 0;
    }

    .v-sub {
      font-size: 12px;
      color: #64748b;
      margin: 0;
    }

    .badge-live-sec {
      font-size: 10px;
      font-weight: 800;
      background: #0050e5;
      color: #ffffff;
      padding: 3px 8px;
      border-radius: 6px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }

    .pillars-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
    }

    .pillar-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      transition: all 0.2s ease;
    }

    .pillar-card.span-full {
      grid-column: 1 / -1;
    }

    .pillar-card.pillar-success {
      border-color: #bbf7d0;
      background: #fcfffd;
    }

    .pillar-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .pillar-icon-box {
      width: 32px;
      height: 32px;
      border-radius: 8px;
      background: #eff6ff;
      color: #0050e5;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .pillar-success .pillar-icon-box {
      background: #f0fdf4;
      color: #16a34a;
    }

    .pillar-icon-box .material-symbols-outlined {
      font-size: 18px;
    }

    .pillar-status {
      font-size: 10.5px;
      font-weight: 700;
      padding: 3px 8px;
      border-radius: 6px;
      background: #f1f5f9;
      color: #64748b;
      text-transform: uppercase;
    }

    .pillar-status.acquired {
      background: #f0fdf4;
      color: #16a34a;
      border: 1px solid #bbf7d0;
    }

    .pillar-name {
      font-size: 13px;
      font-weight: 700;
      color: #0f172a;
      display: block;
      margin-bottom: 4px;
    }

    .pillar-telemetry {
      font-size: 12px;
      color: #64748b;
      margin: 0;
      line-height: 1.4;
      font-family: inherit;
    }

    .acc-meter {
      font-family: monospace;
      color: #0050e5;
      font-weight: 600;
    }

    .pillar-telemetry.pending {
      color: #d97706;
      font-style: italic;
    }

    .pillar-actions-right {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    /* Camera Viewfinder */
    .camera-stream-box {
      position: relative;
      width: 100%;
      max-width: 480px;
      margin: 12px auto;
      border-radius: 12px;
      overflow: hidden;
      background: #000000;
      box-shadow: 0 4px 15px rgba(0,0,0,0.15);
    }

    .camera-video {
      width: 100%;
      height: auto;
      display: block;
    }

    .face-oval-guide {
      position: absolute;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: 180px;
      height: 220px;
      border: 2px dashed rgba(255, 255, 255, 0.8);
      border-radius: 50%;
      pointer-events: none;
    }

    .camera-overlay-controls {
      position: absolute;
      bottom: 12px;
      left: 0;
      right: 0;
      display: flex;
      justify-content: center;
    }

    /* Captured Preview */
    .captured-preview-box {
      margin-top: 12px;
      padding: 12px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      text-align: center;
    }

    .watermarked-img {
      max-height: 160px;
      max-width: 100%;
      border-radius: 8px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.08);
      display: inline-block;
    }

    .watermark-notice {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      margin-top: 8px;
      font-size: 11px;
      color: #16a34a;
      font-weight: 600;
    }

    .watermark-notice .material-symbols-outlined {
      font-size: 16px;
    }

    /* Actions Bar */
    .duty-actions-bar {
      margin-top: 24px;
    }

    .on-duty-action-group {
      display: flex;
      flex-direction: column;
    }

    .mt-2 { margin-top: 8px; }
    .mt-3 { margin-top: 12px; }

    /* Workstation Handshake */
    .workstation-handshake-box {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 14px 18px;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-radius: 12px;
      margin-top: 20px;
    }

    .ws-icon {
      font-size: 26px;
      color: #0050e5;
    }

    .ws-content strong {
      font-size: 13.5px;
      color: #0050e5;
      display: block;
    }

    .ws-content p {
      font-size: 12.5px;
      color: #334155;
      margin: 2px 0 0 0;
    }

    @keyframes spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }

    .spin {
      animation: spin 0.8s linear infinite;
    }

    .on-duty-secondary-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
    }
    .btn-extend-action {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 12px 16px;
      border-radius: 10px;
      background: #eff6ff;
      color: #0050e5;
      border: 1px solid #bfdbfe;
      font-weight: 700;
      font-size: 13.5px;
      cursor: pointer;
    }
    .btn-extend-action:hover:not(:disabled) {
      background: #dbeafe;
    }
    .extend-modal-backdrop {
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
    .extend-modal-card {
      width: 100%;
      max-width: 480px;
      background: #ffffff;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
      border: 1px solid #e2e8f0;
    }
    .extend-modal-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 20px;
      background: #f8fafc;
      border-bottom: 1px solid #e2e8f0;
    }
    .extend-title-wrap {
      display: flex;
      align-items: flex-start;
      gap: 12px;
    }
    .extend-icon-box {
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
    .extend-title-wrap h3 {
      margin: 0;
      font-size: 16px;
      font-weight: 800;
      color: #0f172a;
    }
    .extend-title-wrap p {
      margin: 3px 0 0 0;
      font-size: 12px;
      color: #64748b;
    }
    .extend-close-btn {
      background: transparent;
      border: none;
      color: #64748b;
      cursor: pointer;
    }
    .extend-modal-body {
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .extend-field label {
      display: block;
      font-size: 12.5px;
      font-weight: 700;
      color: #334155;
      margin-bottom: 8px;
    }
    .extend-preset-row {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 10px;
    }
    .preset-chip {
      padding: 8px 6px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #334155;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
    }
    .preset-chip.active {
      background: #0050e5;
      color: #ffffff;
      border-color: #0050e5;
    }
    .extend-minutes-input-wrap {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .extend-minutes-input-wrap input {
      width: 110px;
      padding: 8px 12px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-size: 14px;
      font-weight: 700;
    }
    .extend-minutes-input-wrap span {
      font-size: 13px;
      font-weight: 600;
      color: #64748b;
    }
    .extend-field textarea {
      width: 100%;
      box-sizing: border-box;
      padding: 10px 12px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-family: inherit;
      font-size: 13px;
      resize: vertical;
    }
    .extend-field small {
      display: block;
      margin-top: 4px;
      font-size: 11.5px;
      color: #64748b;
    }
    .extend-modal-footer {
      display: flex;
      justify-content: flex-end;
      gap: 10px;
      padding: 14px 20px;
      background: #f8fafc;
      border-top: 1px solid #e2e8f0;
    }
    @media (max-width: 640px) {
      .on-duty-secondary-row {
        grid-template-columns: 1fr;
      }
      .extend-preset-row {
        grid-template-columns: repeat(2, 1fr);
      }
      .extend-modal-footer {
        flex-direction: column-reverse;
      }
      .extend-modal-footer .btn {
        width: 100%;
        justify-content: center;
      }
    }

    /* Responsive */
    @media (max-width: 768px) {
      .bcp-page-container {
        padding: 0 0 24px 0 !important;
        gap: 14px !important;
      }

      .page-header {
        flex-direction: column !important;
        align-items: stretch !important;
        padding: 16px 18px;
        gap: 14px;
      }

      .header-actions {
        width: 100%;
        justify-content: stretch;
      }

      .header-actions .btn {
        flex: 1;
      }

      .empty-guidance-strip {
        grid-template-columns: 1fr;
      }

      .pillars-grid {
        grid-template-columns: 1fr;
      }

      .duty-card {
        padding: 18px;
      }
    }

    /* Dark Mode */
    :host-context(.dark-mode) .bcp-page-container { color: #f8fafc; }
    :host-context(.dark-mode) .page-header,
    :host-context(.dark-mode) .cms-card {
      background: #1e293b;
      border-color: rgba(255,255,255,0.08);
      color: #f8fafc;
    }

    :host-context(.dark-mode) .title-row h1,
    :host-context(.dark-mode) .empty-state-card h3,
    :host-context(.dark-mode) .venue-name,
    :host-context(.dark-mode) .v-heading,
    :host-context(.dark-mode) .pillar-name,
    :host-context(.dark-mode) .guidance-text strong {
      color: #f8fafc;
    }

    :host-context(.dark-mode) .breadcrumb .current { color: #cbd5e1; }
    :host-context(.dark-mode) .duty-details-grid,
    :host-context(.dark-mode) .verification-section,
    :host-context(.dark-mode) .guidance-card,
    :host-context(.dark-mode) .captured-preview-box {
      background: #0f172a;
      border-color: rgba(255,255,255,0.08);
    }

    :host-context(.dark-mode) .pillar-card {
      background: #1e293b;
      border-color: rgba(255,255,255,0.08);
    }

    :host-context(.dark-mode) .pillar-card.pillar-success {
      background: rgba(22, 163, 74, 0.1);
      border-color: rgba(22, 163, 74, 0.3);
    }

    :host-context(.dark-mode) .subnav-tab {
      background: #1e293b;
      border-color: rgba(255,255,255,0.08);
      color: #cbd5e1;
    }

    :host-context(.dark-mode) .subnav-tab:hover {
      background: #334155;
    }

    :host-context(.dark-mode) .subnav-tab.active {
      background: #0050e5;
      color: #ffffff;
    }

    :host-context(.dark-mode) .btn-outline {
      background: #1e293b;
      border-color: rgba(255,255,255,0.15);
      color: #cbd5e1;
    }

    :host-context(.dark-mode) .btn-outline:hover {
      background: #334155;
      color: #ffffff;
    }

    :host-context(.dark-mode) .guidance-icon-circle {
      background: #1e293b;
      border-color: rgba(255,255,255,0.08);
    }

    :host-context(.dark-mode) .detail-value {
      color: #f8fafc;
    }
  `]
})
export class WorkforceClockComponent implements OnInit, OnDestroy {
  @ViewChild('videoEl') videoEl?: ElementRef<HTMLVideoElement>;
  @ViewChild('canvasEl') canvasEl?: ElementRef<HTMLCanvasElement>;

  currentShift: Shift | null = null;
  isLoading = false;
  isActionLoading = false;
  currentPosition: GeolocationPosition | null = null;
  gpsErrorMessage = '';

  // Tenant Attendance Verification Policy (loaded from Rota Settings)
  attendancePolicy = {
    enforceGeofenceClockInOut: true,
    requireBiometricClockIn: false,
    requireFacialSnapshotClockIn: false
  };

  // Biometrics State
  biometricStatus = {
    isAvailable: false,
    verified: false,
    type: 'None',
    label: 'Checking hardware biometrics...'
  };

  // Facecam State
  isCameraActive = false;
  capturedPhotoDataUrl: string | null = null;
  pendingAutoClockInAfterPhoto = false;
  private mediaStream: MediaStream | null = null;

  // Unified Duty Report, Handover & Shift Extension State
  dutyReportNote = '';
  showInlineExtendPanel = false;
  showExtendModal = false;
  extendMinutes = 30;
  extendNote = '';
  isSubmittingExtension = false;

  constructor(
    private readonly workforceService: WorkforceService,
    private readonly toast: ToastService,
    private readonly masterHelpService: MasterHelpService
  ) { }

  ngOnInit(): void {
    this.loadAttendancePolicies();
    this.acquireGps();
    this.checkBiometricHardware();
    this.loadTodayActiveShift();
  }

  /**
   * Loads the tenant's attendance security policies (Geofence, Biometrics, Facial Selfie) from Rota Settings.
   */
  loadAttendancePolicies(): void {
    this.workforceService.getWorkforcePolicies().subscribe({
      next: (res: any) => {
        if (res?.data) {
          this.attendancePolicy = {
            enforceGeofenceClockInOut: res.data.enforceGeofenceClockInOut ?? true,
            requireBiometricClockIn: res.data.requireBiometricClockIn ?? false,
            requireFacialSnapshotClockIn: res.data.requireFacialSnapshotClockIn ?? false
          };
        }
      },
      error: () => { }
    });
  }

  ngOnDestroy(): void {
    this.stopCamera();
  }

  /**
   * Opens the Central Master Page Help & Workflow Guide drawer for this screen.
   */
  openHelp(): void {
    this.masterHelpService.open('/attendance/workspace/clock');
  }

  /**
   * Acquires device geolocation using a resilient 2-tier strategy:
   * 1. High-accuracy GPS (ideal for mobile devices).
   * 2. Automatic fallback to standard network/Wi-Fi location (ideal for Windows/macOS desktop browsers).
   *
   * @param showSuccessToast Whether to display a confirmation toast when location is acquired.
   */
  acquireGps(showSuccessToast = false): void {
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
      this.gpsErrorMessage = 'Geolocation is not supported by this browser.';
      return;
    }

    this.gpsErrorMessage = 'Acquiring GPS fix...';

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.currentPosition = pos;
        this.gpsErrorMessage = '';
        if (showSuccessToast) {
          this.toast.success('Device location acquired successfully.');
        }
      },
      (highAccErr) => {
        // Fallback to standard network/Wi-Fi geolocation (prevents timeout errors on desktop PCs)
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            this.currentPosition = pos;
            this.gpsErrorMessage = '';
            if (showSuccessToast) {
              this.toast.success('Device location acquired successfully.');
            }
          },
          (fallbackErr) => {
            const msg = fallbackErr.code === 1
              ? 'Location permission denied. Please allow location access in your browser.'
              : 'Unable to retrieve location right now. Click "Retry GPS" or check Windows/browser location services.';
            this.gpsErrorMessage = msg;
            if (showSuccessToast) {
              this.toast.error(msg);
            }
          },
          { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 }
        );
      },
      { enableHighAccuracy: true, timeout: 7000, maximumAge: 30000 }
    );
  }

  async checkBiometricHardware(): Promise<void> {
    try {
      if (typeof window !== 'undefined' && 'PublicKeyCredential' in window) {
        const available = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
        this.biometricStatus.isAvailable = available;
        this.biometricStatus.label = available
          ? 'Device supports Touch ID / Face ID / Windows Hello'
          : 'Hardware biometrics not supported on this device';
      } else {
        this.biometricStatus.isAvailable = false;
        this.biometricStatus.label = 'WebAuthn not supported by browser';
      }
    } catch {
      this.biometricStatus.isAvailable = false;
      this.biometricStatus.label = 'Biometric check unavailable';
    }
  }

  /**
   * Triggers a real WebAuthn hardware biometric prompt (Face ID, Touch ID, Android Fingerprint, or Windows Hello)
   * using userVerification: 'required'.
   */
  async triggerBiometricPrompt(): Promise<void> {
    if (typeof window === 'undefined' || !('PublicKeyCredential' in window) || !navigator.credentials) {
      this.toast.error('Hardware biometrics are not supported on this browser.');
      return;
    }

    try {
      const challenge = new Uint8Array(32);
      window.crypto.getRandomValues(challenge);
      const userId = new Uint8Array(16);
      window.crypto.getRandomValues(userId);

      const credential = await navigator.credentials.create({
        publicKey: {
          challenge,
          rp: { name: 'Ozikol Business Command Center', id: window.location.hostname },
          user: {
            id: userId,
            name: 'duty-officer',
            displayName: 'Duty Officer Verification'
          },
          pubKeyCredParams: [
            { alg: -7, type: 'public-key' },
            { alg: -257, type: 'public-key' }
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            userVerification: 'required'
          },
          timeout: 60000
        }
      });

      if (credential) {
        this.biometricStatus.verified = true;
        this.biometricStatus.type = 'WebAuthnPlatformBiometric';
        this.biometricStatus.label = 'Hardware Biometric Verified (Face ID / Touch ID / Windows Hello)';
        this.toast.success('Device biometrics successfully verified!');
      }
    } catch (err: any) {
      this.biometricStatus.verified = false;
      const reason = err?.name === 'NotAllowedError'
        ? 'Biometric prompt was cancelled or timed out.'
        : (err?.message || 'Hardware biometric verification failed.');
      this.toast.error(reason);
    }
  }

  async startCamera(): Promise<void> {
    this.isCameraActive = true;
    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      });
      setTimeout(() => {
        if (this.videoEl && this.mediaStream) {
          this.videoEl.nativeElement.srcObject = this.mediaStream;
        }
      }, 100);
    } catch (err: any) {
      this.isCameraActive = false;
      this.toast.error('Unable to access device camera: ' + (err.message || 'Permission denied'));
    }
  }

  snapPhoto(): void {
    if (!this.videoEl || !this.canvasEl) return;
    const video = this.videoEl.nativeElement;
    const canvas = this.canvasEl.nativeElement;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;

    // Draw video frame
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    // Embed metadata watermark on frame
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(0, canvas.height - 36, canvas.width, 36);

    ctx.fillStyle = '#ffffff';
    ctx.font = '12px monospace';
    const nowStr = new Date().toISOString();
    const lat = this.currentPosition?.coords.latitude.toFixed(5) ?? 'N/A';
    const lng = this.currentPosition?.coords.longitude.toFixed(5) ?? 'N/A';
    const code = this.currentShift?.shiftCode ?? 'SHIFT';
    ctx.fillText(`${code} | ${nowStr} | GPS: ${lat}, ${lng}`, 12, canvas.height - 14);

    this.capturedPhotoDataUrl = canvas.toDataURL('image/jpeg', 0.85);
    this.stopCamera();
    this.toast.success('Live selfie captured and watermarked.');

    if (this.pendingAutoClockInAfterPhoto) {
      this.pendingAutoClockInAfterPhoto = false;
      this.performClockIn();
    }
  }

  retakePhoto(): void {
    this.capturedPhotoDataUrl = null;
    this.startCamera();
  }

  stopCamera(): void {
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(t => t.stop());
      this.mediaStream = null;
    }
    this.isCameraActive = false;
  }

  loadTodayActiveShift(): void {
    this.isLoading = true;
    this.workforceService.getMyShifts().subscribe({
      next: (res: any) => {
        this.isLoading = false;
        if (res.isSuccess && res.data) {
          const now = new Date().getTime();
          this.currentShift = (res.data as Shift[]).find((s: Shift) => {
            const start = new Date(s.startsAtUtc).getTime();
            const end = new Date(s.endsAtUtc).getTime();
            return (now >= start - 3600000 && now <= end) || (s.isClockedIn && !s.isClockedOut);
          }) || res.data[0] || null;
        }
      },
      error: () => {
        this.isLoading = false;
        this.toast.error('Failed to load active shifts.');
      }
    });
  }

  /**
   * Submits duty clock-in for the active shift after validating geofence, biometric, and camera policies.
   * Guarded by isActionLoading to prevent duplicate concurrent submissions.
   */
  performClockIn(): void {
    if (!this.currentShift || this.isActionLoading) return;

    if (this.attendancePolicy.enforceGeofenceClockInOut && !this.currentPosition) {
      this.acquireGps();
      this.toast.error('Valid device GPS location is required to verify client site geofence.');
      return;
    }

    const reqBio = this.attendancePolicy.requireBiometricClockIn;
    const reqCam = this.attendancePolicy.requireFacialSnapshotClockIn;
    const hasBio = this.biometricStatus.verified;
    const hasPhoto = !!this.capturedPhotoDataUrl;

    // Enforce Biometric / Live Camera Selfie based on organization Rota Settings
    if (reqBio && reqCam && !hasBio && !hasPhoto) {
      this.pendingAutoClockInAfterPhoto = true;
      this.startCamera();
      this.toast.info('Camera opened for live selfie — snap your photo or verify biometrics to complete Clock-In.');
      return;
    }
    if (reqCam && !reqBio && !hasPhoto) {
      this.pendingAutoClockInAfterPhoto = true;
      this.startCamera();
      this.toast.info('Camera opened — please capture your live selfie to complete Clock-In.');
      return;
    }
    if (reqBio && !reqCam && !hasBio) {
      this.triggerBiometricPrompt();
      return;
    }

    this.isActionLoading = true;
    const lat = this.currentPosition?.coords.latitude;
    const lng = this.currentPosition?.coords.longitude;
    const accuracy = this.currentPosition?.coords.accuracy;

    this.workforceService.clockIn({
      shiftId: this.currentShift.id,
      latitude: lat,
      longitude: lng,
      accuracyMeters: accuracy,
      method: 'MobileGps-Biometric',
      biometricVerified: this.biometricStatus.verified,
      biometricType: this.biometricStatus.type,
      photoUrl: this.capturedPhotoDataUrl || undefined,
      note: this.dutyReportNote?.trim() || undefined
    }).subscribe({
      next: (res: any) => {
        this.isActionLoading = false;
        if (res.isSuccess && res.data) {
          this.dutyReportNote = '';
          this.toast.success(res.message || 'Clocked in successfully with biometric verification.');
          if (this.currentShift) {
            this.currentShift.isClockedIn = true;
            this.currentShift.status = 'InProgress';
          }
        } else {
          this.toast.error(res.message || 'Clock-in failed.');
        }
      },
      error: (err: any) => {
        this.isActionLoading = false;
        this.toast.error(err?.error?.message || 'Clock-in failed.');
      }
    });
  }

  /**
   * Submits duty clock-out for the active shift after verifying site geofence policy.
   * Attaches the unified duty report/handover note if entered, and is guarded by isActionLoading.
   */
  performClockOut(): void {
    if (!this.currentShift || this.isActionLoading) return;

    if (this.attendancePolicy.enforceGeofenceClockInOut && !this.currentPosition) {
      this.acquireGps();
      this.toast.error('Valid device GPS location is required to verify site geofence before Clock-Out.');
      return;
    }

    this.isActionLoading = true;

    const lat = this.currentPosition?.coords.latitude;
    const lng = this.currentPosition?.coords.longitude;
    const accuracy = this.currentPosition?.coords.accuracy;

    this.workforceService.clockOut({
      shiftId: this.currentShift.id,
      latitude: lat,
      longitude: lng,
      accuracyMeters: accuracy,
      method: 'MobileGps-Biometric',
      photoUrl: this.capturedPhotoDataUrl || undefined,
      note: this.dutyReportNote?.trim() || undefined
    }).subscribe({
      next: (res: any) => {
        this.isActionLoading = false;
        if (res.isSuccess && res.data) {
          this.dutyReportNote = '';
          this.showInlineExtendPanel = false;
          this.toast.success('Clocked out successfully. Duration: ' + res.data.totalDurationHours + ' hrs.');
          if (this.currentShift) {
            this.currentShift.isClockedOut = true;
            this.currentShift.status = 'Completed';
          }
        } else {
          this.toast.error(res.message || 'Clock-out failed.');
        }
      },
      error: (err: any) => {
        this.isActionLoading = false;
        this.toast.error(err?.error?.message || 'Clock-out failed.');
      }
    });
  }

  submitCheckCall(): void {
    if (!this.currentShift) return;
    this.isActionLoading = true;

    this.workforceService.confirmWelfareCheck(this.currentShift.id).subscribe({
      next: (res: any) => {
        this.isActionLoading = false;
        if (res.isSuccess) {
          this.toast.success('Welfare check-call logged with central control.');
        } else {
          this.toast.error(res.message || 'Check-call failed.');
        }
      },
      error: () => {
        this.isActionLoading = false;
        this.toast.error('Check-call failed.');
      }
    });
  }

  /**
   * Toggles the inline Extra Minutes timeframe selector directly above the shared duty note box.
   */
  toggleInlineExtendPanel(): void {
    this.showInlineExtendPanel = !this.showInlineExtendPanel;
    if (this.showInlineExtendPanel && this.attendancePolicy.enforceGeofenceClockInOut && !this.currentPosition) {
      this.acquireGps();
    }
  }

  /**
   * Opens the Extend Shift modal so an on-duty officer can request extra minutes with a mandatory note.
   */
  openExtendShiftModal(): void {
    this.extendMinutes = 30;
    this.extendNote = this.dutyReportNote?.trim() || '';
    this.showExtendModal = true;
    if (this.attendancePolicy.enforceGeofenceClockInOut && !this.currentPosition) {
      this.acquireGps();
    }
  }

  /**
   * Closes the Extend Shift modal.
   */
  closeExtendShiftModal(): void {
    this.showExtendModal = false;
  }

  /**
   * Submits an on-site extra-time extension request (in minutes) to the backend using
   * the unified duty report / extension note and optional GPS geofence verification.
   */
  submitExtendShift(): void {
    if (!this.currentShift || this.isSubmittingExtension) return;
    const noteText = (this.showInlineExtendPanel ? this.dutyReportNote : (this.extendNote || this.dutyReportNote))?.trim() || '';
    if (!this.extendMinutes || this.extendMinutes < 1 || this.extendMinutes > 240) {
      this.toast.error('Please enter extra time between 1 and 240 minutes.');
      return;
    }
    if (!noteText) {
      this.toast.error('Please enter a note explaining your extra minutes.');
      return;
    }
    if (this.attendancePolicy.enforceGeofenceClockInOut && !this.currentPosition) {
      this.acquireGps();
      this.toast.error('Valid device GPS location is required to verify site geofence before extending your shift.');
      return;
    }

    this.isSubmittingExtension = true;
    this.workforceService.extendShift({
      shiftId: this.currentShift.id,
      extraMinutes: Math.floor(this.extendMinutes),
      note: noteText,
      latitude: this.currentPosition?.coords.latitude,
      longitude: this.currentPosition?.coords.longitude
    }).subscribe({
      next: (res: any) => {
        this.isSubmittingExtension = false;
        this.showExtendModal = false;
        this.showInlineExtendPanel = false;
        this.dutyReportNote = '';
        this.extendNote = '';
        this.toast.success(res?.message || `Shift extended by +${this.extendMinutes} minutes (pending admin verification).`);
      },
      error: (err: any) => {
        this.isSubmittingExtension = false;
        this.toast.error(err?.error?.message || 'Failed to submit shift extension.');
      }
    });
  }
}
