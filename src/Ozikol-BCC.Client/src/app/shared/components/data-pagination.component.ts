import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

/**
 * Standardized platform pagination bar:
 * - "Showing X-Y of Z entries"
 * - Items per page selector (10, 20, 50, 100)
 * - <<, <, 1, 2, 3, ..., N-2, N-1, N, >, >>
 */
@Component({
  selector: 'app-data-pagination',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="oz-pagination-bar">
      <div class="oz-page-info">
        Showing <strong>{{ startIndex }}</strong>&ndash;<strong>{{ endIndex }}</strong> of <strong>{{ totalCount }}</strong> entries
      </div>

      <div class="oz-page-controls">
        <label class="oz-size-label">
          Per page:
          <select [ngModel]="pageSize" (ngModelChange)="onPageSizeChange($event)" class="oz-size-select">
            <option *ngFor="let opt of pageSizeOptions" [ngValue]="opt">{{ opt }}</option>
          </select>
        </label>

        <div class="oz-page-buttons">
          <button type="button" class="oz-pg-btn" title="First page" [disabled]="page <= 1" (click)="goToPage(1)">&laquo;</button>
          <button type="button" class="oz-pg-btn" title="Previous page" [disabled]="page <= 1" (click)="goToPage(page - 1)">&lsaquo;</button>

          <ng-container *ngFor="let token of pageTokens">
            <span *ngIf="token === '...'" class="oz-pg-ellipsis">&hellip;</span>
            <button
              *ngIf="token !== '...'"
              type="button"
              class="oz-pg-btn"
              [class.active]="token === page"
              (click)="goToPage(+token)">
              {{ token }}
            </button>
          </ng-container>

          <button type="button" class="oz-pg-btn" title="Next page" [disabled]="page >= totalPages" (click)="goToPage(page + 1)">&rsaquo;</button>
          <button type="button" class="oz-pg-btn" title="Last page" [disabled]="page >= totalPages" (click)="goToPage(totalPages)">&raquo;</button>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .oz-pagination-bar { display: flex; justify-content: space-between; align-items: center; gap: 1rem; flex-wrap: wrap; padding-top: 1rem; margin-top: 0.75rem; border-top: 1px solid #e2e8f0; font-size: 0.86rem; color: #475569; }
    .oz-page-controls { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; }
    .oz-size-label { display: inline-flex; align-items: center; gap: 0.4rem; font-weight: 600; }
    .oz-size-select { padding: 0.35rem 0.55rem; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; font-size: 0.85rem; }
    .oz-page-buttons { display: inline-flex; align-items: center; gap: 0.3rem; flex-wrap: wrap; }
    .oz-pg-btn { min-width: 32px; height: 32px; padding: 0 0.55rem; border: 1px solid #cbd5e1; background: #fff; color: #0f172a; border-radius: 6px; cursor: pointer; font-weight: 600; font-size: 0.82rem; display: inline-flex; align-items: center; justify-content: center; }
    .oz-pg-btn:hover:not(:disabled) { background: #f1f5f9; border-color: #94a3b8; }
    .oz-pg-btn.active { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
    .oz-pg-btn:disabled { opacity: 0.4; cursor: not-allowed; }
    .oz-pg-ellipsis { padding: 0 0.35rem; color: #64748b; font-weight: 700; user-select: none; }
  `]
})
export class DataPaginationComponent {
  @Input() page = 1;
  @Input() pageSize = 20;
  @Input() totalCount = 0;
  @Input() pageSizeOptions: number[] = [10, 20, 50, 100];

  @Output() pageChange = new EventEmitter<number>();
  @Output() pageSizeChange = new EventEmitter<number>();

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.totalCount / Math.max(1, this.pageSize)));
  }

  get startIndex(): number {
    if (this.totalCount === 0) return 0;
    return (this.page - 1) * this.pageSize + 1;
  }

  get endIndex(): number {
    return Math.min(this.totalCount, this.page * this.pageSize);
  }

  get pageTokens(): Array<number | '...'> {
    const total = this.totalPages;
    const current = Math.min(Math.max(1, this.page), total);

    if (total <= 7) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }

    const pages = new Set<number>([1, 2, 3, total - 2, total - 1, total]);
    if (current > 3 && current < total - 2) {
      pages.add(current - 1);
      pages.add(current);
      pages.add(current + 1);
    }

    const sorted = Array.from(pages).filter(p => p >= 1 && p <= total).sort((a, b) => a - b);
    const tokens: Array<number | '...'> = [];
    for (let i = 0; i < sorted.length; i++) {
      if (i > 0 && sorted[i] - sorted[i - 1] > 1) {
        tokens.push('...');
      }
      tokens.push(sorted[i]);
    }
    return tokens;
  }

  goToPage(target: number): void {
    const clamped = Math.min(Math.max(1, target), this.totalPages);
    if (clamped !== this.page) {
      this.pageChange.emit(clamped);
    }
  }

  onPageSizeChange(newSize: number): void {
    this.pageSizeChange.emit(Number(newSize));
  }
}
