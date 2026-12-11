import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { MarketingPageHeaderComponent, MarketingHeaderAction } from './broadcast-page-header.component';

@Component({
  selector: 'app-broadcast-channel-dashboard',
  standalone: true,
  imports: [CommonModule, RouterModule, MarketingPageHeaderComponent],
  template: `
    <div class="broadcast-page">
      <app-marketing-page-header
        [sectionLabel]="sectionLabel"
        [sectionRoute]="dashboardRoute"
        [icon]="channelIcon"
        [title]="pageTitle"
        [subtitle]="pageSubtitle"
        [actions]="headerActions"
      ></app-marketing-page-header>

      <!-- Clickable KPI Cards -->
      <div class="kpi-grid">
        <a [routerLink]="reportRoute" [queryParams]="{ status: 'Sent' }" class="kpi-card clickable">
          <div class="kpi-top">
            <span class="kpi-label">Total Sent</span>
            <span class="material-symbols-outlined kpi-arrow">arrow_outward</span>
          </div>
          <strong class="kpi-val" style="color: #059669;">{{ analytics?.totalSent ?? 0 }}</strong>
          <span class="kpi-sub">Click to view sent logs</span>
        </a>

        <a [routerLink]="reportRoute" [queryParams]="{ status: 'Failed' }" class="kpi-card clickable">
          <div class="kpi-top">
            <span class="kpi-label">Failed</span>
            <span class="material-symbols-outlined kpi-arrow">arrow_outward</span>
          </div>
          <strong class="kpi-val" style="color: #dc2626;">{{ analytics?.totalFailed ?? 0 }}</strong>
          <span class="kpi-sub">Click to inspect failures</span>
        </a>

        <a routerLink="/broadcast/contacts" class="kpi-card clickable">
          <div class="kpi-top">
            <span class="kpi-label">Contact Lists</span>
            <span class="material-symbols-outlined kpi-arrow">arrow_outward</span>
          </div>
          <strong class="kpi-val">{{ analytics?.listsCount ?? 0 }}</strong>
          <span class="kpi-sub">{{ analytics?.contactsCount ?? 0 }} total contacts</span>
        </a>

        <a [routerLink]="settingsRoute" class="kpi-card clickable">
          <div class="kpi-top">
            <span class="kpi-label">{{ fourthKpiLabel }}</span>
            <span class="material-symbols-outlined kpi-arrow">arrow_outward</span>
          </div>
          <strong class="kpi-val" style="font-size: 19px;">{{ fourthKpiValue }}</strong>
          <span class="kpi-sub">{{ fourthKpiSub }}</span>
        </a>
      </div>

      <!-- Charts Row: Histogram + Pie + Provider Breakdown -->
      <div class="charts-grid">
        <!-- 1. Daily Send Volume Histogram -->
        <div class="chart-card hist-card">
          <div class="card-head">
            <div>
              <h3>Daily Send Volume Histogram</h3>
              <span class="sub">Sent vs Failed over the last {{ days }} days (click any bar for report)</span>
            </div>
            <div class="range-pills">
              <button type="button" [class.active]="days === 7" (click)="setDays(7)">7D</button>
              <button type="button" [class.active]="days === 14" (click)="setDays(14)">14D</button>
              <button type="button" [class.active]="days === 30" (click)="setDays(30)">30D</button>
            </div>
          </div>

          <div class="histogram-wrap">
            <div class="hist-bars">
              <div
                *ngFor="let d of histogram"
                class="hist-col"
                [title]="d.label + ': ' + d.sent + ' sent, ' + d.failed + ' failed'"
                (click)="openReport()"
              >
                <div class="bar-track">
                  <div class="bar-failed" [style.height.%]="barPct(d.failed)"></div>
                  <div class="bar-sent" [style.height.%]="barPct(d.sent)"></div>
                </div>
                <span class="bar-lbl">{{ d.label }}</span>
              </div>
            </div>
            <div class="hist-legend">
              <span><i class="dot sent"></i> Sent</span>
              <span><i class="dot failed"></i> Failed</span>
            </div>
          </div>
        </div>

        <!-- 2. Delivery Status Pie / Donut Chart -->
        <div class="chart-card">
          <div class="card-head">
            <div>
              <h3>Delivery Outcome Pie</h3>
              <span class="sub">Click a slice or status to filter report</span>
            </div>
          </div>

          <div class="pie-layout">
            <div class="donut" [style.background]="donutGradient" (click)="openReport()">
              <div class="donut-hole">
                <strong>{{ analytics?.deliveryRate ?? 0 }}%</strong>
                <span>Success</span>
              </div>
            </div>

            <div class="pie-legend">
              <a
                *ngFor="let s of statusPie"
                [routerLink]="reportRoute"
                [queryParams]="{ status: s.status }"
                class="legend-row"
              >
                <span class="legend-left">
                  <i class="dot" [style.background]="s.color"></i>
                  <span>{{ s.label }}</span>
                </span>
                <strong>{{ s.count }}</strong>
              </a>
            </div>
          </div>

          <!-- Provider Breakdown -->
          <div class="provider-block" *ngIf="providerBreakdown.length > 0">
            <h4>Provider Breakdown</h4>
            <a
              *ngFor="let p of providerBreakdown"
              [routerLink]="reportRoute"
              class="prov-row"
            >
              <div class="prov-top">
                <span>{{ p.provider }}</span>
                <strong>{{ p.total }}</strong>
              </div>
              <div class="prov-bar-bg">
                <div class="prov-bar-fill" [style.width.%]="providerPct(p.total)"></div>
              </div>
            </a>
          </div>
        </div>
      </div>

      <!-- Clickable Recent Campaigns -->
      <div class="recent-card">
        <div class="card-head">
          <h3>Recent {{ sectionLabel }} Campaigns</h3>
          <a [routerLink]="reportRoute" class="link-btn">View Delivery Report &rarr;</a>
        </div>
        <div class="table-wrap" *ngIf="channelCampaigns.length > 0; else emptyBox">
          <table class="clean-table">
            <thead>
              <tr>
                <th>Title</th>
                <th>Recipients</th>
                <th>Sent</th>
                <th>Failed</th>
                <th>Status</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let c of channelCampaigns" class="click-row" (click)="openReport(c.status === 'Failed' ? 'Failed' : 'All')">
                <td><strong>{{ c.title }}</strong></td>
                <td>{{ c.totalRecipients }}</td>
                <td style="color: #059669; font-weight: 700;">{{ c.sentCount }}</td>
                <td style="color: #dc2626; font-weight: 700;">{{ c.failedCount }}</td>
                <td><span class="status-badge" [class.ok]="c.status === 'Completed'" [class.fail]="c.status === 'Failed'">{{ c.status }}</span></td>
                <td>{{ c.createdAtUtc | date:'short' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <ng-template #emptyBox>
          <div class="empty-box">No {{ sectionLabel }} campaigns yet. Click <strong>{{ composeLabel }}</strong> above to get started.</div>
        </ng-template>
      </div>
    </div>
  `,
  styles: [`
    .broadcast-page { padding: 0 0 24px; display: flex; flex-direction: column; gap: 16px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
    .kpi-card {
      background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px 18px;
      display: flex; flex-direction: column; gap: 4px; text-decoration: none; color: inherit; transition: all 0.15s;
    }
    .kpi-card.clickable:hover { border-color: #0050e5; box-shadow: 0 4px 14px rgba(0,80,229,0.08); transform: translateY(-2px); }
    .kpi-top { display: flex; justify-content: space-between; align-items: center; }
    .kpi-arrow { font-size: 16px; color: #94a3b8; }
    .kpi-card:hover .kpi-arrow { color: #0050e5; }
    .kpi-label { font-size: 11.5px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.4px; }
    .kpi-val { font-size: 24px; font-weight: 800; color: #0f172a; }
    .kpi-sub { font-size: 12px; color: #64748b; }

    .charts-grid { display: grid; grid-template-columns: 1.5fr 1fr; gap: 16px; }
    .chart-card, .recent-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; }
    .card-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; padding: 14px 18px; border-bottom: 1px solid #f1f5f9; }
    .card-head h3 { margin: 0; font-size: 15px; font-weight: 700; color: #0f172a; }
    .sub { font-size: 12px; color: #64748b; }
    .range-pills { display: inline-flex; border: 1px solid #cbd5e1; border-radius: 8px; overflow: hidden; }
    .range-pills button { padding: 5px 10px; border: none; background: #fff; font-size: 12px; font-weight: 700; color: #475569; cursor: pointer; }
    .range-pills button.active { background: #0050e5; color: #fff; }

    .histogram-wrap { padding: 18px; display: flex; flex-direction: column; gap: 12px; flex: 1; }
    .hist-bars { display: flex; align-items: flex-end; gap: 6px; height: 190px; padding-bottom: 4px; border-bottom: 1px solid #e2e8f0; overflow-x: auto; }
    .hist-col { flex: 1; min-width: 24px; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 6px; cursor: pointer; }
    .bar-track { width: 100%; max-width: 26px; height: 155px; background: #f8fafc; border-radius: 6px 6px 0 0; display: flex; flex-direction: column; justify-content: flex-end; overflow: hidden; }
    .hist-col:hover .bar-track { background: #eff6ff; }
    .bar-sent { width: 100%; background: #10b981; min-height: 0; transition: height 0.2s; }
    .bar-failed { width: 100%; background: #ef4444; min-height: 0; transition: height 0.2s; }
    .bar-lbl { font-size: 10px; color: #64748b; white-space: nowrap; }
    .hist-legend { display: flex; gap: 14px; font-size: 12px; color: #475569; font-weight: 600; }
    .dot { display: inline-block; width: 9px; height: 9px; border-radius: 50%; margin-right: 4px; }
    .dot.sent { background: #10b981; }
    .dot.failed { background: #ef4444; }

    .pie-layout { padding: 18px; display: flex; align-items: center; gap: 18px; flex-wrap: wrap; }
    .donut { width: 124px; height: 124px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer; flex-shrink: 0; }
    .donut-hole { width: 78px; height: 78px; border-radius: 50%; background: #fff; display: flex; flex-direction: column; align-items: center; justify-content: center; }
    .donut-hole strong { font-size: 17px; font-weight: 800; color: #0f172a; }
    .donut-hole span { font-size: 10.5px; color: #64748b; font-weight: 600; }
    .pie-legend { flex: 1; min-width: 150px; display: flex; flex-direction: column; gap: 8px; }
    .legend-row { display: flex; justify-content: space-between; align-items: center; padding: 7px 10px; border-radius: 8px; background: #f8fafc; text-decoration: none; color: #334155; font-size: 12.5px; font-weight: 600; }
    .legend-row:hover { background: #eff6ff; color: #0050e5; }
    .legend-left { display: flex; align-items: center; gap: 6px; }

    .provider-block { padding: 0 18px 16px; display: flex; flex-direction: column; gap: 8px; }
    .provider-block h4 { margin: 4px 0 0; font-size: 12px; text-transform: uppercase; color: #64748b; }
    .prov-row { display: flex; flex-direction: column; gap: 4px; text-decoration: none; color: #0f172a; font-size: 12.5px; }
    .prov-top { display: flex; justify-content: space-between; }
    .prov-bar-bg { height: 7px; border-radius: 999px; background: #f1f5f9; overflow: hidden; }
    .prov-bar-fill { height: 100%; background: #0050e5; border-radius: 999px; }

    .link-btn { font-size: 13px; font-weight: 700; color: #0050e5; text-decoration: none; }
    .table-wrap { overflow-x: auto; }
    .clean-table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .clean-table th, .clean-table td { padding: 11px 16px; border-bottom: 1px solid #f1f5f9; text-align: left; white-space: nowrap; }
    .clean-table th { font-size: 11px; text-transform: uppercase; color: #64748b; background: #f8fafc; }
    .click-row { cursor: pointer; }
    .click-row:hover { background: #f8fafc; }
    .status-badge { padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; background: #fef3c7; color: #b45309; }
    .status-badge.ok { background: #dcfce7; color: #15803d; }
    .status-badge.fail { background: #fee2e2; color: #b91c1c; }
    .empty-box { padding: 28px; text-align: center; color: #64748b; font-size: 13px; }

    @media (max-width: 960px) {
      .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .charts-grid { grid-template-columns: 1fr; }
    }
    @media (max-width: 640px) { .kpi-grid { grid-template-columns: 1fr; } }
  `]
})
export class BroadcastChannelDashboardComponent implements OnInit {
  channel: 'Email' | 'WhatsApp' | 'PushInApp' = 'Email';
  days = 14;
  analytics: any = null;
  settings: any = null;

