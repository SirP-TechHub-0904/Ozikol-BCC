import {
  HydrationContext,
  resolveDepthAwareIf,
  replaceDepthAwareEach,
  replaceCommonScalars,
  scrubRemainingTokens
} from './hydration-core.utils';
import { hydrateNavigation } from './navigation-hydrator';

function escapeHtml(val: any): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function matchEach(blockName: string): (openTag: string) => { matched: boolean } | null {
  const rx = new RegExp(`^\\{\\{\\s*#each\\s+${blockName}\\b`, 'i');
  return (openTag: string) => (rx.test(openTag) ? { matched: true } : null);
}

function formatMoney(val: any): string {
  const num = Number(val);
  return isNaN(num) ? '0.00' : num.toFixed(2);
}

function renderDualStateCartButtons(p: any, cartQtyMap: Record<string, number>, checkoutUrl: string): string {
  const pid = escapeHtml(p.id || p.productId || '');
  const qty = cartQtyMap[pid] || 0;
  const outOfStock = !!(p.trackInventory && Number(p.stockQuantity) <= 0);
  if (outOfStock) {
    return `<button type="button" class="oz-btn-oos" disabled>Out of Stock</button>`;
  }
  if (qty > 0) {
    return `<div class="oz-cart-btn-group" data-oz-cart-group="${pid}">` +
      `<button type="button" class="oz-btn-added" data-oz-add-to-cart="${pid}">✓ Added (${qty}) +1</button>` +
      `<a href="${escapeHtml(checkoutUrl)}" class="oz-btn-checkout" data-oz-nav-checkout="true">Checkout →</a>` +
      `</div>`;
  }
  return `<div class="oz-cart-btn-group" data-oz-cart-group="${pid}">` +
    `<button type="button" class="oz-btn-add" data-oz-add-to-cart="${pid}">Add to Cart</button>` +
    `</div>`;
}

function hydrateProductCardTokens(tpl: string, p: any, sym: string, basePath: string, checkoutUrl: string, cartQtyMap: Record<string, number>): string {
  const pid = escapeHtml(p.id || p.productId || '');
  const slug = encodeURIComponent(p.slug || p.id || '');
  const prodUrl = `${basePath === '/' ? '' : basePath}/product/${slug}`;
  const hasCompare = Number(p.compareAtPrice) > Number(p.price);
  const outOfStock = !!(p.trackInventory && Number(p.stockQuantity) <= 0);
  const imgUrl = escapeHtml(p.coverImageUrl || p.imageUrl || '');
  const shortDesc = escapeHtml(p.shortDescription || '');

  let row = tpl;
  row = resolveDepthAwareIf(row, 'ProductCompareAtPrice', hasCompare);
  row = resolveDepthAwareIf(row, 'IsOutOfStock', outOfStock);
  row = resolveDepthAwareIf(row, 'IsInCart', (cartQtyMap[pid] || 0) > 0);
  row = resolveDepthAwareIf(row, 'ProductImageUrl', !!imgUrl);
  row = resolveDepthAwareIf(row, 'ProductShortDescription', !!shortDesc);
  row = resolveDepthAwareIf(row, 'ProductShortSummary', !!shortDesc);

  const tokens: Record<string, string> = {
    ProductId: pid,
    ProductTitle: escapeHtml(p.title || ''),
    ProductSlug: escapeHtml(p.slug || ''),
    ProductUrl: prodUrl,
    ProductImageUrl: imgUrl,
    ProductCategoryTitle: escapeHtml(p.categoryTitle || p.category?.title || ''),
    ProductShortDescription: shortDesc,
    ProductShortSummary: shortDesc,
    ProductCurrencySymbol: escapeHtml(sym),
    ProductPrice: formatMoney(p.price),
    ProductCompareAtPrice: hasCompare ? formatMoney(p.compareAtPrice) : '',
    ProductStockLabel: outOfStock ? 'Out of Stock' : 'In Stock',
    ProductIsOutOfStockClass: outOfStock ? 'is-out-of-stock' : '',
    AddToCartButton: renderDualStateCartButtons(p, cartQtyMap, checkoutUrl),
    BuyNowButton: outOfStock
      ? ''
      : `<button type="button" class="oz-btn-buy-now" data-oz-buy-now="${pid}">Buy Now</button>`,
    QuickViewButton: `<a href="${prodUrl}" class="oz-btn-view">View Details</a>`,
    ViewProductButton: `<a href="${prodUrl}" class="oz-btn-view">View Details</a>`
  };

  for (const [k, v] of Object.entries(tokens)) {
    row = row.replace(new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'gi'), v);
  }
  row = row.replace(/\{\{\{\s*ProductDescriptionHtml\s*\}\}\}/gi, String(p.descriptionHtml || p.description || ''));
  row = row.replace(/\{\{\{\s*ProductFullDescription\s*\}\}\}/gi, String(p.descriptionHtml || p.description || ''));
  return row;
}

