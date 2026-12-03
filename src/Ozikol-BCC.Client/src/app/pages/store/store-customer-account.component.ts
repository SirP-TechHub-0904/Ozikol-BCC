import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import { TermPipe } from '../../core/pipes/term.pipe';

type CustomerTab = 'profile' | 'orders' | 'coupons' | 'transactions' | 'password';

/**
 * Isolated Storefront Customer Account Portal (/store/account and /my-orders).
 * Renders inside the Store UI (never the Admin/Member sidebar) with 5 tabs:
 * My Profile, My Orders, My Coupon History, Transaction History, and Change Password.
 */
@Component({
  selector: 'app-store-customer-account',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TermPipe],
  template: `
    <div class="acct-shell">
      <div class="acct-container">
        <div class="acct-head">
          <div>
            <span class="eyebrow">{{ ('customer' | term).toUpperCase() }} STORE ACCOUNT</span>
            <h1>{{ profile?.fullName || 'My Store Account' }}</h1>
            <p class="muted" *ngIf="profile?.email">{{ profile.email }}</p>
          </div>
          <div class="head-actions">
            <a [routerLink]="isLandingMode ? '/' : '/store'" class="btn-outline">
              <span class="material-symbols-outlined">storefront</span>
              <span>Back to Store</span>
            </a>
            <button type="button" class="btn-danger-outline" *ngIf="!requiresLogin" (click)="signOut()">
              <span class="material-symbols-outlined">logout</span>
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        <!-- Unauthenticated Store Login Prompt -->
        <div *ngIf="!isLoading && requiresLogin" class="card-box center-box">
          <span class="material-symbols-outlined empty-icon">account_circle</span>
          <h3>Sign In to Your Store Account</h3>
          <p class="muted">Access your profile, track orders, view coupon savings, check payment receipts, and manage your password — right inside the store.</p>
          <a routerLink="/login" [queryParams]="{ returnUrl: currentAccountPath }" class="btn-blue">
            <span class="material-symbols-outlined">login</span>
            <span>Sign In</span>
          </a>
        </div>

        <!-- Authenticated 5-Tab Storefront Customer Portal -->
        <ng-container *ngIf="!requiresLogin">
          <nav class="acct-tabs" role="tablist">
            <button type="button" class="tab-btn" [class.active]="activeTab === 'profile'" (click)="setTab('profile')">
              <span class="material-symbols-outlined">person</span>
              <span>My Profile</span>
            </button>
            <button type="button" class="tab-btn" [class.active]="activeTab === 'orders'" (click)="setTab('orders')">
              <span class="material-symbols-outlined">receipt_long</span>
              <span>My Orders</span>
              <span class="tab-count" *ngIf="orders.length > 0">{{ orders.length }}</span>
            </button>
            <button type="button" class="tab-btn" [class.active]="activeTab === 'coupons'" (click)="setTab('coupons')">
              <span class="material-symbols-outlined">confirmation_number</span>
              <span>My Coupon History</span>
            </button>
            <button type="button" class="tab-btn" [class.active]="activeTab === 'transactions'" (click)="setTab('transactions')">
              <span class="material-symbols-outlined">payments</span>
              <span>Transaction History</span>
            </button>
            <button type="button" class="tab-btn" [class.active]="activeTab === 'password'" (click)="setTab('password')">
              <span class="material-symbols-outlined">lock</span>
              <span>Change Password</span>
            </button>
          </nav>

          <!-- TAB 1: MY PROFILE -->
          <section *ngIf="activeTab === 'profile'" class="card-box">
            <h2 class="section-title">Personal Information</h2>
            <p class="muted section-sub">Keep your contact details up to date for faster checkout and delivery updates.</p>

            <div class="form-grid">
              <div class="form-field">
                <label>First Name</label>
                <input type="text" [(ngModel)]="profileForm.firstName" placeholder="First name" />
              </div>
              <div class="form-field">
                <label>Last Name</label>
                <input type="text" [(ngModel)]="profileForm.lastName" placeholder="Last name" />
              </div>
              <div class="form-field">
                <label>Email Address</label>
                <input type="email" [value]="profile?.email || ''" disabled />
              </div>
              <div class="form-field">
                <label>Phone Number</label>
                <input type="tel" [(ngModel)]="profileForm.phoneNumber" placeholder="Phone number" />
              </div>
            </div>

            <div class="form-actions">
              <button type="button" class="btn-blue" [disabled]="savingProfile" (click)="saveProfile()">
                <span class="material-symbols-outlined">save</span>
                <span>{{ savingProfile ? 'Saving...' : 'Save Changes' }}</span>
              </button>
            </div>

            <div class="saved-addr" *ngIf="profile?.lastDeliveryAddress">
              <h3>Last Used Delivery Address</h3>
              <p>
                {{ profile.lastDeliveryAddress.addressLine1 }}
                <span *ngIf="profile.lastDeliveryAddress.addressLine2">, {{ profile.lastDeliveryAddress.addressLine2 }}</span>
                <span *ngIf="profile.lastDeliveryAddress.city">, {{ profile.lastDeliveryAddress.city }}</span>
                <span *ngIf="profile.lastDeliveryAddress.state">, {{ profile.lastDeliveryAddress.state }}</span>
                <span *ngIf="profile.lastDeliveryAddress.postalCode"> {{ profile.lastDeliveryAddress.postalCode }}</span>
                <span *ngIf="profile.lastDeliveryAddress.country"> — {{ profile.lastDeliveryAddress.country }}</span>
              </p>
            </div>
          </section>

          <!-- TAB 2: MY ORDERS -->
          <section *ngIf="activeTab === 'orders'">
            <div *ngIf="isLoading" class="card-box center-box muted">Loading your order history...</div>
            <div *ngIf="!isLoading && orders.length === 0" class="card-box center-box">
              <span class="material-symbols-outlined empty-icon">shopping_bag</span>
              <h3>No Orders Yet</h3>
              <p class="muted">You have not placed any store orders yet.</p>
              <a [routerLink]="isLandingMode ? '/' : '/store'" class="btn-blue">Browse Store</a>
            </div>

            <div class="orders-list" *ngIf="!isLoading && orders.length > 0">
              <div class="order-row" *ngFor="let o of orders">
                <div class="order-main">
                  <div class="row-top">
                    <span class="pickup-chip" *ngIf="o.pickupCode">#{{ o.pickupCode }}</span>
                    <strong>{{ o.orderNumber }}</strong>
                    <span class="status-chip">{{ o.orderStatus }}</span>
                    <span class="pay-chip">{{ o.paymentStatus }}</span>
                  </div>
                  <div class="muted">{{ o.fulfillmentType }} &bull; {{ o.createdAtUtc | date:'medium' }}</div>
                  <div class="order-items-mini" *ngIf="o.items && o.items.length > 0">
                    <span *ngFor="let it of o.items; let last = last">
                      {{ it.quantity }}x {{ it.productTitle }}<ng-container *ngIf="!last">, </ng-container>
                    </span>
                  </div>
                </div>
                <div class="row-right">
                  <strong class="amt">{{ currencySymbol }}{{ o.totalAmount | number:'1.2-2' }}</strong>
                  <a [routerLink]="[isLandingMode ? '/track' : '/store/track', o.orderNumber]" class="track-link">
                    Track Order &rarr;
                  </a>
                </div>
              </div>
            </div>
          </section>

          <!-- TAB 3: MY COUPON HISTORY -->
          <section *ngIf="activeTab === 'coupons'">
            <div class="summary-strip" *ngIf="coupons.length > 0">
              <div>
                <span class="muted">Coupons Redeemed</span>
                <strong>{{ coupons.length }}</strong>
              </div>
              <div>
                <span class="muted">Total Savings Earned</span>
                <strong class="text-green">{{ currencySymbol }}{{ totalCouponSavings | number:'1.2-2' }}</strong>
              </div>
            </div>

            <div *ngIf="loadingCoupons" class="card-box center-box muted">Loading coupon history...</div>
            <div *ngIf="!loadingCoupons && coupons.length === 0" class="card-box center-box">
              <span class="material-symbols-outlined empty-icon">confirmation_number</span>
              <h3>No Coupons Redeemed Yet</h3>
              <p class="muted">When you apply promo codes at checkout, your coupon history and savings will appear here.</p>
            </div>

            <div class="orders-list" *ngIf="!loadingCoupons && coupons.length > 0">
              <div class="order-row" *ngFor="let c of coupons">
                <div>
                  <div class="row-top">
                    <span class="coupon-code-pill">{{ c.couponCode }}</span>
                    <strong>{{ c.couponTitle }}</strong>
                  </div>
                  <div class="muted">
                    Order {{ c.orderNumber || 'N/A' }} &bull; {{ c.redeemedAtUtc | date:'medium' }}
                  </div>
                </div>
                <div class="row-right">
                  <strong class="text-green">-{{ currencySymbol }}{{ c.discountApplied | number:'1.2-2' }}</strong>
                </div>
              </div>
            </div>
          </section>

          <!-- TAB 4: TRANSACTION HISTORY -->
          <section *ngIf="activeTab === 'transactions'">
            <div class="summary-strip" *ngIf="transactions.length > 0">
              <div>
                <span class="muted">Total Transactions</span>
                <strong>{{ transactions.length }}</strong>
              </div>
              <div>
                <span class="muted">Net Total Spent</span>
                <strong>{{ currencySymbol }}{{ totalSpent | number:'1.2-2' }}</strong>
              </div>
            </div>

            <div *ngIf="loadingTransactions" class="card-box center-box muted">Loading transaction history...</div>
            <div *ngIf="!loadingTransactions && transactions.length === 0" class="card-box center-box">
              <span class="material-symbols-outlined empty-icon">payments</span>
              <h3>No Transactions Yet</h3>
              <p class="muted">Your completed payments, references, and refunds will appear here.</p>
            </div>

            <div class="table-wrap" *ngIf="!loadingTransactions && transactions.length > 0">
              <table class="tx-table">
                <thead>
                  <tr>
                    <th>Order / Ref</th>
                    <th>Date</th>
                    <th>Method</th>
                    <th>Status</th>
                    <th class="num">Discount</th>
                    <th class="num">Refunded</th>
                    <th class="num">Net Paid</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngFor="let tx of transactions">
                    <td>
                      <strong>{{ tx.orderNumber }}</strong>
                      <div class="muted mono" *ngIf="tx.paymentReference">{{ tx.paymentReference }}</div>
                    </td>
                    <td>{{ tx.createdAtUtc | date:'mediumDate' }}</td>
                    <td>{{ tx.paymentProvider || 'Online' }}</td>
                    <td><span class="pay-chip">{{ tx.paymentStatus }}</span></td>
                    <td class="num text-green">{{ tx.discountAmount > 0 ? ('-' + currencySymbol + (tx.discountAmount | number:'1.2-2')) : '—' }}</td>
                    <td class="num text-red">{{ tx.refundedAmount > 0 ? (currencySymbol + (tx.refundedAmount | number:'1.2-2')) : '—' }}</td>
                    <td class="num"><strong>{{ currencySymbol }}{{ tx.netPaid | number:'1.2-2' }}</strong></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <!-- TAB 5: CHANGE PASSWORD -->
          <section *ngIf="activeTab === 'password'" class="card-box">
            <h2 class="section-title">Change Password</h2>
            <p class="muted section-sub">Update your store account password to keep your account secure.</p>

            <div class="form-grid single-col">
              <div class="form-field">
                <label>Current Password</label>
                <input type="password" [(ngModel)]="passwordForm.currentPassword" placeholder="Enter current password" />
              </div>
              <div class="form-field">
                <label>New Password</label>
                <input type="password" [(ngModel)]="passwordForm.newPassword" placeholder="Minimum 6 characters" />
              </div>
              <div class="form-field">
                <label>Confirm New Password</label>
                <input type="password" [(ngModel)]="passwordForm.confirmPassword" placeholder="Re-enter new password" />
              </div>
            </div>

            <div class="form-actions">
              <button type="button" class="btn-blue" [disabled]="changingPassword" (click)="changePassword()">
                <span class="material-symbols-outlined">lock_reset</span>
                <span>{{ changingPassword ? 'Updating...' : 'Update Password' }}</span>
              </button>
            </div>
          </section>
        </ng-container>
      </div>
    </div>
  `,
  styles: [`
    .acct-shell { background: #f8fafc; min-height: 75vh; padding: 28px 16px 56px; box-sizing: border-box; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .acct-container { max-width: 1040px; margin: 0 auto; }
    .acct-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap; margin-bottom: 20px; }
    .head-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .eyebrow { font-size: 11px; font-weight: 800; color: #0050e5; letter-spacing: 0.08em; }
    h1 { margin: 4px 0 2px; font-size: 26px; font-weight: 800; color: #0f172a; }
    .muted { color: #64748b; font-size: 13px; margin: 0; }
    .acct-tabs { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 20px; border-bottom: 1.5px solid #e2e8f0; padding-bottom: 12px; }
    .tab-btn {
      display: inline-flex; align-items: center; gap: 6px; padding: 9px 14px; border-radius: 10px;
      border: 1px solid #e2e8f0; background: #ffffff; color: #334155; font-size: 13.5px; font-weight: 600; cursor: pointer;
    }
    .tab-btn .material-symbols-outlined { font-size: 18px; }
    .tab-btn.active { background: #0050e5; color: #ffffff; border-color: #0050e5; }
    .tab-count { background: rgba(255, 255, 255, 0.22); padding: 1px 7px; border-radius: 999px; font-size: 11px; font-weight: 700; }
    .tab-btn:not(.active) .tab-count { background: #eff6ff; color: #0050e5; }
    .card-box { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px; box-sizing: border-box; }
    .center-box { text-align: center; padding: 36px 24px; }
    .empty-icon { font-size: 44px; color: #94a3b8; margin-bottom: 8px; }
    .section-title { margin: 0 0 4px 0; font-size: 18px; font-weight: 800; color: #0f172a; }
    .section-sub { margin-bottom: 20px; }
    .form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
    .form-grid.single-col { grid-template-columns: minmax(0, 440px); }
    .form-field { display: flex; flex-direction: column; gap: 6px; }
    .form-field label { font-size: 12px; font-weight: 700; color: #475569; }
    .form-field input {
      width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1.5px solid #cbd5e1;
      border-radius: 10px; font-size: 14px; color: #0f172a;
    }
    .form-field input:disabled { background: #f8fafc; color: #64748b; }
    .form-actions { margin-top: 20px; }
    .saved-addr { margin-top: 24px; padding-top: 18px; border-top: 1px solid #e2e8f0; }
    .saved-addr h3 { margin: 0 0 6px 0; font-size: 14px; font-weight: 700; color: #0f172a; }
    .saved-addr p { margin: 0; font-size: 13.5px; color: #475569; }
    .summary-strip {
      display: flex; gap: 28px; flex-wrap: wrap; background: #ffffff; border: 1px solid #e2e8f0;
      border-radius: 14px; padding: 16px 20px; margin-bottom: 16px;
    }
    .summary-strip > div { display: flex; flex-direction: column; gap: 2px; }
    .summary-strip strong { font-size: 20px; color: #0f172a; }
    .orders-list { display: flex; flex-direction: column; gap: 12px; }
    .order-row {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px 20px;
      display: flex; justify-content: space-between; align-items: center; gap: 14px; flex-wrap: wrap;
    }
    .row-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 4px; }
    .pickup-chip { background: #0050e5; color: #ffffff; font-weight: 800; font-size: 11.5px; padding: 2px 8px; border-radius: 6px; }
    .status-chip { background: #e0e7ff; color: #3730a3; font-weight: 700; font-size: 11.5px; padding: 2px 8px; border-radius: 6px; }
    .pay-chip { background: #f1f5f9; color: #334155; font-weight: 700; font-size: 11.5px; padding: 2px 8px; border-radius: 6px; }
    .coupon-code-pill { background: #ecfdf5; color: #047857; border: 1px dashed #6ee7b7; font-family: ui-monospace, monospace; font-weight: 800; font-size: 12px; padding: 2px 8px; border-radius: 6px; }
    .order-items-mini { font-size: 12.5px; color: #475569; margin-top: 6px; }
    .row-right { display: flex; align-items: center; gap: 14px; }
    .amt { font-size: 16px; color: #0f172a; }
    .track-link { color: #0050e5; font-weight: 700; font-size: 13px; text-decoration: none; }
    .table-wrap { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; overflow-x: auto; }
    .tx-table { width: 100%; border-collapse: collapse; font-size: 13.5px; }
    .tx-table th, .tx-table td { padding: 12px 16px; text-align: left; border-bottom: 1px solid #f1f5f9; }
    .tx-table th { background: #f8fafc; font-size: 11.5px; font-weight: 700; text-transform: uppercase; color: #64748b; }
    .tx-table .num { text-align: right; }
    .mono { font-family: ui-monospace, monospace; font-size: 11.5px; }
    .text-green { color: #047857; }
    .text-red { color: #dc2626; }
    .btn-blue {
      display: inline-flex; align-items: center; gap: 6px; background: #0050e5; color: #ffffff;
      border: none; padding: 10px 18px; border-radius: 10px; text-decoration: none; font-weight: 700; font-size: 13.5px; cursor: pointer;
    }
    .btn-outline {
      display: inline-flex; align-items: center; gap: 6px; background: #ffffff; color: #0f172a;
      border: 1px solid #cbd5e1; padding: 9px 14px; border-radius: 10px; text-decoration: none; font-weight: 700; font-size: 13px; cursor: pointer;
    }
    .btn-danger-outline {
      display: inline-flex; align-items: center; gap: 6px; background: #ffffff; color: #dc2626;
      border: 1px solid #fecaca; padding: 9px 14px; border-radius: 10px; font-weight: 700; font-size: 13px; cursor: pointer;
    }
    @media (max-width: 640px) {
      .form-grid { grid-template-columns: 1fr; }
      .acct-tabs { gap: 6px; }
      .tab-btn { flex: 1 1 auto; justify-content: center; font-size: 12.5px; padding: 8px 10px; }
    }
  `]
})
export class StoreCustomerAccountComponent implements OnInit {
  activeTab: CustomerTab = 'orders';
  isLandingMode = false;
  isLoading = true;
  requiresLogin = false;
  currencySymbol = '';

