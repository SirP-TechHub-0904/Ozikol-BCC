import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router } from '@angular/router';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { CartService } from '../../core/services/cart.service';
import { ToastService } from '../../core/services/toast.service';
import { StorePresenceService } from '../../core/services/store-presence.service';
import { ContentHydrationService } from '../admin/content/templates/services/content-hydration.service';

@Component({
  selector: 'app-store-menu',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    <!-- Live Hydrated Store Menu Template (when an active store_menu template is installed) -->
    <div
      *ngIf="hydratedMenuHtml"
      class="oz-hydrated-store-menu"
      [innerHTML]="hydratedMenuHtml"
      (click)="onHydratedClick($event)"
    ></div>

    <!-- Built-in Store Menu Fallback (when no custom store_menu template is active) -->
    <div class="oz-menu-fallback" *ngIf="!hydratedMenuHtml">
      <div class="oz-menu-wrap">
        <div class="oz-menu-head">
          <span class="oz-menu-pill">{{ storeDisplayName || brandName || 'MENU' }}</span>
          <h1>{{ storeDisplayName || brandName || 'Our' }} Menu</h1>
          <p>Select any item below to go straight to checkout.</p>
          <div class="oz-menu-jump" *ngIf="categories.length > 0">
            <a [routerLink]="isLandingMode ? '/' : '/store'" class="oz-jump-chip">Full Storefront</a>
            <a *ngFor="let c of categories" [href]="'#menu-cat-' + c.id" class="oz-jump-chip">{{ c.title }}</a>
          </div>
        </div>

        <div *ngIf="loading" class="oz-menu-loading">Loading menu...</div>

        <div *ngIf="!loading && groupedCategories.length === 0" class="oz-menu-empty">
          No menu items available right now.
        </div>

        <div *ngFor="let cat of groupedCategories" [id]="'menu-cat-' + cat.id" class="oz-menu-cat-block">
          <div class="oz-menu-cat-header">
            <h2>{{ cat.title }}</h2>
            <p *ngIf="cat.description">{{ cat.description }}</p>
          </div>
          <div class="oz-menu-grid">
            <div *ngFor="let item of cat.products" class="oz-menu-item">
              <img *ngIf="item.coverImageUrl" [src]="item.coverImageUrl" [alt]="item.title" class="oz-menu-thumb" loading="lazy" />
              <div class="oz-menu-body">
                <div class="oz-menu-row">
                  <a [routerLink]="[isLandingMode ? '/product' : '/store/product', item.slug || item.id]" class="oz-menu-name">{{ item.title }}</a>
                  <span class="oz-menu-price">{{ currencySymbol }}{{ item.price | number:'1.2-2' }}</span>
                </div>
                <p *ngIf="item.shortDescription" class="oz-menu-desc">{{ item.shortDescription }}</p>
                <div class="oz-menu-actions">
                  <button type="button" class="oz-order-btn" (click)="orderNow(item)">Order Now</button>
                  <a [routerLink]="[isLandingMode ? '/product' : '/store/product', item.slug || item.id]" class="oz-details-link">Details</a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .oz-menu-fallback { padding: 48px 20px 72px; background: #f8fafc; min-height: 60vh; }
    .oz-menu-wrap { max-width: 1120px; margin: 0 auto; }
    .oz-menu-head { text-align: center; margin-bottom: 36px; }
    .oz-menu-pill { display: inline-block; padding: 4px 14px; border-radius: 999px; background: rgba(0,80,229,0.08); color: #0050e5; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; margin-bottom: 10px; }
    .oz-menu-head h1 { font-size: clamp(28px, 4vw, 38px); font-weight: 800; color: #0f172a; margin: 0 0 8px; }
    .oz-menu-head p { color: #64748b; margin: 0 0 20px; }
    .oz-menu-jump { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
    .oz-jump-chip { padding: 7px 15px; border-radius: 999px; background: #fff; border: 1px solid #cbd5e1; color: #1e293b; font-size: 13px; font-weight: 600; text-decoration: none; }
    .oz-jump-chip:hover { background: #0050e5; border-color: #0050e5; color: #fff; }
    .oz-menu-loading, .oz-menu-empty { text-align: center; padding: 48px 20px; color: #64748b; }
    .oz-menu-cat-block { margin-bottom: 40px; }
    .oz-menu-cat-header { border-bottom: 2px solid #e2e8f0; padding-bottom: 10px; margin-bottom: 18px; }
    .oz-menu-cat-header h2 { font-size: 22px; font-weight: 800; color: #0f172a; margin: 0; }
    .oz-menu-cat-header p { font-size: 14px; color: #64748b; margin: 4px 0 0; }
    .oz-menu-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
    @media (max-width: 768px) { .oz-menu-grid { grid-template-columns: 1fr; } }
    .oz-menu-item { display: flex; gap: 14px; background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 14px; }
    .oz-menu-thumb { width: 88px; height: 88px; border-radius: 12px; object-fit: cover; flex-shrink: 0; }
    .oz-menu-body { flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: space-between; }
    .oz-menu-row { display: flex; justify-content: space-between; gap: 10px; align-items: baseline; }
    .oz-menu-name { font-size: 15.5px; font-weight: 700; color: #0f172a; text-decoration: none; }
    .oz-menu-price { font-size: 15.5px; font-weight: 800; color: #0050e5; white-space: nowrap; }
    .oz-menu-desc { font-size: 13px; color: #64748b; margin: 6px 0 10px; }
    .oz-menu-actions { display: flex; align-items: center; gap: 12px; }
    .oz-order-btn { padding: 7px 16px; border: none; border-radius: 999px; background: #0f172a; color: #fff; font-size: 13px; font-weight: 700; cursor: pointer; }
    .oz-order-btn:hover { background: #0050e5; }
    .oz-details-link { font-size: 13px; font-weight: 600; color: #475569; text-decoration: none; }
  `]
})
export class StoreMenuComponent implements OnInit, OnDestroy {
  loading = true;
  categories: any[] = [];
  products: any[] = [];
  groupedCategories: any[] = [];
  currencySymbol = '';
  storeDisplayName = '';
  brandName = '';
  isLandingMode = false;

  hydratedMenuHtml: SafeHtml | null = null;
  private activeMenuTemplate: any = null;
  private readonly styleElementId = 'oz-store-menu-custom-style';
  private readonly colsStyleElementId = 'oz-store-menu-cols-style';
  private readonly scriptElementId = 'oz-store-menu-custom-js';
  menuProductsPerRow = 2;
  private cartSub?: Subscription;

  constructor(
    private api: ApiService,
    private cartService: CartService,
    private toast: ToastService,
    private router: Router,
    private storePresence: StorePresenceService,
    private contentHydrator: ContentHydrationService,
    private sanitizer: DomSanitizer
  ) {}

  ngOnInit(): void {
    this.isLandingMode = !this.router.url.startsWith('/store');
    this.loadStoreMetadata();
    this.loadMenuData();
    this.loadActiveMenuTemplate();
    this.cartSub = this.cartService.items$.subscribe(() => {
      if (this.activeMenuTemplate) {
        this.rebuildHydratedMenu();
      }
    });
  }

  ngOnDestroy(): void {
    this.cartSub?.unsubscribe();
    document.getElementById(this.styleElementId)?.remove();
    document.getElementById(this.colsStyleElementId)?.remove();
    document.getElementById(this.scriptElementId)?.remove();
  }

  private loadStoreMetadata(): void {
    this.api.get<any>('StorePublicApi/bootstrap').subscribe({
      next: (raw) => { const res: any = raw?.value ?? raw;
        const d = res?.data || res || {};
        if (d.brandName) this.brandName = d.brandName;
        if (d.storeDisplayName) this.storeDisplayName = d.storeDisplayName;
        if (d.storeOperatingMode === 'landing') this.isLandingMode = true;
        if (Number(d.menuProductsPerRow) >= 1) {
          this.menuProductsPerRow = Math.min(6, Math.max(1, Number(d.menuProductsPerRow)));
          this.injectMenuColsCss();
        }
        if (this.activeMenuTemplate) this.rebuildHydratedMenu();
      }
    });
  }

  private loadMenuData(): void {
    this.loading = true;
    this.api.get<any>('ProductsApi/public/catalog?pageSize=200').subscribe({
      next: (res) => {
        const d = res?.data || res || {};
        this.categories = d.categories || [];
        this.products = d.items || [];
        if (d.currencySymbol) this.currencySymbol = d.currencySymbol;
        if (Number(d.menuProductsPerRow) >= 1) {
          this.menuProductsPerRow = Math.min(6, Math.max(1, Number(d.menuProductsPerRow)));
          this.injectMenuColsCss();
        }
        this.buildGroupedCategories();
        this.loading = false;
        if (this.activeMenuTemplate) {
          this.rebuildHydratedMenu();
        }
      },
      error: () => {
        this.loading = false;
      }
    });
  }

  private buildGroupedCategories(): void {
    const grouped = this.categories
      .map(c => ({
        ...c,
        products: this.products.filter(p => String(p.categoryId || '') === String(c.id || ''))
      }))
      .filter(c => c.products.length > 0);

    // Include uncategorized products if any exist without matching category
    const matchedIds = new Set(grouped.flatMap(g => g.products.map((p: any) => p.id)));
    const uncategorized = this.products.filter(p => !matchedIds.has(p.id));
    if (uncategorized.length > 0) {
      grouped.push({
        id: 'other',
        title: 'Menu Items',
        description: '',
        imageUrl: '',
        products: uncategorized
      });
    }

    this.groupedCategories = grouped;
  }

  private loadActiveMenuTemplate(): void {
    this.api.get<any>('WebsiteContentApi/theme/active-templates').subscribe({
      next: (res) => {
        const list: any[] = res?.data || [];
        const menuTpl = list.find(t => (t.categoryKey || '').toLowerCase() === 'store_menu' && t.htmlTemplate);
        this.activeMenuTemplate = menuTpl || null;
        if (this.activeMenuTemplate) {
          this.injectTemplateCss(this.activeMenuTemplate.cssStyles || '');
          this.rebuildHydratedMenu();
        }
      }
    });
  }

  private injectTemplateCss(css: string): void {
    let styleEl = document.getElementById(this.styleElementId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = this.styleElementId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = css || '';
    this.injectMenuColsCss();
  }

  private injectMenuColsCss(): void {
    const cols = Math.min(6, Math.max(1, Number(this.menuProductsPerRow) || 2));
    let styleEl = document.getElementById(this.colsStyleElementId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = this.colsStyleElementId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `
      @media (min-width: 769px) {
        .oz-store-menu-items-grid,
        .oz-menu-grid {
          grid-template-columns: repeat(${cols}, minmax(0, 1fr)) !important;
        }
      }
    `;
  }

  private injectTemplateJs(js: string): void {
    document.getElementById(this.scriptElementId)?.remove();
    if (!js || !js.trim()) return;
    setTimeout(() => {
      document.getElementById(this.scriptElementId)?.remove();
      const scriptEl = document.createElement('script');
      scriptEl.id = this.scriptElementId;
      scriptEl.textContent = `(function(){try{\n${js}\n}catch(e){console.error('[StoreMenuJS]',e);}})();`;
      document.body.appendChild(scriptEl);
    }, 0);
  }

  private rebuildHydratedMenu(): void {
    if (!this.activeMenuTemplate?.htmlTemplate) {
      this.hydratedMenuHtml = null;
      return;
    }

    const cartQtyMap: Record<string, number> = {};
    const items: any[] = (this.cartService as any).itemsSubject?.value || [];
    for (const it of items) {
      if (it?.productId) {
        cartQtyMap[it.productId] = Number(it.quantity) || 0;
      }
    }

    const html = this.contentHydrator.hydrate(
      this.activeMenuTemplate.htmlTemplate,
      {
        companyName: this.brandName || this.storeDisplayName || 'Menu',
        store: {
          displayName: this.storeDisplayName || this.brandName || 'Our',
          isDefaultLanding: this.isLandingMode,
          currencySymbol: this.currencySymbol,
          categories: this.categories,
          products: this.products,
          menuCategories: this.groupedCategories,
          cartQtyMap,
          cartCount: this.cartService.getItemCount()
        }
      } as any,
      'store_menu'
    );

    this.hydratedMenuHtml = this.sanitizer.bypassSecurityTrustHtml(html);
    if (this.activeMenuTemplate.jsScript) {
      this.injectTemplateJs(this.activeMenuTemplate.jsScript);
    }
  }

  orderNow(item: any): void {
    if (!item) return;
    this.cartService.addItem(item, 1);
    this.router.navigate([this.isLandingMode ? '/checkout' : '/store/checkout']);
  }

  onHydratedClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    // 1. Order / Buy button -> add item to cart and go straight to checkout
    const buyBtn = target.closest('[data-oz-buy-now]') as HTMLElement | null;
    if (buyBtn) {
      event.preventDefault();
      const pid = buyBtn.getAttribute('data-oz-buy-now');
      const prod = this.products.find(p => String(p.id) === String(pid));
      if (prod) {
        this.orderNow(prod);
      }
      return;
    }

    // 2. Optional Add to Cart button
    const addBtn = target.closest('[data-oz-add-to-cart]') as HTMLElement | null;
    if (addBtn) {
      event.preventDefault();
      const pid = addBtn.getAttribute('data-oz-add-to-cart');
      const prod = this.products.find(p => String(p.id) === String(pid));
      if (prod) {
        this.cartService.addItem(prod, 1);
        this.toast.success(`${prod.title} added to cart.`);
      }
      return;
    }

    // 3. Internal navigation links inside hydrated template
    const anchor = target.closest('a[href]') as HTMLAnchorElement | null;
    if (anchor) {
      const href = anchor.getAttribute('href') || '';
      if (href.startsWith('#')) {
        event.preventDefault();
        const el = document.querySelector(href);
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (href.startsWith('/')) {
        event.preventDefault();
        this.router.navigateByUrl(href);
      }
    }
  }
}
