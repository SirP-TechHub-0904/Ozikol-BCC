import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { CartService, CartItem } from '../../core/services/cart.service';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import { StorePresenceService } from '../../core/services/store-presence.service';
import { ContentHydrationService } from '../admin/content/templates/services/content-hydration.service';

/**
 * Universal Store Checkout Component (/store/checkout).
 * Dynamically adapts to tenant operational currency, Click & Collect vs Delivery quote,
 * plugged-in payment gateways (Stripe, PayPal, Paystack, Flutterwave, Pay at Counter, Bank Transfer), and tax rules.
 */
@Component({
  selector: 'app-store-checkout',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  template: `
    <div *ngIf="checkoutPrefixHtml" [innerHTML]="checkoutPrefixHtml" (click)="onHydratedClick($event)"></div>
    <div class="checkout-shell" [class.in-custom-shell]="!!checkoutPrefixHtml">
      <h1 class="page-title" *ngIf="!checkoutPrefixHtml">Store Checkout</h1>

      <!-- COMPLETED ORDER VIEW -->
      <div *ngIf="completedOrder" class="success-card">
        <span class="material-symbols-outlined ok-icon">check_circle</span>
        <h2>Order Confirmed</h2>
        <div class="pickup-banner" *ngIf="completedOrder.pickupCode">
          <span>PICKUP CODE</span>
          <strong>#{{ completedOrder.pickupCode }}</strong>
        </div>
        <p>Order Reference: <strong>#{{ completedOrder.orderNumber }}</strong></p>
        <p class="muted">Confirmation sent to <strong>{{ form.customerEmail }}</strong>.</p>
        <div class="success-btns">
          <a [routerLink]="['/store/track', completedOrder.orderNumber]" class="btn-blue">Track Order Live</a>
          <a routerLink="/store" class="btn-outline">Return to Store</a>
        </div>
      </div>

      <!-- ACTIVE CHECKOUT FORM -->
      <div *ngIf="!completedOrder" class="checkout-grid">
        <form (ngSubmit)="onPlaceOrder()" class="left-col">
          <!-- 1. Fulfillment Mode -->
          <div class="box-card">
            <h3><span class="material-symbols-outlined">local_shipping</span> 1. Fulfillment Method</h3>
            <div class="fulfill-tabs">
              <button
                type="button"
                class="f-tab"
                *ngIf="bootstrap?.fulfillment?.enableClickAndCollect !== false"
                [class.active]="form.fulfillmentType === 'ClickAndCollect'"
                (click)="setFulfillment('ClickAndCollect')"
              >
                <span class="material-symbols-outlined">storefront</span>
                <strong>Click &amp; Collect</strong>
                <small>Free pickup</small>
              </button>
              <button
                type="button"
                class="f-tab"
                *ngIf="bootstrap?.fulfillment?.enableInHouseDelivery || bootstrap?.fulfillment?.enableThirdPartyDelivery"
                [class.active]="form.fulfillmentType !== 'ClickAndCollect'"
                (click)="setFulfillment('LocalDelivery')"
              >
                <span class="material-symbols-outlined">delivery_dining</span>
                <strong>Delivery</strong>
                <small>{{ deliveryFee > 0 ? (currencySymbol + (deliveryFee | number:'1.2-2')) : 'Check postal code' }}</small>
              </button>
            </div>

            <div class="pickup-info" *ngIf="form.fulfillmentType === 'ClickAndCollect' && bootstrap?.fulfillment?.pickupAddressLine1">
              <strong>Collection Address:</strong>
              {{ bootstrap.fulfillment.pickupAddressLine1 }}, {{ bootstrap.fulfillment.pickupCity }} {{ bootstrap.fulfillment.pickupPostalCode }}
              <div class="muted" *ngIf="bootstrap.fulfillment.pickupInstructions">{{ bootstrap.fulfillment.pickupInstructions }}</div>
            </div>

            <div *ngIf="form.fulfillmentType !== 'ClickAndCollect'" class="delivery-fields">
              <!-- Saved Address Picker (when logged in with saved addresses) -->
              <div class="saved-addr-picker" *ngIf="savedAddresses.length > 0">
                <div class="saved-addr-head">
                  <label>Saved Delivery Addresses</label>
                  <a [routerLink]="isLandingMode ? '/my-orders' : '/store/account'" [queryParams]="{ tab: 'addresses' }" class="manage-addr-link">Manage Addresses</a>
                </div>
                <div class="saved-addr-chips">
                  <button
                    type="button"
                    *ngFor="let addr of savedAddresses"
                    class="saved-addr-chip"
                    [class.active]="selectedAddressId === addr.id"
                    (click)="selectSavedAddress(addr)"
                  >
                    <strong>{{ addr.title }} <span class="def-dot" *ngIf="addr.isDefault">• Default</span></strong>
                    <small>{{ addr.addressLine1 }}, {{ addr.postalCode }}</small>
                  </button>
                  <button
                    type="button"
                    class="saved-addr-chip"
                    [class.active]="selectedAddressId === 'custom'"
                    (click)="useCustomAddress()"
                  >
                    <strong>+ Other Address</strong>
                    <small>Enter manually</small>
                  </button>
                </div>
              </div>

              <div class="row-2">
                <div class="field">
                  <label>Postal / ZIP Code *</label>
                  <div class="quote-row">
                    <input type="text" [(ngModel)]="form.shippingPostalCode" name="postalCode" placeholder="Enter postal / ZIP code" required />
                    <button type="button" class="btn-outline" (click)="checkDeliveryQuote()">Check Fee</button>
                    <button type="button" class="btn-outline" (click)="useMyGpsLocation()" [disabled]="detectingGps" title="Calculate exact free distance from your current location">
                      {{ detectingGps ? 'Locating...' : 'Use GPS' }}
                    </button>
                  </div>
                </div>
                <div class="field">
                  <label>City / Town *</label>
                  <input type="text" [(ngModel)]="form.shippingCity" name="city" placeholder="City or town" required />
                </div>
              </div>
              <div class="field">
                <label>Street Address *</label>
                <input type="text" [(ngModel)]="form.shippingAddressLine1" name="addr1" (blur)="checkDeliveryQuote()" placeholder="Building number and street name" required />
              </div>
              <div class="quote-banner" *ngIf="quoteMessage" [class.err]="!quoteEligible">
                {{ quoteMessage }}
                <span *ngIf="quoteEligible && estimatedMinutes > 0"> • Est. {{ estimatedMinutes }} mins</span>
              </div>
            </div>
          </div>

          <!-- 2. Contact Details -->
          <div class="box-card">
            <h3><span class="material-symbols-outlined">person</span> 2. Contact Details</h3>
            <div class="row-2">
              <div class="field">
                <label>Full Name *</label>
                <input type="text" [(ngModel)]="form.customerName" name="customerName" placeholder="e.g. First Last" required />
              </div>
              <div class="field">
                <label>Email Address *</label>
                <input type="email" [(ngModel)]="form.customerEmail" name="customerEmail" placeholder="name@company.com" required />
              </div>
            </div>
            <div class="row-2">
              <div class="field">
                <label>Phone Number</label>
                <input type="tel" [(ngModel)]="form.customerPhone" name="customerPhone" placeholder="e.g. +0 (000) 000-0000" />
              </div>
              <div class="field">
                <label>Order Notes (Optional)</label>
                <input type="text" [(ngModel)]="form.customerOrderNotes" name="orderNotes" placeholder="Delivery instructions or special requests" />
              </div>
            </div>
          </div>

          <!-- 3. Payment Method -->
          <div class="box-card">
            <h3><span class="material-symbols-outlined">credit_card</span> 3. Payment Method</h3>
            <div class="pay-options">
              <label class="pay-opt" *ngIf="bootstrap?.paymentMethods?.stripe?.enabled">
                <input type="radio" name="payProv" value="Stripe" [(ngModel)]="form.paymentProvider" />
                <span><strong>Stripe</strong> (Card, Apple Pay, Google Pay)</span>
              </label>
              <label class="pay-opt" *ngIf="bootstrap?.paymentMethods?.paypal?.enabled">
                <input type="radio" name="payProv" value="PayPal" [(ngModel)]="form.paymentProvider" />
                <span><strong>PayPal</strong></span>
              </label>
              <label class="pay-opt" *ngIf="bootstrap?.paymentMethods?.paystack?.enabled">
                <input type="radio" name="payProv" value="Paystack" [(ngModel)]="form.paymentProvider" />
                <span><strong>Paystack</strong></span>
              </label>
              <label class="pay-opt" *ngIf="bootstrap?.paymentMethods?.flutterwave?.enabled">
                <input type="radio" name="payProv" value="Flutterwave" [(ngModel)]="form.paymentProvider" />
                <span><strong>Flutterwave</strong></span>
              </label>
              <label class="pay-opt" *ngIf="form.fulfillmentType === 'ClickAndCollect' && bootstrap?.paymentMethods?.payAtCounter !== false">
                <input type="radio" name="payProv" value="CashAtCounter" [(ngModel)]="form.paymentProvider" />
                <span><strong>Pay at Counter</strong> (Cash or Card Machine on pickup)</span>
              </label>
              <label class="pay-opt" *ngIf="form.fulfillmentType !== 'ClickAndCollect' && bootstrap?.paymentMethods?.cashOnDelivery">
                <input type="radio" name="payProv" value="CashOnDelivery" [(ngModel)]="form.paymentProvider" />
                <span><strong>Cash on Delivery</strong> (Pay in cash when your order is delivered)</span>
              </label>
              <label class="pay-opt" *ngIf="bootstrap?.paymentMethods?.bankTransfer?.enabled">
                <input type="radio" name="payProv" value="BankTransfer" [(ngModel)]="form.paymentProvider" />
                <span><strong>Bank Transfer</strong></span>
              </label>
            </div>
            <div class="bank-box" *ngIf="form.paymentProvider === 'BankTransfer' && bootstrap?.paymentMethods?.bankTransfer?.instructions">
              {{ bootstrap.paymentMethods.bankTransfer.instructions }}
            </div>
          </div>

          <button type="submit" class="btn-submit" [disabled]="isSubmitting || cartItems.length === 0 || (form.fulfillmentType !== 'ClickAndCollect' && !quoteEligible)">
            {{ isSubmitting ? 'Placing Order...' : ('Place Order • ' + currencySymbol + (grandTotal | number:'1.2-2')) }}
          </button>
        </form>

        <!-- Summary Sidebar -->
        <aside class="summary-card">
          <h3>Order Summary</h3>
          <div *ngIf="cartItems.length === 0" class="muted">Your cart is currently empty.</div>
          <div class="sum-line" *ngFor="let item of cartItems">
            <span>{{ item.quantity }}x {{ item.title }}</span>
            <strong>{{ currencySymbol }}{{ (item.price * item.quantity) | number:'1.2-2' }}</strong>
          </div>
          <hr />

          <!-- Coupon Code Input & Live Validation -->
          <div class="coupon-box">
            <label class="coupon-label">Have a coupon code?</label>
            <div class="coupon-input-row" *ngIf="!appliedCoupon">
              <input
                type="text"
                [(ngModel)]="couponInput"
                (keyup.enter)="applyCoupon()"
                placeholder="Enter code (e.g. SAVE10)"
                class="coupon-input"
              />
              <button
                type="button"
                class="btn-apply-coupon"
                [disabled]="isValidatingCoupon || !couponInput.trim() || cartItems.length === 0"
                (click)="applyCoupon()"
              >
                {{ isValidatingCoupon ? '...' : 'Apply' }}
              </button>
            </div>
            <div class="coupon-applied-pill" *ngIf="appliedCoupon">
              <div>
                <strong>{{ appliedCoupon.code }}</strong>
                <small>{{ appliedCoupon.message }}</small>
              </div>
              <button type="button" class="btn-remove-coupon" (click)="removeCoupon()" title="Remove coupon">Remove</button>
            </div>
            <div class="coupon-err" *ngIf="couponError">{{ couponError }}</div>
          </div>

          <div class="sum-line"><span>Subtotal</span><span>{{ currencySymbol }}{{ subtotal | number:'1.2-2' }}</span></div>
          <div class="sum-line" *ngIf="form.fulfillmentType !== 'ClickAndCollect'"><span>Delivery</span><span>{{ deliveryFee > 0 ? (currencySymbol + (deliveryFee | number:'1.2-2')) : 'Free' }}</span></div>
          <div class="sum-line muted" *ngIf="bootstrap?.tax?.taxEnabled && estimatedTax > 0">
            <span>{{ bootstrap.tax.taxLabel || 'Tax' }} ({{ bootstrap.tax.defaultTaxRatePercent }}%{{ bootstrap.tax.pricesIncludeTax ? ' incl.' : '' }})</span>
            <span>{{ currencySymbol }}{{ estimatedTax | number:'1.2-2' }}</span>
          </div>
          <div class="sum-line discount-line" *ngIf="appliedCoupon && couponDiscount > 0">
            <span>Coupon ({{ appliedCoupon.code }})</span>
            <strong>-{{ currencySymbol }}{{ couponDiscount | number:'1.2-2' }}</strong>
          </div>
          <div class="sum-line total"><span>Total</span><strong>{{ currencySymbol }}{{ grandTotal | number:'1.2-2' }}</strong></div>
        </aside>
      </div>
    </div>
    <div *ngIf="checkoutSuffixHtml" [innerHTML]="checkoutSuffixHtml" (click)="onHydratedClick($event)"></div>
  `,
  styles: [`
    .checkout-shell { width: 100%; padding: 24px; box-sizing: border-box; background: var(--oz-store-bg, #f8fafc); color: var(--oz-store-text, #0f172a); }
    .checkout-shell.in-custom-shell { max-width: 1080px; margin: 0 auto; padding: 0 20px 24px; background: transparent; }
    :host ::ng-deep .oz-schk { padding-bottom: 12px !important; }
    :host ::ng-deep .oz-schk-surface,
    :host ::ng-deep .oz-schk-tracker:empty { display: none !important; }
    .page-title { font-size: 24px; font-weight: 800; color: var(--oz-store-text, #0f172a); margin-bottom: 20px; }
    .checkout-grid { display: grid; grid-template-columns: 2fr 1fr; gap: 22px; align-items: start; }
    @media (max-width: 900px) { .checkout-grid { grid-template-columns: 1fr; } }
    .left-col { display: flex; flex-direction: column; gap: 16px; }
    .box-card, .summary-card, .success-card { background: var(--oz-store-surface, #fff); border: 1px solid var(--oz-store-border, #e2e8f0); border-radius: 14px; padding: 20px; }
    .box-card h3, .summary-card h3 { margin: 0 0 14px; font-size: 15px; display: flex; align-items: center; gap: 8px; color: #0f172a; }
    .box-card h3 .material-symbols-outlined { color: #0050e5; }
    .fulfill-tabs { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; margin-bottom: 14px; }
    .f-tab { text-align: left; border: 2px solid #e2e8f0; border-radius: 10px; padding: 12px; background: #f8fafc; color: #0f172a; cursor: pointer; display: flex; flex-direction: column; gap: 3px; }
    .f-tab strong { color: #0f172a; }
    .f-tab.active { border-color: #0050e5; background: rgba(0,80,229,0.05); color: #0f172a; }
    .f-tab .material-symbols-outlined { color: #0050e5; }
    .f-tab small { color: #64748b; }
    .pickup-info { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; font-size: 13px; }
    .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    @media (max-width: 600px) { .row-2 { grid-template-columns: 1fr; } }
    .field { display: flex; flex-direction: column; gap: 5px; margin-bottom: 10px; }
    .field label { font-size: 12.5px; font-weight: 600; color: #334155; }
    .field input { padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; }
    .quote-row { display: flex; gap: 8px; }
    .quote-row input { flex: 1; }
    .quote-banner { padding: 9px 12px; border-radius: 8px; font-size: 12.5px; font-weight: 600; background: #dcfce7; color: #166534; }
    .quote-banner.err { background: #fee2e2; color: #dc2626; }
    .saved-addr-picker { margin-bottom: 14px; padding: 12px; border-radius: 10px; background: #f8fafc; border: 1px solid #e2e8f0; }
    .saved-addr-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .saved-addr-head label { font-size: 12.5px; font-weight: 700; color: #334155; }
    .manage-addr-link { font-size: 12px; font-weight: 600; color: #0050e5; text-decoration: none; }
    .manage-addr-link:hover { text-decoration: underline; }
    .saved-addr-chips { display: flex; gap: 8px; flex-wrap: wrap; }
    .saved-addr-chip { text-align: left; padding: 8px 12px; border-radius: 9px; border: 1.5px solid #cbd5e1; background: #fff; color: #0f172a; cursor: pointer; display: flex; flex-direction: column; gap: 2px; min-width: 140px; }
    .saved-addr-chip.active { border-color: #0050e5; background: #eff6ff; color: #0f172a; }
    .saved-addr-chip strong { font-size: 12.5px; color: #0f172a; }
    .saved-addr-chip small { font-size: 11px; color: #64748b; }
    .def-dot { color: #0050e5; font-weight: 700; }
    .pay-options { display: flex; flex-direction: column; gap: 10px; }
    .pay-opt { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 1px solid #e2e8f0; border-radius: 8px; font-size: 13px; cursor: pointer; }
    .bank-box { margin-top: 10px; padding: 10px 12px; background: #f8fafc; border-radius: 8px; font-size: 12.5px; white-space: pre-wrap; }
    .btn-submit { background: #0050e5; color: #fff; border: none; border-radius: 10px; padding: 14px; font-size: 15px; font-weight: 700; cursor: pointer; }
    .btn-submit:disabled { opacity: 0.5; cursor: not-allowed; }
    .sum-line { display: flex; justify-content: space-between; padding: 6px 0; font-size: 13.5px; }
    .sum-line.discount-line { color: #059669; font-weight: 600; }
    .sum-line.total { font-size: 17px; border-top: 1px solid #e2e8f0; padding-top: 10px; margin-top: 6px; }
    .coupon-box { margin: 10px 0 12px; padding: 10px 12px; border-radius: 10px; background: #f8fafc; border: 1px solid #e2e8f0; }
    .coupon-label { display: block; font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 6px; }
    .coupon-input-row { display: flex; gap: 6px; }
    .coupon-input { flex: 1; min-width: 0; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; font-family: monospace; text-transform: uppercase; font-weight: 700; }
    .btn-apply-coupon { padding: 0 14px; border: none; border-radius: 8px; background: #0050e5; color: #ffffff; font-size: 12.5px; font-weight: 700; cursor: pointer; }
    .btn-apply-coupon:disabled { opacity: 0.5; cursor: not-allowed; }
    .coupon-applied-pill { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border-radius: 8px; background: #ecfdf5; border: 1px solid #bbf7d0; color: #047857; font-size: 12px; }
    .coupon-applied-pill strong { display: block; font-family: monospace; font-size: 13px; }
    .coupon-applied-pill small { display: block; font-size: 11.5px; color: #065f46; }
    .btn-remove-coupon { border: none; background: transparent; color: #dc2626; font-size: 12px; font-weight: 700; cursor: pointer; }
    .coupon-err { margin-top: 6px; font-size: 12px; color: #dc2626; font-weight: 600; }
    .muted { color: #64748b; font-size: 13px; }
    .success-card { max-width: 560px; margin: 0 auto; text-align: center; }
    .ok-icon { font-size: 52px; color: #16a34a; }
    .pickup-banner { display: inline-block; background: #0050e5; color: #fff; border-radius: 12px; padding: 10px 24px; margin: 12px 0; }
    .pickup-banner span { display: block; font-size: 10px; font-weight: 700; opacity: 0.85; }
    .pickup-banner strong { font-size: 26px; }
    .success-btns { display: flex; justify-content: center; gap: 10px; margin-top: 18px; }
    .btn-blue { background: #0050e5; color: #fff; padding: 10px 18px; border-radius: 8px; text-decoration: none; font-weight: 700; font-size: 13px; }
    .btn-outline { background: #fff; color: #0f172a; border: 1px solid #cbd5e1; padding: 9px 14px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 13px; cursor: pointer; }
  `]
})
export class StoreCheckoutComponent implements OnInit, OnDestroy {
  cartItems: CartItem[] = [];
  bootstrap: any = null;
  currencySymbol = '';
  isLandingMode = false;

