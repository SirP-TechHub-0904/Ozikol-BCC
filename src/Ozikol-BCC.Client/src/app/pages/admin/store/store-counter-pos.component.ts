import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { canEditSubRole } from '../../../core/utils/user-role.utils';
import { PageHeaderComponent, PageHeaderButton } from '../../../shared/components/page-header/page-header.component';

interface PosCartLine {
  productId: string;
  title: string;
  originalPrice: number;
  unitPrice: number;
  quantity: number;
  discountPercent: number;
  note?: string;
}

interface PosTicketTab {
  id: string;
  label: string;
  customerName: string;
  serviceMode: 'DirectSale' | 'DineIn' | 'Takeout' | 'Delivery';
  tableNumber: string;
  cashDiscount: number;
  notes: string;
  items: PosCartLine[];
  screenMode?: 'register' | 'payment' | 'receipt';
  paymentProvider?: 'CashAtCounter' | 'CardAtCounter' | 'BankTransfer';
  cashTendered?: number | null;
  kitchenOrderId?: string;
  kitchenOrderNumber?: string;
  kitchenPickupCode?: string;
  kitchenStage?: 'ToCook' | 'Ready' | 'Completed';
  paidReceipt?: any;
}

@Component({
  selector: 'app-store-counter-pos',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, PageHeaderComponent],
  template: `
    <!-- NORMAL SIDEBAR ENTRY VIEW (Before clicking Start Sales) -->
    <div class="pos-entry-page" *ngIf="!isFullScreen">
      <app-page-header
        eyebrow="STORE"
        icon="point_of_sale"
        title="Counter POS"
        subtitle="Launch full-screen register for fast walk-in sales, multi-customer tabs, barcode scanning, and thermal receipts."
        [buttons]="entryHeaderButtons"
      ></app-page-header>

      <div class="entry-grid">
        <div class="entry-hero-card">
          <div class="hero-badge">READY FOR SALES</div>
          <h2>Counter Register</h2>
          <p>Salesperson: <strong>{{ salespersonName }}</strong></p>
          <div class="policy-pills">
            <span class="pol-pill" [class.on]="allowPosPercentDiscount">% Discount: {{ allowPosPercentDiscount ? 'Enabled' : 'Locked' }}</span>
            <span class="pol-pill" [class.on]="allowPosCashDiscount">Cash Discount: {{ allowPosCashDiscount ? 'Enabled' : 'Locked' }}</span>
            <span class="pol-pill" [class.on]="allowPosPriceOverride">Price Override: {{ allowPosPriceOverride ? 'Enabled' : 'Locked' }}</span>
            <span class="pol-pill" [class.on]="enableRestaurantMode">Restaurant Mode: {{ enableRestaurantMode ? 'ON' : 'OFF' }}</span>
          </div>
          <div class="hero-actions">
            <button type="button" class="btn-start-sales" (click)="enterFullScreen()">
              <span class="material-symbols-outlined">open_in_full</span>
              <span>Start Sales (Full Screen)</span>
            </button>
          </div>
          <small class="hint-text" *ngIf="tabs.length > 1 || (activeTab && activeTab.items.length > 0)">
            You have {{ tabs.length }} saved order tab(s) ready to resume.
          </small>
        </div>

        <div class="entry-info-card">
          <h3>Today's Register Shortcuts</h3>
          <ul>
            <li><strong>Multi-Customer Tabs:</strong> Use <code>+</code> at the top of the POS to pause a customer having payment issues and serve the next person immediately.</li>
            <li><strong>Touch Numpad &amp; +/- Qty:</strong> Adjust quantity with <code>+</code> / <code>-</code>, type directly, or tap the touch numpad.</li>
            <li><strong>Permissions:</strong> Controlled by <code>Store.Pos</code> and Store Settings governance toggles.</li>
          </ul>
        </div>
      </div>

      <!-- DAILY POS REPORT, SALES HISTORY & CASHIER SESSIONS -->
      <div class="pos-history-section">
        <div class="history-header-bar">
          <div class="history-tabs">
            <button type="button" class="hist-tab" [class.active]="historyTab === 'orders'" (click)="switchHistoryTab('orders')">
              <span class="material-symbols-outlined">receipt_long</span>
              <span>POS Sales History</span>
            </button>
            <button type="button" class="hist-tab" [class.active]="historyTab === 'sessions'" (click)="switchHistoryTab('sessions')">
              <span class="material-symbols-outlined">badge</span>
              <span>POS Cashier Sessions</span>
            </button>
          </div>
          <div class="date-pills">
            <button type="button" class="dpill" [class.active]="datePreset === 'today'" (click)="setDatePreset('today')">Today</button>
            <button type="button" class="dpill" [class.active]="datePreset === 'yesterday'" (click)="setDatePreset('yesterday')">Yesterday</button>
            <button type="button" class="dpill" [class.active]="datePreset === 'week'" (click)="setDatePreset('week')">This Week</button>
            <input type="date" [(ngModel)]="filterFromDate" (change)="onCustomDateChange()" class="date-input" />
            <span>to</span>
            <input type="date" [(ngModel)]="filterToDate" (change)="onCustomDateChange()" class="date-input" />
          </div>
        </div>

        <div class="daily-kpi-grid" *ngIf="historyTab === 'orders'">
          <div class="kpi-card total" (click)="filterPayment = 'All'; loadOrderHistory(1)">
            <span class="kpi-label">Total POS Sales ({{ orderSummary.totalOrders }} orders)</span>
            <strong class="kpi-val">{{ currencySymbol }}{{ orderSummary.totalSales | number:'1.2-2' }}</strong>
          </div>
          <div class="kpi-card cash" (click)="filterPayment = 'CashAtCounter'; loadOrderHistory(1)">
            <span class="kpi-label">Cash Sales</span>
            <strong class="kpi-val">{{ currencySymbol }}{{ orderSummary.cashTotal | number:'1.2-2' }}</strong>
          </div>
          <div class="kpi-card card" (click)="filterPayment = 'CardAtCounter'; loadOrderHistory(1)">
            <span class="kpi-label">Card Sales</span>
            <strong class="kpi-val">{{ currencySymbol }}{{ orderSummary.cardTotal | number:'1.2-2' }}</strong>
          </div>
          <div class="kpi-card transfer" (click)="filterPayment = 'BankTransfer'; loadOrderHistory(1)">
            <span class="kpi-label">Bank Transfer</span>
            <strong class="kpi-val">{{ currencySymbol }}{{ orderSummary.transferTotal | number:'1.2-2' }}</strong>
          </div>
        </div>

        <div class="history-filter-bar">
          <input
            type="text"
            [(ngModel)]="historySearch"
            (keyup.enter)="reloadActiveHistory(1)"
            [placeholder]="historyTab === 'orders' ? 'Search POS Order ID, customer, cashier, or item...' : 'Search POS Cashier ID or staff full name...'"
            class="hist-search-input" />

          <select *ngIf="historyIsAdmin" [(ngModel)]="filterCashierUserId" (change)="reloadActiveHistory(1)" class="hist-select">
            <option value="All">All Cashiers</option>
            <option *ngFor="let c of availableCashiers" [value]="c.userId">{{ c.name }}</option>
          </select>

          <select *ngIf="historyTab === 'orders'" [(ngModel)]="filterPayment" (change)="loadOrderHistory(1)" class="hist-select">
            <option value="All">All Payments</option>
            <option value="CashAtCounter">Cash</option>
            <option value="CardAtCounter">Card</option>
            <option value="BankTransfer">Bank Transfer</option>
          </select>

          <span class="session-filter-pill" *ngIf="historyTab === 'orders' && filterSessionId">
            Filtered by Session
            <button type="button" (click)="clearSessionFilter()">&times;</button>
          </span>

          <button type="button" class="btn-filter-go" (click)="reloadActiveHistory(1)">Search</button>
        </div>

        <!-- TAB 1: POS SALES HISTORY TABLE -->
        <div class="hist-table-wrap" *ngIf="historyTab === 'orders'">
          <table class="hist-table">
            <thead>
              <tr>
                <th>S/N</th>
                <th>POS Order ID</th>
                <th>Time</th>
                <th>Cashier</th>
                <th>Items</th>
                <th>Payment</th>
                <th>Status</th>
                <th class="num">Total</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngIf="historyLoading"><td colspan="9" class="empty-cell">Loading POS sales history...</td></tr>
              <tr *ngIf="!historyLoading && orderHistoryRows.length === 0"><td colspan="9" class="empty-cell">No POS orders found for this selection.</td></tr>
              <tr *ngFor="let row of orderHistoryRows; let idx = index">
                <td>{{ (orderPage - 1) * historyPageSize + idx + 1 }}</td>
                <td><strong>{{ row.orderNumber }}</strong></td>
                <td>{{ row.createdAtUtc | date:'dd/MM/yyyy hh:mm a' }}</td>
                <td>{{ (row.cashierName && row.cashierName !== 'Staff') ? row.cashierName : salespersonName }}</td>
                <td>{{ row.itemCount }}</td>
                <td><span class="pay-badge">{{ formatPaymentLabel(row.paymentProvider) }}</span></td>
                <td>
                  <span class="kstage-pill" [ngClass]="'ks-' + (row.kitchenStage || 'Completed').toLowerCase()">
                    {{ formatKitchenStageLabel(row.kitchenStage, row.orderStatus) }}
                  </span>
                </td>
                <td class="num"><strong>{{ currencySymbol }}{{ row.totalAmount | number:'1.2-2' }}</strong></td>
                <td class="act-cell">
                  <button type="button" class="btn-row-complete" *ngIf="row.kitchenStage === 'ToCook' || row.kitchenStage === 'Ready'" (click)="markPosOrderCompleted(row)">Complete</button>
                  <button type="button" class="btn-row-details" (click)="openOrderDetails(row)">Details</button>
                </td>
              </tr>
            </tbody>
          </table>

          <div class="pagination-bar" *ngIf="orderTotalCount > 0">
            <div class="page-info">
              Showing {{ (orderPage - 1) * historyPageSize + 1 }}–{{ MathMin(orderPage * historyPageSize, orderTotalCount) }} of {{ orderTotalCount }}
              <label class="per-page-lbl">
                Per page:
                <select [(ngModel)]="historyPageSize" (change)="loadOrderHistory(1)">
                  <option [ngValue]="10">10</option>
                  <option [ngValue]="20">20</option>
                  <option [ngValue]="50">50</option>
                </select>
              </label>
            </div>
            <div class="page-btns">
              <button type="button" [disabled]="orderPage <= 1" (click)="loadOrderHistory(1)">&laquo;</button>
              <button type="button" [disabled]="orderPage <= 1" (click)="loadOrderHistory(orderPage - 1)">&lsaquo;</button>
              <button type="button" *ngFor="let p of getPageNumbers(orderPage, orderTotalPages)" [class.active]="p === orderPage" [disabled]="p === -1" (click)="p > 0 && loadOrderHistory(p)">
                {{ p === -1 ? '...' : p }}
              </button>
              <button type="button" [disabled]="orderPage >= orderTotalPages" (click)="loadOrderHistory(orderPage + 1)">&rsaquo;</button>
              <button type="button" [disabled]="orderPage >= orderTotalPages" (click)="loadOrderHistory(orderTotalPages)">&raquo;</button>
            </div>
          </div>
        </div>

        <!-- TAB 2: POS CASHIER SESSIONS (LOGIN / LOGOUT) TABLE -->
        <div class="hist-table-wrap" *ngIf="historyTab === 'sessions'">
          <table class="hist-table">
            <thead>
              <tr>
                <th>S/N</th>
                <th>POS Cashier ID</th>
                <th>User Full Name</th>
                <th class="num">Total Orders</th>
                <th class="num">Cash</th>
                <th class="num">Card</th>
                <th class="num">Transfer</th>
                <th class="num">Total</th>
                <th>Time In</th>
                <th>Time Out</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngIf="historyLoading"><td colspan="11" class="empty-cell">Loading POS sessions...</td></tr>
              <tr *ngIf="!historyLoading && sessionHistoryRows.length === 0"><td colspan="11" class="empty-cell">No POS cashier sessions found for this range.</td></tr>
              <tr *ngFor="let s of sessionHistoryRows; let idx = index">
                <td>{{ (sessionPage - 1) * historyPageSize + idx + 1 }}</td>
                <td><strong>{{ s.posCashierId }}</strong></td>
                <td>{{ s.cashierFullName }}</td>
                <td class="num">{{ s.totalOrders }}</td>
                <td class="num">{{ currencySymbol }}{{ s.cashTotal | number:'1.2-2' }}</td>
                <td class="num">{{ currencySymbol }}{{ s.cardTotal | number:'1.2-2' }}</td>
                <td class="num">{{ currencySymbol }}{{ s.transferTotal | number:'1.2-2' }}</td>
                <td class="num"><strong>{{ currencySymbol }}{{ s.grandTotal | number:'1.2-2' }}</strong></td>
                <td>{{ s.timeInUtc | date:'dd/MM/yyyy hh:mm a' }}</td>
                <td>
                  <span *ngIf="s.timeOutUtc">{{ s.timeOutUtc | date:'dd/MM/yyyy hh:mm a' }}</span>
                  <span class="active-pill" *ngIf="!s.timeOutUtc">Active</span>
                </td>
                <td><button type="button" class="btn-row-details" (click)="viewSessionOrders(s)">Orders</button></td>
              </tr>
            </tbody>
          </table>

          <div class="pagination-bar" *ngIf="sessionTotalCount > 0">
            <div class="page-info">
              Showing {{ (sessionPage - 1) * historyPageSize + 1 }}–{{ MathMin(sessionPage * historyPageSize, sessionTotalCount) }} of {{ sessionTotalCount }}
              <label class="per-page-lbl">
                Per page:
                <select [(ngModel)]="historyPageSize" (change)="loadSessionHistory(1)">
                  <option [ngValue]="10">10</option>
                  <option [ngValue]="20">20</option>
                  <option [ngValue]="50">50</option>
                </select>
              </label>
            </div>
            <div class="page-btns">
              <button type="button" [disabled]="sessionPage <= 1" (click)="loadSessionHistory(1)">&laquo;</button>
              <button type="button" [disabled]="sessionPage <= 1" (click)="loadSessionHistory(sessionPage - 1)">&lsaquo;</button>
              <button type="button" *ngFor="let p of getPageNumbers(sessionPage, sessionTotalPages)" [class.active]="p === sessionPage" [disabled]="p === -1" (click)="p > 0 && loadSessionHistory(p)">
                {{ p === -1 ? '...' : p }}
              </button>
              <button type="button" [disabled]="sessionPage >= sessionTotalPages" (click)="loadSessionHistory(sessionPage + 1)">&rsaquo;</button>
              <button type="button" [disabled]="sessionPage >= sessionTotalPages" (click)="loadSessionHistory(sessionTotalPages)">&raquo;</button>
            </div>
          </div>
        </div>
      </div>

      <!-- ORDER DETAILS & REPRINT RECEIPT MODAL (ENTRY PAGE) -->
      <div class="pos-modal-backdrop" *ngIf="selectedOrderDetail" (click)="selectedOrderDetail = null">
        <div class="pos-modal detail-modal" (click)="$event.stopPropagation()">
          <div class="detail-head">
            <div>
              <h3>Order {{ selectedOrderDetail.orderNumber }}</h3>
              <small>Cashier: <strong>{{ selectedOrderDetail.cashierName }}</strong> &middot; {{ selectedOrderDetail.createdAtUtc | date:'dd/MM/yyyy hh:mm a' }}</small>
            </div>
            <button type="button" class="btn-outline" (click)="selectedOrderDetail = null">&times;</button>
          </div>
          <div class="detail-items">
            <div class="detail-item-row" *ngFor="let it of selectedOrderDetail.items">
              <span>{{ it.quantity }} &times; {{ it.productTitle }}</span>
              <strong>{{ currencySymbol }}{{ it.totalPrice | number:'1.2-2' }}</strong>
            </div>
          </div>
          <div class="detail-totals">
            <div><span>Subtotal</span><span>{{ currencySymbol }}{{ selectedOrderDetail.subtotal | number:'1.2-2' }}</span></div>
            <div *ngIf="selectedOrderDetail.discountAmount > 0"><span>Discount</span><span>-{{ currencySymbol }}{{ selectedOrderDetail.discountAmount | number:'1.2-2' }}</span></div>
            <div class="grand"><span>Total ({{ formatPaymentLabel(selectedOrderDetail.paymentProvider) }})</span><strong>{{ currencySymbol }}{{ selectedOrderDetail.totalAmount | number:'1.2-2' }}</strong></div>
          </div>
          <div class="pos-modal-actions">
            <button type="button" class="btn-outline" (click)="reprintPastOrder(selectedOrderDetail)">Print Receipt</button>
            <button type="button" class="btn-primary" (click)="selectedOrderDetail = null">Close</button>
          </div>
        </div>
      </div>
    </div>

    <!-- FULL-SCREEN POS WORKSPACE -->
    <div class="pos-fullscreen" [class.dark]="darkMode" *ngIf="isFullScreen">
      <!-- Top Bar -->
      <header class="pos-topbar no-print">
        <div class="pos-tabs-strip">
          <button
            *ngFor="let t of tabs"
            type="button"
            class="ticket-tab"
            [class.active]="t.id === activeTabId"
            (click)="switchTab(t.id)">
            <span>{{ t.label }}</span>
            <span class="tab-kbadge cook" *ngIf="t.kitchenStage === 'ToCook'">To Cook</span>
            <span class="tab-kbadge ready" *ngIf="t.kitchenStage === 'Ready'">Kitchen Done</span>
            <span class="tab-count" *ngIf="!t.kitchenStage && t.items.length > 0">{{ getTabQty(t) }}</span>
            <span class="tab-close" *ngIf="tabs.length > 1" (click)="closeTab(t.id, $event)">&times;</span>
          </button>
          <button type="button" class="ticket-add-btn" title="New customer tab" (click)="addTab()">+ New Tab</button>
        </div>

        <div class="pos-top-right">
          <div class="salesperson-chip">
            <span class="material-symbols-outlined">badge</span>
            <span>{{ salespersonName }}</span>
          </div>

          <div class="search-wrap" *ngIf="screenMode === 'register'">
            <span class="material-symbols-outlined">search</span>
            <input
              type="text"
              [(ngModel)]="searchTerm"
              (keyup.enter)="onBarcodeOrSearchEnter()"
              placeholder="Search product or scan barcode..."
              class="pos-search-input" />
            <button type="button" class="scan-cam-btn" title="Camera Scan Barcode" (click)="openCameraScanner()">
              <span class="material-symbols-outlined">qr_code_scanner</span>
            </button>
          </div>

          <button type="button" class="top-icon-btn desktop-only" title="Shift Sales History" (click)="openInPosHistory()">
            <span class="material-symbols-outlined">history</span>
          </button>
          <button type="button" class="top-icon-btn desktop-only" title="Cash In / Out" (click)="showCashModal = true">
            <span class="material-symbols-outlined">payments</span>
          </button>
          <button type="button" class="top-icon-btn desktop-only" title="Toggle Dark Mode" (click)="darkMode = !darkMode">
            <span class="material-symbols-outlined">{{ darkMode ? 'light_mode' : 'dark_mode' }}</span>
          </button>
          <button type="button" class="top-icon-btn desktop-only" title="Reload Products & Prices" [disabled]="reloadingCatalog" (click)="loadPosProducts(true)">
            <span class="material-symbols-outlined" [class.spin-icon]="reloadingCatalog">refresh</span>
          </button>
          <button type="button" class="top-exit-btn desktop-only" (click)="openCloseRegisterModal()">
            Close Register
          </button>
          <button type="button" class="top-exit-btn outline desktop-only" (click)="exitFullScreen()">
            Exit POS
          </button>

          <!-- Mobile Compact Menu & Exit -->
          <div class="mobile-menu-wrap">
            <button type="button" class="top-icon-btn" title="More Actions" (click)="showMobileTopMenu = !showMobileTopMenu">
              <span class="material-symbols-outlined">more_horiz</span>
            </button>
            <button type="button" class="top-exit-btn outline" (click)="exitFullScreen()">Exit</button>
            <div class="mobile-pos-menu" *ngIf="showMobileTopMenu" (click)="showMobileTopMenu = false">
              <div class="mpm-user">{{ salespersonName }}</div>
              <button type="button" (click)="openInPosHistory()"><span class="material-symbols-outlined">history</span> Shift History</button>
              <button type="button" (click)="showCashModal = true"><span class="material-symbols-outlined">payments</span> Cash In / Out</button>
              <button type="button" (click)="darkMode = !darkMode"><span class="material-symbols-outlined">{{ darkMode ? 'light_mode' : 'dark_mode' }}</span> {{ darkMode ? 'Light Mode' : 'Dark Mode' }}</button>
              <button type="button" (click)="loadPosProducts()"><span class="material-symbols-outlined">refresh</span> Reload Products</button>
              <button type="button" class="danger" (click)="openCloseRegisterModal()"><span class="material-symbols-outlined">lock</span> Close Register</button>
            </div>
          </div>
        </div>
      </header>

      <!-- SCREEN 1: REGISTER (LEFT CART + NUMPAD | RIGHT PRODUCT GRID) -->
      <div class="pos-register-body no-print" [class.mobile-view-cart]="mobilePosPane === 'cart'" *ngIf="screenMode === 'register'">
        <!-- Left Pane: Cart & Numpad -->
        <section class="pos-left-pane">
          <div class="mobile-cart-backbar">
            <button type="button" class="btn-back-prods" (click)="mobilePosPane = 'products'">
              <span class="material-symbols-outlined">arrow_back</span>
              <span>Back to Products</span>
            </button>
            <strong>{{ activeTab.label }} ({{ getTabQty(activeTab) }})</strong>
          </div>
          <div class="cart-customer-bar">
            <input type="text" [(ngModel)]="activeTab.customerName" (ngModelChange)="persistTabs()" placeholder="Customer Name (Optional)" class="cust-input" />
            <ng-container *ngIf="enableRestaurantMode">
              <select [(ngModel)]="activeTab.serviceMode" (ngModelChange)="persistTabs()" class="mode-select">
                <option value="DirectSale">Direct Sale</option>
                <option value="DineIn">Dine In</option>
                <option value="Takeout">Takeout</option>
                <option value="Delivery">Delivery</option>
              </select>
              <input *ngIf="activeTab.serviceMode === 'DineIn'" type="text" [(ngModel)]="activeTab.tableNumber" (ngModelChange)="persistTabs()" placeholder="Table #" class="table-input" />
            </ng-container>
          </div>

          <div class="cart-lines">
            <div
              *ngFor="let line of activeTab.items; let idx = index"
              class="cart-line"
              [class.selected]="selectedLineIndex === idx"
              (click)="selectLine(idx)">
              <div class="line-top">
                <strong class="line-title">{{ line.title }}</strong>
                <div class="line-total">{{ currencySymbol }}{{ getLineTotal(line) | number:'1.2-2' }}</div>
              </div>
              <div class="line-bottom">
                <div class="qty-controls" (click)="$event.stopPropagation()">
                  <button type="button" class="qty-btn" (click)="stepQty(idx, -1)">-</button>
                  <input
                    type="number"
                    min="1"
                    class="qty-edit-input"
                    [ngModel]="line.quantity"
                    (ngModelChange)="setLineQty(idx, $event)" />
                  <button type="button" class="qty-btn" (click)="stepQty(idx, 1)">+</button>
                </div>
                <span class="unit-price-lbl">
                  &#64; {{ currencySymbol }}{{ line.unitPrice | number:'1.2-2' }}
                  <span class="disc-badge" *ngIf="line.discountPercent > 0">-{{ line.discountPercent }}%</span>
                </span>
                <button type="button" class="line-del-btn" (click)="removeLine(idx, $event)">&times;</button>
              </div>
            </div>

            <div class="empty-cart" *ngIf="activeTab.items.length === 0">
              <span class="material-symbols-outlined">shopping_basket</span>
              <p>Tap a product or scan a barcode to start</p>
            </div>
          </div>

          <!-- Totals & Cash Discount -->
          <div class="cart-totals">
            <div class="tot-row" *ngIf="allowPosCashDiscount">
              <span>Cash Discount ({{ currencySymbol }})</span>
              <input type="number" min="0" step="0.01" [(ngModel)]="activeTab.cashDiscount" (ngModelChange)="persistTabs()" class="cash-disc-input" />
            </div>
            <div class="tot-row">
              <span>Subtotal</span>
              <span>{{ currencySymbol }}{{ cartSubtotal | number:'1.2-2' }}</span>
            </div>
            <div class="tot-row grand">
              <span>Total</span>
              <strong>{{ currencySymbol }}{{ cartTotal | number:'1.2-2' }}</strong>
            </div>
          </div>

          <!-- Touch Numpad + Payment CTA -->
          <div class="numpad-wrap">
            <div class="numpad-grid">
              <button type="button" class="np-key" (click)="pressDigit('1')">1</button>
              <button type="button" class="np-key" (click)="pressDigit('2')">2</button>
              <button type="button" class="np-key" (click)="pressDigit('3')">3</button>
              <button type="button" class="np-mode" [class.active]="numpadMode === 'qty'" (click)="setNumpadMode('qty')">Qty</button>

              <button type="button" class="np-key" (click)="pressDigit('4')">4</button>
              <button type="button" class="np-key" (click)="pressDigit('5')">5</button>
              <button type="button" class="np-key" (click)="pressDigit('6')">6</button>
              <button type="button" class="np-mode" [class.active]="numpadMode === 'pct'" [disabled]="!allowPosPercentDiscount" (click)="setNumpadMode('pct')" [title]="allowPosPercentDiscount ? 'Line % Discount' : 'Enable in Store Settings'">%</button>

              <button type="button" class="np-key" (click)="pressDigit('7')">7</button>
              <button type="button" class="np-key" (click)="pressDigit('8')">8</button>
              <button type="button" class="np-key" (click)="pressDigit('9')">9</button>
              <button type="button" class="np-mode" [class.active]="numpadMode === 'price'" [disabled]="!allowPosPriceOverride" (click)="setNumpadMode('price')" [title]="allowPosPriceOverride ? 'Override Unit Price' : 'Enable in Store Settings'">Price</button>

              <button type="button" class="np-key clear" (click)="clearNumpadBuffer()">C</button>
              <button type="button" class="np-key" (click)="pressDigit('0')">0</button>
              <button type="button" class="np-key" (click)="pressDigit('.')">.</button>
              <button type="button" class="np-key del" (click)="backspaceNumpad()">&#9003;</button>
            </div>

            <div class="pos-cta-row">
              <button type="button" class="btn-new-tab" (click)="addTab()">+ Hold / Next</button>
              <button type="button" class="btn-go-payment" [disabled]="activeTab.items.length === 0 || !canEdit" (click)="openPaymentScreen()">
                Payment ({{ currencySymbol }}{{ cartTotal | number:'1.2-2' }})
              </button>
            </div>
          </div>
        </section>

        <!-- Right Pane: Color-Coded Categories & Product Tiles -->
        <section class="pos-right-pane">
          <div class="cat-bar">
            <button type="button" class="cat-pill" [class.active]="selectedCategoryId === ''" (click)="selectedCategoryId = ''">All Items</button>
            <button
              *ngFor="let c of categories; let ci = index"
              type="button"
              class="cat-pill"
              [style.borderBottomColor]="getCatColor(ci)"
              [class.active]="selectedCategoryId === c.id"
              (click)="selectedCategoryId = c.id">
              {{ c.title }}
            </button>
          </div>

          <div class="prod-grid" (scroll)="onProductGridScroll($event)">
            <button
              *ngFor="let p of filteredProducts; let pi = index"
              type="button"
              class="prod-tile"
              [style.borderBottomColor]="getProductAccent(p, pi)"
              (click)="addProductToCart(p)">
              <span class="tile-qty-badge" *ngIf="getCartQtyForProduct(p.id) > 0">{{ getCartQtyForProduct(p.id) }}</span>
              <span class="tile-name">{{ p.title }}</span>
              <span class="tile-price">{{ currencySymbol }}{{ p.price | number:'1.2-2' }}</span>
              <small class="tile-stock" *ngIf="p.trackInventory">Stock: {{ p.stockQuantity }}</small>
            </button>
            <div class="empty-grid" *ngIf="filteredProducts.length === 0">No matching products found.</div>
            <div class="empty-grid" *ngIf="posHasMore" style="grid-column: 1 / -1; padding: 10px 0;">
              <button type="button" class="btn-outline" (click)="loadMorePosProducts()" [disabled]="posLoadingMore" style="padding: 6px 14px; font-size: 12px; border-radius: 999px;">
                {{ posLoadingMore ? 'Loading 20 more...' : ('Showing ' + products.length + ' of ' + posTotalCount + ' • Load 20 More') }}
              </button>
            </div>
          </div>
        </section>

        <!-- Mobile Sticky Bottom Checkout Bar -->
        <div class="mobile-checkout-bar">
          <button type="button" class="mcb-cart-btn" (click)="mobilePosPane = 'cart'">
            <span class="material-symbols-outlined">receipt_long</span>
            <span>Order ({{ getTabQty(activeTab) }})</span>
          </button>
          <button type="button" class="mcb-pay-btn" [disabled]="activeTab.items.length === 0 || !canEdit" (click)="openPaymentScreen()">
            <span>Pay {{ currencySymbol }}{{ cartTotal | number:'1.2-2' }}</span>
            <span class="material-symbols-outlined">chevron_right</span>
          </button>
        </div>
      </div>

      <!-- SCREEN 2: PAYMENT SCREEN -->
      <div class="pos-payment-screen no-print" *ngIf="screenMode === 'payment'">
        <div class="pay-left">
          <h3>Select Payment Method</h3>
          <div class="pay-methods">
            <button type="button" class="pay-method-btn" [class.active]="paymentProvider === 'CashAtCounter'" (click)="paymentProvider = 'CashAtCounter'">
              <span class="material-symbols-outlined">payments</span> Cash
            </button>
            <button type="button" class="pay-method-btn" [class.active]="paymentProvider === 'CardAtCounter'" (click)="paymentProvider = 'CardAtCounter'">
              <span class="material-symbols-outlined">credit_card</span> Card
            </button>
            <button type="button" class="pay-method-btn" [class.active]="paymentProvider === 'BankTransfer'" (click)="paymentProvider = 'BankTransfer'">
              <span class="material-symbols-outlined">account_balance</span> Bank Transfer
            </button>
          </div>

          <div class="cash-tender-box" *ngIf="paymentProvider === 'CashAtCounter'">
            <label>Cash Tendered ({{ currencySymbol }})
              <input type="number" min="0" step="0.01" [(ngModel)]="cashTendered" class="tender-input" />
            </label>
            <div class="quick-cash-row">
              <button type="button" class="qc-btn" (click)="cashTendered = cartTotal">Exact</button>
              <button type="button" class="qc-btn" (click)="addTender(10)">+10</button>
              <button type="button" class="qc-btn" (click)="addTender(20)">+20</button>
              <button type="button" class="qc-btn" (click)="addTender(50)">+50</button>
            </div>
          </div>

          <label class="pay-notes-lbl">Order Notes
            <input type="text" [(ngModel)]="activeTab.notes" placeholder="Optional note or transfer ref" />
          </label>

          <label class="kitchen-send-toggle" *ngIf="enableRestaurantMode">
            <input type="checkbox" [(ngModel)]="sendToKitchen" />
            <span>Send order to <strong>Kitchen (KDS)</strong> after payment</span>
          </label>

          <div class="pay-actions" *ngIf="!activeTab.kitchenOrderId">
            <button type="button" class="btn-pay-back" (click)="backToRegister()">&lsaquo; Back</button>
            <button type="button" class="btn-pay-validate" [disabled]="submitting" (click)="completeSale()">
              {{ submitting ? 'Processing...' : (enableRestaurantMode && sendToKitchen ? 'Pay & Send to Kitchen' : 'Complete Sale') }}
            </button>
          </div>
          <div class="pay-paid-lock" *ngIf="activeTab.kitchenOrderId">
            <div class="ppl-badge">&#10003; Payment Recorded ({{ activeTab.kitchenOrderNumber }})</div>
            <button type="button" class="btn-pay-back" (click)="addTab()">+ Serve Next Customer</button>
          </div>
        </div>

        <div class="pay-right-col">
          <div class="pay-center">
            <div class="due-label">{{ activeTab.kitchenOrderId ? 'Amount Paid' : 'Amount Due' }}</div>
            <div class="due-big">{{ currencySymbol }}{{ (activeTab.paidReceipt?.total ?? cartTotal) | number:'1.2-2' }}</div>
            <div class="change-box" *ngIf="!activeTab.kitchenOrderId && paymentProvider === 'CashAtCounter' && (cashTendered || 0) >= cartTotal">
              Change Due: <strong>{{ currencySymbol }}{{ ((cashTendered || 0) - cartTotal) | number:'1.2-2' }}</strong>
            </div>
            <div class="change-box" *ngIf="activeTab.kitchenOrderId">
              Paid via {{ activeTab.paidReceipt?.paymentMethod || 'Cash' }} &middot; Pickup #{{ activeTab.kitchenPickupCode || 'N/A' }}
            </div>
          </div>

          <!-- 3-PHASE KITCHEN PROGRESS TRACKER (SHOWN BELOW AMOUNT DUE AFTER PAY & SEND TO KITCHEN) -->
          <div class="kitchen-tracker-card" *ngIf="activeTab.kitchenOrderId">
            <div class="kt-head">
              <div>
                <h4>Kitchen Progress &mdash; {{ activeTab.kitchenOrderNumber }}</h4>
                <small>Order stays on this tab until you click Complete Order.</small>
              </div>
              <button type="button" class="btn-row-details" (click)="refreshOpenTabKitchenStages()">Refresh Status</button>
            </div>

            <div class="kt-steps">
              <div class="kt-step done">
                <span class="kt-dot">&#10003;</span>
                <div>
                  <strong>1. Paid &amp; Sent to Kitchen</strong>
                  <small>Payment confirmed</small>
                </div>
              </div>
              <div class="kt-line" [class.done]="activeTab.kitchenStage === 'Ready' || activeTab.kitchenStage === 'Completed'"></div>
              <div class="kt-step" [class.active]="activeTab.kitchenStage === 'ToCook'" [class.done]="activeTab.kitchenStage === 'Ready' || activeTab.kitchenStage === 'Completed'">
                <span class="kt-dot">{{ activeTab.kitchenStage === 'ToCook' ? '2' : '&#10003;' }}</span>
                <div>
                  <strong>2. Preparing in Kitchen</strong>
                  <small>{{ activeTab.kitchenStage === 'ToCook' ? 'Cooking on KDS...' : 'Cooked' }}</small>
                </div>
              </div>
              <div class="kt-line" [class.done]="activeTab.kitchenStage === 'Ready' || activeTab.kitchenStage === 'Completed'"></div>
              <div class="kt-step" [class.ready-now]="activeTab.kitchenStage === 'Ready'" [class.done]="activeTab.kitchenStage === 'Completed'">
                <span class="kt-dot">{{ activeTab.kitchenStage === 'Ready' ? '&#10003;' : '3' }}</span>
                <div>
                  <strong>3. Kitchen Done</strong>
                  <small>{{ activeTab.kitchenStage === 'Ready' ? 'Ready for handover!' : 'Awaiting kitchen' }}</small>
                </div>
              </div>
            </div>

            <div class="kt-actions">
              <button type="button" class="btn-outline" (click)="printTabReceipt(activeTab)">Print Receipt</button>
              <button type="button" class="btn-complete-kitchen" [disabled]="submitting" (click)="completeKitchenTab(activeTab)">
                {{ submitting ? 'Completing...' : 'Complete Order & Close Tab' }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- SCREEN 3: RECEIPT / AMOUNT PAID SCREEN -->
      <div class="pos-receipt-screen" *ngIf="screenMode === 'receipt' && lastReceipt">
        <div class="receipt-actions-bar no-print">
          <div class="paid-banner">
            <span class="check-circle">&#10003;</span>
            <div>
              <h2>Amount Paid: {{ currencySymbol }}{{ lastReceipt.total | number:'1.2-2' }}</h2>
              <small *ngIf="lastReceipt.changeGiven > 0">Change Given: {{ currencySymbol }}{{ lastReceipt.changeGiven | number:'1.2-2' }}</small>
              <div class="kitchen-sent-badge" *ngIf="lastReceipt.sentToKitchen">
                Sent to Kitchen (To Cook)<span *ngIf="lastReceipt.pickupCode"> &middot; Pickup #{{ lastReceipt.pickupCode }}</span>
              </div>
            </div>
          </div>
          <div class="rcpt-btns">
            <button type="button" class="btn-rcpt" (click)="printThermalReceipt()">
              <span class="material-symbols-outlined">print</span> Print Receipt
            </button>
            <button type="button" class="btn-rcpt primary" (click)="finishReceiptAndNext()">
              Next Customer &rsaquo;
            </button>
          </div>
        </div>

        <!-- Simple 80mm Thermal Receipt -->
        <div class="thermal-receipt" id="thermal-receipt-area">
          <div class="tr-center">
            <h3 class="tr-store">{{ storeName }}</h3>
            <div>Ticket: {{ lastReceipt.orderNumber }}</div>
            <div>{{ lastReceipt.createdAtUtc | date:'dd/MM/yyyy hh:mm a' }}</div>
            <div>Served by: {{ lastReceipt.servedBy }}</div>
            <div *ngIf="lastReceipt.tableLabel">{{ lastReceipt.tableLabel }}</div>
          </div>
          <hr class="tr-hr" />
          <div class="tr-items">
            <div class="tr-item" *ngFor="let it of lastReceipt.items">
              <div>{{ it.quantity }} x {{ it.productTitle }}</div>
              <div>{{ currencySymbol }}{{ it.totalPrice | number:'1.2-2' }}</div>
            </div>
          </div>
          <hr class="tr-hr" />
          <div class="tr-row"><span>Subtotal:</span><span>{{ currencySymbol }}{{ lastReceipt.subtotal | number:'1.2-2' }}</span></div>
          <div class="tr-row" *ngIf="lastReceipt.discountAmount > 0"><span>Discount:</span><span>-{{ currencySymbol }}{{ lastReceipt.discountAmount | number:'1.2-2' }}</span></div>
          <div class="tr-row" *ngIf="lastReceipt.taxAmount > 0"><span>Tax:</span><span>{{ currencySymbol }}{{ lastReceipt.taxAmount | number:'1.2-2' }}</span></div>
          <div class="tr-row tr-total"><span>TOTAL:</span><span>{{ currencySymbol }}{{ lastReceipt.total | number:'1.2-2' }}</span></div>
          <div class="tr-row"><span>Payment ({{ lastReceipt.paymentMethod }}):</span><span>{{ currencySymbol }}{{ (lastReceipt.cashTendered ?? lastReceipt.total) | number:'1.2-2' }}</span></div>
          <div class="tr-row" *ngIf="lastReceipt.changeGiven > 0"><span>Change:</span><span>{{ currencySymbol }}{{ lastReceipt.changeGiven | number:'1.2-2' }}</span></div>
          <hr class="tr-hr" />
          <div class="tr-center tr-foot">Thank you for your patronage!</div>
        </div>
      </div>

      <!-- Cash In/Out Modal -->
      <div class="pos-modal-backdrop no-print" *ngIf="showCashModal" (click)="showCashModal = false">
        <div class="pos-modal" (click)="$event.stopPropagation()">
          <h3>Cash Drawer In / Out</h3>
          <label>Type
            <select [(ngModel)]="cashTxType">
              <option value="OpeningFloat">Cash In (Opening Float / Top-up)</option>
              <option value="Withdrawal">Cash Out (Payout / Drop)</option>
            </select>
          </label>
          <label>Amount ({{ currencySymbol }})
            <input type="number" min="0.01" step="0.01" [(ngModel)]="cashTxAmount" />
          </label>
          <label>Reason / Note
            <input type="text" [(ngModel)]="cashTxNotes" placeholder="Shift float or payout reason" />
          </label>
          <div class="pos-modal-actions">
            <button type="button" class="btn-outline" (click)="showCashModal = false">Cancel</button>
            <button type="button" class="btn-primary" (click)="submitCashInOut()">Save</button>
          </div>
        </div>
      </div>

      <!-- Close Register Summary Modal -->
      <div class="pos-modal-backdrop no-print" *ngIf="showCloseModal" (click)="showCloseModal = false">
        <div class="pos-modal" (click)="$event.stopPropagation()">
          <h3>Close Register &mdash; Shift Summary</h3>
          <p>Salesperson: <strong>{{ salespersonName }}</strong> <span *ngIf="activePosCashierId">({{ activePosCashierId }})</span></p>
          <div class="shift-stats">
            <div><span>Session Sales:</span><strong>{{ sessionSalesCount }} orders</strong></div>
            <div><span>Cash Collected:</span><strong>{{ currencySymbol }}{{ sessionCashTotal | number:'1.2-2' }}</strong></div>
            <div><span>Card Collected:</span><strong>{{ currencySymbol }}{{ sessionCardTotal | number:'1.2-2' }}</strong></div>
            <div><span>Transfer Collected:</span><strong>{{ currencySymbol }}{{ sessionTransferTotal | number:'1.2-2' }}</strong></div>
          </div>
          <div class="pos-modal-actions">
            <button type="button" class="btn-outline" (click)="showCloseModal = false">Keep Selling</button>
            <button type="button" class="btn-danger" (click)="confirmCloseRegister()">Close &amp; Exit POS</button>
          </div>
        </div>
      </div>

      <!-- IN-POS SHIFT SALES HISTORY MODAL -->
      <div class="pos-modal-backdrop no-print" *ngIf="showInPosHistoryModal" (click)="showInPosHistoryModal = false">
        <div class="pos-modal inpos-history-modal" (click)="$event.stopPropagation()">
          <div class="detail-head">
            <div>
              <h3>POS Sales History &mdash; {{ salespersonName }}</h3>
              <small *ngIf="activePosCashierId">Session: <strong>{{ activePosCashierId }}</strong> &middot; Opened {{ activeSessionTimeIn | date:'hh:mm a' }}</small>
            </div>
            <div class="inpos-hist-toggle" *ngIf="historyIsAdmin">
              <button type="button" class="dpill" [class.active]="inPosHistoryScope === 'shift'" (click)="inPosHistoryScope = 'shift'; loadInPosShiftOrders()">My Shift</button>
              <button type="button" class="dpill" [class.active]="inPosHistoryScope === 'today'" (click)="inPosHistoryScope = 'today'; loadInPosShiftOrders()">All Today</button>
            </div>
          </div>
          <div class="shift-stats">
            <div><span>Orders:</span><strong>{{ inPosShiftOrders.length }}</strong></div>
            <div><span>Cash:</span><strong>{{ currencySymbol }}{{ inPosShiftCash | number:'1.2-2' }}</strong></div>
            <div><span>Card:</span><strong>{{ currencySymbol }}{{ inPosShiftCard | number:'1.2-2' }}</strong></div>
            <div><span>Transfer:</span><strong>{{ currencySymbol }}{{ inPosShiftTransfer | number:'1.2-2' }}</strong></div>
          </div>
          <div class="inpos-orders-list">
            <div class="inpos-empty" *ngIf="inPosShiftOrders.length === 0">No sales recorded in this view yet.</div>
            <div class="inpos-order-row" *ngFor="let o of inPosShiftOrders">
              <div>
                <div class="row-title-line">
                  <strong>{{ o.orderNumber }}</strong>
                  <span class="kstage-pill" *ngIf="o.kitchenStage" [ngClass]="'ks-' + o.kitchenStage.toLowerCase()">
                    {{ formatKitchenStageLabel(o.kitchenStage, o.orderStatus) }}
                  </span>
                </div>
                <div class="sub">{{ o.createdAtUtc | date:'hh:mm a' }} &middot; {{ o.cashierName }} &middot; {{ o.itemCount }} item(s) &middot; {{ formatPaymentLabel(o.paymentProvider) }}</div>
              </div>
              <div class="row-right">
                <strong>{{ currencySymbol }}{{ o.totalAmount | number:'1.2-2' }}</strong>
                <button type="button" class="btn-row-complete" *ngIf="o.kitchenStage === 'ToCook' || o.kitchenStage === 'Ready'" (click)="markPosOrderCompleted(o)">Complete</button>
                <button type="button" class="btn-row-details" (click)="reprintPastOrder(o)">Receipt</button>
              </div>
            </div>
          </div>
          <div class="pos-modal-actions">
            <button type="button" class="btn-primary" (click)="showInPosHistoryModal = false">Back to Register</button>
          </div>
        </div>
      </div>

      <!-- REFRESH GUARD WARNING MODAL (F5 / CTRL+R) -->
      <div class="pos-modal-backdrop no-print" *ngIf="showRefreshGuardModal" (click)="showRefreshGuardModal = false">
        <div class="pos-modal" (click)="$event.stopPropagation()">
          <h3>POS Register is Active</h3>
          <p>Refreshing the browser will exit Full-Screen POS sales mode. Your open tabs are saved, but you will leave the active register screen.</p>
          <div class="pos-modal-actions">
            <button type="button" class="btn-outline" (click)="showRefreshGuardModal = false">Keep Selling</button>
            <button type="button" class="btn-danger" (click)="confirmForceBrowserRefresh()">Reload Anyway</button>
          </div>
        </div>
      </div>

      <!-- CAMERA BARCODE SCANNER MODAL (MOBILE & WEBCAM) -->
      <div class="pos-modal-backdrop no-print" *ngIf="showCameraScanner" (click)="closeCameraScanner()">
        <div class="pos-modal scanner-modal" (click)="$event.stopPropagation()">
          <div class="detail-head">
            <div>
              <h3>Scan Product Barcode</h3>
              <small>Point camera at EAN/UPC/QR barcode to add to {{ activeTab.label }}</small>
            </div>
            <button type="button" class="btn-outline" (click)="closeCameraScanner()">&times;</button>
          </div>

          <div class="scanner-video-wrap" *ngIf="cameraSupported">
            <video #scannerVideo autoplay playsinline muted class="scanner-video"></video>
            <div class="scanner-reticle"></div>
          </div>

          <div class="scanner-status" [class.ok]="lastScanOk" *ngIf="lastScanMessage">
            {{ lastScanMessage }}
          </div>

          <div class="manual-scan-row">
            <input
              type="text"
              [(ngModel)]="manualScanCode"
              (keyup.enter)="submitManualScan()"
              placeholder="Or type/scan barcode or SKU..."
              class="cust-input" />
            <button type="button" class="btn-primary" (click)="submitManualScan()">Add</button>
          </div>

          <div class="pos-modal-actions">
            <button type="button" class="btn-primary" (click)="closeCameraScanner()">Done Scanning</button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .pos-entry-page { padding: 0; width: 100%; max-width: 100%; box-sizing: border-box; overflow-x: hidden; }
    .entry-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(300px, 100%), 1fr)); gap: 1.25rem; }
    .entry-hero-card, .entry-info-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 1.5rem; min-width: 0; max-width: 100%; box-sizing: border-box; }
    .hero-badge { display: inline-block; background: #dcfce7; color: #166534; font-size: 0.74rem; font-weight: 700; padding: 0.25rem 0.65rem; border-radius: 999px; margin-bottom: 0.6rem; }
    .entry-hero-card h2 { margin: 0 0 0.35rem; font-size: 1.4rem; }
    .policy-pills { display: flex; gap: 0.5rem; flex-wrap: wrap; margin: 1rem 0; }
    .pol-pill { background: #f1f5f9; color: #475569; padding: 0.3rem 0.65rem; border-radius: 999px; font-size: 0.78rem; font-weight: 600; }
    .pol-pill.on { background: #dbeafe; color: #1e40af; }
    .btn-start-sales { display: inline-flex; align-items: center; gap: 0.5rem; background: #1d4ed8; color: #fff; border: none; padding: 0.85rem 1.5rem; border-radius: 10px; font-size: 1rem; font-weight: 700; cursor: pointer; }
    .hint-text { display: block; margin-top: 0.75rem; color: #64748b; }
    .entry-info-card ul { padding-left: 1.1rem; color: #334155; line-height: 1.65; }

    /* Daily POS History & Sessions */
    .pos-history-section { margin-top: 1.5rem; background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 1.25rem; min-width: 0; max-width: 100%; box-sizing: border-box; }
    .history-header-bar { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; margin-bottom: 1rem; }
    .history-tabs { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    .hist-tab { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.55rem 1rem; border-radius: 9px; border: 1px solid #cbd5e1; background: #f8fafc; color: #334155; font-weight: 600; cursor: pointer; }
    .hist-tab.active { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
    .date-pills { display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap; font-size: 0.85rem; }
    .dpill { padding: 0.4rem 0.8rem; border-radius: 999px; border: 1px solid #cbd5e1; background: #fff; font-weight: 600; cursor: pointer; }
    .dpill.active { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
    .date-input { border: 1px solid #cbd5e1; border-radius: 8px; padding: 0.35rem 0.5rem; font-size: 0.85rem; }
    .daily-kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 0.85rem; margin-bottom: 1rem; }
    .kpi-card { background: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #1d4ed8; border-radius: 10px; padding: 0.85rem 1rem; cursor: pointer; display: flex; flex-direction: column; gap: 0.2rem; }
    .kpi-card.cash { border-left-color: #16a34a; }
    .kpi-card.card { border-left-color: #7c3aed; }
    .kpi-card.transfer { border-left-color: #0284c7; }
    .kpi-label { font-size: 0.78rem; color: #64748b; font-weight: 600; }
    .kpi-val { font-size: 1.25rem; color: #0f172a; }
    .history-filter-bar { display: flex; gap: 0.6rem; flex-wrap: wrap; align-items: center; margin-bottom: 0.9rem; }
    .hist-search-input { flex: 1; min-width: 220px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0.5rem 0.75rem; font-size: 0.9rem; }
    .hist-select { border: 1px solid #cbd5e1; border-radius: 8px; padding: 0.5rem 0.7rem; font-size: 0.88rem; background: #fff; }
    .btn-filter-go { background: #1d4ed8; color: #fff; border: none; border-radius: 8px; padding: 0.5rem 1rem; font-weight: 600; cursor: pointer; }
    .session-filter-pill { display: inline-flex; align-items: center; gap: 0.35rem; background: #dbeafe; color: #1e40af; padding: 0.3rem 0.65rem; border-radius: 999px; font-size: 0.8rem; font-weight: 600; }
    .session-filter-pill button { border: none; background: transparent; cursor: pointer; font-weight: 700; color: inherit; }
    .hist-table-wrap { overflow-x: auto; }
    .hist-table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
    .hist-table th, .hist-table td { padding: 0.65rem 0.75rem; border-bottom: 1px solid #e2e8f0; text-align: left; white-space: nowrap; }
    .hist-table th { background: #f8fafc; font-weight: 700; color: #475569; font-size: 0.8rem; text-transform: uppercase; }
    .hist-table .num { text-align: right; }
    .empty-cell { text-align: center !important; color: #64748b; padding: 2rem !important; }
    .pay-badge { background: #f1f5f9; color: #334155; padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.78rem; font-weight: 600; }
    .kstage-pill { display: inline-block; padding: 0.18rem 0.55rem; border-radius: 999px; font-size: 0.74rem; font-weight: 700; }
    .kstage-pill.ks-tocook { background: #ffedd5; color: #c2410c; }
    .kstage-pill.ks-ready { background: #dcfce7; color: #15803d; }
    .kstage-pill.ks-completed { background: #e2e8f0; color: #334155; }
    .act-cell { display: flex; gap: 0.35rem; align-items: center; }
    .row-title-line { display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap; }
    .btn-row-complete { padding: 0.3rem 0.65rem; border: none; border-radius: 6px; background: #16a34a; color: #fff; font-weight: 700; cursor: pointer; font-size: 0.78rem; }
    .kitchen-send-toggle { display: flex; align-items: center; gap: 0.5rem; padding: 0.65rem 0.8rem; border-radius: 10px; background: #fff7ed; border: 1px solid #fed7aa; font-size: 0.88rem; cursor: pointer; color: #9a3412; }
    .active-pill { background: #dcfce7; color: #166534; padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.78rem; font-weight: 700; }
    .btn-row-details { padding: 0.3rem 0.7rem; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; font-weight: 600; cursor: pointer; font-size: 0.8rem; }
    .pagination-bar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem; margin-top: 1rem; padding-top: 0.75rem; border-top: 1px solid #e2e8f0; font-size: 0.85rem; }
    .per-page-lbl { margin-left: 0.75rem; }
    .per-page-lbl select { border: 1px solid #cbd5e1; border-radius: 6px; padding: 0.2rem 0.4rem; }
    .page-btns { display: flex; gap: 0.3rem; }
    .page-btns button { min-width: 32px; height: 32px; border: 1px solid #cbd5e1; background: #fff; border-radius: 6px; font-weight: 600; cursor: pointer; }
    .page-btns button.active { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
    .page-btns button:disabled { opacity: 0.45; cursor: not-allowed; }
    .detail-modal, .inpos-history-modal { max-width: 560px; width: 95%; }
    .detail-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; margin-bottom: 1rem; }
    .detail-head h3 { margin: 0; }
    .detail-items { border-top: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; padding: 0.65rem 0; max-height: 240px; overflow-y: auto; }
    .detail-item-row { display: flex; justify-content: space-between; padding: 0.3rem 0; font-size: 0.9rem; }
    .detail-totals { margin: 0.75rem 0; display: flex; flex-direction: column; gap: 0.3rem; font-size: 0.9rem; }
    .detail-totals > div { display: flex; justify-content: space-between; }
    .detail-totals .grand { font-size: 1.05rem; padding-top: 0.35rem; border-top: 1px dashed #cbd5e1; }
    .inpos-hist-toggle { display: flex; gap: 0.35rem; flex-shrink: 0; }
    .inpos-hist-toggle .dpill { border-radius: 8px; white-space: nowrap; padding: 0.42rem 0.85rem; }
    .inpos-orders-list { max-height: 300px; overflow-y: auto; border: 1px solid #e2e8f0; border-radius: 10px; margin: 0.75rem 0; }
    .inpos-empty { padding: 1.5rem; text-align: center; color: #64748b; }
    .inpos-order-row { display: flex; justify-content: space-between; align-items: center; padding: 0.65rem 0.85rem; border-bottom: 1px solid #f1f5f9; gap: 0.5rem; }
    .inpos-order-row .sub { font-size: 0.78rem; color: #64748b; }
    .inpos-order-row .row-right { display: flex; align-items: center; gap: 0.6rem; }

    /* Full-Screen Workspace */
    .pos-fullscreen { position: fixed; inset: 0; z-index: 2500; background: #f1f5f9; color: #0f172a; display: flex; flex-direction: column; }
    .pos-fullscreen.dark { background: #0f172a; color: #f8fafc; }
    .pos-topbar { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; padding: 0.6rem 1rem; background: #fff; border-bottom: 1px solid #cbd5e1; flex-wrap: wrap; }
    .pos-fullscreen.dark .pos-topbar { background: #1e293b; border-color: #334155; }
    .pos-tabs-strip { display: flex; align-items: center; gap: 0.4rem; overflow-x: auto; }
    .ticket-tab { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.45rem 0.8rem; border: 1px solid #cbd5e1; border-radius: 8px; background: #f8fafc; color: #0f172a; font-weight: 600; cursor: pointer; }
    .ticket-tab.active { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
    .tab-count { background: rgba(255,255,255,0.22); padding: 0.05rem 0.4rem; border-radius: 999px; font-size: 0.76rem; }
    .tab-kbadge { padding: 0.1rem 0.45rem; border-radius: 999px; font-size: 0.68rem; font-weight: 800; text-transform: uppercase; }
    .tab-kbadge.cook { background: #ffedd5; color: #c2410c; }
    .tab-kbadge.ready { background: #dcfce7; color: #15803d; }
    .tab-close { font-size: 1rem; opacity: 0.8; margin-left: 0.15rem; }
    .ticket-add-btn { padding: 0.45rem 0.8rem; border-radius: 8px; border: 1px dashed #1d4ed8; background: #eff6ff; color: #1d4ed8; font-weight: 700; cursor: pointer; }
    .pos-top-right { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
    .salesperson-chip { display: inline-flex; align-items: center; gap: 0.3rem; background: #f1f5f9; padding: 0.38rem 0.7rem; border-radius: 999px; font-size: 0.82rem; font-weight: 600; color: #0f172a; }
    .search-wrap { display: flex; align-items: center; gap: 0.35rem; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0.3rem 0.4rem 0.3rem 0.6rem; }
    .pos-search-input { border: none; outline: none; background: transparent; width: 190px; font-size: 0.88rem; }
    .scan-cam-btn { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; border: none; border-radius: 6px; background: #eff6ff; color: #1d4ed8; cursor: pointer; flex-shrink: 0; }
    .scan-cam-btn .material-symbols-outlined { font-size: 18px; }
    .scanner-modal { max-width: 460px; }
    .scanner-video-wrap { position: relative; width: 100%; aspect-ratio: 4/3; background: #0f172a; border-radius: 12px; overflow: hidden; }
    .scanner-video { width: 100%; height: 100%; object-fit: cover; display: block; }
    .scanner-reticle { position: absolute; inset: 20% 12%; border: 2px solid rgba(34, 197, 94, 0.85); border-radius: 10px; box-shadow: 0 0 0 9999px rgba(15, 23, 42, 0.25); pointer-events: none; }
    .scanner-status { padding: 0.55rem 0.75rem; border-radius: 8px; background: #fef2f2; color: #991b1b; font-size: 0.85rem; font-weight: 600; text-align: center; }
    .scanner-status.ok { background: #dcfce7; color: #166534; }
    .manual-scan-row { display: flex; gap: 0.5rem; }
    .top-icon-btn { width: 34px; height: 34px; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; transition: background 0.15s, border-color 0.15s, color 0.15s; }
    .top-icon-btn:hover:not(:disabled) { background: #eff6ff; border-color: #93c5fd; color: #1d4ed8; }
    .top-icon-btn:disabled { opacity: 0.6; cursor: wait; }
    .spin-icon { animation: posSpin 0.8s linear infinite; }
    @keyframes posSpin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
    .top-exit-btn { padding: 0.4rem 0.8rem; border-radius: 8px; border: none; background: #dc2626; color: #fff; font-weight: 600; cursor: pointer; font-size: 0.82rem; }
    .top-exit-btn.outline { background: #334155; }

    /* Register Layout */
    .pos-register-body { flex: 1; display: grid; grid-template-columns: 420px 1fr; min-height: 0; }
    .pos-left-pane { display: flex; flex-direction: column; background: #fff; border-right: 1px solid #cbd5e1; min-height: 0; }
    .pos-fullscreen.dark .pos-left-pane { background: #1e293b; border-color: #334155; }
    .cart-customer-bar { display: flex; gap: 0.4rem; padding: 0.6rem; border-bottom: 1px solid #e2e8f0; }
    .cust-input { flex: 1; padding: 0.4rem 0.6rem; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.85rem; }
    .mode-select, .table-input { padding: 0.4rem; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 0.84rem; }
    .table-input { width: 70px; }
    .cart-lines { flex: 1; overflow-y: auto; padding: 0.5rem; }
    .cart-line { padding: 0.55rem 0.65rem; border-radius: 8px; border: 1px solid transparent; cursor: pointer; margin-bottom: 0.35rem; background: #f8fafc; }
    .pos-fullscreen.dark .cart-line { background: #0f172a; }
    .cart-line.selected { border-color: #1d4ed8; background: #eff6ff; }
    .pos-fullscreen.dark .cart-line.selected { background: #1e3a8a; }
    .line-top { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; font-size: 0.9rem; }
    .line-bottom { display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; margin-top: 0.35rem; }
    .qty-controls { display: inline-flex; align-items: center; gap: 0.25rem; }
    .qty-btn { width: 26px; height: 26px; border-radius: 6px; border: 1px solid #cbd5e1; background: #fff; font-weight: 700; cursor: pointer; }
    .qty-edit-input { width: 46px; text-align: center; padding: 0.2rem; border: 1px solid #cbd5e1; border-radius: 6px; font-weight: 700; }
    .unit-price-lbl { font-size: 0.8rem; color: #64748b; }
    .disc-badge { background: #fef3c7; color: #92400e; padding: 0.1rem 0.35rem; border-radius: 4px; font-weight: 700; margin-left: 0.25rem; }
    .line-del-btn { background: none; border: none; color: #dc2626; font-size: 1.1rem; cursor: pointer; font-weight: 700; }
    .empty-cart { text-align: center; padding: 2.5rem 1rem; color: #64748b; }
    .empty-cart .material-symbols-outlined { font-size: 2.5rem; opacity: 0.5; }

    .cart-totals { padding: 0.65rem 0.85rem; border-top: 1px solid #e2e8f0; background: #f8fafc; }
    .pos-fullscreen.dark .cart-totals { background: #0f172a; border-color: #334155; }
    .tot-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.3rem; font-size: 0.88rem; }
    .tot-row.grand { font-size: 1.15rem; margin-top: 0.35rem; }
    .cash-disc-input { width: 90px; padding: 0.25rem 0.45rem; border: 1px solid #cbd5e1; border-radius: 6px; text-align: right; }

    .numpad-wrap { padding: 0.6rem; border-top: 1px solid #cbd5e1; }
    .numpad-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.35rem; margin-bottom: 0.5rem; }
    .np-key, .np-mode { height: 42px; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-weight: 700; font-size: 1rem; cursor: pointer; }
    .np-mode.active { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
    .np-mode:disabled { opacity: 0.4; cursor: not-allowed; }
    .np-key.clear { background: #fef3c7; }
    .np-key.del { background: #fee2e2; color: #991b1b; }
    .pos-cta-row { display: grid; grid-template-columns: 1fr 2fr; gap: 0.45rem; }
    .btn-new-tab { padding: 0.75rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #f8fafc; font-weight: 700; cursor: pointer; }
    .btn-go-payment { padding: 0.75rem; border-radius: 8px; border: none; background: #16a34a; color: #fff; font-weight: 700; font-size: 0.98rem; cursor: pointer; }
    .btn-go-payment:disabled { opacity: 0.5; cursor: not-allowed; }

    /* Right Product Grid */
    .pos-right-pane { display: flex; flex-direction: column; padding: 0.85rem; overflow-y: auto; }
    .cat-bar { display: flex; gap: 0.5rem; flex-wrap: wrap; margin-bottom: 0.85rem; }
    .cat-pill { padding: 0.5rem 0.95rem; border-radius: 10px; border: 1px solid #cbd5e1; border-bottom: 4px solid #94a3b8; background: #fff; font-weight: 700; cursor: pointer; }
    .cat-pill.active { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
    .prod-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(145px, 1fr)); gap: 0.65rem; align-content: start; }
    .prod-tile { position: relative; text-align: left; padding: 0.85rem; border-radius: 10px; border: 1px solid #cbd5e1; border-bottom: 4px solid #3b82f6; background: #fff; cursor: pointer; display: flex; flex-direction: column; gap: 0.3rem; min-height: 92px; }
    .pos-fullscreen.dark .prod-tile { background: #1e293b; color: #f8fafc; border-color: #334155; }
    .prod-tile:hover { transform: translateY(-1px); box-shadow: 0 4px 12px rgba(15,23,42,0.08); }
    .tile-qty-badge { position: absolute; top: 6px; right: 6px; background: #0f172a; color: #fff; font-size: 0.74rem; font-weight: 700; padding: 0.12rem 0.45rem; border-radius: 999px; }
    .tile-name { font-weight: 700; font-size: 0.88rem; line-height: 1.25; padding-right: 1.4rem; }
    .tile-price { color: #16a34a; font-weight: 700; font-size: 0.9rem; margin-top: auto; }
    .tile-stock { color: #64748b; font-size: 0.74rem; }

    /* Payment Screen */
    .pos-payment-screen { flex: 1; display: grid; grid-template-columns: 420px 1fr; gap: 2rem; padding: 2rem; align-items: start; }
    .pay-left { background: #fff; border: 1px solid #cbd5e1; border-radius: 14px; padding: 1.5rem; display: flex; flex-direction: column; gap: 1rem; }
    .pay-methods { display: flex; flex-direction: column; gap: 0.5rem; }
    .pay-method-btn { display: flex; align-items: center; gap: 0.6rem; padding: 0.85rem 1rem; border-radius: 10px; border: 1px solid #cbd5e1; background: #f8fafc; font-weight: 700; cursor: pointer; font-size: 0.96rem; }
    .pay-method-btn.active { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
    .cash-tender-box label, .pay-notes-lbl { display: flex; flex-direction: column; gap: 0.35rem; font-weight: 600; font-size: 0.88rem; }
    .tender-input, .pay-notes-lbl input { padding: 0.6rem; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 1rem; }
    .quick-cash-row { display: flex; gap: 0.45rem; margin-top: 0.5rem; }
    .qc-btn { flex: 1; padding: 0.5rem; border-radius: 8px; border: 1px solid #86efac; background: #dcfce7; color: #166534; font-weight: 700; cursor: pointer; }
    .pay-actions { display: grid; grid-template-columns: 1fr 2fr; gap: 0.65rem; }
    .btn-pay-back { padding: 0.85rem; border-radius: 10px; border: 1px solid #cbd5e1; background: #fff; font-weight: 700; cursor: pointer; }
    .btn-pay-validate { padding: 0.85rem; border-radius: 10px; border: none; background: #16a34a; color: #fff; font-weight: 700; font-size: 1rem; cursor: pointer; }
    .pay-right-col { display: flex; flex-direction: column; gap: 1rem; }
    .pay-paid-lock { display: flex; flex-direction: column; gap: 0.6rem; padding-top: 0.4rem; }
    .ppl-badge { background: #dcfce7; color: #166534; padding: 0.65rem 0.85rem; border-radius: 10px; font-weight: 700; font-size: 0.9rem; text-align: center; }
    .kitchen-tracker-card { background: #fff; border: 1px solid #cbd5e1; border-radius: 14px; padding: 1.25rem; display: flex; flex-direction: column; gap: 1rem; }
    .kt-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; flex-wrap: wrap; }
    .kt-head h4 { margin: 0 0 0.2rem; font-size: 1.05rem; }
    .kt-head small { color: #64748b; }
    .kt-steps { display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap; padding: 0.85rem; background: #f8fafc; border-radius: 12px; }
    .kt-step { display: flex; align-items: center; gap: 0.5rem; flex: 1; min-width: 150px; }
    .kt-step strong { display: block; font-size: 0.85rem; }
    .kt-step small { color: #64748b; font-size: 0.75rem; }
    .kt-dot { width: 28px; height: 28px; border-radius: 50%; background: #e2e8f0; color: #475569; display: inline-flex; align-items: center; justify-content: center; font-weight: 800; font-size: 0.82rem; flex-shrink: 0; }
    .kt-step.done .kt-dot { background: #16a34a; color: #fff; }
    .kt-step.active .kt-dot { background: #ea580c; color: #fff; }
    .kt-step.ready-now .kt-dot { background: #16a34a; color: #fff; box-shadow: 0 0 0 4px #bbf7d0; }
    .kt-line { height: 2px; width: 24px; background: #cbd5e1; flex-shrink: 0; }
    .kt-line.done { background: #16a34a; }
    .kt-actions { display: flex; justify-content: flex-end; gap: 0.6rem; flex-wrap: wrap; }
    .btn-complete-kitchen { padding: 0.6rem 1.15rem; border-radius: 8px; border: none; background: #16a34a; color: #fff; font-weight: 700; cursor: pointer; }
    .pay-center { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 240px; background: #fff; border: 1px solid #cbd5e1; border-radius: 14px; padding: 1.5rem; }
    .due-label { font-size: 1rem; color: #64748b; font-weight: 600; }
    .due-big { font-size: 4rem; font-weight: 800; color: #0f172a; margin: 0.5rem 0; }
    .change-box { background: #dcfce7; color: #166534; padding: 0.65rem 1.25rem; border-radius: 999px; font-size: 1.1rem; }

    /* Receipt Screen */
    .pos-receipt-screen { flex: 1; display: flex; flex-direction: column; align-items: center; padding: 1.5rem; overflow-y: auto; gap: 1.25rem; }
    .receipt-actions-bar { width: 100%; max-width: 720px; background: #fff; border: 1px solid #cbd5e1; border-radius: 14px; padding: 1rem 1.25rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem; }
    .paid-banner { display: flex; align-items: center; gap: 0.75rem; }
    .check-circle { width: 42px; height: 42px; border-radius: 50%; background: #16a34a; color: #fff; display: inline-flex; align-items: center; justify-content: center; font-size: 1.4rem; font-weight: 800; }
    .paid-banner h2 { margin: 0; font-size: 1.2rem; }
    .kitchen-sent-badge { display: inline-block; margin-top: 0.3rem; padding: 0.22rem 0.65rem; border-radius: 999px; background: #ffedd5; color: #c2410c; font-size: 0.8rem; font-weight: 700; }
    .rcpt-btns { display: flex; gap: 0.6rem; }
    .btn-rcpt { display: inline-flex; align-items: center; gap: 0.4rem; padding: 0.65rem 1.1rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-weight: 700; cursor: pointer; }
    .btn-rcpt.primary { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }

    .thermal-receipt { width: 320px; background: #fff; color: #000; padding: 16px; border: 1px solid #cbd5e1; font-family: 'Courier New', monospace; font-size: 13px; }
    .tr-center { text-align: center; }
    .tr-store { margin: 0 0 4px; font-size: 16px; }
    .tr-hr { border: none; border-top: 1px dashed #000; margin: 8px 0; }
    .tr-item, .tr-row { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
    .tr-total { font-weight: 800; font-size: 15px; margin-top: 4px; }
    .tr-foot { font-size: 12px; margin-top: 6px; }

    /* Modals */
    .pos-modal-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,0.5); display: flex; align-items: center; justify-content: center; z-index: 2600; padding: 1rem; }
    .pos-modal { background: #fff; color: #0f172a; border-radius: 14px; padding: 1.5rem; width: 100%; max-width: 440px; display: flex; flex-direction: column; gap: 0.85rem; }
    .pos-modal label { display: flex; flex-direction: column; gap: 0.3rem; font-size: 0.85rem; font-weight: 600; }
    .pos-modal input, .pos-modal select { padding: 0.5rem; border: 1px solid #cbd5e1; border-radius: 8px; }
    .shift-stats { display: flex; flex-direction: column; gap: 0.45rem; background: #f8fafc; padding: 0.85rem; border-radius: 10px; }
    .shift-stats div { display: flex; justify-content: space-between; }
    .pos-modal-actions { display: flex; justify-content: flex-end; gap: 0.6rem; }
    .btn-outline { padding: 0.5rem 1rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-weight: 600; cursor: pointer; }
    .btn-primary { padding: 0.5rem 1rem; border-radius: 8px; border: none; background: #1d4ed8; color: #fff; font-weight: 600; cursor: pointer; }
    .btn-danger { padding: 0.5rem 1rem; border-radius: 8px; border: none; background: #dc2626; color: #fff; font-weight: 600; cursor: pointer; }

    .mobile-menu-wrap, .mobile-cart-backbar, .mobile-checkout-bar { display: none; }

    @media (max-width: 960px) {
      .pos-register-body { display: flex; flex-direction: column; overflow-y: auto; flex: 1; min-height: 0; }
      .pos-left-pane { flex: 0 0 auto; border-right: none; border-bottom: 2px solid #cbd5e1; max-height: none; overflow: visible; }
      .cart-lines { max-height: 220px; overflow-y: auto; }
      .pos-right-pane { flex: 0 0 auto; overflow: visible; }
      .pos-payment-screen { grid-template-columns: 1fr; padding: 1rem; gap: 1rem; overflow-y: auto; }
      .pay-center { min-height: 200px; padding: 1.25rem; }
      .due-big { font-size: 2.6rem; }
    }

    @media (max-width: 768px) {
      .desktop-only, .salesperson-chip { display: none !important; }
      .mobile-menu-wrap { display: inline-flex; align-items: center; gap: 0.35rem; position: relative; }
      .mobile-pos-menu { position: absolute; right: 0; top: calc(100% + 6px); background: #fff; color: #0f172a; border: 1px solid #cbd5e1; border-radius: 12px; box-shadow: 0 10px 28px rgba(15,23,42,0.18); min-width: 195px; padding: 0.4rem; z-index: 2700; display: flex; flex-direction: column; gap: 0.15rem; }
      .pos-fullscreen.dark .mobile-pos-menu { background: #1e293b; color: #f8fafc; border-color: #334155; }
      .mpm-user { padding: 0.45rem 0.65rem; font-size: 0.78rem; font-weight: 700; color: #64748b; border-bottom: 1px solid #e2e8f0; margin-bottom: 0.2rem; }
      .mobile-pos-menu button { display: flex; align-items: center; gap: 0.5rem; padding: 0.5rem 0.65rem; border: none; background: transparent; color: inherit; font-size: 0.85rem; font-weight: 600; border-radius: 8px; cursor: pointer; text-align: left; }
      .mobile-pos-menu button:hover { background: #f1f5f9; }
      .mobile-pos-menu button.danger { color: #dc2626; }
      .mobile-pos-menu .material-symbols-outlined { font-size: 18px; }

      .pos-register-body { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: hidden; }
      .pos-register-body:not(.mobile-view-cart) .pos-left-pane { display: none; }
      .pos-register-body:not(.mobile-view-cart) .pos-right-pane { flex: 1; min-height: 0; overflow-y: auto; padding: 0.65rem; }
      .pos-register-body.mobile-view-cart .pos-right-pane { display: none; }
      .pos-register-body.mobile-view-cart .mobile-checkout-bar { display: none; }
      .pos-register-body.mobile-view-cart .pos-left-pane { display: flex; flex: 1; min-height: 0; overflow-y: auto; border-bottom: none; }
      .pos-register-body.mobile-view-cart .cart-lines { max-height: none; flex: 1; min-height: 110px; }

      .mobile-cart-backbar { display: flex; justify-content: space-between; align-items: center; padding: 0.5rem 0.75rem; background: #eff6ff; border-bottom: 1px solid #bfdbfe; }
      .btn-back-prods { display: inline-flex; align-items: center; gap: 0.25rem; border: 1px solid #93c5fd; background: #fff; color: #1d4ed8; padding: 0.35rem 0.65rem; border-radius: 8px; font-weight: 700; font-size: 0.82rem; cursor: pointer; }
      .btn-back-prods .material-symbols-outlined { font-size: 17px; }

      .mobile-checkout-bar { display: grid; grid-template-columns: 1fr 1.25fr; gap: 0.45rem; padding: 0.45rem 0.65rem; background: #fff; border-top: 1px solid #cbd5e1; box-shadow: 0 -4px 12px rgba(15,23,42,0.06); flex-shrink: 0; }
      .pos-fullscreen.dark .mobile-checkout-bar { background: #1e293b; border-color: #334155; }
      .mcb-cart-btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.3rem; padding: 0.5rem 0.55rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #f8fafc; color: #0f172a; font-weight: 700; font-size: 0.8rem; white-space: nowrap; cursor: pointer; }
      .mcb-cart-btn .material-symbols-outlined, .mcb-pay-btn .material-symbols-outlined { font-size: 17px; }
      .mcb-pay-btn { display: inline-flex; align-items: center; justify-content: center; gap: 0.2rem; padding: 0.5rem 0.65rem; border-radius: 8px; border: none; background: #16a34a; color: #fff; font-weight: 700; font-size: 0.84rem; white-space: nowrap; cursor: pointer; }
      .mcb-pay-btn:disabled { opacity: 0.5; cursor: not-allowed; }
    }

    @media (max-width: 640px) {
      .pos-entry-page { padding: 0; }
      .entry-hero-card, .entry-info-card, .pos-history-section { padding: 1rem; }
      .btn-start-sales { width: 100%; justify-content: center; padding: 0.65rem 1rem; font-size: 0.9rem; white-space: nowrap; }
      .history-tabs { width: 100%; display: grid; grid-template-columns: 1fr 1fr; gap: 0.4rem; }
      .hist-tab { padding: 0.42rem 0.45rem; font-size: 0.75rem; justify-content: center; gap: 0.25rem; }
      .hist-tab .material-symbols-outlined { font-size: 16px; }
      .daily-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.6rem; }
      .kpi-val { font-size: 1.05rem; }
      .hist-search-input { min-width: 0; width: 100%; flex: 1 1 100%; }
      .hist-select, .btn-filter-go { flex: 1 1 auto; }
      .pos-topbar { padding: 0.4rem 0.55rem; gap: 0.35rem; }
      .ticket-tab, .ticket-add-btn { padding: 0.3rem 0.55rem; font-size: 0.76rem; white-space: nowrap; flex-shrink: 0; }
      .inpos-history-modal .detail-head { flex-direction: column; align-items: stretch; gap: 0.6rem; }
      .inpos-hist-toggle .dpill { flex: 1; text-align: center; }
      .pos-top-right { width: 100%; gap: 0.35rem; }
      .search-wrap { flex: 1 1 140px; min-width: 0; padding: 0.22rem 0.35rem 0.22rem 0.5rem; }
      .pos-search-input { width: 100%; min-width: 0; font-size: 0.82rem; }
      .top-icon-btn { width: 30px; height: 30px; }
      .top-exit-btn { padding: 0.32rem 0.55rem; font-size: 0.75rem; }
      .cat-bar { flex: 0 0 auto; flex-wrap: nowrap; overflow-x: auto; gap: 0.4rem; padding: 0.1rem 0.05rem 0.25rem; margin-bottom: 0.45rem; -webkit-overflow-scrolling: touch; scrollbar-width: none; -ms-overflow-style: none; }
      .cat-bar::-webkit-scrollbar { display: none; }
      .cat-pill { flex: 0 0 auto; padding: 0.32rem 0.72rem; font-size: 0.74rem; white-space: nowrap; border-radius: 999px; border-bottom-width: 3px; }
      .prod-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.4rem; }
      .prod-tile { padding: 0.42rem 0.5rem; min-height: 54px; gap: 0.15rem; border-radius: 10px; border-bottom-width: 3px; }
      .tile-name { font-size: 0.72rem; line-height: 1.15; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .tile-price { font-size: 0.76rem; }
      .tile-stock { font-size: 0.65rem; }
      .receipt-actions-bar { padding: 0.85rem; }
      .due-big { font-size: 2.1rem; }
    }

    @media print {
      .no-print { display: none !important; }
      .pos-fullscreen { position: static; background: #fff; }
      .thermal-receipt { border: none; width: 80mm; margin: 0; padding: 0; }
    }
  `]
})
export class StoreCounterPosComponent implements OnInit, OnDestroy {
  @ViewChild('scannerVideo') scannerVideoRef?: ElementRef<HTMLVideoElement>;
  private readonly TABS_STORAGE_KEY = 'oz_pos_open_tabs_v1';

