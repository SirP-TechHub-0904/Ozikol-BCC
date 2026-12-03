import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { SignalRService } from '../../../core/services/signalr.service';
import { TermPipe } from '../../../core/pipes/term.pipe';
import { StoreAnalyticsHeaderComponent, StoreDateFilter } from './store-analytics-header.component';

interface OverviewChartPoint {
  label: string;
  shortLabel: string;
  currentRevenue: number;
  previousRevenue: number;
  currentOrders: number;
}

/**
 * Tab 1 of the 4-Page Store Analytics & Operations Suite (/store/console):
 * "Live Overview" — Date-filtered KPIs (default Start = Today, End = Today),
 * interactive SVG revenue comparison bar + line chart, real-time storefront visitor radar,
 * today's session conversion funnel, recent orders, and low-stock inventory alerts.
 */
@Component({
  selector: 'app-store-dashboard',
  standalone: true,
  imports: [CommonModule, RouterModule, TermPipe, StoreAnalyticsHeaderComponent],
  template: `
    <div class="store-analytics-page">
      <!-- Shared Canonical Header + Date Picker (Today -> Today default) + 4-Page Route Tabs -->
      <app-store-analytics-header
        activeTab="overview"
        title="Live Overview"
        subtitle="Real-time order queue, net revenue velocity, live storefront shoppers & active pages, and conversion funnel."
        icon="bolt"
        [comparisonLabel]="comparisonLabel"
        defaultPreset="today"
        (dateRangeChanged)="onDateRangeChanged($event)"
      ></app-store-analytics-header>

      <!-- First-Time Mode Choice Prompt (Landing Page vs Dedicated /store Page) -->
      <div *ngIf="!isLoading && !hasCompletedModeSetup" class="mode-setup-banner">
        <div class="mode-setup-head">
          <span class="material-symbols-outlined mode-icon">storefront</span>
          <div>
            <h3>Choose How Your Store Appears to Visitors</h3>
            <p>Select whether your Store replaces the homepage or runs as a dedicated page alongside your website pages. You can change this anytime in Store Settings.</p>
          </div>
        </div>
        <div class="mode-cards">
          <button type="button" class="mode-choice" [class.selected]="selectedMode === 'page'" (click)="selectedMode = 'page'">
            <span class="material-symbols-outlined">web</span>
            <strong>Dedicated Store Page (/store)</strong>
            <span>Keep your normal website homepage at / and add a Store link in navigation (just like Blog).</span>
          </button>
          <button type="button" class="mode-choice" [class.selected]="selectedMode === 'landing'" (click)="selectedMode = 'landing'">
            <span class="material-symbols-outlined">shopping_bag</span>
            <strong>Storefront as Default Landing Page (/)</strong>
            <span>Make the Storefront your main homepage while keeping About, Contact, and Blog pages accessible.</span>
          </button>
        </div>
        <div class="mode-setup-actions">
          <button type="button" class="btn-primary-blue" [disabled]="savingMode" (click)="saveInitialMode()">
            <span class="material-symbols-outlined">check_circle</span>
            <span>{{ savingMode ? 'Saving...' : 'Save Storefront Mode' }}</span>
          </button>
        </div>
      </div>

      <!-- Quick Operational Shortcut Bar -->
      <div class="quick-bar">
        <a routerLink="/store/console/orders" [queryParams]="{ tab: 'pos' }" class="quick-pill">
          <span class="material-symbols-outlined">point_of_sale</span> Open Counter POS
        </a>
        <a routerLink="/store/console/products/create" class="quick-pill">
          <span class="material-symbols-outlined">add_box</span> Add Product
        </a>
        <a routerLink="/store/console/coupons" class="quick-pill">
          <span class="material-symbols-outlined">confirmation_number</span> Coupons &amp; Discounts
        </a>
        <a routerLink="/store/console/customers" class="quick-pill">
          <span class="material-symbols-outlined">group</span> View {{ 'customers' | term }}
        </a>
        <a routerLink="/store/console/transactions" class="quick-pill">
          <span class="material-symbols-outlined">receipt_long</span> Financial Ledger
        </a>
        <a routerLink="/store/console/settings" class="quick-pill">
          <span class="material-symbols-outlined">tune</span> Mode: {{ storeOperatingMode === 'landing' ? 'Storefront Landing (/)' : 'Store Page (/store)' }}
        </a>
        <a *ngIf="temporarilyPaused" routerLink="/store/console/settings" class="paused-badge">
          <span class="material-symbols-outlined">pause_circle</span> Storefront Paused
        </a>
      </div>

      <!-- 5-Card Real-Time & Date-Filtered KPI Strip (All Clickable) -->
      <div class="kpi-grid-5">
        <!-- 1. Pending / Action Queue -> Filtered ActionQueue Orders -->
        <a
          routerLink="/store/console/orders"
          [queryParams]="{ tab: 'live', status: 'ActionQueue' }"
          class="kpi-card clickable"
          [class.urgent]="kpis.actionQueueCount > 0"
          title="Open live Action Queue orders"
        >
          <div class="kpi-top">
            <span class="kpi-label">Action Queue (Live)</span>
            <span class="kpi-icon bg-amber"><span class="material-symbols-outlined">pending_actions</span></span>
          </div>
          <div class="kpi-val">{{ kpis.actionQueueCount }}</div>
          <div class="kpi-sub">
            <span>{{ kpis.pendingCount }} Pending</span>
            <span class="dot">·</span>
            <span>{{ kpis.preparingCount }} Prep</span>
            <span class="dot">·</span>
            <span>{{ kpis.inTransitCount }} Out</span>
          </div>
        </a>

        <!-- 2. Total Commercial Orders in Range -> Filtered Orders -->
        <a
          routerLink="/store/console/orders"
          [queryParams]="{ tab: 'live', status: 'ValidCommercial', startDate: currentFilter?.startDate, endDate: currentFilter?.endDate }"
          class="kpi-card clickable"
          title="View completed and active orders in this date range"
        >
          <div class="kpi-top">
            <span class="kpi-label">Completed / Active Orders</span>
            <span class="kpi-icon bg-blue"><span class="material-symbols-outlined">shopping_bag</span></span>
          </div>
          <div class="kpi-val-row">
            <span class="kpi-val">{{ kpis.totalOrders }}</span>
            <span class="delta-pill" [class.pos]="kpis.ordersDeltaPct > 0" [class.neg]="kpis.ordersDeltaPct < 0">
              {{ kpis.ordersDeltaPct > 0 ? '+' : '' }}{{ kpis.ordersDeltaPct }}%
            </span>
          </div>
          <div class="kpi-sub">
            <span>{{ kpis.onlineOrders }} Online</span>
            <span class="dot">·</span>
            <span>{{ kpis.posOrders }} POS</span>
          </div>
        </a>

        <!-- 3. Net Revenue -> Filtered Revenue Orders -->
        <a
          routerLink="/store/console/orders"
          [queryParams]="{ tab: 'live', status: 'ValidCommercial', startDate: currentFilter?.startDate, endDate: currentFilter?.endDate }"
          class="kpi-card clickable"
          title="View commercial revenue orders in this date range"
        >
          <div class="kpi-top">
            <span class="kpi-label">Net Revenue</span>
            <span class="kpi-icon bg-green"><span class="material-symbols-outlined">payments</span></span>
          </div>
          <div class="kpi-val-row">
            <span class="kpi-val">{{ currencySymbol }}{{ kpis.netRevenue | number:'1.2-2' }}</span>
            <span class="delta-pill" [class.pos]="kpis.revenueDeltaPct > 0" [class.neg]="kpis.revenueDeltaPct < 0">
              {{ kpis.revenueDeltaPct > 0 ? '+' : '' }}{{ kpis.revenueDeltaPct }}%
            </span>
          </div>
          <div class="kpi-sub">
            <ng-container *ngIf="kpis.refundedAmount > 0; else revPrevTpl">
              Excl. {{ currencySymbol }}{{ kpis.refundedAmount | number:'1.2-2' }} refunded
            </ng-container>
            <ng-template #revPrevTpl>
              Prev: {{ currencySymbol }}{{ kpis.prevNetRevenue | number:'1.2-2' }}
            </ng-template>
          </div>
        </a>

        <!-- 4. Average Order Value (AOV) -> Statistical Analysis -->
        <a
          routerLink="/store/console/statistics"
          class="kpi-card clickable"
          title="Inspect basket distribution, median P50, and P90 in Statistical Analysis"
        >
          <div class="kpi-top">
            <span class="kpi-label">Avg. Order Value</span>
            <span class="kpi-icon bg-indigo"><span class="material-symbols-outlined">analytics</span></span>
          </div>
          <div class="kpi-val-row">
            <span class="kpi-val">{{ currencySymbol }}{{ kpis.aov | number:'1.2-2' }}</span>
            <span class="delta-pill" [class.pos]="kpis.aovDeltaPct > 0" [class.neg]="kpis.aovDeltaPct < 0">
              {{ kpis.aovDeltaPct > 0 ? '+' : '' }}{{ kpis.aovDeltaPct }}%
            </span>
          </div>
          <div class="kpi-sub">Prev AOV: {{ currencySymbol }}{{ kpis.prevAov | number:'1.2-2' }}</div>
        </a>

        <!-- 5. Live Storefront Shoppers -> Scrolls to Live Shoppers Radar -->
        <button
          type="button"
          (click)="scrollToLiveShoppers()"
          class="kpi-card clickable live-card btn-card-reset"
          title="Jump to Live Customers & Active Storefront Pages"
        >
          <div class="kpi-top">
            <span class="kpi-label">Live Shoppers Now</span>
            <span class="live-dot-wrap" [class.active]="livePresence.activeCount > 0">
              <span class="live-dot"></span>
              <span>LIVE</span>
            </span>
          </div>
          <div class="kpi-val">{{ livePresence.activeCount }}</div>
          <div class="kpi-sub">
            <span>{{ livePresence.inCartCount }} Cart</span>
            <span class="dot">·</span>
            <span>{{ livePresence.checkoutCount }} Checkout</span>
          </div>
        </button>
      </div>

      <!-- Row 2: Revenue Comparison Bar+Line Graph + Today's Session Conversion Funnel -->
      <div class="analytics-split-grid">
        <!-- Interactive SVG Bar + Previous Period Dashed Line Chart -->
        <div class="panel-card">
          <div class="panel-head">
            <div>
              <h3>
                <span class="material-symbols-outlined">monitoring</span>
                {{ isHourlyChart ? 'Hourly Net Revenue Velocity' : 'Daily Net Revenue Velocity' }}
              </h3>
              <p class="panel-sub">Comparing current range against previous period ({{ comparisonLabel }})</p>
            </div>
            <div class="chart-legend">
              <span class="leg-item"><span class="leg-swatch cur"></span> Current ({{ currencySymbol }}{{ kpis.netRevenue | number:'1.2-2' }})</span>
              <span class="leg-item"><span class="leg-swatch prev"></span> Previous ({{ currencySymbol }}{{ kpis.prevNetRevenue | number:'1.2-2' }})</span>
            </div>
          </div>

          <div class="svg-chart-container" *ngIf="chartSeries.length > 0">
            <div class="hovered-tooltip" *ngIf="hoveredBar">
              <strong>{{ hoveredBar.label }}</strong>
              <span>Current: {{ currencySymbol }}{{ hoveredBar.currentRevenue | number:'1.2-2' }} ({{ hoveredBar.currentOrders }} orders)</span>
              <span class="muted">Prev: {{ currencySymbol }}{{ hoveredBar.previousRevenue | number:'1.2-2' }}</span>
            </div>

            <svg viewBox="0 0 720 230" class="rev-svg" preserveAspectRatio="none">
              <!-- Horizontal grid lines -->
              <line x1="46" y1="24" x2="708" y2="24" stroke="#f1f5f9" stroke-width="1" />
              <line x1="46" y1="78" x2="708" y2="78" stroke="#f1f5f9" stroke-width="1" />
              <line x1="46" y1="132" x2="708" y2="132" stroke="#f1f5f9" stroke-width="1" />
              <line x1="46" y1="188" x2="708" y2="188" stroke="#cbd5e1" stroke-width="1.2" />

              <!-- Y-axis Labels -->
              <text x="40" y="28" text-anchor="end" class="axis-txt">{{ currencySymbol }}{{ chartMaxVal | number:'1.0-0' }}</text>
              <text x="40" y="82" text-anchor="end" class="axis-txt">{{ currencySymbol }}{{ (chartMaxVal * 0.66) | number:'1.0-0' }}</text>
              <text x="40" y="136" text-anchor="end" class="axis-txt">{{ currencySymbol }}{{ (chartMaxVal * 0.33) | number:'1.0-0' }}</text>
              <text x="40" y="192" text-anchor="end" class="axis-txt">{{ currencySymbol }}0</text>

              <!-- Current Period Bars -->
              <g *ngFor="let pt of chartGeometry">
                <rect
                  [attr.x]="pt.barX"
                  [attr.y]="pt.barY"
                  [attr.width]="pt.barW"
                  [attr.height]="pt.barH"
                  rx="4"
                  class="rev-bar"
                  (mouseenter)="hoveredBar = pt.raw"
                  (mouseleave)="hoveredBar = null"
                ></rect>
                <text
                  *ngIf="pt.showTick"
                  [attr.x]="pt.cx"
                  y="210"
                  text-anchor="middle"
                  class="axis-txt"
                >{{ pt.raw.shortLabel }}</text>
              </g>

              <!-- Previous Period Dashed Comparison Polyline -->
              <polyline
                *ngIf="prevLinePoints"
                [attr.points]="prevLinePoints"
                fill="none"
                stroke="#94a3b8"
                stroke-width="2"
                stroke-dasharray="5 4"
              ></polyline>
            </svg>

            <div *ngIf="!hasAnyChartActivity" class="chart-zero-note">
              No completed revenue recorded in this date window yet — incoming orders appear here automatically.
            </div>
          </div>
        </div>

        <!-- Date-Range Storefront Conversion Funnel -->
        <div class="panel-card">
          <div class="panel-head">
            <div>
              <h3>
                <span class="material-symbols-outlined">filter_alt</span>
                {{ isTodayPreset ? "Today's Conversion Funnel" : 'Conversion Funnel (' + rangeDisplayLabel + ')' }}
              </h3>
              <p class="panel-sub">Click any funnel stage to inspect visitors, locations, devices &amp; carts in {{ rangeDisplayLabel }}</p>
            </div>
            <span class="conv-rate-pill">{{ overallConversionPct }}% Conv.</span>
          </div>

          <!-- 4 Interactive Funnel Stage Buttons (All adjust with selected Date Range) -->
          <div class="funnel-cards-4">
            <button type="button" class="f-stage-box" (click)="openFunnelInspector('visits')" title="Inspect Store Visits in selected date range">
              <span class="f-stage-lbl">Store Visits</span>
              <div class="f-stage-val">
                <strong>{{ livePresence.funnel.todayVisits }}</strong>
              </div>
              <span class="f-stage-cta">Inspect visitors →</span>
            </button>

            <button type="button" class="f-stage-box" (click)="openFunnelInspector('cart')" title="Inspect visitors who added items to cart in selected date range">
              <span class="f-stage-lbl">Added to Cart</span>
              <div class="f-stage-val">
                <strong>{{ livePresence.funnel.todayAddedToCart }}</strong>
                <span class="f-stage-pct">({{ funnelPct(livePresence.funnel.todayAddedToCart, livePresence.funnel.todayVisits) }}%)</span>
              </div>
              <span class="f-stage-cta">View carts &amp; locations →</span>
            </button>

            <button type="button" class="f-stage-box" (click)="openFunnelInspector('checkout')" title="Inspect visitors who reached checkout in selected date range">
              <span class="f-stage-lbl">Reached Checkout</span>
              <div class="f-stage-val">
                <strong>{{ livePresence.funnel.todayReachedCheckout }}</strong>
                <span class="f-stage-pct">({{ funnelPct(livePresence.funnel.todayReachedCheckout, livePresence.funnel.todayVisits) }}%)</span>
              </div>
              <span class="f-stage-cta">View checkout sessions →</span>
            </button>

            <a
              routerLink="/store/console/orders"
              [queryParams]="{ tab: 'live', status: 'ValidCommercial', channel: 'Online', startDate: currentFilter?.startDate, endDate: currentFilter?.endDate }"
              class="f-stage-box completed"
              title="Open completed storefront orders in selected date range"
            >
              <span class="f-stage-lbl">Completed Orders</span>
              <div class="f-stage-val">
                <strong>{{ livePresence.funnel.todayCompletedOrders }}</strong>
                <span class="f-stage-pct">({{ overallConversionPct }}%)</span>
              </div>
              <span class="f-stage-cta">Open orders list →</span>
            </a>
          </div>

          <div class="funnel-stack">
            <button type="button" (click)="openFunnelInspector('visits')" class="funnel-step clickable-step btn-card-reset">
              <div class="f-meta">
                <span class="f-name"><span class="material-symbols-outlined">visibility</span> Store Visits</span>
                <strong>{{ livePresence.funnel.todayVisits }}</strong>
              </div>
              <div class="f-track"><div class="f-fill f-blue" [style.width.%]="100"></div></div>
            </button>

            <button type="button" (click)="openFunnelInspector('cart')" class="funnel-step clickable-step btn-card-reset">
              <div class="f-meta">
                <span class="f-name"><span class="material-symbols-outlined">add_shopping_cart</span> Added to Cart</span>
                <div>
                  <span class="f-pct">{{ funnelPct(livePresence.funnel.todayAddedToCart, livePresence.funnel.todayVisits) }}%</span>
                  <strong>{{ livePresence.funnel.todayAddedToCart }}</strong>
                </div>
              </div>
              <div class="f-track">
                <div class="f-fill f-indigo" [style.width.%]="funnelPct(livePresence.funnel.todayAddedToCart, livePresence.funnel.todayVisits)"></div>
              </div>
            </button>

            <button type="button" (click)="openFunnelInspector('checkout')" class="funnel-step clickable-step btn-card-reset">
              <div class="f-meta">
                <span class="f-name"><span class="material-symbols-outlined">shopping_cart_checkout</span> Reached Checkout</span>
                <div>
                  <span class="f-pct">{{ funnelPct(livePresence.funnel.todayReachedCheckout, livePresence.funnel.todayVisits) }}%</span>
                  <strong>{{ livePresence.funnel.todayReachedCheckout }}</strong>
                </div>
              </div>
              <div class="f-track">
                <div class="f-fill f-amber" [style.width.%]="funnelPct(livePresence.funnel.todayReachedCheckout, livePresence.funnel.todayVisits)"></div>
              </div>
            </button>

            <a routerLink="/store/console/orders" [queryParams]="{ tab: 'live', status: 'ValidCommercial', channel: 'Online', startDate: currentFilter?.startDate, endDate: currentFilter?.endDate }" class="funnel-step clickable-step">
              <div class="f-meta">
                <span class="f-name"><span class="material-symbols-outlined">task_alt</span> Completed Orders</span>
                <div>
                  <span class="f-pct">{{ overallConversionPct }}%</span>
                  <strong>{{ livePresence.funnel.todayCompletedOrders }}</strong>
                </div>
              </div>
              <div class="f-track">
                <div class="f-fill f-green" [style.width.%]="overallConversionPct"></div>
              </div>
            </a>
          </div>
        </div>
      </div>

      <!-- Row 3: Live Customers on Storefront & Active Pages + Low Stock Inventory -->
      <div class="analytics-split-grid">
        <!-- Live Storefront Visitors & Active Pages Radar -->
        <div class="panel-card" id="live-shoppers-panel" [class.flash-focus]="highlightLivePanel">
          <div class="panel-head">
            <div>
              <h3>
                <span class="material-symbols-outlined">sensors</span>
                Live {{ 'customers' | term }} &amp; Active Storefront Pages
              </h3>
              <p class="panel-sub">Real-time visitors with detected location, device, traffic source, active page &amp; cart</p>
            </div>
            <div class="panel-head-right">
              <div class="live-cart-total" *ngIf="livePresence.activeCartsValue > 0">
                Active Carts: <strong>{{ currencySymbol }}{{ livePresence.activeCartsValue | number:'1.2-2' }}</strong>
              </div>
              <button type="button" class="btn-link-inline" (click)="openFunnelInspector('visits')">
                Today's Visitor Log ({{ livePresence.todaySessions.length }})
              </button>
              <a routerLink="/store" target="_blank" class="panel-link">Open Storefront</a>
            </div>
          </div>

          <div *ngIf="livePresence.visitors.length === 0" class="empty-box">
            <span class="material-symbols-outlined">person_pin_circle</span>
            <p>0 live shoppers on the storefront right now.</p>
            <small>
              As soon as a visitor opens your store, their city/country, device, traffic source, and active page appear here live.
              <button *ngIf="livePresence.todaySessions.length > 0" type="button" class="btn-link-inline" (click)="openFunnelInspector('visits')">
                View {{ livePresence.todaySessions.length }} earlier {{ livePresence.todaySessions.length === 1 ? 'session' : 'sessions' }} today →
              </button>
            </small>
          </div>

          <div class="table-wrap" *ngIf="livePresence.visitors.length > 0">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Shopper &amp; Location</th>
                  <th>Device &amp; Source</th>
                  <th>Stage</th>
                  <th>Active Page</th>
                  <th class="text-right">Live Cart</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let v of livePresence.visitors">
                  <td>
                    <div class="visitor-cell">
                      <span class="v-dot"></span>
                      <div>
                        <strong>{{ v.visitorLabel }}</strong>
                        <div class="loc-sub">
                          <span class="material-symbols-outlined">location_on</span>
                          <span>{{ v.locationLabel || 'Online Visitor' }}</span>
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div class="dev-cell">
                      <span class="dev-line">
                        <span class="material-symbols-outlined">{{ v.deviceIcon || 'devices' }}</span>
                        {{ v.deviceSummary || v.deviceType || 'Web Browser' }}
                      </span>
                      <span class="src-tag">{{ v.trafficSource || 'Direct' }}</span>
                    </div>
                  </td>
                  <td>
                    <span class="stage-pill" [attr.data-stage]="v.stage">{{ formatStage(v.stage) }}</span>
                  </td>
                  <td>
                    <a [href]="v.currentPath || '/store'" target="_blank" class="page-cell page-link">
                      <span class="page-title">{{ v.pageTitle }}</span>
                      <code class="page-path">{{ v.currentPath }}</code>
                    </a>
                  </td>
                  <td class="text-right">
                    <div *ngIf="v.cartItemCount > 0" class="cart-cell-right">
                      <span class="cart-badge">
                        {{ v.cartItemCount }} {{ v.cartItemCount === 1 ? 'item' : 'items' }} · {{ currencySymbol }}{{ v.cartValue | number:'1.2-2' }}
                      </span>
                      <small *ngIf="v.cartSummary" class="cart-preview-txt">{{ v.cartSummary }}</small>
                    </div>
                    <span *ngIf="!v.cartItemCount" class="muted-sm">Empty</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Low Stock Inventory Alerts -->
        <div class="panel-card">
          <div class="panel-head">
            <h3><span class="material-symbols-outlined">warning_amber</span> Low Stock Inventory</h3>
            <a routerLink="/store/console/products" [queryParams]="{ stockFilter: 'low-stock' }" class="panel-link">View Low Stock</a>
          </div>

          <div *ngIf="lowStockProducts.length === 0" class="empty-box compact">
            <span class="material-symbols-outlined">verified</span>
            <p>All tracked inventory levels look healthy.</p>
          </div>

          <div class="low-stock-list" *ngIf="lowStockProducts.length > 0">
            <a
              class="stock-row"
              *ngFor="let p of lowStockProducts"
              [routerLink]="['/store/console/products/details', p.id]"
            >
              <div class="stock-info">
                <strong>{{ p.title }}</strong>
                <span class="stock-sub">{{ currencySymbol }}{{ p.price | number:'1.2-2' }} · Threshold: {{ p.lowStockThreshold }}</span>
              </div>
              <span class="stock-pill" [class.out]="p.stockQuantity <= 0">
                {{ p.stockQuantity <= 0 ? 'Out of Stock' : (p.stockQuantity + ' left') }}
              </span>
            </a>
          </div>
        </div>
      </div>

      <!-- Row 4: Live Recent Orders Table -->
      <div class="panel-card">
        <div class="panel-head">
          <div>
            <h3><span class="material-symbols-outlined">receipt_long</span> Recent Store &amp; POS Orders</h3>
            <p class="panel-sub">Latest orders across online storefront and walk-in Counter POS</p>
          </div>
          <a routerLink="/store/console/orders" class="panel-link">View All Orders</a>
        </div>

        <div *ngIf="recentOrders.length === 0" class="empty-box compact">
          <span class="material-symbols-outlined">receipt</span>
          <p>No store orders recorded yet.</p>
        </div>

        <div class="table-wrap" *ngIf="recentOrders.length > 0">
          <table class="data-table">
            <thead>
              <tr>
                <th style="width: 48px;">S/N</th>
                <th>Order #</th>
                <th>{{ 'customer' | term }}</th>
                <th>Channel / Fulfillment</th>
                <th class="text-right">Total</th>
                <th>Status</th>
                <th>Placed</th>
                <th class="text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let o of recentOrders; let i = index">
                <td class="muted-sm">{{ i + 1 }}</td>
                <td>
                  <a [routerLink]="['/store/console/orders/details', o.id]" class="order-link">
                    {{ o.orderNumber }}
                  </a>
                  <span *ngIf="o.couponCode" class="coupon-mini">{{ o.couponCode }}</span>
                </td>
                <td>
                  <a [routerLink]="['/store/console/customers']" [queryParams]="{ search: o.customerName }" class="cust-row-link">
                    <strong>{{ o.customerName }}</strong>
                  </a>
                </td>
                <td>
                  <a [routerLink]="['/store/console/orders']" [queryParams]="{ channel: o.orderChannel === 'CounterPOS' ? 'CounterPOS' : 'Online' }" class="chan-text chan-link">
                    {{ o.orderChannel === 'CounterPOS' ? 'Counter POS' : formatFulfillment(o.fulfillmentType) }}
                  </a>
                </td>
                <td class="text-right">
                  <strong>{{ currencySymbol }}{{ o.totalAmount | number:'1.2-2' }}</strong>
                  <div *ngIf="o.refundedAmount > 0" class="refund-sub">-{{ currencySymbol }}{{ o.refundedAmount | number:'1.2-2' }} refunded</div>
                </td>
                <td>
                  <a [routerLink]="['/store/console/orders']" [queryParams]="{ status: o.orderStatus }" class="status-badge status-link" [attr.data-status]="o.orderStatus">{{ o.orderStatus }}</a>
                </td>
                <td class="muted-sm">{{ o.createdAtUtc | date:'MMM d, HH:mm' }}</td>
                <td class="text-right">
                  <a [routerLink]="['/store/console/orders/details', o.id]" class="mini-view-btn">Details</a>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Today's Visitor & Funnel Session Inspector Modal (Locations, Devices, Sources & Carts) -->
      <div class="funnel-modal-backdrop" *ngIf="showFunnelModal" (click)="showFunnelModal = false">
        <div class="funnel-modal-card" (click)="$event.stopPropagation()">
          <div class="fm-head">
            <div>
              <h3>
                <span class="material-symbols-outlined">travel_explore</span>
                Visitor &amp; Funnel Session Inspector ({{ rangeDisplayLabel }})
              </h3>
              <p>Anonymous &amp; signed-in storefront sessions detected via edge geo-headers, timezone, browser telemetry, and cart activity.</p>
            </div>
            <button type="button" class="fm-close" (click)="showFunnelModal = false" aria-label="Close">
              <span class="material-symbols-outlined">close</span>
            </button>
          </div>

          <!-- Top Detected Locations & Device Summary Strip -->
          <div class="fm-insights-strip" *ngIf="livePresence.todaySessions.length > 0">
            <div class="fm-insight-pill" *ngFor="let loc of topDetectedLocations">
              <span class="material-symbols-outlined">location_on</span>
              <strong>{{ loc.label }}</strong>
              <span class="cnt">{{ loc.count }}</span>
            </div>
            <div class="fm-insight-pill dev">
              <span class="material-symbols-outlined">smartphone</span>
              <span>Mobile: <strong>{{ mobileSessionsCount }}</strong></span>
              <span>·</span>
              <span>Desktop: <strong>{{ desktopSessionsCount }}</strong></span>
            </div>
          </div>

          <!-- Stage Filter Tabs -->
          <div class="fm-tabs-bar">
            <div class="fm-tabs">
              <button type="button" class="fm-tab" [class.active]="funnelInspectorFilter === 'visits'" (click)="funnelInspectorFilter = 'visits'">
                Store Visits ({{ livePresence.todaySessions.length }})
              </button>
              <button type="button" class="fm-tab" [class.active]="funnelInspectorFilter === 'cart'" (click)="funnelInspectorFilter = 'cart'">
                Added to Cart ({{ cartSessionsCount }})
              </button>
              <button type="button" class="fm-tab" [class.active]="funnelInspectorFilter === 'checkout'" (click)="funnelInspectorFilter = 'checkout'">
                Reached Checkout ({{ checkoutSessionsCount }})
              </button>
              <button type="button" class="fm-tab" [class.active]="funnelInspectorFilter === 'abandoned'" (click)="funnelInspectorFilter = 'abandoned'">
                Unfinished Carts ({{ abandonedCartSessionsCount }})
              </button>
            </div>
            <a routerLink="/store/console/orders" [queryParams]="{ tab: 'live', status: 'ValidCommercial', channel: 'Online', startDate: currentFilter?.startDate, endDate: currentFilter?.endDate }" class="fm-orders-btn">
              <span class="material-symbols-outlined">receipt_long</span>
              Completed Orders ({{ livePresence.funnel.todayCompletedOrders }})
            </a>
          </div>

          <!-- Filtered Sessions Table -->
          <div class="fm-body">
            <div *ngIf="filteredFunnelSessions.length === 0" class="empty-box">
              <span class="material-symbols-outlined">person_search</span>
              <p>No storefront sessions recorded in this funnel stage today yet.</p>
              <small>Open your storefront in a browser or phone to see live location, device, referrer, and cart detection in action.</small>
            </div>

            <div class="table-wrap" *ngIf="filteredFunnelSessions.length > 0">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Visitor &amp; Status</th>
                    <th>Detected Location</th>
                    <th>Device &amp; Source</th>
                    <th>Pages Viewed</th>
                    <th class="text-right">Cart / Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngFor="let s of filteredFunnelSessions">
                    <td>
                      <div class="fm-vis">
                        <div class="fm-vis-top">
                          <strong>{{ s.visitorLabel }}</strong>
                          <span *ngIf="s.isLiveNow" class="live-chip">LIVE</span>
                          <span *ngIf="!s.isLiveNow" class="seen-chip">{{ s.lastSeenUtc | date:'HH:mm' }}</span>
                        </div>
                        <small class="muted-sm">{{ s.isAuthenticated ? 'Signed-in Account' : 'Unregistered Visitor' }}</small>
                      </div>
                    </td>
                    <td>
                      <div class="fm-loc">
                        <strong>{{ s.locationLabel || 'Online Visitor' }}</strong>
                        <small class="muted-sm">
                          <span *ngIf="s.maskedIp">{{ s.maskedIp }}</span>
                          <span *ngIf="s.maskedIp && s.timeZone"> · </span>
                          <span *ngIf="s.timeZone">{{ s.timeZone }}</span>
                        </small>
                      </div>
                    </td>
                    <td>
                      <div class="dev-cell">
                        <span class="dev-line">
                          <span class="material-symbols-outlined">{{ s.deviceIcon || 'devices' }}</span>
                          {{ s.deviceSummary || s.deviceType }}
                        </span>
                        <span class="src-tag">Source: {{ s.trafficSource || 'Direct' }}</span>
                      </div>
                    </td>
                    <td>
                      <a [href]="s.currentPath || '/store'" target="_blank" class="page-cell page-link">
                        <span class="page-title">{{ s.pageTitle }}</span>
                        <code class="page-path">{{ s.currentPath }}</code>
                      </a>
                      <div class="trail-txt" *ngIf="s.recentPages?.length > 1">
                        {{ s.pageViewsCount }} views: {{ s.recentPages.join(' → ') }}
                      </div>
                    </td>
                    <td class="text-right">
                      <div *ngIf="s.completedOrderNumber" class="outcome-ordered">
                        <a routerLink="/store/console/orders" [queryParams]="{ search: s.completedOrderNumber }" class="order-link">
                          Ordered: {{ s.completedOrderNumber }}
                        </a>
                      </div>
                      <div *ngIf="!s.completedOrderNumber && s.cartItemCount > 0" class="cart-cell-right">
                        <span class="cart-badge">
                          {{ s.cartItemCount }} {{ s.cartItemCount === 1 ? 'item' : 'items' }} · {{ currencySymbol }}{{ s.cartValue | number:'1.2-2' }}
                        </span>
                        <small *ngIf="s.cartSummary" class="cart-preview-txt">{{ s.cartSummary }}</small>
                      </div>
                      <span *ngIf="!s.completedOrderNumber && !s.cartItemCount" class="muted-sm">
                        {{ s.reachedCart ? 'Cleared cart' : 'Browsing only' }}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .store-analytics-page { display: flex; flex-direction: column; gap: 16px; width: 100%; padding: 0 4px 40px; box-sizing: border-box; }

    /* First-time Mode Setup Banner */
    .mode-setup-banner { background: #ffffff; border: 2px solid #0050e5; border-radius: 14px; padding: 20px; box-shadow: 0 6px 20px rgba(0,80,229,0.08); }
    .mode-setup-head { display: flex; gap: 14px; align-items: flex-start; margin-bottom: 16px; }
    .mode-icon { font-size: 28px; color: #0050e5; background: rgba(0,80,229,0.1); padding: 10px; border-radius: 10px; }
    .mode-setup-head h3 { margin: 0 0 4px; font-size: 16px; font-weight: 700; color: #0f172a; }
    .mode-setup-head p { margin: 0; font-size: 13px; color: #475569; }
    .mode-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 14px; margin-bottom: 16px; }
    .mode-choice { text-align: left; background: #f8fafc; border: 2px solid #e2e8f0; border-radius: 12px; padding: 16px; cursor: pointer; display: flex; flex-direction: column; gap: 6px; transition: all 0.15s; }
    .mode-choice.selected { border-color: #0050e5; background: rgba(0,80,229,0.05); }
    .mode-choice .material-symbols-outlined { color: #0050e5; font-size: 24px; }
    .mode-choice strong { font-size: 14px; color: #0f172a; }
    .mode-choice span { font-size: 12px; color: #64748b; line-height: 1.4; }
    .mode-setup-actions { display: flex; justify-content: flex-end; }
    .btn-primary-blue { display: inline-flex; align-items: center; gap: 8px; background: #0050e5; color: #fff; border: none; border-radius: 8px; padding: 10px 18px; font-weight: 600; font-size: 13px; cursor: pointer; }

    /* Quick Bar */
    .quick-bar { display: flex; gap: 8px; overflow-x: auto; white-space: nowrap; -webkit-overflow-scrolling: touch; scrollbar-width: none; padding-bottom: 2px; }
    .quick-bar::-webkit-scrollbar { display: none; }
    .quick-pill {
      display: inline-flex; align-items: center; gap: 6px; padding: 7px 13px;
      background: #ffffff; border: 1px solid #cbd5e1; border-radius: 999px;
      text-decoration: none; color: #0f172a; font-size: 12.5px; font-weight: 600; flex-shrink: 0; transition: all 0.15s;
    }
    .quick-pill:hover { border-color: #0050e5; color: #0050e5; }
    .quick-pill .material-symbols-outlined { font-size: 16px; color: #0050e5; }
    .paused-badge {
      display: inline-flex; align-items: center; gap: 5px; padding: 6px 12px; border-radius: 999px;
      background: #fee2e2; color: #b91c1c; font-size: 12px; font-weight: 700; flex-shrink: 0;
    }
    .paused-badge .material-symbols-outlined { font-size: 16px; }

    /* 5-Card KPI Grid */
    .kpi-grid-5 {
      display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 14px;
    }
    @media (max-width: 1280px) { .kpi-grid-5 { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
    @media (max-width: 768px) { .kpi-grid-5 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 480px) { .kpi-grid-5 { grid-template-columns: 1fr; } }

    .kpi-card {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 13px; padding: 16px;
      display: flex; flex-direction: column; gap: 8px; text-decoration: none; color: inherit; transition: all 0.15s;
    }
    .btn-card-reset { text-align: left; font-family: inherit; cursor: pointer; width: 100%; }
    .kpi-card.clickable { cursor: pointer; }
    .kpi-card.clickable:hover { border-color: #0050e5; transform: translateY(-2px); box-shadow: 0 6px 16px rgba(0,80,229,0.08); }
    .funnel-step.clickable-step { text-decoration: none; color: inherit; padding: 6px 8px; margin: -6px -8px; border-radius: 8px; transition: background 0.15s; background: transparent; border: none; }
    .funnel-step.clickable-step:hover { background: #f8fafc; }
    .panel-head-right { display: inline-flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .panel-card.flash-focus { border-color: #0050e5; box-shadow: 0 0 0 3px rgba(0,80,229,0.18); transition: box-shadow 0.25s ease; }
    .page-link { text-decoration: none; }
    .page-link:hover .page-title { color: #0050e5; text-decoration: underline; }
    .cust-row-link, .chan-link, .status-link { text-decoration: none; color: inherit; }
    .cust-row-link:hover strong, .chan-link:hover { color: #0050e5; text-decoration: underline; }
    .mini-view-btn { display: inline-block; padding: 4px 10px; border-radius: 6px; border: 1px solid #cbd5e1; background: #fff; color: #0f172a; font-size: 11.5px; font-weight: 700; text-decoration: none; }
    .mini-view-btn:hover { border-color: #0050e5; color: #0050e5; }
    .kpi-card.urgent { border-color: #f59e0b; background: linear-gradient(180deg, #fffbeb 0%, #ffffff 65%); }
    .kpi-card.live-card { border-color: #bae6fd; background: linear-gradient(180deg, #f0f9ff 0%, #ffffff 70%); }
    .kpi-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .kpi-label { font-size: 12px; font-weight: 700; color: #64748b; }
    .kpi-icon { width: 34px; height: 34px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; }
    .kpi-icon .material-symbols-outlined { font-size: 19px; }
    .bg-blue { background: rgba(0,80,229,0.1); color: #0050e5; }
    .bg-green { background: #dcfce7; color: #15803d; }
    .bg-amber { background: #fef3c7; color: #b45309; }
    .bg-indigo { background: #e0e7ff; color: #4338ca; }

    .kpi-val-row { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
    .kpi-val { font-size: 23px; font-weight: 800; color: #0f172a; line-height: 1.1; }
    .kpi-sub { font-size: 12px; color: #64748b; display: flex; align-items: center; gap: 5px; flex-wrap: wrap; }
    .dot { color: #cbd5e1; }

    .delta-pill {
      font-size: 11px; font-weight: 800; padding: 2px 7px; border-radius: 999px;
      background: #f1f5f9; color: #475569;
    }
    .delta-pill.pos { background: #dcfce7; color: #15803d; }
    .delta-pill.neg { background: #fee2e2; color: #b91c1c; }

    .live-dot-wrap {
      display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: 999px;
      font-size: 10.5px; font-weight: 800; background: #f1f5f9; color: #64748b;
    }
    .live-dot-wrap.active { background: #dcfce7; color: #15803d; }
    .live-dot { width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
    .live-dot-wrap.active .live-dot { animation: livePulse 1.5s infinite; }
    @keyframes livePulse {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.4; transform: scale(1.25); }
    }

    /* Split Grids & Panels */
    .analytics-split-grid { display: grid; grid-template-columns: 1.85fr 1fr; gap: 16px; }
    @media (max-width: 1024px) { .analytics-split-grid { grid-template-columns: 1fr; } }

    .panel-card {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px;
      display: flex; flex-direction: column; gap: 14px; min-width: 0;
    }
    .panel-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
    .panel-head h3 { margin: 0; font-size: 15px; font-weight: 800; color: #0f172a; display: flex; align-items: center; gap: 7px; }
    .panel-head h3 .material-symbols-outlined { font-size: 20px; color: #0050e5; }
    .panel-sub { margin: 3px 0 0; font-size: 12px; color: #64748b; }
    .panel-link { font-size: 12.5px; font-weight: 700; color: #0050e5; text-decoration: none; white-space: nowrap; }

    /* SVG Bar + Line Chart */
    .chart-legend { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; font-size: 12px; font-weight: 600; color: #475569; }
    .leg-item { display: inline-flex; align-items: center; gap: 6px; }
    .leg-swatch { width: 12px; height: 12px; border-radius: 3px; display: inline-block; }
    .leg-swatch.cur { background: #0050e5; }
    .leg-swatch.prev { border: 2px dashed #94a3b8; background: transparent; box-sizing: border-box; }

    .svg-chart-container { position: relative; width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; }
    .rev-svg { width: 100%; min-width: 520px; height: 225px; display: block; overflow: visible; }
    .axis-txt { font-size: 10.5px; fill: #64748b; font-weight: 600; }
    .rev-bar { fill: #0050e5; opacity: 0.88; cursor: pointer; transition: opacity 0.15s; }
    .rev-bar:hover { opacity: 1; fill: #003ebd; }
    .hovered-tooltip {
      display: inline-flex; align-items: center; gap: 10px; flex-wrap: wrap;
      background: #0f172a; color: #ffffff; font-size: 12px; padding: 6px 12px; border-radius: 8px;
      margin-bottom: 6px;
    }
    .hovered-tooltip .muted { color: #cbd5e1; }
    .chart-zero-note { text-align: center; font-size: 12px; color: #64748b; padding-top: 4px; }

    /* Funnel Cards & Bars */
    .funnel-cards-4 {
      display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px;
    }
    @media (max-width: 480px) { .funnel-cards-4 { grid-template-columns: 1fr; } }
    .f-stage-box {
      text-align: left; font-family: inherit; background: #f8fafc; border: 1px solid #e2e8f0;
      border-radius: 10px; padding: 11px 12px; display: flex; flex-direction: column; gap: 3px;
      cursor: pointer; text-decoration: none; color: inherit; transition: all 0.15s;
    }
    .f-stage-box:hover { border-color: #0050e5; background: rgba(0,80,229,0.04); transform: translateY(-1px); }
    .f-stage-box.completed { background: #f0fdf4; border-color: #bbf7d0; }
    .f-stage-box.completed:hover { border-color: #16a34a; }
    .f-stage-lbl { font-size: 11.5px; font-weight: 700; color: #64748b; }
    .f-stage-box.completed .f-stage-lbl { color: #15803d; }
    .f-stage-val { display: flex; align-items: baseline; gap: 6px; font-size: 18px; color: #0f172a; }
    .f-stage-box.completed .f-stage-val strong { color: #15803d; }
    .f-stage-pct { font-size: 12.5px; font-weight: 700; color: #0050e5; }
    .f-stage-box.completed .f-stage-pct { color: #16a34a; }
    .f-stage-cta { font-size: 11px; font-weight: 600; color: #0050e5; margin-top: 2px; }
    .f-stage-box.completed .f-stage-cta { color: #15803d; }

    .btn-link-inline {
      background: none; border: none; padding: 0; color: #0050e5; font-size: 12.5px;
      font-weight: 700; cursor: pointer; font-family: inherit; text-decoration: none;
    }
    .btn-link-inline:hover { text-decoration: underline; }

    .loc-sub { display: inline-flex; align-items: center; gap: 3px; font-size: 11.5px; color: #64748b; margin-top: 1px; }
    .loc-sub .material-symbols-outlined { font-size: 13px; color: #0050e5; }
    .dev-cell { display: flex; flex-direction: column; gap: 3px; }
    .dev-line { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 600; color: #334155; }
    .dev-line .material-symbols-outlined { font-size: 15px; color: #64748b; }
    .src-tag { font-size: 11px; color: #64748b; background: #f1f5f9; padding: 1px 6px; border-radius: 4px; width: fit-content; }
    .cart-cell-right { display: flex; flex-direction: column; align-items: flex-end; gap: 3px; }
    .cart-preview-txt { font-size: 11px; color: #475569; max-width: 210px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .trail-txt { font-size: 11px; color: #64748b; margin-top: 3px; }

    /* Funnel Session Inspector Modal */
    .funnel-modal-backdrop {
      position: fixed; inset: 0; background: rgba(15, 23, 42, 0.55); z-index: 2200;
      display: flex; align-items: center; justify-content: center; padding: 16px; box-sizing: border-box;
    }
    .funnel-modal-card {
      background: #ffffff; border-radius: 16px; border: 1px solid #e2e8f0;
      width: 100%; max-width: 1040px; max-height: 88vh; display: flex; flex-direction: column;
      box-shadow: 0 20px 50px rgba(15, 23, 42, 0.25); overflow: hidden;
    }
    .fm-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
      padding: 18px 22px; border-bottom: 1px solid #f1f5f9;
    }
    .fm-head h3 { margin: 0; font-size: 17px; font-weight: 800; color: #0f172a; display: flex; align-items: center; gap: 8px; }
    .fm-head h3 .material-symbols-outlined { color: #0050e5; }
    .fm-head p { margin: 4px 0 0; font-size: 12.5px; color: #64748b; }
    .fm-close { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; width: 34px; height: 34px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; color: #475569; }
    .fm-close:hover { color: #0f172a; border-color: #cbd5e1; }

    .fm-insights-strip {
      display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
      padding: 10px 22px; background: #f8fafc; border-bottom: 1px solid #f1f5f9;
    }
    .fm-insight-pill {
      display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px;
      background: #ffffff; border: 1px solid #e2e8f0; font-size: 12px; color: #334155;
    }
    .fm-insight-pill .material-symbols-outlined { font-size: 15px; color: #0050e5; }
    .fm-insight-pill .cnt { background: rgba(0,80,229,0.1); color: #0050e5; font-weight: 800; padding: 1px 6px; border-radius: 999px; font-size: 11px; }

    .fm-tabs-bar {
      display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap;
      padding: 12px 22px; border-bottom: 1px solid #e2e8f0;
    }
    .fm-tabs { display: flex; gap: 6px; overflow-x: auto; white-space: nowrap; -webkit-overflow-scrolling: touch; }
    .fm-tab {
      padding: 7px 13px; border-radius: 8px; border: 1px solid #cbd5e1; background: #ffffff;
      font-size: 12.5px; font-weight: 700; color: #475569; cursor: pointer; flex-shrink: 0;
    }
    .fm-tab.active { background: #0050e5; border-color: #0050e5; color: #ffffff; }
    .fm-orders-btn {
      display: inline-flex; align-items: center; gap: 6px; padding: 7px 13px; border-radius: 8px;
      background: #dcfce7; color: #166534; font-size: 12.5px; font-weight: 800; text-decoration: none; white-space: nowrap;
    }
    .fm-orders-btn .material-symbols-outlined { font-size: 16px; }

    .fm-body { padding: 16px 22px 22px; overflow-y: auto; flex: 1; }
    .fm-vis, .fm-loc { display: flex; flex-direction: column; gap: 2px; }
    .fm-vis-top { display: inline-flex; align-items: center; gap: 6px; }
    .live-chip { background: #dcfce7; color: #15803d; font-size: 10px; font-weight: 800; padding: 2px 6px; border-radius: 999px; }
    .seen-chip { background: #f1f5f9; color: #64748b; font-size: 10.5px; font-weight: 700; padding: 2px 6px; border-radius: 999px; }

    /* Funnel */
    .conv-rate-pill {
      background: rgba(0,80,229,0.08); color: #0050e5; font-size: 12px; font-weight: 800;
      padding: 4px 10px; border-radius: 999px; white-space: nowrap;
    }
    .funnel-stack { display: flex; flex-direction: column; gap: 14px; margin-top: 4px; }
    .funnel-step { display: flex; flex-direction: column; gap: 6px; }
    .f-meta { display: flex; justify-content: space-between; align-items: center; font-size: 13px; color: #0f172a; }
    .f-name { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; color: #334155; }
    .f-name .material-symbols-outlined { font-size: 17px; color: #64748b; }
    .f-pct { font-size: 11.5px; font-weight: 700; color: #64748b; margin-right: 8px; }
    .f-track { height: 10px; background: #f1f5f9; border-radius: 999px; overflow: hidden; }
    .f-fill { height: 100%; border-radius: 999px; min-width: 4px; transition: width 0.3s ease; }
    .f-blue { background: #0050e5; }
    .f-indigo { background: #4f46e5; }
    .f-amber { background: #f59e0b; }
    .f-green { background: #16a34a; }

    /* Live Visitors & Tables */
    .live-cart-total {
      background: #dcfce7; color: #166534; font-size: 12px; font-weight: 700;
      padding: 5px 11px; border-radius: 999px;
    }
    .empty-box {
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      text-align: center; padding: 26px 14px; color: #64748b; gap: 6px; background: #f8fafc; border-radius: 10px;
    }
    .empty-box.compact { padding: 18px 12px; }
    .empty-box .material-symbols-outlined { font-size: 28px; color: #94a3b8; }
    .empty-box p { margin: 0; font-size: 13px; font-weight: 700; color: #334155; }
    .empty-box small { font-size: 12px; color: #64748b; max-width: 420px; }

    .table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; width: 100%; }
    .data-table { width: 100%; border-collapse: collapse; font-size: 13px; min-width: 540px; }
    .data-table th {
      text-align: left; padding: 9px 10px; color: #64748b; font-size: 11px; font-weight: 800;
      text-transform: uppercase; letter-spacing: 0.04em; border-bottom: 1px solid #e2e8f0; white-space: nowrap;
    }
    .data-table td { padding: 10px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
    .text-right { text-align: right !important; }
    .muted-sm { font-size: 12px; color: #64748b; }

    .visitor-cell { display: inline-flex; align-items: center; gap: 7px; }
    .v-dot { width: 8px; height: 8px; border-radius: 50%; background: #16a34a; flex-shrink: 0; }
    .stage-pill {
      display: inline-block; padding: 3px 8px; border-radius: 999px; font-size: 11px; font-weight: 700;
      background: #f1f5f9; color: #334155; white-space: nowrap;
    }
    .stage-pill[data-stage="ViewingProduct"] { background: #e0e7ff; color: #3730a3; }
    .stage-pill[data-stage="InCart"] { background: #fef3c7; color: #b45309; }
    .stage-pill[data-stage="Checkout"] { background: #dcfce7; color: #15803d; }

    .page-cell { display: flex; flex-direction: column; gap: 2px; }
    .page-title { font-weight: 600; color: #0f172a; font-size: 12.5px; }
    .page-path { font-size: 11px; color: #64748b; background: #f8fafc; padding: 1px 5px; border-radius: 4px; width: fit-content; }
    .cart-badge {
      display: inline-block; padding: 3px 8px; border-radius: 6px;
      background: rgba(0,80,229,0.08); color: #0050e5; font-size: 11.5px; font-weight: 700; white-space: nowrap;
    }

    /* Low stock */
    .low-stock-list { display: flex; flex-direction: column; gap: 8px; }
    .stock-row {
      display: flex; justify-content: space-between; align-items: center; gap: 10px;
      padding: 10px 12px; border: 1px solid #f1f5f9; border-radius: 9px; text-decoration: none; color: inherit; transition: border-color 0.15s;
    }
    .stock-row:hover { border-color: #0050e5; }
    .stock-info { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
    .stock-info strong { font-size: 13px; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .stock-sub { font-size: 11.5px; color: #64748b; }
    .stock-pill {
      font-size: 11px; font-weight: 800; padding: 3px 9px; border-radius: 999px;
      background: #fef3c7; color: #b45309; white-space: nowrap; flex-shrink: 0;
    }
    .stock-pill.out { background: #fee2e2; color: #dc2626; }

    /* Orders Table */
    .order-link { color: #0050e5; font-weight: 800; text-decoration: none; }
    .order-link:hover { text-decoration: underline; }
    .coupon-mini {
      margin-left: 6px; padding: 2px 6px; border-radius: 4px; background: #f0fdf4;
      border: 1px solid #bbf7d0; color: #15803d; font-size: 10.5px; font-weight: 700;
    }
    .chan-text { font-size: 12.5px; color: #334155; font-weight: 600; }
    .refund-sub { font-size: 11px; color: #dc2626; font-weight: 600; }
    .status-badge {
      padding: 3px 8px; border-radius: 6px; font-size: 11px; font-weight: 800;
      background: #e0e7ff; color: #3730a3; white-space: nowrap;
    }
    .status-badge[data-status="Pending"] { background: #fef3c7; color: #b45309; }
    .status-badge[data-status="Processing"] { background: #dbeafe; color: #1d4ed8; }
    .status-badge[data-status="Delivered"], .status-badge[data-status="Completed"] { background: #dcfce7; color: #166534; }
    .status-badge[data-status="Cancelled"], .status-badge[data-status="Refunded"] { background: #fee2e2; color: #991b1b; }

    @media (max-width: 640px) {
      .panel-card { padding: 14px; }
      .kpi-card { padding: 14px; }
      .kpi-val { font-size: 20px; }
      .mode-setup-banner { padding: 14px; }
      .mode-setup-actions .btn-primary-blue { width: 100%; justify-content: center; }
      .funnel-modal-backdrop { padding: 8px; }
      .funnel-modal-card { max-height: 92vh; border-radius: 13px; }
      .fm-head { padding: 14px; }
      .fm-head h3 { font-size: 15px; }
      .fm-insights-strip, .fm-tabs-bar { padding: 10px 14px; }
      .fm-orders-btn { width: 100%; justify-content: center; }
      .fm-body { padding: 12px 14px 16px; }
    }
  `]
})
export class StoreDashboardComponent implements OnInit, OnDestroy {
  isLoading = true;
  savingMode = false;
  currencySymbol = '';
  currencyCode = '';
  comparisonLabel = 'vs. Yesterday';
  isHourlyChart = true;

