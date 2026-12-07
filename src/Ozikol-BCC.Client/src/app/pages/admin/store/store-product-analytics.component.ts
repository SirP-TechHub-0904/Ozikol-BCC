import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { StoreAnalyticsHeaderComponent, StoreDateFilter } from './store-analytics-header.component';

/**
 * Tab 3 of the 4-Page Store Analytics & Operations Suite (/store/console/product-analytics):
 * "Product Analytics" — Top-selling products with period-over-period growth %,
 * Category revenue share bars, and Low-Selling / Zero-Sale published products needing attention.
 * All KPI cards, category bars, pills, and product rows click through to filtered catalog/details views.
 */
@Component({
  selector: 'app-store-product-analytics',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, StoreAnalyticsHeaderComponent],
  template: `
    <div class="store-analytics-page">
      <app-store-analytics-header
        activeTab="products"
        title="Product Analytics"
        subtitle="Top-selling catalog winners, category revenue share, and low or zero-sale products that need promotion or bundling."
        icon="inventory_2"
        [comparisonLabel]="comparisonLabel"
        defaultPreset="30d"
        (dateRangeChanged)="onDateRangeChanged($event)"
      ></app-store-analytics-header>

      <!-- 4 Clickable Catalog Performance KPI Cards -->
      <div class="prod-kpi-grid">
        <a
          routerLink="/store/console/products"
          [queryParams]="{ status: 1 }"
          class="kpi-card clickable"
          title="View all published store products"
        >
          <span class="kpi-lbl">Published Products</span>
          <div class="kpi-val">{{ summary.publishedProducts }}</div>
          <span class="kpi-sub">Total catalog: {{ summary.totalProducts }} items → View list</span>
        </a>

        <a
          routerLink="/store/console/products"
          [queryParams]="{ stockFilter: 'selling' }"
          class="kpi-card clickable"
          title="View products with active sales"
        >
          <span class="kpi-lbl">Units Sold in Range</span>
          <div class="kpi-val">{{ summary.unitsSold }}</div>
          <span class="kpi-sub">Across {{ summary.distinctProductsSold }} selling items → View list</span>
        </a>

        <a
          routerLink="/store/console/products"
          [queryParams]="{ stockFilter: 'selling' }"
          class="kpi-card clickable"
          title="View actively selling products"
        >
          <span class="kpi-lbl">Active Selling Rate</span>
          <div class="kpi-val">{{ activeCatalogPct }}%</div>
          <span class="kpi-sub">Share of published items with ≥1 sale → View list</span>
        </a>

        <a
          routerLink="/store/console/products"
          [queryParams]="{ status: 1, stockFilter: 'zero-sale' }"
          class="kpi-card clickable"
          [class.warn]="summary.zeroSaleProductsCount > 0"
          title="View published products with zero sales"
        >
          <span class="kpi-lbl">Zero-Sale Published Items</span>
          <div class="kpi-val">{{ summary.zeroSaleProductsCount }}</div>
          <span class="kpi-sub">Click to view zero-sale items in catalog</span>
        </a>
      </div>

      <!-- Row 2: Top Selling Products + Category Revenue Share -->
      <div class="prod-split-grid">
        <!-- Top Selling Leaderboard -->
        <div class="panel-card">
          <div class="panel-head">
            <div>
              <h3>
                <span class="material-symbols-outlined">emoji_events</span> Top Selling Products
                <span class="count-pill" *ngIf="topSelling.length > 0">{{ displayedTopSelling.length }} of {{ topSelling.length }}</span>
              </h3>
              <p class="panel-sub">Ranked by net item revenue in selected date range ({{ comparisonLabel }})</p>
            </div>
            <div class="panel-tools">
              <select class="page-size-sel" [(ngModel)]="topLimit" title="Filter number of top selling products">
                <option [ngValue]="10">Top 10</option>
                <option [ngValue]="20">Top 20</option>
                <option [ngValue]="50">Top 50</option>
                <option [ngValue]="0">All Selling ({{ topSelling.length }})</option>
              </select>
              <a routerLink="/store/console/products" class="panel-link">Full Catalog</a>
            </div>
          </div>

          <div *ngIf="topSelling.length === 0" class="empty-box">
            <span class="material-symbols-outlined">shopping_bag</span>
            <p>No product sales recorded in this date window.</p>
            <small>Try switching the date range above to 7D, 30D, or 90D.</small>
          </div>

          <div class="table-wrap" *ngIf="topSelling.length > 0">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width: 44px;">#</th>
                  <th class="sortable" (click)="sortTop('title')">
                    Product <span class="sort-ind">{{ getSortIcon(topSortCol, topSortDir, 'title') }}</span>
                  </th>
                  <th class="sortable" (click)="sortTop('categoryTitle')">
                    Category <span class="sort-ind">{{ getSortIcon(topSortCol, topSortDir, 'categoryTitle') }}</span>
                  </th>
                  <th class="text-right sortable" (click)="sortTop('qtySold')">
                    Qty Sold <span class="sort-ind">{{ getSortIcon(topSortCol, topSortDir, 'qtySold') }}</span>
                  </th>
                  <th class="text-right sortable" (click)="sortTop('revenue')">
                    Revenue <span class="sort-ind">{{ getSortIcon(topSortCol, topSortDir, 'revenue') }}</span>
                  </th>
                  <th class="text-right sortable" (click)="sortTop('growthPct')">
                    Growth <span class="sort-ind">{{ getSortIcon(topSortCol, topSortDir, 'growthPct') }}</span>
                  </th>
                  <th class="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let p of displayedTopSelling; let i = index">
                  <td>
                    <span class="rank-badge" [class.top3]="i < 3">{{ i + 1 }}</span>
                  </td>
                  <td>
                    <a [routerLink]="['/store/console/products/details', p.productId]" class="prod-cell">
                      <img *ngIf="p.coverImageUrl" [src]="p.coverImageUrl" [alt]="p.title" class="prod-thumb" />
                      <div *ngIf="!p.coverImageUrl" class="prod-thumb placeholder">
                        <span class="material-symbols-outlined">inventory_2</span>
                      </div>
                      <div class="prod-meta">
                        <strong>{{ p.title }}</strong>
                        <small>{{ currencySymbol }}{{ p.unitPrice | number:'1.2-2' }} unit</small>
                      </div>
                    </a>
                  </td>
                  <td>
                    <a routerLink="/store/console/products" [queryParams]="{ categoryName: p.categoryTitle }" class="cat-pill clickable-pill">
                      {{ p.categoryTitle }}
                    </a>
                  </td>
                  <td class="text-right">
                    <strong>{{ p.qtySold }}</strong>
                    <div class="muted-xs">Prev: {{ p.prevQtySold }}</div>
                  </td>
                  <td class="text-right">
                    <strong>{{ currencySymbol }}{{ p.revenue | number:'1.2-2' }}</strong>
                  </td>
                  <td class="text-right">
                    <span class="delta-pill" [class.pos]="p.growthPct > 0" [class.neg]="p.growthPct < 0">
                      {{ p.growthPct > 0 ? '+' : '' }}{{ p.growthPct }}%
                    </span>
                  </td>
                  <td class="text-right">
                    <div class="action-pills">
                      <a
                        routerLink="/store/console/orders"
                        [queryParams]="{ productId: p.productId, productName: p.title, startDate: activeStartDate, endDate: activeEndDate }"
                        class="act-btn"
                        title="View all orders containing this product"
                      >
                        <span class="material-symbols-outlined">receipt_long</span> Orders
                      </a>
                      <a [routerLink]="['/store/console/products/details', p.productId]" class="act-btn" title="View Product Details">
                        <span class="material-symbols-outlined">visibility</span> Details
                      </a>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Category Revenue Share (Clickable Category Bars) -->
        <div class="panel-card">
          <div class="panel-head">
            <div>
              <h3><span class="material-symbols-outlined">category</span> Revenue by Category</h3>
              <p class="panel-sub">Click any category to view its products</p>
            </div>
            <a routerLink="/store/console/categories" class="panel-link">Categories</a>
          </div>

          <div *ngIf="categoryShare.length === 0" class="empty-box">
            <span class="material-symbols-outlined">donut_small</span>
            <p>No category revenue in selected range.</p>
          </div>

          <div class="cat-bars-list" *ngIf="categoryShare.length > 0">
            <a
              class="cat-bar-item clickable-cat"
              *ngFor="let c of categoryShare"
              routerLink="/store/console/products"
              [queryParams]="{ categoryName: c.category }"
            >
              <div class="cat-bar-top">
                <strong>{{ c.category }}</strong>
                <span>{{ currencySymbol }}{{ c.revenue | number:'1.2-2' }} ({{ c.sharePct }}%)</span>
              </div>
              <div class="cat-track">
                <div class="cat-fill" [style.width.%]="c.sharePct"></div>
              </div>
              <small class="muted-xs">{{ c.unitsSold }} {{ c.unitsSold === 1 ? 'unit' : 'units' }} sold</small>
            </a>
          </div>
        </div>
      </div>

      <!-- Row 3: Low-Selling & Zero-Sale Published Products ("Needs Attention") -->
      <div class="panel-card">
        <div class="panel-head">
          <div>
            <h3>
              <span class="material-symbols-outlined">trending_down</span>
              Low-Selling &amp; Zero-Sale Products (Needs Attention)
              <span class="count-pill">{{ filteredLowSelling.length }} of {{ lowSelling.length }}</span>
            </h3>
            <p class="panel-sub">Published items with 0–2 units sold in this date range — click any column header to sort</p>
          </div>
          <div class="panel-tools">
            <input
              type="search"
              class="table-search"
              [(ngModel)]="lowSearch"
              (ngModelChange)="lowPage = 1"
              placeholder="Search product or category..."
            />
            <select class="page-size-sel" [(ngModel)]="lowSalesFilter" (ngModelChange)="lowPage = 1" title="Filter zero-sale vs low-selling items">
              <option value="all">All (Zero + Low-Selling)</option>
              <option value="zero">Zero-Sale Only (0 sold)</option>
              <option value="low">Low-Selling Only (1–2 sold)</option>
            </select>
            <select class="page-size-sel" [(ngModel)]="lowPageSize" (ngModelChange)="lowPage = 1" title="Rows per page">
              <option [ngValue]="10">Top 10</option>
              <option [ngValue]="20">Top 20</option>
              <option [ngValue]="50">Top 50</option>
              <option [ngValue]="100">Top 100</option>
              <option [ngValue]="0">Show All ({{ filteredLowSelling.length }})</option>
            </select>
            <a routerLink="/store/console/products" [queryParams]="{ status: 1, stockFilter: 'zero-sale' }" class="panel-link">View All Zero-Sale</a>
          </div>
        </div>

        <div *ngIf="lowSelling.length === 0" class="empty-box">
          <span class="material-symbols-outlined">verified</span>
          <p>Every published product has strong sales velocity in this date range.</p>
        </div>

        <div class="table-wrap" *ngIf="lowSelling.length > 0">
          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 48px;">S/N</th>
                <th class="sortable" (click)="sortLow('title')">
                  Product <span class="sort-ind">{{ getSortIcon(lowSortCol, lowSortDir, 'title') }}</span>
                </th>
                <th class="sortable" (click)="sortLow('categoryTitle')">
                  Category <span class="sort-ind">{{ getSortIcon(lowSortCol, lowSortDir, 'categoryTitle') }}</span>
                </th>
                <th class="text-right sortable" (click)="sortLow('price')">
                  Price <span class="sort-ind">{{ getSortIcon(lowSortCol, lowSortDir, 'price') }}</span>
                </th>
                <th class="text-right sortable" (click)="sortLow('qtySold')">
                  Qty Sold <span class="sort-ind">{{ getSortIcon(lowSortCol, lowSortDir, 'qtySold') }}</span>
                </th>
                <th class="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let p of pagedLowSelling; let i = index">
                <td class="muted-xs">{{ lowPageStartIndex + i + 1 }}</td>
                <td>
                  <a [routerLink]="['/store/console/products/details', p.productId]" class="prod-cell">
                    <img *ngIf="p.coverImageUrl" [src]="p.coverImageUrl" [alt]="p.title" class="prod-thumb" />
                    <div *ngIf="!p.coverImageUrl" class="prod-thumb placeholder">
                      <span class="material-symbols-outlined">inventory_2</span>
                    </div>
                    <div class="prod-meta">
                      <strong>{{ p.title }}</strong>
                      <small *ngIf="p.isFeatured" class="feat-tag">Featured</small>
                    </div>
                  </a>
                </td>
                <td>
                  <a routerLink="/store/console/products" [queryParams]="{ categoryName: p.categoryTitle }" class="cat-pill clickable-pill">
                    {{ p.categoryTitle }}
                  </a>
                </td>
                <td class="text-right"><strong>{{ currencySymbol }}{{ p.price | number:'1.2-2' }}</strong></td>
                <td class="text-right">
                  <span class="low-pill" [class.zero]="p.qtySold === 0">
                    {{ p.qtySold === 0 ? '0 sold' : (p.qtySold + ' sold') }}
                  </span>
                </td>
                <td class="text-right">
                  <div class="action-pills">
                    <a
                      *ngIf="p.qtySold > 0"
                      routerLink="/store/console/orders"
                      [queryParams]="{ productId: p.productId, productName: p.title, startDate: activeStartDate, endDate: activeEndDate }"
                      class="act-btn"
                      title="View orders containing this product"
                    >
                      <span class="material-symbols-outlined">receipt_long</span> Orders
                    </a>
                    <a [routerLink]="['/store/console/products/details', p.productId]" class="act-btn" title="View Product Details">
                      <span class="material-symbols-outlined">visibility</span> Details
                    </a>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>

          <div class="pager-bar" *ngIf="lowPageSize > 0 && filteredLowSelling.length > lowPageSize">
            <span class="muted-xs">
              Showing {{ lowPageStartIndex + 1 }}–{{ Math.min(lowPageStartIndex + lowPageSize, filteredLowSelling.length) }} of {{ filteredLowSelling.length }} products
            </span>
            <div class="pager-btns">
              <button type="button" class="pg-btn" [disabled]="lowPage <= 1" (click)="lowPage = lowPage - 1">Prev</button>
              <span class="pg-info">Page {{ lowPage }} / {{ lowTotalPages }}</span>
              <button type="button" class="pg-btn" [disabled]="lowPage >= lowTotalPages" (click)="lowPage = lowPage + 1">Next</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .store-analytics-page { display: flex; flex-direction: column; gap: 16px; width: 100%; padding: 0 4px 40px; box-sizing: border-box; }

    .prod-kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
    @media (max-width: 980px) { .prod-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 500px) { .prod-kpi-grid { grid-template-columns: 1fr; } }

    .kpi-card {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 13px; padding: 16px;
      display: flex; flex-direction: column; gap: 5px; text-decoration: none; color: inherit; transition: all 0.15s;
    }
    .kpi-card.clickable { cursor: pointer; }
    .kpi-card.clickable:hover { border-color: #0050e5; transform: translateY(-2px); box-shadow: 0 6px 16px rgba(0,80,229,0.08); }
    .kpi-card.warn { border-color: #fde68a; background: linear-gradient(180deg, #fffbeb 0%, #ffffff 70%); }
    .kpi-lbl { font-size: 12px; font-weight: 700; color: #64748b; }
    .kpi-val { font-size: 24px; font-weight: 800; color: #0f172a; }
    .kpi-sub { font-size: 12px; color: #64748b; }

    .prod-split-grid { display: grid; grid-template-columns: 1.75fr 1fr; gap: 16px; }
    @media (max-width: 1040px) { .prod-split-grid { grid-template-columns: 1fr; } }

    .panel-card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px; display: flex; flex-direction: column; gap: 14px; min-width: 0; }
    .panel-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; flex-wrap: wrap; }
    .panel-head h3 { margin: 0; font-size: 15px; font-weight: 800; color: #0f172a; display: flex; align-items: center; gap: 7px; }
    .panel-head h3 .material-symbols-outlined { font-size: 20px; color: #0050e5; }
    .panel-sub { margin: 3px 0 0; font-size: 12px; color: #64748b; }
    .panel-link { font-size: 12.5px; font-weight: 700; color: #0050e5; text-decoration: none; white-space: nowrap; }
    .panel-link:hover { text-decoration: underline; }

    .empty-box {
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      text-align: center; padding: 26px 14px; color: #64748b; gap: 6px; background: #f8fafc; border-radius: 10px;
    }
    .empty-box .material-symbols-outlined { font-size: 28px; color: #94a3b8; }
    .empty-box p { margin: 0; font-size: 13px; font-weight: 700; color: #334155; }
    .empty-box small { font-size: 12px; color: #64748b; }

    .table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; width: 100%; }
    .data-table { width: 100%; border-collapse: collapse; font-size: 13px; min-width: 580px; }
    .data-table th {
      text-align: left; padding: 9px 10px; color: #64748b; font-size: 11px; font-weight: 800;
      text-transform: uppercase; letter-spacing: 0.04em; border-bottom: 1px solid #e2e8f0; white-space: nowrap;
    }
    .data-table td { padding: 10px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
    .text-right { text-align: right !important; }
    .muted-xs { font-size: 11px; color: #64748b; }

    .rank-badge {
      display: inline-flex; width: 24px; height: 24px; border-radius: 6px;
      align-items: center; justify-content: center; font-size: 11.5px; font-weight: 800;
      background: #f1f5f9; color: #475569;
    }
    .rank-badge.top3 { background: #0050e5; color: #ffffff; }

    .prod-cell { display: inline-flex; align-items: center; gap: 10px; text-decoration: none; color: inherit; }
    .prod-cell:hover strong { color: #0050e5; text-decoration: underline; }
    .prod-thumb { width: 38px; height: 38px; border-radius: 8px; object-fit: cover; border: 1px solid #e2e8f0; flex-shrink: 0; }
    .prod-thumb.placeholder { display: flex; align-items: center; justify-content: center; background: #f8fafc; color: #94a3b8; }
    .prod-thumb.placeholder .material-symbols-outlined { font-size: 18px; }
    .prod-meta { display: flex; flex-direction: column; gap: 2px; }
    .prod-meta strong { font-size: 13px; color: #0f172a; transition: color 0.15s; }
    .prod-meta small { font-size: 11px; color: #64748b; }
    .feat-tag { color: #0050e5 !important; font-weight: 700; }

    .cat-pill {
      display: inline-block; padding: 3px 8px; border-radius: 999px;
      background: #f1f5f9; color: #334155; font-size: 11.5px; font-weight: 600; white-space: nowrap; text-decoration: none;
    }
    .clickable-pill:hover { background: rgba(0,80,229,0.1); color: #0050e5; }
    .delta-pill { font-size: 11px; font-weight: 800; padding: 2px 7px; border-radius: 999px; background: #f1f5f9; color: #475569; }
    .delta-pill.pos { background: #dcfce7; color: #15803d; }
    .delta-pill.neg { background: #fee2e2; color: #b91c1c; }

    /* Category Bars */
    .cat-bars-list { display: flex; flex-direction: column; gap: 10px; }
    .cat-bar-item { display: flex; flex-direction: column; gap: 5px; text-decoration: none; color: inherit; padding: 6px 8px; border-radius: 8px; transition: background 0.15s; }
    .clickable-cat:hover { background: #f8fafc; }
    .clickable-cat:hover .cat-bar-top strong { color: #0050e5; }
    .cat-bar-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 12.5px; }
    .cat-bar-top strong { color: #0f172a; }
    .cat-bar-top span { font-weight: 700; color: #334155; }
    .cat-track { height: 9px; background: #f1f5f9; border-radius: 999px; overflow: hidden; }
    .cat-fill { height: 100%; background: #0050e5; border-radius: 999px; min-width: 3px; }

    /* Low Selling Table */
    .low-pill {
      display: inline-block; padding: 3px 8px; border-radius: 999px;
      background: #fef3c7; color: #b45309; font-size: 11px; font-weight: 800;
    }
    .low-pill.zero { background: #fee2e2; color: #dc2626; }

    .action-pills { display: inline-flex; align-items: center; gap: 6px; justify-content: flex-end; flex-wrap: nowrap; }
    .act-btn {
      display: inline-flex; align-items: center; gap: 4px; padding: 5px 9px; border-radius: 7px;
      border: 1px solid #cbd5e1; background: #ffffff; color: #0f172a;
      font-size: 11.5px; font-weight: 700; text-decoration: none; transition: all 0.15s; white-space: nowrap;
    }
    .act-btn:hover { border-color: #0050e5; color: #0050e5; background: rgba(0,80,229,0.04); }
    .act-btn .material-symbols-outlined { font-size: 14px; }

    /* Sortable Headers, Search & Pagination */
    th.sortable { cursor: pointer; user-select: none; white-space: nowrap; }
    th.sortable:hover { color: #0050e5; }
    .sort-ind { display: inline-block; margin-left: 4px; font-size: 11px; color: #0050e5; }
    .count-pill {
      display: inline-flex; align-items: center; padding: 2px 9px; border-radius: 999px;
      background: #eff6ff; color: #0050e5; font-size: 11.5px; font-weight: 700; margin-left: 6px;
    }
    .panel-tools { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .table-search {
      padding: 7px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 12.5px; width: 220px; outline: none;
    }
    .table-search:focus { border-color: #0050e5; }
    .page-size-sel {
      padding: 7px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 12.5px; background: #fff; color: #0f172a; font-weight: 600;
    }
    .pager-bar {
      display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;
      padding: 12px 4px 2px; border-top: 1px solid #f1f5f9; margin-top: 8px;
    }
    .pager-btns { display: flex; align-items: center; gap: 8px; }
    .pg-btn {
      padding: 5px 12px; border-radius: 7px; border: 1px solid #cbd5e1; background: #fff;
      font-size: 12px; font-weight: 700; color: #0f172a; cursor: pointer;
    }
    .pg-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .pg-btn:not(:disabled):hover { border-color: #0050e5; color: #0050e5; }
    .pg-info { font-size: 12px; font-weight: 700; color: #475569; }

    @media (max-width: 640px) {
      .panel-card { padding: 14px; }
      .kpi-card { padding: 14px; }
      .kpi-val { font-size: 20px; }
      .table-search { width: 100%; }
    }
  `]
})
export class StoreProductAnalyticsComponent {
  isLoading = true;
  currencySymbol = '';
  currencyCode = '';
  comparisonLabel = 'vs. Prev Period';