  constructor(private readonly route: ActivatedRoute, private readonly router: Router, private readonly api: ApiService) {}

  ngOnInit(): void {
    this.route.data.subscribe(d => {
      this.channel = (d['channel'] || 'Email') as any;
      this.loadAnalytics();
      this.api.get<any>('BroadcastSettingsApi').subscribe({ next: r => this.settings = r?.data || null });
    });
  }

  setDays(d: number): void {
    this.days = d;
    this.loadAnalytics();
  }

  loadAnalytics(): void {
    this.api.get<any>(`BroadcastApi/channel-analytics?channel=${encodeURIComponent(this.channel)}&days=${this.days}`).subscribe({
      next: r => { this.analytics = r?.data || null; }
    });
  }

  openReport(status?: string): void {
    this.router.navigate([this.reportRoute], status && status !== 'All' ? { queryParams: { status } } : undefined);
  }

  get histogram(): any[] { return this.analytics?.dailyHistogram || []; }
  get statusPie(): any[] { return this.analytics?.statusPie || []; }
  get providerBreakdown(): any[] { return this.analytics?.providerBreakdown || []; }
  get channelCampaigns(): any[] { return this.analytics?.recentCampaigns || []; }

  private get maxBar(): number {
    return Math.max(1, ...this.histogram.map(h => (h.sent || 0) + (h.failed || 0)));
  }
  barPct(val: number): number {
    return Math.round(((val || 0) / this.maxBar) * 100);
  }
  providerPct(val: number): number {
    const max = Math.max(1, ...this.providerBreakdown.map(p => p.total || 0));
    return Math.round(((val || 0) / max) * 100);
  }

