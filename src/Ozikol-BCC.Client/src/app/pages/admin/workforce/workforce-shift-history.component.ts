import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { SettingsService } from '../../../core/services/settings.service';
import { ShiftHistoryBoardComponent } from '../../../shared/components/shift-history-board/shift-history-board.component';

/**
 * Dedicated Admin Console page for Shift History (/workforce/console/shift-history).
 * Lists every worked shift per personnel assignment across the organization with date-range filtering
 * (defaulting to Current Week / 7 days), admin approval & hours override workflow, details modal,
 * PDF/Excel/Word exports, pagination, and total hours & payroll cost summary.
 */
@Component({
  selector: 'app-workforce-shift-history',
  standalone: true,
  imports: [CommonModule, RouterModule, ShiftHistoryBoardComponent],
  template: `
    <div class="wsh-page">
      <div class="wsh-header">
        <div>
          <div class="wsh-breadcrumb">
            <a routerLink="/workforce/console/analytics">Workforce</a>
            <span>/</span>
            <span>Shift History</span>
          </div>
          <h1 class="wsh-title">Shift History &amp; Approvals</h1>
          <p class="wsh-subtitle">
            Review shifts by {{ staffAliasSingular }}, verify worked &amp; extra hours, approve or adjust payable hours, and export payroll reports.
          </p>
        </div>
      </div>

      <app-shift-history-board
        mode="admin-all"
        [title]="'All ' + staffAliasSingular + ' Shift History'"
        [subtitle]="'Listed by ' + staffAliasSingular.toLowerCase() + ' assignment with worked hours, extra minutes, admin approval status, and total cost.'"
        [showKpis]="true">
      </app-shift-history-board>
    </div>
  `,
  styles: [`
    .wsh-page { padding: 20px 24px 40px; max-width: 1600px; margin: 0 auto; }
    .wsh-header { margin-bottom: 18px; }
    .wsh-breadcrumb { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #64748b; margin-bottom: 6px; }
    .wsh-breadcrumb a { color: #0050e5; text-decoration: none; font-weight: 600; }
    .wsh-title { margin: 0; font-size: 24px; font-weight: 800; color: #0f172a; }
    .wsh-subtitle { margin: 4px 0 0; font-size: 13.5px; color: #64748b; }
  `]
})
export class WorkforceShiftHistoryComponent {
  constructor(private settingsService: SettingsService) {}

  get staffAliasSingular(): string {
    return this.settingsService.userTermSingular || 'Staff';
  }
}
