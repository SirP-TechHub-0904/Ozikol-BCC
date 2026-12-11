import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { MarketingPageHeaderComponent, MarketingHeaderAction } from './broadcast-page-header.component';

@Component({
  selector: 'app-broadcast-channel',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, MarketingPageHeaderComponent],
  template: `
    <div class="broadcast-page">
      <app-marketing-page-header
        [sectionLabel]="sectionLabel"
        [sectionRoute]="dashboardRoute"
        [icon]="channelIcon"
        [title]="channelTitle"
        [subtitle]="channelSubtitle"
        [actions]="headerActions"
      ></app-marketing-page-header>

      <div class="status-banner" [class.ok]="isChannelReady" [class.warn]="!isChannelReady">
        <div class="status-left">
          <span class="material-symbols-outlined">{{ isChannelReady ? 'verified' : 'info' }}</span>
          <span>{{ statusBannerText }}</span>
        </div>
        <a [routerLink]="settingsRoute" class="banner-link">Configure {{ sectionLabel }} &rarr;</a>
      </div>

      <div class="compose-card">
        <div class="form-grid">
          <div class="field">
            <label>Campaign Title (Internal)</label>
            <input type="text" [(ngModel)]="form.title" [placeholder]="'e.g. ' + channel + ' Promo Update'" />
          </div>

          <div class="field" *ngIf="channel !== 'Push' && channel !== 'InApp'">
            <label>Target Contact List (<a routerLink="/broadcast/contacts">Manage / Pull Contacts &nearr;</a>)</label>
            <select [(ngModel)]="form.contactListId">
              <option [ngValue]="null">-- Select a Contact List (optional) --</option>
              <option *ngFor="let l of lists" [ngValue]="l.id">{{ l.name }} ({{ l.contactCount }} contacts)</option>
            </select>
          </div>

          <div class="field full" *ngIf="channel === 'Email' || channel === 'WhatsApp'">
            <label>Or Manual Recipients (comma or new-line separated)</label>
            <textarea rows="2" [(ngModel)]="form.manualRecipients" [placeholder]="manualPlaceholder"></textarea>
          </div>

          <div class="field full" *ngIf="channel === 'Email'">
            <label>Email Subject *</label>
            <input type="text" [(ngModel)]="form.subject" placeholder="Enter email subject line..." />
          </div>

          <div class="field" *ngIf="channel === 'WhatsApp'">
            <label>Meta Approved Template Name *</label>
            <input type="text" [(ngModel)]="form.templateName" placeholder="e.g. hello_world or order_promo" />
          </div>

          <div class="field" *ngIf="channel === 'WhatsApp'">
            <label>Language Code</label>
            <input type="text" [(ngModel)]="form.languageCode" placeholder="en_US" />
          </div>

          <div class="field full" *ngIf="channel === 'WhatsApp'">
            <label>Template Body Variables (comma-separated for {{ '{{1}}' }}, {{ '{{2}}' }})</label>
            <input type="text" [(ngModel)]="waParamsRaw" placeholder="e.g. John, 20% OFF" />
          </div>

          <div class="field full" *ngIf="channel === 'Push' || channel === 'InApp'">
            <label>Click / Action URL (Optional)</label>
            <input type="text" [(ngModel)]="form.launchUrl" placeholder="https://... or /store" />
          </div>

          <div class="field full" *ngIf="channel !== 'WhatsApp'">
            <div class="label-row">
              <label>{{ channel === 'Email' ? 'Email Body (HTML supported) *' : 'Message Body *' }}</label>
            </div>
            <textarea rows="6" [(ngModel)]="form.body" [placeholder]="bodyPlaceholder"></textarea>
          </div>
        </div>

        <div class="actions-bar">
          <button type="button" class="btn-primary" [disabled]="sending" (click)="sendBroadcast()">
            <span class="material-symbols-outlined">send</span>
            {{ sending ? 'Sending...' : 'Send ' + channel }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .broadcast-page { padding: 0 0 24px; display: flex; flex-direction: column; gap: 16px; }
    .status-banner {
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
      padding: 12px 16px; border-radius: 12px; font-size: 13px; font-weight: 600;
    }
    .status-banner.ok { background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; }
    .status-banner.warn { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; }
    .status-left { display: flex; align-items: center; gap: 8px; }
    .banner-link { color: inherit; text-decoration: underline; font-weight: 700; }
    .compose-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 20px; }
    .form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
    .field { display: flex; flex-direction: column; gap: 6px; }
    .field.full { grid-column: 1 / -1; }
    .field label { font-size: 12.5px; font-weight: 700; color: #334155; }
    .field input, .field select, .field textarea {
      width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1px solid #cbd5e1;
      border-radius: 9px; font-size: 13.5px; font-family: inherit;
    }
    .label-row { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .sms-counter { font-size: 12px; font-weight: 700; color: #0050e5; background: #eff6ff; padding: 3px 10px; border-radius: 999px; }
    .actions-bar { margin-top: 18px; display: flex; justify-content: flex-end; }
    .btn-primary {
      display: inline-flex; align-items: center; gap: 7px; padding: 11px 20px; border: none; border-radius: 10px;
      background: #0050e5; color: #fff; font-size: 14px; font-weight: 700; cursor: pointer;
    }
    .btn-primary:disabled { opacity: 0.6; cursor: not-allowed; }
    @media (max-width: 640px) { .form-grid { grid-template-columns: 1fr; } .btn-primary { width: 100%; justify-content: center; } }
  `]
})
export class BroadcastChannelComponent implements OnInit {
  channel: 'Email' | 'WhatsApp' | 'Push' | 'InApp' = 'Email';
  settings: any = null;
  lists: any[] = [];
  sending = false;
  waParamsRaw = '';

