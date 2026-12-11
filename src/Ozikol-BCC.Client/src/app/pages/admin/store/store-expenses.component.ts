import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { canEditSubRole } from '../../../core/utils/user-role.utils';
import { PageHeaderComponent, PageHeaderButton } from '../../../shared/components/page-header/page-header.component';
import { DataPaginationComponent } from '../../../shared/components/data-pagination.component';

@Component({
  selector: 'app-store-expenses',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, PageHeaderComponent, DataPaginationComponent],
  template: `
    <div class="store-page">
      <app-page-header
        eyebrow="STORE"
        icon="payments"
        title="Expenses & Recurring Bills"
        subtitle="Track operating bills, recurring schedules, cash/bank outflows, and net profit."
        [buttons]="headerButtons"
      ></app-page-header>

      <!-- 1. Date Range Bar (Same as Inventory: Default This Week) -->
      <div class="date-bar">
        <div class="preset-group">
          <button type="button" class="preset-btn" [class.active]="rangePreset === 'week'" (click)="setPreset('week')">This Week</button>
          <button type="button" class="preset-btn" [class.active]="rangePreset === 'today'" (click)="setPreset('today')">Today</button>
          <button type="button" class="preset-btn" [class.active]="rangePreset === 'month'" (click)="setPreset('month')">This Month</button>
          <button type="button" class="preset-btn" [class.active]="rangePreset === 'year'" (click)="setPreset('year')">This Year</button>
          <button type="button" class="preset-btn" [class.active]="rangePreset === 'custom'" (click)="rangePreset = 'custom'">Custom Range</button>
        </div>
        <div class="custom-dates" *ngIf="rangePreset === 'custom'">
          <label>From <input type="date" [(ngModel)]="customStart" /></label>
          <label>To <input type="date" [(ngModel)]="customEnd" /></label>
          <button type="button" class="btn-sm" (click)="applyCustomRange()">Apply</button>
        </div>
        <div class="window-label" *ngIf="startDate && endDate">
          Showing: <strong>{{ startDate | date:'mediumDate' }}</strong> &ndash; <strong>{{ endDate | date:'mediumDate' }}</strong>
        </div>
      </div>

      <!-- 2. Clickable Summary KPI Cards -->
      <div class="kpi-grid" *ngIf="pnl">
        <button type="button" class="kpi-card total" [class.selected]="paidFromFilter === ''" (click)="selectPaidFilter('')">
          <span class="kpi-label">Operating Expenses</span>
          <strong class="kpi-val">{{ currencySymbol }}{{ pnl.operatingExpenses | number:'1.2-2' }}</strong>
        </button>
        <button type="button" class="kpi-card cash" [class.selected]="paidFromFilter === 'CashDrawer'" (click)="selectPaidFilter('CashDrawer')">
          <span class="kpi-label">Paid from Cash Drawer</span>
          <strong class="kpi-val">{{ currencySymbol }}{{ expenseBreakdown?.cashSpent ?? 0 | number:'1.2-2' }}</strong>
        </button>
        <button type="button" class="kpi-card bank" [class.selected]="paidFromFilter === 'Bank'" (click)="selectPaidFilter('Bank')">
          <span class="kpi-label">Paid from Business Bank</span>
          <strong class="kpi-val">{{ currencySymbol }}{{ expenseBreakdown?.bankSpent ?? 0 | number:'1.2-2' }}</strong>
        </button>
        <button type="button" class="kpi-card net" (click)="selectPaidFilter('')">
          <span class="kpi-label">Net Profit (After COGS &amp; Expenses)</span>
          <strong class="kpi-val" [class.neg]="pnl.netProfit < 0">{{ currencySymbol }}{{ pnl.netProfit | number:'1.2-2' }}</strong>
        </button>
      </div>

      <!-- Manage Expense Categories Panel -->
      <div class="card cat-panel" *ngIf="showCategoryPanel">
        <div class="cat-panel-head">
          <h3>Expense Categories</h3>
          <div class="cat-add-row" *ngIf="canEdit">
            <input type="text" [(ngModel)]="newCatName" (keyup.enter)="createCategory()" placeholder="New category (e.g. Electricity, Rent, Staff)..." class="cat-input" />
            <button type="button" class="btn-primary" (click)="createCategory()">+ Add Category</button>
          </div>
        </div>
        <div class="cat-chips">
          <span class="cat-chip" *ngFor="let c of categories">{{ c.name }}</span>
          <span class="muted" *ngIf="categories.length === 0">No expense categories yet. Add one above.</span>
        </div>
      </div>

      <!-- Due Recurring Bills Alert -->
      <div class="alert-card" *ngIf="dueRecurring.length > 0">
        <strong>Due Recurring Bills ({{ dueRecurring.length }})</strong>
        <div class="due-list">
          <div class="due-row" *ngFor="let d of dueRecurring">
            <span>{{ d.title }} ({{ d.categoryName }}) &mdash; <strong>{{ currencySymbol }}{{ d.amount | number:'1.2-2' }}</strong> from {{ formatPaidFrom(d.paidFrom) }}</span>
            <button *ngIf="canEdit" type="button" class="btn-sm" (click)="postRecurring(d.id)">Post Bill Now</button>
          </div>
        </div>
      </div>

      <!-- 3. Expense History Table with Sort, Filters & Standard Pagination -->
      <div class="card">
        <div class="card-toolbar">
          <input type="text" [(ngModel)]="searchTerm" (keyup.enter)="onFilterChange()" placeholder="Search title, category, vendor, or note..." class="search-input" />
          <select [(ngModel)]="categoryFilter" (change)="onFilterChange()" class="select-input">
            <option value="">All Categories</option>
            <option *ngFor="let c of categories" [value]="c.id">{{ c.name }}</option>
          </select>
          <select [(ngModel)]="paidFromFilter" (change)="onFilterChange()" class="select-input">
            <option value="">All Payment Sources</option>
            <option value="CashDrawer">Cash Drawer</option>
            <option value="Bank">Business Bank</option>
            <option value="External">External / Owner Pocket</option>
          </select>
          <select [(ngModel)]="sortBy" (change)="onFilterChange()" class="select-input">
            <option value="date_desc">Sort: Date (Newest)</option>
            <option value="date_asc">Sort: Date (Oldest)</option>
            <option value="amount_desc">Sort: Amount (Highest)</option>
            <option value="amount_asc">Sort: Amount (Lowest)</option>
            <option value="title_asc">Sort: Title (A&ndash;Z)</option>
            <option value="title_desc">Sort: Title (Z&ndash;A)</option>
          </select>
          <button type="button" class="btn-primary" (click)="onFilterChange()">Filter</button>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th style="width:60px;">S/N</th>
                <th class="sortable" (click)="toggleSort('date_desc', 'date_asc')">
                  Date <span class="sort-ind">{{ getSortArrow('date_desc', 'date_asc') }}</span>
                </th>
                <th class="sortable" (click)="toggleSort('title_asc', 'title_desc')">
                  Title <span class="sort-ind">{{ getSortArrow('title_asc', 'title_desc') }}</span>
                </th>
                <th>Category</th>
                <th>Type</th>
                <th>Paid From</th>
                <th class="sortable" (click)="toggleSort('amount_desc', 'amount_asc')">
                  Amount <span class="sort-ind">{{ getSortArrow('amount_desc', 'amount_asc') }}</span>
                </th>
                <th>Vendor / Notes</th>
                <th>Recorded By</th>
                <th *ngIf="canEdit && allowExpenseDelete">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let e of expenses; let i = index">
                <td><strong>{{ (page - 1) * pageSize + i + 1 }}</strong></td>
                <td class="nowrap">{{ e.expenseDateUtc | date:'mediumDate' }}</td>
                <td><strong>{{ e.title }}</strong></td>
                <td><span class="cat-pill">{{ e.categoryName }}</span></td>
                <td>{{ e.expenseType }} <span *ngIf="e.expenseType === 'Recurring'">({{ e.recurrenceInterval }})</span></td>
                <td><span class="fund-pill">{{ formatPaidFrom(e.paidFrom) }}</span></td>
                <td><strong>{{ currencySymbol }}{{ e.amount | number:'1.2-2' }}</strong></td>
                <td>{{ e.vendorOrPayee || '-' }} <span class="muted" *ngIf="e.notes">&mdash; {{ e.notes }}</span></td>
                <td class="muted">{{ e.recordedBy || '-' }}</td>
                <td *ngIf="canEdit && allowExpenseDelete">
                  <button type="button" class="btn-danger-sm" (click)="deleteExpense(e.id)">Delete</button>
                </td>
              </tr>
              <tr *ngIf="expenses.length === 0">
                <td [attr.colspan]="(canEdit && allowExpenseDelete) ? 10 : 9" class="empty-cell">No expenses recorded in this date range.</td>
              </tr>
            </tbody>
          </table>
        </div>

        <app-data-pagination
          [page]="page"
          [pageSize]="pageSize"
          [totalCount]="totalCount"
          (pageChange)="onPageChange($event)"
          (pageSizeChange)="onPageSizeChange($event)">
        </app-data-pagination>

        <div class="summary-footer">
          <div class="sum-chip" *ngIf="totalCount > expenses.length">Page Subtotal ({{ expenses.length }}): <strong>{{ currencySymbol }}{{ pageSubtotal | number:'1.2-2' }}</strong></div>
          <div class="sum-chip">Total ({{ expenseBreakdown?.totalCount ?? 0 }} entries): <strong>{{ currencySymbol }}{{ expenseBreakdown?.totalAmount ?? 0 | number:'1.2-2' }}</strong></div>
          <div class="sum-chip">Cash Drawer: <strong>{{ currencySymbol }}{{ expenseBreakdown?.cashSpent ?? 0 | number:'1.2-2' }}</strong></div>
          <div class="sum-chip">Business Bank: <strong>{{ currencySymbol }}{{ expenseBreakdown?.bankSpent ?? 0 | number:'1.2-2' }}</strong></div>
          <div class="sum-chip" *ngIf="(expenseBreakdown?.externalSpent ?? 0) > 0">External / Owner: <strong>{{ currencySymbol }}{{ expenseBreakdown?.externalSpent ?? 0 | number:'1.2-2' }}</strong></div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .store-page { padding: 0; width: 100%; box-sizing: border-box; }
    .date-bar { display: flex; justify-content: space-between; align-items: center; gap: 0.85rem; flex-wrap: wrap; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 0.75rem 1rem; margin-bottom: 1.15rem; }
    .preset-group { display: flex; gap: 0.4rem; flex-wrap: wrap; }
    .preset-btn { padding: 0.4rem 0.85rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #f8fafc; color: #334155; font-weight: 600; font-size: 0.84rem; cursor: pointer; }
    .preset-btn.active { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
    .custom-dates { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; font-size: 0.84rem; }
    .custom-dates input { padding: 0.35rem 0.55rem; border: 1px solid #cbd5e1; border-radius: 6px; }
    .window-label { font-size: 0.85rem; color: #475569; }
    .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 1rem; margin-bottom: 1.15rem; }
    .kpi-card { text-align: left; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 1rem; cursor: pointer; transition: transform 0.12s ease, box-shadow 0.12s ease; }
    .kpi-card:hover { transform: translateY(-2px); box-shadow: 0 6px 16px rgba(15,23,42,0.08); }
    .kpi-card.selected { box-shadow: 0 0 0 2px #1d4ed8; }
    .kpi-card.total { border-left: 4px solid #0f172a; }
    .kpi-card.cash { border-left: 4px solid #16a34a; }
    .kpi-card.bank { border-left: 4px solid #2563eb; }
    .kpi-card.net { border-left: 4px solid #7c3aed; }
    .kpi-label { display: block; font-size: 0.8rem; color: #64748b; }
    .kpi-val { display: block; font-size: 1.45rem; margin-top: 0.25rem; color: #0f172a; }
    .kpi-val.neg { color: #b91c1c; }
    .alert-card { background: #fffbeb; border: 1px solid #fde68a; border-radius: 12px; padding: 1rem; margin-bottom: 1.15rem; }
    .due-list { display: flex; flex-direction: column; gap: 0.5rem; margin-top: 0.5rem; }
    .due-row { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 1rem; margin-bottom: 1.15rem; }
    .cat-panel-head { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; margin-bottom: 0.75rem; }
    .cat-panel-head h3 { margin: 0; font-size: 1rem; }
    .cat-add-row { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    .cat-input { padding: 0.45rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 8px; min-width: 260px; }
    .cat-chips { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    .cat-chip { background: #f1f5f9; border: 1px solid #cbd5e1; padding: 0.3rem 0.75rem; border-radius: 999px; font-size: 0.82rem; font-weight: 600; }
    .card-toolbar { display: flex; align-items: center; gap: 0.75rem; margin-bottom: 1rem; flex-wrap: wrap; }
    .search-input, .select-input { padding: 0.5rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 8px; min-width: 190px; }
    .search-input { flex: 1; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
    th, td { text-align: left; padding: 0.65rem 0.75rem; border-bottom: 1px solid #e2e8f0; }
    th { background: #f8fafc; color: #475569; font-weight: 600; white-space: nowrap; }
    th.sortable { cursor: pointer; user-select: none; }
    th.sortable:hover { color: #1d4ed8; }
    .sort-ind { font-size: 0.75rem; margin-left: 0.2rem; color: #1d4ed8; }
    .nowrap { white-space: nowrap; }
    .cat-pill { background: #f3e8ff; color: #6b21a8; padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.76rem; font-weight: 600; white-space: nowrap; }
    .fund-pill { background: #eff6ff; color: #1e40af; padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.76rem; font-weight: 600; white-space: nowrap; }
    .muted { color: #64748b; }
    .empty-cell { text-align: center; padding: 2rem; color: #64748b; }
    .btn-primary { background: #1d4ed8; color: #fff; border: none; padding: 0.5rem 1rem; border-radius: 8px; cursor: pointer; font-weight: 600; }
    .btn-sm { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; padding: 0.3rem 0.65rem; border-radius: 6px; cursor: pointer; font-weight: 600; }
    .btn-danger-sm { background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; padding: 0.3rem 0.65rem; border-radius: 6px; cursor: pointer; font-weight: 600; }
    .summary-footer { display: flex; justify-content: flex-end; align-items: center; gap: 1rem; flex-wrap: wrap; margin-top: 0.85rem; padding: 0.75rem 1rem; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; font-size: 0.86rem; color: #334155; }
    .sum-chip strong { color: #0f172a; font-size: 0.95rem; }
  `]
})
export class StoreExpensesComponent implements OnInit {
  rangePreset: 'week' | 'today' | 'month' | 'year' | 'custom' = 'week';
  customStart = '';
  customEnd = '';
  startDate = '';
  endDate = '';