  get donutGradient(): string {
    const sent = this.analytics?.totalSent || 0;
    const failed = this.analytics?.totalFailed || 0;
    const skipped = this.analytics?.totalSkipped || 0;
    const total = sent + failed + skipped;
    if (total === 0) return 'conic-gradient(#e2e8f0 0deg 360deg)';
    const sentDeg = (sent / total) * 360;
    const failDeg = sentDeg + (failed / total) * 360;
    return `conic-gradient(#10b981 0deg ${sentDeg}deg, #ef4444 ${sentDeg}deg ${failDeg}deg, #f59e0b ${failDeg}deg 360deg)`;
  }

  get sectionLabel(): string {
    return ({ Email: 'Email Marketing', WhatsApp: 'WhatsApp', PushInApp: 'Push & In-App' })[this.channel];
  }
  get channelIcon(): string {
    return ({ Email: 'mail', WhatsApp: 'chat', PushInApp: 'notifications_active' })[this.channel];
  }
  get pageTitle(): string { return `${this.sectionLabel} Dashboard`; }
  get pageSubtitle(): string {
    return ({
      Email: 'Monitor email delivery performance, Mailcow 20/day quota, and launch campaigns.',
      WhatsApp: 'Monitor WhatsApp Cloud API template dispatches and delivery receipts.',
      PushInApp: 'Monitor platform-managed OneSignal Push and SignalR In-App notifications.'
    })[this.channel];
  }
  get dashboardRoute(): string {
    return ({ Email: '/broadcast/email/dashboard', WhatsApp: '/broadcast/whatsapp/dashboard', PushInApp: '/broadcast/push-inapp/dashboard' })[this.channel];
  }
  get composeRoute(): string {
    return ({ Email: '/broadcast/email', WhatsApp: '/broadcast/whatsapp', PushInApp: '/broadcast/push' })[this.channel];
  }
  get composeLabel(): string {
    return ({ Email: 'Compose & Send', WhatsApp: 'Send Template', PushInApp: 'Send Push' })[this.channel];
  }
  get reportRoute(): string {
    return ({ Email: '/broadcast/email/report', WhatsApp: '/broadcast/whatsapp/report', PushInApp: '/broadcast/push-inapp/report' })[this.channel];
  }
  get settingsRoute(): string {
    return ({ Email: '/broadcast/email/settings', WhatsApp: '/broadcast/whatsapp/settings', PushInApp: '/broadcast/push-inapp/settings' })[this.channel];
  }

