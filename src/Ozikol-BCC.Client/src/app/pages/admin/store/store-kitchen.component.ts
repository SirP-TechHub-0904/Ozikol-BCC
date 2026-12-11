import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { canEditSubRole } from '../../../core/utils/user-role.utils';
import { PageHeaderComponent, PageHeaderButton } from '../../../shared/components/page-header/page-header.component';

interface KitchenOrderItem {
  productTitle: string;
  quantity: number;
}

interface KitchenTicket {
  id: string;
  orderNumber: string;
  pickupCode?: string | null;
  customerName?: string | null;
  orderChannel?: string | null;
  customerOrderNotes?: string | null;
  createdAtUtc: string;
  kitchenStage: 'ToCook' | 'Ready' | 'Completed';
  items: KitchenOrderItem[];
}

interface KitchenCounts {
  all: number;
  toCook: number;
  ready: number;
  completed: number;
}

@Component({
  selector: 'app-store-kitchen',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  template: `
    <div class="kitchen-page" [class.dark-mode]="isDark">
      <app-page-header
        eyebrow="STORE"
        icon="skillet"
        title="Kitchen"
        subtitle="Live kitchen order tickets sent from Counter POS and Online Orders. Auto-refreshes every 15 seconds."
        [buttons]="headerButtons"
      ></app-page-header>

      <div class="kitchen-toolbar">
        <div class="stage-tabs">
          <button type="button" class="stage-tab" [class.active]="activeStage === 'All'" (click)="setStage('All')">
            All <span class="tab-count">{{ counts.all }}</span>
          </button>
          <button type="button" class="stage-tab cook" [class.active]="activeStage === 'ToCook'" (click)="setStage('ToCook')">
            To Cook <span class="tab-count">{{ counts.toCook }}</span>
          </button>
          <button type="button" class="stage-tab ready" [class.active]="activeStage === 'Ready'" (click)="setStage('Ready')">
            Kitchen Done <span class="tab-count">{{ counts.ready }}</span>
          </button>
          <button type="button" class="stage-tab done" [class.active]="activeStage === 'Completed'" (click)="setStage('Completed')">
            Completed <span class="tab-count">{{ counts.completed }}</span>
          </button>
        </div>

        <div class="toolbar-right">
          <div class="search-box">
            <span class="material-symbols-outlined">search</span>
            <input
              type="text"
              [(ngModel)]="searchTerm"
              placeholder="Search order #, customer, item..."
            />
          </div>
          <button type="button" class="icon-toggle-btn" (click)="isDark = !isDark" [title]="isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'">
            <span class="material-symbols-outlined">{{ isDark ? 'light_mode' : 'dark_mode' }}</span>
            <span>{{ isDark ? 'Light' : 'Dark' }}</span>
          </button>
        </div>
      </div>

      <div class="loading-state" *ngIf="loading && tickets.length === 0">
        <span class="material-symbols-outlined spin">progress_activity</span>
        <span>Loading kitchen tickets...</span>
      </div>

      <div class="empty-state" *ngIf="!loading && filteredTickets.length === 0">
        <span class="material-symbols-outlined">restaurant</span>
        <h3>No kitchen tickets in this view</h3>
        <p>New restaurant, dine-in, takeout, and online food orders will appear here automatically.</p>
      </div>

      <div class="tickets-grid" *ngIf="filteredTickets.length > 0">
        <div
          class="ticket-card"
          *ngFor="let t of filteredTickets"
          [class.stage-cook]="t.kitchenStage === 'ToCook'"
          [class.stage-ready]="t.kitchenStage === 'Ready'"
          [class.stage-completed]="t.kitchenStage === 'Completed'"
        >
          <div class="ticket-header">
            <div class="ticket-id-group">
              <span class="order-number">#{{ t.orderNumber }}</span>
              <span class="pickup-badge" *ngIf="t.pickupCode">Pickup: {{ t.pickupCode }}</span>
            </div>
            <span class="stage-pill" [ngClass]="'pill-' + t.kitchenStage.toLowerCase()">
              {{ formatStageLabel(t.kitchenStage) }}
            </span>
          </div>

          <div class="ticket-meta">
            <span class="meta-chip" *ngIf="t.orderChannel">
              <span class="material-symbols-outlined">storefront</span>
              {{ t.orderChannel }}
            </span>
            <span class="meta-chip" *ngIf="t.customerName">
              <span class="material-symbols-outlined">person</span>
              {{ t.customerName }}
            </span>
            <span class="meta-chip time">
              <span class="material-symbols-outlined">schedule</span>
              {{ formatElapsed(t.createdAtUtc) }}
            </span>
          </div>

          <div class="ticket-notes" *ngIf="t.customerOrderNotes">
            <span class="material-symbols-outlined">sticky_note_2</span>
            <span>{{ t.customerOrderNotes }}</span>
          </div>

          <ul class="ticket-items">
            <li *ngFor="let item of t.items">
              <span class="qty-badge">{{ item.quantity }}x</span>
              <span class="item-title">{{ item.productTitle }}</span>
            </li>
          </ul>

          <div class="ticket-actions" *ngIf="canEdit">
            <button
              type="button"
              class="btn-action btn-ready"
              *ngIf="t.kitchenStage === 'ToCook'"
              [disabled]="updatingId === t.id"
              (click)="updateStage(t, 'Ready')"
            >
              <span class="material-symbols-outlined">check_circle</span>
              Kitchen Done
            </button>

            <button
              type="button"
              class="btn-action btn-complete"
              *ngIf="t.kitchenStage === 'ToCook' || t.kitchenStage === 'Ready'"
              [disabled]="updatingId === t.id"
              (click)="updateStage(t, 'Completed')"
            >
              <span class="material-symbols-outlined">task_alt</span>
              Complete
            </button>

            <button
              type="button"
              class="btn-action btn-reopen"
              *ngIf="t.kitchenStage === 'Ready' || t.kitchenStage === 'Completed'"
              [disabled]="updatingId === t.id"
              (click)="updateStage(t, 'ToCook')"
            >
              <span class="material-symbols-outlined">replay</span>
              {{ t.kitchenStage === 'Ready' ? 'Back to Cook' : 'Reopen' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .kitchen-page {
      padding: 0 0 24px;
      min-height: calc(100vh - 64px);
      background: #f8fafc;
      color: #0f172a;
      transition: background 0.2s, color 0.2s;
    }

    .kitchen-page.dark-mode {
      background: #0b1120;
      color: #f1f5f9;
    }

    .kitchen-toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      margin: 16px 0 20px;
      padding: 12px 16px;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
    }

    .dark-mode .kitchen-toolbar {
      background: #111827;
      border-color: #1f2937;
    }

    .stage-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    .stage-tab {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 14px;
      border-radius: 999px;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      color: #334155;
      font-weight: 600;
      font-size: 0.875rem;
      cursor: pointer;
      transition: all 0.15s ease;
    }

    .dark-mode .stage-tab {
      background: #1e293b;
      border-color: #334155;
      color: #cbd5e1;
    }

    .stage-tab.active {
      background: #2563eb;
      border-color: #2563eb;
      color: #ffffff;
    }

    .stage-tab.cook.active {
      background: #ea580c;
      border-color: #ea580c;
    }

    .stage-tab.ready.active {
      background: #16a34a;
      border-color: #16a34a;
    }

    .stage-tab.done.active {
      background: #475569;
      border-color: #475569;
    }

    .tab-count {
      background: rgba(15, 23, 42, 0.12);
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 0.75rem;
    }

    .stage-tab.active .tab-count {
      background: rgba(255, 255, 255, 0.22);
    }

    .toolbar-right {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }

    .search-box {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 7px 12px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      background: #f8fafc;
      min-width: 240px;
    }

    .dark-mode .search-box {
      background: #1e293b;
      border-color: #334155;
    }

    .search-box .material-symbols-outlined {
      font-size: 18px;
      color: #64748b;
    }

    .search-box input {
      border: none;
      outline: none;
      background: transparent;
      width: 100%;
      font-size: 0.875rem;
      color: inherit;
    }

    .icon-toggle-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 8px 12px;
      border-radius: 8px;
      border: 1px solid #cbd5e1;
      background: #ffffff;
      color: #1e293b;
      font-size: 0.85rem;
      font-weight: 600;
      cursor: pointer;
    }

    .dark-mode .icon-toggle-btn {
      background: #1e293b;
      border-color: #334155;
      color: #f1f5f9;
    }

    .loading-state,
    .empty-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 56px 24px;
      text-align: center;
      background: #ffffff;
      border: 1px dashed #cbd5e1;
      border-radius: 14px;
      color: #64748b;
    }

    .dark-mode .loading-state,
    .dark-mode .empty-state {
      background: #111827;
      border-color: #334155;
      color: #94a3b8;
    }

    .empty-state .material-symbols-outlined {
      font-size: 44px;
      margin-bottom: 10px;
      color: #94a3b8;
    }

    .tickets-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
      gap: 16px;
    }

    .ticket-card {
      display: flex;
      flex-direction: column;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-top: 4px solid #ea580c;
      border-radius: 12px;
      padding: 16px;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.04);
    }

    .dark-mode .ticket-card {
      background: #111827;
      border-color: #1f2937;
    }

    .ticket-card.stage-ready {
      border-top-color: #16a34a;
    }

    .ticket-card.stage-completed {
      border-top-color: #64748b;
      opacity: 0.88;
    }

    .ticket-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 10px;
    }

    .ticket-id-group {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
    }

    .order-number {
      font-size: 1.05rem;
      font-weight: 700;
    }

    .pickup-badge {
      font-size: 0.75rem;
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 6px;
      background: #eff6ff;
      color: #1d4ed8;
    }

    .stage-pill {
      font-size: 0.75rem;
      font-weight: 700;
      padding: 4px 10px;
      border-radius: 999px;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }

    .pill-tocook {
      background: #ffedd5;
      color: #c2410c;
    }

    .pill-ready {
      background: #dcfce7;
      color: #15803d;
    }

    .pill-completed {
      background: #e2e8f0;
      color: #475569;
    }

    .ticket-meta {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 12px;
      font-size: 0.8rem;
      color: #64748b;
    }

    .dark-mode .ticket-meta {
      color: #94a3b8;
    }

    .meta-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .meta-chip .material-symbols-outlined {
      font-size: 15px;
    }

    .ticket-notes {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      padding: 8px 10px;
      margin-bottom: 12px;
      border-radius: 8px;
      background: #fefce8;
      border: 1px solid #fef08a;
      color: #854d0e;
      font-size: 0.825rem;
    }

    .dark-mode .ticket-notes {
      background: rgba(234, 179, 8, 0.12);
      border-color: rgba(234, 179, 8, 0.35);
      color: #fde047;
    }

    .ticket-notes .material-symbols-outlined {
      font-size: 17px;
      flex-shrink: 0;
    }

    .ticket-items {
      list-style: none;
      padding: 0;
      margin: 0 0 14px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      flex: 1;
    }

    .ticket-items li {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 8px 10px;
      border-radius: 8px;
      background: #f8fafc;
      font-size: 0.9rem;
    }

    .dark-mode .ticket-items li {
      background: #1e293b;
    }

    .qty-badge {
      font-weight: 700;
      color: #2563eb;
      min-width: 28px;
    }

    .dark-mode .qty-badge {
      color: #60a5fa;
    }

    .item-title {
      font-weight: 500;
    }

    .ticket-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding-top: 10px;
      border-top: 1px solid #e2e8f0;
    }

    .dark-mode .ticket-actions {
      border-top-color: #1f2937;
    }

    .btn-action {
      flex: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      padding: 8px 12px;
      border: none;
      border-radius: 8px;
      font-size: 0.825rem;
      font-weight: 600;
      cursor: pointer;
      transition: opacity 0.15s;
    }

    .btn-action:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }

    .btn-action .material-symbols-outlined {
      font-size: 17px;
    }

    .btn-ready {
      background: #16a34a;
      color: #ffffff;
    }

    .btn-complete {
      background: #2563eb;
      color: #ffffff;
    }

    .btn-reopen {
      background: #e2e8f0;
      color: #334155;
    }

    .dark-mode .btn-reopen {
      background: #334155;
      color: #f1f5f9;
    }

    .spin {
      animation: spin 1s linear infinite;
    }

    @keyframes spin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
  `]
})
export class StoreKitchenComponent implements OnInit, OnDestroy {
  tickets: KitchenTicket[] = [];
  counts: KitchenCounts = { all: 0, toCook: 0, ready: 0, completed: 0 };
  activeStage: 'All' | 'ToCook' | 'Ready' | 'Completed' = 'ToCook';
  searchTerm = '';
  loading = false;
  updatingId: string | null = null;
  isDark = false;
  canEdit = false;

