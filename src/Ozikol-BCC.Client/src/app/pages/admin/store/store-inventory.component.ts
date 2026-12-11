import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { canEditSubRole } from '../../../core/utils/user-role.utils';
import { PageHeaderComponent, PageHeaderButton } from '../../../shared/components/page-header/page-header.component';
import { DataPaginationComponent } from '../../../shared/components/data-pagination.component';

@Component({
  selector: 'app-store-inventory',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, PageHeaderComponent, DataPaginationComponent],
  template: `
    <div class="store-page">
      <app-page-header
        eyebrow="STORE"
        icon="warehouse"
        title="Inventory"
        subtitle="Record market & supplier purchases with full audit logging of who added and edited every entry."
        [buttons]="headerButtons"
      ></app-page-header>

      <!-- 1. Date Range Filter First (Default: This Week) -->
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
      <div class="kpi-grid">
        <button type="button" class="kpi-card total" [class.selected]="fundingFilter === ''" (click)="selectCardFilter('')">
          <span class="kpi-label">Total Bought (Click for All)</span>
          <strong class="kpi-val">{{ summary?.totalBoughtAmount ?? 0 | number:'1.2-2' }}</strong>
        </button>
        <button type="button" class="kpi-card info" [class.selected]="fundingFilter === '' && sortBy === 'date_desc'" (click)="resetAllFilters()">
          <span class="kpi-label">Total Purchase Entries</span>
          <strong class="kpi-val">{{ summary?.totalPurchasesCount ?? 0 }}</strong>
        </button>
        <button type="button" class="kpi-card cash" [class.selected]="fundingFilter === 'CashDrawer'" (click)="selectCardFilter('CashDrawer')">
          <span class="kpi-label">Paid from Cash Drawer</span>
          <strong class="kpi-val">{{ summary?.cashSpent ?? 0 | number:'1.2-2' }}</strong>
        </button>
        <button type="button" class="kpi-card bank" [class.selected]="fundingFilter === 'Bank'" (click)="selectCardFilter('Bank')">
          <span class="kpi-label">Paid from Business Bank</span>
          <strong class="kpi-val">{{ summary?.bankSpent ?? 0 | number:'1.2-2' }}</strong>
        </button>
      </div>

      <!-- Manage Inventory Categories Panel -->
      <div class="card cat-panel" *ngIf="showCategoryPanel">
        <div class="cat-panel-head">
          <h3>Inventory Categories</h3>
          <div class="cat-add-row" *ngIf="canEdit">
            <input type="text" [(ngModel)]="newCategoryName" (keyup.enter)="createCategory()" placeholder="New category (e.g. Bakery & Bread, Meat, Packaging)..." class="cat-input" />
            <button type="button" class="btn-primary" (click)="createCategory()" [disabled]="savingCategory">
              {{ savingCategory ? 'Adding...' : '+ Add Category' }}
            </button>
          </div>
        </div>
        <div class="cat-chips">
          <div class="cat-chip" *ngFor="let c of categories">
            <span>{{ c.name }}</span>
            <button *ngIf="canEdit" type="button" class="chip-del" title="Remove category" (click)="deleteCategory(c.id)">&times;</button>
          </div>
          <span class="muted" *ngIf="categories.length === 0">No inventory categories yet. Add one above to organize your purchases.</span>
        </div>
      </div>

      <!-- 3. Purchase List with Working Sort Order, S/N, Reference ID, Category, Title & Standard Pagination -->
      <div class="card">
        <div class="card-toolbar">
          <input type="text" [(ngModel)]="searchTerm" (keyup.enter)="onFilterChange()" placeholder="Search description, category, INV reference, unit, or note..." class="search-input" />
          <button *ngIf="searchTerm" type="button" class="btn-clear" (click)="clearSearch()">Clear Filter</button>
          <select [(ngModel)]="categoryFilter" (change)="onFilterChange()" class="select-input">
            <option value="">All Categories</option>
            <option *ngFor="let c of categories" [value]="c.id">{{ c.name }}</option>
          </select>
          <select [(ngModel)]="fundingFilter" (change)="onFilterChange()" class="select-input">
            <option value="">All Payment Sources</option>
            <option value="CashDrawer">Cash Drawer</option>
            <option value="Bank">Business Bank</option>
            <option value="External">External / Owner Pocket</option>
          </select>
          <select [(ngModel)]="sortBy" (change)="onFilterChange()" class="select-input">
            <option value="date_desc">Sort: Date Bought (Newest)</option>
            <option value="date_asc">Sort: Date Bought (Oldest)</option>
            <option value="amount_desc">Sort: Amount (Highest)</option>
            <option value="amount_asc">Sort: Amount (Lowest)</option>
            <option value="name_asc">Sort: Description (A&ndash;Z)</option>
            <option value="name_desc">Sort: Description (Z&ndash;A)</option>
            <option value="qty_desc">Sort: Quantity (Highest)</option>
            <option value="qty_asc">Sort: Quantity (Lowest)</option>
          </select>
          <button type="button" class="btn-primary" (click)="onFilterChange()">Filter</button>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th style="width:60px;">S/N</th>
                <th>Reference ID</th>
                <th class="sortable" (click)="toggleSort('date_desc', 'date_asc')">
                  Date &amp; Time Bought <span class="sort-ind">{{ getSortArrow('date_desc', 'date_asc') }}</span>
                </th>
                <th class="sortable" (click)="toggleSort('name_asc', 'name_desc')">
                  Description <span class="sort-ind">{{ getSortArrow('name_asc', 'name_desc') }}</span>
                </th>
                <th>Category</th>
                <th class="sortable" (click)="toggleSort('qty_desc', 'qty_asc')">
                  Qty &amp; Unit <span class="sort-ind">{{ getSortArrow('qty_desc', 'qty_asc') }}</span>
                </th>
                <th class="sortable" (click)="toggleSort('amount_desc', 'amount_asc')">
                  Amount <span class="sort-ind">{{ getSortArrow('amount_desc', 'amount_asc') }}</span>
                </th>
                <th>Paid From</th>
                <th>Note / Supplier</th>
                <th>Added / Edited By</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let item of items; let i = index">
                <td><strong>{{ (page - 1) * pageSize + i + 1 }}</strong></td>
                <td class="mono"><span class="ref-pill">{{ item.referenceCode || ('INV-' + (item.id | slice:0:8)) }}</span></td>
                <td>{{ (item.purchasedAtUtc || item.createdAtUtc) | date:'medium' }}</td>
                <td>
                  <button type="button" class="title-link" title="Click to filter all purchases for this item" (click)="filterByTitle(item.productTitle)">
                    {{ item.productTitle }}
                  </button>
                </td>
                <td><span class="cat-pill" *ngIf="item.categoryName">{{ item.categoryName }}</span><span class="muted" *ngIf="!item.categoryName">-</span></td>
                <td>{{ item.quantityDelta }} {{ item.unitOfMeasure || 'Piece' }}</td>
                <td><strong>{{ item.totalCost | number:'1.2-2' }}</strong></td>
                <td><span class="fund-pill">{{ formatFunding(item.fundingSource) }}</span></td>
                <td>
                  {{ item.notes || '-' }}
                  <a *ngIf="item.invoiceImageUrl" [href]="item.invoiceImageUrl" target="_blank" class="inv-link">Invoice</a>
                </td>
                <td>
                  <div class="audit-user">Added: <strong>{{ item.recordedBy || '-' }}</strong></div>
                  <div class="audit-user edited" *ngIf="item.lastEditedBy">
                    Edited: <strong>{{ item.lastEditedBy }}</strong>
                  </div>
                </td>
                <td>
                  <div class="action-row">
                    <a [routerLink]="['/store/console/inventory/details', item.id]" class="btn-log">Details</a>
                    <a
                      *ngIf="canEdit && !lockInventoryEdits"
                      [routerLink]="['/store/console/inventory/edit', item.id]"
                      class="btn-sm">
                      Edit
                    </a>
                  </div>
                </td>
              </tr>
              <tr *ngIf="items.length === 0">
                <td colspan="11" class="empty-cell">No purchases recorded in this date range. Click "+ Add Inventory" above to record one.</td>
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
          <div class="sum-chip" *ngIf="totalCount > items.length">Page Subtotal ({{ items.length }}): <strong>{{ pageSubtotal | number:'1.2-2' }}</strong></div>
          <div class="sum-chip">Total ({{ summary?.totalPurchasesCount ?? 0 }} entries): <strong>{{ summary?.totalBoughtAmount ?? 0 | number:'1.2-2' }}</strong></div>
          <div class="sum-chip">Cash Drawer: <strong>{{ summary?.cashSpent ?? 0 | number:'1.2-2' }}</strong></div>
          <div class="sum-chip">Business Bank: <strong>{{ summary?.bankSpent ?? 0 | number:'1.2-2' }}</strong></div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .store-page { padding: 0; width: 100%; box-sizing: border-box; }
    .status-strip { display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap; margin: -0.35rem 0 1rem; }
    .readonly-pill { background: #fef3c7; color: #92400e; padding: 0.35rem 0.75rem; border-radius: 999px; font-size: 0.78rem; font-weight: 600; }
    .lock-pill { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.35rem 0.75rem; border-radius: 999px; font-size: 0.78rem; font-weight: 600; }
    .lock-pill .material-symbols-outlined { font-size: 1rem; }
    .lock-pill.locked { background: #fee2e2; color: #991b1b; }
    .lock-pill.unlocked { background: #dcfce7; color: #166534; }
    .btn-lock-toggle { background: #fff; color: #0f172a; border: 1px solid #cbd5e1; padding: 0.32rem 0.75rem; border-radius: 8px; cursor: pointer; font-size: 0.8rem; font-weight: 600; }
    .date-bar { display: flex; justify-content: space-between; align-items: center; gap: 0.85rem; flex-wrap: wrap; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 0.75rem 1rem; margin-bottom: 1.15rem; }
    .preset-group { display: flex; gap: 0.4rem; flex-wrap: wrap; }
    .preset-btn { padding: 0.4rem 0.85rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #f8fafc; color: #334155; font-weight: 600; font-size: 0.84rem; cursor: pointer; }
    .preset-btn.active { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
    .custom-dates { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; font-size: 0.84rem; }
    .custom-dates input { padding: 0.35rem 0.55rem; border: 1px solid #cbd5e1; border-radius: 6px; }
    .window-label { font-size: 0.85rem; color: #475569; }
    .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 1rem; margin-bottom: 1.15rem; }
    .kpi-card { text-align: left; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 1rem; cursor: pointer; transition: transform 0.12s ease, box-shadow 0.12s ease, border-color 0.12s ease; }
    .kpi-card:hover { transform: translateY(-2px); box-shadow: 0 6px 16px rgba(15,23,42,0.08); }
    .kpi-card.selected { box-shadow: 0 0 0 2px #1d4ed8; }
    .kpi-card.total { border-left: 4px solid #0f172a; }
    .kpi-card.info { border-left: 4px solid #3b82f6; }
    .kpi-card.cash { border-left: 4px solid #16a34a; }
    .kpi-card.bank { border-left: 4px solid #2563eb; }
    .kpi-label { display: block; font-size: 0.8rem; color: #64748b; margin-bottom: 0.25rem; }
    .kpi-val { font-size: 1.45rem; color: #0f172a; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 1rem; }
    .card-toolbar { display: flex; align-items: center; gap: 0.75rem; margin-bottom: 1rem; flex-wrap: wrap; }
    .search-input, .select-input { padding: 0.5rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 8px; min-width: 200px; }
    .search-input { flex: 1; }
    .btn-clear { background: #f1f5f9; border: 1px solid #cbd5e1; color: #334155; padding: 0.45rem 0.75rem; border-radius: 8px; cursor: pointer; font-weight: 600; font-size: 0.82rem; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
    th, td { text-align: left; padding: 0.65rem 0.75rem; border-bottom: 1px solid #e2e8f0; }
    th { background: #f8fafc; color: #475569; font-weight: 600; white-space: nowrap; }
    th.sortable { cursor: pointer; user-select: none; }
    th.sortable:hover { color: #1d4ed8; }
    .sort-ind { font-size: 0.75rem; margin-left: 0.2rem; color: #1d4ed8; }
    .mono { font-family: monospace; font-size: 0.82rem; }
    .ref-pill { background: #f1f5f9; color: #0f172a; padding: 0.2rem 0.5rem; border-radius: 6px; font-weight: 600; }
    .title-link { background: none; border: none; padding: 0; color: #1d4ed8; font-weight: 700; cursor: pointer; text-align: left; font-size: 0.9rem; }
    .title-link:hover { text-decoration: underline; }
    .fund-pill { background: #eff6ff; color: #1e40af; padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.76rem; font-weight: 600; }
    .audit-user { font-size: 0.8rem; color: #334155; }
    .audit-user.edited { color: #b45309; margin-top: 0.15rem; }
    .action-row { display: flex; gap: 0.35rem; }
    .empty-cell { text-align: center; padding: 2rem; color: #64748b; }
    .btn-primary { background: #1d4ed8; color: #fff; border: none; padding: 0.5rem 1rem; border-radius: 8px; cursor: pointer; font-weight: 600; }
    .btn-sm { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; padding: 0.3rem 0.65rem; border-radius: 6px; cursor: pointer; font-weight: 600; font-size: 0.8rem; text-decoration: none; display: inline-block; }
    .summary-footer { display: flex; justify-content: flex-end; align-items: center; gap: 1rem; flex-wrap: wrap; margin-top: 0.85rem; padding: 0.75rem 1rem; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; font-size: 0.86rem; color: #334155; }
    .sum-chip strong { color: #0f172a; font-size: 0.95rem; }
    .cat-panel { margin-bottom: 1rem; }
    .cat-panel-head { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; margin-bottom: 0.75rem; }
    .cat-panel-head h3 { margin: 0; font-size: 1rem; }
    .cat-add-row { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    .cat-input { padding: 0.45rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 8px; min-width: 260px; }
    .cat-chips { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    .cat-chip { display: inline-flex; align-items: center; gap: 0.4rem; background: #f1f5f9; border: 1px solid #cbd5e1; padding: 0.3rem 0.65rem; border-radius: 999px; font-size: 0.82rem; font-weight: 600; }
    .chip-del { background: none; border: none; color: #dc2626; cursor: pointer; font-weight: 700; font-size: 1rem; line-height: 1; padding: 0; }
    .cat-pill { background: #f3e8ff; color: #6b21a8; padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.76rem; font-weight: 600; }
    .muted { color: #64748b; }
    .btn-log { background: #f8fafc; color: #334155; border: 1px solid #cbd5e1; padding: 0.3rem 0.65rem; border-radius: 6px; cursor: pointer; font-weight: 600; font-size: 0.8rem; text-decoration: none; display: inline-block; }
  `]
})
export class StoreInventoryComponent implements OnInit {
  rangePreset: 'week' | 'today' | 'month' | 'year' | 'custom' = 'week';
  customStart = '';
  customEnd = '';
  startDate = '';
  endDate = '';

