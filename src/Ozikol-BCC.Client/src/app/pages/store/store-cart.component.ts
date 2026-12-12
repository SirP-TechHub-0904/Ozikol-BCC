import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { StorePresenceService } from '../../core/services/store-presence.service';
import { CartService, CartItem } from '../../core/services/cart.service';
import { ContentHydrationService } from '../admin/content/templates/services/content-hydration.service';

@Component({
  selector: 'app-store-cart',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  template: `
    <div *ngIf="cartPrefixHtml" [innerHTML]="cartPrefixHtml" (click)="onHydratedClick($event)"></div>
    <div class="cart-page-container" [class.in-custom-shell]="!!cartPrefixHtml">
      <h1 class="cart-title" *ngIf="!cartPrefixHtml">Your Shopping Cart</h1>

      <div *ngIf="items.length === 0" class="empty-cart-card">
        <span class="material-symbols-outlined empty-icon">shopping_cart</span>
        <h2>Your cart is currently empty</h2>
        <p>Browse our store catalog to add items to your cart.</p>
        <a [routerLink]="isLandingMode ? '/' : '/store'" class="btn btn-primary" style="margin-top: 16px;">
          <span class="material-symbols-outlined">storefront</span>
          <span>Browse Storefront</span>
        </a>
      </div>

      <div *ngIf="items.length > 0" class="cart-grid">
        <!-- Card-Like Responsive Item List -->
        <div class="cart-items-col">
          <div class="cart-cards-list">
            <div class="cart-item-card" *ngFor="let item of items">
              <div class="cart-card-left">
                <img *ngIf="item.coverImageUrl" [src]="item.coverImageUrl" [alt]="item.title" class="cart-item-thumb" />
                <div *ngIf="!item.coverImageUrl" class="cart-item-thumb-placeholder">
                  <span class="material-symbols-outlined">inventory_2</span>
                </div>
                <div class="cart-item-info">
                  <a [routerLink]="[isLandingMode ? '/product' : '/store/product', item.slug]" class="item-title">{{ item.title }}</a>
                  <div class="item-meta">
                    <span class="unit-price">{{ currencySymbol }}{{ item.price | number:'1.2-2' }} each</span>
                    <span class="item-dot" *ngIf="getTypeName(item.productType)">•</span>
                    <span class="item-archetype">{{ getTypeName(item.productType) }}</span>
                  </div>
                </div>
              </div>

              <div class="cart-card-right">
                <div class="qty-control">
                  <button type="button" (click)="cartService.updateQuantity(item.productId, item.quantity - 1)" class="btn-qty" aria-label="Decrease quantity">-</button>
                  <span class="qty-num">{{ item.quantity }}</span>
                  <button type="button" (click)="cartService.updateQuantity(item.productId, item.quantity + 1)" class="btn-qty" aria-label="Increase quantity">+</button>
                </div>
                <div class="line-total">{{ currencySymbol }}{{ (item.price * item.quantity) | number:'1.2-2' }}</div>
                <button type="button" (click)="cartService.removeItem(item.productId)" class="btn-remove" title="Remove Item" aria-label="Remove item">
                  <span class="material-symbols-outlined">close</span>
                </button>
              </div>
            </div>
          </div>

          <div class="cart-table-footer">
            <button type="button" (click)="cartService.clearCart()" class="btn-clear-cart">
              <span class="material-symbols-outlined">delete_sweep</span>
              <span>Clear Cart</span>
            </button>
            <a [routerLink]="isLandingMode ? '/' : '/store'" class="btn-continue">← Continue Shopping</a>
          </div>
        </div>

        <!-- Summary & Checkout Card -->
        <div class="cart-summary-card">
          <h3 class="summary-heading">Order Summary</h3>

          <div class="summary-line">
            <span>Items ({{ cartService.getItemCount() }})</span>
            <span>{{ currencySymbol }}{{ cartService.getSubtotal() | number:'1.2-2' }}</span>
          </div>
          <div class="summary-line">
            <span>Estimated Taxes</span>
            <span>{{ currencySymbol }}{{ 0 | number:'1.2-2' }}</span>
          </div>

          <div class="summary-total-line">
            <span>Order Total</span>
            <span class="total-amount">{{ currencySymbol }}{{ cartService.getSubtotal() | number:'1.2-2' }}</span>
          </div>

          <a [routerLink]="isLandingMode ? '/checkout' : '/store/checkout'" class="btn btn-primary btn-block btn-lg" style="margin-top: 20px;">
            <span class="material-symbols-outlined">lock</span>
            <span>Proceed to Checkout</span>
          </a>

          <div class="security-badge">
            <span class="material-symbols-outlined">verified_user</span>
            <span>Encrypted SSL Checkout</span>
          </div>
        </div>
      </div>
    </div>
    <div *ngIf="cartSuffixHtml" [innerHTML]="cartSuffixHtml" (click)="onHydratedClick($event)"></div>
  `,
  styles: [`
    .cart-page-container { width: 100%; padding: 24px; box-sizing: border-box; background: var(--oz-store-bg, #f8fafc); color: var(--oz-store-text, #0f172a); }
    .cart-page-container.in-custom-shell { max-width: 1120px; margin: 0 auto; padding: 0 20px 48px; background: transparent; }
    :host ::ng-deep .oz-scart { padding-bottom: 12px !important; }
    :host ::ng-deep .oz-scart-surface,
    :host ::ng-deep .oz-scart-card,
    :host ::ng-deep .oz-scart-footer { display: none !important; }
    .cart-title { font-size: 26px; font-weight: 800; color: var(--oz-store-text, #0f172a); margin-bottom: 24px; }

    .empty-cart-card {
      background: var(--oz-store-surface, #ffffff); border: 1px solid var(--oz-store-border, #e2e8f0); border-radius: 16px; padding: 64px 20px; text-align: center; color: var(--oz-store-muted, #64748b);
    }
    .empty-icon { font-size: 64px; color: #94a3b8; margin-bottom: 12px; }
    .empty-cart-card h2 { color: var(--oz-store-text, #0f172a); margin: 0 0 6px; }

    .cart-grid { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 24px; align-items: start; }
    @media (max-width: 900px) { .cart-grid { grid-template-columns: 1fr; } }

    .cart-items-col { display: flex; flex-direction: column; gap: 14px; }
    .cart-cards-list { display: flex; flex-direction: column; gap: 12px; }
    .cart-item-card {
      background: var(--oz-store-surface, #ffffff);
      border: 1px solid var(--oz-store-border, #e2e8f0);
      border-radius: 14px;
      padding: 14px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      box-shadow: 0 1px 3px rgba(15, 23, 42, 0.03);
    }
    .cart-card-left { display: flex; align-items: center; gap: 14px; min-width: 0; flex: 1; }
    .cart-item-thumb { width: 64px; height: 64px; border-radius: 10px; object-fit: cover; flex-shrink: 0; border: 1px solid var(--oz-store-border, #e2e8f0); }
    .cart-item-thumb-placeholder {
      width: 64px; height: 64px; border-radius: 10px; background: #f1f5f9; color: #94a3b8;
      display: flex; align-items: center; justify-content: center; flex-shrink: 0;
    }
    .cart-item-info { min-width: 0; flex: 1; }
    .item-title { display: block; font-size: 15px; font-weight: 700; color: var(--oz-store-text, #0f172a); text-decoration: none; line-height: 1.35; margin-bottom: 4px; }
    .item-title:hover { color: var(--oz-store-accent, #0050e5); }
    .item-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; font-size: 13px; color: var(--oz-store-muted, #64748b); }
    .item-dot { opacity: 0.5; }
    .item-archetype { font-size: 12px; }

    .cart-card-right { display: flex; align-items: center; gap: 16px; flex-shrink: 0; }
    .qty-control { display: inline-flex; align-items: center; border: 1px solid #cbd5e1; border-radius: 8px; background: #f8fafc; overflow: hidden; }
    .btn-qty {
      width: 32px; height: 32px; min-width: 32px; min-height: 32px; padding: 0; margin: 0;
      display: inline-flex; align-items: center; justify-content: center; line-height: 1;
      border: none; background: transparent; font-size: 16px; font-weight: 700; cursor: pointer; color: #334155;
      box-shadow: none;
    }
    .btn-qty:hover { color: var(--oz-store-accent, #0050e5); background: rgba(0, 80, 229, 0.06); }
    .qty-num { min-width: 28px; text-align: center; font-size: 13.5px; font-weight: 700; color: var(--oz-store-text, #0f172a); line-height: 1; }
    .line-total { font-size: 16px; font-weight: 800; color: var(--oz-store-text, #0f172a); min-width: 72px; text-align: right; }
    .btn-remove {
      width: 32px; height: 32px; min-width: 32px; min-height: 32px; padding: 0; margin: 0;
      border-radius: 8px; border: 1px solid transparent; background: transparent; box-shadow: none;
      color: #94a3b8; display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
    }
    .btn-remove:hover { background: #fef2f2; color: #ef4444; border-color: #fecaca; }
    .btn-remove .material-symbols-outlined { font-size: 18px; }

    .cart-table-footer {
      display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;
      padding: 12px 16px; background: var(--oz-store-surface, #ffffff); border: 1px solid var(--oz-store-border, #e2e8f0); border-radius: 12px;
    }
    .btn-clear-cart { display: inline-flex; align-items: center; gap: 5px; border: none; background: transparent; color: #ef4444; font-size: 13px; font-weight: 600; cursor: pointer; padding: 6px 8px; border-radius: 8px; }
    .btn-clear-cart:hover { background: #fef2f2; }
    .btn-continue { color: var(--oz-store-accent, #0050e5); text-decoration: none; font-size: 13.5px; font-weight: 600; }

    .cart-summary-card { background: var(--oz-store-surface, #ffffff); border: 1px solid var(--oz-store-border, #e2e8f0); border-radius: 14px; padding: 22px; height: fit-content; position: sticky; top: 88px; }
    .summary-heading { margin: 0 0 16px; font-size: 18px; font-weight: 700; color: var(--oz-store-text, #0f172a); padding-bottom: 12px; border-bottom: 1px solid #f1f5f9; }
    .summary-line { display: flex; justify-content: space-between; font-size: 14px; color: var(--oz-store-muted, #475569); margin-bottom: 10px; }
    .summary-total-line { display: flex; justify-content: space-between; align-items: baseline; font-size: 16px; font-weight: 700; color: var(--oz-store-text, #0f172a); margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--oz-store-border, #e2e8f0); }
    .total-amount { font-size: 24px; font-weight: 800; color: var(--oz-store-accent, #0050e5); }
    .btn-block { width: 100%; }
    .btn-lg { padding: 13px 16px; font-size: 15px; font-weight: 700; display: flex; align-items: center; justify-content: center; gap: 8px; text-decoration: none; box-sizing: border-box; border-radius: 10px; background: var(--oz-store-accent, #0050e5); color: #ffffff; }

    .security-badge { display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 11.5px; color: var(--oz-store-muted, #64748b); margin-top: 14px; }
    .security-badge span:first-child { font-size: 16px; color: #10b981; }

    @media (max-width: 640px) {
      .cart-page-container.in-custom-shell { padding: 0 14px 32px; }
      .cart-item-card { flex-direction: column; align-items: stretch; gap: 12px; padding: 14px; }
      .cart-card-right { justify-content: space-between; border-top: 1px solid #f1f5f9; padding-top: 10px; }
      .line-total { text-align: left; min-width: 0; flex: 1; margin-left: 8px; }
      .cart-summary-card { position: static; }
    }
  `]
})
export class StoreCartComponent implements OnInit, OnDestroy {
  items: CartItem[] = [];
  currencySymbol = '';
  currencyCode = '';
  isLandingMode = false;

