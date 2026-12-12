import { AfterViewInit, Component, ElementRef, HostListener, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import { TermPipe } from '../../core/pipes/term.pipe';
import { clearUserSessionStorage } from '../../core/utils/user-role.utils';

type CustomerTab = 'profile' | 'addresses' | 'orders' | 'coupons' | 'transactions' | 'password';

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
        <div class="acct-header-card">
          <div class="acct-head">
            <div class="acct-identity">
              <div class="acct-avatar" aria-hidden="true">{{ accountInitials }}</div>
              <div class="acct-meta">
                <span class="eyebrow">{{ ('customer' | term).toUpperCase() }} ACCOUNT</span>
                <h1>{{ profile?.fullName || 'My Store Account' }}</h1>
                <p class="muted" *ngIf="profile?.email">{{ profile.email }}</p>
              </div>
            </div>
            <div class="head-actions">
              <a [routerLink]="isLandingMode ? '/' : '/store'" class="head-link">
                <span class="material-symbols-outlined">arrow_back</span>
                <span>Store</span>
              </a>
            </div>
          </div>

          <div class="acct-tabs-wrap" *ngIf="!requiresLogin" [class.can-scroll-left]="canScrollLeft" [class.can-scroll-right]="canScrollRight">
            <button
              type="button"
              class="tabs-scroll-btn tabs-scroll-left"
              *ngIf="canScrollLeft"
              (click)="scrollTabs(-160)"
              aria-label="Scroll tabs left">
              <span class="material-symbols-outlined">chevron_left</span>
            </button>
            <nav #tabsScroller class="acct-tabs" role="tablist" aria-label="Account Sections" (scroll)="updateTabScrollState()">
              <button type="button" class="tab-btn" role="tab" [attr.aria-selected]="activeTab === 'profile'" [class.active]="activeTab === 'profile'" (click)="setTab('profile')">
                <span class="material-symbols-outlined">person</span>
                <span>Profile</span>
              </button>
              <button type="button" class="tab-btn" role="tab" [attr.aria-selected]="activeTab === 'addresses'" [class.active]="activeTab === 'addresses'" (click)="setTab('addresses')">
                <span class="material-symbols-outlined">location_on</span>
                <span>Addresses</span>
                <span class="tab-count" *ngIf="savedAddresses.length > 0">{{ savedAddresses.length }}</span>
              </button>
              <button type="button" class="tab-btn" role="tab" [attr.aria-selected]="activeTab === 'orders'" [class.active]="activeTab === 'orders'" (click)="setTab('orders')">
                <span class="material-symbols-outlined">receipt_long</span>
                <span>Orders</span>
                <span class="tab-count" *ngIf="orders.length > 0">{{ orders.length }}</span>
              </button>
              <button type="button" class="tab-btn" role="tab" [attr.aria-selected]="activeTab === 'coupons'" [class.active]="activeTab === 'coupons'" (click)="setTab('coupons')">
                <span class="material-symbols-outlined">confirmation_number</span>
                <span>Coupons</span>
              </button>
              <button type="button" class="tab-btn" role="tab" [attr.aria-selected]="activeTab === 'transactions'" [class.active]="activeTab === 'transactions'" (click)="setTab('transactions')">
                <span class="material-symbols-outlined">payments</span>
                <span>Transactions</span>
              </button>
              <button type="button" class="tab-btn" role="tab" [attr.aria-selected]="activeTab === 'password'" [class.active]="activeTab === 'password'" (click)="setTab('password')">
                <span class="material-symbols-outlined">lock</span>
                <span>Password</span>
              </button>
            </nav>
            <button
              type="button"
              class="tabs-scroll-btn tabs-scroll-right"
              *ngIf="canScrollRight"
              (click)="scrollTabs(160)"
              aria-label="Scroll tabs right">
              <span class="material-symbols-outlined">chevron_right</span>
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

          <!-- TAB 6: DELIVERY ADDRESSES -->
          <section *ngIf="activeTab === 'addresses'" class="card-box">
            <div class="addr-header-row">
              <div>
                <h2 class="section-title">Delivery Addresses</h2>
                <p class="muted section-sub" style="margin-bottom:0;">Save multiple addresses (e.g. Home, Work, or a friend/family member's address) for quick checkout.</p>
              </div>
              <button type="button" class="btn-blue" (click)="openNewAddressForm()">
                <span class="material-symbols-outlined">add_location_alt</span>
                <span>Add New Address</span>
              </button>
            </div>

            <!-- Add / Edit Address Form -->
            <div class="addr-form-box" *ngIf="showAddressForm">
              <h3 class="addr-form-title">{{ editingAddressId ? 'Edit Delivery Address' : 'New Delivery Address' }}</h3>
              <div class="form-grid">
                <div class="form-field">
                  <label>Address Title *</label>
                  <input type="text" [(ngModel)]="addressForm.title" placeholder="e.g. Home, Office, Mom's House" />
                </div>
                <div class="form-field">
                  <label>Recipient Name (Optional — if delivering to someone else)</label>
                  <input type="text" [(ngModel)]="addressForm.recipientName" placeholder="Leave blank for yourself" />
                </div>
                <div class="form-field">
                  <label>Recipient Phone (Optional)</label>
                  <input type="tel" [(ngModel)]="addressForm.recipientPhone" placeholder="Phone for courier on arrival" />
                </div>
                <div class="form-field">
                  <label>Postal / ZIP Code *</label>
                  <input type="text" [(ngModel)]="addressForm.postalCode" placeholder="e.g. MK40 1AA" />
                </div>
                <div class="form-field">
                  <label>Street Address *</label>
                  <input type="text" [(ngModel)]="addressForm.addressLine1" placeholder="House number &amp; street name" />
                </div>
                <div class="form-field">
                  <label>Apartment / Suite / Floor (Optional)</label>
                  <input type="text" [(ngModel)]="addressForm.addressLine2" placeholder="Flat, unit, building" />
                </div>
                <div class="form-field">
                  <label>City / Town *</label>
                  <input type="text" [(ngModel)]="addressForm.city" placeholder="City or town" />
                </div>
                <div class="form-field">
                  <label>Country (Optional)</label>
                  <input type="text" [(ngModel)]="addressForm.country" placeholder="e.g. United Kingdom" />
                </div>
              </div>
              <div class="form-field" style="margin-top: 12px;">
                <label>Delivery Instructions (Optional)</label>
                <input type="text" [(ngModel)]="addressForm.deliveryInstructions" placeholder="Gate code, drop-off notes, etc." />
              </div>
              <label class="addr-default-check">
                <input type="checkbox" [(ngModel)]="addressForm.isDefault" />
                <span>Set as my default delivery address</span>
              </label>
              <div class="form-actions" style="display:flex; gap:10px; flex-wrap:wrap;">
                <button type="button" class="btn-blue" [disabled]="savingAddress" (click)="saveAddress()">
                  <span class="material-symbols-outlined">save</span>
                  <span>{{ savingAddress ? 'Saving...' : (editingAddressId ? 'Update Address' : 'Save Address') }}</span>
                </button>
                <button type="button" class="head-link" (click)="cancelAddressForm()">Cancel</button>
              </div>
            </div>

            <div *ngIf="!showAddressForm && savedAddresses.length === 0" class="center-box" style="padding: 36px 12px;">
              <span class="material-symbols-outlined empty-icon">location_off</span>
              <h3>No Saved Addresses Yet</h3>
              <p class="muted">Add your home, office, or a friend's address to speed up delivery checkout.</p>
            </div>

            <div class="addr-grid" *ngIf="savedAddresses.length > 0">
              <div class="addr-card" *ngFor="let a of savedAddresses" [class.is-default]="a.isDefault">
                <div class="addr-card-top">
                  <div class="addr-title-wrap">
                    <span class="material-symbols-outlined addr-pin">location_on</span>
                    <strong>{{ a.title }}</strong>
                    <span class="addr-default-badge" *ngIf="a.isDefault">Default</span>
                  </div>
                  <div class="addr-card-actions">
                    <button type="button" class="addr-icon-btn" *ngIf="!a.isDefault" (click)="setDefaultAddress(a.id)" title="Set as default">
                      <span class="material-symbols-outlined">star</span>
                    </button>
                    <button type="button" class="addr-icon-btn" (click)="editAddress(a)" title="Edit address">
                      <span class="material-symbols-outlined">edit</span>
                    </button>
                    <button type="button" class="addr-icon-btn danger" (click)="deleteAddress(a.id)" title="Delete address">
                      <span class="material-symbols-outlined">delete</span>
                    </button>
                  </div>
                </div>
                <div class="addr-recipient" *ngIf="a.recipientName || a.recipientPhone">
                  <span>Deliver to: <strong>{{ a.recipientName || profile?.fullName }}</strong></span>
                  <span *ngIf="a.recipientPhone"> • {{ a.recipientPhone }}</span>
                </div>
                <p class="addr-lines">
                  {{ a.addressLine1 }}<span *ngIf="a.addressLine2">, {{ a.addressLine2 }}</span><br />
                  {{ a.city }}<span *ngIf="a.state">, {{ a.state }}</span> {{ a.postalCode }}
                  <span *ngIf="a.country"><br />{{ a.country }}</span>
                </p>
                <div class="addr-notes" *ngIf="a.deliveryInstructions">
                  <span class="material-symbols-outlined">info</span>
                  <span>{{ a.deliveryInstructions }}</span>
                </div>
              </div>
            </div>
          </section>

        </ng-container>
      </div>
    </div>
  `,
  styles: [`
    .acct-shell { background: var(--oz-store-bg, #f8fafc); color: var(--oz-store-text, #0f172a); min-height: 75vh; padding: 24px 16px 56px; box-sizing: border-box; overflow-x: hidden; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
    .acct-container { max-width: 1040px; margin: 0 auto; }
    .acct-header-card {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.04); margin-bottom: 18px; overflow: hidden;
    }
    @media (min-width: 769px) {
      .acct-header-card { display: none; }
    }
    .acct-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; padding: 18px 20px 14px; }
    .acct-identity { display: flex; align-items: center; gap: 12px; min-width: 0; }
    .acct-avatar {
      width: 42px; height: 42px; border-radius: 999px; flex-shrink: 0;
      background: #eff6ff; border: 1.5px solid #bfdbfe; color: #0050e5;
      display: inline-flex; align-items: center; justify-content: center;
      font-weight: 800; font-size: 15px; letter-spacing: 0.02em;
    }
    .acct-meta { min-width: 0; }
    .head-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
    .head-link {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 6px 11px; border-radius: 9px; border: 1px solid #e2e8f0; background: #ffffff;
      color: #475569; font-size: 13px; font-weight: 600; text-decoration: none; cursor: pointer;
      transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
    }
    .head-link .material-symbols-outlined { font-size: 17px; }
    .head-link:hover { background: #f8fafc; border-color: #cbd5e1; color: #0f172a; }
    .head-link-danger { color: #dc2626; border-color: #fee2e2; background: #ffffff; }
    .head-link-danger:hover { background: #fef2f2; border-color: #fecaca; color: #b91c1c; }
    .eyebrow { display: block; font-size: 10.5px; font-weight: 800; color: #0050e5; letter-spacing: 0.08em; }
    h1 { margin: 1px 0 1px; font-size: 21px; font-weight: 800; color: #0f172a; line-height: 1.25; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .muted { color: #64748b; font-size: 13px; margin: 0; }
    .acct-tabs-wrap {
      position: relative; border-top: 1px solid #f1f5f9; background: #fafcff;
    }
    .acct-tabs-wrap.can-scroll-left::before,
    .acct-tabs-wrap.can-scroll-right::after {
      content: ''; position: absolute; top: 0; bottom: 0; width: 42px; pointer-events: none; z-index: 2;
    }
    .acct-tabs-wrap.can-scroll-left::before {
      left: 0; background: linear-gradient(to right, #ffffff 35%, rgba(255, 255, 255, 0));
    }
    .acct-tabs-wrap.can-scroll-right::after {
      right: 0; background: linear-gradient(to left, #ffffff 35%, rgba(255, 255, 255, 0));
    }
    .tabs-scroll-btn {
      position: absolute; top: 50%; transform: translateY(-50%); z-index: 3;
      width: 28px; height: 28px; border-radius: 999px;
      background: #ffffff; border: 1px solid #cbd5e1; color: #0050e5;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.12);
      display: inline-flex; align-items: center; justify-content: center;
      cursor: pointer; padding: 0;
    }
    .tabs-scroll-btn .material-symbols-outlined { font-size: 18px; }
    .tabs-scroll-btn:hover { background: #eff6ff; border-color: #0050e5; }
    .tabs-scroll-left { left: 6px; }
    .tabs-scroll-right { right: 6px; }
    .acct-tabs {
      display: flex; flex-wrap: nowrap; gap: 8px; overflow-x: auto; scrollbar-width: none;
      -webkit-overflow-scrolling: touch; padding: 10px 14px; scroll-behavior: smooth;
    }
    .acct-tabs::-webkit-scrollbar { display: none; }
    .tab-btn {
      display: inline-flex; align-items: center; gap: 6px; padding: 8px 13px;
      border: 1px solid #e2e8f0; border-radius: 10px;
      background: #ffffff; color: #475569; font-size: 13px; font-weight: 600;
      cursor: pointer; white-space: nowrap; flex-shrink: 0;
      transition: color 0.15s ease, border-color 0.15s ease, background 0.15s ease;
    }
    .tab-btn .material-symbols-outlined { font-size: 17px; }
    .tab-btn:hover { color: #0f172a; border-color: #cbd5e1; background: #f8fafc; }
    .tab-btn.active { color: #0050e5; background: #eff6ff; border-color: #bfdbfe; font-weight: 700; }
    .tab-count { background: #eff6ff; color: #0050e5; padding: 1px 7px; border-radius: 999px; font-size: 11px; font-weight: 700; }
    .tab-btn.active .tab-count { background: #0050e5; color: #ffffff; }
    .card-box { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 24px; box-sizing: border-box; }
    .center-box { text-align: center; padding: 36px 24px; }
    .center-box .btn-blue { margin-top: 16px; }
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
      .acct-shell { padding: 14px 12px 44px; }
      .acct-header-card { border-radius: 14px; margin-bottom: 14px; }
      .acct-head { align-items: flex-start; gap: 8px; padding: 14px 14px 10px; }
      .acct-avatar { width: 36px; height: 36px; font-size: 13px; }
      h1 { font-size: 18px; }
      .head-actions { width: 100%; justify-content: space-between; border-top: 1px solid #f1f5f9; padding-top: 8px; margin-top: 2px; }
      .head-link { padding: 5px 8px; font-size: 12.5px; }
      .acct-tabs { padding: 10px 12px; }
      .tab-btn { padding: 7px 12px; font-size: 12.5px; }
      .form-grid,
      .form-grid.single-col { grid-template-columns: 1fr; }
      .card-box { padding: 18px 14px; border-radius: 14px; }
      .order-row { padding: 14px; flex-direction: column; align-items: stretch; gap: 10px; }
      .row-right { justify-content: space-between; border-top: 1px solid #f1f5f9; padding-top: 10px; }
      .summary-strip { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; padding: 14px; }
      .form-actions .btn-blue { width: 100%; justify-content: center; }
    }
    .addr-header-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; flex-wrap: wrap; margin-bottom: 18px; }
    .addr-form-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px; margin-bottom: 18px; }
    .addr-form-title { margin: 0 0 14px; font-size: 15px; font-weight: 700; color: #0f172a; }
    .addr-default-check { display: inline-flex; align-items: center; gap: 8px; margin-top: 12px; font-size: 13px; font-weight: 600; color: #334155; cursor: pointer; }
    .addr-default-check input { width: 16px; height: 16px; accent-color: #0050e5; }
    .addr-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px; }
    .addr-card { border: 1px solid #e2e8f0; border-radius: 12px; padding: 15px; background: #fff; display: flex; flex-direction: column; gap: 8px; }
    .addr-card.is-default { border-color: #0050e5; background: #f8fbff; }
    .addr-card-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
    .addr-title-wrap { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
    .addr-title-wrap strong { font-size: 14.5px; color: #0f172a; }
    .addr-pin { font-size: 18px; color: #0050e5; }
    .addr-default-badge { font-size: 11px; font-weight: 700; background: #dbeafe; color: #1d4ed8; padding: 2px 8px; border-radius: 999px; }
    .addr-card-actions { display: inline-flex; align-items: center; gap: 4px; }
    .addr-icon-btn { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; width: 30px; height: 30px; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; color: #475569; }
    .addr-icon-btn:hover { background: #eff6ff; color: #0050e5; border-color: #bfdbfe; }
    .addr-icon-btn.danger:hover { background: #fef2f2; color: #dc2626; border-color: #fecaca; }
    .addr-icon-btn .material-symbols-outlined { font-size: 16px; }
    .addr-recipient { font-size: 12.5px; color: #334155; }
    .addr-lines { margin: 0; font-size: 13px; color: #475569; line-height: 1.5; }
    .addr-notes { display: flex; align-items: center; gap: 5px; font-size: 12px; color: #64748b; background: #f1f5f9; padding: 6px 9px; border-radius: 7px; }
    .addr-notes .material-symbols-outlined { font-size: 15px; }
  `]
})
export class StoreCustomerAccountComponent implements OnInit, AfterViewInit {
  @ViewChild('tabsScroller') tabsScroller?: ElementRef<HTMLElement>;
  canScrollLeft = false;
  canScrollRight = false;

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

  savedAddresses: any[] = [];
  showAddressForm = false;
  savingAddress = false;
  editingAddressId: string | null = null;
  addressForm: any = {
    title: '',
    recipientName: '',
    recipientPhone: '',
    addressLine1: '',
    addressLine2: '',
    city: '',
    state: '',
    postalCode: '',
    country: '',
    deliveryInstructions: '',
    isDefault: false
  };

  get currentAccountPath(): string {
    return this.isLandingMode ? '/my-orders' : '/store/account';
  }

  get accountInitials(): string {
    const raw = (this.profile?.fullName || this.profile?.email || 'U').trim();
    const parts = raw.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return raw.slice(0, 2).toUpperCase();
  }

  constructor(
    private api: ApiService,
    private toast: ToastService,
    private route: ActivatedRoute,
    private router: Router
  ) {}

  @HostListener('window:resize')
  onWindowResize(): void {
    this.updateTabScrollState();
  }

  updateTabScrollState(): void {
    const el = this.tabsScroller?.nativeElement;
    if (!el) return;
    this.canScrollLeft = el.scrollLeft > 4;
    this.canScrollRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
  }

  scrollTabs(delta: number): void {
    const el = this.tabsScroller?.nativeElement;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: 'smooth' });
    setTimeout(() => this.updateTabScrollState(), 220);
  }

  ngAfterViewInit(): void {
    setTimeout(() => this.updateTabScrollState(), 60);
  }

  ngOnInit(): void {
    setTimeout(() => this.updateTabScrollState(), 150);
    this.route.queryParamMap.subscribe(params => {
      const t = (params.get('tab') || '').toLowerCase() as CustomerTab;
      if (t === 'profile' || t === 'addresses' || t === 'orders' || t === 'coupons' || t === 'transactions' || t === 'password') {
        this.activeTab = t;
        this.loadTabData(t);
      }
    });

    this.api.get<any>('StorePublicApi/bootstrap').subscribe({
      next: (raw) => { const res: any = raw?.value ?? raw;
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
          this.savedAddresses = Array.isArray(res.data.savedAddresses) ? res.data.savedAddresses : [];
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
    clearUserSessionStorage();
    ['token', 'oz_token', 'refresh_token', 'fullName'].forEach(k => localStorage.removeItem(k));
    this.toast.info('You have been signed out.');
    window.location.href = this.isLandingMode ? '/' : '/store';
  }

  openNewAddressForm(): void {
    this.editingAddressId = null;
    this.addressForm = {
      title: '',
      recipientName: '',
      recipientPhone: '',
      addressLine1: '',
      addressLine2: '',
      city: '',
      state: '',
      postalCode: '',
      country: '',
      deliveryInstructions: '',
      isDefault: this.savedAddresses.length === 0
    };
    this.showAddressForm = true;
  }

  editAddress(addr: any): void {
    this.editingAddressId = addr.id;
    this.addressForm = { ...addr };
    this.showAddressForm = true;
  }

  cancelAddressForm(): void {
    this.showAddressForm = false;
    this.editingAddressId = null;
  }

  saveAddress(): void {
    if (!this.addressForm.title?.trim() || !this.addressForm.addressLine1?.trim() || !this.addressForm.city?.trim() || !this.addressForm.postalCode?.trim()) {
      this.toast.warning('Please enter Address Title, Street Address, City, and Postal Code.');
      return;
    }

    this.savingAddress = true;
    const req$ = this.editingAddressId
      ? this.api.put<any>(`StorePublicApi/my-addresses/${this.editingAddressId}`, this.addressForm)
      : this.api.post<any>('StorePublicApi/my-addresses', this.addressForm);

    req$.subscribe({
      next: (res) => {
        this.savingAddress = false;
        this.savedAddresses = Array.isArray(res?.data) ? res.data : this.savedAddresses;
        this.showAddressForm = false;
        this.editingAddressId = null;
        this.toast.success('Delivery address saved.');
      },
      error: (err) => {
        this.savingAddress = false;
        this.toast.error(err?.error?.message || 'Unable to save delivery address.');
      }
    });
  }

  setDefaultAddress(id: string): void {
    this.api.put<any>(`StorePublicApi/my-addresses/${id}/default`, {}).subscribe({
      next: (res) => {
        this.savedAddresses = Array.isArray(res?.data) ? res.data : this.savedAddresses;
        this.toast.success('Default delivery address updated.');
      },
      error: () => this.toast.error('Unable to update default address.')
    });
  }

  deleteAddress(id: string): void {
    this.api.delete<any>(`StorePublicApi/my-addresses/${id}`).subscribe({
      next: (res) => {
        this.savedAddresses = Array.isArray(res?.data) ? res.data : this.savedAddresses.filter(a => a.id !== id);
        this.toast.success('Delivery address removed.');
      },
      error: () => this.toast.error('Unable to remove delivery address.')
    });
  }
}