  searchTerm = '';
  categoryFilter = '';
  fundingFilter = '';
  sortBy = 'date_desc';
  page = 1;
  pageSize = 20;
  totalCount = 0;

  loading = false;
  savingLock = false;
  showCategoryPanel = false;
  savingCategory = false;
  newCategoryName = '';

  lockInventoryEdits = true;
  canToggleInventoryLock = false;

  categories: any[] = [];
  items: any[] = [];
  summary: any = null;

  constructor(private api: ApiService, private toast: ToastService, private router: Router) {}

  get canEdit(): boolean {
    return canEditSubRole('Store.Inventory');
  }

  get pageSubtotal(): number {
    return this.items.reduce((sum, x) => sum + (Number(x?.totalCost) || 0), 0);
  }

  get headerButtons(): PageHeaderButton[] {
    const btns: PageHeaderButton[] = [];
    if (this.canEdit) {
      btns.push({
        text: 'Add Inventory',
        icon: 'add',
        routerLink: '/store/console/inventory/create',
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
      action: () => this.loadPurchases()
    });
    return btns;
  }

  ngOnInit(): void {
    this.loadCategories();
    this.setPreset('week');
  }

  loadCategories(): void {
    this.api.get<any>('ProductsApi/inventory-categories').subscribe({
      next: (res) => {
        const d = res?.data ?? res;
        this.categories = Array.isArray(d) ? d : [];
      },
      error: () => {}
    });
  }

  createCategory(): void {
    if (!this.newCategoryName.trim()) return;
    this.savingCategory = true;
    this.api.post<any>('ProductsApi/inventory-categories', { name: this.newCategoryName.trim() }).subscribe({
      next: () => {
        this.savingCategory = false;
        this.newCategoryName = '';
        this.toast.success('Inventory category added.');
        this.loadCategories();
      },
      error: (err) => {
        this.savingCategory = false;
        this.toast.error(err?.error?.message || 'Unable to add category.');
      }
    });
  }

  deleteCategory(id: string): void {
    if (!confirm('Remove this inventory category?')) return;
    this.api.delete<any>(`ProductsApi/inventory-categories/${id}`).subscribe({
      next: () => {
        this.toast.success('Inventory category removed.');
        if (this.categoryFilter === id) {
          this.categoryFilter = '';
          this.loadPurchases();
        }
        this.loadCategories();
      },
      error: (err) => this.toast.error(err?.error?.message || 'Unable to remove category.')
    });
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
    this.loadPurchases();
  }

  applyCustomRange(): void {
    if (!this.customStart || !this.customEnd) {
      this.toast.warning('Select both start and end dates.');
      return;
    }
    this.startDate = this.customStart;
    this.endDate = this.customEnd;
    this.page = 1;
    this.loadPurchases();
  }

  selectCardFilter(funding: string): void {
    this.fundingFilter = funding;
    this.page = 1;
    this.loadPurchases();
  }

  resetAllFilters(): void {
    this.fundingFilter = '';
    this.searchTerm = '';
    this.sortBy = 'date_desc';
    this.page = 1;
    this.loadPurchases();
  }

  filterByTitle(title: string): void {
    this.searchTerm = title || '';
    this.page = 1;
    this.loadPurchases();
  }

  clearSearch(): void {
    this.searchTerm = '';
    this.page = 1;
    this.loadPurchases();
  }

  onFilterChange(): void {
    this.page = 1;
    this.loadPurchases();
  }

  toggleSort(primary: string, alt: string): void {
    this.sortBy = this.sortBy === primary ? alt : primary;
    this.page = 1;
    this.loadPurchases();
  }

  getSortArrow(descKey: string, ascKey: string): string {
    if (this.sortBy === descKey) return '▼';
    if (this.sortBy === ascKey) return '▲';
    return '↕';
  }

  onPageChange(p: number): void {
    this.page = p;
    this.loadPurchases();
  }

  onPageSizeChange(size: number): void {
    this.pageSize = size;
    this.page = 1;
    this.loadPurchases();
  }

  loadPurchases(): void {
    this.loading = true;
    const params = [
      `page=${this.page}`,
      `pageSize=${this.pageSize}`,
      `sortBy=${encodeURIComponent(this.sortBy)}`
    ];
    if (this.startDate) params.push(`startDate=${encodeURIComponent(this.startDate)}`);
    if (this.endDate) params.push(`endDate=${encodeURIComponent(this.endDate)}`);
    if (this.searchTerm.trim()) params.push(`search=${encodeURIComponent(this.searchTerm.trim())}`);
    if (this.categoryFilter) params.push(`categoryId=${encodeURIComponent(this.categoryFilter)}`);
    if (this.fundingFilter) params.push(`fundingSource=${encodeURIComponent(this.fundingFilter)}`);

    this.api.get<any>(`ProductsApi/inventory-movements?${params.join('&')}`).subscribe({
      next: (res) => {
        this.loading = false;
        const d = res?.data ?? res;
        this.items = d?.items || [];
        this.totalCount = d?.totalCount ?? this.items.length;
        this.summary = d?.summary || null;
        if (typeof d?.lockInventoryEdits === 'boolean') this.lockInventoryEdits = d.lockInventoryEdits;
        if (typeof d?.canToggleInventoryLock === 'boolean') this.canToggleInventoryLock = d.canToggleInventoryLock;
      },
      error: (err) => {
        this.loading = false;
        this.toast.error(err?.error?.message || 'Unable to load inventory purchases.');
      }
    });
  }

  toggleLockSetting(): void {
    this.savingLock = true;
    const nextLock = !this.lockInventoryEdits;
    this.api.put<any>('ProductsApi/inventory-settings', { lockInventoryEdits: nextLock }).subscribe({
      next: (res) => {
        this.savingLock = false;
        this.lockInventoryEdits = nextLock;
        this.toast.success(res?.message || (nextLock ? 'Inventory edits locked.' : 'Inventory edits unlocked.'));
      },
      error: (err) => {
        this.savingLock = false;
        this.toast.error(err?.error?.message || 'Unable to update edit lock setting.');
      }
    });
  }

  formatFunding(src: string | null): string {
    if (src === 'CashDrawer') return 'Cash Drawer';
    if (src === 'Bank') return 'Business Bank';
    if (src === 'External' || src === 'OwnerCapital') return 'External / Owner';
    return src || '-';
  }
}