  // Active DB Template Hydration State (store_checkout)
  activeCheckoutTemplate: any = null;
  checkoutPrefixHtml: SafeHtml | null = null;
  checkoutSuffixHtml: SafeHtml | null = null;
  private readonly styleElementId = 'oz-store-checkout-tpl-css';
  deliveryFee = 0;
  quoteEligible = true;
  quoteMessage = '';
  estimatedMinutes = 0;
  detectingGps = false;
  isSubmitting = false;
  completedOrder: any = null;
  couponInput = '';
  isValidatingCoupon = false;
  appliedCoupon: { code: string; title: string; couponScope: string; discountAmount: number; message: string } | null = null;
  couponError = '';
  savedAddresses: any[] = [];
  selectedAddressId = '';
  private loggedInProfile: any = null;

  form: any = {
    fulfillmentType: 'ClickAndCollect',
    customerName: '',
    customerEmail: '',
    customerPhone: '',
    customerOrderNotes: '',
    shippingAddressLine1: '',
    shippingCity: '',
    shippingPostalCode: '',
    customerLatitude: null,
    customerLongitude: null,
    paymentProvider: 'CashAtCounter'
  };

  constructor(
    private cartService: CartService,
    private api: ApiService,
    private toast: ToastService,
    private presence: StorePresenceService,
    private router: Router,
    private sanitizer: DomSanitizer,
    private contentHydrator: ContentHydrationService
  ) {}

