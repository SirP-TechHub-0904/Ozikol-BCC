import type { AiRuleContext, ICategoryAiRule } from './category-ai-rule.interface';

/**
 * AI Transformation Rule for Store Navigation (store_nav).
 * Combines standard CMS navigation slots (Logo, first/middle/last CMS pages, CTA)
 * with Store Category-Only links, Category-with-Products dropdowns, Search, and Live Cart Badge.
 */
export class StoreNavAiRule implements ICategoryAiRule {
  readonly categoryKey = 'store_nav';
  readonly displayName = 'Store Navigation';
  readonly targetPlaceholders = [
    '{{ LogoUrl }}',
    '{{ BrandName }}',
    '{{ HomeUrl }}',
    '{{#each NavItems="first"}}',
    '{{#each NavItems="middle"}}',
    '{{#each NavItems="last"}}',
    '{{ CtaLabel }}',
    '{{ CtaUrl }}',
    '{{#each StoreNavCategories}}',
    '{{ CategoryTitle }}',
    '{{ CategoryUrl }}',
    '{{ CategoryProductCount }}',
    '{{#each StoreNavCategoryDropdowns}}',
    '{{#each CategoryProducts}}',
    '{{ ProductTitle }}',
    '{{ ProductUrl }}',
    '{{ ProductImageUrl }}',
    '{{ ProductPrice }}',
    '{{ StoreSearchInput }}',
    '{{ StoreCartBadgeSlot }}',
    '{{ StoreProfileSlot }}',
    '{{ StoreTrackOrderUrl }}',
    '{{ StoreAccountUrl }}'
  ];

  buildSurgicalPrompt(context: AiRuleContext): string {
    return `You are an expert Ozikol Storefront CMS template engineer.
Transform the provided HTML navigation header into a canonical Ozikol Store Navigation template (category: store_nav) while preserving 100% of the visual design, layout, CSS classes, and responsive structure.

SURGICAL RULES:
1. Brand logo image src -> {{ LogoUrl }}, alt/brand text -> {{ BrandName }}, home link href -> {{ HomeUrl }}.
2. Standard website page links -> use {{#each NavItems="first"}}...{{/each}}, {{#each NavItems="middle"}}...{{/each}}, or {{#each NavItems="last"}}...{{/each}} with {{ Title }} and {{ Url }}.
3. Store Category-only menu items -> wrap a single template link in {{#each StoreNavCategories}}...{{/each}} using {{ CategoryTitle }}, {{ CategoryUrl }}, {{ CategoryProductCount }}, and data-oz-category="{{ CategoryId }}".
4. If the header has a dropdown / mega-menu showing products inside categories -> wrap in {{#each StoreNavCategoryDropdowns}}...{{#each CategoryProducts}}...{{/each}}...{{/each}} using {{ CategoryTitle }}, {{ CategoryUrl }}, {{ ProductTitle }}, {{ ProductUrl }}, {{ ProductImageUrl }}, {{ ProductCurrencySymbol }}{{ ProductPrice }}.
5. Search input -> add data-oz-store-search="true" or use {{ StoreSearchInput }}.
6. Cart icon/button -> replace with {{ StoreCartBadgeSlot }} (or keep styled button with data-oz-open-cart="true" and {{ StoreCartCount }}).
7. Track Order / Account links -> use {{ StoreTrackOrderUrl }} and {{ StoreAccountUrl }}.
8. Header CTA button -> {{ CtaLabel }} and href="{{ CtaUrl }}".
9. Return ONLY clean transformed HTML (no markdown fences, no explanations).

HTML TO TRANSFORM:
${context.rawHtml}`;
  }
}

/**
 * AI Transformation Rule for Store Promotional Banners (store_banner).
 * Supports Full-Width, Short / In-Between Rows, and Vertical Sidebar/Grid promo banners.
 */
export class StoreBannerAiRule implements ICategoryAiRule {
  readonly categoryKey = 'store_banner';
  readonly displayName = 'Store Banners';
  readonly targetPlaceholders = [
    '{{ BannerBadge }}',
    '{{ BannerTitle }}',
    '{{ BannerSubtitle }}',
    '{{ BannerImageUrl }}',
    '{{ BannerCtaText }}',
    '{{ BannerCtaUrl }}',
    '{{ BannerCouponCode }}',
    'data-oz-copy-coupon="{{ BannerCouponCode }}"'
  ];

