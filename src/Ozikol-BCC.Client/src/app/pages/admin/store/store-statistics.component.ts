import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { StoreAnalyticsHeaderComponent, StoreDateFilter } from './store-analytics-header.component';

interface ShareSlice {
  label: string;
  orders: number;
  revenue: number;
  sharePct: number;
  color: string;
  dashArray: string;
  dashOffset: number;
}

/**
 * Tab 2 of the 4-Page Store Analytics & Operations Suite (/store/console/statistics):
 * "Statistical Analysis" — Mean vs Median (P50) & P90 basket distribution, Coupon ROI multiplier,
 * Refund rate %, Peak rush window, 3 SVG Donut/Pie charts (Channel, Fulfillment, Payment),
 * Order Value Basket Histogram, and Day-of-Week Volume Histogram.
 * Every KPI card, donut legend row, and histogram bar drills directly into the filtered list.
 */
@Component({
  selector: 'app-store-statistics',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, StoreAnalyticsHeaderComponent],
  template: `
    <div class="store-analytics-page">
      <app-store-analytics-header
        activeTab="statistics"
        title="Statistical Analysis"
        subtitle="Deep commercial statistics: basket percentiles (Mean, P50, P90), channel & payment donuts, coupon ROI, and volume histograms."
        icon="bar_chart"
        [comparisonLabel]="comparisonLabel"
        defaultPreset="30d"
        (dateRangeChanged)="onDateRangeChanged($event)"
      ></app-store-analytics-header>

      <!-- 6 Clickable Statistical KPI Cards -->
      <div class="stat-kpi-grid">
        <!-- 1. Mean Order Value (AOV) -> Valid Commercial Orders -->
        <a
          routerLink="/store/console/orders"
          [queryParams]="{ tab: 'live', status: 'ValidCommercial', startDate: currentFilter?.startDate, endDate: currentFilter?.endDate }"
          class="stat-card clickable"
          title="View commercial orders in selected date range"
        >
          <div class="stat-top">
            <span class="stat-lbl">Mean Basket (AOV)</span>
            <span class="stat-ico bg-blue"><span class="material-symbols-outlined">functions</span></span>
          </div>
          <div class="stat-val">{{ currencySymbol }}{{ metrics.meanAov | number:'1.2-2' }}</div>
          <div class="stat-sub">
            <span [class.pos]="metrics.aovDelta > 0" [class.neg]="metrics.aovDelta < 0">
              {{ metrics.aovDelta >= 0 ? '+' : '' }}{{ currencySymbol }}{{ metrics.aovDelta | number:'1.2-2' }}
            </span>
            <span>vs prev ({{ currencySymbol }}{{ metrics.prevMeanAov | number:'1.2-2' }})</span>
          </div>
        </a>

        <!-- 2. Median (P50) & P90 Basket -> Scrolls to Basket Histogram -->
        <button
          type="button"
          (click)="scrollToBasketHistogram()"
          class="stat-card clickable btn-card-reset"
          title="Jump to Order Value Basket Histogram"
        >
          <div class="stat-top">
            <span class="stat-lbl">Median Basket (P50)</span>
            <span class="stat-ico bg-indigo"><span class="material-symbols-outlined">align_horizontal_center</span></span>
          </div>
          <div class="stat-val">{{ currencySymbol }}{{ metrics.medianP50 | number:'1.2-2' }}</div>
          <div class="stat-sub">90th Percentile (P90): <strong>{{ currencySymbol }}{{ metrics.p90Basket | number:'1.2-2' }}</strong></div>
        </button>

        <!-- 3. Net Commercial Revenue -> Valid Commercial Orders -->
        <a
          routerLink="/store/console/orders"
          [queryParams]="{ tab: 'live', status: 'ValidCommercial', startDate: currentFilter?.startDate, endDate: currentFilter?.endDate }"
          class="stat-card clickable"
          title="View revenue-generating orders in selected date range"
        >
          <div class="stat-top">
            <span class="stat-lbl">Net Revenue ({{ metrics.totalOrders }} orders)</span>
            <span class="stat-ico bg-green"><span class="material-symbols-outlined">account_balance_wallet</span></span>
          </div>
          <div class="stat-val-row">
            <span class="stat-val">{{ currencySymbol }}{{ metrics.netRevenue | number:'1.2-2' }}</span>
            <span class="delta-pill" [class.pos]="metrics.revenueDeltaPct > 0" [class.neg]="metrics.revenueDeltaPct < 0">
              {{ metrics.revenueDeltaPct > 0 ? '+' : '' }}{{ metrics.revenueDeltaPct }}%
            </span>
          </div>
          <div class="stat-sub">Shipping: {{ currencySymbol }}{{ metrics.shippingCollected | number:'1.2-2' }} · Tax: {{ currencySymbol }}{{ metrics.taxCollected | number:'1.2-2' }}</div>
        </a>

        <!-- 4. Coupon ROI & Discount Efficiency -> Coupons Console -->
        <a
          routerLink="/store/console/coupons"
          class="stat-card clickable"
          title="Open Coupons & Discounts manager"
        >
          <div class="stat-top">
            <span class="stat-lbl">Coupon Campaign ROI</span>
            <span class="stat-ico bg-emerald"><span class="material-symbols-outlined">confirmation_number</span></span>
          </div>
          <div class="stat-val">{{ metrics.couponRoi > 0 ? (metrics.couponRoi + 'x') : '0.0x' }}</div>
          <div class="stat-sub">
            {{ currencySymbol }}{{ metrics.totalDiscounts | number:'1.2-2' }} given → {{ currencySymbol }}{{ metrics.couponDrivenSales | number:'1.2-2' }} sales ({{ metrics.couponOrdersCount }} orders)
          </div>
        </a>

        <!-- 5. Refund Rate % -> Refunded Orders -->
        <a
          routerLink="/store/console/orders"
          [queryParams]="{ tab: 'live', status: 'Refunded', startDate: currentFilter?.startDate, endDate: currentFilter?.endDate }"
          class="stat-card clickable"
          title="View refunded orders in selected date range"
        >
          <div class="stat-top">
            <span class="stat-lbl">Refund &amp; Return Rate</span>
            <span class="stat-ico bg-rose"><span class="material-symbols-outlined">assignment_return</span></span>
          </div>
          <div class="stat-val">{{ metrics.refundRatePct }}%</div>
          <div class="stat-sub">Refunded value: {{ currencySymbol }}{{ metrics.refundedAmount | number:'1.2-2' }}</div>
        </a>

        <!-- 6. Peak 2-Hour Rush Window -> Orders Queue -->
        <a
          routerLink="/store/console/orders"
          [queryParams]="{ tab: 'live', status: 'ValidCommercial', startDate: currentFilter?.startDate, endDate: currentFilter?.endDate }"
          class="stat-card clickable"
          title="View orders in selected date range"
        >
          <div class="stat-top">
            <span class="stat-lbl">Peak Rush Window (UTC)</span>
            <span class="stat-ico bg-amber"><span class="material-symbols-outlined">schedule</span></span>
          </div>
          <div class="stat-val rush-val">{{ metrics.peakWindow }}</div>
          <div class="stat-sub">Highest 2-hour order concentration</div>
        </a>
      </div>

      <!-- Row 2: 3 Interactive SVG Pie / Donut Charts (Clickable Legend Rows) -->
      <div class="donuts-grid-3">
        <!-- Donut 1: Channel Split -->
        <div class="panel-card">
          <div class="panel-head">
            <h3><span class="material-symbols-outlined">pie_chart</span> Channel Revenue Share</h3>
            <a routerLink="/store/console/orders" class="panel-link">All Orders</a>
          </div>
          <div class="donut-layout">
            <svg viewBox="0 0 140 140" class="donut-svg">
              <circle cx="70" cy="70" r="46" fill="none" stroke="#f1f5f9" stroke-width="18"></circle>
              <g transform="rotate(-90 70 70)">
                <circle
                  *ngFor="let s of channelSlices"
                  cx="70" cy="70" r="46"
                  fill="none"
                  [attr.stroke]="s.color"
                  stroke-width="18"
                  [attr.stroke-dasharray]="s.dashArray"
                  [attr.stroke-dashoffset]="s.dashOffset"
                ></circle>
              </g>
              <text x="70" y="67" text-anchor="middle" class="donut-center-big">{{ metrics.totalOrders }}</text>
              <text x="70" y="82" text-anchor="middle" class="donut-center-sub">Orders</text>
            </svg>

            <div class="donut-legend" *ngIf="channelSlices.length > 0; else noDataLegend">
              <a
                class="d-leg-row clickable-row"
                *ngFor="let s of channelSlices"
                routerLink="/store/console/orders"
                [queryParams]="{ tab: 'live', channel: s.label === 'Counter POS' ? 'CounterPOS' : 'Online', status: 'ValidCommercial', startDate: currentFilter?.startDate, endDate: currentFilter?.endDate }"
              >
                <div class="d-leg-left">
                  <span class="d-dot" [style.background]="s.color"></span>
                  <span>{{ s.label }}</span>
                </div>
                <div class="d-leg-right">
                  <strong>{{ s.sharePct }}%</strong>
                  <small>{{ currencySymbol }}{{ s.revenue | number:'1.2-2' }} ({{ s.orders }})</small>
                </div>
              </a>
            </div>
          </div>
        </div>

        <!-- Donut 2: Fulfillment Method Split -->
        <div class="panel-card">
          <div class="panel-head">
            <h3><span class="material-symbols-outlined">local_shipping</span> Fulfillment Split</h3>
            <a routerLink="/store/console/settings" class="panel-link">Delivery Rules</a>
          </div>
          <div class="donut-layout">
            <svg viewBox="0 0 140 140" class="donut-svg">
              <circle cx="70" cy="70" r="46" fill="none" stroke="#f1f5f9" stroke-width="18"></circle>
              <g transform="rotate(-90 70 70)">
                <circle
                  *ngFor="let s of fulfillmentSlices"
                  cx="70" cy="70" r="46"
                  fill="none"
                  [attr.stroke]="s.color"
                  stroke-width="18"
                  [attr.stroke-dasharray]="s.dashArray"
                  [attr.stroke-dashoffset]="s.dashOffset"
                ></circle>
              </g>
              <text x="70" y="67" text-anchor="middle" class="donut-center-big">{{ fulfillmentSlices.length }}</text>
              <text x="70" y="82" text-anchor="middle" class="donut-center-sub">Modes</text>
            </svg>

            <div class="donut-legend" *ngIf="fulfillmentSlices.length > 0; else noDataLegend">
              <a
                class="d-leg-row clickable-row"
                *ngFor="let s of fulfillmentSlices"
                routerLink="/store/console/orders"
                [queryParams]="{ tab: 'live', fulfillment: s.label, status: 'ValidCommercial', startDate: currentFilter?.startDate, endDate: currentFilter?.endDate }"
              >
                <div class="d-leg-left">
                  <span class="d-dot" [style.background]="s.color"></span>
                  <span>{{ s.label }}</span>
                </div>
                <div class="d-leg-right">
                  <strong>{{ s.sharePct }}%</strong>
                  <small>{{ currencySymbol }}{{ s.revenue | number:'1.2-2' }} ({{ s.orders }})</small>
                </div>
              </a>
            </div>
          </div>
        </div>

        <!-- Donut 3: Payment Provider Split -->
        <div class="panel-card">
          <div class="panel-head">
            <h3><span class="material-symbols-outlined">credit_card</span> Payment Methods Share</h3>
            <a routerLink="/store/console/transactions" class="panel-link">Ledger</a>
          </div>
          <div class="donut-layout">
            <svg viewBox="0 0 140 140" class="donut-svg">
              <circle cx="70" cy="70" r="46" fill="none" stroke="#f1f5f9" stroke-width="18"></circle>
              <g transform="rotate(-90 70 70)">
                <circle
                  *ngFor="let s of paymentSlices"
                  cx="70" cy="70" r="46"
                  fill="none"
                  [attr.stroke]="s.color"
                  stroke-width="18"
                  [attr.stroke-dasharray]="s.dashArray"
                  [attr.stroke-dashoffset]="s.dashOffset"
                ></circle>
              </g>
              <text x="70" y="67" text-anchor="middle" class="donut-center-big">{{ paymentSlices.length }}</text>
              <text x="70" y="82" text-anchor="middle" class="donut-center-sub">Gateways</text>
            </svg>

            <div class="donut-legend" *ngIf="paymentSlices.length > 0; else noDataLegend">
              <a
                class="d-leg-row clickable-row"
                *ngFor="let s of paymentSlices"
                routerLink="/store/console/orders"
                [queryParams]="{ tab: 'live', payment: s.label, status: 'ValidCommercial', startDate: currentFilter?.startDate, endDate: currentFilter?.endDate }"
              >
                <div class="d-leg-left">
                  <span class="d-dot" [style.background]="s.color"></span>
                  <span>{{ s.label }}</span>
                </div>
                <div class="d-leg-right">
                  <strong>{{ s.sharePct }}%</strong>
                  <small>{{ currencySymbol }}{{ s.revenue | number:'1.2-2' }} ({{ s.orders }})</small>
                </div>
              </a>
            </div>
          </div>
        </div>
      </div>

      <ng-template #noDataLegend>
        <div class="empty-donut-msg">No completed orders in selected date range.</div>
      </ng-template>

      <!-- Row 3: 2 Histograms (Clickable Basket Bins + Day-of-Week Rows) -->
      <div class="histograms-grid-2">
        <!-- Histogram 1: Order Value Basket Distribution -->
        <div class="panel-card" id="basket-histogram-panel" [class.flash-focus]="highlightHistogram">
          <div class="panel-head">
            <div>
              <h3><span class="material-symbols-outlined">equalizer</span> Order Value Basket Histogram</h3>
              <p class="panel-sub">Click any price bracket to view orders in that basket range</p>
            </div>
            <a routerLink="/store/console/coupons" class="panel-link">Create Threshold Coupon</a>
          </div>

          <div class="v-hist-scroll">
            <div class="v-hist-wrap">
              <a
                class="v-hist-col clickable-bin"
                *ngFor="let bin of basketHistogram; let idx = index"
                routerLink="/store/console/orders"
                [queryParams]="basketQueryParams(idx)"
                [title]="'Click to view orders in ' + bin.rangeLabel"
              >
                <span class="v-hist-count">{{ bin.orderCount }}</span>
                <div class="v-hist-bar-area">
                  <div
                    class="v-hist-bar"
                    [style.height.%]="basketBarHeightPct(bin.orderCount)"
                  ></div>
                </div>
                <span class="v-hist-lbl">{{ bin.rangeLabel }}</span>
                <span class="v-hist-rev">{{ currencySymbol }}{{ bin.revenue | number:'1.0-0' }}</span>
              </a>
            </div>
          </div>
        </div>

        <!-- Histogram 2: Day-of-Week Volume & Revenue Comparison -->
        <div class="panel-card">
          <div class="panel-head">
            <div>
              <h3><span class="material-symbols-outlined">calendar_view_week</span> Day-of-Week Volume Histogram</h3>
              <p class="panel-sub">Current period orders vs. previous period ({{ comparisonLabel }}) by weekday</p>
            </div>
            <div class="mini-legend">
              <span><i class="sw cur"></i> Current</span>
              <span><i class="sw prev"></i> Previous</span>
            </div>
          </div>

          <div class="dow-list">
            <a
              class="dow-row clickable-row"
              *ngFor="let d of weekdayHistogram"
              routerLink="/store/console/orders"
              [queryParams]="{ tab: 'live', status: 'ValidCommercial', startDate: currentFilter?.startDate, endDate: currentFilter?.endDate }"
            >
              <div class="dow-day">{{ d.day }}</div>
              <div class="dow-bars">
                <div class="dow-track">
                  <div class="dow-fill cur" [style.width.%]="weekdayWidthPct(d.currentOrders)"></div>
                </div>
                <div class="dow-track small">
                  <div class="dow-fill prev" [style.width.%]="weekdayWidthPct(d.previousOrders)"></div>
                </div>
              </div>
              <div class="dow-stats">
                <strong>{{ d.currentOrders }} ord</strong>
                <small>{{ currencySymbol }}{{ d.currentRevenue | number:'1.2-2' }}</small>
              </div>
            </a>
          </div>
        </div>
      </div>

      <!-- STORE ACCOUNTING, EXPENDITURE & CASH/BANK BALANCING -->
      <div class="acct-section" *ngIf="accounting">
        <div class="acct-head-bar">
          <div>
            <h2 style="margin:0; font-size:18px; font-weight:800; color:#0f172a;">Store Accounting, Expenditure &amp; Cash/Bank Balancing</h2>
            <p class="panel-sub" style="margin:2px 0 0;">Track Profit &amp; Loss (Sales − COGS − Expenses − In-House Usage) and Cash Drawer vs. Business Bank balances.</p>
          </div>
          <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
            <div class="period-pills">
              <button type="button" class="p-pill" [class.active]="acctPeriod === 'day'" (click)="setAccountingPeriod('day')">Day</button>
              <button type="button" class="p-pill" [class.active]="acctPeriod === 'week'" (click)="setAccountingPeriod('week')">Week</button>
              <button type="button" class="p-pill" [class.active]="acctPeriod === 'month'" (click)="setAccountingPeriod('month')">Month</button>
              <button type="button" class="p-pill" [class.active]="acctPeriod === 'year'" (click)="setAccountingPeriod('year')">Year</button>
            </div>
            <button type="button" class="acct-btn primary" (click)="showExpenseModal = true">+ Log Expense</button>
            <button type="button" class="acct-btn" (click)="showCashBankModal = true">+ Cash / Bank / Capital</button>
            <button type="button" class="acct-btn" (click)="showCatModal = true">+ Category</button>
          </div>
        </div>

        <!-- Due Recurring Expenses Alert -->
        <div *ngIf="accounting.dueRecurringExpenses?.length > 0" class="due-banner">
          <strong>Due Recurring Expenses ({{ accounting.dueRecurringExpenses.length }})</strong>
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;">
            <div *ngFor="let dr of accounting.dueRecurringExpenses" style="display:flex; align-items:center; gap:8px; background:#fff; padding:6px 10px; border-radius:8px; border:1px solid #fde68a;">
              <span>{{ dr.title }} ({{ currencySymbol }}{{ dr.amount | number:'1.2-2' }} · {{ dr.recurrenceInterval }})</span>
              <button type="button" class="acct-btn primary" style="padding:4px 10px; font-size:11.5px;" (click)="postRecurring(dr.id)">Post Now</button>
            </div>
          </div>
        </div>

        <!-- P&L + Cash/Bank Cards -->
        <div class="acct-cards-2">
          <!-- True Profit & Loss -->
          <div class="panel-card">
            <h3 style="margin:0 0 12px;"><span class="material-symbols-outlined">calculate</span> Profit &amp; Loss ({{ acctPeriod | uppercase }})</h3>
            <div class="bal-row"><span>Net Sales Revenue (after refunds)</span><strong>{{ currencySymbol }}{{ accounting.pnl?.netSalesRevenue | number:'1.2-2' }}</strong></div>
            <div class="bal-row minus"><span>− Cost of Goods Sold (COGS)</span><strong>-{{ currencySymbol }}{{ accounting.pnl?.cogs | number:'1.2-2' }}</strong></div>
            <div class="bal-row sub"><span>= Gross Profit</span><strong>{{ currencySymbol }}{{ accounting.pnl?.grossProfit | number:'1.2-2' }}</strong></div>
            <div class="bal-row minus"><span>− Operating Expenses</span><strong>-{{ currencySymbol }}{{ accounting.pnl?.operatingExpenses | number:'1.2-2' }}</strong></div>
            <div class="bal-row minus"><span>− In-House Usage &amp; Spoilage</span><strong>-{{ currencySymbol }}{{ accounting.pnl?.inHouseAndSpoilageCost | number:'1.2-2' }}</strong></div>
            <div class="bal-row total" [class.neg]="accounting.pnl?.netProfit < 0">
              <span>= Net Profit</span>
              <strong>{{ currencySymbol }}{{ accounting.pnl?.netProfit | number:'1.2-2' }}</strong>
            </div>
          </div>

          <!-- Cash Drawer vs Business Bank Reconciliation -->
          <div class="panel-card">
            <h3 style="margin:0 0 12px;"><span class="material-symbols-outlined">account_balance</span> Cash Drawer vs. Business Bank</h3>
            <div class="bal-row"><span>Cash Drawer (Opening + In − Out)</span><strong>{{ currencySymbol }}{{ accounting.cashAndBank?.closingCash | number:'1.2-2' }}</strong></div>
            <div class="bal-sub-detail">
              Opening {{ currencySymbol }}{{ accounting.cashAndBank?.openingCash | number:'1.2-2' }} ·
              +{{ currencySymbol }}{{ accounting.cashAndBank?.periodCashIn | number:'1.2-2' }} in ·
              −{{ currencySymbol }}{{ accounting.cashAndBank?.periodCashOut | number:'1.2-2' }} out
            </div>
            <div class="bal-row" style="margin-top:8px;"><span>Business Bank (Opening + In − Out)</span><strong>{{ currencySymbol }}{{ accounting.cashAndBank?.closingBank | number:'1.2-2' }}</strong></div>
            <div class="bal-sub-detail">
              Opening {{ currencySymbol }}{{ accounting.cashAndBank?.openingBank | number:'1.2-2' }} ·
              +{{ currencySymbol }}{{ accounting.cashAndBank?.periodBankIn | number:'1.2-2' }} in ·
              −{{ currencySymbol }}{{ accounting.cashAndBank?.periodBankOut | number:'1.2-2' }} out
            </div>
            <div class="bal-row total">
              <span>= Total Business Cash &amp; Bank</span>
              <strong>{{ currencySymbol }}{{ accounting.cashAndBank?.totalBusinessCash | number:'1.2-2' }}</strong>
            </div>
          </div>
        </div>

        <!-- Expenses & Cash/Bank Tables -->
        <div class="acct-cards-2">
          <div class="panel-card">
            <h3 style="margin:0 0 10px;">Expenses ({{ accounting.expenses?.length || 0 }})</h3>
            <div style="overflow-x:auto;">
              <table class="mini-acct-table">
                <thead><tr><th>Date</th><th>Expense</th><th>Category</th><th>Type / From</th><th style="text-align:right;">Amount</th><th></th></tr></thead>
                <tbody>
                  <tr *ngFor="let e of accounting.expenses">
                    <td>{{ e.expenseDateUtc | date:'dd MMM' }}</td>
                    <td><strong>{{ e.title }}</strong></td>
                    <td>{{ e.categoryName }}</td>
                    <td>{{ e.expenseType }} ({{ e.paidFrom }})</td>
                    <td style="text-align:right; color:#dc2626; font-weight:700;">-{{ currencySymbol }}{{ e.amount | number:'1.2-2' }}</td>
                    <td><button type="button" class="del-x" (click)="deleteExpense(e.id)" title="Delete">✕</button></td>
                  </tr>
                  <tr *ngIf="!accounting.expenses?.length"><td colspan="6" style="text-align:center; padding:18px; color:#64748b;">No expenses in this period.</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="panel-card">
            <h3 style="margin:0 0 10px;">Cash / Bank / Capital Movements ({{ accounting.cashBankTransactions?.length || 0 }})</h3>
            <div style="overflow-x:auto;">
              <table class="mini-acct-table">
                <thead><tr><th>Date</th><th>Type</th><th>Account</th><th>Party / Notes</th><th style="text-align:right;">Amount</th></tr></thead>
                <tbody>
                  <tr *ngFor="let t of accounting.cashBankTransactions">
                    <td>{{ t.transactionDateUtc | date:'dd MMM' }}</td>
                    <td><strong>{{ t.transactionType }}</strong></td>
                    <td>{{ t.account }}</td>
                    <td>{{ t.partyName || t.notes || '—' }}</td>
                    <td style="text-align:right; font-weight:700;" [style.color]="t.direction === 'In' ? '#16a34a' : '#dc2626'">
                      {{ t.direction === 'In' ? '+' : '-' }}{{ currencySymbol }}{{ t.amount | number:'1.2-2' }}
                    </td>
                  </tr>
                  <tr *ngIf="!accounting.cashBankTransactions?.length"><td colspan="5" style="text-align:center; padding:18px; color:#64748b;">No cash/bank transfers or capital logs in this period.</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <!-- LOG EXPENSE MODAL -->
      <div class="acct-modal-backdrop" *ngIf="showExpenseModal">
        <div class="acct-modal-card">
          <h3 style="margin:0;">Log Business Expense</h3>
          <input type="text" [(ngModel)]="expForm.title" placeholder="Expense title (e.g. Shop Rent, Electricity, Boxes) *" />
          <select [(ngModel)]="expForm.bcpExpenseCategoryId">
            <option [ngValue]="null">-- Select Category --</option>
            <option *ngFor="let c of accounting?.expenseCategories" [ngValue]="c.id">{{ c.name }}</option>
          </select>
          <input type="number" min="0.01" step="0.01" [(ngModel)]="expForm.amount" placeholder="Amount *" />
          <select [(ngModel)]="expForm.expenseType">
            <option value="OneTime">One-Time Expense</option>
            <option value="Recurring">Recurring Expense</option>
          </select>
          <select *ngIf="expForm.expenseType === 'Recurring'" [(ngModel)]="expForm.recurrenceInterval">
            <option value="Daily">Daily</option>
            <option value="Weekly">Weekly</option>
            <option value="Monthly">Monthly</option>
            <option value="Yearly">Yearly</option>
          </select>
          <select [(ngModel)]="expForm.paidFrom">
            <option value="CashDrawer">Paid From: Cash Drawer (Till)</option>
            <option value="Bank">Paid From: Business Bank</option>
            <option value="OwnerPocket">Paid From: Owner Pocket</option>
          </select>
          <input type="text" [(ngModel)]="expForm.notes" placeholder="Notes / Vendor (Optional)" />
          <div style="display:flex; justify-content:flex-end; gap:8px;">
            <button type="button" class="acct-btn" (click)="showExpenseModal = false">Cancel</button>
            <button type="button" class="acct-btn primary" (click)="saveExpense()">Save Expense</button>
          </div>
        </div>
      </div>

      <!-- CASH / BANK / CAPITAL MODAL -->
      <div class="acct-modal-backdrop" *ngIf="showCashBankModal">
        <div class="acct-modal-card">
          <h3 style="margin:0;">Cash / Bank / Capital Entry</h3>
          <select [(ngModel)]="cbForm.transactionType">
            <option value="CashToBankDeposit">Deposit Cash from Drawer → Bank</option>
            <option value="OwnerCapital">Owner Capital / Cash Float Injection (+)</option>
            <option value="CustomerDeposit">Customer Advance Deposit (+)</option>
            <option value="OpeningFloat">Opening Till Float (+)</option>
            <option value="Withdrawal">Owner / Cash Withdrawal (−)</option>
          </select>
          <select *ngIf="cbForm.transactionType !== 'CashToBankDeposit'" [(ngModel)]="cbForm.account">
            <option value="CashDrawer">Account: Cash Drawer (Till)</option>
            <option value="Bank">Account: Business Bank</option>
          </select>
          <input type="number" min="0.01" step="0.01" [(ngModel)]="cbForm.amount" placeholder="Amount *" />
          <input type="text" [(ngModel)]="cbForm.partyName" placeholder="Customer / Contributor Name (Optional)" />
          <input type="text" [(ngModel)]="cbForm.notes" placeholder="Notes (Optional)" />
          <div style="display:flex; justify-content:flex-end; gap:8px;">
            <button type="button" class="acct-btn" (click)="showCashBankModal = false">Cancel</button>
            <button type="button" class="acct-btn primary" (click)="saveCashBank()">Save Entry</button>
          </div>
        </div>
      </div>

      <!-- NEW EXPENSE CATEGORY MODAL -->
      <div class="acct-modal-backdrop" *ngIf="showCatModal">
        <div class="acct-modal-card">
          <h3 style="margin:0;">New Expense Category</h3>
          <input type="text" [(ngModel)]="newCatName" placeholder="Category name (e.g. Packaging, Cleaning) *" />
          <input type="text" [(ngModel)]="newCatDesc" placeholder="Description (Optional)" />
          <div style="display:flex; justify-content:flex-end; gap:8px;">
            <button type="button" class="acct-btn" (click)="showCatModal = false">Cancel</button>
            <button type="button" class="acct-btn primary" (click)="saveCategory()">Create</button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .store-analytics-page { display: flex; flex-direction: column; gap: 16px; width: 100%; padding: 0 4px 40px; box-sizing: border-box; }

    /* 6-Card Statistical KPI Grid */
    .stat-kpi-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
    @media (max-width: 1024px) { .stat-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 560px) { .stat-kpi-grid { grid-template-columns: 1fr; } }

    .stat-card {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 13px; padding: 16px;
      display: flex; flex-direction: column; gap: 7px; text-decoration: none; color: inherit; transition: all 0.15s;
    }
    .btn-card-reset { text-align: left; font-family: inherit; width: 100%; }
    .stat-card.clickable { cursor: pointer; }
    .stat-card.clickable:hover { border-color: #0050e5; transform: translateY(-2px); box-shadow: 0 6px 16px rgba(0,80,229,0.08); }
    .acct-section { display: flex; flex-direction: column; gap: 14px; margin-top: 8px; }
    .acct-head-bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; background: #fff; border: 1px solid #e2e8f0; border-radius: 13px; padding: 16px; }
    .period-pills { display: inline-flex; gap: 4px; background: #f1f5f9; padding: 3px; border-radius: 8px; }
    .p-pill { border: none; background: transparent; padding: 6px 11px; border-radius: 6px; font-size: 12px; font-weight: 700; color: #475569; cursor: pointer; }
    .p-pill.active { background: #0050e5; color: #fff; }
    .acct-btn { border: 1px solid #cbd5e1; background: #fff; color: #0f172a; padding: 7px 12px; border-radius: 8px; font-size: 12.5px; font-weight: 700; cursor: pointer; }
    .acct-btn.primary { background: #0050e5; border-color: #0050e5; color: #fff; }
    .due-banner { background: #fffbeb; border: 1px solid #fde68a; border-radius: 12px; padding: 12px 16px; color: #92400e; font-size: 13px; }
    .acct-cards-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
    @media (max-width: 900px) { .acct-cards-2 { grid-template-columns: 1fr; } }
    .bal-row { display: flex; justify-content: space-between; padding: 6px 0; font-size: 13.5px; color: #334155; }
    .bal-row.minus { color: #dc2626; }
    .bal-row.sub { border-top: 1px dashed #e2e8f0; padding-top: 8px; margin-top: 4px; font-weight: 700; }
    .bal-row.total { border-top: 2px solid #e2e8f0; padding-top: 10px; margin-top: 8px; font-size: 16px; color: #059669; }
    .bal-row.total.neg { color: #dc2626; }
    .bal-sub-detail { font-size: 11.5px; color: #64748b; }
    .mini-acct-table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    .mini-acct-table th { text-align: left; padding: 8px; border-bottom: 1px solid #e2e8f0; color: #64748b; font-size: 11px; text-transform: uppercase; }
    .mini-acct-table td { padding: 8px; border-bottom: 1px solid #f1f5f9; }
    .del-x { border: none; background: transparent; color: #94a3b8; cursor: pointer; font-weight: 700; }
    .del-x:hover { color: #dc2626; }
    .acct-modal-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,0.5); display: flex; align-items: center; justify-content: center; z-index: 2000; padding: 16px; }
    .acct-modal-card { background: #fff; border-radius: 14px; padding: 20px; width: 100%; max-width: 440px; display: flex; flex-direction: column; gap: 10px; }
    .acct-modal-card input, .acct-modal-card select { padding: 9px 11px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; }

    .stat-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .stat-lbl { font-size: 12px; font-weight: 700; color: #64748b; }
    .stat-ico { width: 34px; height: 34px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; }
    .stat-ico .material-symbols-outlined { font-size: 19px; }
    .bg-blue { background: rgba(0,80,229,0.1); color: #0050e5; }
    .bg-indigo { background: #e0e7ff; color: #4338ca; }
    .bg-green { background: #dcfce7; color: #15803d; }
    .bg-emerald { background: #d1fae5; color: #047857; }
    .bg-rose { background: #ffe4e6; color: #be123c; }
    .bg-amber { background: #fef3c7; color: #b45309; }

    .stat-val-row { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
    .stat-val { font-size: 22px; font-weight: 800; color: #0f172a; line-height: 1.15; }
    .stat-val.rush-val { font-size: 19px; }
    .stat-sub { font-size: 12px; color: #64748b; display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
    .pos { color: #15803d; font-weight: 700; }
    .neg { color: #b91c1c; font-weight: 700; }
    .delta-pill { font-size: 11px; font-weight: 800; padding: 2px 7px; border-radius: 999px; background: #f1f5f9; color: #475569; }
    .delta-pill.pos { background: #dcfce7; color: #15803d; }
    .delta-pill.neg { background: #fee2e2; color: #b91c1c; }

    /* Panels */
    .panel-card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px; display: flex; flex-direction: column; gap: 14px; min-width: 0; }
    .panel-card.flash-focus { border-color: #0050e5; box-shadow: 0 0 0 3px rgba(0,80,229,0.18); transition: box-shadow 0.25s ease; }
    .panel-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; flex-wrap: wrap; }
    .panel-head h3 { margin: 0; font-size: 15px; font-weight: 800; color: #0f172a; display: flex; align-items: center; gap: 7px; }
    .panel-head h3 .material-symbols-outlined { font-size: 20px; color: #0050e5; }
    .panel-sub { margin: 3px 0 0; font-size: 12px; color: #64748b; }
    .panel-link { font-size: 12.5px; font-weight: 700; color: #0050e5; text-decoration: none; white-space: nowrap; }
    .panel-link:hover { text-decoration: underline; }

    /* 3 Donut Charts Grid */
    .donuts-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
    @media (max-width: 1120px) { .donuts-grid-3 { grid-template-columns: 1fr; } }

    .donut-layout { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
    .donut-svg { width: 132px; height: 132px; flex-shrink: 0; }
    .donut-center-big { font-size: 19px; font-weight: 800; fill: #0f172a; }
    .donut-center-sub { font-size: 10.5px; font-weight: 700; fill: #64748b; text-transform: uppercase; }
    .donut-legend { flex: 1; min-width: 160px; display: flex; flex-direction: column; gap: 6px; }
    .d-leg-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 12.5px; text-decoration: none; color: inherit; padding: 5px 7px; border-radius: 7px; transition: background 0.15s; }
    .clickable-row:hover { background: #f8fafc; }
    .clickable-row:hover .d-leg-left span:last-child { color: #0050e5; }
    .d-leg-left { display: inline-flex; align-items: center; gap: 7px; font-weight: 600; color: #334155; }
    .d-dot { width: 10px; height: 10px; border-radius: 3px; flex-shrink: 0; }
    .d-leg-right { text-align: right; display: flex; flex-direction: column; }
    .d-leg-right strong { font-size: 12.5px; color: #0f172a; }
    .d-leg-right small { font-size: 11px; color: #64748b; }
    .empty-donut-msg { font-size: 12.5px; color: #64748b; }

    /* Histograms Grid */
    .histograms-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
    @media (max-width: 980px) { .histograms-grid-2 { grid-template-columns: 1fr; } }

    /* Vertical Basket Histogram */
    .v-hist-scroll { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; }
    .v-hist-wrap {
      display: grid; grid-template-columns: repeat(6, minmax(66px, 1fr)); gap: 10px;
      padding-top: 8px; align-items: end; min-width: 430px;
    }
    .v-hist-col { display: flex; flex-direction: column; align-items: center; gap: 5px; text-decoration: none; color: inherit; border-radius: 8px; padding: 4px 2px; transition: background 0.15s; }
    .clickable-bin:hover { background: #f8fafc; }
    .clickable-bin:hover .v-hist-lbl { color: #0050e5; }
    .v-hist-count { font-size: 12px; font-weight: 800; color: #0f172a; }
    .v-hist-bar-area {
      width: 100%; height: 150px; background: #f8fafc; border-radius: 8px 8px 4px 4px;
      display: flex; align-items: flex-end; justify-content: center; padding: 0 6px; box-sizing: border-box;
      border-bottom: 1px solid #cbd5e1;
    }
    .v-hist-bar {
      width: 100%; max-width: 42px; background: linear-gradient(180deg, #0050e5 0%, #3b82f6 100%);
      border-radius: 6px 6px 0 0; min-height: 3px; transition: height 0.3s ease;
    }
    .v-hist-lbl { font-size: 11.5px; font-weight: 700; color: #334155; text-align: center; white-space: nowrap; }
    .v-hist-rev { font-size: 10.5px; color: #64748b; }

    /* Day-of-Week Dual Histogram */
    .mini-legend { display: flex; gap: 12px; font-size: 12px; font-weight: 600; color: #475569; }
    .mini-legend span { display: inline-flex; align-items: center; gap: 5px; }
    .sw { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
    .sw.cur { background: #0050e5; }
    .sw.prev { background: #cbd5e1; }

    .dow-list { display: flex; flex-direction: column; gap: 8px; }
    .dow-row { display: grid; grid-template-columns: 40px 1fr 96px; align-items: center; gap: 10px; text-decoration: none; color: inherit; padding: 4px 6px; border-radius: 7px; }
    .dow-day { font-size: 12.5px; font-weight: 800; color: #334155; }
    .dow-bars { display: flex; flex-direction: column; gap: 4px; }
    .dow-track { height: 9px; background: #f1f5f9; border-radius: 999px; overflow: hidden; }
    .dow-track.small { height: 6px; }
    .dow-fill { height: 100%; border-radius: 999px; min-width: 2px; transition: width 0.3s ease; }
    .dow-fill.cur { background: #0050e5; }
    .dow-fill.prev { background: #94a3b8; }
    .dow-stats { text-align: right; display: flex; flex-direction: column; line-height: 1.2; }
    .dow-stats strong { font-size: 12px; color: #0f172a; }
    .dow-stats small { font-size: 11px; color: #64748b; }

    @media (max-width: 640px) {
      .panel-card { padding: 14px; }
      .stat-card { padding: 14px; }
      .stat-val { font-size: 20px; }
      .donut-layout { flex-direction: column; align-items: stretch; }
      .donut-svg { margin: 0 auto; }
      .donut-legend { min-width: 0; width: 100%; }
      .dow-row { grid-template-columns: 36px 1fr 82px; gap: 8px; }
    }
  `]
})
export class StoreStatisticsComponent {
  private static readonly PALETTE = ['#0050e5', '#10b981', '#f59e0b', '#6366f1', '#ec4899', '#14b8a6'];
  private static readonly CIRCUMFERENCE = 2 * Math.PI * 46;
  private static readonly BIN_BOUNDS: Array<{ min: number; max?: number }> = [
    { min: 0, max: 10 },
    { min: 10, max: 20 },
    { min: 20, max: 30 },
    { min: 30, max: 45 },
    { min: 45, max: 65 },
    { min: 65 }
  ];