  ngOnInit(): void {
    this.presence.trackPage('Checkout');
    this.cartService.items$.subscribe((items: CartItem[]) => { this.cartItems = items; });
    this.api.get<any>('StorePublicApi/bootstrap').subscribe({
      next: (res) => {
        if (res?.isSuccess && res.data) {
          this.bootstrap = res.data;
          this.currencySymbol = res.data.currencySymbol || '';
          this.isLandingMode = res.data.storeOperatingMode === 'landing';
          this.selectDefaultPaymentProvider();
          if (this.activeCheckoutTemplate) this.rebuildHydratedCheckout();
        }
      }
    });
    this.prefillLoggedInCustomer();
    this.api.get<any>('WebsiteContentApi/theme/active-templates').subscribe({
      next: (res) => {
        const list: any[] = res?.data || [];
        const tpl = list.find(t => (t.categoryKey || '').toLowerCase() === 'store_checkout' && t.htmlTemplate);
        if (tpl) {
          this.activeCheckoutTemplate = tpl;
          this.injectTemplateCss(tpl.cssStyles || '');
          this.rebuildHydratedCheckout();
        }
      },
      error: () => { /* gracefully stay on built-in checkout */ }
    });
  }

  ngOnDestroy(): void {
    const el = document.getElementById(this.styleElementId);
    if (el) el.remove();
  }