  buildSurgicalPrompt(context: AiRuleContext): string {
    return `You are an expert Ozikol Storefront CMS template engineer.
Transform this promotional banner HTML (Full-Width, Short In-Between, or Vertical Sidebar variant) into a canonical Ozikol Store Banner template (category: store_banner) while preserving 100% of its CSS classes and visual style.

SURGICAL RULES:
1. Eyebrow / badge label -> {{ BannerBadge }}
2. Headline -> {{ BannerTitle }}
3. Subtext / description -> {{ BannerSubtitle }}
4. Banner image src or background image -> {{ BannerImageUrl }}
5. Primary CTA link href -> {{ BannerCtaUrl }} and button label -> {{ BannerCtaText }}
6. If a coupon / promo code badge exists -> {{ BannerCouponCode }} with attribute data-oz-copy-coupon="{{ BannerCouponCode }}" wrapped in {{#if BannerCouponCode}}...{{/if}}.
7. Return ONLY clean transformed HTML (no markdown fences).

HTML TO TRANSFORM:
${context.rawHtml}`;
  }
}

export class StoreMenuAiRule implements ICategoryAiRule {
  readonly categoryKey = 'store_menu';
  readonly displayName = 'Store Menu & Price List';
  readonly targetPlaceholders = [
    '{{ StoreDisplayName }}',
    '{{ MenuPageTitle }}',
    '{{ MenuPageSubtitle }}',
    '{{ StoreUrl }}',
    '{{ StoreMenuUrl }}',
    '{{#each StoreCategories}}',
    '{{#each StoreMenuCategories}}',
    '{{ CategoryId }}',
    '{{ CategoryTitle }}',
    '{{ CategoryDescription }}',
    '{{ CategoryImageUrl }}',
    '{{#each Products}}',
    '{{ ProductId }}',
    '{{ ProductTitle }}',
    '{{ ProductUrl }}',
    '{{ ProductImageUrl }}',
    '{{ ProductShortDescription }}',
    '{{ ProductCurrencySymbol }}',
    '{{ ProductPrice }}',
    'data-oz-buy-now="{{ ProductId }}"'
  ];

  buildSurgicalPrompt(context: AiRuleContext): string {
    return `You are an expert Ozikol Storefront CMS template engineer.
Transform the provided HTML menu page into a canonical Ozikol Store Menu & Price List template (category: store_menu) while preserving 100% of its CSS classes and visual design.

SURGICAL RULES:
1. Keep ONE category section block inside {{#each StoreMenuCategories}}...{{/each}} using {{ CategoryId }}, {{ CategoryTitle }}, {{#if CategoryDescription}}{{ CategoryDescription }}{{/if}}, and {{#if CategoryImageUrl}}<img src="{{ CategoryImageUrl }}" ... />{{/if}}.
2. Inside that category section, keep ONE menu item card/row inside {{#each Products}}...{{/each}} using:
   - Image -> src="{{ ProductImageUrl }}" alt="{{ ProductTitle }}"
   - Title & link -> href="{{ ProductUrl }}", {{ ProductTitle }}
   - Description -> {{ ProductShortDescription }}
   - Price -> {{ ProductCurrencySymbol }}{{ ProductPrice }}
   - Order / Buy button -> attach data-oz-buy-now="{{ ProductId }}" (clicking takes the customer straight to checkout with the selected item!).
3. If there is a category jump bar/tabs, keep ONE item inside {{#each StoreCategories}}...{{/each}} linking to #menu-cat-{{ CategoryId }}.
4. Return ONLY clean transformed HTML (no markdown fences).

HTML TO TRANSFORM:
${context.rawHtml}`;
  }
}

/**
 * AI Transformation Rule for Storefront & Product Catalog (store_catalog).
 */
