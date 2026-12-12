import { Component, OnInit, OnDestroy, AfterViewInit, ElementRef, ViewChild, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, Router, ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { CartService } from '../../core/services/cart.service';
import { ToastService } from '../../core/services/toast.service';
import { StorePresenceService } from '../../core/services/store-presence.service';
import { ContentHydrationService } from '../admin/content/templates/services/content-hydration.service';

@Component({
  selector: 'app-store-catalog',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  template: `
    <!-- Live Hydrated Custom Storefront Template (when an active store_catalog template is installed in DB) -->
    <div
      *ngIf="hydratedCatalogHtml"
      class="oz-hydrated-store-catalog"
      [innerHTML]="hydratedCatalogHtml"
      (click)="onHydratedClick($event)"
      (input)="onHydratedSearchInput($event)"
      (keydown.enter)="onHydratedSearchEnter($event)"
    ></div>

    <!-- Built-in Storefront Catalog (fallback when no active store_catalog template is installed) -->
    <div class="store-container" *ngIf="!hydratedCatalogHtml">
      <!-- Store Hero Banner -->
      <header class="store-hero">
        <div class="hero-content">
          <span class="hero-eyebrow">{{ brandName || 'STOREFRONT' }}</span>
          <h1 class="hero-title">{{ storeDisplayName || 'Store' }}</h1>
          <p class="hero-subtitle">Browse available items, add to cart, and check out seamlessly.</p>
          
          <div class="hero-search-box">
            <span class="material-symbols-outlined search-icon">search</span>
            <input
              type="text"
              [(ngModel)]="searchQuery"
              (keyup.enter)="loadCatalog()"
              placeholder="Search items by name or keyword..."
              class="hero-search-input"
            />
            <button (click)="loadCatalog()" class="hero-search-btn">Search</button>
          </div>
        </div>

        <div class="store-top-actions">
          <a [routerLink]="isLandingMode ? '/track' : '/store/track'" class="top-action-btn" title="Track Order">
            <span class="material-symbols-outlined">local_shipping</span>
            <span>Track Order</span>
          </a>

          <!-- Profile icon + dropdown when logged in; Login button when logged out -->
          <div class="profile-menu-wrap" *ngIf="isLoggedIn; else loginBtnTpl">
            <button type="button" class="top-action-btn profile-trigger" (click)="showProfileMenu = !showProfileMenu" title="My Store Account">
              <span class="material-symbols-outlined">account_circle</span>
              <span>Account</span>
            </button>
            <div class="profile-dropdown" *ngIf="showProfileMenu">
              <a [routerLink]="isLandingMode ? '/my-orders' : '/store/account'" [queryParams]="{ tab: 'profile' }" (click)="showProfileMenu = false">
                <span class="material-symbols-outlined">person</span> My Profile
              </a>
              <a [routerLink]="isLandingMode ? '/my-orders' : '/store/account'" [queryParams]="{ tab: 'orders' }" (click)="showProfileMenu = false">
                <span class="material-symbols-outlined">receipt_long</span> My Orders
              </a>
              <a [routerLink]="isLandingMode ? '/my-orders' : '/store/account'" [queryParams]="{ tab: 'coupons' }" (click)="showProfileMenu = false">
                <span class="material-symbols-outlined">confirmation_number</span> My Coupon History
              </a>
              <a [routerLink]="isLandingMode ? '/my-orders' : '/store/account'" [queryParams]="{ tab: 'transactions' }" (click)="showProfileMenu = false">
                <span class="material-symbols-outlined">payments</span> Transaction History
              </a>
              <a [routerLink]="isLandingMode ? '/my-orders' : '/store/account'" [queryParams]="{ tab: 'password' }" (click)="showProfileMenu = false">
                <span class="material-symbols-outlined">lock</span> Change Password
              </a>
              <button type="button" class="logout-item" (click)="signOutStore()">
                <span class="material-symbols-outlined">logout</span> Sign Out
              </button>
            </div>
          </div>
          <ng-template #loginBtnTpl>
            <a routerLink="/login" [queryParams]="{ returnUrl: isLandingMode ? '/my-orders' : '/store/account' }" class="top-action-btn" title="Sign In">
              <span class="material-symbols-outlined">login</span>
              <span>Login</span>
            </a>
          </ng-template>

          <div class="cart-floating-btn" [routerLink]="[isLandingMode ? '/cart' : '/store/cart']" title="View Shopping Cart">
            <span class="material-symbols-outlined">shopping_cart</span>
            <span class="cart-count-badge">{{ cartService.getItemCount() }}</span>
          </div>
        </div>
      </header>

      <!-- Dynamic Category Navigation Tabs -->
      <nav class="archetype-nav">
        <button type="button" class="arch-tab" [class.active]="selectedCategoryId === null" (click)="filterByCategory(null)">
          <span class="material-symbols-outlined">apps</span>
          <span>All Items</span>
          <span class="arch-count">{{ allItemsCount }}</span>
        </button>
        <button
          type="button"
          class="arch-tab"
          *ngFor="let cat of categories"
          [class.active]="selectedCategoryId === cat.id"
          (click)="filterByCategory(cat.id)"
        >
          <span class="material-symbols-outlined">{{ cat.icon || 'category' }}</span>
          <span>{{ cat.title }}</span>
          <span class="arch-count" *ngIf="cat.productCount !== undefined && cat.productCount !== null">{{ cat.productCount }}</span>
        </button>
      </nav>

      <!-- Main Catalog Grid -->
      <main class="catalog-content">
        <div *ngIf="isLoading" class="loading-state">
          <div class="spinner"></div>
          <span>Loading storefront catalog...</span>
        </div>

        <div *ngIf="!isLoading && products.length > 0" class="products-grid">
          <div *ngFor="let p of products" class="product-card">
            <!-- Cover / Badge -->
            <div class="card-media" [routerLink]="['/store/product', p.slug]">
              <img *ngIf="p.coverImageUrl" [src]="p.coverImageUrl" [alt]="p.title" class="card-img" />
              <div *ngIf="!p.coverImageUrl" class="card-placeholder">
                <span class="material-symbols-outlined">{{ getTypeIcon(p.type) }}</span>
              </div>
              <span *ngIf="showTypeBadge" class="type-tag" [ngClass]="'tag-' + p.type">{{ p.typeName }}</span>
              <span *ngIf="p.isFeatured" class="featured-badge">Featured</span>
            </div>

            <!-- Card Info -->
            <div class="card-body">
              <div class="category-name">{{ p.categoryTitle }}</div>
              <h3 class="card-title">
                <a [routerLink]="[isLandingMode ? '/product' : '/store/product', p.slug]">{{ p.title }}</a>
              </h3>
              <p *ngIf="p.shortDescription" class="card-desc">{{ p.shortDescription }}</p>

              <div class="card-footer">
                <div class="price-wrap">
                  <span class="current-price">{{ currencySymbol }}{{ p.price | number:'1.2-2' }}</span>
                  <span *ngIf="p.compareAtPrice" class="compare-price">{{ currencySymbol }}{{ p.compareAtPrice | number:'1.2-2' }}</span>
                </div>

                <!-- Dual-State Add to Cart -> Added (Qty) + Checkout -->
                <div class="cart-action-wrap" *ngIf="getCartQty(p.id) > 0; else addBtnTpl">
                  <button type="button" (click)="addToCart(p)" class="btn-added-state" title="Added to cart — tap to add another">
                    <span class="material-symbols-outlined">check_circle</span>
                    <span>Added ({{ getCartQty(p.id) }}) +1</span>
                  </button>
                  <a [routerLink]="isLandingMode ? '/checkout' : '/store/checkout'" class="btn-checkout-inline" title="Proceed to Checkout">
                    Checkout
                  </a>
                </div>
                <ng-template #addBtnTpl>
                  <button type="button" (click)="addToCart(p)" class="btn-add-cart" title="Add to Cart">
                    <span class="material-symbols-outlined">add_shopping_cart</span>
                    <span>Add to Cart</span>
                  </button>
                </ng-template>
              </div>
            </div>
          </div>
        </div>

        <div *ngIf="!isLoading && products.length === 0" class="empty-state">
          <span class="material-symbols-outlined empty-icon">storefront</span>
          <h3>No matching products found</h3>
          <p>Try clearing your search query or selecting another product category.</p>
        </div>
      </main>
    </div>

    <!-- Infinite Scroll Sentinel & Load-More Indicator (shared by custom & built-in catalog) -->
    <div #scrollSentinel class="oz-catalog-sentinel" *ngIf="products.length > 0">
      <div *ngIf="isLoadingMore" class="oz-load-more-indicator">
        <div class="oz-load-more-spinner"></div>
        <span>Loading more items...</span>
      </div>
    </div>
  `,
  styles: [`
    .store-container { width: 100%; padding: 20px 24px; box-sizing: border-box; }

    .store-hero {
      background: linear-gradient(135deg, #0f172a 0%, #1e1b4b 50%, #0050e5 100%);
      color: #ffffff; border-radius: 16px; padding: 48px 32px; margin-bottom: 28px; position: relative; overflow: hidden;
    }
    .store-top-actions { position: absolute; top: 20px; right: 20px; display: flex; align-items: center; gap: 10px; z-index: 4; }
    .top-action-btn { display: inline-flex; align-items: center; gap: 6px; padding: 8px 14px; border-radius: 999px; background: rgba(255,255,255,0.16); color: #ffffff; text-decoration: none; font-size: 13px; font-weight: 600; backdrop-filter: blur(8px); }
    .top-action-btn:hover { background: rgba(255,255,255,0.28); }
    .hero-eyebrow { font-size: 11px; font-weight: 700; letter-spacing: 1.5px; color: #38bdf8; text-transform: uppercase; }
    .hero-title { font-size: 32px; font-weight: 800; margin: 10px 0 8px; line-height: 1.2; }
    .hero-subtitle { font-size: 15px; color: #cbd5e1; max-width: 680px; margin: 0 0 24px; line-height: 1.5; }

    .hero-search-box {
      display: flex; align-items: center; background: #ffffff; border-radius: 10px; max-width: 580px; padding: 4px 6px 4px 14px;
      box-shadow: 0 10px 25px -5px rgba(0,0,0,0.2);
    }
    .search-icon { color: #64748b; font-size: 22px; margin-right: 8px; }
    .hero-search-input { flex: 1; border: none; font-size: 15px; outline: none; color: #0f172a; padding: 8px 0; }
    .hero-search-btn {
      background: #0050e5; color: #ffffff; border: none; border-radius: 8px; padding: 10px 20px; font-weight: 600; font-size: 14px; cursor: pointer;
    }
    .hero-search-btn:hover { background: #003ebd; }

    .cart-floating-btn {
      position: relative; background: rgba(255,255,255,0.15); backdrop-filter: blur(8px);
      border: 1px solid rgba(255,255,255,0.25); color: #fff; width: 44px; height: 44px; border-radius: 50%;
      display: flex; align-items: center; justify-content: center; cursor: pointer; transition: transform 0.2s;
    }
    .cart-floating-btn:hover { transform: scale(1.08); background: rgba(255,255,255,0.25); }
    .cart-count-badge {
      position: absolute; top: -4px; right: -4px; background: #ef4444; color: #fff; font-size: 11px; font-weight: 700;
      border-radius: 10px; padding: 2px 6px;
    }

    .archetype-nav {
      display: flex; flex-wrap: nowrap; gap: 8px; margin-bottom: 24px; overflow-x: auto;
      -webkit-overflow-scrolling: touch; scrollbar-width: none; padding: 2px 0 6px;
    }
    .archetype-nav::-webkit-scrollbar { display: none; }
    .arch-tab {
      display: inline-flex; align-items: center; gap: 8px; padding: 9px 16px; border: 1px solid #cbd5e1; border-radius: 999px;
      background: #ffffff; font-size: 13.5px; font-weight: 600; color: #475569; cursor: pointer; outline: none;
      transition: all 0.2s; white-space: nowrap; flex-shrink: 0;
    }
    .arch-tab:hover { border-color: #0050e5; color: #0050e5; }
    .arch-tab:focus-visible { box-shadow: 0 0 0 2px rgba(0,80,229,0.3); }
    .arch-tab.active { background: #0050e5; color: #ffffff; border-color: #0050e5; }
    .arch-count {
      font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: 999px;
      background: #f1f5f9; color: #475569;
    }
    .arch-tab.active .arch-count { background: rgba(255,255,255,0.22); color: #ffffff; }

    .products-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 24px;
    }
    .product-card {
      background: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; display: flex; flex-direction: column;
      transition: transform 0.2s, box-shadow 0.2s;
    }
    .product-card:hover { transform: translateY(-4px); box-shadow: 0 12px 20px -5px rgba(0,0,0,0.08); border-color: #cbd5e1; }

    .card-media {
      height: 180px; position: relative; background: #f8fafc; overflow: hidden; cursor: pointer;
    }
    .card-img { width: 100%; height: 100%; object-fit: cover; transition: transform 0.3s; }
    .product-card:hover .card-img { transform: scale(1.04); }
    .card-placeholder {
      width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: #94a3b8;
    }
    .card-placeholder span { font-size: 48px; }

    .type-tag {
      position: absolute; top: 12px; left: 12px; font-size: 10px; font-weight: 700; padding: 3px 8px; border-radius: 4px;
      text-transform: uppercase; letter-spacing: 0.5px;
    }
    .tag-0 { background: #e0e7ff; color: #4338ca; } /* Software */
    .tag-1 { background: #dcfce7; color: #15803d; } /* Service */
    .tag-2 { background: #fef3c7; color: #b45309; } /* Physical */
    .tag-3 { background: #f3e8ff; color: #7e22ce; } /* Subscription */
    .featured-badge { position: absolute; top: 12px; right: 12px; font-size: 10px; font-weight: 700; background: #fef3c7; color: #b45309; padding: 3px 8px; border-radius: 4px; }

    .card-body { padding: 16px; display: flex; flex-direction: column; flex: 1; }
    .category-name { font-size: 11px; font-weight: 600; color: #64748b; text-transform: uppercase; margin-bottom: 4px; }
    .card-title { margin: 0 0 6px; font-size: 16px; font-weight: 700; line-height: 1.3; }
    .card-title a { color: #0f172a; text-decoration: none; }
    .card-title a:hover { color: #0050e5; }
    .card-desc { font-size: 13px; color: #64748b; margin: 0 0 16px; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }

    .card-footer {
      display: flex; align-items: center; justify-content: space-between; margin-top: auto; padding-top: 12px; border-top: 1px solid #f1f5f9;
    }
    .current-price { font-size: 18px; font-weight: 800; color: #0f172a; }
    .compare-price { font-size: 12px; color: #94a3b8; text-decoration: line-through; margin-left: 6px; }

    .btn-add-cart {
      display: inline-flex; align-items: center; gap: 6px; background: rgba(0,80,229,0.08); color: #0050e5; border: 1px solid rgba(0,80,229,0.2);
      padding: 8px 14px; border-radius: 8px; font-weight: 600; font-size: 13px; cursor: pointer; transition: all 0.2s;
    }
    .btn-add-cart:hover { background: #0050e5; color: #ffffff; border-color: #0050e5; }
    .btn-add-cart .material-symbols-outlined { font-size: 16px; }
    .cart-action-wrap { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
    .btn-added-state {
      display: inline-flex; align-items: center; gap: 5px; background: #ecfdf5; color: #047857;
      border: 1px solid #a7f3d0; border-radius: 8px; padding: 7px 10px; font-weight: 700; font-size: 12.5px; cursor: pointer;
    }
    .btn-added-state .material-symbols-outlined { font-size: 16px; }
    .btn-checkout-inline {
      display: inline-flex; align-items: center; padding: 7px 11px; border-radius: 8px;
      background: #0050e5; color: #ffffff; font-weight: 700; font-size: 12.5px; text-decoration: none;
    }
    .btn-checkout-inline:hover { background: #003ebd; }

    .loading-state, .empty-state { text-align: center; padding: 64px 16px; color: #64748b; }
    .empty-icon { font-size: 64px; color: #94a3b8; margin-bottom: 12px; }
    .profile-menu-wrap { position: relative; }
    .profile-dropdown {
      position: absolute; top: calc(100% + 8px); right: 0; min-width: 215px; background: #ffffff;
      border: 1px solid #e2e8f0; border-radius: 12px; box-shadow: 0 16px 36px rgba(15, 23, 42, 0.18);
      padding: 6px; z-index: 120; display: flex; flex-direction: column; gap: 2px;
    }
    .profile-dropdown a, .profile-dropdown .logout-item {
      display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 8px;
      color: #334155; text-decoration: none; font-size: 13px; font-weight: 600;
      background: transparent; border: none; cursor: pointer; text-align: left; width: 100%; box-sizing: border-box;
    }
    .profile-dropdown a:hover { background: #f1f5f9; color: #0050e5; }
    .profile-dropdown .logout-item { color: #dc2626; border-top: 1px solid #f1f5f9; margin-top: 4px; padding-top: 10px; }
    .profile-dropdown .logout-item:hover { background: #fef2f2; }
    .profile-dropdown .material-symbols-outlined { font-size: 17px; }
    .spinner { width: 36px; height: 36px; border: 3px solid #e2e8f0; border-top-color: #0050e5; border-radius: 50%; animation: spin 0.8s linear infinite; margin: 0 auto 12px; }
    .oz-catalog-sentinel { min-height: 24px; padding: 16px 0 32px; display: flex; justify-content: center; align-items: center; }
    .oz-load-more-indicator { display: inline-flex; align-items: center; gap: 10px; color: #64748b; font-size: 13.5px; font-weight: 600; }
    .oz-load-more-spinner { width: 20px; height: 20px; border: 2.5px solid #e2e8f0; border-top-color: #0050e5; border-radius: 50%; animation: spin 0.8s linear infinite; }
    @keyframes spin { to { transform: rotate(360deg); } }
  `]
})
export class StoreCatalogComponent implements OnInit, AfterViewInit, OnDestroy {
  products: any[] = [];
  categories: any[] = [];
  totalCount = 0;
  allItemsCount = 0;
  searchQuery = '';
  selectedCategoryId: string | null = null;
  brandName = '';
  storeDisplayName = '';
  isLandingMode = false;
  isLoading = true;
  currencySymbol = '';
  currencyCode = '';
  enabledProductTypes: number[] = [2];
  showProfileMenu = false;

  get isLoggedIn(): boolean {
    const t = localStorage.getItem('token') || localStorage.getItem('access_token') || localStorage.getItem('oz_token');
    return Boolean(t && t.length > 10);
  }

  signOutStore(): void {
    ['token', 'access_token', 'oz_token', 'refresh_token', 'user_name', 'fullName'].forEach(k => localStorage.removeItem(k));
    this.showProfileMenu = false;
    this.toast.info('You have been signed out.');
    if (this.activeCatalogTemplate) this.rebuildHydratedCatalog();
  }

  // Active DB Template Hydration State
  activeCatalogTemplate: any = null;
  activeBannerTemplate: any = null;
  activeBannerConfig: any = null;
  hydratedCatalogHtml: SafeHtml | null = null;
  isLoadingMore = false;
  @ViewChild('scrollSentinel') scrollSentinel?: ElementRef<HTMLElement>;
  private scrollObserver?: IntersectionObserver;
  private cartSub?: Subscription;
  private routeSub?: Subscription;
  private searchDebounceTimer: any;
  private readonly styleElementId = 'oz-store-catalog-tpl-css';
  private readonly colsStyleElementId = 'oz-store-catalog-cols-css';
  storeProductsPerRow = 4;

  get showTypeBadge(): boolean {
    return this.enabledProductTypes.length > 1;
  }

  constructor(
    private api: ApiService,
    public cartService: CartService,
    private toast: ToastService,
    private presence: StorePresenceService,
    private router: Router,
    private route: ActivatedRoute,
    private sanitizer: DomSanitizer,
    private contentHydrator: ContentHydrationService
  ) {}

  ngOnInit(): void {
    this.presence.trackPage('Storefront Catalog');
    this.loadStoreMeta();
    this.loadActiveStoreTemplates();
    this.routeSub = this.route.queryParams.subscribe(params => {
      const q = (params['q'] ?? params['search'] ?? '').toString();
      const cat = params['category'] ? String(params['category']) : null;
      this.searchQuery = q;
      if (params['category'] !== undefined) {
        this.selectedCategoryId = cat;
      }
      this.loadCatalog();
    });
    this.cartSub = this.cartService.items$.subscribe(() => {
      if (this.activeCatalogTemplate) {
        this.rebuildHydratedCatalog();
      }
    });
  }

  ngAfterViewInit(): void {
    this.setupScrollObserver();
  }

  ngOnDestroy(): void {
    this.cartSub?.unsubscribe();
    this.routeSub?.unsubscribe();
    clearTimeout(this.searchDebounceTimer);
    this.scrollObserver?.disconnect();
    const el = document.getElementById(this.styleElementId);
    if (el) el.remove();
    const colsEl = document.getElementById(this.colsStyleElementId);
    if (colsEl) colsEl.remove();
  }

  private setupScrollObserver(): void {
    if (typeof IntersectionObserver === 'undefined') return;
    this.scrollObserver?.disconnect();
    this.scrollObserver = new IntersectionObserver(
      (entries) => {
        if (entries.some(e => e.isIntersecting)) {
          this.loadMoreCatalog();
        }
      },
      { rootMargin: '300px 0px' }
    );
    if (this.scrollSentinel?.nativeElement) {
      this.scrollObserver.observe(this.scrollSentinel.nativeElement);
    }
  }

  @HostListener('window:scroll')
  onWindowScroll(): void {
    if (this.isLoading || this.isLoadingMore || this.products.length === 0 || this.products.length >= this.totalCount) {
      return;
    }
    const scrollBottom = (window.innerHeight || document.documentElement.clientHeight) + (window.scrollY || window.pageYOffset);
    const docHeight = document.documentElement.scrollHeight;
    if (scrollBottom >= docHeight - 350) {
      this.loadMoreCatalog();
    }
  }

  private loadActiveStoreTemplates(): void {
    this.api.get<any>('WebsiteContentApi/theme/active-templates').subscribe({
      next: (res) => {
        const list: any[] = res?.data || [];
        const catTpl = list.find(t => (t.categoryKey || '').toLowerCase() === 'store_catalog' && t.htmlTemplate);
        const banTpl = list.find(t => (t.categoryKey || '').toLowerCase() === 'store_banner' && t.htmlTemplate);
        this.activeCatalogTemplate = catTpl || null;
        this.activeBannerTemplate = banTpl || null;
        if (this.activeCatalogTemplate) {
          this.injectTemplateCss(
            (this.activeCatalogTemplate.cssStyles || '') + '\n' + (this.activeBannerTemplate?.cssStyles || '')
          );
          this.rebuildHydratedCatalog();
        }
      },
      error: () => { /* gracefully stay on built-in catalog */ }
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
    this.injectStoreColsCss();
  }

  private injectStoreColsCss(): void {
    const cols = Math.min(6, Math.max(1, Number(this.storeProductsPerRow) || 4));
    let styleEl = document.getElementById(this.colsStyleElementId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = this.colsStyleElementId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = `
      @media (min-width: 901px) {
        .oz-scat-grid,
        .products-grid {
          grid-template-columns: repeat(${cols}, minmax(0, 1fr)) !important;
        }
      }
    `;
  }

  private rebuildHydratedCatalog(): void {
    if (!this.activeCatalogTemplate?.htmlTemplate) {
      this.hydratedCatalogHtml = null;
      return;
    }

    const cartQtyMap: Record<string, number> = {};
    const items: any[] = (this.cartService as any).itemsSubject?.value || [];
    for (const it of items) {
      if (it?.productId) {
        cartQtyMap[it.productId] = Number(it.quantity) || 0;
      }
    }

    const bannerEnabled = this.activeBannerConfig ? this.activeBannerConfig.enabled !== false : true;
    let bannerFullHtml = '';
    if (bannerEnabled && this.activeBannerTemplate?.htmlTemplate) {
      let bannerData: any = {};
      try {
        if (this.activeBannerTemplate.defaultContentJson) {
          bannerData = JSON.parse(this.activeBannerTemplate.defaultContentJson);
        }
      } catch { /* ignore */ }
      if (this.activeBannerConfig) {
        bannerData = { ...bannerData, ...this.activeBannerConfig };
      }
      bannerFullHtml = this.contentHydrator.hydrate(
        this.activeBannerTemplate.htmlTemplate,
        { companyName: this.brandName, banner: bannerData } as any,
        'store_banner'
      );
    }

    const html = this.contentHydrator.hydrate(
      this.activeCatalogTemplate.htmlTemplate,
      {
        companyName: this.brandName || this.storeDisplayName || 'Store',
        store: {
          displayName: this.storeDisplayName || this.brandName || 'Store',
          isDefaultLanding: this.isLandingMode,
          currencySymbol: this.currencySymbol,
          categories: this.categories,
          products: this.products,
          activeCategoryId: this.selectedCategoryId || 'all',
          searchQuery: this.searchQuery,
          cartQtyMap,
          cartCount: this.cartService.getItemCount(),
          bannerDisabled: !bannerEnabled,
          bannerFullHtml
        }
      } as any,
      'store_catalog'
    );

    const activeEl = document.activeElement as HTMLInputElement | null;
    const wasSearchFocused = Boolean(activeEl && activeEl.matches('[data-oz-store-search="true"]') && activeEl.closest('.oz-hydrated-store-catalog'));
    const selStart = wasSearchFocused ? activeEl?.selectionStart : null;
    const selEnd = wasSearchFocused ? activeEl?.selectionEnd : null;

    this.hydratedCatalogHtml = this.sanitizer.bypassSecurityTrustHtml(html);

    if (wasSearchFocused) {
      setTimeout(() => {
        const input = document.querySelector('.oz-hydrated-store-catalog [data-oz-store-search="true"]') as HTMLInputElement | null;
        if (input) {
          input.focus();
          if (typeof selStart === 'number' && typeof selEnd === 'number') {
            try { input.setSelectionRange(selStart, selEnd); } catch { /* ignore */ }
          }
        }
      }, 0);
    }
  }

  onHydratedClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    // 1. Dual-state Add to Cart button
    const addBtn = target.closest('[data-oz-add-to-cart]') as HTMLElement | null;
    if (addBtn) {
      event.preventDefault();
      event.stopPropagation();
      const pid = addBtn.getAttribute('data-oz-add-to-cart');
      const prod = this.products.find(p => p.id === pid);
      if (prod) {
        this.addToCart(prod);
      }
      return;
    }

    // 2. Buy Now button -> add to cart and jump straight to checkout
    const buyBtn = target.closest('[data-oz-buy-now]') as HTMLElement | null;
    if (buyBtn) {
      event.preventDefault();
      event.stopPropagation();
      const pid = buyBtn.getAttribute('data-oz-buy-now');
      const prod = this.products.find(p => p.id === pid);
      if (prod) {
        this.cartService.addItem(prod, 1);
        this.router.navigate([this.isLandingMode ? '/checkout' : '/store/checkout']);
      }
      return;
    }

    // 3. Category filter pill
    const catBtn = target.closest('[data-oz-cat]') as HTMLElement | null;
    if (catBtn) {
      event.preventDefault();
      const catId = catBtn.getAttribute('data-oz-cat');
      this.filterByCategory(!catId || catId === 'all' ? null : catId);
      return;
    }

    // 4. Coupon copy button inside hydrated banner
    const copyBtn = target.closest('[data-oz-copy-coupon]') as HTMLElement | null;
    if (copyBtn) {
      event.preventDefault();
      const code = copyBtn.getAttribute('data-oz-copy-coupon') || '';
      if (code && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(code);
        this.toast.success(`Coupon code "${code}" copied to clipboard.`);
      }
      return;
    }

    // 5. Internal SPA link navigation (product detail, checkout, cart)
    const link = target.closest('a[href]') as HTMLAnchorElement | null;
    if (link) {
      const href = link.getAttribute('href') || '';
      if (href.startsWith('/')) {
        event.preventDefault();
        this.router.navigateByUrl(href);
      }
    }
  }

  onHydratedSearchInput(event: Event): void {
    const target = event.target as HTMLInputElement | null;
    if (target && target.hasAttribute('data-oz-store-search')) {
      this.searchQuery = target.value || '';
      clearTimeout(this.searchDebounceTimer);
      this.searchDebounceTimer = setTimeout(() => {
        this.loadCatalog();
      }, 350);
    }
  }

  onHydratedSearchEnter(event: Event): void {
    const target = event.target as HTMLInputElement | null;
    if (target && target.hasAttribute('data-oz-store-search')) {
      event.preventDefault();
      event.stopPropagation();
      clearTimeout(this.searchDebounceTimer);
      this.searchQuery = target.value || '';
      this.loadCatalog();
    }
  }

  loadStoreMeta(): void {
    this.api.get<any>('StorePublicApi/bootstrap').subscribe({
      next: (raw) => { const res: any = raw?.value ?? raw;
        if (res?.isSuccess && res.data) {
          this.brandName = res.data.brandName || '';
          this.storeDisplayName = res.data.storeDisplayName || '';
          this.isLandingMode = res.data.storeOperatingMode === 'landing';
          this.activeBannerConfig = res.data.activeBanner || null;
          if (Number(res.data.storeProductsPerRow) >= 1) {
            this.storeProductsPerRow = Math.min(6, Math.max(1, Number(res.data.storeProductsPerRow)));
            this.injectStoreColsCss();
          }
          if (this.activeCatalogTemplate) {
            this.rebuildHydratedCatalog();
          }
        }
      }
    });
  }

  getCartQty(productId: string): number {
    const items: any[] = (this.cartService as any).itemsSubject?.value || [];
    const found = items.find(i => i.productId === productId);
    return found ? Number(found.quantity) || 0 : 0;
  }

  loadCatalog(): void {
    this.isLoading = true;
    this.isLoadingMore = false;
    let url = 'ProductsApi/public/catalog?skip=0&pageSize=50';
    if (this.searchQuery) url += `&search=${encodeURIComponent(this.searchQuery.trim())}`;
    if (this.selectedCategoryId) url += `&categoryId=${encodeURIComponent(this.selectedCategoryId)}`;

    this.api.get<any>(url).subscribe({
      next: (res) => {
        this.isLoading = false;
        this.products = res?.data?.items || [];
        if (Array.isArray(res?.data?.categories)) {
          this.categories = res.data.categories;
        }
        this.totalCount = res?.data?.totalCount || 0;
        if (!this.searchQuery.trim() && this.selectedCategoryId === null) {
          this.allItemsCount = this.totalCount;
        } else if (this.allItemsCount === 0 && this.categories.length > 0) {
          this.allItemsCount = this.categories.reduce((sum, c) => sum + (Number(c?.productCount) || 0), 0);
        }
        this.currencySymbol = res?.data?.currencySymbol || '';
        this.currencyCode = res?.data?.currencyCode || '';
        if (Array.isArray(res?.data?.enabledProductTypes) && res.data.enabledProductTypes.length > 0) {
          this.enabledProductTypes = res.data.enabledProductTypes;
        }
        if (Number(res?.data?.storeProductsPerRow) >= 1) {
          this.storeProductsPerRow = Math.min(6, Math.max(1, Number(res.data.storeProductsPerRow)));
          this.injectStoreColsCss();
        }
        if (this.activeCatalogTemplate) {
          this.rebuildHydratedCatalog();
        }
        setTimeout(() => this.setupScrollObserver(), 0);
      },
      error: () => {
        this.isLoading = false;
      }
    });
  }

  loadMoreCatalog(): void {
    if (this.isLoading || this.isLoadingMore || this.products.length >= this.totalCount) {
      return;
    }
    this.isLoadingMore = true;
    const skip = this.products.length;
    let url = `ProductsApi/public/catalog?skip=${skip}&pageSize=20`;
    if (this.searchQuery) url += `&search=${encodeURIComponent(this.searchQuery.trim())}`;
    if (this.selectedCategoryId) url += `&categoryId=${encodeURIComponent(this.selectedCategoryId)}`;

    this.api.get<any>(url).subscribe({
      next: (res) => {
        this.isLoadingMore = false;
        const nextItems: any[] = res?.data?.items || [];
        if (nextItems.length > 0) {
          const existingIds = new Set(this.products.map(p => p.id));
          const uniqueNew = nextItems.filter(p => !existingIds.has(p.id));
          this.products = [...this.products, ...uniqueNew];
        }
        if (typeof res?.data?.totalCount === 'number') {
          this.totalCount = res.data.totalCount;
        }
        if (this.activeCatalogTemplate) {
          this.rebuildHydratedCatalog();
        }
      },
      error: () => {
        this.isLoadingMore = false;
      }
    });
  }

  filterByCategory(categoryId: string | null): void {
    this.selectedCategoryId = categoryId;
    this.loadCatalog();
  }

  addToCart(product: any): void {
    const wasInCart = this.cartService.getItems().some(i => i.productId === product.id);
    this.cartService.addItem(product, 1);
    if (!wasInCart) {
      this.toast.success(`"${product.title}" added to cart.`);
    }
  }

  getTypeIcon(type: number): string {
    switch (type) {
      case 0: return 'terminal';
      case 1: return 'handshake';
      case 2: return 'inventory_2';
      case 3: return 'autorenew';
      default: return 'category';
    }
  }
}
