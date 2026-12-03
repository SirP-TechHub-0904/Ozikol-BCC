import { Component, EventEmitter, Input, OnInit, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { TermPipe } from '../../../core/pipes/term.pipe';

export interface StoreDateFilter {
  startDate: string;
  endDate: string;
  preset: 'today' | '7d' | '30d' | '90d' | 'custom';
}

/**
 * Shared Canonical Header, Date-Range Selector (default Today -> Today), and
 * 4-Page Route Tab Navigation Bar used across all 4 Store Dashboard / Analytics pages.
 * Fully mobile-responsive with horizontal touch-scroll on narrow viewports.
 */
@Component({
  selector: 'app-store-analytics-header',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TermPipe],
  template: `
    <div class="analytics-header-card">
      <div class="top-row">
        <div class="title-block">
          <div class="eyebrow">STORE</div>
          <div class="title-line">
            <span class="material-symbols-outlined title-icon">{{ icon }}</span>
            <h1>{{ title }}</h1>
          </div>
          <p class="subtitle">{{ subtitle }}</p>
        </div>

        <div class="quick-header-actions">
          <a routerLink="/store/console/orders" [queryParams]="{ tab: 'pos' }" class="btn-outline-sm">
            <span class="material-symbols-outlined">point_of_sale</span>
            <span>Counter POS</span>
          </a>
          <a routerLink="/store/console/settings" class="btn-primary-sm">
            <span class="material-symbols-outlined">tune</span>
            <span>Store Settings</span>
          </a>
        </div>
      </div>

      <!-- Date Range Filter Bar (Start = Today, End = Today by default) -->
      <div class="date-toolbar">
        <div class="preset-group" role="group" aria-label="Date range presets">
          <button type="button" class="preset-btn" [class.active]="activePreset === 'today'" (click)="applyPreset('today')">Today</button>
          <button type="button" class="preset-btn" [class.active]="activePreset === '7d'" (click)="applyPreset('7d')">7D</button>
          <button type="button" class="preset-btn" [class.active]="activePreset === '30d'" (click)="applyPreset('30d')">30D</button>
          <button type="button" class="preset-btn" [class.active]="activePreset === '90d'" (click)="applyPreset('90d')">90D</button>
        </div>

        <div class="date-inputs">
          <span class="date-lbl">From</span>
          <input type="date" [(ngModel)]="startDate" (change)="onCustomDateChange()" class="date-input" aria-label="Start date" />
          <span class="date-lbl">to</span>
          <input type="date" [(ngModel)]="endDate" (change)="onCustomDateChange()" class="date-input" aria-label="End date" />
        </div>

        <span class="cmp-pill" *ngIf="comparisonLabel">{{ comparisonLabel }}</span>
      </div>

      <!-- 4 Route-Backed Page Tabs (Loads each page lazily on click, horizontally scrollable on mobile) -->
      <nav class="route-tabs-strip" aria-label="Store analytics sections">
        <a
          routerLink="/store/console"
          class="route-tab"
          [class.active]="activeTab === 'overview'"
        >
          <span class="material-symbols-outlined">bolt</span>
          <span>Live Overview</span>
        </a>
        <a
          routerLink="/store/console/statistics"
          class="route-tab"
          [class.active]="activeTab === 'statistics'"
        >
          <span class="material-symbols-outlined">bar_chart</span>
          <span>Statistical Analysis</span>
        </a>
        <a
          routerLink="/store/console/product-analytics"
          class="route-tab"
          [class.active]="activeTab === 'products'"
        >
          <span class="material-symbols-outlined">inventory_2</span>
          <span>Product Analytics</span>
        </a>
        <a
          routerLink="/store/console/customer-analytics"
          class="route-tab"
          [class.active]="activeTab === 'customers'"
        >
          <span class="material-symbols-outlined">groups</span>
          <span>{{ 'customer' | term }} Statistics</span>
        </a>
      </nav>
    </div>
  `,
  styles: [`
    .analytics-header-card {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px;
      padding: 18px 20px 14px; display: flex; flex-direction: column; gap: 14px;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.02); box-sizing: border-box; width: 100%;
    }
    .top-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap; }
    .title-block { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .eyebrow { font-size: 11px; font-weight: 800; letter-spacing: 0.9px; color: #0050e5; text-transform: uppercase; }
    .title-line { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; }
    .title-icon { font-size: 24px; color: #0050e5; }
    h1 { margin: 0; font-size: 21px; font-weight: 800; color: #0f172a; line-height: 1.2; }
    .subtitle { margin: 2px 0 0; font-size: 13px; color: #64748b; }

    .quick-header-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .btn-outline-sm, .btn-primary-sm {
      display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border-radius: 9px;
      font-size: 13px; font-weight: 600; text-decoration: none; transition: all 0.15s; white-space: nowrap;
    }
    .btn-outline-sm { border: 1px solid #cbd5e1; background: #ffffff; color: #0f172a; }
    .btn-outline-sm:hover { border-color: #0050e5; color: #0050e5; }
    .btn-primary-sm { border: 1px solid #0050e5; background: #0050e5; color: #ffffff; }
    .btn-primary-sm:hover { background: #003ebd; }
    .btn-outline-sm .material-symbols-outlined, .btn-primary-sm .material-symbols-outlined { font-size: 17px; }

    .date-toolbar {
      display: flex; align-items: center; gap: 10px; flex-wrap: wrap;
      padding-top: 12px; border-top: 1px solid #f1f5f9;
    }
    .preset-group { display: inline-flex; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; background: #ffffff; }
    .preset-btn {
      padding: 6px 12px; border: none; border-right: 1px solid #e2e8f0; background: transparent;
      font-size: 12.5px; font-weight: 700; color: #475569; cursor: pointer; transition: all 0.15s;
    }
    .preset-btn:last-child { border-right: none; }
    .preset-btn:hover:not(.active) { background: #f8fafc; color: #0f172a; }
    .preset-btn.active { background: #0050e5; color: #ffffff; }

    .date-inputs {
      display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap;
      padding: 4px 10px; border: 1px solid #cbd5e1; border-radius: 8px; background: #f8fafc;
    }
    .date-lbl { font-size: 12px; color: #64748b; font-weight: 600; }
    .date-input { border: none; background: transparent; font-size: 12.5px; font-weight: 700; color: #0f172a; font-family: monospace; outline: none; }
    .cmp-pill {
      font-size: 12px; font-weight: 700; padding: 5px 10px; border-radius: 999px;
      background: #f1f5f9; color: #334155; border: 1px solid #e2e8f0;
    }

    .route-tabs-strip {
      display: flex; align-items: center; gap: 8px; overflow-x: auto; white-space: nowrap;
      -webkit-overflow-scrolling: touch; scrollbar-width: none;
      padding-top: 10px; border-top: 1px solid #f1f5f9;
    }
    .route-tabs-strip::-webkit-scrollbar { display: none; }
    .route-tab {
      display: inline-flex; align-items: center; gap: 7px; padding: 9px 16px; border-radius: 9px;
      background: #f8fafc; border: 1px solid #e2e8f0; color: #475569;
      font-size: 13px; font-weight: 700; text-decoration: none; flex-shrink: 0; transition: all 0.15s;
    }
    .route-tab:hover:not(.active) { border-color: #0050e5; color: #0050e5; background: rgba(0,80,229,0.04); }
    .route-tab.active {
      background: #0050e5; border-color: #0050e5; color: #ffffff;
      box-shadow: 0 3px 10px rgba(0, 80, 229, 0.2);
    }
    .route-tab .material-symbols-outlined { font-size: 18px; }

    @media (max-width: 640px) {
      .analytics-header-card { padding: 14px; gap: 12px; }
      h1 { font-size: 18px; }
      .quick-header-actions { width: 100%; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
      .btn-outline-sm, .btn-primary-sm { justify-content: center; padding: 9px 10px; font-size: 12.5px; }
      .date-toolbar { flex-direction: column; align-items: stretch; gap: 8px; }
      .preset-group { width: 100%; display: grid; grid-template-columns: repeat(4, 1fr); }
      .preset-btn { padding: 8px 6px; text-align: center; }
      .date-inputs { width: 100%; justify-content: space-between; box-sizing: border-box; padding: 6px 10px; }
      .date-input { min-width: 0; max-width: 125px; font-size: 12px; }
      .cmp-pill { width: fit-content; }
      .route-tab { padding: 8px 13px; font-size: 12.5px; }
    }
  `]
})
export class StoreAnalyticsHeaderComponent implements OnInit {
  private static readonly STORAGE_KEY = 'ozikol_store_analytics_dates';

