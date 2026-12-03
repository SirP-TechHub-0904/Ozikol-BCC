import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { TermPipe } from '../../../core/pipes/term.pipe';
import { StoreAnalyticsHeaderComponent, StoreDateFilter } from './store-analytics-header.component';

/**
 * Tab 4 of the 4-Page Store Analytics & Operations Suite (/store/console/customer-analytics):
 * "Customer Statistics" — Behavioral cadence cohorts (Weekly Regulars, Monthly Buyers,
 * Same-Weekday Habit Buyers e.g. "Every Friday", One-Time / Slipping Buyers),
 * Weekday Habit Distribution, and Top vs Low/Slipping Buyers leaderboards.
 * Every cohort card, habit bar, customer name, and order count drills directly into the filtered list.
 */
@Component({
  selector: 'app-store-customer-analytics',
  standalone: true,
  imports: [CommonModule, RouterModule, TermPipe, StoreAnalyticsHeaderComponent],
  template: `
    <div class="store-analytics-page">
      <app-store-analytics-header
        activeTab="customers"
        [title]="('customer' | term) + ' Statistics'"
        [subtitle]="'Behavioral cadence cohorts: Weekly Regulars, Monthly Buyers, Same-Weekday Habit Buyers, and Top vs. Low spenders.'"
        icon="groups"
        [comparisonLabel]="comparisonLabel"
        defaultPreset="30d"
        (dateRangeChanged)="onDateRangeChanged($event)"
      ></app-store-analytics-header>

      <!-- 4 Behavioral Habit Cohort KPI Cards (Click selects cohort & scrolls to explorer) -->
      <div class="cohort-kpi-grid">
        <button
          type="button"
          class="cohort-card"
          [class.active]="activeView === 'weekly'"
          (click)="selectCohortView('weekly')"
        >
          <div class="c-top">
            <span class="c-lbl">Weekly Regulars</span>
            <span class="c-ico bg-blue"><span class="material-symbols-outlined">event_repeat</span></span>
          </div>
          <div class="c-val">{{ cohorts.weeklyRegularsCount }}</div>
          <span class="c-sub">Orders roughly once every week → View list</span>
        </button>

        <button
          type="button"
          class="cohort-card"
          [class.active]="activeView === 'monthly'"
          (click)="selectCohortView('monthly')"
        >
          <div class="c-top">
            <span class="c-lbl">Monthly Buyers</span>
            <span class="c-ico bg-indigo"><span class="material-symbols-outlined">calendar_month</span></span>
          </div>
          <div class="c-val">{{ cohorts.monthlyBuyersCount }}</div>
          <span class="c-sub">Consistent ~1 order per month → View list</span>
        </button>

        <button
          type="button"
          class="cohort-card"
          [class.active]="activeView === 'habit'"
          (click)="selectCohortView('habit')"
        >
          <div class="c-top">
            <span class="c-lbl">Same-Weekday Habit</span>
            <span class="c-ico bg-emerald"><span class="material-symbols-outlined">today</span></span>
          </div>
          <div class="c-val">{{ cohorts.sameDayHabitCount }}</div>
          <span class="c-sub">≥3 orders with ≥65% on exact same day → View list</span>
        </button>

        <button
          type="button"
          class="cohort-card"
          [class.active]="activeView === 'low'"
          (click)="selectCohortView('low')"
        >
          <div class="c-top">
            <span class="c-lbl">One-Time / Slipping</span>
            <span class="c-ico bg-amber"><span class="material-symbols-outlined">person_alert</span></span>
          </div>
          <div class="c-val">{{ cohorts.oneTimeOrSlippingCount }}</div>
          <span class="c-sub">1 order or 30+ days inactive (Total: {{ cohorts.totalUniqueCustomers }})</span>
        </button>
      </div>

      <!-- Row 2: Same-Weekday Habit Buyers ("Every Friday") + Weekday Habit Distribution -->
      <div class="cust-split-grid">
        <!-- Same-Day Habit Buyers Spotlight -->
        <div class="panel-card">
          <div class="panel-head">
            <div>
              <h3><span class="material-symbols-outlined">verified</span> Same-Weekday Habit {{ 'customers' | term }}</h3>
              <p class="panel-sub">{{ 'customers' | term }} who repeatedly order on the exact same day of the week (e.g. "Every Friday")</p>
            </div>
            <a routerLink="/store/console/customers" class="panel-link">All {{ 'customers' | term }}</a>
          </div>

          <div *ngIf="sameDayHabitBuyers.length === 0" class="empty-box">
            <span class="material-symbols-outlined">date_range</span>
            <p>No same-weekday habit patterns detected yet.</p>
            <small>Requires at least 3 completed orders by a {{ 'customer' | term | lowercase }} with 65% or more placed on the same weekday.</small>
          </div>

          <div class="table-wrap" *ngIf="sameDayHabitBuyers.length > 0">
            <table class="data-table">
              <thead>
                <tr>
                  <th>{{ 'customer' | term }}</th>
                  <th>Habit Day</th>
                  <th>Consistency</th>
                  <th class="text-right">Lifetime Spend</th>
                  <th class="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let h of sameDayHabitBuyers">
                  <td>
                    <a [routerLink]="['/store/console/customers']" [queryParams]="{ search: h.customerEmail || h.customerName }" class="cust-meta cust-link">
                      <strong>{{ h.customerName }}</strong>
                      <small>{{ h.customerEmail }}</small>
                    </a>
                  </td>
                  <td><span class="habit-pill">{{ h.habitDay }}</span></td>
                  <td>
                    <strong>{{ h.matchingOrders }} of {{ h.totalOrders }}</strong>
                    <span class="muted-xs"> ({{ h.matchPct }}%)</span>
                  </td>
                  <td class="text-right"><strong>{{ currencySymbol }}{{ h.totalSpend | number:'1.2-2' }}</strong></td>
                  <td class="text-right">
                    <a [routerLink]="['/store/console/orders']" [queryParams]="{ search: h.customerEmail || h.customerName }" class="winback-link">
                      <span class="material-symbols-outlined">receipt_long</span> Orders
                    </a>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- Habit Day-of-Week Breakdown Histogram -->
        <div class="panel-card">
          <div class="panel-head">
            <div>
              <h3><span class="material-symbols-outlined">bar_chart_4_bars</span> Habit Day Distribution</h3>
              <p class="panel-sub">Click any weekday to filter Same-Day Habit {{ 'customers' | term | lowercase }}</p>
            </div>
            <button *ngIf="selectedHabitDay" type="button" class="clear-day-btn" (click)="selectedHabitDay = ''">
              Show All Days
            </button>
          </div>

          <div class="habit-dow-list">
            <button
              type="button"
              class="h-dow-row btn-row-reset"
              *ngFor="let d of habitDayBreakdown"
              [class.selected-day]="selectedHabitDay === d.fullDay"
              (click)="filterHabitByDay(d.fullDay)"
            >
              <span class="h-dow-lbl">{{ d.fullDay }}</span>
              <div class="h-dow-track">
                <div class="h-dow-fill" [style.width.%]="habitDayPct(d.habitBuyersCount)"></div>
              </div>
              <strong class="h-dow-cnt">{{ d.habitBuyersCount }}</strong>
            </button>
          </div>
        </div>
      </div>

      <!-- Row 3: Switchable Cohort & Spend Leaderboard -->
      <div class="panel-card" id="customer-cohort-explorer" [class.flash-focus]="highlightExplorer">
        <div class="panel-head">
          <div>
            <h3>
              <span class="material-symbols-outlined">leaderboard</span>
              {{ 'customer' | term }} Spend &amp; Cadence Explorer
            </h3>
            <p class="panel-sub">Click any {{ 'customer' | term | lowercase }} to open their CRM profile or inspect their order history</p>
          </div>

          <div class="seg-tabs">
            <button type="button" class="seg-btn" [class.active]="activeView === 'top'" (click)="activeView = 'top'">
              Top Buying
            </button>
            <button type="button" class="seg-btn" [class.active]="activeView === 'low'" (click)="activeView = 'low'">
              Low / Slipping
            </button>
            <button type="button" class="seg-btn" [class.active]="activeView === 'weekly'" (click)="activeView = 'weekly'">
              Weekly ({{ cohorts.weeklyRegularsCount }})
            </button>
            <button type="button" class="seg-btn" [class.active]="activeView === 'monthly'" (click)="activeView = 'monthly'">
              Monthly ({{ cohorts.monthlyBuyersCount }})
            </button>
            <button type="button" class="seg-btn" [class.active]="activeView === 'habit'" (click)="activeView = 'habit'">
              Same-Day ({{ cohorts.sameDayHabitCount }})
            </button>
          </div>
        </div>

        <!-- TOP BUYERS TABLE -->
        <ng-container *ngIf="activeView === 'top'">
          <div *ngIf="topBuyers.length === 0" class="empty-box">
            <span class="material-symbols-outlined">group_off</span>
            <p>No identifiable {{ 'customer' | term | lowercase }} orders recorded yet.</p>
          </div>
          <div class="table-wrap" *ngIf="topBuyers.length > 0">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width: 48px;">#</th>
                  <th>{{ 'customer' | term }}</th>
                  <th>Cadence</th>
                  <th class="text-right">In Selected Range</th>
                  <th class="text-right">Total Orders</th>
                  <th class="text-right">Lifetime Spend</th>
                  <th class="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let c of topBuyers; let i = index">
                  <td><span class="rank-badge" [class.top3]="i < 3">{{ i + 1 }}</span></td>
                  <td>
                    <a [routerLink]="['/store/console/customers']" [queryParams]="{ search: c.customerEmail || c.customerName }" class="cust-meta cust-link">
                      <strong>{{ c.customerName }}</strong>
                      <small>{{ c.customerEmail }}</small>
                    </a>
                  </td>
                  <td><span class="cadence-pill">{{ c.cadenceLabel }}</span></td>
                  <td class="text-right">
                    <span>{{ c.rangeOrders }} ord · {{ currencySymbol }}{{ c.rangeSpend | number:'1.2-2' }}</span>
                  </td>
                  <td class="text-right">
                    <a [routerLink]="['/store/console/orders']" [queryParams]="{ search: c.customerEmail || c.customerName }" class="ord-cnt-link">
                      {{ c.totalOrders }}
                    </a>
                  </td>
                  <td class="text-right"><strong>{{ currencySymbol }}{{ c.totalSpend | number:'1.2-2' }}</strong></td>
                  <td class="text-right">
                    <a [routerLink]="['/store/console/orders']" [queryParams]="{ search: c.customerEmail || c.customerName }" class="winback-link">
                      <span class="material-symbols-outlined">receipt_long</span> Orders
                    </a>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </ng-container>

        <!-- LOW / SLIPPING BUYERS TABLE -->
        <ng-container *ngIf="activeView === 'low'">
          <div *ngIf="lowBuyers.length === 0" class="empty-box">
            <span class="material-symbols-outlined">group</span>
            <p>No low-frequency or slipping {{ 'customers' | term | lowercase }} found.</p>
          </div>
          <div class="table-wrap" *ngIf="lowBuyers.length > 0">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width: 48px;">S/N</th>
                  <th>{{ 'customer' | term }}</th>
                  <th>Cadence</th>
                  <th class="text-right">Orders</th>
                  <th class="text-right">Total Spend</th>
                  <th class="text-right">Inactivity</th>
                  <th class="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let c of lowBuyers; let i = index">
                  <td class="muted-xs">{{ i + 1 }}</td>
                  <td>
                    <a [routerLink]="['/store/console/customers']" [queryParams]="{ search: c.customerEmail || c.customerName }" class="cust-meta cust-link">
                      <strong>{{ c.customerName }}</strong>
                      <small>{{ c.customerEmail }}</small>
                    </a>
                  </td>
                  <td><span class="cadence-pill muted">{{ c.cadenceLabel }}</span></td>
                  <td class="text-right">
                    <a [routerLink]="['/store/console/orders']" [queryParams]="{ search: c.customerEmail || c.customerName }" class="ord-cnt-link">
                      {{ c.totalOrders }}
                    </a>
                  </td>
                  <td class="text-right"><strong>{{ currencySymbol }}{{ c.totalSpend | number:'1.2-2' }}</strong></td>
                  <td class="text-right">
                    <span class="idle-pill" [class.warn]="c.daysSinceLastOrder >= 30">
                      {{ c.daysSinceLastOrder === 0 ? 'Today' : (c.daysSinceLastOrder + 'd ago') }}
                    </span>
                  </td>
                  <td class="text-right">
                    <div class="row-btns">
                      <a [routerLink]="['/store/console/orders']" [queryParams]="{ search: c.customerEmail || c.customerName }" class="winback-link">
                        <span class="material-symbols-outlined">receipt_long</span> Orders
                      </a>
                      <a routerLink="/store/console/coupons" class="winback-link">
                        <span class="material-symbols-outlined">confirmation_number</span> Coupon
                      </a>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </ng-container>

        <!-- WEEKLY REGULARS TABLE -->
        <ng-container *ngIf="activeView === 'weekly'">
          <div *ngIf="weeklyRegulars.length === 0" class="empty-box">
            <span class="material-symbols-outlined">event_repeat</span>
            <p>No weekly regulars detected yet.</p>
          </div>
          <div class="table-wrap" *ngIf="weeklyRegulars.length > 0">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width: 48px;">S/N</th>
                  <th>{{ 'customer' | term }}</th>
                  <th class="text-right">Avg Order Gap</th>
                  <th class="text-right">Total Orders</th>
                  <th class="text-right">Lifetime Spend</th>
                  <th class="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let c of weeklyRegulars; let i = index">
                  <td class="muted-xs">{{ i + 1 }}</td>
                  <td>
                    <a [routerLink]="['/store/console/customers']" [queryParams]="{ search: c.customerEmail || c.customerName }" class="cust-meta cust-link">
                      <strong>{{ c.customerName }}</strong>
                      <small>{{ c.customerEmail }}</small>
                    </a>
                  </td>
                  <td class="text-right"><span class="habit-pill">Every ~{{ c.avgGapDays }} days</span></td>
                  <td class="text-right">
                    <a [routerLink]="['/store/console/orders']" [queryParams]="{ search: c.customerEmail || c.customerName }" class="ord-cnt-link">
                      {{ c.totalOrders }}
                    </a>
                  </td>
                  <td class="text-right"><strong>{{ currencySymbol }}{{ c.totalSpend | number:'1.2-2' }}</strong></td>
                  <td class="text-right">
                    <a [routerLink]="['/store/console/orders']" [queryParams]="{ search: c.customerEmail || c.customerName }" class="winback-link">
                      <span class="material-symbols-outlined">receipt_long</span> Orders
                    </a>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </ng-container>

        <!-- MONTHLY BUYERS TABLE -->
        <ng-container *ngIf="activeView === 'monthly'">
          <div *ngIf="monthlyBuyers.length === 0" class="empty-box">
            <span class="material-symbols-outlined">calendar_month</span>
            <p>No monthly-cadence {{ 'customers' | term | lowercase }} detected yet.</p>
          </div>
          <div class="table-wrap" *ngIf="monthlyBuyers.length > 0">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width: 48px;">S/N</th>
                  <th>{{ 'customer' | term }}</th>
                  <th class="text-right">Active Months</th>
                  <th class="text-right">Total Orders</th>
                  <th class="text-right">Lifetime Spend</th>
                  <th class="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let c of monthlyBuyers; let i = index">
                  <td class="muted-xs">{{ i + 1 }}</td>
                  <td>
                    <a [routerLink]="['/store/console/customers']" [queryParams]="{ search: c.customerEmail || c.customerName }" class="cust-meta cust-link">
                      <strong>{{ c.customerName }}</strong>
                      <small>{{ c.customerEmail }}</small>
                    </a>
                  </td>
                  <td class="text-right"><span class="cadence-pill">{{ c.distinctMonths }} months</span></td>
                  <td class="text-right">
                    <a [routerLink]="['/store/console/orders']" [queryParams]="{ search: c.customerEmail || c.customerName }" class="ord-cnt-link">
                      {{ c.totalOrders }}
                    </a>
                  </td>
                  <td class="text-right"><strong>{{ currencySymbol }}{{ c.totalSpend | number:'1.2-2' }}</strong></td>
                  <td class="text-right">
                    <a [routerLink]="['/store/console/orders']" [queryParams]="{ search: c.customerEmail || c.customerName }" class="winback-link">
                      <span class="material-symbols-outlined">receipt_long</span> Orders
                    </a>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </ng-container>

        <!-- SAME-DAY HABIT VIEW IN EXPLORER -->
        <ng-container *ngIf="activeView === 'habit'">
          <div *ngIf="filteredSameDayHabitBuyers.length === 0" class="empty-box">
            <span class="material-symbols-outlined">today</span>
            <p>No same-weekday habit {{ 'customers' | term | lowercase }} match {{ selectedHabitDay || 'yet' }}.</p>
          </div>
          <div class="table-wrap" *ngIf="filteredSameDayHabitBuyers.length > 0">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width: 48px;">S/N</th>
                  <th>{{ 'customer' | term }}</th>
                  <th>Habit Day</th>
                  <th class="text-right">Pattern Match</th>
                  <th class="text-right">Lifetime Spend</th>
                  <th class="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let h of filteredSameDayHabitBuyers; let i = index">
                  <td class="muted-xs">{{ i + 1 }}</td>
                  <td>
                    <a [routerLink]="['/store/console/customers']" [queryParams]="{ search: h.customerEmail || h.customerName }" class="cust-meta cust-link">
                      <strong>{{ h.customerName }}</strong>
                      <small>{{ h.customerEmail }}</small>
                    </a>
                  </td>
                  <td><span class="habit-pill">{{ h.habitDay }}</span></td>
                  <td class="text-right"><strong>{{ h.matchingOrders }}/{{ h.totalOrders }} ({{ h.matchPct }}%)</strong></td>
                  <td class="text-right"><strong>{{ currencySymbol }}{{ h.totalSpend | number:'1.2-2' }}</strong></td>
                  <td class="text-right">
                    <a [routerLink]="['/store/console/orders']" [queryParams]="{ search: h.customerEmail || h.customerName }" class="winback-link">
                      <span class="material-symbols-outlined">receipt_long</span> Orders
                    </a>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </ng-container>
      </div>
    </div>
  `,
  styles: [`
    .store-analytics-page { display: flex; flex-direction: column; gap: 16px; width: 100%; padding: 0 4px 40px; box-sizing: border-box; }

    /* Cohort Cards */
    .cohort-kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
    @media (max-width: 1024px) { .cohort-kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 520px) { .cohort-kpi-grid { grid-template-columns: 1fr; } }

    .cohort-card {
      text-align: left; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 13px; padding: 16px;
      display: flex; flex-direction: column; gap: 6px; cursor: pointer; transition: all 0.15s; font-family: inherit;
    }
    .cohort-card:hover { border-color: #0050e5; transform: translateY(-2px); box-shadow: 0 6px 16px rgba(0,80,229,0.08); }
    .cohort-card.active { border: 2px solid #0050e5; box-shadow: 0 4px 14px rgba(0, 80, 229, 0.1); }
    .c-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .c-lbl { font-size: 12px; font-weight: 700; color: #64748b; }
    .c-ico { width: 34px; height: 34px; border-radius: 9px; display: inline-flex; align-items: center; justify-content: center; }
    .c-ico .material-symbols-outlined { font-size: 19px; }
    .bg-blue { background: rgba(0,80,229,0.1); color: #0050e5; }
    .bg-indigo { background: #e0e7ff; color: #4338ca; }
    .bg-emerald { background: #dcfce7; color: #15803d; }
    .bg-amber { background: #fef3c7; color: #b45309; }
    .c-val { font-size: 24px; font-weight: 800; color: #0f172a; }
    .c-sub { font-size: 12px; color: #64748b; }

    /* Split Grid & Panels */
    .cust-split-grid { display: grid; grid-template-columns: 1.7fr 1fr; gap: 16px; }
    @media (max-width: 1024px) { .cust-split-grid { grid-template-columns: 1fr; } }

    .panel-card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 18px; display: flex; flex-direction: column; gap: 14px; min-width: 0; }
    .panel-card.flash-focus { border-color: #0050e5; box-shadow: 0 0 0 3px rgba(0,80,229,0.18); transition: box-shadow 0.25s ease; }
    .panel-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; flex-wrap: wrap; }
    .panel-head h3 { margin: 0; font-size: 15px; font-weight: 800; color: #0f172a; display: flex; align-items: center; gap: 7px; }
    .panel-head h3 .material-symbols-outlined { font-size: 20px; color: #0050e5; }
    .panel-sub { margin: 3px 0 0; font-size: 12px; color: #64748b; }
    .panel-link { font-size: 12.5px; font-weight: 700; color: #0050e5; text-decoration: none; white-space: nowrap; }
    .panel-link:hover { text-decoration: underline; }
    .clear-day-btn { background: none; border: none; color: #0050e5; font-weight: 700; font-size: 12px; cursor: pointer; text-decoration: underline; }

    /* Habit Day Bars */
    .habit-dow-list { display: flex; flex-direction: column; gap: 7px; margin-top: 2px; }
    .btn-row-reset { background: transparent; border: 1px solid transparent; font-family: inherit; cursor: pointer; padding: 5px 8px; border-radius: 8px; width: 100%; text-align: left; }
    .btn-row-reset:hover { background: #f8fafc; }
    .btn-row-reset.selected-day { background: rgba(0,80,229,0.06); border-color: rgba(0,80,229,0.25); }
    .h-dow-row { display: grid; grid-template-columns: 88px 1fr 32px; align-items: center; gap: 10px; font-size: 12.5px; }
    .h-dow-lbl { font-weight: 700; color: #334155; }
    .h-dow-track { height: 10px; background: #f1f5f9; border-radius: 999px; overflow: hidden; }
    .h-dow-fill { height: 100%; background: #10b981; border-radius: 999px; min-width: 2px; transition: width 0.3s ease; }
    .h-dow-cnt { text-align: right; color: #0f172a; }

    /* Segmented Tabs */
    .seg-tabs {
      display: flex; gap: 6px; overflow-x: auto; white-space: nowrap;
      -webkit-overflow-scrolling: touch; scrollbar-width: none; max-width: 100%;
    }
    .seg-tabs::-webkit-scrollbar { display: none; }
    .seg-btn {
      padding: 7px 12px; border-radius: 8px; border: 1px solid #cbd5e1; background: #f8fafc;
      font-size: 12px; font-weight: 700; color: #475569; cursor: pointer; flex-shrink: 0; transition: all 0.15s;
    }
    .seg-btn:hover:not(.active) { border-color: #0050e5; color: #0050e5; }
    .seg-btn.active { background: #0050e5; border-color: #0050e5; color: #ffffff; }

    /* Tables & Badges */
    .empty-box {
      display: flex; flex-direction: column; align-items: center; justify-content: center;
      text-align: center; padding: 26px 14px; color: #64748b; gap: 6px; background: #f8fafc; border-radius: 10px;
    }
    .empty-box .material-symbols-outlined { font-size: 28px; color: #94a3b8; }
    .empty-box p { margin: 0; font-size: 13px; font-weight: 700; color: #334155; }
    .empty-box small { font-size: 12px; color: #64748b; max-width: 440px; }

    .table-wrap { overflow-x: auto; -webkit-overflow-scrolling: touch; width: 100%; }
    .data-table { width: 100%; border-collapse: collapse; font-size: 13px; min-width: 580px; }
    .data-table th {
      text-align: left; padding: 9px 10px; color: #64748b; font-size: 11px; font-weight: 800;
      text-transform: uppercase; letter-spacing: 0.04em; border-bottom: 1px solid #e2e8f0; white-space: nowrap;
    }
    .data-table td { padding: 10px; border-bottom: 1px solid #f1f5f9; vertical-align: middle; }
    .text-right { text-align: right !important; }
    .muted-xs { font-size: 11.5px; color: #64748b; }

    .rank-badge {
      display: inline-flex; width: 24px; height: 24px; border-radius: 6px;
      align-items: center; justify-content: center; font-size: 11.5px; font-weight: 800;
      background: #f1f5f9; color: #475569;
    }
    .rank-badge.top3 { background: #0050e5; color: #ffffff; }

    .cust-meta { display: flex; flex-direction: column; gap: 1px; }
    .cust-link { text-decoration: none; color: inherit; }
    .cust-link:hover strong { color: #0050e5; text-decoration: underline; }
    .cust-meta strong { font-size: 13px; color: #0f172a; }
    .cust-meta small { font-size: 11.5px; color: #64748b; }
    .ord-cnt-link { color: #0050e5; font-weight: 800; text-decoration: none; }
    .ord-cnt-link:hover { text-decoration: underline; }

    .habit-pill {
      display: inline-block; padding: 3px 9px; border-radius: 999px;
      background: #dcfce7; color: #15803d; font-size: 11.5px; font-weight: 800; white-space: nowrap;
    }
    .cadence-pill {
      display: inline-block; padding: 3px 9px; border-radius: 999px;
      background: rgba(0,80,229,0.08); color: #0050e5; font-size: 11.5px; font-weight: 700; white-space: nowrap;
    }
    .cadence-pill.muted { background: #f1f5f9; color: #475569; }
    .idle-pill {
      display: inline-block; padding: 3px 8px; border-radius: 999px;
      background: #f1f5f9; color: #475569; font-size: 11px; font-weight: 700;
    }
    .idle-pill.warn { background: #fef3c7; color: #b45309; }

    .row-btns { display: inline-flex; gap: 6px; justify-content: flex-end; flex-wrap: nowrap; }
    .winback-link {
      display: inline-flex; align-items: center; gap: 4px; padding: 5px 10px; border-radius: 7px;
      border: 1px solid #cbd5e1; background: #ffffff; color: #0f172a;
      font-size: 11.5px; font-weight: 700; text-decoration: none; white-space: nowrap;
    }
    .winback-link:hover { border-color: #0050e5; color: #0050e5; }
    .winback-link .material-symbols-outlined { font-size: 14px; }

    @media (max-width: 640px) {
      .panel-card { padding: 14px; }
      .cohort-card { padding: 14px; }
      .c-val { font-size: 20px; }
      .h-dow-row { grid-template-columns: 76px 1fr 26px; gap: 8px; }
    }
  `]
})
export class StoreCustomerAnalyticsComponent {
  isLoading = true;
  currencySymbol = '';
  currencyCode = '';
  comparisonLabel = '';
  activeView: 'top' | 'low' | 'weekly' | 'monthly' | 'habit' = 'top';
  selectedHabitDay = '';
  highlightExplorer = false;

