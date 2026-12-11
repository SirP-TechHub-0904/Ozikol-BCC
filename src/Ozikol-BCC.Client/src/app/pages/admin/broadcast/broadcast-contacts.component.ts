import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { MarketingPageHeaderComponent, MarketingHeaderAction } from './broadcast-page-header.component';

@Component({
  selector: 'app-broadcast-contacts',
  standalone: true,
  imports: [CommonModule, FormsModule, MarketingPageHeaderComponent],
  template: `
    <div class="broadcast-page">
      <app-marketing-page-header
        sectionLabel="Marketing Studio"
        sectionRoute="/broadcast/email/dashboard"
        icon="contacts"
        title="Contacts &amp; Lists"
        subtitle="Manage standalone subscriber lists, import CSVs, or pull contacts from your active platform features."
        [actions]="headerButtons"
      ></app-marketing-page-header>

      <div class="layout-grid">
        <!-- Left: Lists -->
        <div class="card">
          <div class="card-head"><h3>Contact Lists</h3></div>
          <div class="create-row">
            <input type="text" [(ngModel)]="newListName" placeholder="New list name (e.g. VIP Customers)..." />
            <button type="button" class="btn-primary sm" (click)="createList()">Create</button>
          </div>

          <div class="list-items">
            <div *ngFor="let l of lists" class="list-item" [class.active]="selectedList?.id === l.id" (click)="selectList(l)">
              <div>
                <strong>{{ l.name }}</strong>
                <div class="list-meta">{{ l.contactCount }} total &bull; {{ l.emailCount }} email &bull; {{ l.whatsAppCount }} WA</div>
              </div>
              <button type="button" class="icon-del" (click)="deleteList(l, $event)" title="Delete List">
                <span class="material-symbols-outlined">delete</span>
              </button>
            </div>
            <div class="empty-box" *ngIf="lists.length === 0">No lists yet. Create one above.</div>
          </div>
        </div>

        <!-- Right: Selected List Contacts & Active Feature Import -->
        <div class="card" *ngIf="selectedList; else pickList">
          <div class="card-head wrap">
            <div>
              <h3>{{ selectedList.name }}</h3>
              <span class="sub-meta">{{ totalContacts }} subscriber(s)</span>
            </div>
            <div class="sync-actions">
              <label class="btn-outline sm upload-lbl">
                <span class="material-symbols-outlined">upload_file</span> Import CSV
                <input type="file" accept=".csv" hidden (change)="onCsvSelected($event)" />
              </label>
              <button type="button" class="btn-primary sm" (click)="showImportPanel = !showImportPanel">
                <span class="material-symbols-outlined">sync</span>
                {{ showImportPanel ? 'Hide Feature Import' : 'Pull from Active Features' }}
              </button>
            </div>
          </div>

          <!-- Active Features Contact Import Panel -->
          <div class="import-panel" *ngIf="showImportPanel">
            <div class="import-head">
              <strong>Pull Contacts from Active Features</strong>
              <span class="sub-meta">Deduplicated automatically &bull; existing opt-outs are preserved</span>
            </div>
            <div class="sources-grid" *ngIf="syncSources.length > 0; else noSources">
              <div class="source-card" *ngFor="let s of syncSources">
                <div class="source-top">
                  <span class="material-symbols-outlined src-icon">{{ s.icon }}</span>
                  <div>
                    <strong>{{ s.label }}</strong>
                    <div class="sub-meta">{{ s.count }} available</div>
                  </div>
                </div>
                <select *ngIf="s.supportsDays" [(ngModel)]="sourceDays[s.key]">
                  <option [ngValue]="0">All Customers</option>
                  <option [ngValue]="30">Last 30 Days</option>
                  <option [ngValue]="90">Last 90 Days</option>
                </select>
                <select *ngIf="s.filters?.length > 0" [(ngModel)]="sourceFilter[s.key]">
                  <option value="">All {{ s.label }}</option>
                  <option *ngFor="let f of s.filters" [value]="f.id">{{ f.label }}</option>
                </select>
                <button type="button" class="btn-outline sm" [disabled]="syncing || s.count === 0" (click)="syncSource(s)">
                  {{ syncing ? 'Pulling...' : 'Pull into List' }}
                </button>
              </div>
            </div>
            <ng-template #noSources>
              <div class="sub-meta">No active feature contact sources detected.</div>
            </ng-template>
          </div>

          <!-- Add Single Contact -->
          <div class="add-contact-row">
            <input type="text" [(ngModel)]="newContact.fullName" placeholder="Full Name" />
            <input type="email" [(ngModel)]="newContact.email" placeholder="Email" />
            <input type="text" [(ngModel)]="newContact.phoneNumber" placeholder="Phone (+44... / +234...)" />
            <button type="button" class="btn-primary sm" (click)="addContact()">Add</button>
          </div>

          <div class="search-row">
            <input type="text" [(ngModel)]="search" (keyup.enter)="loadContacts()" placeholder="Search name, email, phone..." />
            <button type="button" class="btn-outline sm" (click)="loadContacts()">Search</button>
          </div>

          <div class="table-wrap">
            <table class="clean-table" *ngIf="contacts.length > 0; else emptyContacts">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Phone / WhatsApp</th>
                  <th>Source</th>
                  <th>Opt-Outs</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let c of contacts">
                  <td><strong>{{ c.fullName || '—' }}</strong></td>
                  <td>{{ c.email || '—' }}</td>
                  <td>{{ c.phoneNumber || c.whatsAppNumber || '—' }}</td>
                  <td><span class="pill">{{ c.sourceModule }}</span></td>
                  <td class="opt-cell">
                    <label><input type="checkbox" [checked]="c.emailOptOut" (change)="toggleOptOut(c, 'emailOptOut', $event)" /> Email</label>
                    <label><input type="checkbox" [checked]="c.whatsAppOptOut" (change)="toggleOptOut(c, 'whatsAppOptOut', $event)" /> WA</label>
                  </td>
                  <td>
                    <button type="button" class="icon-del" (click)="deleteContact(c)">
                      <span class="material-symbols-outlined">close</span>
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
            <ng-template #emptyContacts>
              <div class="empty-box">No contacts in this list yet. Add manually, upload a CSV, or click <strong>Pull from Active Features</strong>.</div>
            </ng-template>
          </div>
        </div>

        <ng-template #pickList>
          <div class="card empty-box">Select or create a Contact List on the left to manage subscribers.</div>
        </ng-template>
      </div>
    </div>
  `,
  styles: [`
    .broadcast-page { padding: 0 0 24px; display: flex; flex-direction: column; gap: 16px; }
    .layout-grid { display: grid; grid-template-columns: 320px minmax(0, 1fr); gap: 16px; align-items: start; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; overflow: hidden; }
    .card-head { padding: 14px 18px; border-bottom: 1px solid #f1f5f9; display: flex; justify-content: space-between; align-items: center; gap: 10px; }
    .card-head.wrap { flex-wrap: wrap; }
    .card-head h3 { margin: 0; font-size: 15px; font-weight: 700; }
    .sub-meta { font-size: 12px; color: #64748b; }
    .import-panel { padding: 14px 16px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; display: flex; flex-direction: column; gap: 12px; }
    .import-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 13px; }
    .sources-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 10px; }
    .source-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; display: flex; flex-direction: column; gap: 8px; }
    .source-top { display: flex; align-items: center; gap: 8px; }
    .src-icon { color: #0050e5; background: #eff6ff; padding: 7px; border-radius: 8px; font-size: 20px; }
    .source-card select { width: 100%; padding: 7px 9px; border: 1px solid #cbd5e1; border-radius: 7px; font-size: 12.5px; }
    .create-row, .add-contact-row, .search-row { display: flex; gap: 8px; padding: 12px 16px; border-bottom: 1px solid #f1f5f9; flex-wrap: wrap; }
    .create-row input, .add-contact-row input, .search-row input {
      flex: 1; min-width: 130px; padding: 8px 11px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px;
    }
    .sync-actions { display: flex; gap: 8px; flex-wrap: wrap; }
    .btn-primary, .btn-outline {
      display: inline-flex; align-items: center; gap: 5px; border-radius: 8px; font-size: 12.5px; font-weight: 700; cursor: pointer; text-decoration: none;
    }
    .btn-primary { background: #0050e5; color: #fff; border: none; padding: 8px 14px; }
    .btn-outline { background: #fff; color: #0f172a; border: 1px solid #cbd5e1; padding: 7px 12px; }
    .btn-outline .material-symbols-outlined, .btn-primary .material-symbols-outlined { font-size: 16px; }
    .list-items { display: flex; flex-direction: column; }
    .list-item { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; border-bottom: 1px solid #f1f5f9; cursor: pointer; }
    .list-item.active { background: #eff6ff; border-left: 3px solid #0050e5; }
    .list-meta { font-size: 11.5px; color: #64748b; margin-top: 2px; }
    .icon-del { background: transparent; border: none; color: #94a3b8; cursor: pointer; padding: 4px; }
    .icon-del:hover { color: #dc2626; }
    .table-wrap { overflow-x: auto; }
    .clean-table { width: 100%; border-collapse: collapse; font-size: 13px; }
    .clean-table th, .clean-table td { padding: 10px 14px; border-bottom: 1px solid #f1f5f9; text-align: left; }
    .clean-table th { font-size: 11px; text-transform: uppercase; color: #64748b; background: #f8fafc; }
    .pill { background: #f1f5f9; color: #334155; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 700; }
    .opt-cell { display: flex; gap: 8px; font-size: 12px; white-space: nowrap; }
    .empty-box { padding: 28px; text-align: center; color: #64748b; font-size: 13px; }
    @media (max-width: 900px) { .layout-grid { grid-template-columns: 1fr; } }
  `]
})
export class BroadcastContactsComponent implements OnInit {
  lists: any[] = [];
  selectedList: any = null;
  contacts: any[] = [];
  totalContacts = 0;
  newListName = '';
  search = '';
  syncSources: any[] = [];
  showImportPanel = true;
  sourceFilter: Record<string, string> = {};
  sourceDays: Record<string, number> = { 'store-customers': 0 };
  syncing = false;
  newContact = { fullName: '', email: '', phoneNumber: '' };

