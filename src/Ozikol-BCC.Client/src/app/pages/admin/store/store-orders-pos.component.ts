import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { TermPipe } from '../../../core/pipes/term.pipe';
import { canEditSubRole } from '../../../core/utils/user-role.utils';

/**
 * Combined Live Orders Queue & Walk-In Counter POS screen (/store/console/orders).
 * Features date range filtering, quick status pills, Table/Card view toggle,
 * pagination with items-per-page dropdown, lower-end operational summary bar,
 * and full Counter POS & Refund workflows.
 */
@Component({
  selector: 'app-store-orders-pos',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TermPipe],
  template: `
    <div class="orders-pos-page">
      <!-- Canonical Page Header Card -->
      <div class="page-header">
        <div class="header-left">
          <div class="breadcrumb">
            <a routerLink="/admin/dashboard">Command Center</a>
            <span class="sep">/</span>
            <a routerLink="/store/console">Store</a>
            <span class="sep">/</span>
            <span class="current">Live Orders &amp; Counter POS</span>
          </div>
          <div class="title-row">
            <span class="material-symbols-outlined header-icon">point_of_sale</span>
            <h1>Live Orders &amp; Counter POS</h1>
            <span class="badge-suite">SUITE: STORE</span>
          </div>
          <p class="subtitle">Process online orders, manage click &amp; collect pickups, issue refunds, and ring up walk-in counter sales with automatic inventory deduction.</p>
        </div>
        <div class="header-actions">
          <a routerLink="/store/console/transactions" class="btn-outline">
            <span class="material-symbols-outlined">account_balance_wallet</span>
            <span>Transactions History</span>
          </a>
        </div>
      </div>

      <!-- Mode Switch Tabs -->
      <div class="mode-tabs">
        <button type="button" class="mode-tab" [class.active]="activeTab === 'live'" (click)="activeTab = 'live'">
          <span class="material-symbols-outlined">receipt_long</span> Live Order Queue
        </button>
        <button type="button" class="mode-tab" [class.active]="activeTab === 'pos'" (click)="activeTab = 'pos'; loadPosProducts()">
          <span class="material-symbols-outlined">point_of_sale</span> Walk-In Counter POS
        </button>
      </div>

      <!-- LIVE PREPARING COUNTDOWN CARDS (Shown whenever 1+ orders are in Preparing stage) -->
      <div *ngIf="activeTab === 'live' && preparingOrders.length > 0" class="prep-strip-wrap">
        <div class="prep-strip-head">
          <div class="prep-strip-title">
            <span class="material-symbols-outlined prep-pulse-icon">skillet</span>
            <strong>Currently Preparing</strong>
            <span class="prep-count-badge">{{ preparingOrders.length }}</span>
          </div>
          <span class="prep-target-hint">Target prep time: {{ averagePrepTimeMinutes }} min</span>
        </div>

        <div class="prep-cards-grid">
          <div
            *ngFor="let po of preparingOrders"
            class="prep-card"
            [class.urgent]="getPrepState(po) === 'urgent'"
            [class.overdue]="getPrepState(po) === 'overdue'"
          >
            <div class="prep-card-top">
              <div class="prep-id-block">
                <span class="pickup-tag" *ngIf="po.pickupCode">#{{ po.pickupCode }}</span>
                <strong class="prep-order-num">{{ po.orderNumber }}</strong>
              </div>
              <span
                class="prep-timer-badge"
                [class.urgent]="getPrepState(po) === 'urgent'"
                [class.overdue]="getPrepState(po) === 'overdue'"
              >
                <span class="material-symbols-outlined">timer</span>
                <span>{{ formatPrepCountdown(po) }}</span>
              </span>
            </div>

            <div class="prep-progress-track">
              <div
                class="prep-progress-fill"
                [class.urgent]="getPrepState(po) === 'urgent'"
                [class.overdue]="getPrepState(po) === 'overdue'"
                [style.width.%]="getPrepProgressPct(po)"
              ></div>
            </div>

            <div class="prep-meta-row">
              <strong>{{ po.customerName || 'Walk-In Customer' }}</strong>
              <span class="prep-fulfill-pill">{{ formatFulfillment(po.fulfillmentType) }}</span>
            </div>

            <ul class="prep-items-list">
              <li *ngFor="let it of po.items">
                <span class="prep-qty">{{ it.quantity }}x</span>
                <span class="prep-item-name">{{ it.productTitle }}</span>
              </li>
            </ul>

            <div class="prep-note" *ngIf="po.customerOrderNotes">
              <span class="material-symbols-outlined">sticky_note_2</span>
              <span>{{ po.customerOrderNotes }}</span>
            </div>

            <div class="prep-card-actions">
              <button *ngIf="canEditPos" type="button" class="btn-prep-done" (click)="setStatus(po, 'Completed', true)">
                <span class="material-symbols-outlined">check_circle</span>
                <span>Mark Complete</span>
              </button>
              <a [routerLink]="['/store/console/orders/details', po.id]" class="btn-prep-details">Details</a>
            </div>
          </div>
        </div>
      </div>

      <!-- TAB 1: LIVE ORDER QUEUE -->
      <div *ngIf="activeTab === 'live'" class="live-queue-wrap">
        <!-- Quick Status Pills + Table/Card View Switch -->
        <div class="status-bar-card">
          <div class="status-pills-scroll">
            <button type="button" class="spill" [class.active]="statusFilter === ''" (click)="selectStatusPill('')">
              All <span class="sp-cnt">{{ statusCounts.all }}</span>
            </button>
            <button type="button" class="spill" [class.active]="statusFilter === 'Pending'" (click)="selectStatusPill('Pending')">
              Pending <span class="sp-cnt">{{ statusCounts.pending }}</span>
            </button>
            <button type="button" class="spill" [class.active]="statusFilter === 'Processing'" (click)="selectStatusPill('Processing')">
              Preparing <span class="sp-cnt">{{ statusCounts.processing }}</span>
            </button>
            <button type="button" class="spill" [class.active]="statusFilter === 'Completed'" (click)="selectStatusPill('Completed')">
              Completed <span class="sp-cnt">{{ statusCounts.completed }}</span>
            </button>
            <button type="button" class="spill" [class.active]="statusFilter === 'Refunded'" (click)="selectStatusPill('Refunded')">
              Refunded <span class="sp-cnt">{{ statusCounts.refunded }}</span>
            </button>
            <button type="button" class="spill" [class.active]="statusFilter === 'Cancelled'" (click)="selectStatusPill('Cancelled')">
              Cancelled <span class="sp-cnt">{{ statusCounts.cancelled }}</span>
            </button>
          </div>

          <div class="view-toggle" role="group" aria-label="View mode">
            <button type="button" class="vt-btn" [class.active]="viewMode === 'table'" (click)="viewMode = 'table'">
              <span class="material-symbols-outlined">table_rows</span> Table
            </button>
            <button type="button" class="vt-btn" [class.active]="viewMode === 'cards'" (click)="viewMode = 'cards'">
              <span class="material-symbols-outlined">grid_view</span> Cards
            </button>
          </div>
        </div>

        <!-- Date Range + Search + Channel Filter Bar -->
        <div class="filter-card">
          <div class="date-row">
            <div class="preset-group">
              <button type="button" class="preset-btn" [class.active]="datePreset === 'all'" (click)="applyDatePreset('all')">All</button>
              <button type="button" class="preset-btn" [class.active]="datePreset === 'today'" (click)="applyDatePreset('today')">Today</button>
              <button type="button" class="preset-btn" [class.active]="datePreset === '7d'" (click)="applyDatePreset('7d')">7D</button>
              <button type="button" class="preset-btn" [class.active]="datePreset === '30d'" (click)="applyDatePreset('30d')">30D</button>
            </div>

            <div class="date-inputs">
              <span class="date-lbl">From</span>
              <input type="date" [(ngModel)]="startDateFilter" (change)="onCustomDateChange()" class="date-input" />
              <span class="date-lbl">to</span>
              <input type="date" [(ngModel)]="endDateFilter" (change)="onCustomDateChange()" class="date-input" />
            </div>
          </div>

          <div class="filter-strip">
            <input
              type="text"
              [(ngModel)]="searchFilter"
              (keyup.enter)="onFilterChanged()"
              placeholder="Search order #, pickup code, name, email, or coupon..."
              class="filter-ctrl search-ctrl"
            />
            <select [(ngModel)]="statusFilter" (change)="onFilterChanged()" class="filter-ctrl">
              <option value="">All Statuses</option>
              <option value="ActionQueue">Action Queue (Pending + Prep)</option>
              <option value="ValidCommercial">Valid Commercial Orders</option>
              <option value="Pending">Pending</option>
              <option value="Processing">Preparing / Processing</option>
              <option value="Completed">Completed / Delivered</option>
              <option value="CouponUsed">Coupon Redeemed</option>
              <option value="Refunded">Refunded</option>
              <option value="Cancelled">Cancelled</option>
            </select>
            <select [(ngModel)]="channelFilter" (change)="onFilterChanged()" class="filter-ctrl">
              <option value="">All Channels</option>
              <option value="Online">Online Storefront</option>
              <option value="CounterPOS">Counter POS</option>
            </select>
            <button type="button" class="btn-outline" (click)="loadOrders()">
              <span class="material-symbols-outlined">refresh</span> Refresh
            </button>
            <button *ngIf="hasActiveFilters" type="button" class="btn-outline" (click)="clearAllFilters()">
              <span class="material-symbols-outlined">restart_alt</span> Clear
            </button>
          </div>
        </div>

        <div class="active-drill-banner" *ngIf="activeDrillSummary">
          <span>Filtered view: <strong>{{ activeDrillSummary }}</strong></span>
          <button type="button" class="link-btn" (click)="clearAllFilters()">Show all orders</button>
        </div>

        <div *ngIf="!isLoading && orders.length === 0" class="empty-card">
          <span class="material-symbols-outlined">inbox</span>
          <p>No orders match the current date range and filters.</p>
        </div>

        <!-- TABLE VIEW -->
        <div class="table-container" *ngIf="orders.length > 0 && viewMode === 'table'">
          <div class="table-scroll-wrap">
            <table class="orders-table">
              <thead>
                <tr>
                  <th style="width: 46px;">S/N</th>
                  <th>Order # &amp; Code</th>
                  <th>{{ 'customer' | term }}</th>
                  <th>Items Summary</th>
                  <th>Fulfillment / Pay</th>
                  <th class="text-right">Total</th>
                  <th>Status</th>
                  <th class="text-right">Quick Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let o of orders; let i = index">
                  <td class="muted-sm">{{ (page - 1) * pageSize + i + 1 }}</td>
                  <td>
                    <div class="ord-id-line">
                      <span class="pickup-chip" *ngIf="o.pickupCode">#{{ o.pickupCode }}</span>
                      <a [routerLink]="['/store/console/orders/details', o.id]" class="ord-num-link">{{ o.orderNumber }}</a>
                    </div>
                    <div class="sub-line">{{ o.createdAtUtc | date:'dd MMM, HH:mm' }} · {{ o.orderChannel === 'CounterPOS' ? 'Counter POS' : 'Online' }}</div>
                  </td>
                  <td>
                    <a [routerLink]="['/store/console/customers']" [queryParams]="{ search: o.customerEmail || o.customerName }" class="cust-link">
                      <strong>{{ o.customerName }}</strong>
                    </a>
                    <div class="sub-line">{{ o.customerEmail }}</div>
                  </td>
                  <td>
                    <div class="items-inline">{{ formatItemsPreview(o.items) }}</div>
                    <div *ngIf="o.couponCode" class="coupon-mini">{{ o.couponCode }} (-{{ currencySymbol }}{{ o.discountAmount | number:'1.2-2' }})</div>
                  </td>
                  <td>
                    <span class="channel-chip">{{ formatFulfillment(o.fulfillmentType) }}</span>
                    <div class="sub-line">{{ o.paymentProvider || o.paymentMethod }} ({{ o.paymentStatus }})</div>
                  </td>
                  <td class="text-right">
                    <strong>{{ currencySymbol }}{{ o.totalAmount | number:'1.2-2' }}</strong>
                    <div class="refund-tag" *ngIf="o.refundedAmount > 0">Refunded: {{ currencySymbol }}{{ o.refundedAmount | number:'1.2-2' }}</div>
                  </td>
                  <td>
                    <span class="status-pill" [attr.data-status]="o.orderStatus">{{ o.orderStatus }}</span>
                  </td>
                  <td class="text-right">
                    <div class="row-actions">
                      <button *ngIf="canEditPos && o.orderStatus === 'Pending'" type="button" class="act-btn primary" (click)="setStatus(o, 'Processing', false)">Accept</button>
                      <button *ngIf="canEditPos && o.orderStatus !== 'Completed' && o.orderStatus !== 'Cancelled' && o.orderStatus !== 'Refunded'" type="button" class="act-btn success" (click)="setStatus(o, 'Completed', true)">Complete</button>
                      <button *ngIf="refundsEnabled && canIssueRefund && o.orderStatus !== 'Refunded' && o.orderStatus !== 'Cancelled'" type="button" class="act-btn danger" (click)="openRefund(o)">Refund</button>
                      <a [routerLink]="['/store/console/orders/details', o.id]" class="act-btn outline-link">Details</a>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- CARD VIEW -->
        <div class="orders-grid" *ngIf="orders.length > 0 && viewMode === 'cards'">
          <div class="order-card" *ngFor="let o of orders">
            <div class="order-top">
              <div>
                <span class="pickup-chip" *ngIf="o.pickupCode">#{{ o.pickupCode }}</span>
                <a [routerLink]="['/store/console/orders/details', o.id]" class="ord-num-link">{{ o.orderNumber }}</a>
                <span class="channel-chip">{{ o.orderChannel }} • {{ o.fulfillmentType }}</span>
              </div>
              <span class="status-pill" [attr.data-status]="o.orderStatus">{{ o.orderStatus }}</span>
            </div>

            <div class="order-buyer">
              <strong>{{ o.customerName }}</strong>
              <span>{{ o.customerEmail }}</span>
              <span *ngIf="o.customerPhone">{{ o.customerPhone }}</span>
              <span *ngIf="o.shippingAddressLine1" class="addr-line">{{ o.shippingAddressLine1 }}, {{ o.shippingCity }} {{ o.shippingPostalCode }}</span>
            </div>

            <div class="order-note" *ngIf="o.customerOrderNotes">
              <span class="material-symbols-outlined">sticky_note_2</span> {{ o.customerOrderNotes }}
            </div>

            <div class="order-items">
              <div class="item-line" *ngFor="let i of o.items">
                <span>{{ i.quantity }}x {{ i.productTitle }}</span>
                <span>{{ currencySymbol }}{{ i.lineTotal | number:'1.2-2' }}</span>
              </div>
            </div>

            <div class="order-totals">
              <div>
                <span class="pay-tag">{{ o.paymentProvider || o.paymentMethod }} ({{ o.paymentStatus }})</span>
                <span class="refund-tag" *ngIf="o.refundedAmount > 0">Refunded: {{ currencySymbol }}{{ o.refundedAmount | number:'1.2-2' }}</span>
              </div>
              <strong class="total-amt">{{ currencySymbol }}{{ o.totalAmount | number:'1.2-2' }}</strong>
            </div>

            <div class="order-actions">
              <a [routerLink]="['/store/console/orders/details', o.id]" class="act-btn outline-link">View Details</a>
              <button *ngIf="canEditPos && o.orderStatus === 'Pending'" type="button" class="act-btn primary" (click)="setStatus(o, 'Processing', false)">Accept &amp; Prepare</button>
              <button *ngIf="canEditPos && o.orderStatus !== 'Completed' && o.orderStatus !== 'Cancelled' && o.orderStatus !== 'Refunded'" type="button" class="act-btn success" (click)="setStatus(o, 'Completed', true)">Complete &amp; Paid</button>
              <button *ngIf="refundsEnabled && canIssueRefund && o.orderStatus !== 'Refunded' && o.orderStatus !== 'Cancelled'" type="button" class="act-btn danger" (click)="openRefund(o)">Refund</button>
            </div>
          </div>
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
              · Showing {{ (page - 1) * pageSize + 1 }}–{{ Math.min(page * pageSize, totalCount) }} of {{ totalCount }} orders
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

        <!-- LOWER-END OPERATIONAL SUMMARY FOOTER -->
        <div class="summary-footer">
          <div class="sf-cell">
            <span class="sf-lbl">Orders in View</span>
            <span class="sf-val">{{ summary.orderCount }}</span>
          </div>
          <div class="sf-cell">
            <span class="sf-lbl">Pending / Prep</span>
            <span class="sf-val amber">{{ summary.pendingCount }}</span>
          </div>
          <div class="sf-cell">
            <span class="sf-lbl">Completed</span>
            <span class="sf-val green">{{ summary.completedCount }}</span>
          </div>
          <div class="sf-cell">
            <span class="sf-lbl">Refunded</span>
            <span class="sf-val red">{{ summary.refundedCount }}</span>
          </div>
          <div class="sf-cell">
            <span class="sf-lbl">Gross Total</span>
            <span class="sf-val">{{ currencySymbol }}{{ summary.grossTotal | number:'1.2-2' }}</span>
          </div>
          <div class="sf-cell">
            <span class="sf-lbl">Refunded Total</span>
            <span class="sf-val red">-{{ currencySymbol }}{{ summary.refundedTotal | number:'1.2-2' }}</span>
          </div>
          <div class="sf-cell">
            <span class="sf-lbl">Net Value</span>
            <span class="sf-val green">{{ currencySymbol }}{{ summary.netValue | number:'1.2-2' }}</span>
          </div>
        </div>
      </div>

      <!-- TAB 2: WALK-IN COUNTER POS -->
      <div *ngIf="activeTab === 'pos'" class="pos-layout">
        <div class="pos-catalog">
          <div class="pos-search">
            <span class="material-symbols-outlined">search</span>
            <input type="text" [(ngModel)]="posSearch" placeholder="Search products by name or SKU..." />
          </div>
          <div class="pos-grid">
            <button type="button" class="pos-tile" *ngFor="let p of filteredPosProducts" [disabled]="p.trackInventory && p.stockQuantity <= 0" (click)="addPosItem(p)">
              <strong class="tile-title">{{ p.title }}</strong>
              <span class="tile-price">{{ currencySymbol }}{{ p.price | number:'1.2-2' }}</span>
              <span class="tile-stock" *ngIf="p.trackInventory">{{ p.stockQuantity > 0 ? (p.stockQuantity + ' in stock') : 'Out of Stock' }}</span>
            </button>
          </div>
        </div>

        <div class="pos-cart">
          <h3><span class="material-symbols-outlined">shopping_basket</span> Counter Sale</h3>
          <div *ngIf="posCart.length === 0" class="empty-pos">Tap items on the left to add them to this counter sale.</div>
          <div class="pos-lines" *ngIf="posCart.length > 0">
            <div class="pos-line" *ngFor="let line of posCart; let idx = index">
              <div class="line-info">
                <strong>{{ line.title }}</strong>
                <span>{{ currencySymbol }}{{ line.price | number:'1.2-2' }}</span>
              </div>
              <div class="qty-ctrls">
                <button type="button" (click)="updatePosQty(idx, -1)">-</button>
                <span>{{ line.quantity }}</span>
                <button type="button" (click)="updatePosQty(idx, 1)">+</button>
              </div>
            </div>
          </div>

          <div class="pos-fields">
            <input type="text" [(ngModel)]="posCustomerName" [placeholder]="('customer' | term) + ' Name (Optional)'" />
            <select [(ngModel)]="posPaymentProvider">
              <option value="CashAtCounter">Cash at Counter</option>
              <option value="CardAtCounter">Card Machine at Counter</option>
              <option value="BankTransfer">Bank Transfer</option>
            </select>
            <input type="number" min="0" step="0.01" [(ngModel)]="posDiscount" placeholder="Discount Amount" />
          </div>

          <div class="pos-summary">
            <span>Total Due</span>
            <strong>{{ currencySymbol }}{{ posTotal | number:'1.2-2' }}</strong>
          </div>

          <!-- Cash Received & Change Calculator (shown only when enabled in Store Settings and Cash at Counter is selected) -->
          <div class="pos-cash-box" *ngIf="enablePosCashChangeCalculator && posPaymentProvider === 'CashAtCounter' && posCart.length > 0">
            <label class="cash-lbl">Cash Received ({{ currencySymbol || 'Amount' }})</label>
            <input
              type="number"
              min="0"
              step="0.01"
              [(ngModel)]="posCashTendered"
              placeholder="Leave blank for exact cash"
              class="cash-input"
            />
            <div class="cash-presets">
              <button type="button" class="cash-chip" (click)="setExactCash()">Exact</button>
              <button type="button" class="cash-chip" (click)="addCashPreset(5)">+{{ currencySymbol }}5</button>
              <button type="button" class="cash-chip" (click)="addCashPreset(10)">+{{ currencySymbol }}10</button>
              <button type="button" class="cash-chip" (click)="addCashPreset(20)">+{{ currencySymbol }}20</button>
              <button type="button" class="cash-chip" (click)="addCashPreset(50)">+{{ currencySymbol }}50</button>
            </div>
            <div class="cash-change-row" *ngIf="posCashTendered !== null && posCashTendered !== ''" [class.short]="posCashShort > 0">
              <span>{{ posCashShort > 0 ? 'Short By' : 'Change to Give' }}</span>
              <strong>{{ currencySymbol }}{{ (posCashShort > 0 ? posCashShort : posChangeDue) | number:'1.2-2' }}</strong>
            </div>
          </div>

          <button type="button" class="btn-complete-sale" [disabled]="!canEditPos || posCart.length === 0 || submittingPos || isCashShort" (click)="completePosSale()">
            <span class="material-symbols-outlined">check_circle</span>
            <span>{{ submittingPos ? 'Processing...' : 'Complete Sale' }}</span>
          </button>

          <div class="pos-receipt" *ngIf="lastPosReceipt">
            <strong>Sale Completed — Pickup #{{ lastPosReceipt.pickupCode }}</strong>
            <div>Ref: {{ lastPosReceipt.orderNumber }} • Paid {{ currencySymbol }}{{ lastPosReceipt.totalAmount | number:'1.2-2' }}</div>
            <div class="receipt-cash-line" *ngIf="lastPosReceipt.cashTendered != null">
              Cash Given: {{ currencySymbol }}{{ lastPosReceipt.cashTendered | number:'1.2-2' }} • Change: <strong>{{ currencySymbol }}{{ lastPosReceipt.changeGiven | number:'1.2-2' }}</strong>
            </div>
          </div>
        </div>
      </div>

      <!-- REFUND MODAL -->
      <div class="modal-backdrop" *ngIf="refundTarget">
        <div class="modal-card">
          <h3>Issue Refund — {{ refundTarget.orderNumber }}</h3>
          <div class="form-field">
            <label>Refund Amount ({{ currencySymbol }}, max {{ refundTarget.totalAmount | number:'1.2-2' }})</label>
            <input type="number" min="0.01" [max]="refundTarget.totalAmount" step="0.01" [(ngModel)]="refundAmount" />
          </div>
          <div class="form-field">
            <label>Reason</label>
            <input type="text" [(ngModel)]="refundReason" placeholder="e.g. Customer return within refund window" />
          </div>
          <label class="toggle-row"><input type="checkbox" [(ngModel)]="refundRestock" /> <span>Return items back into inventory stock</span></label>
          <div class="modal-actions">
            <button type="button" class="btn-outline" (click)="refundTarget = null">Cancel</button>
            <button type="button" class="act-btn danger" (click)="confirmRefund()">Confirm Refund</button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .orders-pos-page { display: flex; flex-direction: column; gap: 16px; width: 100%; padding: 0 4px 40px 4px; box-sizing: border-box; }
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
    .header-actions { display: flex; gap: 8px; }

    .mode-tabs { display: flex; gap: 10px; flex-wrap: wrap; }
    .mode-tab { display: inline-flex; align-items: center; gap: 8px; padding: 10px 18px; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; font-weight: 700; font-size: 13px; color: #334155; cursor: pointer; }
    .mode-tab.active { background: #0050e5; color: #fff; border-color: #0050e5; }

    /* Live Preparing Countdown Cards Strip */
    .prep-strip-wrap {
      background: #ffffff; border: 1.5px solid #bfdbfe; border-radius: 14px; padding: 14px 16px;
      margin-bottom: 14px; box-shadow: 0 4px 14px rgba(0, 80, 229, 0.06);
    }
    .prep-strip-head {
      display: flex; align-items: center; justify-content: space-between; gap: 10px;
      flex-wrap: wrap; margin-bottom: 12px;
    }
    .prep-strip-title { display: inline-flex; align-items: center; gap: 8px; font-size: 14px; color: #0f172a; }
    .prep-pulse-icon { color: #0050e5; font-size: 20px; }
    .prep-count-badge {
      background: #0050e5; color: #ffffff; font-size: 11.5px; font-weight: 800;
      padding: 2px 8px; border-radius: 999px;
    }
    .prep-target-hint { font-size: 12px; color: #64748b; font-weight: 600; }
    .prep-cards-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: 12px;
    }
    .prep-card {
      background: #f8fafc; border: 1.5px solid #dbeafe; border-radius: 12px; padding: 12px 14px;
      display: flex; flex-direction: column; gap: 9px;
    }
    .prep-card.urgent { border-color: #fcd34d; background: #fffbeb; }
    .prep-card.overdue { border-color: #fca5a5; background: #fef2f2; }
    .prep-card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .prep-id-block { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
    .prep-order-num { font-size: 12.5px; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .prep-timer-badge {
      display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 999px;
      background: #eff6ff; color: #0050e5; font-size: 11.5px; font-weight: 800; font-family: ui-monospace, monospace; white-space: nowrap;
    }
    .prep-timer-badge .material-symbols-outlined { font-size: 14px; }
    .prep-timer-badge.urgent { background: #fef3c7; color: #b45309; }
    .prep-timer-badge.overdue { background: #fee2e2; color: #dc2626; }
    .prep-progress-track { height: 5px; background: #e2e8f0; border-radius: 999px; overflow: hidden; }
    .prep-progress-fill { height: 100%; background: #0050e5; transition: width 0.5s linear; }
    .prep-progress-fill.urgent { background: #d97706; }
    .prep-progress-fill.overdue { background: #dc2626; }
    .prep-meta-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12.5px; color: #334155; }
    .prep-fulfill-pill {
      font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 6px;
      background: #e2e8f0; color: #334155;
    }
    .prep-items-list {
      list-style: none; margin: 0; padding: 8px 10px; background: #ffffff; border: 1px solid #e2e8f0;
      border-radius: 8px; display: flex; flex-direction: column; gap: 4px; max-height: 115px; overflow-y: auto;
    }
    .prep-items-list li { display: flex; align-items: baseline; gap: 6px; font-size: 12.5px; color: #0f172a; }
    .prep-qty { font-weight: 800; color: #0050e5; }
    .prep-item-name { font-weight: 600; }
    .prep-note {
      display: flex; align-items: flex-start; gap: 5px; font-size: 11.5px; color: #92400e;
      background: #fef3c7; padding: 5px 8px; border-radius: 7px;
    }
    .prep-note .material-symbols-outlined { font-size: 14px; margin-top: 1px; }
    .prep-card-actions { display: flex; align-items: center; gap: 8px; margin-top: auto; }
    .btn-prep-done {
      flex: 1; display: inline-flex; align-items: center; justify-content: center; gap: 5px;
      background: #0050e5; color: #ffffff; border: none; border-radius: 8px; padding: 7px 10px;
      font-size: 12px; font-weight: 700; cursor: pointer;
    }
    .btn-prep-done:hover { background: #003fb8; }
    .btn-prep-done .material-symbols-outlined { font-size: 15px; }
    .btn-prep-details {
      padding: 7px 11px; border-radius: 8px; border: 1px solid #cbd5e1; background: #ffffff;
      color: #334155; font-size: 12px; font-weight: 700; text-decoration: none;
    }
    .btn-prep-details:hover { border-color: #0050e5; color: #0050e5; }

    .live-queue-wrap { display: flex; flex-direction: column; gap: 14px; }

    /* Status Bar + View Toggle */
    .status-bar-card {
      display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 14px;
    }
    .status-pills-scroll { display: flex; gap: 6px; overflow-x: auto; white-space: nowrap; -webkit-overflow-scrolling: touch; scrollbar-width: none; }
    .status-pills-scroll::-webkit-scrollbar { display: none; }
    .spill {
      display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px;
      border: 1px solid #e2e8f0; background: #f8fafc; color: #475569; font-size: 12px; font-weight: 700; cursor: pointer; flex-shrink: 0;
    }
    .spill.active { background: #0050e5; border-color: #0050e5; color: #ffffff; }
    .sp-cnt { padding: 1px 6px; border-radius: 999px; background: rgba(15,23,42,0.08); font-size: 11px; }
    .spill.active .sp-cnt { background: rgba(255,255,255,0.25); color: #fff; }

    .view-toggle { display: inline-flex; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; }
    .vt-btn { display: inline-flex; align-items: center; gap: 5px; padding: 6px 11px; border: none; background: #fff; font-size: 12px; font-weight: 700; color: #475569; cursor: pointer; }
    .vt-btn.active { background: #0050e5; color: #fff; }
    .vt-btn .material-symbols-outlined { font-size: 16px; }

    /* Date + Search Filters */
    .filter-card {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 14px;
      display: flex; flex-direction: column; gap: 10px;
    }
    .date-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .preset-group { display: inline-flex; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; }
    .preset-btn { padding: 6px 12px; border: none; border-right: 1px solid #e2e8f0; background: #fff; font-size: 12px; font-weight: 700; color: #475569; cursor: pointer; }
    .preset-btn:last-child { border-right: none; }
    .preset-btn.active { background: #0050e5; color: #fff; }
    .date-inputs { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border: 1px solid #cbd5e1; border-radius: 8px; background: #f8fafc; flex-wrap: wrap; }
    .date-lbl { font-size: 12px; color: #64748b; font-weight: 600; }
    .date-input { border: none; background: transparent; font-size: 12.5px; font-weight: 700; color: #0f172a; font-family: monospace; outline: none; }

    .filter-strip { display: flex; gap: 8px; flex-wrap: wrap; }
    .filter-ctrl { padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; background: #fff; }
    .search-ctrl { min-width: 220px; flex: 1; max-width: 360px; }
    .active-drill-banner { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; padding: 9px 14px; border-radius: 9px; background: rgba(0,80,229,0.06); border: 1px solid rgba(0,80,229,0.2); font-size: 12.5px; color: #0f172a; }
    .link-btn { background: none; border: none; color: #0050e5; font-weight: 700; font-size: 12.5px; cursor: pointer; text-decoration: underline; }
    .btn-outline { display: inline-flex; align-items: center; gap: 6px; padding: 8px 13px; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; font-weight: 700; font-size: 12.5px; color: #0f172a; cursor: pointer; text-decoration: none; }
    .btn-outline:hover { border-color: #0050e5; color: #0050e5; }
    .btn-outline .material-symbols-outlined { font-size: 16px; }
    .empty-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 40px; text-align: center; color: #64748b; }

    /* Table View */
    .table-container { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden; }
    .table-scroll-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; width: 100%; }
    .orders-table { width: 100%; border-collapse: collapse; font-size: 12.5px; min-width: 880px; }
    .orders-table th { text-align: left; padding: 11px 12px; background: #f8fafc; color: #64748b; font-size: 11px; font-weight: 800; text-transform: uppercase; border-bottom: 1px solid #e2e8f0; white-space: nowrap; }
    .orders-table td { padding: 11px 12px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
    .text-right { text-align: right !important; }
    .muted-sm { color: #64748b; font-size: 12px; }
    .sub-line { font-size: 11px; color: #64748b; margin-top: 2px; }
    .ord-id-line { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
    .cust-link { text-decoration: none; color: inherit; }
    .cust-link:hover strong { color: #0050e5; text-decoration: underline; }
    .items-inline { font-size: 12.5px; color: #334155; max-width: 240px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .coupon-mini { display: inline-block; margin-top: 2px; padding: 1px 6px; border-radius: 4px; background: #fef3c7; color: #92400e; font-size: 10.5px; font-weight: 700; }
    .row-actions { display: inline-flex; gap: 5px; justify-content: flex-end; flex-wrap: wrap; }

    /* Card View */
    .orders-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr)); gap: 14px; }
    .order-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; display: flex; flex-direction: column; gap: 10px; }
    .order-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
    .pickup-chip { background: #0050e5; color: #fff; font-weight: 800; font-size: 11.5px; padding: 2px 7px; border-radius: 6px; }
    .ord-num-link { font-size: 13px; font-weight: 800; color: #0050e5; text-decoration: none; white-space: nowrap; }
    .ord-num-link:hover { text-decoration: underline; }
    .channel-chip { font-size: 11px; color: #475569; background: #f1f5f9; padding: 2px 7px; border-radius: 5px; font-weight: 600; }
    .status-pill { font-size: 11px; font-weight: 800; padding: 3px 8px; border-radius: 6px; background: #e0e7ff; color: #3730a3; white-space: nowrap; }
    .status-pill[data-status="Pending"] { background: #fef3c7; color: #b45309; }
    .status-pill[data-status="Delivered"], .status-pill[data-status="Completed"] { background: #dcfce7; color: #166534; }
    .status-pill[data-status="Cancelled"], .status-pill[data-status="Refunded"] { background: #fee2e2; color: #991b1b; }
    .order-buyer { font-size: 12.5px; color: #475569; display: flex; flex-direction: column; gap: 2px; }
    .addr-line { color: #0f172a; font-weight: 500; }
    .order-note { background: #fef3c7; color: #92400e; padding: 8px 10px; border-radius: 8px; font-size: 12px; display: flex; align-items: center; gap: 6px; }
    .order-items { border-top: 1px dashed #e2e8f0; border-bottom: 1px dashed #e2e8f0; padding: 8px 0; display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; }
    .item-line { display: flex; justify-content: space-between; }
    .order-totals { display: flex; justify-content: space-between; align-items: center; }
    .pay-tag { font-size: 11.5px; color: #64748b; }
    .refund-tag { display: block; font-size: 11px; color: #dc2626; font-weight: 700; }
    .total-amt { font-size: 16px; color: #0f172a; }
    .order-actions { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
    .act-btn { padding: 6px 10px; border: none; border-radius: 7px; font-size: 11.5px; font-weight: 700; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; }
    .act-btn.outline-link { background: #f8fafc; border: 1px solid #cbd5e1; color: #0f172a; }
    .act-btn.outline-link:hover { border-color: #0050e5; color: #0050e5; }
    .act-btn.primary { background: #0050e5; color: #fff; }
    .act-btn.success { background: #16a34a; color: #fff; }
    .act-btn.danger { background: #fee2e2; color: #dc2626; }

    /* Pagination Bar */
    .pagination-bar {
      display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;
      padding: 12px 16px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff; font-size: 12.5px; color: #475569;
    }
    .pg-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .pg-select { padding: 5px 8px; border: 1px solid #cbd5e1; border-radius: 7px; background: #fff; font-weight: 700; font-size: 12.5px; }
    .pg-range { color: #64748b; }
    .pg-btns { display: flex; align-items: center; gap: 5px; }
    .pg-btn { min-width: 32px; height: 32px; padding: 0 8px; border: 1px solid #cbd5e1; background: #fff; border-radius: 7px; font-weight: 700; font-size: 12.5px; color: #334155; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
    .pg-btn.active { background: #0050e5; border-color: #0050e5; color: #fff; }
    .pg-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .pg-dots { color: #94a3b8; padding: 0 4px; }

    /* Lower-End Operational Summary Bar */
    .summary-footer {
      display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 12px;
      background: #0f172a; color: #ffffff; border-radius: 13px; padding: 15px 18px;
      box-shadow: 0 6px 20px rgba(15, 23, 42, 0.14);
    }
    @media (max-width: 1080px) { .summary-footer { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
    @media (max-width: 580px) { .summary-footer { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .sf-cell { display: flex; flex-direction: column; gap: 4px; }
    .sf-lbl { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #94a3b8; }
    .sf-val { font-size: 16px; font-weight: 800; color: #ffffff; }
    .sf-val.green { color: #4ade80; }
    .sf-val.red { color: #f87171; }
    .sf-val.amber { color: #fbbf24; }

    /* Counter POS */
    .pos-layout { display: grid; grid-template-columns: 2fr 1fr; gap: 18px; }
    @media (max-width: 960px) { .pos-layout { grid-template-columns: 1fr; } }
    .pos-catalog, .pos-cart { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; }
    .pos-search { display: flex; align-items: center; gap: 8px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; margin-bottom: 14px; }
    .pos-search input { border: none; outline: none; flex: 1; font-size: 13px; }
    .pos-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
    .pos-tile { border: 1px solid #cbd5e1; border-radius: 10px; padding: 14px 10px; background: #f8fafc; cursor: pointer; text-align: left; display: flex; flex-direction: column; gap: 4px; }
    .pos-tile:hover:not(:disabled) { border-color: #0050e5; background: rgba(0,80,229,0.05); }
    .pos-tile:disabled { opacity: 0.5; cursor: not-allowed; }
    .tile-title { font-size: 13px; color: #0f172a; }
    .tile-price { font-size: 14px; font-weight: 800; color: #0050e5; }
    .tile-stock { font-size: 11px; color: #64748b; }
    .pos-cart h3 { margin: 0 0 12px; font-size: 15px; display: flex; align-items: center; gap: 8px; }
    .empty-pos { color: #64748b; font-size: 13px; padding: 20px 0; text-align: center; }
    .pos-lines { display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; max-height: 260px; overflow-y: auto; }
    .pos-line { display: flex; justify-content: space-between; align-items: center; padding: 8px; background: #f8fafc; border-radius: 8px; font-size: 12.5px; }
    .line-info { display: flex; flex-direction: column; }
    .qty-ctrls { display: flex; align-items: center; gap: 8px; }
    .qty-ctrls button { width: 26px; height: 26px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; cursor: pointer; font-weight: 700; }
    .pos-fields { display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; }
    .pos-fields input, .pos-fields select { padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; }
    .pos-summary { display: flex; justify-content: space-between; align-items: center; font-size: 16px; font-weight: 800; margin-bottom: 12px; padding-top: 10px; border-top: 1px solid #e2e8f0; }
    .btn-complete-sale { width: 100%; display: flex; justify-content: center; align-items: center; gap: 8px; padding: 12px; border: none; border-radius: 10px; background: #0050e5; color: #fff; font-weight: 700; font-size: 14px; cursor: pointer; }
    .btn-complete-sale:disabled { opacity: 0.5; cursor: not-allowed; }
    .pos-receipt { margin-top: 12px; padding: 12px; background: #dcfce7; color: #166534; border-radius: 8px; font-size: 12.5px; }
    .receipt-cash-line { margin-top: 4px; font-size: 12px; color: #14532d; }

    /* Cash Received & Change Calculator */
    .pos-cash-box {
      margin: 10px 0 14px; padding: 14px; border-radius: 12px;
      background: #f8fafc; border: 1px solid #e2e8f0;
      display: flex; flex-direction: column; gap: 10px;
    }
    .cash-lbl { font-size: 12px; font-weight: 700; color: #334155; display: block; }
    .cash-input {
      width: 100%; box-sizing: border-box; height: 42px; padding: 0 12px;
      border: 1.5px solid #cbd5e1; border-radius: 9px; background: #ffffff;
      font-size: 15px; font-weight: 700; color: #0f172a;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .cash-input:focus {
      outline: none; border-color: #0050e5; box-shadow: 0 0 0 3px rgba(0, 80, 229, 0.12);
    }
    .cash-presets { display: flex; flex-wrap: wrap; gap: 6px; }
    .cash-chip {
      padding: 6px 12px; border-radius: 999px; border: 1px solid #cbd5e1;
      background: #ffffff; font-size: 12px; font-weight: 700; color: #334155;
      cursor: pointer; transition: all 0.15s ease;
    }
    .cash-chip:hover { border-color: #0050e5; color: #0050e5; background: #eff6ff; }
    .cash-change-row {
      display: flex; justify-content: space-between; align-items: center;
      padding: 10px 12px; border-radius: 9px;
      background: #ecfdf5; border: 1px solid #a7f3d0;
      color: #047857; font-size: 13.5px; font-weight: 700;
    }
    .cash-change-row strong { font-size: 16px; font-weight: 800; }
    .cash-change-row.short {
      background: #fef2f2; border-color: #fecaca; color: #dc2626;
    }

    /* Refund Modal */
    .modal-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,0.5); display: flex; align-items: center; justify-content: center; z-index: 2000; padding: 16px; }
    .modal-card { background: #fff; border-radius: 14px; padding: 22px; width: 100%; max-width: 440px; display: flex; flex-direction: column; gap: 12px; }
    .modal-card h3 { margin: 0; font-size: 16px; }
    .form-field { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; }
    .form-field input { padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; }
    .toggle-row { display: flex; align-items: center; gap: 8px; font-size: 13px; }
    .modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }

    @media (max-width: 640px) {
      .page-header { padding: 14px; }
      .title-row h1 { font-size: 18px; }
      .header-actions { width: 100%; }
      .header-actions .btn-outline { width: 100%; justify-content: center; }
      .mode-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; width: 100%; }
      .mode-tab { justify-content: center; padding: 9px 10px; font-size: 12px; }
      .status-bar-card { padding: 10px 12px; gap: 10px; }
      .view-toggle { width: 100%; display: grid; grid-template-columns: 1fr 1fr; }
      .vt-btn { justify-content: center; padding: 8px; }
      .date-row { flex-direction: column; align-items: stretch; gap: 8px; }
      .preset-group { width: 100%; display: grid; grid-template-columns: repeat(4, 1fr); }
      .preset-btn { padding: 8px 6px; text-align: center; }
      .date-inputs { width: 100%; justify-content: space-between; box-sizing: border-box; }
      .date-input { min-width: 0; max-width: 125px; font-size: 12px; }
      .filter-strip { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
      .search-ctrl { grid-column: 1 / -1; max-width: none; min-width: 0; width: 100%; box-sizing: border-box; }
      .filter-ctrl { min-width: 0; width: 100%; box-sizing: border-box; }
      .filter-strip .btn-outline { justify-content: center; width: 100%; box-sizing: border-box; }
      .pagination-bar { justify-content: center; text-align: center; }
      .pg-left { justify-content: center; }
      .order-actions .act-btn { flex: 1; justify-content: center; }
      .modal-actions { display: grid; grid-template-columns: 1fr 1fr; }
      .modal-actions button { justify-content: center; }
    }
  `]
})
export class StoreOrdersPosComponent implements OnInit, OnDestroy {
  activeTab: 'live' | 'pos' = 'live';
  viewMode: 'table' | 'cards' = 'table';
  isLoading = true;
  currencySymbol = '';
  orders: any[] = [];
  preparingOrders: any[] = [];
  averagePrepTimeMinutes = 15;
  refundsEnabled = true;
  enablePosCashChangeCalculator = true;
  posCashTendered: number | string | null = null;
  nowMs = Date.now();
  private prepTimerHandle: any = null;
  private readonly prepStartStorageKey = 'oz_store_prep_started_map';
  totalCount = 0;
  page = 1;
  pageSize = 15;
  Math = Math;