  // Active DB Template Hydration State (store_cart)
  activeCartTemplate: any = null;
  cartPrefixHtml: SafeHtml | null = null;
  cartSuffixHtml: SafeHtml | null = null;
  private cartSub?: Subscription;
  private readonly styleElementId = 'oz-store-cart-tpl-css';

  constructor(
    public cartService: CartService,
    private api: ApiService,
    private router: Router,
    private presence: StorePresenceService,
    private sanitizer: DomSanitizer,
    private contentHydrator: ContentHydrationService
  ) {}

  ngOnInit(): void {
    this.presence.trackPage('Shopping Cart');
    this.cartSub = this.cartService.items$.subscribe(items => {
      this.items = items;
      if (this.activeCartTemplate) this.rebuildHydratedCart();
    });
    this.api.get<any>('StorePublicApi/bootstrap').subscribe({
      next: (raw) => { const res: any = raw?.value ?? raw;
        this.currencySymbol = res?.data?.currencySymbol || '';
        this.currencyCode = res?.data?.currencyCode || '';
        this.isLandingMode = res?.data?.storeOperatingMode === 'landing';
        if (this.activeCartTemplate) this.rebuildHydratedCart();
      }
    });
    this.api.get<any>('WebsiteContentApi/theme/active-templates').subscribe({
      next: (res) => {
        const list: any[] = res?.data || [];
        const tpl = list.find(t => (t.categoryKey || '').toLowerCase() === 'store_cart' && t.htmlTemplate);
        if (tpl) {
          this.activeCartTemplate = tpl;
          this.injectTemplateCss(tpl.cssStyles || '');
          this.rebuildHydratedCart();
        }
      },
      error: () => { /* gracefully stay on built-in cart */ }
    });
  }

