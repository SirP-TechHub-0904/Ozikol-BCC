import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { ToastContainerComponent } from './core/components/toast-container.component';
import { ConfirmDialogComponent } from './core/components/confirm-dialog.component';
import { TenantStateService } from './core/services/tenant-state.service';
import { SettingsService } from './core/services/settings.service';
import { OneSignalService } from './core/services/onesignal.service';
import { Observable } from 'rxjs';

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
    private oneSignal: OneSignalService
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
  }

  ngOnDestroy(): void {
    if (typeof document !== 'undefined') {
      document.removeEventListener('click', this.backdropClickGuard, true);
    }
  }
}