  isLoading = true;
  currencySymbol = '';
  currencyCode = '';
  comparisonLabel = 'vs. Prev Period';
  currentFilter: StoreDateFilter | null = null;
  highlightHistogram = false;

  metrics = {
    totalOrders: 0,
    netRevenue: 0,
    prevNetRevenue: 0,
    revenueDeltaPct: 0,
    grossBilled: 0,
    meanAov: 0,
    prevMeanAov: 0,
    aovDelta: 0,
    medianP50: 0,
    p90Basket: 0,
    totalDiscounts: 0,
    couponDrivenSales: 0,
    couponOrdersCount: 0,
    couponRoi: 0,
    refundedAmount: 0,
    refundRatePct: 0,
    shippingCollected: 0,
    taxCollected: 0,
    peakWindow: 'No orders in range'
  };

  channelSlices: ShareSlice[] = [];
  fulfillmentSlices: ShareSlice[] = [];
  paymentSlices: ShareSlice[] = [];
  basketHistogram: Array<{ rangeLabel: string; orderCount: number; revenue: number }> = [];
  weekdayHistogram: Array<{
    day: string;
    fullDay: string;
    currentOrders: number;
    previousOrders: number;
    currentRevenue: number;
    previousRevenue: number;
  }> = [];

  private maxBasketCount = 1;
  private maxWeekdayOrders = 1;