  profile: any = null;
  profileForm = { firstName: '', lastName: '', phoneNumber: '' };
  savingProfile = false;

  orders: any[] = [];

  coupons: any[] = [];
  totalCouponSavings = 0;
  loadingCoupons = false;
  private couponsLoaded = false;

  transactions: any[] = [];
  totalSpent = 0;
  loadingTransactions = false;
  private transactionsLoaded = false;

  passwordForm = { currentPassword: '', newPassword: '', confirmPassword: '' };
  changingPassword = false;

  get currentAccountPath(): string {
    return this.isLandingMode ? '/my-orders' : '/store/account';
  }

  constructor(
    private api: ApiService,
    private toast: ToastService,
    private route: ActivatedRoute,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.route.queryParamMap.subscribe(params => {
      const t = (params.get('tab') || '').toLowerCase() as CustomerTab;
      if (t === 'profile' || t === 'orders' || t === 'coupons' || t === 'transactions' || t === 'password') {
        this.activeTab = t;
        this.loadTabData(t);
      }
    });

    this.api.get<any>('StorePublicApi/bootstrap').subscribe({
      next: (res) => {
        this.isLandingMode = res?.data?.storeOperatingMode === 'landing';
      }
    });

    this.loadProfile();
    this.loadOrders();
  }