/**
 * Hydrates Store Navigation (store_nav):
 * Supports all standard CMS Navigation tokens (Logo, NavItems first/middle/last, CTA)
 * PLUS Store Category-Only links, Category-with-Products dropdowns, Search, and Live Cart Badge.
 */
export function hydrateStoreNav(template: string, ctx: HydrationContext): string {
  if (!template) return '';
  const store: any = (ctx as any).store || {};
  const basePath = store.isDefaultLanding ? '/' : '/store';
  const cartUrl = store.isDefaultLanding ? '/cart' : '/store/cart';
  const checkoutUrl = store.isDefaultLanding ? '/checkout' : '/store/checkout';
  const trackUrl = store.isDefaultLanding ? '/track' : '/store/track';
  const accountUrl = store.isDefaultLanding ? '/my-orders' : '/store/account';
  const sym = store.currencySymbol || '';
  const categories: any[] = store.categories || [];
  const products: any[] = store.products || [];

  let out = template;

  const brandIcon = String((ctx as any).BrandIcon || (ctx as any).brandIcon || (ctx as any).CompanyIconUrl || '').trim();
  out = resolveDepthAwareIf(out, 'BrandIcon', Boolean(brandIcon));
  out = out.replace(/\{\{\s*BrandIcon\s*\}\}/gi, escapeHtml(brandIcon));

  // 1. Category-Only Links: {{#each StoreNavCategories}}...{{/each}}
  out = replaceDepthAwareEach(out, matchEach('StoreNavCategories'), (inner) => {
    return categories.map(c => {
      const cid = escapeHtml(c.id || '');
      const cUrl = `${basePath}?category=${encodeURIComponent(c.id || '')}`;
      return inner
        .replace(/\{\{\s*CategoryId\s*\}\}/gi, cid)
        .replace(/\{\{\s*CategoryTitle\s*\}\}/gi, escapeHtml(c.title || ''))
        .replace(/\{\{\s*CategorySlug\s*\}\}/gi, escapeHtml(c.slug || ''))
        .replace(/\{\{\s*CategoryIcon\s*\}\}/gi, escapeHtml(c.icon || 'category'))
        .replace(/\{\{\s*CategoryUrl\s*\}\}/gi, cUrl)
        .replace(/\{\{\s*CategoryProductCount\s*\}\}/gi, String(c.productCount ?? 0));
    }).join('');
  });

  // 2. Category-with-Products Dropdown / Mega-Menu: {{#each StoreNavCategoryDropdowns}}...{{/each}}
  out = replaceDepthAwareEach(out, matchEach('StoreNavCategoryDropdowns'), (inner) => {
    return categories.map(c => {
      const cid = escapeHtml(c.id || '');
      const cUrl = `${basePath}?category=${encodeURIComponent(c.id || '')}`;
      const catProds = products.filter(p => p.categoryId === c.id || p.bcpProductCategoryId === c.id).slice(0, 6);
      let block = replaceDepthAwareEach(inner, matchEach('CategoryProducts'), (pInner) => {
        return catProds.map(p => hydrateProductCardTokens(pInner, p, sym, basePath, checkoutUrl, store.cartQtyMap || {})).join('');
      });
      block = block
        .replace(/\{\{\s*CategoryId\s*\}\}/gi, cid)
        .replace(/\{\{\s*CategoryTitle\s*\}\}/gi, escapeHtml(c.title || ''))
        .replace(/\{\{\s*CategoryUrl\s*\}\}/gi, cUrl)
        .replace(/\{\{\s*CategoryProductCount\s*\}\}/gi, String(c.productCount ?? catProds.length));
      return block;
    }).join('');
  });

  // 3. Live Commerce Tokens & Slots
  const cartCount = Number(store.cartCount || 0);
  const cartTotal = formatMoney(store.cartTotal || 0);
  const cartBadgeHtml =
    `<button type="button" class="oz-store-cart-badge" data-oz-open-cart="true" data-oz-cart-url="${escapeHtml(cartUrl)}" aria-label="Open Cart">` +
    `<span class="material-symbols-outlined">shopping_cart</span>` +
    `<span class="oz-cart-count" data-oz-cart-count="true">${cartCount}</span>` +
    `</button>`;
  const searchInputHtml =
    `<input type="search" class="oz-store-search-input" data-oz-store-search="true" placeholder="Search products..." />`;

  // Resolve customer login state for {{StoreProfileSlot}}
  let isLoggedIn = Boolean(store.isLoggedIn);
  let customerName = String(store.customerName || '').trim();
  if (store.isLoggedIn === undefined && typeof localStorage !== 'undefined') {
    const token = localStorage.getItem('token') || localStorage.getItem('access_token') || localStorage.getItem('oz_token');
    isLoggedIn = Boolean(token && token.length > 10);
    if (!customerName) {
      customerName = localStorage.getItem('user_name') || localStorage.getItem('fullName') || 'My Account';
    }
  }
  const loginUrl = store.loginUrl || `/login?returnUrl=${encodeURIComponent(accountUrl)}`;
  const profileSlotHtml = isLoggedIn
    ? `<div class="oz-snav-profile" data-oz-profile-menu="true">` +
      `<button type="button" class="oz-snav-profile-btn" data-oz-profile-btn="true" aria-expanded="false" aria-label="Account Menu" title="${escapeHtml(customerName || 'My Account')}">` +
      `<span class="material-symbols-outlined">account_circle</span>` +
      `</button>` +
      `<div class="oz-snav-profile-dd" data-oz-profile-dd="true">` +
      `<div class="oz-snav-profile-head"><strong>${escapeHtml(customerName || 'My Account')}</strong><span>Store Account</span></div>` +
      `<a href="${escapeHtml(accountUrl)}?tab=profile" class="oz-snav-profile-link"><span class="material-symbols-outlined">person</span>My Profile</a>` +
      `<a href="${escapeHtml(accountUrl)}?tab=addresses" class="oz-snav-profile-link"><span class="material-symbols-outlined">location_on</span>Delivery Addresses</a>` +
      `<a href="${escapeHtml(accountUrl)}?tab=orders" class="oz-snav-profile-link"><span class="material-symbols-outlined">receipt_long</span>My Orders</a>` +
      `<a href="${escapeHtml(accountUrl)}?tab=credits" class="oz-snav-profile-link"><span class="material-symbols-outlined">account_balance_wallet</span>My Credits</a>` +
      `<a href="${escapeHtml(accountUrl)}?tab=coupons" class="oz-snav-profile-link"><span class="material-symbols-outlined">confirmation_number</span>My Coupon History</a>` +
      `<a href="${escapeHtml(accountUrl)}?tab=transactions" class="oz-snav-profile-link"><span class="material-symbols-outlined">payments</span>Transaction History</a>` +
      `<a href="${escapeHtml(accountUrl)}?tab=password" class="oz-snav-profile-link"><span class="material-symbols-outlined">lock</span>Change Password</a>` +
      `<div class="oz-snav-profile-sep"></div>` +
      `<button type="button" class="oz-snav-profile-link oz-snav-logout" data-oz-store-logout="true"><span class="material-symbols-outlined">logout</span>Sign Out</button>` +
      `</div></div>`
    : `<a href="${escapeHtml(loginUrl)}" class="oz-snav-login-btn" data-oz-store-login="true">` +
      `<span class="material-symbols-outlined">login</span><span>Login</span>` +
      `</a>`;

  const scalars: Record<string, string> = {
    StoreDisplayName: escapeHtml(store.displayName || ctx['companyName'] || 'Store'),
    StoreUrl: basePath,
    StoreMenuUrl: store.isDefaultLanding ? '/menu' : '/store/menu',
    StoreCartUrl: cartUrl,
    StoreCheckoutUrl: checkoutUrl,
    StoreTrackOrderUrl: trackUrl,
    StoreAccountUrl: accountUrl,
    StoreLoginUrl: loginUrl,
    StoreCurrencySymbol: escapeHtml(sym),
    StoreCartCount: String(cartCount),
    StoreCartTotal: `${escapeHtml(sym)}${cartTotal}`,
    StoreCartBadgeSlot: cartBadgeHtml,
    StoreProfileSlot: profileSlotHtml,
    StoreSearchInput: searchInputHtml
  };

  for (const [k, v] of Object.entries(scalars)) {
    out = out.replace(new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'gi'), v);
  }

  // 4. Delegate standard CMS Navigation tokens (LogoUrl, NavItems first/middle/last, CTA, TopBar)
  return hydrateNavigation(out, ctx);
}

