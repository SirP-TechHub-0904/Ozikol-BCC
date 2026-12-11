import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { canEditSubRole } from '../../../core/utils/user-role.utils';
import { PageHeaderComponent, PageHeaderButton } from '../../../shared/components/page-header/page-header.component';

@Component({
  selector: 'app-store-inventory-details',
  standalone: true,
  imports: [CommonModule, RouterModule, PageHeaderComponent],
  template: `
    <div class="store-page">
      <app-page-header
        eyebrow="STORE / INVENTORY DETAILS"
        icon="receipt_long"
        [title]="item ? item.productTitle : 'Inventory Entry Details'"
        [subtitle]="item ? ('Reference: ' + (item.referenceCode || item.id)) : 'Loading purchase details, audit trail, and item history...'"
        [buttons]="headerButtons"
      ></app-page-header>

      <div class="details-grid" *ngIf="item">
        <div class="card">
          <h3>Purchase Summary</h3>
          <div class="kv-grid">
            <div><span class="lbl">Reference ID</span><strong>{{ item.referenceCode || ('INV-' + (item.id | slice:0:8)) }}</strong></div>
            <div><span class="lbl">Category</span><strong>{{ item.categoryName || 'Uncategorized' }}</strong></div>
            <div><span class="lbl">Description</span><strong>{{ item.productTitle }}</strong></div>
            <div><span class="lbl">Quantity &amp; Unit</span><strong>{{ item.quantityDelta }} {{ item.unitOfMeasure || 'Piece' }}</strong></div>
            <div><span class="lbl">Amount Paid</span><strong>{{ item.totalCost | number:'1.2-2' }}</strong></div>
            <div><span class="lbl">Paid From</span><strong>{{ formatFunding(item.fundingSource) }}</strong></div>
            <div><span class="lbl">Date &amp; Time Bought</span><strong>{{ (item.purchasedAtUtc || item.createdAtUtc) | date:'medium' }}</strong></div>
            <div class="full"><span class="lbl">Note / Supplier</span><strong>{{ item.notes || '-' }}</strong></div>
            <div class="full" *ngIf="item.invoiceImageUrl">
              <span class="lbl">Invoice / Receipt Image</span>
              <a [href]="item.invoiceImageUrl" target="_blank">
                <img [src]="item.invoiceImageUrl" alt="Invoice Image" class="invoice-img" />
              </a>
            </div>
            <div><span class="lbl">Added By</span><strong>{{ item.recordedBy || '-' }} ({{ item.createdAtUtc | date:'short' }})</strong></div>
            <div><span class="lbl">Last Edited By</span><strong>{{ item.lastEditedBy ? (item.lastEditedBy + ' (' + (item.lastEditedAtUtc | date:'short') + ')') : 'Never edited' }}</strong></div>
          </div>
        </div>

        <div class="card">
          <h3>Audit Log ({{ auditEntries.length }})</h3>
          <div class="audit-timeline">
            <div class="audit-entry" *ngFor="let ev of auditEntries">
              <div class="audit-head">
                <span class="action-badge" [class.edit]="ev.action === 'Edited'">{{ ev.action }}</span>
                <strong>{{ ev.actor }}</strong>
                <span class="muted">{{ ev.timestampUtc | date:'medium' }}</span>
              </div>
              <div class="audit-reason" *ngIf="ev.reason">Reason: {{ ev.reason }}</div>
              <div class="audit-diff" *ngIf="ev.before">
                <div><strong>Before:</strong> {{ ev.before.itemName }} &middot; {{ ev.before.quantity }} {{ ev.before.unitOfMeasure }} &middot; {{ ev.before.totalCost | number:'1.2-2' }} ({{ formatFunding(ev.before.fundingSource) }})</div>
                <div><strong>After:</strong> {{ ev.after?.itemName }} &middot; {{ ev.after?.quantity }} {{ ev.after?.unitOfMeasure }} &middot; {{ ev.after?.totalCost | number:'1.2-2' }} ({{ formatFunding(ev.after?.fundingSource) }})</div>
              </div>
            </div>
            <div class="empty-cell" *ngIf="auditEntries.length === 0">No audit entries recorded.</div>
          </div>
        </div>
      </div>

      <div class="card" *ngIf="item">
        <div class="history-head">
          <div>
            <h3>All Purchase History for "{{ item.productTitle }}"</h3>
            <p class="muted">Every time this item was bought across all dates.</p>
          </div>
          <div class="history-totals">
            <span>Times Bought: <strong>{{ itemPurchaseCount }}</strong></span>
            <span>Total Qty: <strong>{{ itemTotalQuantity }}</strong></span>
            <span>Total Spent: <strong>{{ itemTotalSpent | number:'1.2-2' }}</strong></span>
          </div>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>S/N</th>
                <th>Reference ID</th>
                <th>Date &amp; Time Bought</th>
                <th>Qty &amp; Unit</th>
                <th>Amount</th>
                <th>Paid From</th>
                <th>Note</th>
                <th>Added By</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let h of itemHistory; let i = index" [class.current-row]="h.id === item.id">
                <td>{{ i + 1 }}</td>
                <td class="mono">{{ h.referenceCode || ('INV-' + (h.id | slice:0:8)) }}</td>
                <td>{{ (h.purchasedAtUtc || h.createdAtUtc) | date:'medium' }}</td>
                <td>{{ h.quantityDelta }} {{ h.unitOfMeasure || 'Piece' }}</td>
                <td><strong>{{ h.totalCost | number:'1.2-2' }}</strong></td>
                <td>{{ formatFunding(h.fundingSource) }}</td>
                <td>{{ h.notes || '-' }}</td>
                <td>{{ h.recordedBy || '-' }}</td>
                <td><a [routerLink]="['/store/console/inventory/details', h.id]" class="btn-log">View</a></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .store-page { padding: 0; width: 100%; box-sizing: border-box; }
    .details-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 1rem; margin-bottom: 1rem; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 1.15rem; margin-bottom: 1rem; }
    .card h3 { margin: 0 0 0.85rem; font-size: 1.05rem; }
    .kv-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 0.85rem; }
    .kv-grid div.full { grid-column: 1 / -1; }
    .lbl { display: block; font-size: 0.78rem; color: #64748b; }
    .audit-timeline { display: flex; flex-direction: column; gap: 0.65rem; max-height: 360px; overflow-y: auto; }
    .audit-entry { border: 1px solid #e2e8f0; border-radius: 8px; padding: 0.75rem; background: #f8fafc; }
    .audit-head { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; font-size: 0.85rem; }
    .action-badge { background: #dcfce7; color: #166534; padding: 0.15rem 0.5rem; border-radius: 6px; font-weight: 700; font-size: 0.74rem; }
    .action-badge.edit { background: #fef3c7; color: #92400e; }
    .audit-reason { font-size: 0.83rem; margin-top: 0.3rem; font-weight: 600; }
    .audit-diff { font-size: 0.8rem; color: #475569; margin-top: 0.3rem; line-height: 1.45; }
    .history-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; flex-wrap: wrap; margin-bottom: 0.85rem; }
    .history-totals { display: flex; gap: 1rem; flex-wrap: wrap; background: #f8fafc; padding: 0.5rem 0.85rem; border-radius: 8px; border: 1px solid #e2e8f0; font-size: 0.88rem; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 0.86rem; }
    th, td { text-align: left; padding: 0.6rem 0.75rem; border-bottom: 1px solid #e2e8f0; }
    th { background: #f8fafc; color: #475569; }
    .current-row { background: #eff6ff; }
    .mono { font-family: monospace; font-size: 0.8rem; }
    .muted { color: #64748b; margin: 0; font-size: 0.85rem; }
    .btn-log { background: #f8fafc; color: #334155; border: 1px solid #cbd5e1; padding: 0.25rem 0.6rem; border-radius: 6px; text-decoration: none; font-weight: 600; font-size: 0.78rem; }
    .empty-cell { color: #64748b; padding: 1rem; text-align: center; }
    .invoice-img { margin-top: 0.4rem; max-height: 220px; border-radius: 8px; border: 1px solid #cbd5e1; object-fit: contain; display: block; }
  `]
})
export class StoreInventoryDetailsComponent implements OnInit {
  item: any = null;
  itemHistory: any[] = [];
  itemTotalSpent = 0;
  itemTotalQuantity = 0;
  itemPurchaseCount = 0;
  auditEntries: any[] = [];
  lockInventoryEdits = true;
  canToggleInventoryLock = false;