  isFullScreen = false;
  darkMode = false;
  screenMode: 'register' | 'payment' | 'receipt' = 'register';
  mobilePosPane: 'products' | 'cart' = 'products';
  showMobileTopMenu = false;

  enableRestaurantMode = false;
  allowPosPercentDiscount = false;
  allowPosCashDiscount = false;
  allowPosPriceOverride = false;

  currencySymbol = '$';
  storeName = this.resolveInitialBusinessName();
  categories: any[] = [];
  products: any[] = [];
  selectedCategoryId = '';
  searchTerm = '';

  tabs: PosTicketTab[] = [];
  activeTabId = '';
  selectedLineIndex = -1;
  numpadMode: 'qty' | 'pct' | 'price' = 'qty';
  numpadBuffer = '';

  paymentProvider: 'CashAtCounter' | 'CardAtCounter' | 'BankTransfer' = 'CashAtCounter';
  cashTendered: number | null = null;
  sendToKitchen = true;
  submitting = false;
  lastReceipt: any = null;

  showCashModal = false;
  cashTxType = 'OpeningFloat';
  cashTxAmount: number | null = null;
  cashTxNotes = '';

  showCloseModal = false;
  sessionSalesCount = 0;
  sessionCashTotal = 0;
  sessionCardTotal = 0;
  sessionTransferTotal = 0;

