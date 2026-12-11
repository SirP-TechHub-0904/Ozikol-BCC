import { Injectable } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterStateSnapshot, TitleStrategy } from '@angular/router';

/**
 * Central white-label page title template strategy for all Angular routes.
 * Formats every browser tab title as: "<Page Title> | <Tenant BrandName>"
 * and guarantees that platform internal names ("Ozikol") never appear in tenant tabs.
 */
@Injectable({ providedIn: 'root' })
export class TenantPageTitleStrategy extends TitleStrategy {
  constructor(private readonly title: Title) {
    super();
  }

  override updateTitle(routerState: RouterStateSnapshot): void {
    const explicitRouteTitle = this.buildTitle(routerState) || this.findDeepestRouteTitle(routerState.root);
    const pageTitle = explicitRouteTitle || this.resolvePageTitleFromUrl(routerState.url || '');
    const brandName = this.resolveTenantBrandName();

    if (pageTitle) {
      this.title.setTitle(`${pageTitle} | ${brandName}`);
    } else {
      this.title.setTitle(brandName);
    }
  }

  private findDeepestRouteTitle(snapshot: any): string | undefined {
    let cur = snapshot;
    let found: string | undefined;
    while (cur) {
      const t = cur.routeConfig?.title;
      if (typeof t === 'string' && t.trim()) {
        found = t.trim();
      }
      cur = cur.firstChild;
    }
    return found;
  }

  /**
   * Resolves the active tenant's brand name from storage or subdomain,
   * stripping any internal platform identifiers.
   */
  public resolveTenantBrandName(): string {
    const saved = localStorage.getItem('tenant_name')?.trim();
    if (saved && !saved.toLowerCase().includes('ozikol') && saved.toLowerCase() !== 'organization') {
      return saved;
    }

    const host = window.location.hostname || '';
    const parts = host.split('.');
    if (
      parts.length >= 2 &&
      parts[0] !== 'www' &&
      parts[0] !== 'localhost' &&
      parts[0] !== '127' &&
      !parts[0].toLowerCase().includes('ozikol')
    ) {
      return parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
    }

    return 'Workspace';
  }

