import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ApiService } from '../../core/services/api.service';

/**
 * Public Live Store Order Lookup & Tracker (/store/track and /store/track/:orderNumber).
 * Allows guest or signed-in buyers to track by Order Number / Payment Reference,
 * or by Pickup Code + Email/Phone, with automatic 20-second status polling while active.
 */
@Component({
  selector: 'app-store-order-track',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <div class="track-shell">
      <div class="track-container">
        <!-- Lookup Form (shown on /store/track or when searching another order) -->
        <div class="track-card lookup-card" *ngIf="showLookupForm">
          <div class="lookup-head">
            <span class="material-symbols-outlined lookup-ico">local_shipping</span>
            <div>
              <span class="eyebrow">STORE ORDER TRACKER</span>
              <h1>Track Your Order</h1>
              <p class="muted">Enter your Order Number, Payment Reference, or short Pickup Code to see live preparation &amp; delivery status.</p>
            </div>
          </div>

          <div class="lookup-tabs">
            <button type="button" class="lt-btn" [class.active]="lookupMode === 'ref'" (click)="lookupMode = 'ref'; errorMsg = ''">
              Order # / Payment Ref
            </button>
            <button type="button" class="lt-btn" [class.active]="lookupMode === 'pickup'" (click)="lookupMode = 'pickup'; errorMsg = ''">
              Pickup Code + Contact
            </button>
          </div>

          <form *ngIf="lookupMode === 'ref'" (ngSubmit)="submitReferenceLookup()" class="lookup-form">
            <label class="field-lbl">Order Number or Payment Reference</label>
            <input
              type="text"
              [(ngModel)]="referenceInput"
              name="referenceInput"
              placeholder="e.g. STR-20261202-9145"
              class="text-input"
              required
            />
            <button type="submit" class="btn-blue full-btn" [disabled]="isLoading || !referenceInput.trim()">
              <span class="material-symbols-outlined">search</span>
              <span>{{ isLoading ? 'Searching...' : 'Track Order' }}</span>
            </button>
          </form>

          <form *ngIf="lookupMode === 'pickup'" (ngSubmit)="submitPickupLookup()" class="lookup-form">
            <div class="two-col">
              <div>
                <label class="field-lbl">Pickup Code</label>
                <input
                  type="text"
                  [(ngModel)]="pickupCodeInput"
                  name="pickupCodeInput"
                  placeholder="e.g. U44"
                  class="text-input"
                  required
                />
              </div>
              <div>
                <label class="field-lbl">Email or Phone Number</label>
                <input
                  type="text"
                  [(ngModel)]="contactInput"
                  name="contactInput"
                  placeholder="Email or last 4+ digits of phone"
                  class="text-input"
                  required
                />
              </div>
            </div>
            <button type="submit" class="btn-blue full-btn" [disabled]="isLoading || !pickupCodeInput.trim() || !contactInput.trim()">
              <span class="material-symbols-outlined">search</span>
              <span>{{ isLoading ? 'Searching...' : 'Find My Order' }}</span>
            </button>
          </form>

          <div class="err-banner" *ngIf="errorMsg">
            <span class="material-symbols-outlined">error_outline</span>
            <span>{{ errorMsg }}</span>
          </div>

          <div class="lookup-footer">
            <a routerLink="/store" class="link-back">← Back to Storefront</a>
            <a routerLink="/store/account" class="link-back">View My Account Orders</a>
          </div>
        </div>

        <!-- Loading State -->
        <div class="track-card loading-box" *ngIf="!showLookupForm && isLoading && !order">
          <div class="spinner"></div>
          <p class="muted">Loading live order status...</p>
        </div>

        <!-- Not Found State (direct URL lookup failed) -->
        <div class="track-card not-found" *ngIf="!showLookupForm && !isLoading && !order && errorMsg">
          <span class="material-symbols-outlined err-icon">search_off</span>
          <h2>Order Not Found</h2>
          <p class="muted">{{ errorMsg }}</p>
          <div class="nf-actions">
            <button type="button" class="btn-outline" (click)="openLookupForm()">Try Another Reference</button>
            <a routerLink="/store" class="btn-blue">Back to Store</a>
          </div>
        </div>

        <!-- Live Order Result -->
        <div class="track-card" *ngIf="order && !showLookupForm">
          <div class="track-top">
            <div>
              <div class="live-eyebrow-row">
                <span class="eyebrow">LIVE ORDER TRACKER</span>
                <span class="auto-pill" *ngIf="isPollingActive">Auto-updating</span>
              </div>
              <h1>Order #{{ order.orderNumber }}</h1>
              <p class="muted">{{ formatFulfillment(order.fulfillmentType) }} • Placed {{ order.createdAtUtc | date:'medium' }}</p>
            </div>
            <div class="pickup-box" *ngIf="order.pickupCode">
              <span>PICKUP CODE</span>
              <strong>#{{ order.pickupCode }}</strong>
            </div>
          </div>

          <!-- Cancelled / Refunded Status Alert -->
          <div class="alert-status-banner" *ngIf="order.orderStatus === 'Refunded' || order.orderStatus === 'Cancelled'">
            <span class="material-symbols-outlined">info</span>
            <div>
              <strong>Order {{ order.orderStatus }}</strong>
              <div *ngIf="order.refundedAmount > 0">
                Refunded {{ order.currencySymbol }}{{ order.refundedAmount | number:'1.2-2' }}
                <span *ngIf="order.refundReason"> — {{ order.refundReason }}</span>
              </div>
            </div>
          </div>

          <!-- 4-Step Progress Stepper -->
          <div class="stepper" *ngIf="order.orderStatus !== 'Refunded' && order.orderStatus !== 'Cancelled'">
            <div class="step" [class.done]="stepRank >= 1"><span>1</span><strong>Received</strong></div>
            <div class="step" [class.done]="stepRank >= 2"><span>2</span><strong>Preparing</strong></div>
            <div class="step" [class.done]="stepRank >= 3"><span>3</span><strong>{{ order.fulfillmentType === 'ClickAndCollect' ? 'Ready for Pickup' : 'Out for Delivery' }}</strong></div>
            <div class="step" [class.done]="stepRank >= 4"><span>4</span><strong>Completed</strong></div>
          </div>

          <!-- Live Courier Banner -->
          <div class="courier-banner" *ngIf="order.courierTrackingUrl">
            <div>
              <strong>Live Courier Assigned ({{ order.courierProvider }})</strong>
              <div class="muted">Status: {{ order.courierStatus || 'In Transit' }}</div>
            </div>
            <a [href]="order.courierTrackingUrl" target="_blank" rel="noopener" class="btn-blue">
              <span class="material-symbols-outlined">location_on</span> Track Rider Live
            </a>
          </div>

          <!-- Itemized Receipt -->
          <div class="items-box">
            <h3>Order Summary</h3>
            <div class="line" *ngFor="let i of order.items">
              <span>{{ i.quantity }}x {{ i.productTitle }}</span>
              <strong>{{ order.currencySymbol }}{{ i.lineTotal | number:'1.2-2' }}</strong>
            </div>
            <div class="line muted" *ngIf="order.shippingFee > 0">
              <span>Delivery Fee</span>
              <span>{{ order.currencySymbol }}{{ order.shippingFee | number:'1.2-2' }}</span>
            </div>
            <div class="line disc" *ngIf="order.discountAmount > 0">
              <span>Discount <span *ngIf="order.couponCode">({{ order.couponCode }})</span></span>
              <span>-{{ order.currencySymbol }}{{ order.discountAmount | number:'1.2-2' }}</span>
            </div>
            <div class="line muted" *ngIf="order.taxAmount > 0">
              <span>Tax</span>
              <span>{{ order.currencySymbol }}{{ order.taxAmount | number:'1.2-2' }}</span>
            </div>
            <div class="line total">
              <span>Total ({{ order.paymentProvider || 'Payment' }} · {{ order.paymentStatus }})</span>
              <strong>{{ order.currencySymbol }}{{ order.totalAmount | number:'1.2-2' }}</strong>
            </div>
            <div class="line refund-line" *ngIf="order.refundedAmount > 0">
              <span>Refunded</span>
              <strong>-{{ order.currencySymbol }}{{ order.refundedAmount | number:'1.2-2' }}</strong>
            </div>
          </div>

          <div class="track-actions">
            <button type="button" class="btn-outline" (click)="openLookupForm()">Track Another Order</button>
            <button type="button" class="btn-outline" (click)="loadOrder(false)">Refresh Status</button>
            <a routerLink="/store" class="btn-blue">Back to Store</a>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .track-shell { width: 100%; min-height: 70vh; padding: 24px 16px; box-sizing: border-box; background: #f8fafc; }
    .track-container { max-width: 740px; margin: 0 auto; }
    .track-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 28px; box-shadow: 0 10px 30px rgba(15,23,42,0.05); }

    .lookup-head { display: flex; gap: 14px; align-items: flex-start; margin-bottom: 20px; }
    .lookup-ico { font-size: 32px; color: #0050e5; background: rgba(0,80,229,0.08); padding: 10px; border-radius: 12px; }
    .lookup-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 18px; }
    .lt-btn { padding: 10px; border-radius: 9px; border: 1px solid #cbd5e1; background: #f8fafc; font-weight: 700; font-size: 13px; color: #475569; cursor: pointer; }
    .lt-btn.active { background: #0050e5; border-color: #0050e5; color: #fff; }
    .lookup-form { display: flex; flex-direction: column; gap: 12px; }
    .two-col { display: grid; grid-template-columns: 1fr 1.6fr; gap: 10px; }
    .field-lbl { display: block; font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 5px; }
    .text-input { width: 100%; padding: 11px 12px; border: 1px solid #cbd5e1; border-radius: 9px; font-size: 14px; outline: none; box-sizing: border-box; }
    .text-input:focus { border-color: #0050e5; box-shadow: 0 0 0 3px rgba(0,80,229,0.1); }
    .full-btn { width: 100%; justify-content: center; padding: 12px; font-size: 14px; }
    .err-banner { margin-top: 14px; padding: 10px 12px; border-radius: 9px; background: #fee2e2; color: #b91c1c; font-size: 13px; font-weight: 600; display: flex; align-items: center; gap: 8px; }
    .lookup-footer { margin-top: 20px; padding-top: 14px; border-top: 1px solid #f1f5f9; display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    .link-back { font-size: 13px; font-weight: 700; color: #0050e5; text-decoration: none; }
    .link-back:hover { text-decoration: underline; }

    .loading-box, .not-found { text-align: center; display: flex; flex-direction: column; align-items: center; gap: 10px; }
    .spinner { width: 32px; height: 32px; border: 3px solid #e2e8f0; border-top-color: #0050e5; border-radius: 50%; animation: spin 0.8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
    .nf-actions { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; margin-top: 8px; }

    .track-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; flex-wrap: wrap; margin-bottom: 20px; }
    .live-eyebrow-row { display: flex; align-items: center; gap: 8px; }
    .eyebrow { font-size: 11px; font-weight: 800; letter-spacing: 0.08em; color: #0050e5; }
    .auto-pill { font-size: 10.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: #dcfce7; color: #15803d; }
    h1 { margin: 4px 0; font-size: 22px; color: #0f172a; }
    .muted { color: #64748b; font-size: 13px; margin: 0; }
    .pickup-box { background: #0050e5; color: #fff; border-radius: 12px; padding: 10px 18px; text-align: center; }
    .pickup-box span { display: block; font-size: 10px; font-weight: 700; opacity: 0.85; }
    .pickup-box strong { font-size: 24px; letter-spacing: 0.05em; }

    .alert-status-banner { display: flex; align-items: flex-start; gap: 10px; padding: 12px 14px; border-radius: 10px; background: #fee2e2; color: #991b1b; font-size: 13px; margin-bottom: 18px; }
    .stepper { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 22px; }
    .step { background: #f1f5f9; border-radius: 10px; padding: 12px 8px; text-align: center; color: #64748b; font-size: 12px; }
    .step span { display: inline-flex; width: 22px; height: 22px; border-radius: 50%; background: #cbd5e1; color: #fff; align-items: center; justify-content: center; font-weight: 800; margin-bottom: 6px; }
    .step strong { display: block; }
    .step.done { background: rgba(0,80,229,0.08); color: #0050e5; }
    .step.done span { background: #0050e5; }
    .courier-banner { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 12px; padding: 14px; margin-bottom: 20px; }

    .items-box { border-top: 1px solid #e2e8f0; padding-top: 16px; margin-bottom: 20px; }
    .items-box h3 { margin: 0 0 12px; font-size: 15px; }
    .line { display: flex; justify-content: space-between; gap: 10px; padding: 6px 0; font-size: 13.5px; }
    .line.disc { color: #b45309; font-weight: 600; }
    .line.total { border-top: 1px solid #e2e8f0; margin-top: 8px; padding-top: 12px; font-size: 15px; }
    .line.refund-line { color: #dc2626; font-weight: 700; }
    .track-actions { display: flex; justify-content: flex-end; gap: 10px; flex-wrap: wrap; }
    .btn-blue { display: inline-flex; align-items: center; gap: 6px; background: #0050e5; color: #fff; padding: 10px 16px; border-radius: 8px; text-decoration: none; font-weight: 700; font-size: 13px; border: none; cursor: pointer; }
    .btn-blue:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-outline { background: #fff; color: #0f172a; border: 1px solid #cbd5e1; padding: 10px 16px; border-radius: 8px; font-weight: 600; font-size: 13px; cursor: pointer; }
    .err-icon { font-size: 40px; color: #94a3b8; }

    @media (max-width: 600px) {
      .track-card { padding: 18px 14px; }
      .two-col { grid-template-columns: 1fr; }
      .stepper { grid-template-columns: repeat(2, 1fr); }
      .track-actions { display: grid; grid-template-columns: 1fr; }
      .track-actions button, .track-actions a { justify-content: center; width: 100%; box-sizing: border-box; }
    }
  `]
})
export class StoreOrderTrackComponent implements OnInit, OnDestroy {
  orderNumber = '';
  showLookupForm = false;
  lookupMode: 'ref' | 'pickup' = 'ref';
  referenceInput = '';
  pickupCodeInput = '';
  contactInput = '';

  isLoading = false;
  errorMsg = '';
  order: any = null;
  private pollTimer: any = null;

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private api: ApiService
  ) {}

  ngOnInit(): void {
    this.route.paramMap.subscribe(params => {
      const ref = params.get('orderNumber');
      if (ref && ref.trim()) {
        this.orderNumber = ref.trim();
        this.referenceInput = this.orderNumber;
        this.showLookupForm = false;
        this.loadOrder(false);
      } else {
        this.stopPolling();
        this.order = null;
        this.showLookupForm = true;
      }
    });
  }

  ngOnDestroy(): void {
    this.stopPolling();
  }

  get isPollingActive(): boolean {
    return !!this.pollTimer;
  }

  get stepRank(): number {
    switch (this.order?.orderStatus) {
      case 'Pending': return 1;
      case 'Processing': return this.order?.courierStatus ? 3 : 2;
      case 'Completed': return 4;
      default: return 0;
    }
  }

  openLookupForm(): void {
    this.stopPolling();
    this.showLookupForm = true;
    this.errorMsg = '';
  }

  submitReferenceLookup(): void {
    const clean = this.referenceInput.trim();
    if (!clean) return;
    this.orderNumber = clean;
    this.errorMsg = '';
    this.loadOrder(true);
  }

  submitPickupLookup(): void {
    const code = this.pickupCodeInput.trim();
    const contact = this.contactInput.trim();
    if (!code || !contact) return;

    this.isLoading = true;
    this.errorMsg = '';
    const qs = `pickupCode=${encodeURIComponent(code)}&contact=${encodeURIComponent(contact)}`;
    this.api.get<any>(`StorePublicApi/track-lookup?${qs}`).subscribe({
      next: (res) => {
        this.isLoading = false;
        if (res?.isSuccess && res.data) {
          this.order = res.data;
          this.orderNumber = res.data.orderNumber;
          this.showLookupForm = false;
          this.syncPolling();
          this.router.navigate(['/store/track', res.data.orderNumber], { replaceUrl: true });
        } else {
          this.errorMsg = res?.message || 'Order not found.';
        }
      },
      error: (err) => {
        this.isLoading = false;
        this.errorMsg = err?.error?.message || 'No order matched that pickup code and contact details.';
      }
    });
  }

  loadOrder(fromLookupForm = false): void {
    if (!this.orderNumber) return;
    this.isLoading = true;
    this.errorMsg = '';
    this.api.get<any>(`StorePublicApi/track/${encodeURIComponent(this.orderNumber)}`).subscribe({
      next: (res) => {
        this.isLoading = false;
        if (res?.isSuccess && res.data) {
          this.order = res.data;
          this.showLookupForm = false;
          this.syncPolling();
          if (fromLookupForm) {
            this.router.navigate(['/store/track', res.data.orderNumber], { replaceUrl: true });
          }
        } else {
          this.errorMsg = res?.message || 'Order not found.';
        }
      },
      error: (err) => {
        this.isLoading = false;
        this.errorMsg = err?.error?.message || 'Order reference not found.';
      }
    });
  }

  formatFulfillment(type: string): string {
    switch (type) {
      case 'LocalDelivery': return 'Local Delivery';
      case 'ThirdPartyCourier': return 'Courier Delivery';
      default: return 'Click & Collect';
    }
  }

  private syncPolling(): void {
    const st = this.order?.orderStatus;
    if (st === 'Pending' || st === 'Processing') {
      if (!this.pollTimer) {
        this.pollTimer = setInterval(() => {
          if (typeof document !== 'undefined' && document.hidden) return;
          this.loadOrder(false);
        }, 20000);
      }
    } else {
      this.stopPolling();
    }
  }

  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }
}