  summary = {
    totalProducts: 0,
    publishedProducts: 0,
    unitsSold: 0,
    distinctProductsSold: 0,
    zeroSaleProductsCount: 0
  };

  topSelling: any[] = [];
  lowSelling: any[] = [];
  categoryShare: any[] = [];
  Math = Math;

  // Sorting & Pagination State
  topSortCol: string = 'revenue';
  topSortDir: 'asc' | 'desc' = 'desc';
  topLimit: number = 10;

  lowSortCol: string = 'qtySold';
  lowSortDir: 'asc' | 'desc' = 'asc';
  lowSalesFilter: 'all' | 'zero' | 'low' = 'all';
  lowSearch: string = '';
  lowPage: number = 1;
  lowPageSize: number = 20;
  activeStartDate: string = '';
  activeEndDate: string = '';

  constructor(private api: ApiService) {}

  get activeCatalogPct(): number {
    if (!this.summary.publishedProducts) return 0;
    return Math.round((this.summary.distinctProductsSold / this.summary.publishedProducts) * 1000) / 10;
  }

  get sortedTopSelling(): any[] {
    return this.sortList(this.topSelling, this.topSortCol, this.topSortDir);
  }

  get displayedTopSelling(): any[] {
    const list = this.sortedTopSelling;
    return this.topLimit > 0 ? list.slice(0, this.topLimit) : list;
  }