  // Active POS Session (DB-backed login/logout shift tracking)
  activePosSessionId: string | null = null;
  activePosCashierId = '';
  activeSessionTimeIn: string | null = null;

  // POS Catalog Initial Load & On-Scroll Batching (max 200 initial, 20 per scroll)
  posInitialLoadLimit = 40;
  posTotalCount = 0;
  posHasMore = false;
  posLoadingMore = false;

  // Entry Page History & Daily Report State
  historyTab: 'orders' | 'sessions' = 'orders';
  historyIsAdmin = false;
  historyLoading = false;
  datePreset: 'today' | 'yesterday' | 'week' | 'custom' = 'today';
  filterFromDate = this.formatDateInput(new Date());
  filterToDate = this.formatDateInput(new Date());
  historySearch = '';
  filterCashierUserId = 'All';
  filterPayment = 'All';
  filterSessionId: string | null = null;
  historyPageSize = 20;

  availableCashiers: Array<{ userId: string; name: string }> = [];
  orderSummary = { totalSales: 0, totalOrders: 0, cashTotal: 0, cardTotal: 0, transferTotal: 0 };
  orderHistoryRows: any[] = [];
  orderPage = 1;
  orderTotalCount = 0;
  orderTotalPages = 1;

  sessionHistoryRows: any[] = [];
  sessionPage = 1;
  sessionTotalCount = 0;
  sessionTotalPages = 1;

