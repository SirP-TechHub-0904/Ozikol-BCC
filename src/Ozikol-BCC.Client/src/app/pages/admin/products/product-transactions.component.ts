import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api.service';
import { TermPipe } from '../../../core/pipes/term.pipe';
import { PageHeaderComponent, PageHeaderButton } from '../../../shared/components/page-header/page-header.component';

/**
 * Store Transactions & Refunds Financial History (/store/console/transactions).
 * Backed directly by StoreOrdersApi/transactions so every Storefront & Counter POS order
 * appears with full Item Cost, Delivery Cost, Discount Offered, Tax, Total, Refunded, and Net Collected,
 * plus date range filtering, pagination, CSV export, and a lower-end Financial Summary bar.
 */
@Component({
  selector: 'app-product-transactions',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, TermPipe, PageHeaderComponent],
  template: `
    <div class="transactions-page">
      <app-page-header
        eyebrow="STORE · FINANCIAL ACCOUNTING"
        icon="account_balance_wallet"
        title="Transactions & Refunds History"
        subtitle="Complete financial history for every Storefront & Counter POS order — item cost, delivery fees, discounts, refunds, and net collected."
        [buttons]="headerButtons"
      ></app-page-header>

      <!-- Date Range & Filters Bar -->
      <div class="toolbar-card">
        <div class="date-row">
          <div class="preset-group" role="group" aria-label="Date range presets">
            <button type="button" class="preset-btn" [class.active]="activePreset === 'today'" (click)="applyPreset('today')">Today</button>
            <button type="button" class="preset-btn" [class.active]="activePreset === '7d'" (click)="applyPreset('7d')">7D</button>
            <button type="button" class="preset-btn" [class.active]="activePreset === '30d'" (click)="applyPreset('30d')">30D</button>
            <button type="button" class="preset-btn" [class.active]="activePreset === '90d'" (click)="applyPreset('90d')">90D</button>
            <button type="button" class="preset-btn" [class.active]="activePreset === 'all'" (click)="applyPreset('all')">All Time</button>
          </div>

          <div class="date-inputs">
            <span class="date-lbl">From</span>
            <input type="date" [(ngModel)]="startDate" (change)="onCustomDateChange()" class="date-input" />
            <span class="date-lbl">to</span>
            <input type="date" [(ngModel)]="endDate" (change)="onCustomDateChange()" class="date-input" />
          </div>
        </div>

        <div class="filter-row">
          <div class="search-box">
            <span class="material-symbols-outlined search-icon">search</span>
            <input
              type="text"
              [(ngModel)]="searchQuery"
              (keyup.enter)="onFilterChange()"
              placeholder="Search Order #, Customer, Coupon, or Payment Ref..."
              class="search-input"
            />
            <button *ngIf="searchQuery" type="button" class="clear-btn" (click)="searchQuery = ''; onFilterChange()">✕</button>
          </div>

          <select [(ngModel)]="paymentStatusFilter" (change)="onFilterChange()" class="select-ctrl">
            <option value="">All Statuses</option>
            <option value="Paid">Paid</option>
            <option value="Pending">Pending Payment</option>
            <option value="Refunded">Refunded</option>
            <option value="Cancelled">Cancelled</option>
          </select>

          <select [(ngModel)]="channelFilter" (change)="onFilterChange()" class="select-ctrl">
            <option value="">All Channels</option>
            <option value="Online">Online Storefront</option>
            <option value="CounterPOS">Counter POS</option>
          </select>

          <button type="button" class="btn-outline" (click)="resetFilters()">
            <span class="material-symbols-outlined">restart_alt</span> Reset
          </button>
        </div>
      </div>

      <!-- Transactions Data Table -->
      <div class="table-container">
        <div *ngIf="isLoading" class="loading-state">
          <div class="spinner"></div>
          <span>Loading transaction history...</span>
        </div>

        <div class="table-scroll-wrap" *ngIf="!isLoading">
          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 48px;">S/N</th>
                <th>Date &amp; Time</th>
                <th>Order / Txn #</th>
                <th>{{ 'customer' | term }}</th>
                <th>Channel / Payment</th>
                <th class="text-right">Item Cost</th>
                <th class="text-right">Delivery</th>
                <th class="text-right">Discount</th>
                <th class="text-right">Tax</th>
                <th class="text-right">Total</th>
                <th class="text-right">Refunded</th>
                <th class="text-right">Net Collected</th>
                <th class="text-center">Status</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let tx of transactions; let i = index">
                <td class="muted-sm">{{ (page - 1) * pageSize + i + 1 }}</td>
                <td class="date-cell">{{ tx.createdAtUtc | date:'dd MMM, HH:mm' }}</td>
                <td>
                  <a [routerLink]="['/store/console/orders/details', tx.id]" class="ord-link">{{ tx.orderNumber }}</a>
                  <div class="sub-line">{{ tx.itemCount }} {{ tx.itemCount === 1 ? 'item' : 'items' }}<span *ngIf="tx.pickupCode"> · #{{ tx.pickupCode }}</span></div>
                </td>
                <td>
                  <a [routerLink]="['/store/console/customers']" [queryParams]="{ search: tx.customerEmail || tx.customerName }" class="cust-link">
                    <strong>{{ tx.customerName }}</strong>
                  </a>
                  <div *ngIf="tx.customerEmail" class="sub-line">{{ tx.customerEmail }}</div>
                </td>
                <td>
                  <span class="chan-badge" [class.pos]="tx.orderChannel === 'CounterPOS'">
                    {{ tx.orderChannel === 'CounterPOS' ? 'Counter POS' : 'Online' }}
                  </span>
                  <div class="sub-line">{{ tx.paymentProvider || 'Manual' }} · {{ formatFulfillment(tx.fulfillmentType) }}</div>
                </td>
                <td class="text-right">{{ currencySymbol }}{{ tx.itemCost | number:'1.2-2' }}</td>
                <td class="text-right">{{ currencySymbol }}{{ tx.deliveryCost | number:'1.2-2' }}</td>
                <td class="text-right">
                  <span *ngIf="tx.discountAmount > 0" class="disc-val">-{{ currencySymbol }}{{ tx.discountAmount | number:'1.2-2' }}</span>
                  <span *ngIf="!tx.discountAmount" class="muted-sm">{{ currencySymbol }}0.00</span>
                  <div *ngIf="tx.couponCode" class="coupon-tag">{{ tx.couponCode }}</div>
                </td>
                <td class="text-right muted-sm">{{ currencySymbol }}{{ tx.taxAmount | number:'1.2-2' }}</td>
                <td class="text-right"><strong>{{ currencySymbol }}{{ tx.totalAmount | number:'1.2-2' }}</strong></td>
                <td class="text-right">
                  <span *ngIf="tx.refundedAmount > 0" class="refund-val">-{{ currencySymbol }}{{ tx.refundedAmount | number:'1.2-2' }}</span>
                  <span *ngIf="!tx.refundedAmount" class="muted-sm">{{ currencySymbol }}0.00</span>
                </td>
                <td class="text-right">
                  <strong [class.net-val]="tx.netCollected > 0" [class.muted-sm]="tx.netCollected <= 0">
                    {{ currencySymbol }}{{ tx.netCollected | number:'1.2-2' }}
                  </strong>
                </td>
                <td class="text-center">
                  <span class="status-pill" [attr.data-status]="tx.displayStatus">{{ tx.displayStatus }}</span>
                </td>
              </tr>

              <tr *ngIf="transactions.length === 0">
                <td colspan="13" class="empty-state">
                  <span class="material-symbols-outlined empty-icon">receipt_long</span>
                  <p>No transactions match the selected date range and filters.</p>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Canonical Pagination Footer -->
        <div class="pagination-bar" *ngIf="!isLoading">
          <div class="pg-left">
            <span>Show</span>
            <select [(ngModel)]="pageSize" (change)="onPageSizeChange()" class="pg-select">
              <option [ngValue]="10">10</option>
              <option [ngValue]="15">15</option>
              <option [ngValue]="25">25</option>
              <option [ngValue]="50">50</option>
              <option [ngValue]="100">100</option>
            </select>
            <span>entries per page</span>
            <span class="pg-range" *ngIf="totalCount > 0">
              · Showing {{ (page - 1) * pageSize + 1 }}–{{ Math.min(page * pageSize, totalCount) }} of {{ totalCount }} transactions
            </span>
          </div>
          <div class="pg-btns" *ngIf="totalPages > 1">
            <button type="button" class="pg-btn" [disabled]="page <= 1" (click)="setPage(page - 1)">
              <span class="material-symbols-outlined">chevron_left</span>
            </button>
            <ng-container *ngFor="let p of visiblePages">
              <span *ngIf="p === '...'" class="pg-dots">...</span>
              <button *ngIf="p !== '...'" type="button" class="pg-btn" [class.active]="p === page" (click)="setPage(p)">{{ p }}</button>
            </ng-container>
            <button type="button" class="pg-btn" [disabled]="page >= totalPages" (click)="setPage(page + 1)">
              <span class="material-symbols-outlined">chevron_right</span>
            </button>
          </div>
        </div>
      </div>

      <!-- LOWER-END FINANCIAL SUMMARY BAR (Totals for Selected Date Range & Filters) -->
      <div class="summary-footer">
        <div class="sf-cell">
          <span class="sf-lbl">Transactions</span>
          <span class="sf-val">{{ summary.transactionCount }}</span>
        </div>
        <div class="sf-cell">
          <span class="sf-lbl">Total Item Cost</span>
          <span class="sf-val">{{ currencySymbol }}{{ summary.totalItemCost | number:'1.2-2' }}</span>
        </div>
        <div class="sf-cell">
          <span class="sf-lbl">Delivery Fees</span>
          <span class="sf-val">{{ currencySymbol }}{{ summary.totalDeliveryFees | number:'1.2-2' }}</span>
        </div>
        <div class="sf-cell">
          <span class="sf-lbl">Discounts Offered</span>
          <span class="sf-val amber">-{{ currencySymbol }}{{ summary.totalDiscounts | number:'1.2-2' }}</span>
        </div>
        <div class="sf-cell">
          <span class="sf-lbl">Total Tax</span>
          <span class="sf-val">{{ currencySymbol }}{{ summary.totalTax | number:'1.2-2' }}</span>
        </div>
        <div class="sf-cell">
          <span class="sf-lbl">Gross Billed</span>
          <span class="sf-val">{{ currencySymbol }}{{ summary.grossBilled | number:'1.2-2' }}</span>
        </div>
        <div class="sf-cell">
          <span class="sf-lbl">Total Refunded</span>
          <span class="sf-val red">-{{ currencySymbol }}{{ summary.totalRefunded | number:'1.2-2' }}</span>
        </div>
        <div class="sf-cell highlight">
          <span class="sf-lbl">Net Collected</span>
          <span class="sf-val green">{{ currencySymbol }}{{ summary.netCollected | number:'1.2-2' }}</span>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .transactions-page { display: flex; flex-direction: column; gap: 16px; width: 100%; padding: 0 4px 40px; box-sizing: border-box; }

    .toolbar-card {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 13px; padding: 14px 16px;
      display: flex; flex-direction: column; gap: 12px;
    }
    .date-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .preset-group { display: inline-flex; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; background: #fff; }
    .preset-btn {
      padding: 6px 12px; border: none; border-right: 1px solid #e2e8f0; background: transparent;
      font-size: 12.5px; font-weight: 700; color: #475569; cursor: pointer;
    }
    .preset-btn:last-child { border-right: none; }
    .preset-btn.active { background: #0050e5; color: #ffffff; }
    .date-inputs { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border: 1px solid #cbd5e1; border-radius: 8px; background: #f8fafc; flex-wrap: wrap; }
    .date-lbl { font-size: 12px; color: #64748b; font-weight: 600; }
    .date-input { border: none; background: transparent; font-size: 12.5px; font-weight: 700; color: #0f172a; font-family: monospace; outline: none; }

    .filter-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .search-box { position: relative; flex: 1; min-width: 240px; display: flex; align-items: center; }
    .search-icon { position: absolute; left: 11px; color: #94a3b8; font-size: 18px; pointer-events: none; }
    .search-input { width: 100%; padding: 8px 30px 8px 34px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; outline: none; }
    .search-input:focus { border-color: #0050e5; }
    .clear-btn { position: absolute; right: 8px; background: none; border: none; color: #94a3b8; cursor: pointer; }
    .select-ctrl { padding: 8px 11px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; background: #fff; color: #0f172a; }
    .btn-outline { display: inline-flex; align-items: center; gap: 5px; padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; font-size: 12.5px; font-weight: 700; color: #334155; cursor: pointer; }
    .btn-outline:hover { border-color: #0050e5; color: #0050e5; }
    .btn-outline .material-symbols-outlined { font-size: 16px; }

    .table-container { background: #ffffff; border-radius: 13px; border: 1px solid #e2e8f0; overflow: hidden; }
    .table-scroll-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; width: 100%; }
    .data-table { width: 100%; border-collapse: collapse; text-align: left; min-width: 1020px; font-size: 12.5px; }
    .data-table th {
      background: #f8fafc; padding: 11px 12px; font-size: 11px; font-weight: 800; color: #64748b;
      text-transform: uppercase; letter-spacing: 0.04em; border-bottom: 1px solid #e2e8f0; white-space: nowrap;
    }
    .data-table td { padding: 11px 12px; border-bottom: 1px solid #f1f5f9; color: #0f172a; vertical-align: middle; }
    .text-right { text-align: right !important; }
    .text-center { text-align: center !important; }
    .muted-sm { color: #64748b; font-size: 12px; }
    .date-cell { white-space: nowrap; color: #475569; font-size: 12px; }
    .sub-line { font-size: 11px; color: #64748b; margin-top: 2px; }
    .ord-link { color: #0050e5; font-weight: 800; text-decoration: none; white-space: nowrap; }
    .ord-link:hover { text-decoration: underline; }
    .cust-link { color: inherit; text-decoration: none; }
    .cust-link:hover strong { color: #0050e5; text-decoration: underline; }

    .chan-badge { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; background: rgba(0,80,229,0.1); color: #0050e5; }
    .chan-badge.pos { background: #f1f5f9; color: #334155; }
    .disc-val { color: #b45309; font-weight: 700; }
    .coupon-tag { display: inline-block; margin-top: 2px; padding: 1px 6px; border-radius: 4px; background: #fef3c7; color: #92400e; font-size: 10.5px; font-weight: 800; }
    .refund-val { color: #dc2626; font-weight: 700; }
    .net-val { color: #15803d; font-weight: 800; }

    .status-pill { display: inline-block; padding: 3px 9px; border-radius: 999px; font-size: 11px; font-weight: 800; background: #f1f5f9; color: #475569; white-space: nowrap; }
    .status-pill[data-status="Paid"] { background: #dcfce7; color: #15803d; }
    .status-pill[data-status="Pending"] { background: #fef3c7; color: #b45309; }
    .status-pill[data-status="Refunded"], .status-pill[data-status="Partial Refund"], .status-pill[data-status="Cancelled"] { background: #fee2e2; color: #b91c1c; }

    .pagination-bar {
      display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;
      padding: 12px 16px; border-top: 1px solid #e2e8f0; background: #f8fafc; font-size: 12.5px; color: #475569;
    }
    .pg-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .pg-select { padding: 5px 8px; border: 1px solid #cbd5e1; border-radius: 7px; background: #fff; font-weight: 700; font-size: 12.5px; }
    .pg-range { color: #64748b; }
    .pg-btns { display: flex; align-items: center; gap: 5px; }
    .pg-btn {
      min-width: 32px; height: 32px; padding: 0 8px; border: 1px solid #cbd5e1; background: #fff;
      border-radius: 7px; font-weight: 700; font-size: 12.5px; color: #334155; cursor: pointer;
      display: inline-flex; align-items: center; justify-content: center;
    }
    .pg-btn.active { background: #0050e5; border-color: #0050e5; color: #fff; }
    .pg-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .pg-dots { color: #94a3b8; padding: 0 4px; }

    /* Lower-End Financial Summary Bar */
    .summary-footer {
      display: grid; grid-template-columns: repeat(8, minmax(0, 1fr)); gap: 12px;
      background: #0f172a; color: #ffffff; border-radius: 13px; padding: 16px 18px;
      box-shadow: 0 6px 20px rgba(15, 23, 42, 0.14);
    }
    @media (max-width: 1180px) { .summary-footer { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
    @media (max-width: 600px) { .summary-footer { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .sf-cell { display: flex; flex-direction: column; gap: 4px; }
    .sf-lbl { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #94a3b8; }
    .sf-val { font-size: 16px; font-weight: 800; color: #ffffff; }
    .sf-val.green { color: #4ade80; }
    .sf-val.red { color: #f87171; }
    .sf-val.amber { color: #fbbf24; }

    .empty-state { text-align: center; padding: 42px 16px; color: #64748b; }
    .empty-icon { font-size: 40px; color: #94a3b8; margin-bottom: 6px; }
    .loading-state { text-align: center; padding: 42px; color: #64748b; }
    .spinner { width: 30px; height: 30px; border: 3px solid #e2e8f0; border-top-color: #0050e5; border-radius: 50%; animation: spin 0.8s linear infinite; margin: 0 auto 10px; }
    @keyframes spin { to { transform: rotate(360deg); } }

    @media (max-width: 640px) {
      .toolbar-card { padding: 12px; gap: 10px; }
      .date-row { flex-direction: column; align-items: stretch; gap: 8px; }
      .preset-group { width: 100%; display: grid; grid-template-columns: repeat(5, 1fr); }
      .preset-btn { padding: 8px 3px; font-size: 11px; text-align: center; }
      .date-inputs { width: 100%; justify-content: space-between; box-sizing: border-box; }
      .date-input { min-width: 0; max-width: 125px; font-size: 12px; }
      .filter-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
      .search-box { grid-column: 1 / -1; min-width: 0; width: 100%; }
      .select-ctrl { min-width: 0; width: 100%; box-sizing: border-box; }
      .filter-row .btn-outline { grid-column: 1 / -1; justify-content: center; width: 100%; }
      .pagination-bar { justify-content: center; text-align: center; padding: 12px; }
      .pg-left { justify-content: center; }
      .summary-footer { padding: 14px; gap: 10px; }
      .sf-val { font-size: 14.5px; }
    }
  `]
})
export class ProductTransactionsComponent implements OnInit {
  transactions: any[] = [];
  totalCount = 0;
  page = 1;
  pageSize = 15;
  isLoading = true;
  currencyCode = '';
  currencySymbol = '';
  Math = Math;