  constructor(private route: ActivatedRoute, private api: ApiService, private toast: ToastService) {}

  get canEdit(): boolean {
    return canEditSubRole('Store.Inventory');
  }

  get headerButtons(): PageHeaderButton[] {
    const btns: PageHeaderButton[] = [
      { text: 'Back to Inventory', icon: 'arrow_back', routerLink: '/store/console/inventory' }
    ];
    if (this.item && this.canEdit && !this.lockInventoryEdits) {
      btns.push({
        text: 'Edit Purchase',
        icon: 'edit',
        routerLink: `/store/console/inventory/edit/${this.item.id}`,
        isPrimary: true
      });
    }
    return btns;
  }

  ngOnInit(): void {
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) this.loadDetails(id);
    });
  }

  loadDetails(id: string): void {
    this.api.get<any>(`ProductsApi/inventory-movements/${id}`).subscribe({
      next: (res) => {
        const d = res?.data ?? res;
        this.item = d?.item || null;
        this.itemHistory = d?.itemHistory || [];
        this.itemTotalSpent = d?.itemTotalSpent ?? 0;
        this.itemTotalQuantity = d?.itemTotalQuantity ?? 0;
        this.itemPurchaseCount = d?.itemPurchaseCount ?? 0;
        this.lockInventoryEdits = !!d?.lockInventoryEdits;
        this.canToggleInventoryLock = !!d?.canToggleInventoryLock;
        try {
          this.auditEntries = this.item?.editHistoryJson ? JSON.parse(this.item.editHistoryJson) : [];
        } catch {
          this.auditEntries = [];
        }
      },
      error: (err) => this.toast.error(err?.error?.message || 'Unable to load inventory details.')
    });
  }

  formatFunding(src: string | null): string {
    if (src === 'CashDrawer') return 'Cash Drawer';
    if (src === 'Bank') return 'Business Bank';
    if (src === 'External' || src === 'OwnerCapital') return 'External / Owner';
    return src || '-';
  }
}