  cohorts = {
    totalUniqueCustomers: 0,
    weeklyRegularsCount: 0,
    monthlyBuyersCount: 0,
    sameDayHabitCount: 0,
    oneTimeOrSlippingCount: 0
  };

  topBuyers: any[] = [];
  lowBuyers: any[] = [];
  weeklyRegulars: any[] = [];
  monthlyBuyers: any[] = [];
  sameDayHabitBuyers: any[] = [];
  habitDayBreakdown: Array<{ day: string; fullDay: string; habitBuyersCount: number }> = [];

  private maxHabitCount = 1;

  constructor(private api: ApiService) {}

  get filteredSameDayHabitBuyers(): any[] {
    if (!this.selectedHabitDay) return this.sameDayHabitBuyers;
    return this.sameDayHabitBuyers.filter(h => h.dayOfWeek === this.selectedHabitDay);
  }

  selectCohortView(view: 'top' | 'low' | 'weekly' | 'monthly' | 'habit'): void {
    this.activeView = view;
    if (view !== 'habit') this.selectedHabitDay = '';
    const el = document.getElementById('customer-cohort-explorer');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      this.highlightExplorer = true;
      setTimeout(() => (this.highlightExplorer = false), 1500);
    }
  }

  filterHabitByDay(fullDay: string): void {
    this.selectedHabitDay = this.selectedHabitDay === fullDay ? '' : fullDay;
    this.selectCohortView('habit');
  }

  onDateRangeChanged(filter: StoreDateFilter): void {
    this.loadCustomerAnalytics(filter.startDate, filter.endDate);
  }

  loadCustomerAnalytics(startDate: string, endDate: string): void {
    this.isLoading = true;
    const qs = `startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`;
    this.api.get<any>(`StoreAnalyticsApi/customers?${qs}`).subscribe({
      next: (res) => {
        if (res?.isSuccess && res.data) {
          const d = res.data;
          this.currencySymbol = d.currencySymbol || '';
          this.currencyCode = d.currencyCode || '';
          this.comparisonLabel = d.window?.comparisonLabel || '';
          this.cohorts = { ...this.cohorts, ...(d.cohorts || {}) };
          this.topBuyers = d.topBuyers || [];
          this.lowBuyers = d.lowBuyers || [];
          this.weeklyRegulars = d.weeklyRegulars || [];
          this.monthlyBuyers = d.monthlyBuyers || [];
          this.sameDayHabitBuyers = d.sameDayHabitBuyers || [];
          this.habitDayBreakdown = d.habitDayBreakdown || [];
          this.maxHabitCount = Math.max(1, ...this.habitDayBreakdown.map(x => x.habitBuyersCount));
        }
        this.isLoading = false;
      },
      error: () => {
        this.isLoading = false;
      }
    });
  }

  habitDayPct(count: number): number {
    if (!count || count <= 0) return 0;
    return Math.max(6, Math.round((count / this.maxHabitCount) * 100));
  }
}