  selectedOrderDetail: any = null;

  // In-POS Shift History Modal
  showInPosHistoryModal = false;
  showRefreshGuardModal = false;
  reloadingCatalog = false;
  private allowIntentionalReload = false;
  inPosHistoryScope: 'shift' | 'today' = 'shift';
  inPosShiftOrders: any[] = [];
  inPosShiftCash = 0;
  inPosShiftCard = 0;
  inPosShiftTransfer = 0;

  // Barcode Wedge & Camera Scanner State
  showCameraScanner = false;
  cameraSupported = true;
  lastScanMessage = '';
  lastScanOk = true;
  manualScanCode = '';
  private wedgeBuffer = '';
  private wedgeLastTime = 0;
  private cameraStream: MediaStream | null = null;
  private scanLoopTimer: any = null;
  private kitchenPollTimer: any = null;
  private lastDetectedCode = '';
  private lastDetectedAt = 0;

  entryHeaderButtons: PageHeaderButton[] = [
    { text: 'Live Orders', icon: 'receipt_long', routerLink: '/store/console/orders' },
    { text: 'Store Settings', icon: 'tune', routerLink: '/store/console/settings' }
  ];

  private readonly palette = ['#ec4899', '#22c55e', '#f59e0b', '#3b82f6', '#8b5cf6', '#06b6d4', '#ef4444'];