  setTab(tab: CustomerTab): void {
    this.activeTab = tab;
    this.router.navigate([], { relativeTo: this.route, queryParams: { tab }, queryParamsHandling: 'merge' });
    this.loadTabData(tab);
  }

  private loadTabData(tab: CustomerTab): void {
    if (this.requiresLogin) return;
    if (tab === 'coupons' && !this.couponsLoaded) this.loadCoupons();
    if (tab === 'transactions' && !this.transactionsLoaded) this.loadTransactions();
  }

  private loadProfile(): void {
    this.api.get<any>('StorePublicApi/my-profile').subscribe({
      next: (res) => {
        if (res?.isSuccess && res.data) {
          this.profile = res.data;
          this.profileForm = {
            firstName: res.data.firstName || '',
            lastName: res.data.lastName || '',
            phoneNumber: res.data.phoneNumber || ''
          };
        }
      },
      error: (err) => {
        if (err?.status === 401) this.requiresLogin = true;
      }
    });
  }

  private loadOrders(): void {
    this.isLoading = true;
    this.api.get<any>('StorePublicApi/my-orders').subscribe({
      next: (res) => {
        if (res?.isSuccess && res.data) {
          this.currencySymbol = res.data.currencySymbol || '';
          this.orders = res.data.orders || [];
        }
        this.isLoading = false;
      },
      error: (err) => {
        this.requiresLogin = err?.status === 401;
        this.isLoading = false;
      }
    });
  }

