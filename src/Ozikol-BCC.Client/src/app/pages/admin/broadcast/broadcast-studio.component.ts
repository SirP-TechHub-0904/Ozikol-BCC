import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { PageHeaderComponent, PageHeaderButton } from '../../../shared/components/page-header/page-header.component';

@Component({
  selector: 'app-broadcast-studio',
  standalone: true,
  imports: [CommonModule, RouterModule, PageHeaderComponent],
  template: `
    <div class="broadcast-page">
      <app-page-header
        eyebrow="BROADCAST"
        icon="campaign"
        title="Campaign Overview"
        subtitle="Independent multi-channel outreach suite: Email, SMS, WhatsApp, Push, and In-App Alerts."
        [buttons]="headerButtons"
      ></app-page-header>

      <div class="kpi-grid">
        <div class="kpi-card">
          <span class="kpi-label">Contact Lists</span>
          <strong class="kpi-val">{{ summary?.listsCount ?? 0 }}</strong>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Total Subscribers</span>
          <strong class="kpi-val">{{ summary?.contactsCount ?? 0 }}</strong>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">Email Mode</span>
          <strong class="kpi-val" style="font-size: 18px;">{{ summary?.emailMode || 'MailcowDefault' }}</strong>
          <span class="kpi-sub" [class.ok]="summary?.dnsVerified">{{ summary?.dnsVerified ? 'DNS Verified' : 'DNS Not Verified' }}</span>
        </div>
      </div>

      <h3 class="section-title">Launch a Channel</h3>
      <div class="channels-grid">
        <a routerLink="/broadcast/email" class="channel-card">
          <span class="material-symbols-outlined ch-icon email">mail</span>
          <div>
            <strong>Email Broadcast</strong>
            <p>Mailcow small-volume default or Postmark / ZeptoMail / SMTP + Custom DNS.</p>
          </div>
        </a>
        <a routerLink="/broadcast/whatsapp" class="channel-card">
          <span class="material-symbols-outlined ch-icon wa">chat</span>
          <div>
            <strong>WhatsApp Cloud API</strong>
            <p>Send approved Meta templates &amp; track delivery receipts.</p>
          </div>
        </a>
        <a routerLink="/broadcast/push" class="channel-card">
          <span class="material-symbols-outlined ch-icon push">notifications_active</span>
          <div>
            <strong>Push Notifications</strong>
            <p>Platform-managed OneSignal push notifications out of the box.</p>
          </div>
        </a>
        <a routerLink="/broadcast/in-app" class="channel-card">
          <span class="material-symbols-outlined ch-icon inapp">campaign</span>
          <div>
            <strong>In-App Alerts</strong>
            <p>Workspace bell &amp; banner alerts delivered directly inside the app.</p>
          </div>
        </a>
        <a routerLink="/broadcast/contacts" class="channel-card">
          <span class="material-symbols-outlined ch-icon contacts">contacts</span>
          <div>
            <strong>Contacts &amp; Lists</strong>
            <p>CSV upload, manual lists, and optional Store/Workforce contact sync.</p>
          </div>
        </a>
      </div>

      <div class="recent-card">
        <div class="card-head">
          <h3>Recent Campaigns</h3>
          <a routerLink="/broadcast/logs" class="link-btn">View All Logs</a>
        </div>
        <div class="table-wrap" *ngIf="summary?.recentCampaigns?.length; else emptyCampaigns">
          <table class="clean-table">
            <thead>
              <tr>
                <th>Channel</th>
                <th>Title</th>
                <th>Recipients</th>
                <th>Sent</th>
                <th>Failed</th>
                <th>Status</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let c of summary.recentCampaigns">
                <td><span class="pill">{{ c.channel }}</span></td>
                <td><strong>{{ c.title }}</strong></td>
                <td>{{ c.totalRecipients }}</td>
                <td style="color: #059669; font-weight: 600;">{{ c.sentCount }}</td>
                <td style="color: #dc2626; font-weight: 600;">{{ c.failedCount }}</td>
                <td><span class="status-badge" [class.ok]="c.status === 'Completed'" [class.fail]="c.status === 'Failed'">{{ c.status }}</span></td>
                <td>{{ c.createdAtUtc | date:'short' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <ng-template #emptyCampaigns>
          <div class="empty-box">No campaigns sent yet. Pick a channel above to send your first broadcast.</div>
        </ng-template>
      </div>
    </div>
  `,
  styles: [`
    .broadcast-page { padding: 0 0 24px; display: flex; flex-direction: column; gap: 18px; }
    .kpi-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; }
    .kpi-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px 18px; display: flex; flex-direction: column; gap: 4px; }
    .kpi-label { font-size: 12px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.4px; }
    .kpi-val { font-size: 24px; font-weight: 800; color: #0f172a; }
    .kpi-sub { font-size: 12px; color: #64748b; }
    .kpi-sub.ok { color: #059669; font-weight: 600; }
    .section-title { margin: 4px 0 0; font-size: 15px; font-weight: 800; color: #0f172a; }
    .channels-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
    .channel-card {
      background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px;
      display: flex; align-items: flex-start; gap: 12px; text-decoration: none; color: inherit; transition: all 0.15s;
    }
    .channel-card:hover { border-color: #0050e5; box-shadow: 0 4px 14px rgba(0,80,229,0.08); transform: translateY(-1px); }
    .channel-card strong { display: block; font-size: 14.5px; color: #0f172a; margin-bottom: 3px; }
    .channel-card p { margin: 0; font-size: 12.5px; color: #64748b; line-height: 1.4; }
    .ch-icon { font-size: 26px; padding: 10px; border-radius: 12px; }
    .ch-icon.email { background: #eff6ff; color: #2563eb; }
    .ch-icon.sms { background: #ecfdf5; color: #059669; }
    .ch-icon.wa { background: #f0fdf4; color: #16a34a; }
    .ch-icon.push { background: #fef3c7; color: #d97706; }
    .ch-icon.inapp { background: #f5f3ff; color: #7c3aed; }
    .ch-icon.contacts { background: #f1f5f9; color: #334155; }
    .recent-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; }
    .card-head { display: flex; justify-content: space-between; align-items: center; padding: 14px 18px; border-bottom: 1px solid #f1f5f9; }
    .card-head h3 { margin: 0; font-size: 15px; font-weight: 700; }
    .link-btn { font-size: 13px; font-weight: 700; color: #0050e5; text-decoration: none; }
    .table-wrap { overflow-x: auto; }
    .clean-table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .clean-table th, .clean-table td { padding: 11px 16px; border-bottom: 1px solid #f1f5f9; text-align: left; white-space: nowrap; }
    .clean-table th { font-size: 11px; text-transform: uppercase; color: #64748b; background: #f8fafc; }
    .pill { background: #eff6ff; color: #1d4ed8; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; }
    .status-badge { padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; background: #fef3c7; color: #b45309; }
    .status-badge.ok { background: #dcfce7; color: #15803d; }
    .status-badge.fail { background: #fee2e2; color: #b91c1c; }
    .empty-box { padding: 28px; text-align: center; color: #64748b; font-size: 13px; }
    @media (max-width: 960px) {
      .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .channels-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (max-width: 640px) {
      .kpi-grid, .channels-grid { grid-template-columns: 1fr; }
    }
  `]
})
export class BroadcastStudioComponent implements OnInit {
  summary: any = null;
  headerButtons: PageHeaderButton[] = [
    { text: 'Contacts & Lists', icon: 'contacts', routerLink: '/broadcast/contacts' },
    { text: 'Settings & DNS', icon: 'tune', routerLink: '/broadcast/settings', isPrimary: true }
  ];

  constructor(private readonly api: ApiService) {}

  ngOnInit(): void {
    this.api.get<any>('BroadcastApi/summary').subscribe({
      next: (res) => { this.summary = res?.data || null; }
    });
  }
}