  searchTerm = '';
  categoryFilter = '';
  paidFromFilter = '';
  sortBy = 'date_desc';
  page = 1;
  pageSize = 20;
  totalCount = 0;

  loading = false;
  showCategoryPanel = false;
  allowExpenseDelete = false;
  currencySymbol = '$';
  pnl: any = null;
  expenseBreakdown: any = null;
  categories: any[] = [];
  expenses: any[] = [];
  dueRecurring: any[] = [];
  newCatName = '';

  constructor(private api: ApiService, private toast: ToastService) {}

  get canEdit(): boolean {
    return canEditSubRole('Store.Expenses');
  }

  get pageSubtotal(): number {
    return this.expenses.reduce((sum, x) => sum + (Number(x?.amount) || 0), 0);
  }

  get headerButtons(): PageHeaderButton[] {
    const btns: PageHeaderButton[] = [];
    if (this.canEdit) {
      btns.push({
        text: 'Add Expense',
        icon: 'add',
        routerLink: '/store/console/expenses/create',
        isPrimary: true
      });
    }
    btns.push({
      text: this.showCategoryPanel ? 'Hide Categories' : 'Categories',
      icon: 'category',
      action: () => { this.showCategoryPanel = !this.showCategoryPanel; }
    });
    btns.push({
      text: 'Refresh',
      icon: 'refresh',
      action: () => this.loadSummary()
    });
    return btns;
  }