/**
 * Hydrates a Store Promotional Banner (store_banner — Full, Short/In-Between, or Vertical).
 */
export function hydrateStoreBanner(template: string, ctx: HydrationContext): string {
  if (!template) return '';
  const b: any = (ctx as any).banner || (ctx as any).store?.activeBanner || {};
  let out = template;
  const hasCoupon = Boolean(b.couponCode && String(b.couponCode).trim().length > 0);
  out = resolveDepthAwareIf(out, 'BannerCouponCode', hasCoupon);

  const tokens: Record<string, string> = {
    BannerBadge: escapeHtml(b.badge || ''),
    BannerTitle: escapeHtml(b.title || ''),
    BannerSubtitle: escapeHtml(b.subtitle || ''),
    BannerImageUrl: escapeHtml(b.imageUrl || ''),
    BannerMobileImageUrl: escapeHtml(b.mobileImageUrl || b.imageUrl || ''),
    BannerCtaText: escapeHtml(b.ctaText || 'Shop Now'),
    BannerCtaUrl: escapeHtml(b.ctaUrl || '#'),
    BannerCouponCode: escapeHtml(b.couponCode || '')
  };

  for (const [k, v] of Object.entries(tokens)) {
    out = out.replace(new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'gi'), v);
  }
  out = replaceCommonScalars(out, ctx);
  return scrubRemainingTokens(out);
}