  hasCompletedModeSetup = true;
  storeOperatingMode = 'page';
  temporarilyPaused = false;
  selectedMode: 'page' | 'landing' = 'page';

  currentFilter: StoreDateFilter | null = null;

  kpis = {
    actionQueueCount: 0,
    pendingCount: 0,
    preparingCount: 0,
    inTransitCount: 0,
    totalOrders: 0,
    prevTotalOrders: 0,
    ordersDeltaPct: 0,
    onlineOrders: 0,
    posOrders: 0,
    netRevenue: 0,
    prevNetRevenue: 0,
    revenueDeltaPct: 0,
    refundedAmount: 0,
    discountAmount: 0,
    aov: 0,
    prevAov: 0,
    aovDeltaPct: 0
  };

  chartSeries: OverviewChartPoint[] = [];
  chartGeometry: Array<{
    barX: number;
    barY: number;
    barW: number;
    barH: number;
    cx: number;
    showTick: boolean;
    raw: OverviewChartPoint;
  }> = [];
  prevLinePoints = '';
  chartMaxVal = 10;
  hasAnyChartActivity = false;
  hoveredBar: OverviewChartPoint | null = null;

  livePresence: {
    activeCount: number;
    browsingCount: number;
    inCartCount: number;
    checkoutCount: number;
    activeCartsValue: number;
    visitors: any[];
    todaySessions: any[];
    funnel: {
      todayVisits: number;
      todayAddedToCart: number;
      todayReachedCheckout: number;
      todayCompletedOrders: number;
    };
  } = {
    activeCount: 0,
    browsingCount: 0,
    inCartCount: 0,
    checkoutCount: 0,
    activeCartsValue: 0,
    visitors: [],
    todaySessions: [],
    funnel: {
      todayVisits: 0,
      todayAddedToCart: 0,
      todayReachedCheckout: 0,
      todayCompletedOrders: 0
    }
  };

