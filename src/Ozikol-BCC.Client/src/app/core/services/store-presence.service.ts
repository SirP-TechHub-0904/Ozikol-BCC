import { Injectable, OnDestroy } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { filter } from 'rxjs/operators';
import { ApiService } from './api.service';
import { CartService } from './cart.service';

/**
 * Automatically dispatches lightweight storefront presence heartbeats while a visitor
 * browses `/store/*` routes (on route navigation, cart changes, and every 30s while active).
 * Includes zero-permission anonymous context: IANA timezone, locale, external referrer/UTM, and cart item preview.
 */
@Injectable({ providedIn: 'root' })
export class StorePresenceService implements OnDestroy {
  private readonly SESSION_KEY = 'ozikol_store_session_id';
  private readonly REFERRER_KEY = 'ozikol_store_initial_ref';
  private sessionId = '';
  private initialReferrer = '';
  private currentPageTitle = 'Storefront';
  private heartbeatTimer: any = null;
  private routerSub?: Subscription;
  private cartSub?: Subscription;
  private started = false;

  constructor(
    private api: ApiService,
    private router: Router,
    private cart: CartService
  ) {
    this.sessionId = this.resolveSessionId();
    this.initialReferrer = this.resolveInitialReferrer();
  }

  public getSessionId(): string {
    return this.sessionId;
  }

  public trackPage(pageTitle: string): void {
    this.currentPageTitle = pageTitle || 'Storefront';
    this.ensureStarted();
    this.sendHeartbeat();
  }

  private ensureStarted(): void {
    if (this.started) return;
    this.started = true;

    this.routerSub = this.router.events
      .pipe(filter(ev => ev instanceof NavigationEnd))
      .subscribe(() => {
        if (this.isStorePublicRoute()) {
          this.sendHeartbeat();
        } else {
          this.stopHeartbeatTimer();
        }
      });

    this.cartSub = this.cart.items$.subscribe(() => {
      if (this.isStorePublicRoute()) {
        this.sendHeartbeat();
      }
    });

    this.startHeartbeatTimer();
  }

  private isStorePublicRoute(): boolean {
    const url = (this.router.url || '').toLowerCase();
    return (url === '/store' || url.startsWith('/store?') || url.startsWith('/store/')) && !url.includes('/store/console');
  }

  private startHeartbeatTimer(): void {
    if (this.heartbeatTimer) return;
    this.heartbeatTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (this.isStorePublicRoute()) {
        this.sendHeartbeat();
      }
    }, 30000);
  }

  private stopHeartbeatTimer(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private sendHeartbeat(): void {
    if (!this.sessionId) return;
    const items = (this.cart as any).itemsSubject?.value || [];
    const cartItemCount = Array.isArray(items)
      ? items.reduce((s: number, i: any) => s + (Number(i.quantity) || 0), 0)
      : this.cart.getItemCount();
    const cartValue = Array.isArray(items)
      ? items.reduce((s: number, i: any) => s + (Number(i.price) || 0) * (Number(i.quantity) || 0), 0)
      : 0;
    const cartSummary = Array.isArray(items) && items.length > 0
      ? items
          .slice(0, 3)
          .map((i: any) => `${Number(i.quantity) || 1}x ${i.title || i.productTitle || 'Item'}`)
          .join(', ') + (items.length > 3 ? ` +${items.length - 3} more` : '')
      : '';

    let visitorName: string | null = null;
    let timeZone = '';
    let locale = '';
    try {
      visitorName = localStorage.getItem('user_full_name') || null;
      timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      locale = typeof navigator !== 'undefined' ? (navigator.language || '') : '';
    } catch {}

    this.api.post<any>('StorePublicApi/heartbeat', {
      sessionId: this.sessionId,
      visitorName,
      currentPath: this.router.url || '/store',
      pageTitle: this.currentPageTitle,
      cartItemCount,
      cartValue,
      timeZone,
      locale,
      referrer: this.initialReferrer,
      cartSummary
    }).subscribe({ error: () => {} });
  }

  private resolveSessionId(): string {
    try {
      let existing = sessionStorage.getItem(this.SESSION_KEY);
      if (!existing) {
        const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
        existing = `SES-${Date.now().toString(36).toUpperCase()}-${rand}`;
        sessionStorage.setItem(this.SESSION_KEY, existing);
      }
      return existing;
    } catch {
      return `SES-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
    }
  }

  private resolveInitialReferrer(): string {
    try {
      const cached = sessionStorage.getItem(this.REFERRER_KEY);
      if (cached) return cached;

      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        const utm = params.get('utm_source');
        if (utm) {
          const val = `utm:${utm}`;
          sessionStorage.setItem(this.REFERRER_KEY, val);
          return val;
        }
      }

      if (typeof document !== 'undefined' && document.referrer) {
        const refUrl = new URL(document.referrer);
        if (typeof window === 'undefined' || refUrl.host !== window.location.host) {
          sessionStorage.setItem(this.REFERRER_KEY, document.referrer);
          return document.referrer;
        }
      }
    } catch {}
    return '';
  }

  ngOnDestroy(): void {
    this.stopHeartbeatTimer();
    this.routerSub?.unsubscribe();
    this.cartSub?.unsubscribe();
  }
}