  form = {
    title: '',
    subject: '',
    body: '',
    templateName: 'hello_world',
    languageCode: 'en_US',
    launchUrl: '',
    contactListId: null as string | null,
    manualRecipients: ''
  };

  constructor(private readonly route: ActivatedRoute, private readonly api: ApiService, private readonly toast: ToastService) {}

  ngOnInit(): void {
    this.route.data.subscribe(d => {
      this.channel = (d['channel'] || 'Email') as any;
      this.loadContext();
    });
    this.route.queryParams.subscribe(q => {
      if (q['subject']) this.form.subject = q['subject'];
      if (q['body']) this.form.body = q['body'];
    });
  }

  get sectionLabel(): string {
    return ({ Email: 'Email Marketing', WhatsApp: 'WhatsApp', Push: 'Push & In-App', InApp: 'Push & In-App' })[this.channel];
  }
  get dashboardRoute(): string {
    return ({ Email: '/broadcast/email/dashboard', WhatsApp: '/broadcast/whatsapp/dashboard', Push: '/broadcast/push-inapp/dashboard', InApp: '/broadcast/push-inapp/dashboard' })[this.channel];
  }
  get settingsRoute(): string {
    return ({ Email: '/broadcast/email/settings', WhatsApp: '/broadcast/whatsapp/settings', Push: '/broadcast/push-inapp/settings', InApp: '/broadcast/push-inapp/settings' })[this.channel];
  }
  get reportRoute(): string {
    return ({ Email: '/broadcast/email/report', WhatsApp: '/broadcast/whatsapp/report', Push: '/broadcast/push-inapp/report', InApp: '/broadcast/push-inapp/report' })[this.channel];
  }
  get headerActions(): MarketingHeaderAction[] {
    return [
      { label: 'Contacts & Lists', icon: 'contacts', routerLink: '/broadcast/contacts' },
      { label: 'Delivery Report', icon: 'history', routerLink: this.reportRoute },
      { label: 'Settings', icon: 'tune', routerLink: this.settingsRoute }
    ];
  }

