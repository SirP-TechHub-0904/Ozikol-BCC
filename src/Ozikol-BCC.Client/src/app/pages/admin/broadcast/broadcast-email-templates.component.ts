import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { MarketingPageHeaderComponent, MarketingHeaderAction } from './broadcast-page-header.component';

@Component({
  selector: 'app-broadcast-email-templates',
  standalone: true,
  imports: [CommonModule, FormsModule, MarketingPageHeaderComponent],
  template: `
    <div class="broadcast-page">
      <app-marketing-page-header
        sectionLabel="Email Marketing"
        sectionRoute="/broadcast/email/dashboard"
        icon="drafts"
        title="Email Templates"
        subtitle="Manage reusable email templates and launch them directly in Email Compose."
        [actions]="headerActions"
      ></app-marketing-page-header>

      <div class="card">
        <div class="card-head">
          <h3>Saved Email Templates</h3>
          <span class="sub">{{ templates.length }} template(s)</span>
        </div>

        <div class="tpl-grid" *ngIf="templates.length > 0; else emptyTpl">
          <div class="tpl-card" *ngFor="let t of templates">
            <div class="tpl-top">
              <strong>{{ t.name || t.eventType || 'Email Template' }}</strong>
              <span class="pill">{{ t.category || 'Email' }}</span>
            </div>
            <div class="tpl-subj">Subject: {{ t.subject || '—' }}</div>
            <div class="tpl-actions">
              <button type="button" class="btn-primary sm" (click)="useInCompose(t)">Use in Compose</button>
            </div>
          </div>
        </div>

        <ng-template #emptyTpl>
          <div class="empty-box">No email templates loaded yet. You can compose rich HTML emails directly in Email Compose.</div>
        </ng-template>
      </div>
    </div>
  `,
  styles: [`
    .broadcast-page { padding: 0 0 24px; display: flex; flex-direction: column; gap: 16px; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 20px; display: flex; flex-direction: column; gap: 14px; }
    .card-head { display: flex; justify-content: space-between; align-items: center; }
    .card-head h3 { margin: 0; font-size: 15px; font-weight: 700; }
    .sub { font-size: 12.5px; color: #64748b; }
    .tpl-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
    .tpl-card { border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px; display: flex; flex-direction: column; gap: 8px; background: #f8fafc; }
    .tpl-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .tpl-subj { font-size: 12.5px; color: #475569; flex: 1; }
    .pill { background: #eff6ff; color: #1d4ed8; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; }
    .btn-primary { padding: 8px 14px; border: none; border-radius: 8px; background: #0050e5; color: #fff; font-size: 12.5px; font-weight: 700; cursor: pointer; }
    .empty-box { padding: 28px; text-align: center; color: #64748b; font-size: 13px; }
    @media (max-width: 900px) { .tpl-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 600px) { .tpl-grid { grid-template-columns: 1fr; } }
  `]
})
export class BroadcastEmailTemplatesComponent implements OnInit {
  templates: any[] = [];

  headerActions: MarketingHeaderAction[] = [
    { label: 'Compose & Send', icon: 'edit_square', routerLink: '/broadcast/email', primary: true }
  ];

  constructor(private readonly api: ApiService, private readonly router: Router, private readonly toast: ToastService) {}

  ngOnInit(): void {
    this.api.get<any>('MessageTemplatesApi').subscribe({
      next: (r) => {
        const list = r?.data || [];
        this.templates = Array.isArray(list) ? list.filter((t: any) => !t.channel || String(t.channel).toLowerCase().includes('email') || t.channel === 0) : [];
      },
      error: () => { this.templates = []; }
    });
  }

  useInCompose(t: any): void {
    this.router.navigate(['/broadcast/email'], {
      queryParams: {
        subject: t.subject || '',
        body: t.body || t.htmlContent || ''
      }
    });
    this.toast.success('Template loaded into Email Compose.');
  }
}
