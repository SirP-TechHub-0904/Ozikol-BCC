import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NavigationCancel, NavigationEnd, NavigationError, NavigationStart, Router, RouterOutlet } from '@angular/router';
import { ToastContainerComponent } from './core/components/toast-container.component';
import { ConfirmDialogComponent } from './core/components/confirm-dialog.component';
import { TenantStateService } from './core/services/tenant-state.service';
import { SettingsService } from './core/services/settings.service';
import { OneSignalService } from './core/services/onesignal.service';
import { ApiService } from './core/services/api.service';
import { Observable, Subscription } from 'rxjs';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, ToastContainerComponent, ConfirmDialogComponent],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent implements OnInit, OnDestroy {
  title = 'Workspace Portal';
  isTenantNotFound$: Observable<boolean>;
  isCheckingTenant$: Observable<boolean>;

  private static readonly MODAL_BACKDROP_REGEX = /(modal|dialog|import|confirm|lightbox)[-_]?(backdrop|overlay)/i;
  private static readonly ALLOWED_DISMISS_REGEX = /(sidebar|drawer|dropdown|menu|popover|tooltip|help)/i;
  private routerSub?: Subscription;
  private coldLoadLogged = false;
  private initialNavCompleted = false;
  private activeRouteNavStartMs: number | null = null;
  private activeRouteNavClickedAtUtc = '';

  private readonly backdropClickGuard = (event: MouseEvent): void => {
    const target = event.target as HTMLElement | null;
    if (!target || typeof target.className !== 'string') return;
    const cls = target.className;
    if (!cls) return;
    if (AppComponent.ALLOWED_DISMISS_REGEX.test(cls)) return;
    if (AppComponent.MODAL_BACKDROP_REGEX.test(cls) || target.hasAttribute('data-static-modal')) {
      event.stopImmediatePropagation();
      event.preventDefault();
    }
  };

  constructor(
    private tenantState: TenantStateService,
    private settingsService: SettingsService,
    private oneSignal: OneSignalService,
    private router: Router
  ) {
    this.isTenantNotFound$ = this.tenantState.isTenantNotFound$;
    this.isCheckingTenant$ = this.tenantState.isCheckingTenant$;
    this.settingsService.loadSettings();
    this.oneSignal.init();
  }

  ngOnInit(): void {
    if (typeof document !== 'undefined') {
      document.addEventListener('click', this.backdropClickGuard, true);
    }
    this.initPageLoadTelemetry();
  }

  ngOnDestroy(): void {
    if (typeof document !== 'undefined') {
      document.removeEventListener('click', this.backdropClickGuard, true);
    }
    this.routerSub?.unsubscribe();
  }

  private initPageLoadTelemetry(): void {
    if (typeof window === 'undefined' || typeof performance === 'undefined') return;

    const reportColdLoad = () => {
      if (this.coldLoadLogged) return;
      this.coldLoadLogged = true;

      // Defer one macrotask so performance.timing / loadEventEnd has settled
      setTimeout(() => {
        const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
        const originMs = performance.timeOrigin || (Date.now() - performance.now());
        const ttfbMs = nav ? Math.max(0, Math.round(nav.responseStart - nav.requestStart)) : 0;
        const domBootMs = nav ? Math.max(0, Math.round(nav.domContentLoadedEventEnd)) : 0;
        const rawLoadEnd = nav && nav.loadEventEnd > 0 ? nav.loadEventEnd : performance.now();
        const fullLoadMs = Math.max(0, Math.round(rawLoadEnd));

        this.dispatchPageLoadLog({
          url: window.location.href,
          route: window.location.pathname || '/',
          loadType: 'Cold Domain Load',
          clickedAtUtc: this.formatUtc(originMs),
          loadedAtUtc: this.formatUtc(originMs + fullLoadMs),
          ttfbMs,
          domBootMs,
          fullLoadMs
        });
      }, 50);
    };

    if (document.readyState === 'complete') {
      reportColdLoad();
    } else {
      window.addEventListener('load', reportColdLoad, { once: true });
    }

    // Track subsequent in-app SPA route clicks (after initial cold load)
    this.routerSub = this.router.events.subscribe((event) => {
      if (event instanceof NavigationStart) {
        if (this.initialNavCompleted) {
          this.activeRouteNavStartMs = performance.now();
          this.activeRouteNavClickedAtUtc = this.formatUtc(Date.now());
        }
      } else if (event instanceof NavigationEnd) {
        if (!this.initialNavCompleted) {
          this.initialNavCompleted = true;
          return;
        }
        if (this.activeRouteNavStartMs !== null) {
          const startMs = this.activeRouteNavStartMs;
          const clickedAtUtc = this.activeRouteNavClickedAtUtc;
          this.activeRouteNavStartMs = null;

          requestAnimationFrame(() => {
            const fullLoadMs = Math.max(0, Math.round(performance.now() - startMs));
            this.dispatchPageLoadLog({
              url: window.location.href,
              route: event.urlAfterRedirects,
              loadType: 'Route Navigation',
              clickedAtUtc,
              loadedAtUtc: this.formatUtc(Date.now()),
              ttfbMs: 0,
              domBootMs: fullLoadMs,
              fullLoadMs
            });
          });
        }
      } else if (event instanceof NavigationCancel || event instanceof NavigationError) {
        this.activeRouteNavStartMs = null;
      }
    });
  }

  private dispatchPageLoadLog(metrics: {
    url: string;
    route: string;
    loadType: string;
    clickedAtUtc: string;
    loadedAtUtc: string;
    ttfbMs: number;
    domBootMs: number;
    fullLoadMs: number;
  }): void {
    const isMobile = typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent);
    const deviceType = isMobile ? 'Mobile' : 'Desktop';
    const conn = (navigator as any)?.connection?.effectiveType || '';
    const tenantKey = (typeof localStorage !== 'undefined' ? localStorage.getItem('tenant_key') : '') || '';

    console.info(
      `[PAGE LOAD TIMING] (${metrics.loadType}) ${metrics.url} | ` +
      `Clicked: ${metrics.clickedAtUtc} | Loaded: ${metrics.loadedAtUtc} | ` +
      `TTFB: ${metrics.ttfbMs} ms | DOM Boot: ${metrics.domBootMs} ms | ` +
      `Full Load: ${metrics.fullLoadMs} ms (${(metrics.fullLoadMs / 1000).toFixed(2)} s)`
    );

    const apiBase = ApiService.resolveDynamicApiBaseUrl();
    const payload = { ...metrics, tenantKey, deviceType, connectionType: conn };

    try {
      fetch(`${apiBase}/Telemetry/page-load`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(tenantKey ? { 'X-Tenant-Key': tenantKey } : {})
        },
        body: JSON.stringify(payload),
        keepalive: true
      }).catch(() => {});
    } catch {
      // Never block or error the UI for telemetry
    }
  }

  private formatUtc(epochMs: number): string {
    return new Date(epochMs).toISOString().replace('T', ' ').replace('Z', '');
  }
}