  acctPeriod: 'day' | 'week' | 'month' | 'year' = 'month';
  accounting: any = null;
  showExpenseModal = false;
  showCashBankModal = false;
  showCatModal = false;
  expForm: any = { title: '', bcpExpenseCategoryId: null, amount: null, expenseType: 'OneTime', recurrenceInterval: 'Monthly', paidFrom: 'CashDrawer', notes: '' };
  cbForm: any = { transactionType: 'CashToBankDeposit', account: 'CashDrawer', amount: null, partyName: '', notes: '' };
  newCatName = '';
  newCatDesc = '';

  constructor(private api: ApiService, private toast: ToastService) {}

  onDateRangeChanged(filter: StoreDateFilter): void {
    this.currentFilter = filter;
    this.loadStatistics(filter.startDate, filter.endDate);
    this.loadAccounting();
  }

  setAccountingPeriod(p: 'day' | 'week' | 'month' | 'year'): void {
    this.acctPeriod = p;
    this.loadAccounting();
  }

  loadAccounting(): void {
    this.api.get<any>(`StoreAnalyticsApi/accounting/summary?period=${this.acctPeriod}`).subscribe({
      next: (res) => {
        if (res?.isSuccess) this.accounting = res.data;
      }
    });
  }

  saveExpense(): void {
    if (!this.expForm.title?.trim() || !this.expForm.amount || this.expForm.amount <= 0) {
      this.toast.warning('Enter expense title and positive amount.');
      return;
    }
    this.api.post<any>('StoreAnalyticsApi/accounting/expenses', this.expForm).subscribe({
      next: () => {
        this.showExpenseModal = false;
        this.expForm = { title: '', bcpExpenseCategoryId: null, amount: null, expenseType: 'OneTime', recurrenceInterval: 'Monthly', paidFrom: 'CashDrawer', notes: '' };
        this.toast.success('Expense recorded.');
        this.loadAccounting();
      },
      error: (err) => this.toast.error(err?.error?.message || 'Unable to save expense.')
    });
  }