  ngOnInit(): void {
    this.setPreset('week');
  }

  setPreset(preset: 'week' | 'today' | 'month' | 'year'): void {
    this.rangePreset = preset;
    const now = new Date();
    const toLocalDate = (d: Date) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };

    if (preset === 'today') {
      this.startDate = toLocalDate(now);
      this.endDate = toLocalDate(now);
    } else if (preset === 'week') {
      const day = now.getDay();
      const diffToMon = (day === 0 ? -6 : 1 - day);
      const mon = new Date(now);
      mon.setDate(now.getDate() + diffToMon);
      this.startDate = toLocalDate(mon);
      this.endDate = toLocalDate(now);
    } else if (preset === 'month') {
      this.startDate = toLocalDate(new Date(now.getFullYear(), now.getMonth(), 1));
      this.endDate = toLocalDate(now);
    } else {
      this.startDate = toLocalDate(new Date(now.getFullYear(), 0, 1));
      this.endDate = toLocalDate(now);
    }

    this.page = 1;
    this.loadSummary();
  }

  applyCustomRange(): void {
    if (!this.customStart || !this.customEnd) {
      this.toast.warning('Select both start and end dates.');
      return;
    }
    this.startDate = this.customStart;
    this.endDate = this.customEnd;
    this.page = 1;
    this.loadSummary();
  }

  selectPaidFilter(paidFrom: string): void {
    this.paidFromFilter = paidFrom;
    this.page = 1;
    this.loadSummary();
  }

  onFilterChange(): void {
    this.page = 1;
    this.loadSummary();
  }

  toggleSort(primary: string, alt: string): void {
    this.sortBy = this.sortBy === primary ? alt : primary;
    this.page = 1;
    this.loadSummary();
  }

  getSortArrow(descKey: string, ascKey: string): string {
    if (this.sortBy === descKey) return '▼';
    if (this.sortBy === ascKey) return '▲';
    return '↕';
  }

  onPageChange(p: number): void {
    this.page = p;
    this.loadSummary();
  }

  onPageSizeChange(size: number): void {
    this.pageSize = size;
    this.page = 1;
    this.loadSummary();
  }

  loadSummary(): void {
    this.loading = true;
    const params = [
      `period=${this.rangePreset}`,
      `page=${this.page}`,
      `pageSize=${this.pageSize}`,
      `sortBy=${encodeURIComponent(this.sortBy)}`
    ];
    if (this.startDate) params.push(`startDate=${encodeURIComponent(this.startDate)}`);
    if (this.endDate) params.push(`endDate=${encodeURIComponent(this.endDate)}`);
    if (this.searchTerm.trim()) params.push(`search=${encodeURIComponent(this.searchTerm.trim())}`);
    if (this.categoryFilter) params.push(`categoryId=${encodeURIComponent(this.categoryFilter)}`);
    if (this.paidFromFilter) params.push(`paidFrom=${encodeURIComponent(this.paidFromFilter)}`);

    this.api.get<any>(`StoreAnalyticsApi/accounting/summary?${params.join('&')}`).subscribe({
      next: (res) => {
        this.loading = false;
        const d = res?.data ?? res;
        this.currencySymbol = d?.currencySymbol || '$';
        this.pnl = d?.pnl || null;
        this.expenseBreakdown = d?.expenseBreakdown || null;
        this.categories = d?.expenseCategories || [];
        this.expenses = d?.expenses || [];
        this.totalCount = d?.expensesTotalCount ?? this.expenses.length;
        this.dueRecurring = d?.dueRecurringExpenses || d?.dueRecurring || [];
        this.allowExpenseDelete = !!d?.allowExpenseDelete;
      },
      error: (err) => {
        this.loading = false;
        this.toast.error(err?.error?.message || 'Unable to load expenses.');
      }
    });
  }

  createCategory(): void {
    if (!this.newCatName.trim()) return;
    this.api.post<any>('StoreAnalyticsApi/accounting/expense-categories', { name: this.newCatName.trim() }).subscribe({
      next: () => {
        this.newCatName = '';
        this.toast.success('Expense category added.');
        this.loadSummary();
      },
      error: (err) => this.toast.error(err?.error?.message || 'Unable to add category.')
    });
  }

  postRecurring(id: string): void {
    this.api.post<any>(`StoreAnalyticsApi/accounting/expenses/${id}/post-recurring`, {}).subscribe({
      next: () => {
        this.toast.success('Recurring bill posted.');
        this.loadSummary();
      },
      error: (err) => this.toast.error(err?.error?.message || 'Unable to post bill.')
    });
  }

  deleteExpense(id: string): void {
    if (!confirm('Delete this expense entry?')) return;
    this.api.delete<any>(`StoreAnalyticsApi/accounting/expenses/${id}`).subscribe({
      next: () => {
        this.toast.success('Expense deleted.');
        this.loadSummary();
      },
      error: (err) => this.toast.error(err?.error?.message || 'Unable to delete expense.')
    });
  }

  formatPaidFrom(val: string | null): string {
    if (val === 'CashDrawer') return 'Cash Drawer';
    if (val === 'Bank') return 'Business Bank';
    if (val === 'OwnerPocket' || val === 'External') return 'External / Owner';
    return val || '-';
  }
}