  private prefillLoggedInCustomer(): void {
    const token = localStorage.getItem('token') || localStorage.getItem('access_token') || localStorage.getItem('oz_token');
    if (!token || token.length <= 10) return;

    this.api.get<any>('StorePublicApi/my-profile').subscribe({
      next: (res) => {
        const d = res?.data;
        if (!d) return;
        this.loggedInProfile = d;
        const fullName = (d.fullName || `${d.firstName || ''} ${d.lastName || ''}`.trim()).trim();
        if (!this.form.customerName && fullName) {
          this.form.customerName = fullName;
        }
        if (!this.form.customerEmail && d.email) {
          this.form.customerEmail = d.email;
        }
        if (!this.form.customerPhone && d.phoneNumber) {
          this.form.customerPhone = d.phoneNumber;
        }
        this.savedAddresses = Array.isArray(d.savedAddresses) ? d.savedAddresses : [];
        if (this.savedAddresses.length > 0 && !this.form.shippingAddressLine1) {
          const def = this.savedAddresses.find((a: any) => a.isDefault) || this.savedAddresses[0];
          this.selectSavedAddress(def, false);
        }
      },
      error: () => { /* guest or expired session — leave editable */ }
    });
  }

  selectSavedAddress(addr: any, triggerQuote = true): void {
    if (!addr) return;
    this.selectedAddressId = addr.id;
    this.form.shippingAddressLine1 = [addr.addressLine1, addr.addressLine2].filter(Boolean).join(', ');
    this.form.shippingCity = addr.city || '';
    this.form.shippingPostalCode = addr.postalCode || '';
    if (addr.recipientName) {
      this.form.customerName = addr.recipientName;
    } else if (this.loggedInProfile) {
      this.form.customerName = (this.loggedInProfile.fullName || `${this.loggedInProfile.firstName || ''} ${this.loggedInProfile.lastName || ''}`.trim()).trim();
    }
    if (addr.recipientPhone) {
      this.form.customerPhone = addr.recipientPhone;
    } else if (this.loggedInProfile?.phoneNumber) {
      this.form.customerPhone = this.loggedInProfile.phoneNumber;
    }
    if (addr.deliveryInstructions) {
      this.form.customerOrderNotes = addr.deliveryInstructions;
    }
    if (triggerQuote && this.form.fulfillmentType !== 'ClickAndCollect') {
      this.checkDeliveryQuote();
    }
  }