  postRecurring(id: string): void {
    this.api.post<any>(`StoreAnalyticsApi/accounting/expenses/${id}/post-recurring`, {}).subscribe({
      next: () => {
        this.toast.success('Recurring expense posted.');
        this.loadAccounting();
      },
      error: (err) => this.toast.error(err?.error?.message || 'Unable to post recurring expense.')
    });
  }

  deleteExpense(id: string): void {
    this.api.delete<any>(`StoreAnalyticsApi/accounting/expenses/${id}`).subscribe({
      next: () => {
        this.toast.success('Expense removed.');
        this.loadAccounting();
      }
    });
  }

  saveCashBank(): void {
    if (!this.cbForm.amount || this.cbForm.amount <= 0) {
      this.toast.warning('Enter a positive amount.');
      return;
    }
    this.api.post<any>('StoreAnalyticsApi/accounting/cash-bank', this.cbForm).subscribe({
      next: () => {
        this.showCashBankModal = false;
        this.cbForm = { transactionType: 'CashToBankDeposit', account: 'CashDrawer', amount: null, partyName: '', notes: '' };
        this.toast.success('Cash/Bank entry recorded.');
        this.loadAccounting();
      },
      error: (err) => this.toast.error(err?.error?.message || 'Unable to record entry.')
    });
  }