  constructor(private api: ApiService, private toast: ToastService) {}

  get canEdit(): boolean {
    return canEditSubRole('Store.Pos');
  }

  get salespersonName(): string {
    if (typeof window === 'undefined') return 'Staff';
    return localStorage.getItem('user_name') || localStorage.getItem('user_email') || 'Cashier';
  }

  get activeTab(): PosTicketTab {
    return this.tabs.find(t => t.id === this.activeTabId) || this.tabs[0];
  }

  get filteredProducts(): any[] {
    let list = this.products;
    if (this.selectedCategoryId) {
      list = list.filter(p => p.bcpProductCategoryId === this.selectedCategoryId || p.categoryId === this.selectedCategoryId);
    }
    const q = this.searchTerm.trim().toLowerCase();
    if (q) {
      list = list.filter(p =>
        (p.title || '').toLowerCase().includes(q)
        || (p.sku || '').toLowerCase().includes(q)
        || (p.barcode || '').toLowerCase().includes(q)
      );
    }
    return list;
  }

  get cartSubtotal(): number {
    return (this.activeTab?.items || []).reduce((sum, l) => sum + this.getLineTotal(l), 0);
  }

  get cartTotal(): number {
    const disc = this.allowPosCashDiscount ? Math.max(0, Number(this.activeTab?.cashDiscount) || 0) : 0;
    return Math.max(0, Math.round((this.cartSubtotal - disc) * 100) / 100);
  }