  @Input() activeTab: 'overview' | 'statistics' | 'products' | 'customers' = 'overview';
  @Input() title = 'Live Overview';
  @Input() subtitle = '';
  @Input() icon = 'storefront';
  @Input() comparisonLabel = '';
  @Input() defaultPreset: 'today' | '7d' | '30d' = 'today';

  @Output() dateRangeChanged = new EventEmitter<StoreDateFilter>();

  startDate = '';
  endDate = '';
  activePreset: 'today' | '7d' | '30d' | '90d' | 'custom' = 'today';

  ngOnInit(): void {
    const saved = this.loadSavedRange();
    if (saved) {
      this.startDate = saved.startDate;
      this.endDate = saved.endDate;
      this.activePreset = saved.preset;
      this.emitChange();
    } else {
      this.applyPreset(this.defaultPreset);
    }
  }

  applyPreset(preset: 'today' | '7d' | '30d' | '90d'): void {
    const now = new Date();
    const endStr = this.toDateStr(now);
    const start = new Date(now);
    if (preset === '7d') start.setDate(now.getDate() - 6);
    else if (preset === '30d') start.setDate(now.getDate() - 29);
    else if (preset === '90d') start.setDate(now.getDate() - 89);

    this.startDate = this.toDateStr(start);
    this.endDate = endStr;
    this.activePreset = preset;
    this.persistAndEmit();
  }

  onCustomDateChange(): void {
    if (!this.startDate || !this.endDate) return;
    if (this.endDate < this.startDate) {
      this.endDate = this.startDate;
    }
    const todayStr = this.toDateStr(new Date());
    this.activePreset = (this.startDate === todayStr && this.endDate === todayStr) ? 'today' : 'custom';
    this.persistAndEmit();
  }

  private persistAndEmit(): void {
    const payload: StoreDateFilter = {
      startDate: this.startDate,
      endDate: this.endDate,
      preset: this.activePreset
    };
    try {
      sessionStorage.setItem(StoreAnalyticsHeaderComponent.STORAGE_KEY, JSON.stringify(payload));
    } catch {}
    this.emitChange();
  }

  private emitChange(): void {
    this.dateRangeChanged.emit({
      startDate: this.startDate,
      endDate: this.endDate,
      preset: this.activePreset
    });
  }

  private loadSavedRange(): StoreDateFilter | null {
    try {
      const raw = sessionStorage.getItem(StoreAnalyticsHeaderComponent.STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed?.startDate && parsed?.endDate) return parsed;
    } catch {}
    return null;
  }

  private toDateStr(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}