  /**
   * Maps application URLs to clean, human-friendly page titles when a route
   * does not explicitly declare a static `title` property.
   */
  public resolvePageTitleFromUrl(url: string): string {
    const clean = (url || '').toLowerCase();

    if (clean.includes('/form-success')) return 'Thank You! Submission Received';
    if (clean.includes('/register') || clean.includes('/signup') || clean.includes('/join') || clean.includes('/apply') || clean.includes('/enroll') || clean.includes('/get-started') || clean.includes('/onboarding')) return 'Member Registration';
    if (clean.includes('/workspace/stations')) return 'Workstations & Gatekeeper';
    if (clean.includes('/dashboard/workspace')) return 'Workspace Home';
    if (clean.includes('/dashboard/console') || clean.includes('/admin/dashboard')) return 'Dashboard';
    if (clean.includes('/dashboard/mxmails') || clean.includes('/mxmails')) return 'MX Email Logs';
    if (clean.includes('/dashboard/mxsms') || clean.includes('/mxsms')) return 'MX SMS Logs';
    if (clean.includes('/broadcast/email/dashboard')) return 'Email Marketing Dashboard';
    if (clean.includes('/broadcast/email/templates')) return 'Email Templates';
    if (clean.includes('/broadcast/email/report')) return 'Email Delivery Report';
    if (clean.includes('/broadcast/email/settings')) return 'Email Settings';
    if (clean.includes('/broadcast/email')) return 'Compose & Send Email';
    if (clean.includes('/broadcast/whatsapp/dashboard')) return 'WhatsApp Dashboard';
    if (clean.includes('/broadcast/whatsapp/report')) return 'WhatsApp Delivery Report';
    if (clean.includes('/broadcast/whatsapp/settings')) return 'WhatsApp Cloud API Settings';
    if (clean.includes('/broadcast/whatsapp')) return 'Send WhatsApp Template';
    if (clean.includes('/broadcast/push-inapp/dashboard')) return 'Push & In-App Dashboard';
    if (clean.includes('/broadcast/push-inapp/report')) return 'Push & In-App Delivery Report';
    if (clean.includes('/broadcast/push-inapp/settings')) return 'Push & In-App Settings';
    if (clean.includes('/broadcast/push')) return 'Push Notifications';
    if (clean.includes('/broadcast/in-app')) return 'In-App Alerts';
    if (clean.includes('/broadcast/contacts')) return 'Contacts & Lists';
    if (clean.includes('/broadcast/settings')) return 'Email Settings';
    if (clean.includes('/broadcast/logs')) return 'Delivery Report';
    if (clean.includes('/broadcast/studio')) return 'Email Marketing Dashboard';
    if (clean.includes('/users/console/notifications')) return 'Notification Studio';
    if (clean.includes('/users/workspace/notifications')) return 'Notifications';
    if (clean.includes('/workforce/onboarding')) return 'Staff Onboarding';
    if (clean.includes('/workforce/console') || clean.includes('/workforce/rota')) return 'Workforce & Shifts';
    if (clean.includes('/workforce/workspace')) return 'My Shifts';
    if (clean.includes('/content/console/forms') && clean.includes('/submissions')) return 'Form Leads';
    if (clean.includes('/content/console/forms')) return 'Manage Forms';
    if (clean.includes('/content/console/marketplace') || clean.includes('/admin/marketplace')) return 'UI Marketplace';
    if (clean.includes('/content/console/templates') || clean.includes('/admin/templates')) return 'My Templates';
    if (clean.includes('/content/console/pages') || clean.includes('/admin/content/pages')) return 'Web Pages';
    if (clean.includes('/content/console/categories') || clean.includes('/admin/content/categories')) return 'Page Categories';
    if (clean.includes('/content/console/sections') || clean.includes('/admin/content/sections')) return 'Page Sections';
    if (clean.includes('/content/console/blogs') || clean.includes('/content/console/blog-categories')) return 'Blog Management';
    if (clean.includes('/content/console/files')) return 'File Manager';
    if (clean.includes('/content/console') || clean.includes('/admin/content')) return 'CMS Studio';
    if (clean.includes('/users/console/permissions')) return 'User Permissions';
    if (clean.includes('/users/console/create')) return 'Create User';
    if (clean.includes('/users/console/list')) return 'Users List';
    if (clean.includes('/users/console/activity')) return 'Activity Logs';
    if (clean.includes('/users/console/categories')) return 'User Categories';
    if (clean.includes('/users/console') || clean.includes('/admin/users')) return 'User Directory';
    if (clean.includes('/identity/console/roles')) return 'Roles & Permissions';
    if (clean.includes('/identity/console/invitations')) return 'Member Invitations';
    if (clean.includes('/identity/console/policies')) return 'Global Policies';
    if (clean.includes('/identity/console/account') || clean.includes('/users/workspace/account')) return 'Manage Account';
    if (clean.includes('/identity/console') || clean.includes('/admin/identity')) return 'Identity Dashboard';
    if (clean.includes('/users/workspace/chat')) return 'Chat Room';
    if (clean.includes('/users/workspace/groups')) return 'Groups Directory';
    if (clean.includes('/users/workspace/alumni')) return 'Alumni Network';
    if (clean.includes('/users/workspace/profile/biography')) return 'My CV Biography';
    if (clean.includes('/users/workspace/profile')) return 'My Account';
    if (clean.includes('/groups')) return 'Group Channels';
    if (clean.includes('/billing/features') || clean.includes('/billing/plans') || clean.includes('/billing/console')) return 'Features & Capabilities';
    if (clean.includes('/billing/paymentmethod') || clean.includes('/billing/payment-methods')) return 'Payment Methods';
    if (clean.includes('/billing/invoices/')) return 'Invoice Details';
    if (clean.includes('/billing/subscriptions') || clean.includes('/billing/invoices')) return 'Subscriptions & Invoices';
    if (clean.includes('/store/menu') || clean === '/menu' || clean.startsWith('/menu?')) return 'Menu';
    if (clean.includes('/store/console/settings')) return 'Store Settings';
    if (clean.includes('/store/console/statistics')) return 'Statistical Analysis';
    if (clean.includes('/store/console/product-analytics')) return 'Product Analytics';
    if (clean.includes('/store/console/customer-analytics')) return 'Customer Statistics';
    if (clean.includes('/store/console/coupons')) return 'Coupons & Discounts';
    if (clean.includes('/store/console/kitchen')) return 'Kitchen Display';
    if (clean.includes('/store/console/pos')) return 'Counter POS';
    if (clean.includes('/store/console/account-balance')) return 'Account Balance';
    if (clean.includes('/store/console/expenses')) return 'Expenses & Recurring Bills';
    if (clean.includes('/store/console/inventory')) return 'Inventory & Stock Movements';
    if (clean.includes('/store/console/categories') || clean.includes('/products/console/categories')) return 'Product Categories';
    if (clean.includes('/store/console/orders/details') || clean.includes('/products/console/orders/details')) return 'Order Details';
    if (clean.includes('/store/console/orders') || clean.includes('/products/console/orders')) return 'Live Orders';
    if (clean.includes('/store/console/customers')) return 'Store Customers';
    if (clean.includes('/store/console/transactions') || clean.includes('/products/console/transactions')) return 'Store Transactions';
    if (clean.includes('/store/console/products') || clean.includes('/products/console')) return 'Products & Inventory';
    if (clean.includes('/store/console')) return 'Live Overview';
    if (clean.includes('/store/cart')) return 'Shopping Cart';
    if (clean.includes('/store/checkout')) return 'Checkout';
    if (clean.includes('/store/track')) return 'Track Order';
    if (clean.includes('/store/account')) return 'My Orders & Account';
    if (clean.includes('/store/product')) return 'Product Details';
    if (clean === '/store' || clean.startsWith('/store?')) return 'Store';
    if (clean.includes('/settings')) return 'Brand Settings';
    if (clean.includes('/auth/login')) return 'Sign In';
    if (clean.includes('/auth/register')) return 'Member Registration';
    if (clean.includes('/auth/forgot-password')) return 'Forgot Password';
    if (clean.includes('/auth/reset-password')) return 'Reset Password';
    if (clean.includes('/auth/verify-email')) return 'Verify Email';
    if (clean.includes('/auth/access-denied')) return 'Access Denied';
    if (clean.includes('/auth/feature-unavailable') || clean.includes('/auth/feature-not-available')) return 'Not Available';

    return 'Workspace';
  }
}

