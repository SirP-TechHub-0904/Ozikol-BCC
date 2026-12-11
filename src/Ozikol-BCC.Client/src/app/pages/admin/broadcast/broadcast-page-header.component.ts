import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';

export interface MarketingHeaderAction {
  label: string;
  icon: string;
  routerLink?: string;
  queryParams?: Record<string, string>;
  primary?: boolean;
}

@Component({
  selector: 'app-marketing-page-header',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    <div class="page-header">
      <div class="header-left">
        <div class="breadcrumb">
          <a routerLink="/admin/dashboard">Command Center</a>
          <span class="sep">/</span>
          <a [routerLink]="sectionRoute">{{ sectionLabel }}</a>
          <span class="sep">/</span>
          <span class="current">{{ title }}</span>
        </div>
        <div class="title-row">
          <span class="material-symbols-outlined header-icon">{{ icon }}</span>
          <h1>{{ title }}</h1>
          <span class="badge-suite">SUITE: MARKETING</span>
        </div>
        <p class="subtitle" *ngIf="subtitle">{{ subtitle }}</p>
      </div>
      <div class="header-actions" *ngIf="actions.length > 0">
        <a
          *ngFor="let a of actions"
          [routerLink]="a.routerLink"
          [queryParams]="a.queryParams"
          [class]="a.primary ? 'btn-header-primary' : 'btn-header-outline'"
        >
          <span class="material-symbols-outlined">{{ a.icon }}</span>
          <span>{{ a.label }}</span>
        </a>
      </div>
    </div>
  `,
  styles: [`
    .page-header {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 18px 22px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.02);
    }
    .header-left { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
    .breadcrumb {
      display: flex; align-items: center; gap: 6px; flex-wrap: wrap;
      font-size: 12.5px; font-weight: 600; color: #64748b;
    }
    .breadcrumb a { color: #0050e5; text-decoration: none; }
    .breadcrumb a:hover { text-decoration: underline; }
    .breadcrumb .sep { color: #cbd5e1; }
    .breadcrumb .current { color: #334155; }
    .title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .header-icon { font-size: 24px; color: #0050e5; }
    h1 { margin: 0; font-size: 22px; font-weight: 800; color: #0f172a; line-height: 1.2; }
    .badge-suite {
      font-size: 11px; font-weight: 800; letter-spacing: 0.5px;
      padding: 4px 10px; border-radius: 999px;
      background: #eff6ff; color: #0050e5; border: 1px solid #bfdbfe;
    }
    .subtitle { margin: 2px 0 0; font-size: 13px; color: #64748b; }
    .header-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .btn-header-outline, .btn-header-primary {
      display: inline-flex; align-items: center; gap: 6px; padding: 9px 15px;
      border-radius: 10px; font-size: 13px; font-weight: 700; text-decoration: none; white-space: nowrap;
    }
    .btn-header-outline { border: 1px solid #cbd5e1; background: #fff; color: #0f172a; }
    .btn-header-outline:hover { border-color: #0050e5; color: #0050e5; }
    .btn-header-primary { border: 1px solid #0050e5; background: #0050e5; color: #fff; }
    .btn-header-primary:hover { background: #003ebd; }
    .btn-header-outline .material-symbols-outlined,
    .btn-header-primary .material-symbols-outlined { font-size: 17px; }
    @media (max-width: 640px) {
      .page-header { padding: 14px 16px; }
      h1 { font-size: 18px; }
      .header-actions { width: 100%; }
      .btn-header-outline, .btn-header-primary { flex: 1; justify-content: center; }
    }
  `]
})
export class MarketingPageHeaderComponent {
  @Input() sectionLabel = 'Marketing Studio';
  @Input() sectionRoute = '/broadcast/email/dashboard';
  @Input() icon = 'campaign';
  @Input() title = '';
  @Input() subtitle = '';
  @Input() actions: MarketingHeaderAction[] = [];
}