  ngOnDestroy(): void {
    this.cartSub?.unsubscribe();
    const el = document.getElementById(this.styleElementId);
    if (el) el.remove();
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

  private rebuildHydratedCart(): void {
    if (!this.activeCartTemplate?.htmlTemplate) {
      this.cartPrefixHtml = null;
      this.cartSuffixHtml = null;
      return;
    }

    const html = this.contentHydrator.hydrate(
      this.activeCartTemplate.htmlTemplate,
      {
        companyName: localStorage.getItem('tenant_name') || 'Store',
        store: {
          isDefaultLanding: this.isLandingMode,
          currencySymbol: this.currencySymbol,
          cartCount: this.cartService.getItemCount(),
          cartTotal: this.cartService.getSubtotal()
        }
      } as any,
      'store_cart'
    );

    const slotMarker = '<div class="oz-slot-cart-widget" data-oz-slot="store-cart-widget"></div>';
    const idx = html.indexOf(slotMarker);
    if (idx >= 0) {
      this.cartPrefixHtml = this.sanitizer.bypassSecurityTrustHtml(html.slice(0, idx));
      this.cartSuffixHtml = this.sanitizer.bypassSecurityTrustHtml(html.slice(idx + slotMarker.length));
    } else {
      this.cartPrefixHtml = this.sanitizer.bypassSecurityTrustHtml(html);
      this.cartSuffixHtml = null;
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

  getTypeName(type: number): string {
    switch (type) {
      case 0: return 'Digital';
      case 1: return 'Service';
      case 2: return 'Physical';
      case 3: return 'Subscription';
      default: return 'Item';
    }
  }
}