/**
 * Hydrates Store Menu & Price List (store_menu):
 * Groups live Store Categories with their child Products and wires direct-to-checkout Order/Buy buttons.
 */
export function hydrateStoreMenu(template: string, ctx: HydrationContext): string {
  if (!template) return '';
  const store: any = (ctx as any).store || {};
  const basePath = store.isDefaultLanding ? '/' : '/store';
  const menuUrl = store.isDefaultLanding ? '/menu' : '/store/menu';
  const cartUrl = store.isDefaultLanding ? '/cart' : '/store/cart';
  const checkoutUrl = store.isDefaultLanding ? '/checkout' : '/store/checkout';
  const sym = store.currencySymbol || '';
  const categories: any[] = store.categories || [];
  const products: any[] = store.products || [];
  const cartQtyMap: Record<string, number> = store.cartQtyMap || {};

  // Build grouped categories with their matching products if not pre-grouped
  const groupedCategories: any[] = Array.isArray(store.menuCategories) && store.menuCategories.length > 0
    ? store.menuCategories
    : categories
        .map(c => ({
          ...c,
          products: products.filter(p => String(p.categoryId || '') === String(c.id || ''))
        }))
        .filter(c => (c.products || []).length > 0);

  let out = template;

  out = replaceDepthAwareEach(out, matchEach('StoreCategories'), (inner) => {
    return categories.map(c => {
      const cid = escapeHtml(c.id || '');
      const cImg = escapeHtml(c.imageUrl || c.bannerImageUrl || '');
      return inner
        .replace(/\{\{\s*CategoryId\s*\}\}/gi, cid)
        .replace(/\{\{\s*CategoryTitle\s*\}\}/gi, escapeHtml(c.title || c.name || ''))
        .replace(/\{\{\s*CategorySlug\s*\}\}/gi, escapeHtml(c.slug || ''))
        .replace(/\{\{\s*CategoryDescription\s*\}\}/gi, escapeHtml(c.description || ''))
        .replace(/\{\{\s*CategoryImageUrl\s*\}\}/gi, cImg)
        .replace(/\{\{\s*CategoryProductCount\s*\}\}/gi, String(c.productCount ?? 0));
    }).join('');
  });

  out = replaceDepthAwareEach(out, matchEach('StoreMenuCategories'), (inner) => {
    return groupedCategories.map(c => {
      const cid = escapeHtml(c.id || '');
      const cTitle = escapeHtml(c.title || c.name || '');
      const cDesc = escapeHtml(c.description || '');
      const cImg = escapeHtml(c.imageUrl || c.bannerImageUrl || '');
      const cUrl = escapeHtml(`${basePath}?category=${encodeURIComponent(c.id || '')}`);
      const catProducts: any[] = c.products || [];

      let block = inner;
      block = resolveDepthAwareIf(block, 'CategoryDescription', !!cDesc);
      block = resolveDepthAwareIf(block, 'CategoryImageUrl', !!cImg);
      block = replaceDepthAwareEach(block, matchEach('Products'), (pInner) => {
        return catProducts.map(p => hydrateProductCardTokens(pInner, p, sym, basePath, checkoutUrl, cartQtyMap)).join('');
      });
      block = replaceDepthAwareEach(block, matchEach('CategoryProducts'), (pInner) => {
        return catProducts.map(p => hydrateProductCardTokens(pInner, p, sym, basePath, checkoutUrl, cartQtyMap)).join('');
      });

      return block
        .replace(/\{\{\s*CategoryId\s*\}\}/gi, cid)
        .replace(/\{\{\s*CategoryTitle\s*\}\}/gi, cTitle)
        .replace(/\{\{\s*CategorySlug\s*\}\}/gi, escapeHtml(c.slug || ''))
        .replace(/\{\{\s*CategoryDescription\s*\}\}/gi, cDesc)
        .replace(/\{\{\s*CategoryImageUrl\s*\}\}/gi, cImg)
        .replace(/\{\{\s*CategoryUrl\s*\}\}/gi, cUrl)
        .replace(/\{\{\s*CategoryProductCount\s*\}\}/gi, String(catProducts.length));
    }).join('');
  });

  out = replaceDepthAwareEach(out, matchEach('StoreProducts'), (inner) => {
    return products.map(p => hydrateProductCardTokens(inner, p, sym, basePath, checkoutUrl, cartQtyMap)).join('');
  });

  const rawTitleBase = String(store.displayName || ctx['companyName'] || 'Our').trim();
  const computedMenuTitle = /\bmenu$/i.test(rawTitleBase) ? rawTitleBase : `${rawTitleBase} Menu`;
  const scalars: Record<string, string> = {
    StoreDisplayName: escapeHtml(store.displayName || ctx['companyName'] || 'Menu'),
    MenuPageTitle: escapeHtml(store.menuPageTitle || computedMenuTitle),
    MenuPageSubtitle: escapeHtml(store.menuPageSubtitle || 'Browse by category and order directly to checkout.'),
    StoreCurrencySymbol: escapeHtml(sym),
    StoreUrl: basePath,
    StoreMenuUrl: menuUrl,
    StoreCartUrl: cartUrl,
    StoreCheckoutUrl: checkoutUrl
  };

  for (const [k, v] of Object.entries(scalars)) {
    out = out.replace(new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'gi'), v);
  }

  out = replaceCommonScalars(out, ctx);
  return scrubRemainingTokens(out);
}