  headerButtons: MarketingHeaderAction[] = [
    { label: 'Email', icon: 'mail', routerLink: '/broadcast/email' },
    { label: 'WhatsApp', icon: 'chat', routerLink: '/broadcast/whatsapp' }
  ];

  constructor(private readonly api: ApiService, private readonly toast: ToastService) {}

  ngOnInit(): void {
    this.loadLists();
    this.api.get<any>('BroadcastApi/sync-sources').subscribe({
      next: (r) => {
        this.syncSources = r?.data?.sources || [];
      }
    });
  }

  loadLists(): void {
    this.api.get<any>('BroadcastApi/lists').subscribe({
      next: (r) => {
        this.lists = r?.data || [];
        if (this.lists.length > 0 && !this.selectedList) {
          this.selectList(this.lists[0]);
        }
      }
    });
  }

  selectList(l: any): void {
    this.selectedList = l;
    this.loadContacts();
  }

  loadContacts(): void {
    if (!this.selectedList) return;
    this.api.get<any>(`BroadcastApi/lists/${this.selectedList.id}/contacts?search=${encodeURIComponent(this.search || '')}`).subscribe({
      next: (r) => {
        this.contacts = r?.data?.items || [];
        this.totalContacts = r?.data?.total || 0;
      }
    });
  }