  get channelIcon(): string {
    return ({ Email: 'mail', WhatsApp: 'chat', Push: 'notifications_active', InApp: 'campaign' })[this.channel];
  }
  get channelTitle(): string {
    return ({ Email: 'Compose & Send Email', WhatsApp: 'Send WhatsApp Template', Push: 'Push Notifications', InApp: 'In-App Alerts' })[this.channel];
  }
  get channelSubtitle(): string {
    return ({
      Email: 'Send emails via your configured Mailcow (20/day), ZohoMail, or Postmark sender.',
      WhatsApp: 'Dispatch Meta-approved WhatsApp Business Cloud API template messages.',
      Push: 'Deliver web & mobile push alerts powered by Platform OneSignal.',
      InApp: 'Send workspace bell & notification alerts directly inside the portal.'
    })[this.channel];
  }

  get manualPlaceholder(): string {
    return this.channel === 'Email' ? 'alice@example.com, bob@example.com' : '+447700900123, +2348012345678';
  }
  get bodyPlaceholder(): string {
    if (this.channel === 'Email') return '<h2>Hello!</h2><p>Write your email message here...</p>';
    return 'Write your notification message...';
  }

  get isChannelReady(): boolean {
    if (!this.settings) return false;
    switch (this.channel) {
      case 'Email':
        return this.settings.emailMode === 'MailcowDefault'
          ? !!this.settings.mailcowPlatformConfigured
          : (!!this.settings.fromEmail && (this.settings.hasPostmarkToken || this.settings.hasZeptoToken || !!this.settings.smtpHost));
      case 'WhatsApp':
        return !!this.settings.whatsAppEnabled && !!this.settings.whatsAppPhoneNumberId && !!this.settings.hasWhatsAppAccessToken;
      case 'Push':
        return !!this.settings.pushEnabled && !!this.settings.platformPushConfigured;
      case 'InApp':
        return !!this.settings.inAppEnabled;
    }
  }

  get statusBannerText(): string {
    if (!this.settings) return 'Loading channel status...';
    switch (this.channel) {
      case 'Email':
        return this.settings.emailMode === 'MailcowDefault'
          ? `Mailcow Default active (${this.settings.mailcowRemainingToday}/${this.settings.mailcowDailyLimit} emails remaining today) • Sender: ${this.settings.fromEmail || 'Platform fallback'}`
          : `${this.settings.emailMode} active • Sender: ${this.settings.fromEmail || 'Not set'}`;
      case 'WhatsApp':
        return this.settings.whatsAppEnabled ? 'Meta WhatsApp Cloud API connected.' : 'WhatsApp Cloud API is not enabled yet.';
      case 'Push':
        return this.settings.platformPushConfigured ? 'Managed by Platform OneSignal (Ready).' : 'Platform OneSignal is not configured in Central yet.';
      case 'InApp':
        return 'Platform In-App Notifications active (Ready).';
    }
  }

  loadContext(): void {
    this.api.get<any>('BroadcastSettingsApi').subscribe({ next: r => this.settings = r?.data || null });
    this.api.get<any>('BroadcastApi/lists').subscribe({ next: r => this.lists = r?.data || [] });
  }

  sendBroadcast(): void {
    if (this.channel !== 'WhatsApp' && !this.form.body?.trim()) {
      this.toast.error('Please enter a message body.');
      return;
    }
    this.sending = true;
    const payload = {
      channel: this.channel,
      title: this.form.title || `${this.channel} Campaign`,
      subject: this.form.subject,
      body: this.form.body,
      templateName: this.form.templateName,
      languageCode: this.form.languageCode,
      templateParams: this.waParamsRaw ? this.waParamsRaw.split(',').map(x => x.trim()).filter(Boolean) : [],
      launchUrl: this.form.launchUrl,
      contactListId: this.form.contactListId,
      manualRecipients: this.form.manualRecipients
    };

    this.api.post<any>('BroadcastApi/send', payload).subscribe({
      next: (res) => {
        this.sending = false;
        this.toast.success(res?.message || 'Dispatched successfully!');
        this.loadContext();
      },
      error: (err) => {
        this.sending = false;
        this.toast.error(err?.error?.message || 'Failed to send.');
      }
    });
  }
}