  useCustomAddress(): void {
    this.selectedAddressId = 'custom';
    this.form.shippingAddressLine1 = '';
    this.form.shippingCity = '';
    this.form.shippingPostalCode = '';
    if (this.loggedInProfile) {
      this.form.customerName = (this.loggedInProfile.fullName || `${this.loggedInProfile.firstName || ''} ${this.loggedInProfile.lastName || ''}`.trim()).trim();
      this.form.customerPhone = this.loggedInProfile.phoneNumber || '';
    }
  }

  private injectTemplateCss(css: string): void {
    let styleEl = document.getElementById(this.styleElementId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = this.styleElementId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = css || '';
  }

  private rebuildHydratedCheckout(): void {
    if (!this.activeCheckoutTemplate?.htmlTemplate) {
      this.checkoutPrefixHtml = null;
      this.checkoutSuffixHtml = null;
      return;
    }

    const html = this.contentHydrator.hydrate(
      this.activeCheckoutTemplate.htmlTemplate,
      {
        companyName: localStorage.getItem('tenant_name') || 'Store',
        store: { isDefaultLanding: this.isLandingMode }
      } as any,
      'store_checkout'
    );

    const slotMarker = '<div class="oz-slot-checkout" data-oz-slot="store-checkout"></div>';
    const idx = html.indexOf(slotMarker);
    if (idx >= 0) {
      this.checkoutPrefixHtml = this.sanitizer.bypassSecurityTrustHtml(html.slice(0, idx));
      this.checkoutSuffixHtml = this.sanitizer.bypassSecurityTrustHtml(html.slice(idx + slotMarker.length));
    } else {
      this.checkoutPrefixHtml = this.sanitizer.bypassSecurityTrustHtml(html);
      this.checkoutSuffixHtml = null;
    }
  }

  onHydratedClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    const link = target?.closest('a[href]') as HTMLAnchorElement | null;
    if (link) {
      const href = link.getAttribute('href') || '';
      if (href.startsWith('/')) {
        event.preventDefault();
        this.router.navigateByUrl(href);
      }
    }
  }