/**
 * Hydrates Storefront & Product Catalog (store_catalog).
 */
export function hydrateStoreCatalog(template: string, ctx: HydrationContext): string {
  if (!template) return '';
  const store: any = (ctx as any).store || {};
  const basePath = store.isDefaultLanding ? '/' : '/store';
  const checkoutUrl = store.isDefaultLanding ? '/checkout' : '/store/checkout';
  const sym = store.currencySymbol || '';
  const categories: any[] = store.categories || [];
  const products: any[] = store.products || [];
  const featured: any[] = products.filter(p => p.isFeatured);
  const cartQtyMap: Record<string, number> = store.cartQtyMap || {};
  const activeCat = store.activeCategoryId || 'all';

  let out = template;

  out = replaceDepthAwareEach(out, matchEach('StoreCategories'), (inner) => {
    return categories.map(c => {
      const cid = escapeHtml(c.id || '');
      const isAct = activeCat === c.id;
      return inner
        .replace(/\{\{\s*CategoryId\s*\}\}/gi, cid)
        .replace(/\{\{\s*CategoryTitle\s*\}\}/gi, escapeHtml(c.title || ''))
        .replace(/\{\{\s*CategorySlug\s*\}\}/gi, escapeHtml(c.slug || ''))
        .replace(/\{\{\s*CategoryIcon\s*\}\}/gi, escapeHtml(c.icon || 'category'))
        .replace(/\{\{\s*CategoryProductCount\s*\}\}/gi, String(c.productCount ?? 0))
        .replace(/\{\{\s*CategoryActiveClass\s*\}\}/gi, isAct ? 'active' : '');
    }).join('');
  });

  out = replaceDepthAwareEach(out, matchEach('StoreProducts'), (inner) => {
    return products.map(p => hydrateProductCardTokens(inner, p, sym, basePath, checkoutUrl, cartQtyMap)).join('');
  });

  out = replaceDepthAwareEach(out, matchEach('FeaturedProducts'), (inner) => {
    return featured.map(p => hydrateProductCardTokens(inner, p, sym, basePath, checkoutUrl, cartQtyMap)).join('');
  });

  // Banner Slots & Interactive Mounts
  const bannerOff = Boolean(store.bannerDisabled);
  const slots: Record<string, string> = {
    StoreDisplayName: escapeHtml(store.displayName || ctx['companyName'] || 'Store'),
    StoreCurrencySymbol: escapeHtml(sym),
    StoreUrl: basePath,
    StoreSearchInput: `<input type="search" class="oz-store-search-input" data-oz-store-search="true" placeholder="Search products..." value="${escapeHtml(store.searchQuery || '')}" />`,
    StoreBannerFull: bannerOff ? '' : (store.bannerFullHtml || `<div class="oz-slot-banner-full" data-oz-slot="store-banner-full"></div>`),
    StoreBannerShort: bannerOff ? '' : (store.bannerShortHtml || `<div class="oz-slot-banner-short" data-oz-slot="store-banner-short"></div>`),
    StoreBannerInlineSlot: bannerOff ? '' : (store.bannerShortHtml || `<div class="oz-slot-banner-short" data-oz-slot="store-banner-short"></div>`),
    StoreBannerVertical: bannerOff ? '' : (store.bannerVerticalHtml || `<div class="oz-slot-banner-vertical" data-oz-slot="store-banner-vertical"></div>`),
    StoreCartWidgetSlot: `<div class="oz-slot-cart-widget" data-oz-slot="store-cart-widget"></div>`
  };

  for (const [k, v] of Object.entries(slots)) {
    out = out.replace(new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'gi'), v);
  }

  out = replaceCommonScalars(out, ctx);
  return scrubRemainingTokens(out);
}

