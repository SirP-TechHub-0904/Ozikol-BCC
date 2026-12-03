import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { TermPipe } from '../../../core/pipes/term.pipe';

/**
 * Dedicated Store Customers CRM Directory (/store/console/customers).
 * Isolated from internal Staff/Member directory and Workforce rotas per Rule 28.
 * Supports deep-link ?search= query parameter from Store Analytics.
 */
@Component({
  selector: 'app-store-customers',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TermPipe],
  template: `
    <div class="store-customers-page">
      <!-- Canonical Page Header Card -->
      <div class="page-header">
        <div class="header-left">
          <div class="breadcrumb">
            <a routerLink="/admin/dashboard">Command Center</a>
            <span class="sep">/</span>
            <a routerLink="/store/console">Store</a>
            <span class="sep">/</span>
            <span class="current">{{ 'customers' | term }}</span>
          </div>
          <div class="title-row">
            <span class="material-symbols-outlined header-icon">group</span>
            <h1>Store {{ 'customers' | term }}</h1>
            <span class="badge-suite">SUITE: STORE</span>
          </div>
          <p class="subtitle">View all registered buyers and guest checkout shoppers, total spend, order counts, and recent delivery postal codes.</p>
        </div>
        <div class="header-right">
          <a routerLink="/store/console/customer-analytics" class="btn-outline-hdr">
            <span class="material-symbols-outlined">bar_chart</span>
            <span>{{ 'customer' | term }} Analytics</span>
          </a>
        </div>
      </div>

      <div class="toolbar">
        <div class="search-wrap">
          <span class="material-symbols-outlined">search</span>
          <input type="text" [(ngModel)]="search" (keyup.enter)="loadCustomers()" [placeholder]="'Search ' + ('customers' | term).toLowerCase() + ' by name, email, or phone...'" />
          <button *ngIf="search" type="button" class="btn-clear-inline" (click)="clearSearch()">✕</button>
        </div>
        <button type="button" class="btn-search" (click)="loadCustomers()">Search</button>
      </div>

      <div class="table-card">
        <div *ngIf="!isLoading && customers.length === 0" class="empty-state">
          No store {{ ('customers' | term).toLowerCase() }} match your search.
        </div>
        <table class="cust-table" *ngIf="customers.length > 0">
          <thead>
            <tr>
              <th>{{ 'customer' | term }}</th>
              <th>Contact</th>
              <th>Type</th>
              <th>Postal Code</th>
              <th>Orders</th>
              <th>Total Spent</th>
              <th>Last Order</th>
              <th style="text-align: right;">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let c of customers">
              <td><strong>{{ c.name }}</strong></td>
              <td>
                <div>{{ c.email }}</div>
                <small *ngIf="c.phone">{{ c.phone }}</small>
              </td>
              <td>
                <span class="type-badge" [class.reg]="c.isRegistered">{{ c.isRegistered ? 'Registered' : 'Guest' }}</span>
              </td>
              <td>{{ c.postalCode || '—' }}</td>
              <td>
                <a [routerLink]="['/store/console/orders']" [queryParams]="{ search: c.email || c.name }" class="orders-count-link">
                  {{ c.orderCount }} {{ c.orderCount === 1 ? 'order' : 'orders' }}
                </a>
              </td>
              <td><strong>{{ currencySymbol }}{{ c.totalSpent | number:'1.2-2' }}</strong></td>
              <td>{{ c.lastOrderUtc ? (c.lastOrderUtc | date:'mediumDate') : '—' }}</td>
              <td style="text-align: right;">
                <a [routerLink]="['/store/console/orders']" [queryParams]="{ search: c.email || c.name }" class="btn-row-act">
                  <span class="material-symbols-outlined">receipt_long</span> View Orders
                </a>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  `,
  styles: [`
    .store-customers-page { display: flex; flex-direction: column; gap: 18px; width: 100%; padding: 0 4px 40px 4px; box-sizing: border-box; }
    .page-header { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; background: #ffffff; padding: 18px 22px; border-radius: 14px; border: 1px solid #e2e8f0; box-shadow: 0 2px 10px rgba(0,0,0,0.02); }
    .header-left { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .breadcrumb { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #64748b; }
    .breadcrumb a { color: #0050e5; text-decoration: none; font-weight: 500; }
    .breadcrumb .sep { color: #cbd5e1; }
    .breadcrumb .current { color: #0f172a; font-weight: 600; }
    .title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .header-icon { color: #0050e5; font-size: 26px; }
    .title-row h1 { margin: 0; font-size: 22px; font-weight: 800; color: #0f172a; }
    .badge-suite { background: rgba(0,80,229,0.08); color: #0050e5; font-size: 11px; font-weight: 700; padding: 3px 10px; border-radius: 999px; letter-spacing: 0.04em; }
    .subtitle { margin: 0; font-size: 13px; color: #64748b; }
    .btn-outline-hdr { display: inline-flex; align-items: center; gap: 6px; padding: 9px 14px; border-radius: 9px; border: 1px solid #cbd5e1; background: #fff; color: #0f172a; font-size: 13px; font-weight: 700; text-decoration: none; }
    .btn-outline-hdr:hover { border-color: #0050e5; color: #0050e5; }
    .btn-outline-hdr .material-symbols-outlined { font-size: 18px; color: #0050e5; }
    .toolbar { display: flex; gap: 10px; flex-wrap: wrap; }
    .search-wrap { flex: 1; min-width: 240px; display: flex; align-items: center; gap: 8px; background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 8px 12px; }
    .search-wrap input { border: none; outline: none; flex: 1; font-size: 13px; }
    .btn-clear-inline { background: none; border: none; color: #94a3b8; cursor: pointer; font-size: 14px; }
    .btn-search { background: #0050e5; color: #fff; border: none; border-radius: 10px; padding: 10px 18px; font-weight: 700; font-size: 13px; cursor: pointer; }
    .table-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; overflow-x: auto; -webkit-overflow-scrolling: touch; }
    .empty-state { padding: 40px; text-align: center; color: #64748b; font-size: 13.5px; }
    .cust-table { width: 100%; border-collapse: collapse; font-size: 13px; min-width: 640px; }
    .cust-table th { text-align: left; padding: 12px 14px; font-size: 11.5px; text-transform: uppercase; color: #64748b; border-bottom: 1px solid #e2e8f0; white-space: nowrap; }
    .cust-table td { padding: 12px 14px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
    .cust-table small { color: #64748b; }
    .type-badge { font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 999px; background: #f1f5f9; color: #475569; }
    .type-badge.reg { background: rgba(0,80,229,0.1); color: #0050e5; }
    .orders-count-link { color: #0050e5; font-weight: 700; text-decoration: none; }
    .orders-count-link:hover { text-decoration: underline; }
    .btn-row-act { display: inline-flex; align-items: center; gap: 5px; padding: 6px 10px; border-radius: 7px; border: 1px solid #cbd5e1; background: #fff; color: #0f172a; font-size: 12px; font-weight: 700; text-decoration: none; white-space: nowrap; }
    .btn-row-act:hover { border-color: #0050e5; color: #0050e5; }
    .btn-row-act .material-symbols-outlined { font-size: 15px; }
  `]
})
export class StoreCustomersComponent implements OnInit {
  isLoading = true;
  currencySymbol = '';
  search = '';
  customers: any[] = [];

  constructor(private api: ApiService, private route: ActivatedRoute) {}

  ngOnInit(): void {
    this.route.queryParams.subscribe(p => {
      this.search = p['search'] ? String(p['search']) : '';
      this.loadCustomers();
    });
  }

  clearSearch(): void {
    this.search = '';
    this.loadCustomers();
  }

  loadCustomers(): void {
    this.isLoading = true;
    const qs = this.search.trim() ? `?search=${encodeURIComponent(this.search.trim())}` : '';
    this.api.get<any>(`StoreOrdersApi/customers${qs}`).subscribe({
      next: (res) => {
        if (res?.isSuccess && res.data) {
          this.currencySymbol = res.data.currencySymbol || '';
          this.customers = res.data.customers || [];
        }
        this.isLoading = false;
      },
      error: () => { this.isLoading = false; }
    });
  }
}