  get subtotal(): number {
    return this.cartItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
  }

  get estimatedTax(): number {
    if (!this.bootstrap?.tax?.taxEnabled || !this.bootstrap.tax.defaultTaxRatePercent) return 0;
    const rate = Number(this.bootstrap.tax.defaultTaxRatePercent) / 100;
    return this.bootstrap.tax.pricesIncludeTax
      ? this.subtotal - (this.subtotal / (1 + rate))
      : this.subtotal * rate;
  }

  get couponDiscount(): number {
    return this.appliedCoupon ? Number(this.appliedCoupon.discountAmount) || 0 : 0;
  }

  get grandTotal(): number {
    const fee = this.form.fulfillmentType === 'ClickAndCollect' ? 0 : this.deliveryFee;
    const addTax = this.bootstrap?.tax?.taxEnabled && !this.bootstrap.tax.pricesIncludeTax ? this.estimatedTax : 0;
    return Math.max(0, this.subtotal + fee + addTax - this.couponDiscount);
  }

  private selectDefaultPaymentProvider(): void {
    const pm = this.bootstrap?.paymentMethods;
    if (!pm) return;
    if (pm.stripe?.enabled) this.form.paymentProvider = 'Stripe';
    else if (pm.paystack?.enabled) this.form.paymentProvider = 'Paystack';
    else if (pm.paypal?.enabled) this.form.paymentProvider = 'PayPal';
    else if (pm.flutterwave?.enabled) this.form.paymentProvider = 'Flutterwave';
    else if (this.form.fulfillmentType === 'ClickAndCollect' && pm.payAtCounter !== false) this.form.paymentProvider = 'CashAtCounter';
    else if (this.form.fulfillmentType !== 'ClickAndCollect' && pm.cashOnDelivery) this.form.paymentProvider = 'CashOnDelivery';
    else if (pm.bankTransfer?.enabled) this.form.paymentProvider = 'BankTransfer';
    else this.form.paymentProvider = this.form.fulfillmentType === 'ClickAndCollect' ? 'CashAtCounter' : 'CashOnDelivery';
  }