  saveCategory(): void {
    if (!this.newCatName.trim()) {
      this.toast.warning('Category name is required.');
      return;
    }
    this.api.post<any>('StoreAnalyticsApi/accounting/expense-categories', { name: this.newCatName, description: this.newCatDesc }).subscribe({
      next: () => {
        this.showCatModal = false;
        this.newCatName = '';
        this.newCatDesc = '';
        this.toast.success('Expense category created.');
        this.loadAccounting();
      },
      error: (err) => this.toast.error(err?.error?.message || 'Unable to create category.')
    });
  }

  scrollToBasketHistogram(): void {
    const el = document.getElementById('basket-histogram-panel');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      this.highlightHistogram = true;
      setTimeout(() => (this.highlightHistogram = false), 1600);
    }
  }

  basketQueryParams(idx: number): any {
    const b = StoreStatisticsComponent.BIN_BOUNDS[idx] || { min: 0 };
    const qp: any = {
      tab: 'live',
      status: 'ValidCommercial',
      minTotal: b.min
    };
    if (b.max !== undefined) qp.maxTotal = b.max;
    if (this.currentFilter?.startDate) qp.startDate = this.currentFilter.startDate;
    if (this.currentFilter?.endDate) qp.endDate = this.currentFilter.endDate;
    return qp;
  }

  loadStatistics(startDate: string, endDate: string): void {
    this.isLoading = true;
    const qs = `startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`;
    this.api.get<any>(`StoreAnalyticsApi/statistics?${qs}`).subscribe({
      next: (res) => {
        if (res?.isSuccess && res.data) {
          const d = res.data;
          this.currencySymbol = d.currencySymbol || '';
          this.currencyCode = d.currencyCode || '';
          this.comparisonLabel = d.window?.comparisonLabel || 'vs. Previous';
          this.metrics = { ...this.metrics, ...(d.metrics || {}) };

          this.channelSlices = this.toDonutSlices(d.channelSplit || []);
          this.fulfillmentSlices = this.toDonutSlices(d.fulfillmentSplit || []);
          this.paymentSlices = this.toDonutSlices(d.paymentSplit || []);

          this.basketHistogram = d.basketHistogram || [];
          this.maxBasketCount = Math.max(1, ...this.basketHistogram.map(b => b.orderCount));

          this.weekdayHistogram = d.weekdayHistogram || [];
          this.maxWeekdayOrders = Math.max(
            1,
            ...this.weekdayHistogram.map(w => Math.max(w.currentOrders, w.previousOrders))
          );
        }
        this.isLoading = false;
      },
      error: () => {
        this.isLoading = false;
      }
    });
  }

  basketBarHeightPct(count: number): number {
    if (!count || count <= 0) return 2;
    return Math.max(6, Math.round((count / this.maxBasketCount) * 100));
  }

  weekdayWidthPct(orders: number): number {
    if (!orders || orders <= 0) return 0;
    return Math.max(4, Math.round((orders / this.maxWeekdayOrders) * 100));
  }

  private toDonutSlices(raw: any[]): ShareSlice[] {
    let cumulative = 0;
    const c = StoreStatisticsComponent.CIRCUMFERENCE;
    return raw.map((item, idx) => {
      const pct = Math.max(0, Math.min(100, Number(item.sharePct) || 0));
      const len = (pct / 100) * c;
      const slice: ShareSlice = {
        label: item.label,
        orders: Number(item.orders) || 0,
        revenue: Number(item.revenue) || 0,
        sharePct: pct,
        color: StoreStatisticsComponent.PALETTE[idx % StoreStatisticsComponent.PALETTE.length],
        dashArray: `${len.toFixed(2)} ${(c - len).toFixed(2)}`,
        dashOffset: -cumulative
      };
      cumulative += len;
      return slice;
    });
  }
}