export class StoreCatalogAiRule implements ICategoryAiRule {
  readonly categoryKey = 'store_catalog';
  readonly displayName = 'Storefront & Catalog';
  readonly targetPlaceholders = [
    '{{ StoreDisplayName }}',
    '{{ StoreSearchInput }}',
    '{{ StoreBannerFull }}',
    '{{ StoreBannerShort }}',
    '{{ StoreBannerVertical }}',
    '{{#each StoreCategories}}',
    '{{ CategoryId }}',
    '{{ CategoryTitle }}',
    '{{ CategoryProductCount }}',
    '{{#each StoreProducts}}',
    '{{ ProductId }}',
    '{{ ProductTitle }}',
    '{{ ProductUrl }}',
    '{{ ProductImageUrl }}',
    '{{ ProductCategoryTitle }}',
    '{{ ProductShortDescription }}',
    '{{ ProductCurrencySymbol }}',
    '{{ ProductPrice }}',
    '{{ ProductCompareAtPrice }}',
    '{{ AddToCartButton }}',
    '{{ BuyNowButton }}',
    'data-oz-add-to-cart="{{ ProductId }}"',
    'data-oz-buy-now="{{ ProductId }}"'
  ];

  buildSurgicalPrompt(context: AiRuleContext): string {
    return `You are an expert Ozikol Storefront CMS template engineer.
Transform the provided HTML storefront catalog into a canonical Ozikol Storefront & Catalog template (category: store_catalog) while preserving 100% of its CSS classes and visual design.

SURGICAL RULES:
1. Keep ONE category tab/filter item inside {{#each StoreCategories}}...{{/each}} with data-oz-category="{{ CategoryId }}", {{ CategoryTitle }}, and {{ CategoryProductCount }}. Keep an "All" tab with data-oz-category="all".
2. Keep ONE product card inside {{#each StoreProducts}}...{{/each}} using:
   - Image src="{{ ProductImageUrl }}" alt="{{ ProductTitle }}"
   - Title & link -> href="{{ ProductUrl }}", {{ ProductTitle }}
   - Category -> {{ ProductCategoryTitle }}, Short summary -> {{ ProductShortDescription }}
   - Price -> {{ ProductCurrencySymbol }}{{ ProductPrice }} (optional strike-through: {{#if ProductCompareAtPrice}}{{ ProductCurrencySymbol }}{{ ProductCompareAtPrice }}{{/if}})
   - Add-to-Cart button -> attach data-oz-add-to-cart="{{ ProductId }}" (or replace with {{ AddToCartButton }} so it automatically transitions to "Added + Checkout" after clicking!)
   - Optional Buy Now button -> attach data-oz-buy-now="{{ ProductId }}" (or {{ BuyNowButton }})
3. Preserve or insert {{ StoreBannerFull }} at the top hero area, {{ StoreBannerShort }} between product sections, and {{ StoreBannerVertical }} if there is a sidebar promo slot.
4. Search input -> add data-oz-store-search="true".
5. Return ONLY clean transformed HTML (no markdown fences).

HTML TO TRANSFORM:
${context.rawHtml}`;
  }
}

/**
 * AI Transformation Rule for Product Details (store_product_detail).
 */
export class StoreProductDetailAiRule implements ICategoryAiRule {
  readonly categoryKey = 'store_product_detail';
  readonly displayName = 'Product Details';
  readonly targetPlaceholders = [
    '{{ ProductGallerySlot }}',
    '{{ ProductTitle }}',
    '{{ ProductCategoryTitle }}',
    '{{ ProductCurrencySymbol }}',
    '{{ ProductPrice }}',
    '{{ ProductCompareAtPrice }}',
    '{{ ProductShortSummary }}',
    '{{{ ProductFullDescription }}}',
    '{{ ProductQuantitySelector }}',
    '{{ AddToCartButton }}',
    '{{ BuyNowButton }}',
    '{{ RelatedAddOnsSlot }}',
    '{{#each RelatedProducts}}'
  ];