  private refreshHandle: any = null;

  headerButtons: PageHeaderButton[] = [
    {
      text: 'Refresh',
      icon: 'refresh',
      action: () => this.loadTickets()
    }
  ];

  constructor(
    private api: ApiService,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    this.canEdit = canEditSubRole('Store.Kitchen');
    this.loadTickets();
    this.refreshHandle = setInterval(() => this.loadTickets(true), 15000);
  }

  ngOnDestroy(): void {
    if (this.refreshHandle) {
      clearInterval(this.refreshHandle);
      this.refreshHandle = null;
    }
  }

  setStage(stage: 'All' | 'ToCook' | 'Ready' | 'Completed'): void {
    this.activeStage = stage;
    this.loadTickets();
  }

  get filteredTickets(): KitchenTicket[] {
    const q = this.searchTerm.trim().toLowerCase();
    if (!q) return this.tickets;
    return this.tickets.filter(t =>
      (t.orderNumber || '').toLowerCase().includes(q) ||
      (t.pickupCode || '').toLowerCase().includes(q) ||
      (t.customerName || '').toLowerCase().includes(q) ||
      (t.customerOrderNotes || '').toLowerCase().includes(q) ||
      (t.items || []).some(i => (i.productTitle || '').toLowerCase().includes(q))
    );
  }

