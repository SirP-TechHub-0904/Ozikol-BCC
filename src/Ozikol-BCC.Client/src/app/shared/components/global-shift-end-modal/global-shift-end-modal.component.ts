import {
  Component,
  ElementRef,
  Input,
  NgZone,
  OnChanges,
  OnDestroy,
  OnInit,
  SimpleChanges,
  ViewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { WorkforceService } from '../../../core/services/workforce.service';
import { ToastService } from '../../../core/services/toast.service';

/**
 * Global, zone-safe End-of-Shift Clock-Out & Extension monitor rendered once in the application shell.
 * <para>
 * Ensures that a clocked-in staff member who is working on another route (such as Console, Dashboard,
 * Messages, or Notifications) still receives the "Shift Ended — Clock Out or Extend" modal the moment
 * their scheduled or extended shift end time arrives, without causing Angular change-detection churn.
 * </para>
 */
@Component({
  selector: 'app-global-shift-end-modal',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="gse-backdrop" *ngIf="isOpen && activeShift">
      <div class="gse-card" role="dialog" aria-modal="true" aria-labelledby="gse-title">
        <!-- Header -->
        <div class="gse-header">
          <div class="gse-header-left">
            <div class="gse-icon-badge">
              <span class="material-symbols-outlined">alarm_on</span>
            </div>
            <div>
              <h3 id="gse-title" class="gse-title">{{ isInGraceWindow ? 'Shift Ended — Clock Out or Extend' : 'Shift Ending Soon — Clock Out or Extend' }}</h3>
              <p class="gse-subtitle">{{ activeShift.shiftCode }} &bull; {{ activeShift.siteName || 'Assigned Site' }}</p>
            </div>
          </div>
          <button type="button" class="gse-close-btn" (click)="dismiss()" title="Dismiss for now">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>

        <!-- Countdown Banner (updated directly via DOM outside NgZone for 0 CD cycles/sec) -->
        <div class="gse-countdown-banner" [class.grace-mode]="isInGraceWindow">
          <div class="gse-countdown-label">
            <span class="material-symbols-outlined" style="font-size: 16px;">hourglass_top</span>
            <span>{{ isInGraceWindow ? ('GRACE WINDOW REMAINING — ENDED AT ' + formattedEffectiveEnd) : ('CLOSING IN — SCHEDULED END ' + formattedEffectiveEnd) }}</span>
          </div>
          <div #tickerDigits class="gse-countdown-digits">--:--</div>
          <p class="gse-countdown-hint">
            {{ isInGraceWindow
              ? 'Scheduled close time passed. Clock out now or request extra minutes before the shift auto-closes.'
              : 'Your shift is about to finish. Clock out on time or request extra minutes if you need to stay.' }}
          </p>
        </div>

        <!-- Shift Meta Strip -->
        <div class="gse-meta-grid">
          <div class="gse-meta-item">
            <span class="gse-meta-lbl">SCHEDULED WINDOW</span>
            <span class="gse-meta-val">{{ activeShift.startsAtUtc | date:'HH:mm' }} &ndash; {{ formattedEffectiveEnd }}</span>
          </div>
          <div class="gse-meta-item">
            <span class="gse-meta-lbl">ASSIGNED POST</span>
            <span class="gse-meta-val">{{ activeShift.jobRoleTitle || 'General Assignment' }}</span>
          </div>
          <div class="gse-meta-item">
            <span class="gse-meta-lbl">GRACE PERIOD</span>
            <span class="gse-meta-val">{{ graceMinutes }} mins</span>
          </div>
        </div>

        <!-- Mode A: Clock Out -->
        <div class="gse-body" *ngIf="!showExtendForm">
          <div class="gse-field-header">
            <label class="gse-field-label" for="gse-note">Closing &amp; Handover Note</label>
            <span class="gse-optional">OPTIONAL</span>
          </div>
          <textarea
            id="gse-note"
            class="gse-textarea"
            rows="2"
            [(ngModel)]="clockOutNote"
            placeholder="e.g. Post handed over cleanly, keys returned, or end-of-shift remarks..."></textarea>

          <p class="gse-helper-text">
            Need to stay past closing time? Click <strong>Extend Shift</strong> below to request extra minutes instead of clocking out.
          </p>

          <button
            type="button"
            class="gse-btn-primary"
            [disabled]="isSubmitting"
            (click)="submitClockOut()">
            <span class="material-symbols-outlined" style="font-size: 18px;">logout</span>
            {{ isSubmitting ? 'Recording Clock-Out...' : 'Clock Out Now' }}
          </button>

          <div class="gse-secondary-row">
            <button
              type="button"
              class="gse-btn-extend"
              [disabled]="isSubmitting"
              (click)="showExtendForm = true">
              <span class="material-symbols-outlined" style="font-size: 17px;">more_time</span>
              Extend Shift (+ Min)
            </button>
            <button
              type="button"
              class="gse-btn-ghost"
              [disabled]="isSubmitting"
              (click)="dismiss()">
              Dismiss / Later
            </button>
          </div>
        </div>

        <!-- Mode B: Extend Shift -->
        <div class="gse-body" *ngIf="showExtendForm">
          <div class="gse-field-header">
            <label class="gse-field-label">Select Extra Minutes</label>
            <span class="gse-optional">1 &ndash; 240 MINS</span>
          </div>
          <div class="gse-preset-row">
            <button type="button" class="gse-preset-btn" [class.active]="extendMinutes === 15" (click)="extendMinutes = 15">+15m</button>
            <button type="button" class="gse-preset-btn" [class.active]="extendMinutes === 30" (click)="extendMinutes = 30">+30m</button>
            <button type="button" class="gse-preset-btn" [class.active]="extendMinutes === 45" (click)="extendMinutes = 45">+45m</button>
            <button type="button" class="gse-preset-btn" [class.active]="extendMinutes === 60" (click)="extendMinutes = 60">+60m</button>
          </div>
          <input
            type="number"
            min="1"
            max="240"
            class="gse-input"
            [(ngModel)]="extendMinutes"
            placeholder="e.g. 30">

          <div class="gse-field-header" style="margin-top: 10px;">
            <label class="gse-field-label" for="gse-ext-note">Reason for Extension</label>
            <span class="gse-required">REQUIRED</span>
          </div>
          <textarea
            id="gse-ext-note"
            class="gse-textarea"
            rows="2"
            [(ngModel)]="extendNote"
            placeholder="e.g. Waiting for relief officer to arrive at main gate..."></textarea>

          <button
            type="button"
            class="gse-btn-primary"
            [disabled]="isSubmitting"
            (click)="submitExtendShift()">
            <span class="material-symbols-outlined" style="font-size: 18px;">more_time</span>
            {{ isSubmitting ? 'Submitting Extension...' : ('Request +' + (extendMinutes || 0) + 'm Extension') }}
          </button>

          <div class="gse-secondary-row">
            <button type="button" class="gse-btn-ghost" [disabled]="isSubmitting" (click)="showExtendForm = false">
              Back to Clock Out
            </button>
            <button type="button" class="gse-btn-ghost" [disabled]="isSubmitting" (click)="dismiss()">
              Dismiss / Later
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .gse-backdrop {
      position: fixed;
      inset: 0;
      z-index: 10950;
      background: rgba(15, 23, 42, 0.58);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    .gse-card {
      width: 100%;
      max-width: 470px;
      background: #ffffff;
      border-radius: 18px;
      box-shadow: 0 24px 60px rgba(15, 23, 42, 0.28);
      overflow: hidden;
      border: 1px solid #e2e8f0;
    }
    .gse-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 18px 20px 14px;
      background: linear-gradient(135deg, #fff1f2 0%, #ffffff 100%);
      border-bottom: 1px solid #f1f5f9;
    }
    .gse-header-left {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .gse-icon-badge {
      width: 40px;
      height: 40px;
      border-radius: 12px;
      background: #dc2626;
      color: #ffffff;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .gse-title {
      margin: 0;
      font-size: 16px;
      font-weight: 700;
      color: #0f172a;
    }
    .gse-subtitle {
      margin: 2px 0 0;
      font-size: 12px;
      font-weight: 600;
      color: #64748b;
    }
    .gse-close-btn {
      background: transparent;
      border: none;
      color: #64748b;
      cursor: pointer;
      padding: 6px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .gse-close-btn:hover { background: #f1f5f9; color: #0f172a; }
    .gse-countdown-banner {
      margin: 14px 20px 0;
      padding: 16px;
      border-radius: 14px;
      background: linear-gradient(135deg, #0050e5 0%, #1d4ed8 100%);
      color: #ffffff;
      text-align: center;
    }
    .gse-countdown-banner.grace-mode {
      background: linear-gradient(135deg, #b91c1c 0%, #dc2626 100%);
    }
    .gse-countdown-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      opacity: 0.92;
    }
    .gse-countdown-digits {
      font-size: 34px;
      font-weight: 800;
      letter-spacing: 0.04em;
      margin: 4px 0;
      font-variant-numeric: tabular-nums;
    }
    .gse-countdown-hint {
      margin: 0;
      font-size: 12px;
      line-height: 1.4;
      opacity: 0.92;
    }
    .gse-meta-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      margin: 14px 20px 0;
      padding: 10px 12px;
      border-radius: 12px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
    }
    .gse-meta-item {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .gse-meta-lbl {
      font-size: 10px;
      font-weight: 700;
      color: #64748b;
      letter-spacing: 0.04em;
    }
    .gse-meta-val {
      font-size: 12px;
      font-weight: 700;
      color: #0f172a;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .gse-body {
      padding: 16px 20px 20px;
    }
    .gse-field-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 6px;
    }
    .gse-field-label {
      font-size: 12px;
      font-weight: 700;
      color: #334155;
    }
    .gse-optional {
      font-size: 10px;
      font-weight: 700;
      color: #94a3b8;
    }
    .gse-required {
      font-size: 10px;
      font-weight: 700;
      color: #dc2626;
    }
    .gse-textarea, .gse-input {
      width: 100%;
      box-sizing: border-box;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 10px 12px;
      font-size: 13px;
      color: #0f172a;
      background: #ffffff;
      outline: none;
    }
    .gse-textarea:focus, .gse-input:focus {
      border-color: #0050e5;
      box-shadow: 0 0 0 3px rgba(0, 80, 229, 0.12);
    }
    .gse-helper-text {
      margin: 8px 0 14px;
      font-size: 12px;
      color: #64748b;
      line-height: 1.4;
    }
    .gse-btn-primary {
      width: 100%;
      height: 44px;
      border: none;
      border-radius: 11px;
      background: #0050e5;
      color: #ffffff;
      font-size: 14px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      cursor: pointer;
      transition: background 0.15s ease;
    }
    .gse-btn-primary:hover:not(:disabled) { background: #003ec2; }
    .gse-btn-primary:disabled { opacity: 0.65; cursor: not-allowed; }
    .gse-secondary-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-top: 10px;
    }
    .gse-btn-extend {
      height: 40px;
      border-radius: 10px;
      border: 1px solid #f59e0b;
      background: #fffbeb;
      color: #b45309;
      font-size: 13px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      cursor: pointer;
    }
    .gse-btn-extend:hover:not(:disabled) { background: #fef3c7; }
    .gse-btn-ghost {
      height: 40px;
      border-radius: 10px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #334155;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .gse-btn-ghost:hover:not(:disabled) { background: #f8fafc; }
    .gse-preset-row {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 8px;
    }
    .gse-preset-btn {
      height: 36px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      color: #334155;
      font-size: 13px;
      font-weight: 700;
      cursor: pointer;
    }
    .gse-preset-btn.active {
      background: #0050e5;
      border-color: #0050e5;
      color: #ffffff;
    }
  `]
})
export class GlobalShiftEndModalComponent implements OnInit, OnChanges, OnDestroy {
  /** Enables background shift monitoring only when workforce features are active for the tenant. */
  @Input() enabled = false;

  @ViewChild('tickerDigits') tickerDigitsEl?: ElementRef<HTMLElement>;

  isOpen = false;
  isInGraceWindow = false;
  showExtendForm = false;
  isSubmitting = false;

  activeShift: any = null;
  graceMinutes = 30;
  formattedEffectiveEnd = '';
  clockOutNote = '';
  extendMinutes = 30;
  extendNote = '';

  private effectiveEndMs = 0;
  private autoCloseMs = 0;
  private pollIntervalId: any = null;
  private triggerTimeoutId: any = null;
  private tickerIntervalId: any = null;
  private isFetching = false;
  private originalDocTitle: string | null = null;
  private dismissedKeys = new Set<string>();
  private cachedCoords: { lat: number; lng: number; accuracy: number; ts: number } | null = null;

  constructor(
    private workforceService: WorkforceService,
    private toast: ToastService,
    private router: Router,
    private ngZone: NgZone
  ) {}

  ngOnInit(): void {
    if (this.enabled) {
      this.startMonitoring();
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['enabled']) {
      if (this.enabled) {
        this.startMonitoring();
      } else {
        this.stopMonitoring();
      }
    }
  }

  ngOnDestroy(): void {
    this.stopMonitoring();
    this.restoreDocumentTitle();
  }

  /**
   * Starts the lightweight 60-second background poll outside NgZone so it never triggers
   * unnecessary Angular change-detection cycles across the app.
   */
  private startMonitoring(): void {
    if (this.pollIntervalId) return;

    this.loadPolicyGraceMinutes();
    this.syncActiveShift();

    this.ngZone.runOutsideAngular(() => {
      this.pollIntervalId = setInterval(() => {
        this.syncActiveShift();
      }, 60_000);
    });
  }

  /**
   * Stops all timers and resets modal state cleanly.
   */
  private stopMonitoring(): void {
    if (this.pollIntervalId) {
      clearInterval(this.pollIntervalId);
      this.pollIntervalId = null;
    }
    this.clearTriggerTimer();
    this.stopTicker();
    this.restoreDocumentTitle();
  }

  private clearTriggerTimer(): void {
    if (this.triggerTimeoutId) {
      clearTimeout(this.triggerTimeoutId);
      this.triggerTimeoutId = null;
    }
  }

  private stopTicker(): void {
    if (this.tickerIntervalId) {
      clearInterval(this.tickerIntervalId);
      this.tickerIntervalId = null;
    }
  }

  /**
   * Loads the tenant's configured report/clock-out grace period once.
   */
  private loadPolicyGraceMinutes(): void {
    this.workforceService.getWorkforcePolicies().subscribe({
      next: (res: any) => {
        const g = Number(res?.reportSubmissionGraceMinutes ?? res?.data?.reportSubmissionGraceMinutes ?? 30);
        if (g >= 5 && g <= 240) {
          this.graceMinutes = g;
        }
      },
      error: () => { /* keep safe default 30m */ }
    });
  }

  /**
   * Fetches the user's shifts quietly and schedules a single precision setTimeout for
   * any active clocked-in shift that is approaching or past its close time.
   */
  private syncActiveShift(): void {
    if (this.isFetching || !this.enabled) return;
    this.isFetching = true;

    this.workforceService.getMyShifts().subscribe({
      next: (res: any) => {
        this.isFetching = false;
        const list: any[] = Array.isArray(res) ? res : (res?.items || res?.data || []);
        const now = Date.now();

        // Find an active clocked-in shift that has not been clocked out
        const active = list.find((s: any) =>
          s?.isClockedIn &&
          !s?.isClockedOut &&
          s?.status !== 'Completed' &&
          s?.status !== 'Cancelled' &&
          s?.status !== 'Missed'
        );

        if (!active || !active.endsAtUtc) {
          this.clearTriggerTimer();
          if (this.isOpen) {
            this.ngZone.run(() => {
              this.isOpen = false;
              this.activeShift = null;
              this.stopTicker();
              this.restoreDocumentTitle();
            });
          }
          return;
        }

        const extraMins = active.extraMinutesRequested > 0 && active.extraMinutesStatus !== 'Declined'
          ? Number(active.extraMinutesRequested)
          : 0;
        const endMs = new Date(active.endsAtUtc).getTime() + extraMins * 60_000;
        const closeMs = endMs + this.graceMinutes * 60_000;

        // If already past the auto-close window, no need to prompt
        if (now >= closeMs) {
          this.clearTriggerTimer();
          return;
        }

        this.activeShift = active;
        this.effectiveEndMs = endMs;
        this.autoCloseMs = closeMs;
        this.formattedEffectiveEnd = new Date(endMs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

        // Pre-warm GPS outside NgZone so clicking Clock Out is instant
        this.prewarmLocation();

        const triggerAtMs = endMs - 60_000; // 1 minute before effective end
        const delayMs = triggerAtMs - now;

        this.clearTriggerTimer();
        if (delayMs <= 0) {
          this.evaluateAndOpenModal();
        } else if (delayMs <= 30 * 60_000) {
          // Schedule a single precision timer outside NgZone (0 CD cycles while waiting)
          this.ngZone.runOutsideAngular(() => {
            this.triggerTimeoutId = setTimeout(() => {
              this.evaluateAndOpenModal();
            }, delayMs);
          });
        }
      },
      error: () => {
        this.isFetching = false;
      }
    });
  }

  /**
   * Opens the global End-of-Shift modal if the user is not already on the Workspace My-Shifts
   * page (which renders its own native modal) and has not dismissed this shift's current end window.
   */
  private evaluateAndOpenModal(): void {
    if (!this.activeShift) return;

    // Avoid duplicate stacked popups when the user is already on the workspace shifts page
    const currentUrl = (this.router.url || '').toLowerCase();
    if (currentUrl.includes('/workforce/workspace/analytics') || currentUrl.includes('/workforce/workspace/my-shifts')) {
      return;
    }

    const key = `${this.activeShift.id}:${this.effectiveEndMs}`;
    if (this.dismissedKeys.has(key)) return;

    const now = Date.now();
    if (now >= this.autoCloseMs) return;

    this.ngZone.run(() => {
      this.isInGraceWindow = now >= this.effectiveEndMs;
      this.showExtendForm = false;
      this.isOpen = true;
      this.startZeroFreezeTicker();
      this.notifyIfTabHidden();
    });
  }

  /**
   * Updates the modal countdown digits directly on the DOM node outside NgZone so
   * zero Angular change-detection cycles occur while the modal is open.
   */
  private startZeroFreezeTicker(): void {
    this.stopTicker();

    const renderTick = () => {
      const now = Date.now();
      const targetMs = now >= this.effectiveEndMs ? this.autoCloseMs : this.effectiveEndMs;
      const diffSec = Math.max(0, Math.floor((targetMs - now) / 1000));
      const mins = Math.floor(diffSec / 60);
      const secs = diffSec % 60;
      const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

      if (this.tickerDigitsEl?.nativeElement) {
        this.tickerDigitsEl.nativeElement.textContent = formatted;
      }

      // Transition header banner once when crossing from pre-end into grace window
      if (!this.isInGraceWindow && now >= this.effectiveEndMs) {
        this.ngZone.run(() => {
          this.isInGraceWindow = true;
        });
      }

      // Auto-dismiss cleanly once the grace window fully expires
      if (now >= this.autoCloseMs) {
        this.ngZone.run(() => {
          this.isOpen = false;
          this.stopTicker();
          this.restoreDocumentTitle();
        });
      }
    };

    // Paint initial digits on next animation frame once ViewChild is attached
    this.ngZone.runOutsideAngular(() => {
      setTimeout(renderTick, 50);
      this.tickerIntervalId = setInterval(renderTick, 1000);
    });
  }

  /**
   * Fires a native browser notification and updates the tab title if the user is on another tab.
   */
  private notifyIfTabHidden(): void {
    if (typeof document !== 'undefined' && document.hidden) {
      if (this.originalDocTitle === null) {
        this.originalDocTitle = document.title;
      }
      document.title = `⏰ Shift Ended — Clock Out (${this.activeShift?.shiftCode || 'Duty'})`;

      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        try {
          new Notification(`Shift Ended — Clock Out or Extend`, {
            body: `${this.activeShift?.shiftCode || 'Your shift'} at ${this.activeShift?.siteName || 'your site'} has ended. Clock out or extend before auto-close.`,
            tag: `ozikol-shift-end-${this.activeShift?.id}`
          });
        } catch {
          // Ignore browser notification restrictions
        }
      }
    }
  }

  private restoreDocumentTitle(): void {
    if (typeof document !== 'undefined' && this.originalDocTitle !== null) {
      document.title = this.originalDocTitle;
      this.originalDocTitle = null;
    }
  }

  /**
   * Dismisses the modal for the current shift end window; if the shift is later extended,
   * the new effectiveEndMs produces a fresh key so the modal will automatically return.
   */
  dismiss(): void {
    if (this.activeShift) {
      this.dismissedKeys.add(`${this.activeShift.id}:${this.effectiveEndMs}`);
    }
    this.isOpen = false;
    this.stopTicker();
    this.restoreDocumentTitle();
  }

  /**
   * Pre-warms browser geolocation outside NgZone using high-accuracy acquisition.
   * Only caches fixes with reasonable precision (<= 150m) so a coarse IP-based location
   * never poisons the first Clock-Out or Extend Shift click.
   */
  private prewarmLocation(): void {
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;
    if (this.cachedCoords && this.cachedCoords.accuracy <= 150 && Date.now() - this.cachedCoords.ts < 60_000) return;

    this.ngZone.runOutsideAngular(() => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const acc = pos.coords.accuracy || 9999;
          if (!this.cachedCoords || acc <= 150 || acc < this.cachedCoords.accuracy) {
            this.cachedCoords = {
              lat: pos.coords.latitude,
              lng: pos.coords.longitude,
              accuracy: acc,
              ts: Date.now()
            };
          }
        },
        () => { /* fallback handled on submit */ },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
      );
    });
  }

  /**
   * Acquires an accurate GPS/Wi-Fi coordinate fix before submitting Clock-Out or Extend Shift.
   * Rejects stale or coarse IP-level fixes (> 100m accuracy) on the first reading by briefly
   * watching for a refined high-accuracy lock (up to 3.5s) so the first click succeeds reliably.
   */
  private acquireLocation(onSuccess: (lat: number, lng: number, acc: number) => void, onFail: () => void): void {
    // Only reuse cached coordinates when both recent (< 2m) and accurate (<= 100m)
    if (this.cachedCoords && this.cachedCoords.accuracy <= 100 && Date.now() - this.cachedCoords.ts < 120_000) {
      onSuccess(this.cachedCoords.lat, this.cachedCoords.lng, this.cachedCoords.accuracy);
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onSuccess(0, 0, 0);
      return;
    }

    let settled = false;
    let bestFix: { lat: number; lng: number; accuracy: number } | null = null;
    let watchId: number | null = null;
    let refineTimer: any = null;

    const finish = (fix: { lat: number; lng: number; accuracy: number } | null) => {
      if (settled) return;
      settled = true;
      if (watchId !== null) {
        try { navigator.geolocation.clearWatch(watchId); } catch { /* ignore */ }
        watchId = null;
      }
      if (refineTimer) {
        clearTimeout(refineTimer);
        refineTimer = null;
      }

      if (fix) {
        this.cachedCoords = { lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy, ts: Date.now() };
        this.ngZone.run(() => onSuccess(fix.lat, fix.lng, fix.accuracy));
      } else if (this.cachedCoords && Date.now() - this.cachedCoords.ts < 300_000) {
        this.ngZone.run(() => onSuccess(this.cachedCoords!.lat, this.cachedCoords!.lng, this.cachedCoords!.accuracy));
      } else {
        this.ngZone.run(() => onFail());
      }
    };

    this.ngZone.runOutsideAngular(() => {
      // Allow up to 3.5 seconds for Windows/mobile location services to refine past a coarse IP fix
      refineTimer = setTimeout(() => {
        finish(bestFix);
      }, 3500);

      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const acc = pos.coords.accuracy || 9999;
          const candidate = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: acc };
          if (!bestFix || candidate.accuracy < bestFix.accuracy) {
            bestFix = candidate;
          }
          // As soon as we get a true Wi-Fi / GPS lock (<= 100m), submit immediately
          if (candidate.accuracy <= 100) {
            finish(candidate);
          }
        },
        () => {
          finish(bestFix);
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
      );
    });
  }

  /**
   * Submits duty clock-out directly from the global modal.
   */
  submitClockOut(): void {
    if (!this.activeShift || this.isSubmitting) return;
    this.isSubmitting = true;
    const shiftId = this.activeShift.id;
    const note = this.clockOutNote?.trim();

    this.acquireLocation(
      (lat, lng, accuracy) => {
        this.workforceService.clockOut({
          shiftId,
          latitude: lat,
          longitude: lng,
          accuracyMeters: accuracy,
          method: 'GlobalShiftEndModal',
          note: note || undefined
        }).subscribe({
          next: (res: any) => {
            this.isSubmitting = false;
            this.isOpen = false;
            this.activeShift = null;
            this.clockOutNote = '';
            this.stopTicker();
            this.restoreDocumentTitle();
            this.toast.success(res?.message || 'Duty Clock-Out recorded successfully.');
          },
          error: (err: any) => {
            this.isSubmitting = false;
            this.toast.error(err?.error?.message || err?.message || 'Failed to record clock-out. Please try again.');
          }
        });
      },
      () => {
        this.isSubmitting = false;
        this.toast.error('Please allow location access in your browser and click Clock Out again.');
      }
    );
  }

  /**
   * Submits a per-staff extra minutes extension directly from the global modal,
   * re-arming the timer for the new extended closing time.
   */
  submitExtendShift(): void {
    if (!this.activeShift || this.isSubmitting) return;
    const mins = Math.floor(Number(this.extendMinutes || 0));
    const note = this.extendNote?.trim();
    if (mins < 1 || mins > 240) {
      this.toast.error('Please enter extra minutes between 1 and 240.');
      return;
    }
    if (!note) {
      this.toast.error('Please enter a brief reason for extending your shift.');
      return;
    }

    this.isSubmitting = true;
    const shiftId = this.activeShift.id;

    this.acquireLocation(
      (lat, lng) => {
        this.workforceService.extendShift({
          shiftId,
          extraMinutes: mins,
          note,
          latitude: lat,
          longitude: lng
        }).subscribe({
          next: (res: any) => {
            this.isSubmitting = false;
            this.isOpen = false;
            this.showExtendForm = false;
            this.extendNote = '';
            this.stopTicker();
            this.restoreDocumentTitle();
            this.toast.success(res?.message || `Shift extended by +${mins} minutes.`);
            // Re-sync so the precision timer re-arms for the new extended close time
            this.syncActiveShift();
          },
          error: (err: any) => {
            this.isSubmitting = false;
            this.toast.error(err?.error?.message || err?.message || 'Failed to extend shift.');
          }
        });
      },
      () => {
        this.isSubmitting = false;
        this.toast.error('Please allow location access in your browser and click again.');
      }
    );
  }
}