/**
 * Hydrates Product Details (store_product_detail) including Related Products & Add-Ons slot.
 */
export function hydrateStoreProductDetail(template: string, ctx: HydrationContext): string {
  if (!template) return '';
  const store: any = (ctx as any).store || {};
  const product: any = store.product || {};
  const related: any[] = store.relatedProducts || [];
  const basePath = store.isDefaultLanding ? '/' : '/store';
  const checkoutUrl = store.isDefaultLanding ? '/checkout' : '/store/checkout';
  const sym = store.currencySymbol || '';
  const cartQtyMap: Record<string, number> = store.cartQtyMap || {};

  let out = template;

  out = replaceDepthAwareEach(out, matchEach('RelatedProducts'), (inner) => {
    return related.map(rp => hydrateProductCardTokens(inner, rp, sym, basePath, checkoutUrl, cartQtyMap)).join('');
  });

  out = hydrateProductCardTokens(out, product, sym, basePath, checkoutUrl, cartQtyMap);

  const slots: Record<string, string> = {
    ProductGallerySlot: `<div class="oz-slot-product-gallery" data-oz-slot="product-gallery"></div>`,
    ProductQuantitySelector: `<div class="oz-slot-qty" data-oz-slot="product-qty"></div>`,
    ProductReadMoreButton: `<button type="button" class="oz-btn-read-more" data-oz-read-more="true">Read more</button>`,
    RelatedAddOnsSlot: `<div class="oz-slot-related-addons" data-oz-slot="related-addons"></div>`
  };

  for (const [k, v] of Object.entries(slots)) {
    out = out.replace(new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'gi'), v);
  }

  out = replaceCommonScalars(out, ctx);
  return scrubRemainingTokens(out);
}