  buildSurgicalPrompt(context: AiRuleContext): string {
    return `You are an expert Ozikol Storefront CMS template engineer.
Transform the provided HTML product detail page into a canonical Ozikol Product Details template (category: store_product_detail) while preserving 100% of its CSS classes and layout.

SURGICAL RULES:
1. Product media / image gallery container -> replace with {{ ProductGallerySlot }} (provides thumbnail rail, hover zoom, carousel arrows, and video player).
2. Product title -> {{ ProductTitle }}, category -> {{ ProductCategoryTitle }}, price -> {{ ProductCurrencySymbol }}{{ ProductPrice }}, compare-at price -> {{#if ProductCompareAtPrice}}{{ ProductCurrencySymbol }}{{ ProductCompareAtPrice }}{{/if}}.
3. Short summary -> {{ ProductShortSummary }}, full rich description -> {{{ ProductFullDescription }}}.
4. Quantity control -> {{ ProductQuantitySelector }}.
5. Add to Cart button -> {{ AddToCartButton }} (or data-oz-add-to-cart="{{ ProductId }}"); Buy Now button -> {{ BuyNowButton }} (or data-oz-buy-now="{{ ProductId }}").
6. Suggested Add-Ons ("Would you like to add?") -> {{ RelatedAddOnsSlot }}.
7. Related Products section -> wrap one card in {{#each RelatedProducts}}...{{/each}} using {{ ProductImageUrl }}, {{ ProductTitle }}, {{ ProductUrl }}, {{ ProductCurrencySymbol }}{{ ProductPrice }}, and data-oz-add-to-cart="{{ ProductId }}".
8. Return ONLY clean transformed HTML (no markdown fences).

HTML TO TRANSFORM:
${context.rawHtml}`;
  }
}

/**
 * AI Transformation Rule for Shopping Cart & Drawer (store_cart).
 */
export class StoreCartAiRule implements ICategoryAiRule {
  readonly categoryKey = 'store_cart';
  readonly displayName = 'Shopping Cart & Drawer';
  readonly targetPlaceholders = [
    '{{ StoreCartWidgetSlot }}',
    '{{ StoreCartCount }}',
    '{{ StoreCartTotal }}',
    '{{ StoreUrl }}',
    '{{ StoreCheckoutUrl }}'
  ];

  buildSurgicalPrompt(context: AiRuleContext): string {
    return `You are an expert Ozikol Storefront CMS template engineer.
Transform the provided HTML shopping cart or slide-out cart drawer into a canonical Ozikol Store Cart template (category: store_cart).

SURGICAL RULES:
1. Keep the outer page/drawer header, styling, and container layout.
2. Replace the static cart items table/list and totals block with {{ StoreCartWidgetSlot }} so Ozikol mounts live interactive cart items, quantity steppers, remove buttons, and live totals inside your styled container.
3. Replace cart item count badges with {{ StoreCartCount }}, Continue Shopping links with href="{{ StoreUrl }}", and Checkout links with href="{{ StoreCheckoutUrl }}".
4. Return ONLY clean transformed HTML (no markdown fences).

HTML TO TRANSFORM:
${context.rawHtml}`;
  }
}

/**
 * AI Transformation Rule for Store Checkout & Order Tracker (store_checkout).
 */
export class StoreCheckoutAiRule implements ICategoryAiRule {
  readonly categoryKey = 'store_checkout';
  readonly displayName = 'Store Checkout & Tracker';
  readonly targetPlaceholders = [
    '{{ StoreCheckoutSlot }}',
    '{{ StoreFulfillmentAddressSlot }}',
    '{{ StoreCouponBoxSlot }}',
    '{{ StorePaymentFormSlot }}',
    '{{ StoreOrderTrackerSlot }}',
    '{{ StoreUrl }}'
  ];

  buildSurgicalPrompt(context: AiRuleContext): string {
    return `You are an expert Ozikol Storefront CMS template engineer.
Transform the provided HTML checkout or order tracking page into a canonical Ozikol Store Checkout & Tracker template (category: store_checkout).

SURGICAL RULES:
1. Keep the outer layout shell, headings, trust badges, and styling.
2. For a full checkout page, either place {{ StoreCheckoutSlot }} in the main checkout container, OR split into modular containers using {{ StoreFulfillmentAddressSlot }} (delivery/pickup & address form), {{ StoreCouponBoxSlot }} (promo code), and {{ StorePaymentFormSlot }} (payment methods & Place Order button).
3. If the template is an order tracking page, place {{ StoreOrderTrackerSlot }} inside the tracker card container.
4. Return ONLY clean transformed HTML (no markdown fences).

HTML TO TRANSFORM:
${context.rawHtml}`;
  }
}