  activePreset: 'today' | '7d' | '30d' | '90d' | 'all' | 'custom' = '30d';
  startDate = '';
  endDate = '';
  searchQuery = '';
  paymentStatusFilter = '';
  channelFilter = '';

  summary = {
    transactionCount: 0,
    totalItemCost: 0,
    totalDeliveryFees: 0,
    totalDiscounts: 0,
    totalTax: 0,
    grossBilled: 0,
    totalRefunded: 0,
    netCollected: 0
  };

  headerButtons: PageHeaderButton[] = [
    {
      text: 'Export CSV',
      icon: 'download',
      action: () => this.exportCsv()
    },
    {
      text: 'Orders & POS',
      icon: 'point_of_sale',
      routerLink: '/store/console/orders'
    },
    {
      text: 'Store Dashboard',
      icon: 'space_dashboard',
      routerLink: '/store/console'
    }
  ];

  constructor(private api: ApiService) {}

  ngOnInit(): void {
    this.applyPreset('30d');
  }

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.totalCount / this.pageSize));
  }

  get visiblePages(): Array<number | '...'> {
    const total = this.totalPages;
    const cur = this.page;
    if (total <= 7) return Array.from({ length: total }, (_, idx) => idx + 1);
    const pages: Array<number | '...'> = [1];
    if (cur > 3) pages.push('...');
    for (let p = Math.max(2, cur - 1); p <= Math.min(total - 1, cur + 1); p++) pages.push(p);
    if (cur < total - 2) pages.push('...');
    pages.push(total);
    return pages;
  }

  applyPreset(preset: 'today' | '7d' | '30d' | '90d' | 'all'): void {
    this.activePreset = preset;
    if (preset === 'all') {
      this.startDate = '';
      this.endDate = '';
    } else {
      const now = new Date();
      const start = new Date(now);
      if (preset === '7d') start.setDate(now.getDate() - 6);
      else if (preset === '30d') start.setDate(now.getDate() - 29);
      else if (preset === '90d') start.setDate(now.getDate() - 89);
      this.startDate = this.toDateStr(start);
      this.endDate = this.toDateStr(now);
    }
    this.page = 1;
    this.loadTransactions();
  }

  onCustomDateChange(): void {
    if (this.startDate && this.endDate && this.endDate < this.startDate) {
      this.endDate = this.startDate;
    }
    this.activePreset = (!this.startDate && !this.endDate) ? 'all' : 'custom';
    this.page = 1;
    this.loadTransactions();
  }

  onFilterChange(): void {
    this.page = 1;
    this.loadTransactions();
  }

  onPageSizeChange(): void {
    this.page = 1;
    this.loadTransactions();
  }

  setPage(p: number): void {
    if (p < 1 || p > this.totalPages || p === this.page) return;
    this.page = p;
    this.loadTransactions();
  }

  resetFilters(): void {
    this.searchQuery = '';
    this.paymentStatusFilter = '';
    this.channelFilter = '';
    this.applyPreset('30d');
  }

  loadTransactions(): void {
    this.isLoading = true;
    const params: string[] = [`page=${this.page}`, `pageSize=${this.pageSize}`];
    if (this.startDate) params.push(`startDate=${encodeURIComponent(this.startDate)}`);
    if (this.endDate) params.push(`endDate=${encodeURIComponent(this.endDate)}`);
    if (this.searchQuery.trim()) params.push(`search=${encodeURIComponent(this.searchQuery.trim())}`);
    if (this.paymentStatusFilter) params.push(`paymentStatus=${encodeURIComponent(this.paymentStatusFilter)}`);
    if (this.channelFilter) params.push(`channel=${encodeURIComponent(this.channelFilter)}`);

    this.api.get<any>(`StoreOrdersApi/transactions?${params.join('&')}`).subscribe({
      next: (res) => {
        this.isLoading = false;
        const d = res?.data;
        this.transactions = d?.items || [];
        this.totalCount = d?.totalCount || 0;
        this.currencyCode = d?.currencyCode || '';
        this.currencySymbol = d?.currencySymbol || '';
        this.summary = { ...this.summary, ...(d?.summary || {}) };
      },
      error: () => {
        this.isLoading = false;
      }
    });
  }

  formatFulfillment(type: string): string {
    switch (type) {
      case 'LocalDelivery': return 'Delivery';
      case 'ThirdPartyCourier': return 'Courier';
      default: return 'Pickup';
    }
  }

  exportCsv(): void {
    if (this.transactions.length === 0) return;
    const headers = ['Order #', 'Date', 'Customer', 'Email', 'Channel', 'Payment', 'Item Cost', 'Delivery', 'Discount', 'Coupon', 'Tax', 'Total', 'Refunded', 'Net Collected', 'Status'];
    const rows = this.transactions.map(t => [
      t.orderNumber,
      t.createdAtUtc,
      t.customerName,
      t.customerEmail || '',
      t.orderChannel,
      t.paymentProvider || '',
      t.itemCost,
      t.deliveryCost,
      t.discountAmount,
      t.couponCode || '',
      t.taxAmount,
      t.totalAmount,
      t.refundedAmount,
      t.netCollected,
      t.displayStatus
    ].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));

    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `store-transactions-${this.startDate || 'all'}-to-${this.endDate || 'now'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  private toDateStr(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
}
