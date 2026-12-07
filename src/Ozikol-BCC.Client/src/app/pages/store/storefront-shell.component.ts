import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { LandingComponent } from '../landing/landing.component';

/**
 * Shared public Storefront shell layout wrapping all Store routes (/store, /store/product/:slug,
 * /store/cart, /store/checkout, /store/track, /store/account, and root commerce aliases).
 *
 * Delegates header & footer hydration to `LandingComponent` in `storeShellMode`, which:
 * - Takes over the top navigation bar with the tenant's active `store_nav` template
 *   (hydrated with both CMS NavItems + live Store Categories/Products + Cart Badge + Profile/Login)
 * - Renders the active Store page inside `<router-outlet>`
 * - Renders the tenant's active CMS `footer` template at the bottom
 * - Leaves the tenant's main CMS Landing Page at `/` completely untouched for live tenants.
 */
@Component({
  selector: 'app-storefront-shell',
  standalone: true,
  imports: [CommonModule, RouterOutlet, LandingComponent],
  template: `
    <app-landing [storeShellMode]="true">
      <router-outlet></router-outlet>
    </app-landing>
  `
})
export class StorefrontShellComponent {}

@Component({
  selector: 'app-storefront-website-shell',
  standalone: true,
  imports: [CommonModule, RouterOutlet, LandingComponent],
  template: `
    <app-landing [embeddedShellMode]="true" [fullWidthShell]="true">
      <router-outlet></router-outlet>
    </app-landing>
  `
})
export class StorefrontWebsiteShellComponent {}
