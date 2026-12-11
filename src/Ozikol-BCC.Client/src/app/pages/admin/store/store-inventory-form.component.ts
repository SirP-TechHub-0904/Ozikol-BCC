import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { PageHeaderComponent, PageHeaderButton } from '../../../shared/components/page-header/page-header.component';

@Component({
  selector: 'app-store-inventory-form',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, PageHeaderComponent],
  template: `
    <div class="store-page">
      <app-page-header
        eyebrow="STORE / INVENTORY"
        [icon]="isEdit ? 'edit_note' : 'add_shopping_cart'"
        [title]="isEdit ? 'Edit Inventory Purchase' : 'Add Inventory Purchase'"
        [subtitle]="isEdit ? 'Update purchase details. Every change is logged with your user identity and reason.' : 'Pick an Inventory Category and enter a short description of what was bought.'"
        [buttons]="headerButtons"
      ></app-page-header>

      <div class="form-card">
        <div class="saved-picker" *ngIf="!isEdit && filteredSavedItems.length > 0">
          <div class="picker-head">
            <label class="picker-label">Quick-Pick Saved Item (Prevents Spelling Mistakes)</label>
            <span class="hint">Selecting a saved item auto-fills its exact Category, Description, and usual Unit so all weekly purchases stay grouped together.</span>
          </div>
          <select [(ngModel)]="selectedSavedTitle" (change)="onSelectSavedItem()" class="saved-select">
            <option value="">-- Choose an existing item (or type a new Description below) --</option>
            <option *ngFor="let s of filteredSavedItems" [value]="s.title">
              {{ s.title }} {{ s.categoryName ? '[' + s.categoryName + '] ' : '' }}({{ s.defaultUnit }} &middot; bought {{ s.purchaseCount }}x)
            </option>
          </select>
        </div>

        <div class="form-grid">
          <label class="full">Inventory Category
            <div class="cat-row">
              <select [(ngModel)]="form.bcpInventoryCategoryId" class="cat-select">
                <option [ngValue]="null">-- Uncategorized --</option>
                <option *ngFor="let c of categories" [ngValue]="c.id">{{ c.name }}</option>
              </select>
              <input type="text" [(ngModel)]="newCatName" placeholder="Or quick-add category..." class="cat-new-input" />
              <button type="button" class="btn-cat-add" (click)="quickAddCategory()">+ Add</button>
            </div>
          </label>

          <label class="full">Description {{ form.bcpInventoryCategoryId ? '(optional if same as category)' : '*' }}
            <input type="text" [(ngModel)]="form.itemName" placeholder="e.g. Fresh Chicken Wings, Sesame Burger Bread, Ketchup 5L" list="savedTitleSuggestions" />
            <datalist id="savedTitleSuggestions">
              <option *ngFor="let s of savedItems" [value]="s.title"></option>
            </datalist>
          </label>

          <label>Quantity *
            <input type="number" min="1" [(ngModel)]="form.quantity" />
          </label>

          <label>Unit / Pack
            <select [(ngModel)]="form.unitOfMeasure">
              <option value="Carton">Carton</option>
              <option value="Bag (kg)">Bag (kg)</option>
              <option value="Pack">Pack</option>
              <option value="Kg">Kg</option>
              <option value="Litre">Litre</option>
              <option value="Crate">Crate</option>
              <option value="Box">Box</option>
              <option value="Dozen">Dozen</option>
              <option value="Piece">Piece</option>
              <option value="Unknown">Unknown</option>
            </select>
          </label>

          <label>Amount Bought (Total Paid) *
            <input type="number" min="0" step="0.01" [(ngModel)]="form.totalPurchaseCost" placeholder="0.00" />
          </label>

          <label>Paid From
            <select [(ngModel)]="form.fundingSource">
              <option value="CashDrawer">Cash Drawer</option>
              <option value="Bank">Business Bank</option>
              <option value="External">External / Owner Pocket</option>
            </select>
          </label>

          <label class="full">Date &amp; Time Bought
            <input type="datetime-local" [(ngModel)]="form.purchasedAtLocal" />
          </label>

          <label class="full">Note / Supplier
            <input type="text" [(ngModel)]="form.notes" placeholder="Market, supplier name, receipt #, or remarks" />
          </label>

          <div class="full invoice-upload-box">
            <span class="upload-title">Invoice / Receipt Image (Optional)</span>
            <div class="upload-controls">
              <input type="file" accept="image/*" (change)="onInvoiceFileSelected($event)" [disabled]="uploadingInvoice" />
              <span class="hint" *ngIf="uploadingInvoice">Uploading invoice image...</span>
              <button *ngIf="form.invoiceImageUrl" type="button" class="btn-remove-img" (click)="form.invoiceImageUrl = ''">Remove</button>
            </div>
            <div class="invoice-preview" *ngIf="form.invoiceImageUrl">
              <a [href]="form.invoiceImageUrl" target="_blank">
                <img [src]="form.invoiceImageUrl" alt="Invoice / Receipt Preview" />
              </a>
            </div>
          </div>

          <label class="full" *ngIf="isEdit">Reason for Edit *
            <input type="text" [(ngModel)]="form.editReason" placeholder="Explain why this entry is being edited" />
          </label>
        </div>

        <div class="form-actions">
          <a routerLink="/store/console/inventory" class="btn-secondary">Cancel</a>
          <button type="button" class="btn-primary" (click)="submit()" [disabled]="saving || loading">
            {{ saving ? 'Saving...' : (isEdit ? 'Save Edit & Log' : 'Save Purchase') }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .store-page { padding: 0; width: 100%; box-sizing: border-box; }
    .form-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 1.5rem; width: 100%; box-sizing: border-box; }
    .saved-picker { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 1rem; margin-bottom: 1.25rem; }
    .picker-head { margin-bottom: 0.5rem; }
    .picker-label { display: block; font-weight: 700; font-size: 0.9rem; color: #0f172a; }
    .hint { font-size: 0.8rem; color: #64748b; }
    .saved-select { width: 100%; padding: 0.55rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; font-size: 0.9rem; }
    .cat-row { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    .cat-select { flex: 1; min-width: 200px; }
    .cat-new-input { min-width: 180px; }
    .btn-cat-add { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; padding: 0.5rem 0.85rem; border-radius: 8px; cursor: pointer; font-weight: 600; }
    .invoice-upload-box { grid-column: 1 / -1; background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 10px; padding: 0.9rem; display: flex; flex-direction: column; gap: 0.5rem; }
    .upload-title { font-size: 0.86rem; font-weight: 600; color: #1e293b; }
    .upload-controls { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; }
    .btn-remove-img { background: #fef2f2; color: #dc2626; border: 1px solid #fecaca; padding: 0.3rem 0.65rem; border-radius: 6px; cursor: pointer; font-size: 0.8rem; font-weight: 600; }
    .invoice-preview img { max-height: 160px; border-radius: 8px; border: 1px solid #cbd5e1; object-fit: contain; }
    .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
    .form-grid label { display: flex; flex-direction: column; gap: 0.35rem; font-size: 0.86rem; font-weight: 600; color: #1e293b; }
    .form-grid label.full { grid-column: 1 / -1; }
    .form-grid input, .form-grid select { padding: 0.55rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 8px; font-weight: 400; font-size: 0.92rem; }
    .form-actions { display: flex; justify-content: flex-end; gap: 0.75rem; margin-top: 1.5rem; padding-top: 1rem; border-top: 1px solid #e2e8f0; }
    .btn-primary { background: #1d4ed8; color: #fff; border: none; padding: 0.55rem 1.25rem; border-radius: 8px; cursor: pointer; font-weight: 600; }
    .btn-secondary { background: #f1f5f9; color: #0f172a; border: 1px solid #cbd5e1; padding: 0.55rem 1.1rem; border-radius: 8px; text-decoration: none; font-weight: 600; }
  `]
})
export class StoreInventoryFormComponent implements OnInit {
  isEdit = false;
  entryId: string | null = null;
  loading = false;
  saving = false;
  uploadingInvoice = false;