  get headerActions(): MarketingHeaderAction[] {
    return [
      { label: 'Contacts & Lists', icon: 'contacts', routerLink: '/broadcast/contacts' },
      { label: 'Settings', icon: 'tune', routerLink: this.settingsRoute },
      { label: this.composeLabel, icon: 'send', routerLink: this.composeRoute, primary: true }
    ];
  }

  get fourthKpiLabel(): string {
    return ({ Email: 'Mailcow Daily Quota', WhatsApp: 'Cloud API Status', PushInApp: 'Platform Push' })[this.channel];
  }
  get fourthKpiValue(): string {
    if (!this.settings) return '—';
    switch (this.channel) {
      case 'Email': return `${this.settings.mailcowRemainingToday ?? 20} / ${this.settings.mailcowDailyLimit ?? 20}`;
      case 'WhatsApp': return this.settings.whatsAppEnabled ? 'Connected' : 'Not Active';
      case 'PushInApp': return this.settings.platformPushConfigured ? 'Ready' : 'Pending';
    }
  }
  get fourthKpiSub(): string {
    if (!this.settings) return '';
    switch (this.channel) {
      case 'Email': return this.settings.emailMode || 'MailcowDefault';
      case 'WhatsApp': return this.settings.whatsAppPhoneNumberId ? `Phone ID: ${this.settings.whatsAppPhoneNumberId}` : 'Configure in Settings';
      case 'PushInApp': return 'Managed by Platform OneSignal';
    }
  }
}