  loadTickets(silent = false): void {
    if (!silent) {
      this.loading = true;
    }
    const stageParam = this.activeStage === 'All' ? '' : `?stage=${encodeURIComponent(this.activeStage)}`;
    this.api.get<any>(`StoreOrdersApi/kitchen${stageParam}`).subscribe({
      next: (res) => {
        const d = res?.data ?? res;
        this.tickets = d?.items || [];
        this.counts = d?.counts || { all: this.tickets.length, toCook: 0, ready: 0, completed: 0 };
        this.loading = false;
      },
      error: (err) => {
        this.loading = false;
        if (!silent) {
          this.toast.error(err?.error?.message || 'Failed to load kitchen tickets.');
        }
      }
    });
  }

  updateStage(ticket: KitchenTicket, stage: 'ToCook' | 'Ready' | 'Completed'): void {
    if (!this.canEdit) return;
    this.updatingId = ticket.id;
    this.api.patch<any>(`StoreOrdersApi/kitchen/${ticket.id}/stage`, { stage }).subscribe({
      next: () => {
        this.updatingId = null;
        this.toast.success(`Order #${ticket.orderNumber} moved to ${this.formatStageLabel(stage)}.`);
        this.loadTickets(true);
      },
      error: (err) => {
        this.updatingId = null;
        this.toast.error(err?.error?.message || 'Failed to update kitchen stage.');
      }
    });
  }

  formatStageLabel(stage: string): string {
    if (stage === 'ToCook') return 'To Cook';
    if (stage === 'Ready') return 'Kitchen Done';
    return stage;
  }

  formatElapsed(createdAtUtc: string): string {
    const created = new Date(createdAtUtc).getTime();
    if (isNaN(created)) return '';
    const diffMins = Math.max(0, Math.floor((Date.now() - created) / 60000));
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const hours = Math.floor(diffMins / 60);
    const mins = diffMins % 60;
    return `${hours}h ${mins}m ago`;
  }
}
