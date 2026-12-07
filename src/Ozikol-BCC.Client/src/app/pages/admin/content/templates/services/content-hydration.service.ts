import { Injectable } from '@angular/core';
import { HydrationContext, replaceCommonScalars, scrubRemainingTokens } from './hydrators/hydration-core.utils';
import { hydrateNavigation } from './hydrators/navigation-hydrator';
import { hydrateHero } from './hydrators/hero-hydrator';
import { hydrateBodySections } from './hydrators/body-sections-hydrator';
import { hydrateFooter } from './hydrators/footer-hydrator';
import { hydrateBlogFeed } from './hydrators/blog-feed-hydrator';
import { hydrateBlogDetail } from './hydrators/blog-detail-hydrator';
import { hydrateBreadcrumb } from './hydrators/breadcrumb-hydrator';
import {
  hydrateStoreNav,
  hydrateStoreBanner,
  hydrateStoreCatalog,
  hydrateStoreMenu,
  hydrateStoreProductDetail,
  hydrateStoreCart,
  hydrateStoreCheckout,
  hydrateEmbeddedStoreTokens
} from './hydrators/store-hydrator';

export type { HydrationContext } from './hydrators/hydration-core.utils';

/**
 * Enterprise Category-Scoped Content Hydration Engine.
 * Automatically delegates template hydration to dedicated, isolated category handlers:
 * - 'menu' / 'navigation' -> NavigationHydrator
 * - 'hero' -> HeroHydrator
 * - 'breadcrumb' -> BreadcrumbHydrator
 * - 'body' / 'bodysections' -> BodySectionsHydrator
 * - 'footer' -> FooterHydrator
 * - 'blog' -> BlogFeedHydrator
 * - 'blog_detail' -> BlogDetailHydrator
 */
@Injectable({
  providedIn: 'root'
})
export class ContentHydrationService {

  /**
   * Hydrates raw template HTML using the dedicated hydrator for the specified category.
   * @param rawTemplate Raw HTML containing Handlebars tokens.
   * @param context Data payload (designer sampleContent or live CMS entities).
   * @param category Section category key ('menu', 'hero', 'breadcrumb', 'body', 'footer', 'blog', 'blog_detail').
   * @returns Pure, validated, clean HTML DOM string.
   */
  hydrate(rawTemplate: string, context?: HydrationContext, category?: string): string {
    if (!rawTemplate) return '';
    const ctx: HydrationContext = context || {};
    const cat = (category || '').toLowerCase().trim();
    const isDedicatedStoreCategory = cat.startsWith('store_') || cat.startsWith('store-') || cat === 'storefront' || cat === 'product_detail';
    const compiledTemplate = isDedicatedStoreCategory ? rawTemplate : hydrateEmbeddedStoreTokens(rawTemplate, ctx);

    switch (cat) {
      case 'menu':
      case 'navigation':
      case 'navbar':
      case 'header':
        return hydrateNavigation(compiledTemplate, ctx);

      case 'hero':
      case 'herosection':
        return hydrateHero(compiledTemplate, ctx);

      case 'breadcrumb':
      case 'breadcrumbs':
      case 'pagebanner':
      case 'page_banner':
        return hydrateBreadcrumb(compiledTemplate, ctx);

      case 'body':
      case 'bodysections':
      case 'cards':
      case 'features':
      case 'services':
      case 'pricing':
      case 'testimonials':
      case 'accordion':
        return hydrateBodySections(compiledTemplate, ctx);

      case 'footer':
      case 'megafooter':
        return hydrateFooter(compiledTemplate, ctx);

      case 'blog':
      case 'blog_feed':
      case 'articles':
        return hydrateBlogFeed(compiledTemplate, ctx);

      case 'blog_detail':
      case 'blog-detail':
      case 'blog_details':
      case 'blog-details':
      case 'article_detail':
      case 'post_detail':
        return hydrateBlogDetail(compiledTemplate, ctx);

      case 'store_nav':
      case 'store-nav':
      case 'store_navigation':
        return hydrateStoreNav(rawTemplate, ctx);

      case 'store_banner':
      case 'store-banner':
      case 'store_banners':
        return hydrateStoreBanner(rawTemplate, ctx);

      case 'store_catalog':
      case 'store-catalog':
      case 'storefront':
        return hydrateStoreCatalog(rawTemplate, ctx);

      case 'store_menu':
      case 'store-menu':
        return hydrateStoreMenu(rawTemplate, ctx);

      case 'store_product_detail':
      case 'store-product-detail':
      case 'product_detail':
        return hydrateStoreProductDetail(rawTemplate, ctx);

      case 'store_cart':
      case 'store-cart':
        return hydrateStoreCart(rawTemplate, ctx);

      case 'store_checkout':
      case 'store-checkout':
        return hydrateStoreCheckout(rawTemplate, ctx);

      default:
        // Smart Auto-Detection if category not explicitly provided
        if (compiledTemplate.includes('NavItems') || compiledTemplate.includes('MainMenuItems')) {
          return hydrateNavigation(compiledTemplate, ctx);
        }
        if (compiledTemplate.includes('Breadcrumbs') || compiledTemplate.includes('BreadcrumbTrail') || compiledTemplate.includes('PageTitle')) {
          return hydrateBreadcrumb(compiledTemplate, ctx);
        }
        if (compiledTemplate.includes('PageSectionLists') || compiledTemplate.includes('{{#each Items}}')) {
          return hydrateBodySections(compiledTemplate, ctx);
        }
        if (compiledTemplate.includes('LegalPages') || compiledTemplate.includes('CategoryPages')) {
          return hydrateFooter(compiledTemplate, ctx);
        }
        if (compiledTemplate.includes('Articles') || compiledTemplate.includes('BlogCategories')) {
          return hydrateBlogFeed(compiledTemplate, ctx);
        }
        if (compiledTemplate.includes('AuthorBio') || compiledTemplate.includes('RecentArticles')) {
          return hydrateBlogDetail(compiledTemplate, ctx);
        }

        // Fallback to Hero/General scalar hydrator
        return hydrateHero(compiledTemplate, ctx);
    }
  }
}