  get filteredLowSelling(): any[] {
    let base = this.lowSelling;
    if (this.lowSalesFilter === 'zero') {
      base = base.filter(p => (Number(p.qtySold) || 0) === 0);
    } else if (this.lowSalesFilter === 'low') {
      base = base.filter(p => (Number(p.qtySold) || 0) > 0 && (Number(p.qtySold) || 0) <= 2);
    }
    const q = (this.lowSearch || '').trim().toLowerCase();
    if (q) {
      base = base.filter(p =>
        String(p.title || '').toLowerCase().includes(q) ||
        String(p.categoryTitle || '').toLowerCase().includes(q));
    }
    return this.sortList(base, this.lowSortCol, this.lowSortDir);
  }

  get lowTotalPages(): number {
    if (!this.lowPageSize || this.lowPageSize <= 0) return 1;
    return Math.max(1, Math.ceil(this.filteredLowSelling.length / this.lowPageSize));
  }

  get lowPageStartIndex(): number {
    if (!this.lowPageSize || this.lowPageSize <= 0) return 0;
    const clamped = Math.min(Math.max(1, this.lowPage), this.lowTotalPages);
    return (clamped - 1) * this.lowPageSize;
  }

  get pagedLowSelling(): any[] {
    const list = this.filteredLowSelling;
    if (!this.lowPageSize || this.lowPageSize <= 0) return list;
    return list.slice(this.lowPageStartIndex, this.lowPageStartIndex + this.lowPageSize);
  }