  setFulfillment(mode: 'ClickAndCollect' | 'LocalDelivery'): void {
    this.form.fulfillmentType = mode;
    if (mode === 'ClickAndCollect' && this.form.paymentProvider === 'CashOnDelivery') {
      this.selectDefaultPaymentProvider();
    } else if (mode !== 'ClickAndCollect' && this.form.paymentProvider === 'CashAtCounter') {
      this.selectDefaultPaymentProvider();
    }
    if (mode === 'ClickAndCollect') {
      this.deliveryFee = 0;
      this.quoteEligible = true;
      this.quoteMessage = '';
      if (this.appliedCoupon) this.revalidateAppliedCoupon();
    } else if (this.form.shippingPostalCode) {
      this.checkDeliveryQuote();
    } else if (this.appliedCoupon) {
      this.revalidateAppliedCoupon();
    }
  }

  applyCoupon(): void {
    const code = this.couponInput.trim().toUpperCase();
    if (!code) return;
    this.couponError = '';
    this.isValidatingCoupon = true;
    const fee = this.form.fulfillmentType === 'ClickAndCollect' ? 0 : this.deliveryFee;
    const addTax = this.bootstrap?.tax?.taxEnabled && !this.bootstrap.tax.pricesIncludeTax ? this.estimatedTax : 0;

    this.api.post<any>('StorePublicApi/validate-coupon', {
      couponCode: code,
      subtotal: this.subtotal,
      deliveryFee: fee,
      taxAmount: addTax,
      fulfillmentType: this.form.fulfillmentType,
      customerEmail: this.form.customerEmail || null
    }).subscribe({
      next: (res) => {
        this.isValidatingCoupon = false;
        if (res?.isSuccess && res.data) {
          this.appliedCoupon = {
            code: res.data.code,
            title: res.data.title,
            couponScope: res.data.couponScope,
            discountAmount: Number(res.data.discountAmount) || 0,
            message: res.data.message || `Coupon ${res.data.code} applied.`
          };
          this.couponError = '';
          this.toast.success(this.appliedCoupon.message);
        }
      },
      error: (err) => {
        this.isValidatingCoupon = false;
        this.appliedCoupon = null;
        this.couponError = err?.error?.message || 'Invalid or expired coupon code.';
      }
    });
  }