  lowStockProducts: any[] = [];
  recentOrders: any[] = [];
  highlightLivePanel = false;
  showFunnelModal = false;
  funnelInspectorFilter: 'visits' | 'cart' | 'checkout' | 'abandoned' = 'visits';

  private subs = new Subscription();

  get isTodayPreset(): boolean {
    return !this.currentFilter || this.currentFilter.preset === 'today';
  }

  get rangeDisplayLabel(): string {
    if (!this.currentFilter || this.currentFilter.preset === 'today') return 'Today';
    if (this.currentFilter.preset === '7d') return 'Last 7 Days';
    if (this.currentFilter.preset === '30d') return 'Last 30 Days';
    if (this.currentFilter.preset === '90d') return 'Last 90 Days';
    return `${this.currentFilter.startDate} – ${this.currentFilter.endDate}`;
  }

  openFunnelInspector(stage: 'visits' | 'cart' | 'checkout' | 'abandoned'): void {
    this.funnelInspectorFilter = stage;
    this.showFunnelModal = true;
  }

  get cartSessionsCount(): number {
    return this.livePresence.todaySessions.filter(s => s.reachedCart || s.cartItemCount > 0).length;
  }

  get checkoutSessionsCount(): number {
    return this.livePresence.todaySessions.filter(s => s.reachedCheckout || s.stage === 'Checkout').length;
  }

