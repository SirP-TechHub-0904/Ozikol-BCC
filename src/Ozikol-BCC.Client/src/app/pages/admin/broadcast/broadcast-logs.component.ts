import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { MarketingPageHeaderComponent, MarketingHeaderAction } from './broadcast-page-header.component';

@Component({
  selector: 'app-broadcast-logs',
  standalone: true,
  imports: [CommonModule, FormsModule, MarketingPageHeaderComponent],
  template: `
    <div class="broadcast-page">
      <app-marketing-page-header
        [sectionLabel]="sectionLabel"
        [sectionRoute]="dashboardRoute"
        icon="mark_email_read"
        [title]="pageTitle"
        [subtitle]="pageSubtitle"
        [actions]="headerActions"
      ></app-marketing-page-header>

      <div class="filter-bar">
        <select *ngIf="routeChannel === 'PushInApp'" [(ngModel)]="subChannel" (change)="loadLogs()">
          <option value="Push">Push Notifications</option>
          <option value="InApp">In-App Alerts</option>
        </select>
        <select [(ngModel)]="status" (change)="loadLogs()">
          <option value="All">All Statuses</option>
          <option value="Sent">Sent</option>
          <option value="Delivered">Delivered</option>
          <option value="Failed">Failed</option>
          <option value="SkippedOptOut">Skipped (Opt-Out)</option>
        </select>
        <input type="text" [(ngModel)]="search" (keyup.enter)="loadLogs()" placeholder="Search recipient or details..." />
        <button type="button" class="btn-primary" (click)="loadLogs()">Refresh</button>
      </div>

      <div class="card">
        <div class="table-wrap" *ngIf="logs.length > 0; else emptyLogs">
          <table class="clean-table">
            <thead>
              <tr>
                <th>Campaign</th>
                <th>Recipient</th>
                <th>Provider</th>
                <th>Status</th>
                <th>Details</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let l of logs">
                <td>{{ l.campaignTitle || '—' }}</td>
                <td><strong>{{ l.recipient }}</strong></td>
                <td>{{ l.provider }}</td>
                <td><span class="status-badge" [class.ok]="l.status === 'Sent' || l.status === 'Delivered'" [class.fail]="l.status === 'Failed'">{{ l.status }}</span></td>
                <td class="err-cell">{{ l.errorMessage || l.providerMessageId || '—' }}</td>
                <td>{{ l.createdAtUtc | date:'short' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <ng-template #emptyLogs>
          <div class="empty-box">No {{ sectionLabel }} delivery logs yet.</div>
        </ng-template>
      </div>
    </div>
  `,
  styles: [`
    .broadcast-page { padding: 0 0 24px; display: flex; flex-direction: column; gap: 16px; }
    .filter-bar { display: flex; gap: 10px; flex-wrap: wrap; background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px; }
    .filter-bar select, .filter-bar input { padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; }
    .filter-bar input { flex: 1; min-width: 180px; }
    .btn-primary { padding: 9px 16px; border: none; border-radius: 8px; background: #0050e5; color: #fff; font-weight: 700; cursor: pointer; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; }
    .table-wrap { overflow-x: auto; }
    .clean-table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .clean-table th, .clean-table td { padding: 11px 14px; border-bottom: 1px solid #f1f5f9; text-align: left; }
    .clean-table th { font-size: 11px; text-transform: uppercase; color: #64748b; background: #f8fafc; }
    .err-cell { max-width: 260px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: #64748b; }
    .status-badge { padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 700; background: #fef3c7; color: #b45309; }
    .status-badge.ok { background: #dcfce7; color: #15803d; }
    .status-badge.fail { background: #fee2e2; color: #b91c1c; }
    .empty-box { padding: 28px; text-align: center; color: #64748b; font-size: 13px; }
  `]
})
export class BroadcastLogsComponent implements OnInit {
  routeChannel: 'Email' | 'WhatsApp' | 'PushInApp' = 'Email';
  subChannel: 'Push' | 'InApp' = 'Push';
  status = 'All';
  search = '';
  logs: any[] = [];

  constructor(private readonly api: ApiService, private readonly route: ActivatedRoute) {}

  ngOnInit(): void {
    this.route.data.subscribe(d => {
      if (d['channel']) this.routeChannel = d['channel'];
      this.loadLogs();
    });
    this.route.queryParams.subscribe(q => {
      if (q['channel'] === 'Email' || q['channel'] === 'WhatsApp') {
        this.routeChannel = q['channel'];
      }
      if (q['status']) {
        this.status = q['status'];
      }
      if (q['search'] !== undefined) {
        this.search = q['search'];
      }
      this.loadLogs();
    });
  }

  get sectionLabel(): string {
    return ({ Email: 'Email Marketing', WhatsApp: 'WhatsApp', PushInApp: 'Push & In-App' })[this.routeChannel];
  }
  get dashboardRoute(): string {
    return ({ Email: '/broadcast/email/dashboard', WhatsApp: '/broadcast/whatsapp/dashboard', PushInApp: '/broadcast/push-inapp/dashboard' })[this.routeChannel];
  }
  get pageTitle(): string {
    return `${this.sectionLabel} Delivery Report`;
  }
  get pageSubtitle(): string {
    return `Delivery status, provider responses, and error details for ${this.sectionLabel}.`;
  }
  get headerActions(): MarketingHeaderAction[] {
    return [{ label: 'Dashboard', icon: 'space_dashboard', routerLink: this.dashboardRoute }];
  }

  loadLogs(): void {
    const effectiveChannel = this.routeChannel === 'PushInApp' ? this.subChannel : this.routeChannel;
    const q = `channel=${encodeURIComponent(effectiveChannel)}&status=${encodeURIComponent(this.status)}&search=${encodeURIComponent(this.search || '')}&pageSize=100`;
    this.api.get<any>(`BroadcastApi/logs?${q}`).subscribe({
      next: r => { this.logs = r?.data?.items || []; }
    });
  }
}
