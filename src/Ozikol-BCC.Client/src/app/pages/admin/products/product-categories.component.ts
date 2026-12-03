import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api.service';
import { PageHeaderComponent, PageHeaderButton } from '../../../shared/components/page-header/page-header.component';

@Component({
  selector: 'app-product-categories',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, PageHeaderComponent],
  template: `
    <div class="categories-page">
      <app-page-header
        eyebrow="STORE"
        icon="category"
        title="Store Categories"
        subtitle="Create and organize categories to structure your store catalog."
        [buttons]="headerButtons"
      ></app-page-header>

      <!-- Search & Filter Toolbar -->
      <div class="toolbar-card">
        <div class="search-box">
          <span class="material-symbols-outlined search-icon">search</span>
          <input
            type="text"
            [(ngModel)]="searchQuery"
            (ngModelChange)="onFilterChange()"
            placeholder="Search categories by title or slug..."
            class="search-input"
          />
          <button *ngIf="searchQuery" type="button" (click)="searchQuery=''; onFilterChange()" class="clear-search">✕</button>
        </div>

        <div class="toolbar-actions">
          <select [(ngModel)]="statusFilter" (change)="onFilterChange()" class="select-filter">
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="disabled">Disabled</option>
          </select>

          <button type="button" class="btn btn-outline btn-sm" (click)="resetFilters()" title="Reset Filters">
            <span class="material-symbols-outlined">restart_alt</span>
            <span>Reset</span>
          </button>
        </div>
      </div>

      <div class="table-container">
        <div *ngIf="isLoading" class="loading-state">
          <div class="spinner"></div>
          <span>Loading categories...</span>
        </div>

        <div class="table-scroll-wrap" *ngIf="!isLoading">
        <table class="data-table">
          <thead>
            <tr>
              <th style="width: 56px; text-align: center;">S/N</th>
              <th style="width: 60px;">Icon</th>
              <th>Category Title</th>
              <th>Slug / URL</th>
              <th style="text-align: center;">Products Attached</th>
              <th style="text-align: center;">Sort Order</th>
              <th style="text-align: center;">Status</th>
              <th style="text-align: right; width: 120px;">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let cat of pagedCategories; let i = index">
              <td class="sn-cell">{{ (page - 1) * pageSize + i + 1 }}</td>
              <td>
                <div class="icon-circle">
                  <span class="material-symbols-outlined">{{ cat.icon || 'category' }}</span>
                </div>
              </td>
              <td>
                <a [routerLink]="['/products/console/categories/edit', cat.id]" class="cat-title-link">
                  {{ cat.title }}
                </a>
                <p *ngIf="cat.description" class="cat-desc">{{ cat.description }}</p>
              </td>
              <td>
                <code class="slug-code">/store?category={{ cat.slug }}</code>
              </td>
              <td style="text-align: center;">
                <span class="count-badge">{{ cat.productCount }} product(s)</span>
              </td>
              <td style="text-align: center;">
                <span class="sort-val">#{{ cat.sortOrder }}</span>
              </td>
              <td style="text-align: center;">
                <span class="status-pill" [class.active]="cat.publish">
                  <span class="status-dot"></span>
                  <span>{{ cat.publish ? 'Active' : 'Disabled' }}</span>
                </span>
              </td>
              <td style="text-align: right;">
                <div class="actions-group">
                  <a [routerLink]="['/products/console/categories/edit', cat.id]" class="btn-action btn-edit" title="Edit Category">
                    <span class="material-symbols-outlined">edit</span>
                  </a>
                  <a [routerLink]="['/products/console/categories/delete', cat.id]" class="btn-action btn-delete" title="Delete Category">
                    <span class="material-symbols-outlined">delete</span>
                  </a>
                </div>
              </td>
            </tr>

            <tr *ngIf="filteredCategories.length === 0">
              <td colspan="8" class="empty-state">
                <span class="material-symbols-outlined empty-icon">category</span>
                <h3>{{ categories.length === 0 ? 'No categories created yet' : 'No matching categories' }}</h3>
                <p>{{ categories.length === 0 ? 'Create your first category to group your store products.' : 'Try clearing your search or status filter.' }}</p>
                <a *ngIf="categories.length === 0" routerLink="/products/console/categories/create" class="btn btn-primary btn-sm" style="margin-top:12px;">
                  <span class="material-symbols-outlined">add</span>
                  <span>Add Category</span>
                </a>
              </td>
            </tr>
          </tbody>
        </table>
        </div>

        <!-- Pagination & Entries Per Page Bar -->
        <div *ngIf="!isLoading && filteredCategories.length > 0" class="pagination-bar">
          <div class="page-size-control">
            <span>Show</span>
            <select [(ngModel)]="pageSize" (change)="onPageSizeChange()" class="page-size-select" aria-label="Entries per page">
              <option *ngFor="let opt of pageSizeOptions" [ngValue]="opt">{{ opt }}</option>
            </select>
            <span>entries per page</span>
            <span class="page-range-sep">·</span>
            <span class="page-range-text">Showing {{ (page - 1) * pageSize + 1 }}–{{ Math.min(page * pageSize, filteredCategories.length) }} of {{ filteredCategories.length }}</span>
          </div>

          <div class="page-nav">
            <button type="button" class="page-btn" [disabled]="page <= 1" (click)="setPage(page - 1)" aria-label="Previous page">
              <span class="material-symbols-outlined">chevron_left</span>
            </button>
            <ng-container *ngFor="let item of visiblePages">
              <span *ngIf="item === '...'" class="page-ellipsis">...</span>
              <button *ngIf="item !== '...'" type="button" class="page-btn" [class.active]="item === page" (click)="setPage(+item)">
                {{ item }}
              </button>
            </ng-container>
            <button type="button" class="page-btn" [disabled]="page >= totalPages" (click)="setPage(page + 1)" aria-label="Next page">
              <span class="material-symbols-outlined">chevron_right</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .categories-page { display: flex; flex-direction: column; gap: 20px; width: 100%; }

    .toolbar-card {
      display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap;
      background: #ffffff; padding: 14px 16px; border-radius: 10px; border: 1px solid #e2e8f0;
    }
    .search-box { display: flex; align-items: center; position: relative; flex: 1; min-width: 240px; max-width: 440px; }
    .search-icon { position: absolute; left: 12px; color: #94a3b8; font-size: 20px; pointer-events: none; }
    .search-input { width: 100%; padding: 9px 36px 9px 38px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; outline: none; }
    .search-input:focus { border-color: #0050e5; box-shadow: 0 0 0 3px rgba(0,80,229,0.12); }
    .clear-search { position: absolute; right: 10px; background: none; border: none; color: #94a3b8; cursor: pointer; }
    .toolbar-actions { display: flex; align-items: center; gap: 10px; }
    .select-filter { padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; outline: none; background: #fff; }

    .table-container { background: #ffffff; border-radius: 10px; border: 1px solid #e2e8f0; overflow: hidden; }
    .table-scroll-wrap { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; }
    .data-table { width: 100%; border-collapse: collapse; text-align: left; }
    .data-table th { background: #f8fafc; padding: 12px 16px; font-size: 12px; font-weight: 600; color: #475569; text-transform: uppercase; border-bottom: 1px solid #e2e8f0; white-space: nowrap; }
    .data-table td { padding: 14px 16px; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #1e293b; vertical-align: middle; }
    .data-table tr:hover { background: #f8fafc; }
    .sn-cell { text-align: center; font-size: 13px; font-weight: 600; color: #64748b; font-variant-numeric: tabular-nums; }

    .icon-circle {
      width: 38px; height: 38px; border-radius: 8px; background: rgba(0,80,229,0.08); color: #0050e5;
      display: flex; align-items: center; justify-content: center;
    }
    .icon-circle span { font-size: 20px; }

    .cat-title-link { font-weight: 600; color: #0f172a; text-decoration: none; }
    .cat-title-link:hover { color: #0050e5; text-decoration: underline; }
    .cat-desc { margin: 2px 0 0; font-size: 12px; color: #64748b; }
    .slug-code { font-size: 12px; background: #f1f5f9; padding: 2px 6px; border-radius: 4px; color: #475569; }

    .count-badge { font-size: 12px; font-weight: 600; background: #f8fafc; border: 1px solid #e2e8f0; padding: 3px 8px; border-radius: 12px; color: #334155; }
    .sort-val { font-size: 12px; color: #64748b; font-family: monospace; }

    .status-pill {
      display: inline-flex; align-items: center; gap: 6px; padding: 3px 8px; border-radius: 12px; font-size: 11px; font-weight: 600;
      background: #fef2f2; color: #b91c1c;
    }
    .status-pill.active { background: #ecfdf5; color: #047857; }
    .status-dot { width: 6px; height: 6px; border-radius: 50%; background: #ef4444; }
    .status-pill.active .status-dot { background: #10b981; }

    .actions-group { display: flex; align-items: center; justify-content: flex-end; gap: 6px; }
    .btn-action {
      display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 6px;
      color: #64748b; text-decoration: none; border: 1px solid #e2e8f0; background: #fff;
    }
    .btn-edit:hover { color: #0050e5; border-color: #0050e5; background: rgba(0,80,229,0.05); }
    .btn-delete:hover { color: #ef4444; border-color: #ef4444; background: #fef2f2; }

    .loading-state, .empty-state { text-align: center; padding: 48px 16px; color: #64748b; }
    .empty-icon { font-size: 48px; color: #94a3b8; margin-bottom: 8px; }
    .spinner { width: 32px; height: 32px; border: 3px solid #e2e8f0; border-top-color: #0050e5; border-radius: 50%; animation: spin 0.8s linear infinite; margin: 0 auto 12px; }
    @keyframes spin { to { transform: rotate(360deg); } }

    .pagination-bar {
      display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;
      padding: 14px 18px; background: #ffffff; border-top: 1px solid #e2e8f0;
      font-size: 13px; color: #64748b;
    }
    .page-size-control { display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .page-size-select {
      padding: 6px 10px; border: 1px solid #cbd5e1; border-radius: 8px;
      background: #ffffff; color: #0f172a; font-size: 13px; font-weight: 500; outline: none; cursor: pointer;
    }
    .page-size-select:focus { border-color: #0050e5; box-shadow: 0 0 0 3px rgba(0,80,229,0.12); }
    .page-range-sep { color: #cbd5e1; }
    .page-range-text { color: #64748b; font-size: 12.5px; }
    .page-nav { display: inline-flex; align-items: center; gap: 6px; }
    .page-btn {
      display: inline-flex; align-items: center; justify-content: center;
      min-width: 34px; height: 34px; padding: 0 8px; border-radius: 8px;
      border: 1px solid #e2e8f0; background: #ffffff; color: #334155;
      font-size: 13px; font-weight: 600; cursor: pointer; outline: none; transition: all 0.15s;
    }
    .page-btn:hover:not(:disabled):not(.active) { border-color: #0050e5; color: #0050e5; background: rgba(0,80,229,0.04); }
    .page-btn.active { background: #0050e5; border-color: #0050e5; color: #ffffff; }
    .page-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .page-btn .material-symbols-outlined { font-size: 18px; }
    .page-ellipsis { padding: 0 4px; color: #94a3b8; font-weight: 600; }
  `]
})
export class ProductCategoriesComponent implements OnInit {
  categories: any[] = [];
  isLoading = true;
  searchQuery = '';
  statusFilter: 'all' | 'active' | 'disabled' = 'all';
  page = 1;
  pageSize = 10;
  pageSizeOptions = [10, 15, 25, 50, 100];
  Math = Math;

