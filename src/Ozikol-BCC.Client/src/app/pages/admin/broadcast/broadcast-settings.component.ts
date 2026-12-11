import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { MarketingPageHeaderComponent, MarketingHeaderAction } from './broadcast-page-header.component';

@Component({
  selector: 'app-broadcast-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MarketingPageHeaderComponent],
  template: `
    <div class="broadcast-page">
      <app-marketing-page-header
        [sectionLabel]="sectionLabel"
        [sectionRoute]="dashboardRoute"
        [icon]="pageIcon"
        [title]="pageTitle"
        [subtitle]="pageSubtitle"
        [actions]="headerActions"
      ></app-marketing-page-header>

      <!-- EMAIL SETTINGS ONLY (Mailcow 20/day + ZohoMail [Pending] + Postmark [Pending]) -->
      <div class="card" *ngIf="channel === 'email'">
        <div class="sub-tab-strip">
          <button type="button" class="sub-tab-btn" [class.active]="emailTab === 'mailcow'" (click)="emailTab = 'mailcow'; settings.emailMode = 'MailcowDefault'">
            <span class="material-symbols-outlined">dns</span> Mailcow (Built-In &bull; 20/day)
          </button>
          <button type="button" class="sub-tab-btn" [class.active]="emailTab === 'zohomail'" (click)="emailTab = 'zohomail'">
            <span class="material-symbols-outlined">mark_email_read</span> ZohoMail <span class="pending-tag">Pending</span>
          </button>
          <button type="button" class="sub-tab-btn" [class.active]="emailTab === 'postmark'" (click)="emailTab = 'postmark'">
            <span class="material-symbols-outlined">bolt</span> Postmark <span class="pending-tag">Pending</span>
          </button>
        </div>

        <ng-container *ngIf="emailTab === 'mailcow'">
          <div class="status-grid">
            <div class="status-box" [class.ok]="domainEmailConfig?.isFullyProvisioned">
              <div class="status-box-head">
                <span class="material-symbols-outlined">{{ domainEmailConfig?.isFullyProvisioned ? 'verified' : 'pending' }}</span>
                <div>
                  <strong>Email Configuration Status</strong>
                  <div class="sub" *ngIf="customDomain">
                    Domain: <code>{{ customDomain }}</code> &bull;
                    <strong>{{ domainEmailConfig?.isFullyProvisioned ? 'Mail Server Active' : 'Setup In Progress / Pending DNS' }}</strong>
                  </div>
                  <div class="sub" *ngIf="!customDomain">No custom domain connected yet in Domain Settings.</div>
                </div>
              </div>
              <a routerLink="/settings/console/custom-domain" class="btn-outline sm">Manage in Domain Settings &nearr;</a>
            </div>

            <div class="status-box ok">
              <div class="status-box-head">
                <span class="material-symbols-outlined">speed</span>
                <div>
                  <strong>Daily Send Quota: 20 Emails / Day</strong>
                  <div class="sub">{{ settings.mailcowRemainingToday ?? 20 }} of {{ settings.mailcowDailyLimit ?? 20 }} emails remaining today.</div>
                </div>
              </div>
              <span class="badge ok">Built-In</span>
            </div>
          </div>

          <div class="sub-box">
            <div class="dns-head">
              <div>
                <strong>Configured Sender Emails (From Domain Settings)</strong>
                <p class="sub">Select one of your already-configured Mailcow mailboxes to send Email campaigns from.</p>
              </div>
              <button type="button" class="btn-outline sm" (click)="loadDomainEmailStatus()" [disabled]="loadingDomainMail">
                {{ loadingDomainMail ? 'Refreshing...' : 'Refresh Mailboxes' }}
              </button>
            </div>

            <div class="mailbox-list" *ngIf="configuredMailboxes.length > 0; else noMailboxes">
              <label *ngFor="let m of configuredMailboxes" class="mailbox-item" [class.active]="settings.fromEmail === m.email">
                <input type="radio" name="mailcowSender" [value]="m.email" [(ngModel)]="settings.fromEmail" />
                <div>
                  <strong>{{ m.email }}</strong>
                  <span class="sub" *ngIf="m.name"> &bull; {{ m.name }}</span>
                </div>
                <span class="badge ok" *ngIf="settings.fromEmail === m.email">Selected</span>
              </label>
            </div>
            <ng-template #noMailboxes>
              <div class="sub" style="padding: 8px 0;">
                No custom mailboxes found yet for <code>{{ customDomain || 'your domain' }}</code>.
                Create a mailbox in <a routerLink="/settings/console/custom-domain">Domain Settings</a>, or use the platform fallback sender.
              </div>
            </ng-template>
          </div>

          <div class="form-grid">
            <div class="field">
              <label>Sender Display Name (From Name)</label>
              <input type="text" [(ngModel)]="settings.fromName" placeholder="e.g. Souvlaki Station" />
            </div>
            <div class="field">
              <label>Reply-To Email</label>
              <input type="email" [(ngModel)]="settings.replyToEmail" placeholder="support@yourdomain.com" />
            </div>
          </div>

          <div class="footer-actions">
            <div class="test-group">
              <input type="email" [(ngModel)]="testRecipient" placeholder="Test email address..." />
              <button type="button" class="btn-outline" (click)="testChannel('Email')">Test Email</button>
            </div>
            <button type="button" class="btn-primary" (click)="saveEmail()">Save Email Settings</button>
          </div>
        </ng-container>

        <div class="pending-card" *ngIf="emailTab === 'zohomail'">
          <span class="material-symbols-outlined">schedule</span>
          <h4>ZohoMail / ZeptoMail Setup — Pending</h4>
          <p>We will configure ZohoMail / ZeptoMail with the exact same DNS verification table &amp; API key pattern as Domain Settings next.</p>
        </div>

        <div class="pending-card" *ngIf="emailTab === 'postmark'">
          <span class="material-symbols-outlined">schedule</span>
          <h4>Postmark Setup — Pending</h4>
          <p>We will configure Postmark with the exact same DNS verification table &amp; Server Token pattern as Domain Settings next.</p>
        </div>
      </div>

      <!-- WHATSAPP SETTINGS ONLY -->
      <div class="card" *ngIf="channel === 'whatsapp'">
        <h3>Meta WhatsApp Business Cloud API (<a href="https://developers.facebook.com/apps/" target="_blank">Meta Developer Portal &nearr;</a>)</h3>
        <div class="form-grid">
          <div class="field full"><label><input type="checkbox" [(ngModel)]="settings.whatsAppEnabled" /> Enable WhatsApp Marketing</label></div>
          <div class="field"><label>Phone Number ID</label><input type="text" [(ngModel)]="settings.whatsAppPhoneNumberId" /></div>
          <div class="field"><label>WhatsApp Business Account ID (WABA)</label><input type="text" [(ngModel)]="settings.whatsAppWabaId" /></div>
          <div class="field full">
            <label>Permanent Access Token</label>
            <div class="secret-row">
              <input [type]="showSecret['whatsapp'] ? 'text' : 'password'" [(ngModel)]="settings.whatsAppAccessToken" />
              <button type="button" class="eye-btn" (click)="toggleReveal('whatsapp', 'whatsAppAccessToken')"><span class="material-symbols-outlined">{{ showSecret['whatsapp'] ? 'visibility_off' : 'visibility' }}</span></button>
            </div>
          </div>
          <div class="field"><label>Webhook Verify Token</label><input type="text" [(ngModel)]="settings.whatsAppWebhookVerifyToken" /></div>
          <div class="field"><label>Webhook Callback URL (Copy to Meta)</label><input type="text" [value]="settings.whatsAppWebhookUrl" readonly /></div>
        </div>
        <div class="footer-actions">
          <div class="test-group">
            <input type="text" [(ngModel)]="testRecipient" placeholder="Test WhatsApp number..." />
            <button type="button" class="btn-outline" (click)="testChannel('WhatsApp')">Test WhatsApp</button>
          </div>
          <button type="button" class="btn-primary" (click)="saveWhatsApp()">Save WhatsApp Settings</button>
        </div>
      </div>

      <!-- PUSH & IN-APP SETTINGS ONLY -->
      <div class="card" *ngIf="channel === 'push'">
        <h3>Platform-Managed Push (OneSignal) &amp; In-App Alerts</h3>
        <p class="sub">Push Notifications and In-App Alerts are powered by the platform out of the box — no external API keys required from you.</p>
        <div class="form-grid">
          <div class="field"><label><input type="checkbox" [(ngModel)]="settings.pushEnabled" /> Enable Web/Mobile Push ({{ settings.platformPushConfigured ? 'Platform OneSignal Ready' : 'Not Configured in Central' }})</label></div>
          <div class="field"><label><input type="checkbox" [(ngModel)]="settings.inAppEnabled" /> Enable In-App Workspace Alerts (Ready)</label></div>
          <div class="field"><label>In-App Retention (Days)</label><input type="number" [(ngModel)]="settings.inAppDefaultRetentionDays" /></div>
        </div>
        <div class="footer-actions">
          <button type="button" class="btn-outline" (click)="testChannel('Push')">Test Push Notification</button>
          <button type="button" class="btn-primary" (click)="savePushInApp()">Save Push &amp; In-App Settings</button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .broadcast-page { padding: 0 0 24px; display: flex; flex-direction: column; gap: 16px; }
    .sub-tab-strip { display: flex; gap: 8px; overflow-x: auto; flex-wrap: wrap; padding-bottom: 12px; border-bottom: 1px solid #f1f5f9; }
    .sub-tab-btn { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border-radius: 9px; border: 1px solid #e2e8f0; background: #f8fafc; color: #334155; font-size: 13px; font-weight: 700; cursor: pointer; white-space: nowrap; }
    .sub-tab-btn.active { background: #eff6ff; border-color: #0050e5; color: #0050e5; }
    .pending-tag { font-size: 10.5px; padding: 2px 7px; border-radius: 999px; background: #fef3c7; color: #b45309; font-weight: 700; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 20px; display: flex; flex-direction: column; gap: 14px; }
    .card h3 { margin: 0; font-size: 16px; font-weight: 800; }
    .sub { margin: 0; font-size: 13px; color: #64748b; }
    .status-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .status-box { border: 1px solid #fde68a; background: #fffbeb; border-radius: 12px; padding: 14px; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
    .status-box.ok { border-color: #a7f3d0; background: #ecfdf5; }
    .status-box-head { display: flex; align-items: flex-start; gap: 10px; }
    .mailbox-list { display: flex; flex-direction: column; gap: 8px; margin-top: 6px; }
    .mailbox-item { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 10px; background: #fff; cursor: pointer; }
    .mailbox-item.active { border-color: #0050e5; background: #eff6ff; }
    .pending-card { border: 1px dashed #cbd5e1; border-radius: 12px; padding: 32px 20px; text-align: center; color: #64748b; background: #f8fafc; }
    .pending-card .material-symbols-outlined { font-size: 32px; color: #94a3b8; }
    .pending-card h4 { margin: 8px 0 4px; color: #0f172a; font-size: 15px; }
    .form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
    .field { display: flex; flex-direction: column; gap: 6px; }
    .field.full { grid-column: 1 / -1; }
    .field label { font-size: 12.5px; font-weight: 700; color: #334155; }
    .field input, .field select { width: 100%; box-sizing: border-box; padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13.5px; }
    .secret-row { display: flex; gap: 6px; }
    .eye-btn { padding: 0 10px; border: 1px solid #cbd5e1; border-radius: 8px; background: #f8fafc; cursor: pointer; display: inline-flex; align-items: center; }
    .sub-box { border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px; background: #f8fafc; display: flex; flex-direction: column; gap: 8px; }
    .dns-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    .badge { padding: 2px 9px; border-radius: 999px; font-size: 11px; font-weight: 700; background: #fef3c7; color: #b45309; margin-left: auto; }
    .badge.ok { background: #dcfce7; color: #15803d; }
    .mode-cards, .sms-wallet-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .mode-card { border: 1.5px solid #e2e8f0; border-radius: 12px; padding: 14px; cursor: pointer; }
    .mode-card.active { border-color: #0050e5; background: #eff6ff; }
    .mode-card p { margin: 4px 0 0; font-size: 12.5px; color: #475569; }
    .inline-form { display: flex; gap: 8px; }
    .inline-form input { flex: 1; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; }
    .footer-actions { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding-top: 8px; border-top: 1px solid #f1f5f9; }
    .test-group { display: flex; gap: 8px; flex-wrap: wrap; }
    .test-group input { padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; }
    .btn-primary { padding: 10px 18px; border: none; border-radius: 9px; background: #0050e5; color: #fff; font-weight: 700; cursor: pointer; }
    .btn-outline { padding: 8px 14px; border: 1px solid #cbd5e1; border-radius: 9px; background: #fff; color: #0f172a; font-weight: 700; cursor: pointer; text-decoration: none; display: inline-flex; align-items: center; }
    .btn-outline.sm { padding: 6px 12px; font-size: 12.5px; }
    @media (max-width: 720px) { .form-grid, .mode-cards, .sms-wallet-grid, .status-grid { grid-template-columns: 1fr; } .btn-primary { width: 100%; } }
  `]
})
export class BroadcastSettingsComponent implements OnInit {
  channel: 'email' | 'whatsapp' | 'push' = 'email';
  emailTab: 'mailcow' | 'zohomail' | 'postmark' = 'mailcow';
  settings: any = {};
  showSecret: Record<string, boolean> = {};
  testRecipient = '';