  sortTop(col: string): void {
    if (this.topSortCol === col) {
      this.topSortDir = this.topSortDir === 'asc' ? 'desc' : 'asc';
    } else {
      this.topSortCol = col;
      this.topSortDir = col === 'title' || col === 'categoryTitle' ? 'asc' : 'desc';
    }
  }

  sortLow(col: string): void {
    if (this.lowSortCol === col) {
      this.lowSortDir = this.lowSortDir === 'asc' ? 'desc' : 'asc';
    } else {
      this.lowSortCol = col;
      this.lowSortDir = col === 'title' || col === 'categoryTitle' ? 'asc' : 'desc';
    }
    this.lowPage = 1;
  }

  getSortIcon(activeCol: string, dir: 'asc' | 'desc', col: string): string {
    if (activeCol !== col) return '↕';
    return dir === 'asc' ? '▲' : '▼';
  }

  private sortList(items: any[], col: string, dir: 'asc' | 'desc'): any[] {
    const mult = dir === 'asc' ? 1 : -1;
    return [...items].sort((a, b) => {
      const av = a?.[col];
      const bv = b?.[col];
      if (typeof av === 'number' || typeof bv === 'number') {
        return ((Number(av) || 0) - (Number(bv) || 0)) * mult;
      }
      return String(av ?? '').localeCompare(String(bv ?? ''), undefined, { sensitivity: 'base' }) * mult;
    });
  }

  onDateRangeChanged(filter: StoreDateFilter): void {
    this.activeStartDate = filter.startDate;
    this.activeEndDate = filter.endDate;
    this.loadProductAnalytics(filter.startDate, filter.endDate);
  }

  loadProductAnalytics(startDate: string, endDate: string): void {
    this.isLoading = true;
    const qs = `startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`;
    this.api.get<any>(`StoreAnalyticsApi/products?${qs}`).subscribe({
      next: (res) => {
        if (res?.isSuccess && res.data) {
          const d = res.data;
          this.currencySymbol = d.currencySymbol || '';
          this.currencyCode = d.currencyCode || '';
          this.comparisonLabel = d.window?.comparisonLabel || 'vs. Previous';
          this.summary = { ...this.summary, ...(d.summary || {}) };
          this.topSelling = d.topSelling || [];
          this.lowSelling = d.lowSelling || [];
          this.categoryShare = d.categoryShare || [];
        }
        this.isLoading = false;
      },
      error: () => {
        this.isLoading = false;
      }
    });
  }
}