  datePreset: 'all' | 'today' | '7d' | '30d' | 'custom' = 'all';
  statusFilter = '';
  channelFilter = '';
  fulfillmentFilter = '';
  paymentFilter = '';
  searchFilter = '';
  startDateFilter = '';
  endDateFilter = '';
  minTotalFilter = '';
  maxTotalFilter = '';
  productIdFilter = '';
  productNameFilter = '';

  clearProductFilter(): void {
    this.productIdFilter = '';
    this.productNameFilter = '';
    this.page = 1;
    this.loadOrders();
  }

  statusCounts = { all: 0, pending: 0, processing: 0, completed: 0, refunded: 0, cancelled: 0 };
  summary = { orderCount: 0, pendingCount: 0, completedCount: 0, refundedCount: 0, grossTotal: 0, refundedTotal: 0, netValue: 0 };

  posProducts: any[] = [];
  posSearch = '';
  posCart: Array<{ productId: string; title: string; price: number; quantity: number }> = [];
  posCustomerName = '';
  posPaymentProvider = 'CashAtCounter';
  posDiscount = 0;
  submittingPos = false;
  lastPosReceipt: any = null;

  refundTarget: any = null;
  refundAmount = 0;
  refundReason = '';
  refundRestock = false;

  constructor(private api: ApiService, private toast: ToastService, private route: ActivatedRoute) {}