  get abandonedCartSessionsCount(): number {
    return this.livePresence.todaySessions.filter(s => (s.reachedCart || s.reachedCheckout) && !s.completedOrderNumber).length;
  }

  get filteredFunnelSessions(): any[] {
    const all = this.livePresence.todaySessions || [];
    switch (this.funnelInspectorFilter) {
      case 'cart':
        return all.filter(s => s.reachedCart || s.cartItemCount > 0);
      case 'checkout':
        return all.filter(s => s.reachedCheckout || s.stage === 'Checkout');
      case 'abandoned':
        return all.filter(s => (s.reachedCart || s.reachedCheckout) && !s.completedOrderNumber);
      default:
        return all;
    }
  }

  get topDetectedLocations(): Array<{ label: string; count: number }> {
    const counts = new Map<string, number>();
    for (const s of this.livePresence.todaySessions || []) {
      const lbl = s.locationLabel || 'Online Visitor';
      counts.set(lbl, (counts.get(lbl) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);
  }

  get mobileSessionsCount(): number {
    return (this.livePresence.todaySessions || []).filter(s => s.deviceType === 'Mobile' || s.deviceType === 'Tablet').length;
  }

  get desktopSessionsCount(): number {
    return (this.livePresence.todaySessions || []).filter(s => s.deviceType !== 'Mobile' && s.deviceType !== 'Tablet').length;
  }

  scrollToLiveShoppers(): void {
    const el = document.getElementById('live-shoppers-panel');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      this.highlightLivePanel = true;
      setTimeout(() => (this.highlightLivePanel = false), 1600);
    }
  }

  constructor(
    private api: ApiService,
    private toast: ToastService,
    private signalR: SignalRService
  ) {}

  ngOnInit(): void {
    // Subscribe to real-time Storefront visitor presence updates
    this.subs.add(
      this.signalR.storePresence$.subscribe((payload: any) => {
        if (!payload) return;
        const visitors = Array.isArray(payload.activeVisitors) ? payload.activeVisitors : [];
        const isViewingSingleToday = this.isTodayPreset;
        const todaySessions = isViewingSingleToday && Array.isArray(payload.todaySessions)
          ? payload.todaySessions
          : this.livePresence.todaySessions;

        this.livePresence = {
          ...this.livePresence,
          activeCount: visitors.length,
          browsingCount: visitors.filter((v: any) => v.stage === 'Browsing' || v.stage === 'ViewingProduct').length,
          inCartCount: visitors.filter((v: any) => v.stage === 'InCart').length,
          checkoutCount: visitors.filter((v: any) => v.stage === 'Checkout').length,
          activeCartsValue: visitors.reduce((sum: number, v: any) => sum + (Number(v.cartValue) || 0), 0),
          visitors,
          todaySessions,
          funnel: isViewingSingleToday
            ? {
                todayVisits: Math.max(Number(payload.todayVisits) || 0, this.livePresence.funnel.todayCompletedOrders),
                todayAddedToCart: Math.max(Number(payload.todayAddedToCart) || 0, this.livePresence.funnel.todayCompletedOrders),
                todayReachedCheckout: Math.max(Number(payload.todayReachedCheckout) || 0, this.livePresence.funnel.todayCompletedOrders),
                todayCompletedOrders: this.livePresence.funnel.todayCompletedOrders
              }
            : this.livePresence.funnel
        };
      })
    );

    // Automatically refresh KPIs and Recent Orders when a live order arrives
    this.subs.add(
      this.signalR.storeNewOrder$.subscribe(() => {
        if (this.currentFilter) {
          this.loadOverview(this.currentFilter.startDate, this.currentFilter.endDate);
        }
      })
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  onDateRangeChanged(filter: StoreDateFilter): void {
    this.currentFilter = filter;
    this.loadOverview(filter.startDate, filter.endDate);
  }

  loadOverview(startDate: string, endDate: string): void {
    this.isLoading = true;
    const qs = `startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`;
    this.api.get<any>(`StoreAnalyticsApi/live-overview?${qs}`).subscribe({
      next: (res) => {
        if (res?.isSuccess && res.data) {
          const d = res.data;
          this.currencySymbol = d.currencySymbol || '';
          this.currencyCode = d.currencyCode || '';
          this.comparisonLabel = d.window?.comparisonLabel || 'vs. Previous';
          this.isHourlyChart = !!d.window?.isHourly;

          if (d.mode) {
            this.hasCompletedModeSetup = !!d.mode.hasCompletedModeSetup;
            this.storeOperatingMode = d.mode.storeOperatingMode || 'page';
            this.temporarilyPaused = !!d.mode.temporarilyPaused;
            this.selectedMode = this.storeOperatingMode === 'landing' ? 'landing' : 'page';
          }

          this.kpis = { ...this.kpis, ...(d.kpis || {}) };
          this.chartSeries = d.chartSeries || [];
          this.buildChartGeometry();

          if (d.livePresence) {
            this.livePresence = {
              ...this.livePresence,
              ...d.livePresence,
              visitors: d.livePresence.visitors || [],
              todaySessions: d.livePresence.todaySessions || [],
              funnel: { ...this.livePresence.funnel, ...(d.livePresence.funnel || {}) }
            };
          }

          this.lowStockProducts = d.lowStockProducts || [];
          this.recentOrders = d.recentOrders || [];
        }
        this.isLoading = false;
      },
      error: () => {
        this.isLoading = false;
      }
    });
  }

  private buildChartGeometry(): void {
    const n = this.chartSeries.length;
    if (n === 0) {
      this.chartGeometry = [];
      this.prevLinePoints = '';
      this.hasAnyChartActivity = false;
      return;
    }

    let rawMax = 0;
    for (const p of this.chartSeries) {
      if (p.currentRevenue > rawMax) rawMax = p.currentRevenue;
      if (p.previousRevenue > rawMax) rawMax = p.previousRevenue;
    }

    this.hasAnyChartActivity = rawMax > 0;
    this.chartMaxVal = rawMax > 0 ? Math.ceil(rawMax * 1.15) : 100;

    const plotLeft = 52;
    const plotRight = 706;
    const plotTop = 24;
    const plotBottom = 188;
    const plotW = plotRight - plotLeft;
    const plotH = plotBottom - plotTop;
    const slotW = plotW / n;
    const barW = Math.max(4, Math.min(24, slotW * 0.62));
    const tickStep = n > 16 ? Math.ceil(n / 8) : n > 8 ? 2 : 1;

    const prevPts: string[] = [];
    this.chartGeometry = this.chartSeries.map((pt, idx) => {
      const cx = plotLeft + slotW * idx + slotW / 2;
      const curRatio = Math.min(1, Math.max(0, pt.currentRevenue / this.chartMaxVal));
      const prevRatio = Math.min(1, Math.max(0, pt.previousRevenue / this.chartMaxVal));

      const barH = pt.currentRevenue > 0 ? Math.max(3, curRatio * plotH) : 0;
      const barY = plotBottom - barH;
      const prevY = plotBottom - prevRatio * plotH;

      prevPts.push(`${cx.toFixed(1)},${prevY.toFixed(1)}`);

      return {
        barX: +(cx - barW / 2).toFixed(1),
        barY: +barY.toFixed(1),
        barW: +barW.toFixed(1),
        barH: +barH.toFixed(1),
        cx: +cx.toFixed(1),
        showTick: idx % tickStep === 0 || idx === n - 1,
        raw: pt
      };
    });

    this.prevLinePoints = prevPts.join(' ');
  }

  get overallConversionPct(): number {
    return this.funnelPct(
      this.livePresence.funnel.todayCompletedOrders,
      this.livePresence.funnel.todayVisits
    );
  }

  funnelPct(num: number, den: number): number {
    if (!den || den <= 0) return 0;
    return Math.min(100, Math.round((num / den) * 1000) / 10);
  }

  formatStage(stage: string): string {
    switch (stage) {
      case 'ViewingProduct': return 'Viewing Product';
      case 'InCart': return 'In Cart';
      case 'Checkout': return 'At Checkout';
      default: return 'Browsing Store';
    }
  }

  formatFulfillment(type: string): string {
    switch (type) {
      case 'LocalDelivery': return 'Local Delivery';
      case 'ThirdPartyCourier': return 'Courier Delivery';
      default: return 'Click & Collect';
    }
  }

  saveInitialMode(): void {
    this.savingMode = true;
    this.api.put<any>('StoreSettingsApi/mode', {
      storefrontEnabled: true,
      storeOperatingMode: this.selectedMode,
      storeDisplayName: 'Store',
      showInNavbar: true,
      showInFooter: true,
      averagePrepTimeMinutes: 15,
      temporarilyPaused: false
    }).subscribe({
      next: () => {
        this.savingMode = false;
        this.hasCompletedModeSetup = true;
        this.storeOperatingMode = this.selectedMode;
        this.toast.success('Storefront operating mode saved.');
      },
      error: () => {
        this.savingMode = false;
        this.toast.error('Failed to save storefront mode.');
      }
    });
  }
}