  categories: any[] = [];
  newCatName = '';
  savedItems: any[] = [];
  selectedSavedTitle = '';

  form: any = {
    bcpInventoryCategoryId: null,
    itemName: '',
    quantity: 1,
    unitOfMeasure: 'Carton',
    totalPurchaseCost: null,
    fundingSource: 'CashDrawer',
    purchasedAtLocal: '',
    notes: '',
    invoiceImageUrl: '',
    editReason: ''
  };

  headerButtons: PageHeaderButton[] = [
    { text: 'Back to Inventory', icon: 'arrow_back', routerLink: '/store/console/inventory' }
  ];

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private api: ApiService,
    private toast: ToastService
  ) {}

  get filteredSavedItems(): any[] {
    if (!this.form.bcpInventoryCategoryId) return this.savedItems;
    return this.savedItems.filter(s => !s.categoryId || s.categoryId === this.form.bcpInventoryCategoryId);
  }

  ngOnInit(): void {
    this.entryId = this.route.snapshot.paramMap.get('id');
    this.isEdit = !!this.entryId;
    this.form.purchasedAtLocal = this.toLocalDatetimeInput();

    this.loadCategories();
    this.loadSavedItems();
    if (this.isEdit && this.entryId) {
      this.loadEntry(this.entryId);
    }
  }

  loadCategories(): void {
    this.api.get<any>('ProductsApi/inventory-categories').subscribe({
      next: (res) => {
        const d = res?.data ?? res;
        this.categories = Array.isArray(d) ? d : [];
      },
      error: () => {}
    });
  }

  quickAddCategory(): void {
    if (!this.newCatName.trim()) return;
    this.api.post<any>('ProductsApi/inventory-categories', { name: this.newCatName.trim() }).subscribe({
      next: (res) => {
        const cat = res?.data ?? res;
        this.newCatName = '';
        this.toast.success('Category added.');
        this.loadCategories();
        if (cat?.id) {
          this.form.bcpInventoryCategoryId = cat.id;
        }
      },
      error: (err) => this.toast.error(err?.error?.message || 'Unable to add category.')
    });
  }

  private toLocalDatetimeInput(dt?: string): string {
    const d = dt ? new Date(dt) : new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }

  loadSavedItems(): void {
    this.api.get<any>('ProductsApi/inventory-items').subscribe({
      next: (res) => {
        const d = res?.data ?? res;
        this.savedItems = Array.isArray(d) ? d : [];
      },
      error: () => {}
    });
  }

  loadEntry(id: string): void {
    this.loading = true;
    this.api.get<any>(`ProductsApi/inventory-movements/${id}`).subscribe({
      next: (res) => {
        this.loading = false;
        const item = (res?.data ?? res)?.item;
        if (!item) {
          this.toast.error('Inventory entry not found.');
          this.router.navigate(['/store/console/inventory']);
          return;
        }
        this.form = {
          bcpInventoryCategoryId: item.bcpInventoryCategoryId || null,
          itemName: item.productTitle || '',
          quantity: item.quantityDelta || 1,
          unitOfMeasure: item.unitOfMeasure || 'Piece',
          totalPurchaseCost: item.totalCost ?? 0,
          fundingSource: item.fundingSource || 'CashDrawer',
          purchasedAtLocal: this.toLocalDatetimeInput(item.purchasedAtUtc || item.createdAtUtc),
          notes: item.notes || '',
          invoiceImageUrl: item.invoiceImageUrl || '',
          editReason: ''
        };
      },
      error: (err) => {
        this.loading = false;
        this.toast.error(err?.error?.message || 'Unable to load inventory entry.');
        this.router.navigate(['/store/console/inventory']);
      }
    });
  }

  onSelectSavedItem(): void {
    const found = this.savedItems.find(s => s.title === this.selectedSavedTitle);
    if (found) {
      this.form.itemName = found.title;
      this.form.unitOfMeasure = found.defaultUnit || 'Piece';
      this.form.fundingSource = found.defaultFunding || 'CashDrawer';
      if (found.categoryId) {
        this.form.bcpInventoryCategoryId = found.categoryId;
      }
    }
  }

  onInvoiceFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input?.files?.[0];
    if (!file) return;

    const fd = new FormData();
    fd.append('file', file);
    fd.append('folder', 'store-inventory-invoices');

    this.uploadingInvoice = true;
    this.api.post<any>('ProductsApi/upload-media', fd).subscribe({
      next: (res) => {
        this.uploadingInvoice = false;
        const d = res?.data ?? res;
        this.form.invoiceImageUrl = d?.url || d?.secureUrl || d?.fileUrl || '';
        if (this.form.invoiceImageUrl) {
          this.toast.success('Invoice image uploaded.');
        } else {
          this.toast.warning('Upload succeeded, but no URL was returned.');
        }
      },
      error: (err) => {
        this.uploadingInvoice = false;
        this.toast.error(err?.error?.message || 'Unable to upload invoice image.');
      }
    });
  }

  submit(): void {
    let itemName = (this.form.itemName || '').trim();
    if (!itemName && this.form.bcpInventoryCategoryId) {
      const cat = this.categories.find(c => c.id === this.form.bcpInventoryCategoryId);
      if (cat?.name) itemName = cat.name;
    }
    if (!itemName) {
      this.toast.warning('Select an Inventory Category or enter a Description.');
      return;
    }
    if (!this.form.quantity || Number(this.form.quantity) <= 0) {
      this.toast.warning('Enter a positive quantity.');
      return;
    }
    if (this.isEdit && !this.form.editReason?.trim()) {
      this.toast.warning('Please enter a reason for this edit.');
      return;
    }

    this.saving = true;
    const purchasedAtUtc = this.form.purchasedAtLocal ? new Date(this.form.purchasedAtLocal).toISOString() : null;
    const payload = {
      productId: null,
      bcpInventoryCategoryId: this.form.bcpInventoryCategoryId || null,
      itemName,
      unitOfMeasure: this.form.unitOfMeasure,
      purchasedAtUtc,
      movementType: 'MarketPurchase',
      quantity: Number(this.form.quantity),
      totalPurchaseCost: this.form.totalPurchaseCost !== null && this.form.totalPurchaseCost !== '' ? Number(this.form.totalPurchaseCost) : 0,
      fundingSource: this.form.fundingSource,
      notes: this.form.notes?.trim() || null,
      invoiceImageUrl: this.form.invoiceImageUrl?.trim() || null,
      editReason: this.form.editReason?.trim() || null
    };

    const req$ = this.isEdit && this.entryId
      ? this.api.put<any>(`ProductsApi/inventory-movements/${this.entryId}`, payload)
      : this.api.post<any>('ProductsApi/inventory-adjust', payload);

    req$.subscribe({
      next: () => {
        this.saving = false;
        this.toast.success(this.isEdit ? 'Inventory entry updated and logged.' : 'Inventory purchase saved.');
        this.router.navigate(['/store/console/inventory']);
      },
      error: (err) => {
        this.saving = false;
        this.toast.error(err?.error?.message || 'Unable to save inventory entry.');
      }
    });
  }
}