  ngOnInit(): void {
    this.restoreTabs();
    this.loadGovernanceSettings(true);
    this.loadOrderHistory(1);
  }

  ngOnDestroy(): void {
    this.closeCameraScanner();
    this.stopKitchenPoll();
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.isFullScreen && !this.allowIntentionalReload) {
      event.preventDefault();
      event.returnValue = 'Refreshing or closing will exit Full-Screen POS.';
    }
  }

  confirmForceBrowserRefresh(): void {
    this.allowIntentionalReload = true;
    this.showRefreshGuardModal = false;
    window.location.reload();
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeydown(event: KeyboardEvent): void {
    if (this.isFullScreen && (event.key === 'F5' || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'r'))) {
      event.preventDefault();
      this.showRefreshGuardModal = true;
      return;
    }
    if (!this.isFullScreen || this.screenMode !== 'register') return;
    if (this.showCashModal || this.showCloseModal || this.showInPosHistoryModal || this.showCameraScanner) return;

    const tag = ((event.target as HTMLElement)?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

    const now = Date.now();
    if (now - this.wedgeLastTime > 80) {
      this.wedgeBuffer = '';
    }
    this.wedgeLastTime = now;

    if (event.key === 'Enter') {
      const code = this.wedgeBuffer.trim();
      this.wedgeBuffer = '';
      if (code.length >= 3) {
        event.preventDefault();
        this.processScannedCode(code, false);
      }
      return;
    }

    if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      this.wedgeBuffer += event.key;
    }
  }

  loadGovernanceSettings(loadProductsAfter = false): void {
    this.api.get<any>('ProductsApi/inventory-settings').subscribe({
      next: (res) => {
        const d = res?.data ?? res;
        this.enableRestaurantMode = !!d?.enableRestaurantMode;
        this.allowPosPercentDiscount = !!d?.allowPosPercentDiscount;
        this.allowPosCashDiscount = !!d?.allowPosCashDiscount;
        this.allowPosPriceOverride = !!d?.allowPosPriceOverride;
        const limit = Number(d?.posInitialLoadLimit);
        if (limit > 0) {
          this.posInitialLoadLimit = Math.min(200, Math.max(10, limit));
        }
        if (loadProductsAfter) this.loadPosProducts();
      },
      error: () => {
        if (loadProductsAfter) this.loadPosProducts();
      }
    });
  }

  onProductGridScroll(event: Event): void {
    const el = event.target as HTMLElement | null;
    if (!el || !this.posHasMore || this.posLoadingMore) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) {
      this.loadMorePosProducts();
    }
  }

  loadMorePosProducts(): void {
    if (!this.posHasMore || this.posLoadingMore) return;
    this.posLoadingMore = true;
    const skip = this.products.length;
    this.api.get<any>(`ProductsApi?skip=${skip}&pageSize=20`).subscribe({
      next: (res) => {
        this.posLoadingMore = false;
        const d = res?.data ?? res;
        const nextItems: any[] = Array.isArray(d?.items) ? d.items : (Array.isArray(d) ? d : []);
        this.posTotalCount = Number(d?.totalCount) || this.posTotalCount;
        if (nextItems.length > 0) {
          const existingIds = new Set(this.products.map(p => p.id));
          const unique = nextItems.filter(p => !existingIds.has(p.id));
          this.products = [...this.products, ...unique];
        }
        this.posHasMore = nextItems.length > 0 && this.products.length < this.posTotalCount;
      },
      error: () => {
        this.posLoadingMore = false;
      }
    });
  }

  loadPosProducts(notify = false): void {
    if (notify) {
      this.reloadingCatalog = true;
      this.loadGovernanceSettings();
      this.refreshOpenTabKitchenStages();
    }
    this.api.get<any>(`ProductsApi?page=1&pageSize=${this.posInitialLoadLimit}&skip=0`).subscribe({
      next: (res) => {
        const d = res?.data ?? res;
        this.products = Array.isArray(d?.items) ? d.items : (Array.isArray(d) ? d : []);
        this.posTotalCount = Number(d?.totalCount) || this.products.length;
        this.posHasMore = this.products.length < this.posTotalCount;
        if (d?.currencySymbol) this.currencySymbol = d.currencySymbol;
        if (notify) {
          this.reloadingCatalog = false;
          this.toast.success('Products, prices & stock reloaded.');
        }
      },
      error: () => {
        if (notify) {
          this.reloadingCatalog = false;
          this.toast.error('Failed to reload products.');
        }
      }
    });
    this.api.get<any>('ProductsApi/categories').subscribe({
      next: (res) => {
        const d = res?.data ?? res;
        this.categories = Array.isArray(d?.items) ? d.items : (Array.isArray(d) ? d : []);
      }
    });
    this.api.get<any>('SettingsApi/brand').subscribe({
      next: (res) => {
        const companyName = (res?.data?.companyName || '').trim();
        if (companyName && !companyName.toLowerCase().includes('ozikol')) {
          this.storeName = companyName;
        }
      }
    });
    this.api.get<any>('StoreSettingsApi/summary').subscribe({
      next: (res) => {
        const d = res?.data ?? res;
        const displayName = (d?.mode?.storeDisplayName || '').trim();
        if (displayName && displayName.toLowerCase() !== 'store' && (!this.storeName || this.storeName === 'Store')) {
          this.storeName = displayName;
        }
        if (d?.currencySymbol) this.currencySymbol = d.currencySymbol;
      }
    });
  }

  private resolveInitialBusinessName(): string {
    const saved = (localStorage.getItem('tenant_name') || '').trim();
    if (saved && !saved.toLowerCase().includes('ozikol')) {
      return saved;
    }
    const host = typeof window !== 'undefined' ? window.location.hostname : '';
    const parts = host.split('.');
    if (parts.length >= 2 && parts[0] !== 'www' && parts[0] !== 'localhost' && !parts[0].toLowerCase().includes('ozikol')) {
      return parts[0].replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
    }
    return 'Store';
  }

  enterFullScreen(): void {
    this.isFullScreen = true;
    this.mobilePosPane = 'products';
    this.showMobileTopMenu = false;
    this.restoreTabUiState();
    this.loadGovernanceSettings();
    this.startKitchenPoll();
    this.api.post<any>('StoreOrdersApi/pos-sessions/start', {}).subscribe({
      next: (res) => {
        const d = res?.data ?? res;
        const s = d?.session;
        this.historyIsAdmin = !!d?.isAdmin;
        if (s) {
          this.activePosSessionId = s.id;
          this.activePosCashierId = s.posCashierId || '';
          this.activeSessionTimeIn = s.timeInUtc || null;
          this.sessionSalesCount = s.totalOrders || 0;
          this.sessionCashTotal = s.cashTotal || 0;
          this.sessionCardTotal = s.cardTotal || 0;
          this.sessionTransferTotal = s.transferTotal || 0;
        }
      }
    });
  }

  exitFullScreen(): void {
    this.isFullScreen = false;
    this.stopKitchenPoll();
    this.pruneEmptyTabs();
    this.reloadActiveHistory(1);
  }

  private getTabsStorageKey(): string {
    if (typeof window === 'undefined') return this.TABS_STORAGE_KEY;
    const userKey = (localStorage.getItem('user_id') || localStorage.getItem('user_email') || 'default').trim().toLowerCase();
    return `${this.TABS_STORAGE_KEY}_${userKey}`;
  }

  private pruneEmptyTabs(): void {
    const nonEmpty = (this.tabs || []).filter(t => (Array.isArray(t.items) && t.items.length > 0) || !!t.kitchenOrderId);
    if (nonEmpty.length > 0) {
      this.tabs = nonEmpty;
      if (!this.tabs.some(t => t.id === this.activeTabId)) {
        this.activeTabId = this.tabs[0].id;
      }
    } else {
      const fresh = this.createTab(1);
      this.tabs = [fresh];
      this.activeTabId = fresh.id;
    }
    this.selectedLineIndex = -1;
    this.numpadBuffer = '';
    this.persistTabs();
  }

  private createTab(index: number): PosTicketTab {
    return {
      id: `tab_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label: `Order #${index}`,
      customerName: '',
      serviceMode: 'DirectSale',
      tableNumber: '',
      cashDiscount: 0,
      notes: '',
      items: []
    };
  }

  private restoreTabs(): void {
    try {
      const raw = localStorage.getItem(this.getTabsStorageKey());
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          this.tabs = parsed;
          this.activeTabId = parsed[0].id;
          this.pruneEmptyTabs();
          return;
        }
      }
    } catch {}
    const first = this.createTab(1);
    this.tabs = [first];
    this.activeTabId = first.id;
  }

  persistTabs(): void {
    try {
      localStorage.setItem(this.getTabsStorageKey(), JSON.stringify(this.tabs));
    } catch {}
  }

  addTab(): void {
    const nextNum = this.tabs.length + 1;
    const t = this.createTab(nextNum);
    this.tabs.push(t);
    this.activeTabId = t.id;
    this.selectedLineIndex = -1;
    this.numpadBuffer = '';
    this.screenMode = 'register';
    this.persistTabs();
  }

  switchTab(id: string): void {
    this.activeTabId = id;
    this.selectedLineIndex = this.activeTab.items.length > 0 ? 0 : -1;
    this.numpadBuffer = '';
    this.restoreTabUiState();
  }

  private restoreTabUiState(): void {
    const t = this.activeTab;
    if (!t) return;
    this.screenMode = t.screenMode || 'register';
    this.paymentProvider = t.paymentProvider || 'CashAtCounter';
    this.cashTendered = t.cashTendered ?? this.cartTotal;
    this.lastReceipt = t.paidReceipt || null;
  }

  backToRegister(): void {
    this.screenMode = 'register';
    this.activeTab.screenMode = 'register';
    this.persistTabs();
  }

  closeTab(id: string, ev: Event): void {
    ev.stopPropagation();
    if (this.tabs.length <= 1) return;
    this.tabs = this.tabs.filter(t => t.id !== id);
    if (this.activeTabId === id) {
      this.activeTabId = this.tabs[0].id;
    }
    this.persistTabs();
  }

  getTabQty(t: PosTicketTab): number {
    return t.items.reduce((s, i) => s + i.quantity, 0);
  }

  getCartQtyForProduct(productId: string): number {
    const found = this.activeTab.items.find(i => i.productId === productId);
    return found ? found.quantity : 0;
  }

  onBarcodeOrSearchEnter(): void {
    const q = this.searchTerm.trim();
    if (!q) return;
    if (this.processScannedCode(q, false)) {
      this.searchTerm = '';
      return;
    }
    if (this.filteredProducts.length === 1) {
      this.addProductToCart(this.filteredProducts[0]);
      this.searchTerm = '';
      this.playScanBeep();
    }
  }

  processScannedCode(rawCode: string, updateModalBanner = true): boolean {
    const q = rawCode.trim().toLowerCase();
    if (!q) return false;
    const exact = this.products.find(p => (p.barcode || '').toLowerCase() === q || (p.sku || '').toLowerCase() === q);
    if (exact) {
      this.addProductToCart(exact);
      this.playScanBeep();
      const msg = `Added: ${exact.title} (${this.currencySymbol}${Number(exact.price || 0).toFixed(2)})`;
      if (updateModalBanner) {
        this.lastScanOk = true;
        this.lastScanMessage = msg;
      } else {
        this.toast.success(msg);
      }
      return true;
    }
    const errMsg = `No product matches barcode/SKU "${rawCode.trim()}".`;
    if (updateModalBanner) {
      this.lastScanOk = false;
      this.lastScanMessage = errMsg;
    } else {
      this.toast.warning(errMsg);
    }
    return false;
  }

  submitManualScan(): void {
    if (!this.manualScanCode.trim()) return;
    if (this.processScannedCode(this.manualScanCode, true)) {
      this.manualScanCode = '';
    }
  }

  async openCameraScanner(): Promise<void> {
    this.showCameraScanner = true;
    this.lastScanMessage = '';
    this.manualScanCode = '';
    this.lastDetectedCode = '';

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      this.cameraSupported = false;
      this.lastScanOk = false;
      this.lastScanMessage = 'Camera access requires HTTPS or a supported browser. Enter barcode/SKU below.';
      return;
    }

    try {
      this.cameraSupported = true;
      this.cameraStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      setTimeout(() => {
        const video = this.scannerVideoRef?.nativeElement;
        if (video && this.cameraStream) {
          video.srcObject = this.cameraStream;
          video.play().catch(() => {});
          this.startBarcodeDetectionLoop(video);
        }
      }, 60);
    } catch {
      this.cameraSupported = false;
      this.lastScanOk = false;
      this.lastScanMessage = 'Could not access camera. Check permissions or type barcode/SKU below.';
    }
  }

  private startBarcodeDetectionLoop(video: HTMLVideoElement): void {
    const Detector = (window as any).BarcodeDetector;
    if (!Detector) {
      this.lastScanOk = false;
      this.lastScanMessage = 'Auto camera detection is supported on Chrome/Edge/Android. Enter barcode/SKU below.';
      return;
    }

    let detector: any;
    try {
      detector = new Detector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'] });
    } catch {
      detector = new Detector();
    }

    this.scanLoopTimer = setInterval(async () => {
      if (!this.showCameraScanner || video.readyState < 2) return;
      try {
        const codes = await detector.detect(video);
        if (codes && codes.length > 0 && codes[0].rawValue) {
          const val = String(codes[0].rawValue).trim();
          const now = Date.now();
          if (val && (val !== this.lastDetectedCode || now - this.lastDetectedAt > 1500)) {
            this.lastDetectedCode = val;
            this.lastDetectedAt = now;
            this.processScannedCode(val, true);
          }
        }
      } catch {}
    }, 250);
  }

  closeCameraScanner(): void {
    this.showCameraScanner = false;
    if (this.scanLoopTimer) {
      clearInterval(this.scanLoopTimer);
      this.scanLoopTimer = null;
    }
    if (this.cameraStream) {
      this.cameraStream.getTracks().forEach(t => t.stop());
      this.cameraStream = null;
    }
  }

  private playScanBeep(): void {
    try {
      const AudioCtx = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1046.5, ctx.currentTime);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.09);
    } catch {}
  }

  addProductToCart(p: any): void {
    const existingIdx = this.activeTab.items.findIndex(i => i.productId === p.id);
    if (existingIdx >= 0) {
      this.activeTab.items[existingIdx].quantity += 1;
      this.selectedLineIndex = existingIdx;
    } else {
      this.activeTab.items.push({
        productId: p.id,
        title: p.title,
        originalPrice: Number(p.price) || 0,
        unitPrice: Number(p.price) || 0,
        quantity: 1,
        discountPercent: 0
      });
      this.selectedLineIndex = this.activeTab.items.length - 1;
    }
    this.numpadBuffer = '';
    this.persistTabs();
  }

  selectLine(idx: number): void {
    this.selectedLineIndex = idx;
    this.numpadBuffer = '';
  }

  stepQty(idx: number, delta: number): void {
    const line = this.activeTab.items[idx];
    if (!line) return;
    const next = line.quantity + delta;
    if (next <= 0) {
      this.activeTab.items.splice(idx, 1);
      this.selectedLineIndex = Math.min(idx, this.activeTab.items.length - 1);
    } else {
      line.quantity = next;
    }
    this.persistTabs();
  }

  setLineQty(idx: number, val: any): void {
    const line = this.activeTab.items[idx];
    if (!line) return;
    const n = Math.max(1, Math.floor(Number(val) || 1));
    line.quantity = n;
    this.persistTabs();
  }

  removeLine(idx: number, ev: Event): void {
    ev.stopPropagation();
    this.activeTab.items.splice(idx, 1);
    this.selectedLineIndex = Math.min(idx, this.activeTab.items.length - 1);
    this.persistTabs();
  }

  getLineTotal(line: PosCartLine): number {
    const raw = line.unitPrice * line.quantity;
    const factor = 1 - ((line.discountPercent || 0) / 100);
    return Math.round(raw * factor * 100) / 100;
  }

  setNumpadMode(mode: 'qty' | 'pct' | 'price'): void {
    this.numpadMode = mode;
    this.numpadBuffer = '';
  }

  pressDigit(ch: string): void {
    if (this.selectedLineIndex < 0 || !this.activeTab.items[this.selectedLineIndex]) return;
    if (ch === '.' && this.numpadBuffer.includes('.')) return;
    this.numpadBuffer += ch;
    this.applyNumpadBuffer();
  }

  backspaceNumpad(): void {
    if (!this.numpadBuffer) return;
    this.numpadBuffer = this.numpadBuffer.slice(0, -1);
    this.applyNumpadBuffer();
  }

  clearNumpadBuffer(): void {
    this.numpadBuffer = '';
  }

  private applyNumpadBuffer(): void {
    const line = this.activeTab.items[this.selectedLineIndex];
    if (!line) return;
    const val = Number(this.numpadBuffer);
    if (Number.isNaN(val)) return;

    if (this.numpadMode === 'qty') {
      if (val >= 1) line.quantity = Math.floor(val);
    } else if (this.numpadMode === 'pct' && this.allowPosPercentDiscount) {
      line.discountPercent = Math.min(100, Math.max(0, val));
    } else if (this.numpadMode === 'price' && this.allowPosPriceOverride) {
      line.unitPrice = Math.max(0, val);
    }
    this.persistTabs();
  }

  openPaymentScreen(): void {
    if (!this.activeTab.kitchenOrderId) {
      this.paymentProvider = this.activeTab.paymentProvider || 'CashAtCounter';
      this.cashTendered = this.activeTab.cashTendered ?? this.cartTotal;
    }
    this.screenMode = 'payment';
    this.activeTab.screenMode = 'payment';
    this.activeTab.paymentProvider = this.paymentProvider;
    this.activeTab.cashTendered = this.cashTendered;
    this.persistTabs();
  }

  addTender(amt: number): void {
    this.cashTendered = Math.round(((Number(this.cashTendered) || 0) + amt) * 100) / 100;
  }

  completeSale(): void {
    if (this.activeTab.items.length === 0) return;
    if (this.paymentProvider === 'CashAtCounter' && this.cashTendered !== null && this.cashTendered < this.cartTotal) {
      this.toast.warning('Cash tendered is less than total due.');
      return;
    }

    this.submitting = true;
    const paidTabId = this.activeTab.id;
    const payload = {
      customerName: this.activeTab.customerName?.trim() || null,
      paymentProvider: this.paymentProvider,
      discountAmount: this.allowPosCashDiscount ? (Number(this.activeTab.cashDiscount) || 0) : 0,
      cashTendered: this.paymentProvider === 'CashAtCounter' ? this.cashTendered : null,
      notes: this.activeTab.notes?.trim() || null,
      posSessionId: this.activePosSessionId,
      sendToKitchen: this.enableRestaurantMode ? this.sendToKitchen : false,
      serviceMode: this.activeTab.serviceMode,
      items: this.activeTab.items.map(i => ({
        productId: i.productId,
        quantity: i.quantity,
        discountPercent: this.allowPosPercentDiscount ? i.discountPercent : 0,
        unitPriceOverride: this.allowPosPriceOverride && i.unitPrice !== i.originalPrice ? i.unitPrice : null
      }))
    };

    this.api.post<any>('StoreOrdersApi/pos-sale', payload).subscribe({
      next: (res) => {
        this.submitting = false;
        const d = res?.data ?? res;
        this.sessionSalesCount += 1;
        if (this.paymentProvider === 'CashAtCounter') this.sessionCashTotal += Number(d?.total ?? this.cartTotal);
        else if (this.paymentProvider === 'CardAtCounter') this.sessionCardTotal += Number(d?.total ?? this.cartTotal);
        else this.sessionTransferTotal += Number(d?.total ?? this.cartTotal);

        const paidTab = this.tabs.find(t => t.id === paidTabId);
        const sentToKitchen = d?.kitchenStage === 'ToCook' || (this.enableRestaurantMode && this.sendToKitchen);
        const receiptSnapshot = {
          orderNumber: d?.orderNumber || `POS-${Date.now()}`,
          pickupCode: d?.pickupCode || '',
          sentToKitchen,
          createdAtUtc: d?.createdAtUtc || new Date().toISOString(),
          servedBy: this.salespersonName,
          tableLabel: this.enableRestaurantMode && this.activeTab.serviceMode === 'DineIn' && this.activeTab.tableNumber ? `Table ${this.activeTab.tableNumber}` : '',
          items: this.activeTab.items.map(i => ({
            productTitle: i.discountPercent > 0 ? `${i.title} (-${i.discountPercent}%)` : i.title,
            quantity: i.quantity,
            totalPrice: this.getLineTotal(i)
          })),
          subtotal: d?.subtotal ?? this.cartSubtotal,
          discountAmount: d?.discountAmount ?? (Number(this.activeTab.cashDiscount) || 0),
          taxAmount: d?.taxAmount ?? 0,
          total: d?.total ?? this.cartTotal,
          paymentMethod: this.paymentProvider === 'CashAtCounter' ? 'Cash' : (this.paymentProvider === 'CardAtCounter' ? 'Card' : 'Transfer'),
          cashTendered: this.paymentProvider === 'CashAtCounter' ? this.cashTendered : null,
          changeGiven: d?.changeGiven ?? (this.paymentProvider === 'CashAtCounter' && this.cashTendered ? Math.max(0, this.cashTendered - this.cartTotal) : 0)
        };

        if (sentToKitchen && paidTab) {
          paidTab.screenMode = 'payment';
          paidTab.paymentProvider = this.paymentProvider;
          paidTab.cashTendered = this.cashTendered;
          paidTab.kitchenOrderId = d?.id;
          paidTab.kitchenOrderNumber = receiptSnapshot.orderNumber;
          paidTab.kitchenPickupCode = receiptSnapshot.pickupCode;
          paidTab.kitchenStage = 'ToCook';
          paidTab.paidReceipt = receiptSnapshot;
          this.lastReceipt = receiptSnapshot;
          this.screenMode = 'payment';
          this.persistTabs();
          this.toast.success(`Order ${receiptSnapshot.orderNumber} paid & sent to Kitchen!`);
        } else {
          this.lastReceipt = receiptSnapshot;
          this.closePaidTab(paidTabId);
          this.screenMode = 'receipt';
          this.toast.success('Sale completed!');
        }
      },
      error: (err) => {
        this.submitting = false;
        this.toast.error(err?.error?.message || 'Unable to complete POS sale.');
      }
    });
  }

  printThermalReceipt(): void {
    window.print();
  }

  private closePaidTab(tabId: string): void {
    const idx = this.tabs.findIndex(t => t.id === tabId);
    if (idx >= 0) {
      if (this.tabs.length > 1) {
        this.tabs.splice(idx, 1);
        const nextTab = this.tabs[Math.min(idx, this.tabs.length - 1)];
        this.activeTabId = nextTab.id;
      } else {
        this.tabs[0] = this.createTab(1);
        this.activeTabId = this.tabs[0].id;
      }
    }
    this.selectedLineIndex = -1;
    this.numpadBuffer = '';
    this.persistTabs();
  }

  finishReceiptAndNext(): void {
    this.lastReceipt = null;
    this.screenMode = 'register';
    this.activeTab.screenMode = 'register';
    this.mobilePosPane = 'products';
    this.persistTabs();
  }

  printTabReceipt(tab: PosTicketTab): void {
    if (!tab?.paidReceipt) return;
    this.lastReceipt = tab.paidReceipt;
    this.screenMode = 'receipt';
  }

  completeKitchenTab(tab: PosTicketTab): void {
    if (!tab?.kitchenOrderId) return;
    this.submitting = true;
    this.api.patch<any>(`StoreOrdersApi/kitchen/${tab.kitchenOrderId}/stage`, { stage: 'Completed' }).subscribe({
      next: () => {
        this.submitting = false;
        this.toast.success(`Order ${tab.kitchenOrderNumber || ''} completed!`);
        this.closePaidTab(tab.id);
        this.restoreTabUiState();
        this.mobilePosPane = 'products';
      },
      error: (err) => {
        this.submitting = false;
        this.toast.error(err?.error?.message || 'Unable to complete order.');
      }
    });
  }

  private startKitchenPoll(): void {
    this.stopKitchenPoll();
    this.refreshOpenTabKitchenStages();
    this.kitchenPollTimer = setInterval(() => this.refreshOpenTabKitchenStages(), 10000);
  }

  private stopKitchenPoll(): void {
    if (this.kitchenPollTimer) {
      clearInterval(this.kitchenPollTimer);
      this.kitchenPollTimer = null;
    }
  }

  refreshOpenTabKitchenStages(): void {
    const kitchenTabs = (this.tabs || []).filter(t => !!t.kitchenOrderId && t.kitchenStage !== 'Completed');
    if (kitchenTabs.length === 0) return;
    this.api.get<any>('StoreOrdersApi/kitchen').subscribe({
      next: (res) => {
        const items = res?.items || res?.data?.items || [];
        let changed = false;
        for (const t of kitchenTabs) {
          const match = items.find((i: any) => i.id === t.kitchenOrderId);
          if (match && match.kitchenStage && match.kitchenStage !== t.kitchenStage) {
            t.kitchenStage = match.kitchenStage;
            changed = true;
            if (match.kitchenStage === 'Ready') {
              this.toast.success(`Kitchen Done: ${t.kitchenOrderNumber || t.label} is ready!`);
            }
          }
        }
        if (changed) this.persistTabs();
      }
    });
  }

  submitCashInOut(): void {
    if (!this.cashTxAmount || Number(this.cashTxAmount) <= 0) {
      this.toast.warning('Enter a positive amount.');
      return;
    }
    this.api.post<any>('StoreAnalyticsApi/accounting/cash-bank', {
      transactionType: this.cashTxType,
      account: 'CashDrawer',
      direction: this.cashTxType === 'Withdrawal' ? 'Out' : 'In',
      amount: Number(this.cashTxAmount),
      partyName: this.salespersonName,
      notes: this.cashTxNotes
    }).subscribe({
      next: () => {
        this.showCashModal = false;
        this.cashTxAmount = null;
        this.cashTxNotes = '';
        this.toast.success('Cash drawer movement recorded.');
      },
      error: (err) => this.toast.error(err?.error?.message || 'Unable to record cash movement.')
    });
  }

  openCloseRegisterModal(): void {
    this.showCloseModal = true;
  }

  confirmCloseRegister(): void {
    this.api.post<any>('StoreOrdersApi/pos-sessions/close', {}).subscribe({
      next: () => {
        this.showCloseModal = false;
        this.isFullScreen = false;
        this.activePosSessionId = null;
        this.activePosCashierId = '';
        this.activeSessionTimeIn = null;
        this.sessionSalesCount = 0;
        this.sessionCashTotal = 0;
        this.sessionCardTotal = 0;
        this.sessionTransferTotal = 0;
        const fresh = this.createTab(1);
        this.tabs = [fresh];
        this.activeTabId = fresh.id;
        this.selectedLineIndex = -1;
        this.numpadBuffer = '';
        this.persistTabs();
        this.toast.success('Register closed and shift saved.');
        this.reloadActiveHistory(1);
      },
      error: (err) => {
        this.showCloseModal = false;
        this.isFullScreen = false;
        this.toast.error(err?.error?.message || 'Unable to close register cleanly.');
      }
    });
  }

  private formatDateInput(d: Date): string {
    const y = d.getFullYear();
    const m = `${d.getMonth() + 1}`.padStart(2, '0');
    const day = `${d.getDate()}`.padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  MathMin(a: number, b: number): number {
    return Math.min(a, b);
  }

  switchHistoryTab(tab: 'orders' | 'sessions'): void {
    this.historyTab = tab;
    this.reloadActiveHistory(1);
  }

  setDatePreset(preset: 'today' | 'yesterday' | 'week'): void {
    this.datePreset = preset;
    const now = new Date();
    if (preset === 'today') {
      this.filterFromDate = this.formatDateInput(now);
      this.filterToDate = this.formatDateInput(now);
    } else if (preset === 'yesterday') {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      this.filterFromDate = this.formatDateInput(y);
      this.filterToDate = this.formatDateInput(y);
    } else {
      const w = new Date(now);
      w.setDate(w.getDate() - 6);
      this.filterFromDate = this.formatDateInput(w);
      this.filterToDate = this.formatDateInput(now);
    }
    this.reloadActiveHistory(1);
  }

  onCustomDateChange(): void {
    this.datePreset = 'custom';
    this.reloadActiveHistory(1);
  }

  reloadActiveHistory(page = 1): void {
    if (this.historyTab === 'orders') {
      this.loadOrderHistory(page);
    } else {
      this.loadSessionHistory(page);
    }
  }

  clearSessionFilter(): void {
    this.filterSessionId = null;
    this.loadOrderHistory(1);
  }

  viewSessionOrders(s: any): void {
    this.filterSessionId = s.id;
    this.historyTab = 'orders';
    this.loadOrderHistory(1);
  }

  loadOrderHistory(page = 1): void {
    this.orderPage = page;
    this.historyLoading = true;
    const params = new URLSearchParams();
    if (this.filterFromDate) params.set('fromDate', this.filterFromDate);
    if (this.filterToDate) params.set('toDate', this.filterToDate);
    if (this.historySearch.trim()) params.set('search', this.historySearch.trim());
    if (this.filterPayment !== 'All') params.set('paymentMethod', this.filterPayment);
    if (this.filterCashierUserId !== 'All') params.set('cashierUserId', this.filterCashierUserId);
    if (this.filterSessionId) params.set('posSessionId', this.filterSessionId);
    params.set('page', String(page));
    params.set('pageSize', String(this.historyPageSize));

    this.api.get<any>(`StoreOrdersApi/pos-history/orders?${params.toString()}`).subscribe({
      next: (res) => {
        const d = res?.data ?? res;
        this.historyIsAdmin = !!d?.isAdmin;
        this.availableCashiers = d?.cashiers || [];
        this.orderSummary = d?.summary || { totalSales: 0, totalOrders: 0, cashTotal: 0, cardTotal: 0, transferTotal: 0 };
        this.orderHistoryRows = d?.items || [];
        this.orderTotalCount = d?.totalCount || 0;
        this.orderTotalPages = d?.totalPages || 1;
        this.historyLoading = false;
      },
      error: () => {
        this.historyLoading = false;
      }
    });
  }

  loadSessionHistory(page = 1): void {
    this.sessionPage = page;
    this.historyLoading = true;
    const params = new URLSearchParams();
    if (this.filterFromDate) params.set('fromDate', this.filterFromDate);
    if (this.filterToDate) params.set('toDate', this.filterToDate);
    if (this.historySearch.trim()) params.set('search', this.historySearch.trim());
    if (this.filterCashierUserId !== 'All') params.set('cashierUserId', this.filterCashierUserId);
    params.set('page', String(page));
    params.set('pageSize', String(this.historyPageSize));

    this.api.get<any>(`StoreOrdersApi/pos-history/sessions?${params.toString()}`).subscribe({
      next: (res) => {
        const d = res?.data ?? res;
        this.historyIsAdmin = !!d?.isAdmin;
        this.sessionHistoryRows = d?.items || [];
        this.sessionTotalCount = d?.totalCount || 0;
        this.sessionTotalPages = d?.totalPages || 1;
        this.historyLoading = false;
      },
      error: () => {
        this.historyLoading = false;
      }
    });
  }

  getPageNumbers(current: number, total: number): number[] {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const pages: number[] = [1];
    if (current > 3) pages.push(-1);
    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);
    for (let i = start; i <= end; i++) pages.push(i);
    if (current < total - 2) pages.push(-1);
    pages.push(total);
    return pages;
  }

  formatPaymentLabel(provider: string): string {
    if (provider === 'CashAtCounter') return 'Cash';
    if (provider === 'CardAtCounter') return 'Card';
    if (provider === 'BankTransfer') return 'Transfer';
    return provider || 'Cash';
  }

  formatKitchenStageLabel(stage: string, orderStatus?: string): string {
    if (stage === 'ToCook') return 'Pending in Kitchen';
    if (stage === 'Ready') return 'Kitchen Done';
    if (stage === 'Completed' || orderStatus === 'Completed') return 'Completed';
    return orderStatus || 'Completed';
  }

  markPosOrderCompleted(row: any): void {
    this.api.patch<any>(`StoreOrdersApi/kitchen/${row.id}/stage`, { stage: 'Completed' }).subscribe({
      next: () => {
        this.toast.success(`Order ${row.orderNumber} completed!`);
        this.loadOrderHistory(this.orderPage);
        if (this.showInPosHistoryModal) {
          this.loadInPosShiftOrders();
        }
      },
      error: (err) => this.toast.error(err?.error?.message || 'Unable to complete order.')
    });
  }

  openOrderDetails(row: any): void {
    this.selectedOrderDetail = row;
  }

  reprintPastOrder(row: any): void {
    this.selectedOrderDetail = null;
    this.showInPosHistoryModal = false;
    this.lastReceipt = {
      orderNumber: row.orderNumber,
      createdAtUtc: row.createdAtUtc,
      servedBy: row.cashierName || this.salespersonName,
      tableLabel: '',
      items: (row.items || []).map((i: any) => ({
        productTitle: i.productTitle,
        quantity: i.quantity,
        totalPrice: i.totalPrice
      })),
      subtotal: row.subtotal,
      discountAmount: row.discountAmount || 0,
      taxAmount: row.taxAmount || 0,
      total: row.totalAmount,
      paymentMethod: this.formatPaymentLabel(row.paymentProvider),
      cashTendered: null,
      changeGiven: 0
    };
    if (!this.isFullScreen) {
      this.isFullScreen = true;
    }
    this.screenMode = 'receipt';
  }

  openInPosHistory(): void {
    this.showInPosHistoryModal = true;
    this.loadInPosShiftOrders();
  }

  loadInPosShiftOrders(): void {
    const params = new URLSearchParams();
    if (this.inPosHistoryScope === 'shift' && this.activePosSessionId) {
      params.set('posSessionId', this.activePosSessionId);
    } else {
      const today = this.formatDateInput(new Date());
      params.set('fromDate', today);
      params.set('toDate', today);
    }
    params.set('page', '1');
    params.set('pageSize', '100');
    this.api.get<any>(`StoreOrdersApi/pos-history/orders?${params.toString()}`).subscribe({
      next: (res) => {
        const d = res?.data ?? res;
        this.inPosShiftOrders = d?.items || [];
        this.inPosShiftCash = d?.summary?.cashTotal || 0;
        this.inPosShiftCard = d?.summary?.cardTotal || 0;
        this.inPosShiftTransfer = d?.summary?.transferTotal || 0;
      }
    });
  }

  getCatColor(index: number): string {
    return this.palette[index % this.palette.length];
  }

  getProductAccent(p: any, index: number): string {
    const cIdx = this.categories.findIndex(c => c.id === p.bcpProductCategoryId || c.id === p.categoryId);
    return cIdx >= 0 ? this.palette[cIdx % this.palette.length] : this.palette[index % this.palette.length];
  }
}