  customDomain = localStorage.getItem('tenant_custom_domain') || '';
  domainEmailConfig: any = null;
  configuredMailboxes: { email: string; name?: string }[] = [];
  loadingDomainMail = false;

  constructor(private readonly api: ApiService, private readonly toast: ToastService, private readonly route: ActivatedRoute) {}

  ngOnInit(): void {
    this.route.data.subscribe(d => {
      if (d['channel']) this.channel = d['channel'];
    });
    this.route.queryParams.subscribe(q => {
      const t = q['tab'];
      if (t === 'email' || t === 'whatsapp' || t === 'push') this.channel = t;
    });
    this.load();
    this.loadDomainEmailStatus();
  }

  get sectionLabel(): string {
    return ({ email: 'Email Marketing', whatsapp: 'WhatsApp', push: 'Push & In-App' })[this.channel];
  }
  get dashboardRoute(): string {
    return ({ email: '/broadcast/email/dashboard', whatsapp: '/broadcast/whatsapp/dashboard', push: '/broadcast/push-inapp/dashboard' })[this.channel];
  }
  get pageIcon(): string {
    return ({ email: 'mail', whatsapp: 'chat', push: 'notifications_active' })[this.channel];
  }
  get pageTitle(): string {
    return ({ email: 'Email Settings', whatsapp: 'WhatsApp Cloud API Settings', push: 'Push & In-App Settings' })[this.channel];
  }
  get pageSubtitle(): string {
    return ({
      email: 'Configure your Email sender (Mailcow 20/day from Domain Settings, ZohoMail, or Postmark).',
      whatsapp: 'Connect your Meta WhatsApp Business Cloud API credentials and webhook.',
      push: 'Manage platform OneSignal Push and In-App notification preferences.'
    })[this.channel];
  }
  get headerActions(): MarketingHeaderAction[] {
    return [{ label: 'Dashboard', icon: 'space_dashboard', routerLink: this.dashboardRoute }];
  }