/**
 * Hydrates Shopping Cart & Drawer (store_cart).
 */
export function hydrateStoreCart(template: string, ctx: HydrationContext): string {
  if (!template) return '';
  const store: any = (ctx as any).store || {};
  const basePath = store.isDefaultLanding ? '/' : '/store';
  const checkoutUrl = store.isDefaultLanding ? '/checkout' : '/store/checkout';
  const sym = store.currencySymbol || '';

  let out = template;
  const tokens: Record<string, string> = {
    StoreUrl: basePath,
    StoreCheckoutUrl: checkoutUrl,
    StoreCartCount: String(store.cartCount ?? 0),
    StoreCartTotal: `${escapeHtml(sym)}${formatMoney(store.cartTotal ?? 0)}`,
    StoreCartWidgetSlot: `<div class="oz-slot-cart-widget" data-oz-slot="store-cart-widget"></div>`
  };

  for (const [k, v] of Object.entries(tokens)) {
    out = out.replace(new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'gi'), v);
  }
  out = replaceCommonScalars(out, ctx);
  return scrubRemainingTokens(out);
}

/**
 * Hydrates Store Checkout & Order Tracker (store_checkout).
 */
export function hydrateStoreCheckout(template: string, ctx: HydrationContext): string {
  if (!template) return '';
  const store: any = (ctx as any).store || {};
  const basePath = store.isDefaultLanding ? '/' : '/store';

  let out = template;
  const tokens: Record<string, string> = {
    StoreUrl: basePath,
    StoreCheckoutSlot: `<div class="oz-slot-checkout" data-oz-slot="store-checkout"></div>`,
    StoreFulfillmentAddressSlot: `<div class="oz-slot-address" data-oz-slot="store-address"></div>`,
    StoreCouponBoxSlot: `<div class="oz-slot-coupon" data-oz-slot="store-coupon"></div>`,
    StorePaymentFormSlot: `<div class="oz-slot-payment" data-oz-slot="store-payment"></div>`,
    StoreOrderTrackerSlot: `<div class="oz-slot-tracker" data-oz-slot="store-tracker"></div>`
  };

  for (const [k, v] of Object.entries(tokens)) {
    out = out.replace(new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'gi'), v);
  }
  out = replaceCommonScalars(out, ctx);
  return scrubRemainingTokens(out);
}

/**
 * Compiles Store / Shop placeholders (`{{#if StoreEnabled}}`, `{{#each StoreCategories}}`,
 * `{{#each StoreProducts}}`, `{{#each FeaturedProducts}}`, `{{StoreUrl}}`, `{{StoreCartBadgeSlot}}`, etc.)
 * inside any non-Store Website section template (`menu`, `hero`, `breadcrumb`, `body`, `footer`, `blog`).
 * Strictly hides/strips all Store blocks and tokens when Store is not installed/enabled on the tenant.
 */