  ngOnInit(): void {
    this.prepTimerHandle = setInterval(() => {
      this.nowMs = Date.now();
    }, 1000);

    this.route.queryParams.subscribe(p => {
      if (p['tab'] === 'pos') {
        this.activeTab = 'pos';
        this.loadPosProducts();
      } else if (p['tab'] === 'live') {
        this.activeTab = 'live';
      }
      this.statusFilter = p['status'] ? String(p['status']) : '';
      this.channelFilter = p['channel'] ? String(p['channel']) : '';
      this.fulfillmentFilter = p['fulfillment'] ? String(p['fulfillment']) : '';
      this.paymentFilter = p['payment'] ? String(p['payment']) : '';
      this.searchFilter = p['search'] ? String(p['search']) : '';
      this.startDateFilter = p['startDate'] ? String(p['startDate']) : '';
      this.endDateFilter = p['endDate'] ? String(p['endDate']) : '';
      this.datePreset = (this.startDateFilter || this.endDateFilter) ? 'custom' : 'all';
      this.minTotalFilter = p['minTotal'] !== undefined && p['minTotal'] !== '' ? String(p['minTotal']) : '';
      this.maxTotalFilter = p['maxTotal'] !== undefined && p['maxTotal'] !== '' ? String(p['maxTotal']) : '';
      this.productIdFilter = p['productId'] ? String(p['productId']) : '';
      this.productNameFilter = p['productName'] ? String(p['productName']) : '';
      this.page = 1;
      this.loadOrders();
    });
  }