  get filteredCategories(): any[] {
    const q = this.searchQuery.trim().toLowerCase();
    return this.categories.filter(cat => {
      if (this.statusFilter === 'active' && !cat.publish) return false;
      if (this.statusFilter === 'disabled' && cat.publish) return false;
      if (q) {
        const title = (cat.title || '').toLowerCase();
        const slug = (cat.slug || '').toLowerCase();
        const desc = (cat.description || '').toLowerCase();
        if (!title.includes(q) && !slug.includes(q) && !desc.includes(q)) return false;
      }
      return true;
    });
  }

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.filteredCategories.length / this.pageSize));
  }

  get pagedCategories(): any[] {
    const start = (this.page - 1) * this.pageSize;
    return this.filteredCategories.slice(start, start + this.pageSize);
  }

  get visiblePages(): Array<number | '...'> {
    const total = this.totalPages;
    const current = this.page;
    if (total <= 7) return Array.from({ length: total }, (_, idx) => idx + 1);
    const pages: Array<number | '...'> = [1];
    if (current > 3) pages.push('...');
    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);
    for (let p = start; p <= end; p++) pages.push(p);
    if (current < total - 2) pages.push('...');
    pages.push(total);
    return pages;
  }

  onFilterChange(): void {
    this.page = 1;
  }

  onPageSizeChange(): void {
    this.page = 1;
  }

  resetFilters(): void {
    this.searchQuery = '';
    this.statusFilter = 'all';
    this.page = 1;
  }

  setPage(p: number): void {
    if (p < 1 || p > this.totalPages) return;
    this.page = p;
  }

  headerButtons: PageHeaderButton[] = [
    {
      text: 'New Category',
      icon: 'add',
      routerLink: '/products/console/categories/create',
      isPrimary: true
    },
    {
      text: 'Back to Products',
      icon: 'arrow_back',
      routerLink: '/products/console'
    }
  ];

  constructor(private api: ApiService) {}

  ngOnInit(): void {
    this.loadCategories();
  }

  loadCategories(): void {
    this.isLoading = true;
    this.api.get<any>('ProductsApi/categories').subscribe({
      next: (res) => {
        this.isLoading = false;
        this.categories = res?.data || [];
      },
      error: () => {
        this.isLoading = false;
      }
    });
  }
}