  createList(): void {
    if (!this.newListName.trim()) return;
    this.api.post<any>('BroadcastApi/lists', { name: this.newListName.trim() }).subscribe({
      next: (r) => {
        this.newListName = '';
        this.toast.success('List created.');
        this.loadLists();
        if (r?.data) this.selectList(r.data);
      }
    });
  }

  deleteList(l: any, e: Event): void {
    e.stopPropagation();
    if (!confirm(`Delete list "${l.name}" and its contacts?`)) return;
    this.api.delete<any>(`BroadcastApi/lists/${l.id}`).subscribe({
      next: () => {
        if (this.selectedList?.id === l.id) { this.selectedList = null; this.contacts = []; }
        this.loadLists();
      }
    });
  }

  addContact(): void {
    if (!this.selectedList) return;
    this.api.post<any>(`BroadcastApi/lists/${this.selectedList.id}/contacts`, this.newContact).subscribe({
      next: () => {
        this.newContact = { fullName: '', email: '', phoneNumber: '' };
        this.toast.success('Contact added.');
        this.loadContacts();
        this.loadLists();
      },
      error: (err) => this.toast.error(err?.error?.message || 'Failed to add contact.')
    });
  }

  deleteContact(c: any): void {
    this.api.delete<any>(`BroadcastApi/contacts/${c.id}`).subscribe({
      next: () => { this.loadContacts(); this.loadLists(); }
    });
  }

  toggleOptOut(c: any, field: string, ev: any): void {
    const body: any = {};
    body[field] = !!ev.target.checked;
    this.api.patch<any>(`BroadcastApi/contacts/${c.id}/opt-out`, body).subscribe({
      next: () => this.toast.success('Opt-out preference saved.')
    });
  }

  syncSource(s: any): void {
    if (!this.selectedList) return;
    this.syncing = true;
    const payload = {
      source: s.key,
      filterId: this.sourceFilter[s.key] || null,
      days: s.supportsDays ? (this.sourceDays[s.key] || null) : null
    };
    this.api.post<any>(`BroadcastApi/lists/${this.selectedList.id}/sync`, payload).subscribe({
      next: (r) => {
        this.syncing = false;
        this.toast.success(r?.message || 'Contacts synced.');
        this.loadContacts();
        this.loadLists();
      },
      error: (err) => {
        this.syncing = false;
        this.toast.error(err?.error?.message || 'Sync failed.');
      }
    });
  }

  onCsvSelected(ev: any): void {
    const file: File = ev.target?.files?.[0];
    if (!file || !this.selectedList) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      if (lines.length === 0) return;
      const start = lines[0].toLowerCase().includes('email') || lines[0].toLowerCase().includes('name') ? 1 : 0;
      const contacts = lines.slice(start).map(line => {
        const cols = line.split(',').map(c => c.trim().replace(/^"|"$/g, ''));
        return { fullName: cols[0] || '', email: cols[1] || '', phoneNumber: cols[2] || '', whatsAppNumber: cols[3] || cols[2] || '', tags: cols[4] || '' };
      });
      this.api.post<any>(`BroadcastApi/lists/${this.selectedList.id}/import-csv`, { contacts }).subscribe({
        next: (r) => { this.toast.success(r?.message || 'CSV imported.'); this.loadContacts(); this.loadLists(); },
        error: (err) => this.toast.error(err?.error?.message || 'CSV import failed.')
      });
    };
    reader.readAsText(file);
  }
}