  private loadCoupons(): void {
    this.loadingCoupons = true;
    this.api.get<any>('StorePublicApi/my-coupons').subscribe({
      next: (res) => {
        if (res?.isSuccess && res.data) {
          this.currencySymbol = res.data.currencySymbol || this.currencySymbol;
          this.coupons = res.data.redemptions || [];
          this.totalCouponSavings = Number(res.data.totalSavings) || 0;
          this.couponsLoaded = true;
        }
        this.loadingCoupons = false;
      },
      error: () => { this.loadingCoupons = false; }
    });
  }

  private loadTransactions(): void {
    this.loadingTransactions = true;
    this.api.get<any>('StorePublicApi/my-transactions').subscribe({
      next: (res) => {
        if (res?.isSuccess && res.data) {
          this.currencySymbol = res.data.currencySymbol || this.currencySymbol;
          this.transactions = res.data.transactions || [];
          this.totalSpent = Number(res.data.totalSpent) || 0;
          this.transactionsLoaded = true;
        }
        this.loadingTransactions = false;
      },
      error: () => { this.loadingTransactions = false; }
    });
  }

  saveProfile(): void {
    this.savingProfile = true;
    this.api.put<any>('StorePublicApi/my-profile', this.profileForm).subscribe({
      next: () => {
        this.savingProfile = false;
        this.toast.success('Profile updated successfully.');
        this.loadProfile();
      },
      error: (err) => {
        this.savingProfile = false;
        this.toast.error(err?.error?.message || 'Failed to update profile.');
      }
    });
  }

  changePassword(): void {
    if (!this.passwordForm.currentPassword || !this.passwordForm.newPassword) {
      this.toast.warning('Please enter your current and new password.');
      return;
    }
    if (this.passwordForm.newPassword !== this.passwordForm.confirmPassword) {
      this.toast.warning('New password and confirmation do not match.');
      return;
    }

    this.changingPassword = true;
    this.api.post<any>('StorePublicApi/change-password', {
      currentPassword: this.passwordForm.currentPassword,
      newPassword: this.passwordForm.newPassword
    }).subscribe({
      next: () => {
        this.changingPassword = false;
        this.passwordForm = { currentPassword: '', newPassword: '', confirmPassword: '' };
        this.toast.success('Password changed successfully.');
      },
      error: (err) => {
        this.changingPassword = false;
        this.toast.error(err?.error?.message || 'Failed to change password.');
      }
    });
  }

  signOut(): void {
    ['token', 'access_token', 'oz_token', 'refresh_token', 'user_name', 'fullName'].forEach(k => localStorage.removeItem(k));
    this.toast.info('You have been signed out.');
    this.router.navigate([this.isLandingMode ? '/' : '/store']);
  }
}
