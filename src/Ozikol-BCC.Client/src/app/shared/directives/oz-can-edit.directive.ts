import { Directive, Input, OnChanges, OnInit, TemplateRef, ViewContainerRef } from '@angular/core';
import { canEditFeatureScope, isReadOnlyUser } from '../../core/utils/user-role.utils';

/**
 * Structural directive that renders the host element only when the current user
 * has write/edit authority for the given feature scope (hiding mutation buttons
 * and forms from Read-Only user groups).
 *
 * Usage:
 *   <button *ozCanEdit="'bcp-staff-rota'" (click)="createShift()">+ Add New Shift</button>
 *   <button *ozCanEdit="'usermanager'" (click)="addMember()">Add Member</button>
 */
@Directive({
  selector: '[ozCanEdit]',
  standalone: true
})
export class OzCanEditDirective implements OnInit, OnChanges {
  /** Feature scope key (e.g. 'bcp-staff-rota', 'usermanager', 'contentmanager'). */
  @Input('ozCanEdit') featureScope = '';

  private hasView = false;

  constructor(
    private templateRef: TemplateRef<any>,
    private viewContainer: ViewContainerRef
  ) {}

  ngOnInit(): void {
    this.updateView();
  }

  ngOnChanges(): void {
    this.updateView();
  }

  private updateView(): void {
    const allowed = this.featureScope
      ? (canEditFeatureScope(this.featureScope) && !isReadOnlyUser())
      : !isReadOnlyUser();

    if (allowed && !this.hasView) {
      this.viewContainer.createEmbeddedView(this.templateRef);
      this.hasView = true;
    } else if (!allowed && this.hasView) {
      this.viewContainer.clear();
      this.hasView = false;
    }
  }
}