  private revalidateAppliedCoupon(): void {
    if (!this.appliedCoupon) return;
    this.couponInput = this.appliedCoupon.code;
    this.applyCoupon();
  }

  removeCoupon(): void {
    this.appliedCoupon = null;
    this.couponInput = '';
    this.couponError = '';
  }

  useMyGpsLocation(): void {
    if (!navigator.geolocation) {
      this.toast.error('Geolocation is not supported by your browser.');
      return;
    }
    this.detectingGps = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.detectingGps = false;
        this.form.customerLatitude = Number(pos.coords.latitude.toFixed(6));
        this.form.customerLongitude = Number(pos.coords.longitude.toFixed(6));
        this.checkDeliveryQuote();
      },
      () => {
        this.detectingGps = false;
        this.toast.error('Unable to read your GPS location. Enter your postal code or address instead.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  checkDeliveryQuote(): void {
    if (!this.form.shippingPostalCode && !this.form.shippingAddressLine1 && !this.form.customerLatitude) return;
    this.api.post<any>('StorePublicApi/delivery-quote', {
      addressLine1: this.form.shippingAddressLine1,
      city: this.form.shippingCity,
      postalCode: this.form.shippingPostalCode,
      customerLatitude: this.form.customerLatitude,
      customerLongitude: this.form.customerLongitude,
      subtotal: this.subtotal
    }).subscribe({
      next: (res) => {
        if (res?.isSuccess && res.data) {
          this.quoteEligible = !!res.data.eligible;
          this.deliveryFee = Number(res.data.fee) || 0;
          this.estimatedMinutes = Number(res.data.estimatedMinutes) || 0;
          this.quoteMessage = res.data.message || '';
          if (this.appliedCoupon) this.revalidateAppliedCoupon();
        }
      }
    });
  }

  onPlaceOrder(): void {
    if (this.cartItems.length === 0) return;
    this.isSubmitting = true;
    this.api.post<any>('StorePublicApi/checkout', {
      ...this.form,
      sessionId: this.presence.getSessionId(),
      couponCode: this.appliedCoupon?.code || null,
      items: this.cartItems.map(i => ({ productId: i.productId, quantity: i.quantity }))
    }).subscribe({
      next: (res) => {
        this.isSubmitting = false;
        if (res?.isSuccess && res.data) {
          this.completedOrder = res.data;
          this.cartService.clearCart();
          this.toast.success('Order placed successfully.');
        }
      },
      error: (err) => {
        this.isSubmitting = false;
        this.toast.error(err?.error?.message || 'Unable to place order.');
      }
    });
  }
}