  load(): void {
    this.api.get<any>('BroadcastSettingsApi').subscribe({
      next: (r) => {
        this.settings = r?.data || {};
      }
    });
  }

  loadDomainEmailStatus(): void {
    this.loadingDomainMail = true;
    this.api.get<any>('DashboardApi/tenant-info').subscribe({
      next: (res) => {
        const info = res?.data || res?.Data || res;
        this.customDomain = info?.customDomain || this.customDomain || '';
        if (!this.customDomain) {
          this.loadingDomainMail = false;
          this.domainEmailConfig = null;
          this.configuredMailboxes = [];
          return;
        }
        const cleanDomain = this.customDomain.replace(/^https?:\/\//i, '').replace(/\/+$/, '').trim();
        this.api.get<any>(`DashboardApi/domain-email-config?domain=${encodeURIComponent(cleanDomain)}`).subscribe({
          next: (r) => {
            this.loadingDomainMail = false;
            const data = r?.data || r?.Data;
            this.domainEmailConfig = data || null;
            const rawList = Array.isArray(data?.mailboxes) ? data.mailboxes : [];
            this.configuredMailboxes = rawList.map((m: any) => ({
              email: m.email || m.emailAddress || m.EmailAddress,
              name: m.name || m.displayName || m.DisplayName || m.localPart || ''
            })).filter((m: any) => !!m.email);

            if (!this.settings.fromEmail && this.configuredMailboxes.length > 0) {
              this.settings.fromEmail = this.configuredMailboxes[0].email;
            }
          },
          error: () => { this.loadingDomainMail = false; }
        });
      },
      error: () => { this.loadingDomainMail = false; }
    });
  }

  toggleReveal(field: string, prop: string): void {
    if (this.showSecret[field]) { this.showSecret[field] = false; return; }
    this.api.post<any>('BroadcastSettingsApi/reveal-secret', { field }).subscribe({
      next: (r) => {
        if (r?.data?.value) this.settings[prop] = r.data.value;
        this.showSecret[field] = true;
      }
    });
  }

  saveEmail(): void {
    this.api.put<any>('BroadcastSettingsApi/email', this.settings).subscribe({
      next: (r) => { this.toast.success(r?.message || 'Email settings saved.'); this.load(); },
      error: (e) => this.toast.error(e?.error?.message || 'Failed to save.')
    });
  }

  saveWhatsApp(): void {
    this.api.put<any>('BroadcastSettingsApi/whatsapp', this.settings).subscribe({
      next: (r) => { this.toast.success(r?.message || 'WhatsApp saved.'); this.load(); },
      error: (e) => this.toast.error(e?.error?.message || 'Failed to save.')
    });
  }

  savePushInApp(): void {
    this.api.put<any>('BroadcastSettingsApi/push-inapp', this.settings).subscribe({
      next: (r) => { this.toast.success(r?.message || 'Push & In-App saved.'); this.load(); },
      error: (e) => this.toast.error(e?.error?.message || 'Failed to save.')
    });
  }

  testChannel(channel: string): void {
    this.api.post<any>('BroadcastSettingsApi/test-channel', { channel, recipient: this.testRecipient }).subscribe({
      next: (r) => this.toast.success(r?.message || `${channel} test succeeded!`),
      error: (e) => this.toast.error(e?.error?.message || `${channel} test failed.`)
    });
  }
}
