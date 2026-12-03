import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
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
  imports: [CommonModule, RouterModule, StoreAnalyticsHeaderComponent],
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

  constructor(private api: ApiService) {}

  onDateRangeChanged(filter: StoreDateFilter): void {
    this.currentFilter = filter;
    this.loadStatistics(filter.startDate, filter.endDate);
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