export function hydrateEmbeddedStoreTokens(template: string, ctx: HydrationContext): string {
  if (!template) return '';
  if (!/(StoreEnabled|HasStore|StoreCategories|StoreProducts|FeaturedProducts|StoreUrl|StoreCartUrl|StoreCheckoutUrl|StoreTrackOrderUrl|StoreAccountUrl|StoreCartBadgeSlot|StoreSearchInput|StoreDisplayName|StoreCurrencySymbol|StoreCartCount|StoreCartTotal)/i.test(template)) {
    return template;
  }

  const store: any = (ctx as any).store || {};
  const isEnabled = store.enabled !== undefined
    ? Boolean(store.enabled)
    : Boolean((store.categories && store.categories.length > 0) || (store.products && store.products.length > 0) || store.displayName);

  let out = template;
  out = resolveDepthAwareIf(out, 'StoreEnabled', isEnabled);
  out = resolveDepthAwareIf(out, 'HasStore', isEnabled);

  if (!isEnabled) {
    out = replaceDepthAwareEach(out, matchEach('StoreCategories'), () => '');
    out = replaceDepthAwareEach(out, matchEach('StoreProducts'), () => '');
    out = replaceDepthAwareEach(out, matchEach('FeaturedProducts'), () => '');
    const emptyTokens = [
      'StoreDisplayName', 'StoreUrl', 'StoreCartUrl', 'StoreCheckoutUrl',
      'StoreTrackOrderUrl', 'StoreAccountUrl', 'StoreCurrencySymbol',
      'StoreCartCount', 'StoreCartTotal', 'StoreCartBadgeSlot', 'StoreSearchInput'
    ];
    for (const k of emptyTokens) {
      out = out.replace(new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'gi'), '');
    }
    return out;
  }

  const basePath = store.isDefaultLanding ? '/' : '/store';
  const cartUrl = store.isDefaultLanding ? '/cart' : '/store/cart';
  const checkoutUrl = store.isDefaultLanding ? '/checkout' : '/store/checkout';
  const trackUrl = store.isDefaultLanding ? '/track-order' : '/store/track-order';
  const accountUrl = store.isDefaultLanding ? '/my-orders' : '/store/account';
  const sym = store.currencySymbol || '';
  const categories: any[] = store.categories || [];
  const products: any[] = store.products || [];
  const featured: any[] = products.filter((p: any) => p.isFeatured);
  const cartQtyMap: Record<string, number> = store.cartQtyMap || {};
  const cartCount = Number(store.cartCount || 0);

  out = replaceDepthAwareEach(out, matchEach('StoreCategories'), (inner) => {
    return categories.map((c: any) => {
      const cid = escapeHtml(c.id || '');
      const cUrl = escapeHtml(`${basePath}?category=${encodeURIComponent(c.id || '')}`);
      const cImg = escapeHtml(c.imageUrl || c.bannerImageUrl || '');
      return inner
        .replace(/\{\{\s*CategoryId\s*\}\}/gi, cid)
        .replace(/\{\{\s*CategoryTitle\s*\}\}/gi, escapeHtml(c.title || c.name || ''))
        .replace(/\{\{\s*CategorySlug\s*\}\}/gi, escapeHtml(c.slug || ''))
        .replace(/\{\{\s*CategoryIcon\s*\}\}/gi, escapeHtml(c.icon || 'category'))
        .replace(/\{\{\s*CategoryImageUrl\s*\}\}/gi, cImg)
        .replace(/\{\{\s*CategoryUrl\s*\}\}/gi, cUrl)
        .replace(/\{\{\s*CategoryProductCount\s*\}\}/gi, String(c.productCount ?? 0))
        .replace(/\{\{\s*CategoryActiveClass\s*\}\}/gi, '');
    }).join('');
  });

  out = replaceDepthAwareEach(out, matchEach('StoreProducts'), (inner) => {
    return products.map((p: any) => hydrateProductCardTokens(inner, p, sym, basePath, checkoutUrl, cartQtyMap)).join('');
  });

  out = replaceDepthAwareEach(out, matchEach('FeaturedProducts'), (inner) => {
    return (featured.length > 0 ? featured : products).map((p: any) => hydrateProductCardTokens(inner, p, sym, basePath, checkoutUrl, cartQtyMap)).join('');
  });

  const cartBadgeHtml =
    `<button type="button" class="oz-store-cart-badge" data-oz-open-cart="true" data-oz-cart-url="${escapeHtml(cartUrl)}" aria-label="Open Cart">` +
    `<span class="material-symbols-outlined">shopping_cart</span>` +
    `<span class="oz-cart-count" data-oz-cart-count="true">${cartCount}</span>` +
    `</button>`;

  const scalars: Record<string, string> = {
    StoreDisplayName: escapeHtml(store.displayName || ctx['companyName'] || 'Store'),
    StoreUrl: basePath,
    StoreMenuUrl: store.isDefaultLanding ? '/menu' : '/store/menu',
    StoreCartUrl: cartUrl,
    StoreCheckoutUrl: checkoutUrl,
    StoreTrackOrderUrl: trackUrl,
    StoreAccountUrl: accountUrl,
    StoreCurrencySymbol: escapeHtml(sym),
    StoreCartCount: String(cartCount),
    StoreCartTotal: `${escapeHtml(sym)}${formatMoney(store.cartTotal ?? 0)}`,
    StoreCartBadgeSlot: cartBadgeHtml,
    StoreSearchInput: `<input type="search" class="oz-store-search-input" data-oz-store-search="true" placeholder="Search products..." />`
  };

  for (const [k, v] of Object.entries(scalars)) {
    out = out.replace(new RegExp(`\\{\\{\\s*${k}\\s*\\}\\}`, 'gi'), v);
  }

  return out;
}