  ngOnDestroy(): void {
    if (this.prepTimerHandle) {
      clearInterval(this.prepTimerHandle);
      this.prepTimerHandle = null;
    }
  }

  private getPrepStartMap(): Record<string, number> {
    try {
      const raw = localStorage.getItem(this.prepStartStorageKey);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  private recordPrepStart(orderId: string): void {
    if (!orderId) return;
    const map = this.getPrepStartMap();
    map[orderId] = Date.now();
    try { localStorage.setItem(this.prepStartStorageKey, JSON.stringify(map)); } catch {}
  }

  private clearPrepStart(orderId: string): void {
    if (!orderId) return;
    const map = this.getPrepStartMap();
    if (map[orderId]) {
      delete map[orderId];
      try { localStorage.setItem(this.prepStartStorageKey, JSON.stringify(map)); } catch {}
    }
  }

  private getPrepRemainingSeconds(order: any): number {
    const map = this.getPrepStartMap();
    const startedMs = map[order.id] || (order.createdAtUtc ? new Date(order.createdAtUtc).getTime() : this.nowMs);
    const targetSec = Math.max(1, this.averagePrepTimeMinutes || 15) * 60;
    const elapsedSec = Math.max(0, Math.floor((this.nowMs - startedMs) / 1000));
    return targetSec - elapsedSec;
  }

  getPrepState(order: any): 'ok' | 'urgent' | 'overdue' {
    const rem = this.getPrepRemainingSeconds(order);
    if (rem <= 0) return 'overdue';
    if (rem <= 180) return 'urgent';
    return 'ok';
  }

  getPrepProgressPct(order: any): number {
    const targetSec = Math.max(1, this.averagePrepTimeMinutes || 15) * 60;
    const rem = this.getPrepRemainingSeconds(order);
    const elapsed = Math.max(0, targetSec - rem);
    return Math.min(100, Math.round((elapsed / targetSec) * 100));
  }

  formatPrepCountdown(order: any): string {
    const rem = this.getPrepRemainingSeconds(order);
    const abs = Math.abs(rem);
    const mins = Math.floor(abs / 60);
    const secs = abs % 60;
    const mm = String(mins).padStart(2, '0');
    const ss = String(secs).padStart(2, '0');
    return rem <= 0 ? `OVERDUE +${mm}:${ss}` : `${mm}:${ss} left`;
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

  get hasActiveFilters(): boolean {
    return !!(
      this.statusFilter ||
      this.channelFilter ||
      this.fulfillmentFilter ||
      this.paymentFilter ||
      this.searchFilter.trim() ||
      this.startDateFilter ||
      this.endDateFilter ||
      this.minTotalFilter ||
      this.maxTotalFilter ||
      this.productIdFilter
    );
  }

  get activeDrillSummary(): string {
    const parts: string[] = [];
    if (this.productIdFilter) parts.push(`Product: ${this.productNameFilter || this.productIdFilter}`);
    if (this.fulfillmentFilter) parts.push(`Fulfillment: ${this.fulfillmentFilter}`);
    if (this.paymentFilter) parts.push(`Payment: ${this.paymentFilter}`);
    if (this.minTotalFilter || this.maxTotalFilter) parts.push(`Basket: ${this.currencySymbol}${this.minTotalFilter || '0'}–${this.maxTotalFilter ? (this.currencySymbol + this.maxTotalFilter) : '+'}`);
    return parts.join(' · ');
  }

  selectStatusPill(status: string): void {
    this.statusFilter = status;
    this.page = 1;
    this.loadOrders();
  }

  applyDatePreset(preset: 'all' | 'today' | '7d' | '30d'): void {
    this.datePreset = preset;
    if (preset === 'all') {
      this.startDateFilter = '';
      this.endDateFilter = '';
    } else {
      const now = new Date();
      const start = new Date(now);
      if (preset === '7d') start.setDate(now.getDate() - 6);
      else if (preset === '30d') start.setDate(now.getDate() - 29);
      this.startDateFilter = this.toDateStr(start);
      this.endDateFilter = this.toDateStr(now);
    }
    this.page = 1;
    this.loadOrders();
  }

  onCustomDateChange(): void {
    if (this.startDateFilter && this.endDateFilter && this.endDateFilter < this.startDateFilter) {
      this.endDateFilter = this.startDateFilter;
    }
    this.datePreset = (!this.startDateFilter && !this.endDateFilter) ? 'all' : 'custom';
    this.page = 1;
    this.loadOrders();
  }

  onFilterChanged(): void {
    this.page = 1;
    this.loadOrders();
  }

  onPageSizeChange(): void {
    this.page = 1;
    this.loadOrders();
  }

  setPage(p: number): void {
    if (p < 1 || p > this.totalPages || p === this.page) return;
    this.page = p;
    this.loadOrders();
  }

  clearAllFilters(): void {
    this.datePreset = 'all';
    this.statusFilter = '';
    this.channelFilter = '';
    this.fulfillmentFilter = '';
    this.paymentFilter = '';
    this.searchFilter = '';
    this.startDateFilter = '';
    this.endDateFilter = '';
    this.minTotalFilter = '';
    this.maxTotalFilter = '';
    this.productIdFilter = '';
    this.productNameFilter = '';
    this.page = 1;
    this.loadOrders();
  }

  get filteredPosProducts(): any[] {
    const q = this.posSearch.trim().toLowerCase();
    if (!q) return this.posProducts;
    return this.posProducts.filter(p =>
      (p.title || '').toLowerCase().includes(q) || (p.sku || '').toLowerCase().includes(q)
    );
  }

  get posTotal(): number {
    const sub = this.posCart.reduce((acc, i) => acc + i.price * i.quantity, 0);
    return Math.max(0, sub - (Number(this.posDiscount) || 0));
  }

  get posChangeDue(): number {
    const tendered = Number(this.posCashTendered);
    if (this.posCashTendered === null || this.posCashTendered === '' || isNaN(tendered)) return 0;
    return Math.max(0, Math.round((tendered - this.posTotal) * 100) / 100);
  }

  get posCashShort(): number {
    const tendered = Number(this.posCashTendered);
    if (this.posCashTendered === null || this.posCashTendered === '' || isNaN(tendered)) return 0;
    return tendered < this.posTotal ? Math.round((this.posTotal - tendered) * 100) / 100 : 0;
  }

  get isCashShort(): boolean {
    return this.enablePosCashChangeCalculator && this.posPaymentProvider === 'CashAtCounter' && this.posCashShort > 0;
  }

  setExactCash(): void {
    this.posCashTendered = Math.round(this.posTotal * 100) / 100;
  }

  addCashPreset(amount: number): void {
    const current = Number(this.posCashTendered) || 0;
    this.posCashTendered = Math.round((current + amount) * 100) / 100;
  }

  loadOrders(): void {
    this.isLoading = true;
    const params: string[] = [`page=${this.page}`, `pageSize=${this.pageSize}`];
    if (this.statusFilter) params.push(`status=${encodeURIComponent(this.statusFilter)}`);
    if (this.channelFilter) params.push(`channel=${encodeURIComponent(this.channelFilter)}`);
    if (this.fulfillmentFilter) params.push(`fulfillment=${encodeURIComponent(this.fulfillmentFilter)}`);
    if (this.paymentFilter) params.push(`payment=${encodeURIComponent(this.paymentFilter)}`);
    if (this.searchFilter.trim()) params.push(`search=${encodeURIComponent(this.searchFilter.trim())}`);
    if (this.startDateFilter) params.push(`startDate=${encodeURIComponent(this.startDateFilter)}`);
    if (this.endDateFilter) params.push(`endDate=${encodeURIComponent(this.endDateFilter)}`);
    if (this.minTotalFilter) params.push(`minTotal=${encodeURIComponent(this.minTotalFilter)}`);
    if (this.maxTotalFilter) params.push(`maxTotal=${encodeURIComponent(this.maxTotalFilter)}`);
    if (this.productIdFilter) params.push(`productId=${encodeURIComponent(this.productIdFilter)}`);

    this.api.get<any>(`StoreOrdersApi/live?${params.join('&')}`).subscribe({
      next: (res) => {
        if (res?.isSuccess && res.data) {
          this.currencySymbol = res.data.currencySymbol || '';
          this.orders = res.data.orders || [];
          this.preparingOrders = res.data.preparingOrders || [];
          if (res.data.averagePrepTimeMinutes > 0) {
            this.averagePrepTimeMinutes = res.data.averagePrepTimeMinutes;
          }
          if (typeof res.data.refundsEnabled === 'boolean') {
            this.refundsEnabled = res.data.refundsEnabled;
          }
          if (typeof res.data.enablePosCashChangeCalculator === 'boolean') {
            this.enablePosCashChangeCalculator = res.data.enablePosCashChangeCalculator;
          }
          this.totalCount = res.data.totalCount ?? this.orders.length;
          if (res.data.statusCounts) this.statusCounts = { ...this.statusCounts, ...res.data.statusCounts };
          if (res.data.summary) this.summary = { ...this.summary, ...res.data.summary };
        }
        this.isLoading = false;
      },
      error: () => { this.isLoading = false; }
    });
  }

  formatItemsPreview(items: any[]): string {
    if (!Array.isArray(items) || items.length === 0) return '—';
    const top = items.slice(0, 2).map(i => `${i.quantity}x ${i.productTitle}`).join(', ');
    return items.length > 2 ? `${top} +${items.length - 2} more` : top;
  }

  formatFulfillment(type: string): string {
    switch (type) {
      case 'LocalDelivery': return 'Local Delivery';
      case 'ThirdPartyCourier': return 'Courier Delivery';
      default: return 'Click & Collect';
    }
  }

  loadPosProducts(): void {
    this.api.get<any>('ProductsApi?pageSize=200').subscribe({
      next: (res) => {
        const list = res?.data?.items || res?.data || [];
        this.posProducts = Array.isArray(list) ? list : [];
      }
    });
  }

  addPosItem(p: any): void {
    const existing = this.posCart.find(i => i.productId === p.id);
    if (existing) existing.quantity += 1;
    else this.posCart.push({ productId: p.id, title: p.title, price: Number(p.price) || 0, quantity: 1 });
  }

  updatePosQty(idx: number, delta: number): void {
    this.posCart[idx].quantity += delta;
    if (this.posCart[idx].quantity <= 0) this.posCart.splice(idx, 1);
  }

  /** Whether the current user has Feature Editor permission for Live Orders & Counter POS. */
  get canEditPos(): boolean {
    return canEditSubRole('Store.OrdersPos');
  }

  /** Whether the current user has Feature Editor permission for Order Refunds. */
  get canIssueRefund(): boolean {
    return canEditSubRole('Store.Refunds');
  }

  completePosSale(): void {
    if (this.posCart.length === 0) return;
    const useCashCalc = this.enablePosCashChangeCalculator && this.posPaymentProvider === 'CashAtCounter';
    const parsedCash = useCashCalc && this.posCashTendered !== null && this.posCashTendered !== ''
      ? Number(this.posCashTendered)
      : null;

    this.submittingPos = true;
    this.api.post<any>('StoreOrdersApi/pos-sale', {
      customerName: this.posCustomerName,
      paymentProvider: this.posPaymentProvider,
      discountAmount: Number(this.posDiscount) || 0,
      cashTendered: parsedCash !== null && !isNaN(parsedCash) ? parsedCash : null,
      items: this.posCart.map(i => ({ productId: i.productId, quantity: i.quantity }))
    }).subscribe({
      next: (res) => {
        this.submittingPos = false;
        this.lastPosReceipt = res?.data;
        this.posCart = [];
        this.posCustomerName = '';
        this.posDiscount = 0;
        this.posCashTendered = null;
        this.toast.success('Counter POS sale completed.');
        this.loadPosProducts();
        this.loadOrders();
      },
      error: (err) => {
        this.submittingPos = false;
        this.toast.error(err?.error?.message || 'Unable to complete sale.');
      }
    });
  }

  setStatus(order: any, nextStatus: string, markPaid: boolean): void {
    this.api.patch<any>(`StoreOrdersApi/${order.id}/status`, { orderStatus: nextStatus, markPaid }).subscribe({
      next: () => {
        if (nextStatus === 'Processing') {
          this.recordPrepStart(order.id);
        } else {
          this.clearPrepStart(order.id);
        }
        this.toast.success('Order updated.');
        this.loadOrders();
      },
      error: () => this.toast.error('Failed to update order status.')
    });
  }

  openRefund(order: any): void {
    this.refundTarget = order;
    this.refundAmount = order.totalAmount;
    this.refundReason = '';
    this.refundRestock = false;
  }

  confirmRefund(): void {
    if (!this.refundTarget) return;
    this.api.post<any>(`StoreOrdersApi/${this.refundTarget.id}/refund`, {
      amount: this.refundAmount,
      reason: this.refundReason,
      restockItems: this.refundRestock
    }).subscribe({
      next: () => {
        this.toast.success('Refund recorded.');
        this.refundTarget = null;
        this.loadOrders();
      },
      error: () => this.toast.error('Failed to process refund.')
    });
  }

  private toDateStr(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
}
