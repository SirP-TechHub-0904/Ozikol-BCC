import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { PageHeaderComponent, PageHeaderButton } from '../../../shared/components/page-header/page-header.component';

@Component({
  selector: 'app-store-expense-form',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, PageHeaderComponent],
  template: `
    <div class="store-page">
      <app-page-header
        eyebrow="STORE / EXPENSES"
        icon="payments"
        title="Record New Expense"
        subtitle="Log an operating expense or recurring bill paid from Cash Drawer, Business Bank, or Owner Pocket."
        [buttons]="headerButtons"
      ></app-page-header>

      <div class="form-card">
        <div class="form-grid">
          <label class="full">Expense Category
            <div class="cat-row">
              <select [(ngModel)]="form.bcpExpenseCategoryId" class="cat-select">
                <option [ngValue]="null">General</option>
                <option *ngFor="let c of categories" [ngValue]="c.id">{{ c.name }}</option>
              </select>
              <input type="text" [(ngModel)]="newCatName" placeholder="Or quick-add category..." class="cat-new-input" />
              <button type="button" class="btn-cat-add" (click)="quickAddCategory()">+ Add</button>
            </div>
          </label>

          <label class="full">Title / Description *
            <input type="text" [(ngModel)]="form.title" placeholder="e.g. Electricity bill, Shop rent, Generator fuel, Staff bonus" />
          </label>

          <label>Amount *
            <input type="number" min="0.01" step="0.01" [(ngModel)]="form.amount" placeholder="0.00" />
          </label>

          <label>Paid From
            <select [(ngModel)]="form.paidFrom">
              <option value="CashDrawer">Cash Drawer</option>
              <option value="Bank">Business Bank</option>
              <option value="OwnerPocket">External / Owner Pocket</option>
            </select>
          </label>

          <label>Expense Type
            <select [(ngModel)]="form.expenseType">
              <option value="OneTime">One-Time</option>
              <option value="Recurring">Recurring</option>
            </select>
          </label>

          <label *ngIf="form.expenseType === 'Recurring'">Recurrence Interval
            <select [(ngModel)]="form.recurrenceInterval">
              <option value="Daily">Daily</option>
              <option value="Weekly">Weekly</option>
              <option value="Monthly">Monthly</option>
              <option value="Yearly">Yearly</option>
            </select>
          </label>

          <label>Vendor / Payee
            <input type="text" [(ngModel)]="form.vendorOrPayee" placeholder="Optional" />
          </label>

          <label>Date
            <input type="datetime-local" [(ngModel)]="form.expenseDateLocal" />
          </label>

          <label class="full">Notes
            <input type="text" [(ngModel)]="form.notes" placeholder="Receipt #, bill period, or remarks" />
          </label>
        </div>

        <div class="form-actions">
          <a routerLink="/store/console/expenses" class="btn-secondary">Cancel</a>
          <button type="button" class="btn-primary" (click)="submit()" [disabled]="saving">
            {{ saving ? 'Saving...' : 'Save Expense' }}
          </button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .store-page { padding: 0; width: 100%; box-sizing: border-box; }
    .form-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 1.5rem; width: 100%; box-sizing: border-box; }
    .form-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; }
    .form-grid label { display: flex; flex-direction: column; gap: 0.35rem; font-size: 0.86rem; font-weight: 600; color: #1e293b; }
    .form-grid label.full { grid-column: 1 / -1; }
    .form-grid input, .form-grid select { padding: 0.55rem 0.75rem; border: 1px solid #cbd5e1; border-radius: 8px; font-weight: 400; font-size: 0.92rem; }
    .cat-row { display: flex; gap: 0.5rem; flex-wrap: wrap; }
    .cat-select { flex: 1; min-width: 200px; }
    .cat-new-input { min-width: 180px; }
    .btn-cat-add { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; padding: 0.5rem 0.85rem; border-radius: 8px; cursor: pointer; font-weight: 600; }
    .form-actions { display: flex; justify-content: flex-end; gap: 0.75rem; margin-top: 1.5rem; padding-top: 1rem; border-top: 1px solid #e2e8f0; }
    .btn-primary { background: #1d4ed8; color: #fff; border: none; padding: 0.55rem 1.25rem; border-radius: 8px; cursor: pointer; font-weight: 600; }
    .btn-secondary { background: #f1f5f9; color: #0f172a; border: 1px solid #cbd5e1; padding: 0.55rem 1.1rem; border-radius: 8px; text-decoration: none; font-weight: 600; }
  `]
})
export class StoreExpenseFormComponent implements OnInit {
  saving = false;
  categories: any[] = [];
  newCatName = '';

  form: any = {
    bcpExpenseCategoryId: null,
    title: '',
    amount: null,
    paidFrom: 'CashDrawer',
    expenseType: 'OneTime',
    recurrenceInterval: 'Monthly',
    vendorOrPayee: '',
    expenseDateLocal: '',
    notes: ''
  };

  headerButtons: PageHeaderButton[] = [
    { text: 'Back to Expenses', icon: 'arrow_back', routerLink: '/store/console/expenses' }
  ];

  constructor(private router: Router, private api: ApiService, private toast: ToastService) {}

  ngOnInit(): void {
    const now = new Date();
    this.form.expenseDateLocal = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    this.loadCategories();
  }

  loadCategories(): void {
    this.api.get<any>('StoreAnalyticsApi/accounting/summary?period=today').subscribe({
      next: (res) => {
        const d = res?.data ?? res;
        this.categories = d?.expenseCategories || [];
      },
      error: () => {}
    });
  }

  quickAddCategory(): void {
    if (!this.newCatName.trim()) return;
    this.api.post<any>('StoreAnalyticsApi/accounting/expense-categories', { name: this.newCatName.trim() }).subscribe({
      next: (res) => {
        const cat = res?.data ?? res;
        this.newCatName = '';
        this.toast.success('Category added.');
        this.loadCategories();
        if (cat?.id) this.form.bcpExpenseCategoryId = cat.id;
      },
      error: (err) => this.toast.error(err?.error?.message || 'Unable to add category.')
    });
  }

  submit(): void {
    if (!this.form.title?.trim() || !this.form.amount || Number(this.form.amount) <= 0) {
      this.toast.warning('Enter expense title and a positive amount.');
      return;
    }

    this.saving = true;
    const expenseDateUtc = this.form.expenseDateLocal ? new Date(this.form.expenseDateLocal).toISOString() : null;

    this.api.post<any>('StoreAnalyticsApi/accounting/expenses', {
      bcpExpenseCategoryId: this.form.bcpExpenseCategoryId,
      title: this.form.title.trim(),
      amount: Number(this.form.amount),
      paidFrom: this.form.paidFrom,
      expenseType: this.form.expenseType,
      recurrenceInterval: this.form.recurrenceInterval,
      vendorOrPayee: this.form.vendorOrPayee?.trim() || null,
      notes: this.form.notes?.trim() || null,
      expenseDateUtc
    }).subscribe({
      next: () => {
        this.saving = false;
        this.toast.success('Expense recorded.');
        this.router.navigate(['/store/console/expenses']);
      },
      error: (err) => {
        this.saving = false;
        this.toast.error(err?.error?.message || 'Unable to save expense.');
      }
    });
  }
}
