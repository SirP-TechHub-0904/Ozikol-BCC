import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { PageHeaderComponent, PageHeaderButton } from '../../../shared/components/page-header/page-header.component';
import { TranslatePipe } from '../../../core/pipes/translate.pipe';
import { TranslationService } from '../../../core/services/translation.service';

@Component({
  selector: 'app-user-edit',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, PageHeaderComponent, TranslatePipe],
  template: `
    <div class="user-form-page">
      <!-- Standardized Page Header -->
      <app-page-header
        [eyebrow]="'user_edit.header_eyebrow' | translate:'Profile Management'"
        icon="manage_accounts"
        [title]="('user_edit.header_title' | translate:'Edit Profile') + ': ' + (model.fullName || ('dashboard.unnamed' | translate:'Member'))"
        [subtitle]="'user_edit.header_desc' | translate:'Update member identity, change organizational category tier, and reassign system security roles.'"
        [buttons]="headerButtons"
        [loading]="isLoading || isSaving"
      ></app-page-header>

      <!-- Form Grid (Full Width Widget) -->
      <form (ngSubmit)="saveUser()" class="form-container" *ngIf="!isLoading">
        <div class="cards-grid-2">
          <!-- Card 1: Identity & Contact Details -->
          <div class="form-card">
            <div class="card-header">
              <span class="material-symbols-outlined header-icon">badge</span>
              <div>
                <h3>{{ 'user_edit.card_identity_title' | translate:'Personal & Contact Details' }}</h3>
                <p>{{ 'user_edit.card_identity_subtitle' | translate:'Member name, gender, salutation, and direct contact line' }}</p>
              </div>
            </div>

            <div class="card-body">
              <div class="name-row-flex">
                <div class="form-group title-col" *ngIf="userSettings.enableTitle">
                  <label>{{ 'user_edit.field_title' | translate:'Title' }}</label>
                  <select [(ngModel)]="model.title" name="title">
                    <option value="">{{ 'user_edit.title_none' | translate:'None' }}</option>
                    <option *ngFor="let t of titleOptions" [value]="t">{{ t }}</option>
                  </select>
                </div>
                <div class="form-group first-name-col">
                  <label>{{ 'user_edit.field_first_name' | translate:'First Name *' }}</label>
                  <input type="text" [(ngModel)]="model.firstName" name="firstName" [placeholder]="'user_edit.field_first_name_ph' | translate:'e.g. First Name'" required />
                </div>
                <div class="form-group last-name-col">
                  <label>{{ 'user_edit.field_last_name' | translate:'Last Name *' }}</label>
                  <input type="text" [(ngModel)]="model.lastName" name="lastName" [placeholder]="'user_edit.field_last_name_ph' | translate:'e.g. Last Name'" required />
                </div>
                <div class="form-group suffix-col" *ngIf="userSettings.enableSuffix">
                  <label>{{ 'user_edit.field_suffix' | translate:'Suffix' }}</label>
                  <input type="text" [(ngModel)]="model.suffix" name="suffix" [placeholder]="'user_edit.field_suffix_ph' | translate:'e.g. mni, PhD, Esq'" />
                </div>
              </div>

              <div class="form-grid-2">
                <div class="form-group">
                  <label>{{ 'user_edit.field_gender' | translate:'Gender *' }}</label>
                  <select [(ngModel)]="model.gender" name="gender">
                    <option [ngValue]="0">{{ 'user_edit.gender_male' | translate:'Male' }}</option>
                    <option [ngValue]="1">{{ 'user_edit.gender_female' | translate:'Female' }}</option>
                  </select>
                </div>
                <div class="form-group email-management-group">
                  <div class="email-label-row">
                    <label>{{ 'user_edit.field_work_email' | translate:'Work Email Address' }}</label>
                    <span class="status-badge-chip" [class.verified]="model.emailConfirmed" [class.unverified]="!model.emailConfirmed">
                      <span class="material-symbols-outlined">{{ model.emailConfirmed ? 'verified' : 'mark_email_unread' }}</span>
                      <span>{{ model.emailConfirmed ? ('user_edit.status_verified' | translate:'Verified & Active') : ('user_edit.status_unverified' | translate:'Pending Invite / Unconfirmed') }}</span>
                    </span>
                  </div>

                  <!-- Readonly View with Action Triggers -->
                  <div class="email-display-card" *ngIf="!isChangingEmail">
                    <div class="email-info">
                      <span class="material-symbols-outlined email-icon">mail</span>
                      <span class="email-text">{{ model.email || ('user_edit.no_email' | translate:'No email assigned') }}</span>
                    </div>
                    <div class="email-actions">
                      <button type="button" class="btn-email-action" (click)="startChangingEmail()" [title]="'user_edit.btn_change_email' | translate:'Change Email'">
                        <span class="material-symbols-outlined">edit</span>
                        <span>{{ 'user_edit.btn_change_email' | translate:'Change Email' }}</span>
                      </button>
                      <button type="button" class="btn-email-action resend" *ngIf="!model.emailConfirmed" (click)="resendInvite()" [disabled]="isResendingInvite" [title]="'user_edit.btn_resend_invite' | translate:'Resend Invitation Email'">
                        <span class="material-symbols-outlined" [class.spinning]="isResendingInvite">{{ isResendingInvite ? 'sync' : 'send' }}</span>
                        <span>{{ isResendingInvite ? ('user_edit.resending' | translate:'Resending...') : ('user_edit.btn_resend_invite' | translate:'Resend Invite') }}</span>
                      </button>
                    </div>
                  </div>

                  <!-- Change Email Box (Inline Form) -->
                  <div class="change-email-card" *ngIf="isChangingEmail">
                    <div class="change-email-header">
                      <div class="change-email-title">
                        <span class="material-symbols-outlined">mark_email_read</span>
                        <span>{{ 'user_edit.update_email_title' | translate:'Update Work Email Address' }}</span>
                      </div>
                      <button type="button" class="btn-close-change" (click)="cancelChangingEmail()">
                        <span class="material-symbols-outlined">close</span>
                      </button>
                    </div>

                    <p class="change-email-hint">
                      {{ 'user_edit.change_email_expl' | translate:'Changing the email will update their login identity. If this member has not yet activated their account, a fresh invitation and activation link will be automatically dispatched to this new address.' }}
                    </p>

                    <div class="change-input-group">
                      <div class="input-with-validation">
                        <input
                          type="email"
                          [(ngModel)]="newEmail"
                          name="newEmailInput"
                          [placeholder]="'user_edit.new_email_ph' | translate:'e.g. name@company.com'"
                          (input)="onNewEmailInput()"
                          [class.is-invalid]="emailCheckError"
                          [class.is-valid]="emailCheckValid"
                        />
                        <span *ngIf="isCheckingEmail" class="validation-spinner material-symbols-outlined spinning">sync</span>
                        <span *ngIf="!isCheckingEmail && emailCheckValid" class="validation-icon valid material-symbols-outlined">check_circle</span>
                        <span *ngIf="!isCheckingEmail && emailCheckError" class="validation-icon invalid material-symbols-outlined">error</span>
                      </div>
                      
                      <div class="change-email-actions">
                        <button type="button" class="btn btn-outline btn-sm" (click)="cancelChangingEmail()" [disabled]="isSavingEmail">
                          {{ 'user_edit.btn_cancel' | translate:'Cancel' }}
                        </button>
                        <button type="button" class="btn btn-primary btn-sm" (click)="applyEmailChange()" [disabled]="!canApplyEmailChange || isSavingEmail">
                          <span class="material-symbols-outlined" *ngIf="!isSavingEmail">save</span>
                          <span class="material-symbols-outlined spinning" *ngIf="isSavingEmail">sync</span>
                          <span>{{ isSavingEmail ? ('user_edit.saving' | translate:'Saving...') : ('user_edit.btn_update_email' | translate:'Update Email & Notify') }}</span>
                        </button>
                      </div>
                    </div>

                    <div class="validation-msg error" *ngIf="emailCheckError">
                      <span class="material-symbols-outlined">warning</span>
                      <span>{{ emailCheckError }}</span>
                    </div>
                    <div class="validation-msg success" *ngIf="emailCheckValid">
                      <span class="material-symbols-outlined">check_circle</span>
                      <span>{{ 'user_edit.email_available' | translate:'This email address is available.' }}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div class="form-group">
                <label>{{ 'user_edit.field_phone' | translate:'Phone Number' }}</label>
                <input type="text" [(ngModel)]="model.phoneNumber" name="phoneNumber" [placeholder]="'user_edit.field_phone_ph' | translate:'e.g. +0 (000) 000-0000'" />
              </div>
            </div>
          </div>

          <!-- Card 2: Organizational Placement & Security -->
          <div class="form-card">
            <div class="card-header">
              <span class="material-symbols-outlined header-icon">corporate_fare</span>
              <div>
                <h3>{{ 'user_edit.card_org_title' | translate:'Organizational Hierarchy & System Role' }}</h3>
                <p>{{ 'user_edit.card_org_subtitle' | translate:'Category tier, designation, and member ID' }}</p>
              </div>
            </div>

            <div class="card-body">
              <div class="form-grid-2">
                <div class="form-group">
                  <label>
                    {{ 'user_edit.field_user_group' | translate:'User Groups' }}
                    <span class="multi-group-hint">({{ selectedUserGroupIds.length }} assigned — multi-group supported)</span>
                  </label>
                  <div class="multi-group-chips" *ngIf="userGroups.length > 0">
                    <button
                      type="button"
                      *ngFor="let g of userGroups"
                      class="group-chip-btn"
                      [class.selected]="isGroupSelected(g.id)"
                      (click)="toggleUserGroup(g.id)"
                    >
                      <span class="material-symbols-outlined chip-check">
                        {{ isGroupSelected(g.id) ? 'check_box' : 'check_box_outline_blank' }}
                      </span>
                      <span class="chip-name">{{ g.name }}</span>
                      <span class="chip-role">{{ g.name === 'Administrator' || g.baseRole === 'Admin' ? 'Admin' : (g.baseRole || 'Member') }}</span>
                    </button>
                  </div>
                  <div class="multi-group-caption">
                    A user can belong to multiple groups. Effective permissions combine all assigned groups (highest access wins).
                  </div>
                </div>

                <div class="form-group">
                  <label>{{ 'user_edit.field_category' | translate:'Category Tier' }}</label>
                  <select [(ngModel)]="model.bcpUserCategoryId" name="bcpUserCategoryId">
                    <option [ngValue]="null">{{ 'user_edit.category_unassigned' | translate:'Select Category (Unassigned)' }}</option>
                    <option *ngFor="let cat of categories" [value]="cat.id">{{ cat.name }}</option>
                  </select>
                </div>
              </div>

              <div class="form-grid-2">
                <div class="form-group">
                  <label>{{ 'user_edit.field_designation' | translate:'Designation / Title' }}</label>
                  <input type="text" [(ngModel)]="model.designation" name="designation" [placeholder]="'user_edit.field_designation_ph' | translate:'e.g. Director'" />
                </div>
                <div class="form-group">
                  <label>{{ 'user_edit.field_role' | translate:'System Role' }}</label>
                  <select [(ngModel)]="model.role" name="role">
                    <option value="Member">{{ 'user_create.role_member' | translate:'Member' }}</option>
                    <option value="Admin">{{ 'user_create.role_admin' | translate:'Admin' }}</option>
                    <option value="Global Editor">{{ 'user_create.role_global_editor' | translate:'Global Editor' }}</option>
                    <option value="Feature Editor">{{ 'user_create.role_feature_editor' | translate:'Feature Editor' }}</option>
                    <option value="Read Only">{{ 'user_create.role_read_only' | translate:'Read Only' }}</option>
                  </select>
                </div>
              </div>

              <div class="form-group">
                <label style="display:flex; justify-content:space-between; align-items:center;">
                  <span>{{ 'user_edit.field_member_id' | translate:'Member ID / Code' }}</span>
                  <span class="locked-indicator">
                    <span class="material-symbols-outlined" style="font-size:13px;">lock</span>
                    <span>{{ 'user_edit.permanent_immutable' | translate:'Permanent / Immutable' }}</span>
                  </span>
                </label>
                <div class="locked-input-wrapper">
                  <input type="text" [value]="model.memberId || ('user_edit.pending_assignment' | translate:'Pending Assignment')" disabled readonly class="locked-input" />
                  <span class="material-symbols-outlined locked-icon">lock</span>
                </div>
                <span class="input-hint-locked">{{ 'user_edit.member_id_immutable_desc' | translate:'Member ID is permanently bound to this profile upon creation and cannot be modified.' }}</span>
              </div>
            </div>
          </div>
        </div>

        <div class="card-footer" style="margin-top: 16px; background:#ffffff; border:1px solid #e2e8f0; border-radius:12px; padding:16px 20px; display:flex; justify-content:space-between; align-items:center;">
          <a [routerLink]="['/users/console/details', userId]" class="btn btn-outline">{{ 'user_edit.btn_cancel' | translate:'Cancel' }}</a>
          <button type="submit" class="btn btn-primary" [disabled]="isSaving || !model.firstName || !model.lastName">
            <span *ngIf="!isSaving" class="material-symbols-outlined">save</span>
            <span>{{ isSaving ? ('user_edit.btn_saving' | translate:'Saving Changes...') : ('user_edit.btn_save' | translate:'Save Profile Changes') }}</span>
          </button>
        </div>
      </form>
    </div>
  `,
  styles: [`
    .user-form-page { display: flex; flex-direction: column; gap: 18px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0f172a; width: 100%; }

    .cards-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; width: 100%; }
    @media (max-width: 900px) { .cards-grid-2 { grid-template-columns: 1fr; } }

    .form-card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; box-shadow: 0 1px 3px rgba(0,0,0,0.02); overflow: hidden; display: flex; flex-direction: column; width: 100%; }
    .card-header { display: flex; align-items: center; gap: 12px; padding: 16px 20px; border-bottom: 1px solid #f1f5f9; background: #fafbfc; }
    .header-icon { font-size: 22px; color: #0050e5; }
    .card-header h3 { margin: 0; font-size: 14px; font-weight: 700; color: #0f172a; }
    .card-header p { margin: 2px 0 0; font-size: 11px; color: #64748b; }
    .card-body { padding: 20px; display: flex; flex-direction: column; gap: 14px; }

    .form-grid-3 { display: grid; grid-template-columns: 140px 1fr 1fr; gap: 12px; }
    .name-row-flex { display: flex; gap: 12px; flex-wrap: wrap; }
    .name-row-flex .title-col { flex: 0 0 110px; }
    .name-row-flex .first-name-col { flex: 1 1 160px; }
    .name-row-flex .last-name-col { flex: 1 1 160px; }
    .name-row-flex .suffix-col { flex: 0 0 130px; }
    @media (max-width: 600px) {
      .name-row-flex .title-col, .name-row-flex .first-name-col, .name-row-flex .last-name-col, .name-row-flex .suffix-col { flex: 1 1 100%; }
    }
    .form-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    @media (max-width: 600px) { .form-grid-3, .form-grid-2 { grid-template-columns: 1fr; } }

    .form-group { display: flex; flex-direction: column; gap: 6px; }
    .form-group label { font-size: 11px; font-weight: 700; color: #475569; text-transform: uppercase; letter-spacing: 0.05em; }
    .form-group input, .form-group select { height: 42px; border: 1px solid #cbd5e1; border-radius: 8px; padding: 0 14px; font-size: 13px; color: #0f172a; background: #ffffff; outline: none; transition: border-color 0.15s ease; box-sizing: border-box; width: 100%; }
    .form-group input:focus, .form-group select:focus { border-color: #0050e5; box-shadow: 0 0 0 3px rgba(0, 80, 229, 0.1); }
    .form-group input:disabled { background: #f8fafc; color: #64748b; cursor: not-allowed; border-color: #e2e8f0; }

    .locked-indicator { font-size: 10.5px; font-weight: 700; color: #64748b; background: #f1f5f9; padding: 2px 8px; border-radius: 9999px; display: inline-flex; align-items: center; gap: 4px; text-transform: uppercase; letter-spacing: 0.04em; }
    .locked-input-wrapper { position: relative; display: flex; align-items: center; }
    .locked-input { background: #f8fafc !important; font-family: monospace; font-weight: 700; color: #334155 !important; padding-right: 38px !important; letter-spacing: 0.05em; }
    .locked-icon { position: absolute; right: 12px; font-size: 18px; color: #94a3b8; pointer-events: none; }
    .input-hint-locked { font-size: 11.5px; color: #64748b; font-style: italic; margin-top: 2px; }
    .field-hint { font-size: 11px; color: #64748b; margin-top: 2px; }

    .btn { height: 40px; padding: 0 18px; border-radius: 8px; font-size: 13px; font-weight: 600; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px; text-decoration: none; border: 1px solid transparent; }
    .btn-outline { background: #ffffff; border-color: #cbd5e1; color: #334155; }
    .btn-outline:hover { background: #f1f5f9; color: #0f172a; }
    .btn-primary { background: #0050e5 !important; color: #ffffff !important; }
    .btn-primary span, .btn-primary .material-symbols-outlined { color: #ffffff !important; }
    .btn-primary:hover:not(:disabled) { background: #0040b8 !important; color: #ffffff !important; }
    .btn-primary:hover:not(:disabled) span, .btn-primary:hover:not(:disabled) .material-symbols-outlined { color: #ffffff !important; }
    .btn-primary:disabled { opacity: 0.65; cursor: not-allowed; color: #ffffff !important; }
    .btn-primary:disabled span, .btn-primary:disabled .material-symbols-outlined { color: #ffffff !important; }

    /* Email Management & Change Email Card */
    .email-management-group { display: flex; flex-direction: column; gap: 8px; }
    .email-label-row { display: flex; justify-content: space-between; align-items: center; }
    .status-badge-chip { font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 9999px; display: inline-flex; align-items: center; gap: 4px; }
    .status-badge-chip .material-symbols-outlined { font-size: 13px; }
    .status-badge-chip.verified { background: #ecfdf5; color: #059669; border: 1px solid #a7f3d0; }
    .status-badge-chip.unverified { background: #fffbeb; color: #b45309; border: 1px solid #fde68a; }

    .email-display-card { display: flex; justify-content: space-between; align-items: center; padding: 6px 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; min-height: 42px; box-sizing: border-box; }
    .email-info { display: flex; align-items: center; gap: 8px; overflow: hidden; }
    .email-icon { font-size: 18px; color: #64748b; }
    .email-text { font-size: 13px; font-weight: 600; color: #1e293b; text-overflow: ellipsis; overflow: hidden; white-space: nowrap; }
    .email-actions { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
    .btn-email-action { background: #ffffff; border: 1px solid #cbd5e1; border-radius: 6px; padding: 5px 10px; font-size: 11.5px; font-weight: 600; color: #0050e5; display: inline-flex; align-items: center; gap: 4px; cursor: pointer; transition: all 0.15s ease; }
    .btn-email-action .material-symbols-outlined { font-size: 14px; }
    .btn-email-action:hover { background: #eff6ff; border-color: #93c5fd; }
    .btn-email-action.resend { color: #059669; border-color: #a7f3d0; background: #ecfdf5; }
    .btn-email-action.resend:hover { background: #d1fae5; border-color: #6ee7b7; }
    .btn-email-action:disabled { opacity: 0.6; cursor: not-allowed; }

    .change-email-card { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
    .change-email-header { display: flex; justify-content: space-between; align-items: center; }
    .change-email-title { display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: #0050e5; }
    .change-email-title .material-symbols-outlined { font-size: 16px; }
    .btn-close-change { background: none; border: none; cursor: pointer; color: #94a3b8; display: inline-flex; padding: 2px; border-radius: 4px; }
    .btn-close-change:hover { color: #475569; background: #e2e8f0; }
    .change-email-hint { margin: 0; font-size: 11px; color: #64748b; line-height: 1.4; }

    .change-input-group { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
    .input-with-validation { position: relative; flex: 1 1 200px; display: flex; align-items: center; }
    .input-with-validation input { width: 100%; height: 38px; border: 1px solid #cbd5e1; border-radius: 6px; padding: 0 32px 0 10px; font-size: 13px; color: #0f172a; background: #ffffff; outline: none; }
    .input-with-validation input:focus { border-color: #0050e5; box-shadow: 0 0 0 2px rgba(0, 80, 229, 0.1); }
    .input-with-validation input.is-invalid { border-color: #ef4444; }
    .input-with-validation input.is-valid { border-color: #10b981; }
    .validation-icon { position: absolute; right: 8px; font-size: 18px; pointer-events: none; }
    .validation-icon.valid { color: #10b981; }
    .validation-icon.invalid { color: #ef4444; }
    .validation-spinner { position: absolute; right: 8px; font-size: 18px; color: #0050e5; pointer-events: none; }
    .spinning { animation: spin 1s linear infinite; }
    @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

    .change-email-actions { display: flex; gap: 6px; align-items: center; }
    .btn-sm { height: 36px; padding: 0 12px; font-size: 12px; }
    .validation-msg { font-size: 11px; display: flex; align-items: center; gap: 4px; margin-top: -4px; }
    .validation-msg.error { color: #dc2626; }
    .validation-msg.error .material-symbols-outlined { font-size: 14px; }
    .validation-msg.success { color: #059669; }
    .validation-msg.success .material-symbols-outlined { font-size: 14px; }

    .multi-group-hint { font-size: 11px; font-weight: 500; color: #64748b; margin-left: 6px; }
    .multi-group-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
    .group-chip-btn {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 7px 11px; border-radius: 9px;
      border: 1px solid #cbd5e1; background: #ffffff; color: #334155;
      font-size: 12.5px; font-weight: 600; cursor: pointer;
      transition: all 0.15s ease;
    }
    .group-chip-btn:hover { border-color: #0050e5; background: #f8fafc; }
    .group-chip-btn.selected {
      border-color: #0050e5; background: rgba(0, 80, 229, 0.08); color: #0050e5;
    }
    .group-chip-btn .chip-check { font-size: 17px; }
    .group-chip-btn .chip-role {
      font-size: 10.5px; font-weight: 700; padding: 2px 6px; border-radius: 6px;
      background: #f1f5f9; color: #475569;
    }
    .group-chip-btn.selected .chip-role {
      background: rgba(0, 80, 229, 0.14); color: #0050e5;
    }
    .multi-group-caption { font-size: 11px; color: #64748b; margin-top: 6px; }
  `]
})
export class UserEditComponent implements OnInit, OnDestroy {
  userId = '';
  isLoading = false;
  isSaving = false;
  categories: any[] = [];

  // Change Email Card State & Live Validation
  isChangingEmail = false;
  newEmail = '';
  isCheckingEmail = false;
  emailCheckError = '';
  emailCheckValid = false;
  isSavingEmail = false;
  isResendingInvite = false;
  private emailDebounceTimer: any = null;

  get canApplyEmailChange(): boolean {
    return this.emailCheckValid && !this.isCheckingEmail && !!this.newEmail && this.newEmail.toLowerCase() !== (this.model.email || '').toLowerCase();
  }

  userSettings: any = {
    enableTitle: true,
    preFilledTitles: 'Mr., Mrs., Ms., Dr., Prof., Engr., Chief, Rev., Pastor',
    enableSuffix: false
  };
  titleOptions: string[] = ['Mr.', 'Mrs.', 'Ms.', 'Dr.', 'Prof.', 'Engr.', 'Chief', 'Rev.', 'Pastor'];

  model: any = {
    firstName: '',
    lastName: '',
    title: '',
    suffix: '',
    gender: 0,
    email: '',
    emailConfirmed: false,
    phoneNumber: '',
    designation: '',
    role: 'Member',
    userGroupId: null,
    bcpUserCategoryId: null,
    memberId: ''
  };

  userGroups: any[] = [];
  selectedUserGroupIds: string[] = [];

  get headerButtons(): PageHeaderButton[] {
    return [
      {
        text: this.translationService.translate('user_details.view_details', 'View Details'),
        icon: 'visibility',
        isPrimary: false,
        routerLink: `/users/console/details/${this.userId}`
      },
      {
        text: this.translationService.translate('user_details.btn_back', 'Back to List'),
        icon: 'arrow_back',
        isPrimary: false,
        routerLink: '/users/console/list'
      }
    ];
  }

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private api: ApiService,
    private toast: ToastService,
    private translationService: TranslationService
  ) {}

  ngOnInit(): void {
    this.userId = this.route.snapshot.paramMap.get('id') || '';
    if (!this.userId) {
      this.router.navigate(['/users/console/list']);
      return;
    }

    this.loadUserSettings();
    this.loadCategories();
    this.loadUserGroups();
    this.loadUserData();
  }

  loadUserGroups(): void {
    this.api.get<any>('v1/user-groups').subscribe({
      next: (res) => {
        this.userGroups = res?.data || [];
      },
      error: () => {}
    });

    if (this.userId) {
      this.api.get<any>(`v1/user-groups/user/${this.userId}`).subscribe({
        next: (res) => {
          const ids: string[] = res?.data?.groupIds || [];
          if (ids.length > 0) {
            this.selectedUserGroupIds = [...ids];
            this.syncPrimaryUserGroupFromSelection();
          }
        },
        error: () => {}
      });
    }
  }

  isGroupSelected(groupId: string): boolean {
    return this.selectedUserGroupIds.includes(groupId);
  }

  toggleUserGroup(groupId: string): void {
    if (this.selectedUserGroupIds.includes(groupId)) {
      this.selectedUserGroupIds = this.selectedUserGroupIds.filter(id => id !== groupId);
    } else {
      this.selectedUserGroupIds = [...this.selectedUserGroupIds, groupId];
    }
    this.syncPrimaryUserGroupFromSelection();
  }

  private syncPrimaryUserGroupFromSelection(): void {
    const selectedObjects = this.userGroups.filter(g => this.selectedUserGroupIds.includes(g.id));
    const primary = selectedObjects.find(g => !g.isDefault) || selectedObjects[0] || null;
    this.model.userGroupId = primary ? primary.id : null;
    if (primary) {
      this.model.role = primary.baseRole || 'Member';
    }
  }

  onUserGroupChange(): void {
    const selected = this.userGroups.find(g => g.id === this.model.userGroupId);
    if (selected) {
      this.model.role = selected.baseRole || 'Member';
    }
  }

  loadUserSettings(): void {
    this.api.get<any>('UsersApi/settings').subscribe({
      next: (res) => {
        if (res.data) {
          this.userSettings.enableTitle = res.data.enableTitle ?? true;
          this.userSettings.enableSuffix = res.data.enableSuffix ?? false;
          if (res.data.preFilledTitles) {
            const raw = res.data.preFilledTitles;
            if (Array.isArray(raw)) {
              this.titleOptions = raw;
            } else if (typeof raw === 'string') {
              this.titleOptions = raw.split(',').map((s: string) => s.trim()).filter((s: string) => s.length > 0);
            }
          }
        }
      },
      error: () => {}
    });
  }

  loadCategories(): void {
    this.api.get<any>('UsersApi/categories').subscribe({
      next: (res) => {
        this.categories = res.data || [];
      },
      error: () => {}
    });
  }

  ngOnDestroy(): void {
    if (this.emailDebounceTimer) {
      clearTimeout(this.emailDebounceTimer);
    }
  }

  loadUserData(): void {
    this.isLoading = true;
    this.api.get<any>(`UsersApi/${this.userId}`).subscribe({
      next: (res) => {
        this.isLoading = false;
        const u = res.data;
        if (u) {
          this.model = {
            firstName: u.firstName,
            lastName: u.lastName,
            title: u.title,
            suffix: u.suffix || '',
            fullName: u.fullName,
            gender: u.gender === 'Female' || u.gender === 1 ? 1 : 0,
            email: u.email,
            emailConfirmed: !!u.emailConfirmed,
            phoneNumber: u.phoneNumber,
            designation: u.designation,
            role: u.roles && u.roles.length > 0 ? u.roles[0] : 'Member',
            userGroupId: u.bcpUserGroupId || null,
            bcpUserCategoryId: u.bcpUserCategoryId,
            memberId: u.memberId
          };
          if (u.bcpUserGroupId && this.selectedUserGroupIds.length === 0) {
            this.selectedUserGroupIds = [u.bcpUserGroupId];
          }
        }
      },
      error: () => {
        this.isLoading = false;
        this.toast.error('Failed to load member profile.');
        this.router.navigate(['/users/console/list']);
      }
    });
  }

  startChangingEmail(): void {
    this.isChangingEmail = true;
    this.newEmail = '';
    this.emailCheckError = '';
    this.emailCheckValid = false;
  }

  cancelChangingEmail(): void {
    this.isChangingEmail = false;
    this.newEmail = '';
    this.emailCheckError = '';
    this.emailCheckValid = false;
    if (this.emailDebounceTimer) {
      clearTimeout(this.emailDebounceTimer);
    }
  }

  onNewEmailInput(): void {
    if (this.emailDebounceTimer) {
      clearTimeout(this.emailDebounceTimer);
    }
    this.emailCheckError = '';
    this.emailCheckValid = false;

    const trimmed = (this.newEmail || '').trim();
    if (!trimmed) {
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(trimmed)) {
      this.emailCheckError = this.translationService.translate('user_edit.err_invalid_email', 'Please enter a valid email address.');
      return;
    }

    if (trimmed.toLowerCase() === (this.model.email || '').toLowerCase()) {
      this.emailCheckError = this.translationService.translate('user_edit.err_same_email', 'This is already the member’s current email address.');
      return;
    }

    this.isCheckingEmail = true;
    this.emailDebounceTimer = setTimeout(() => {
      this.checkEmailAvailability(trimmed);
    }, 350);
  }

  checkEmailAvailability(email: string): void {
    this.api.get<any>(`UsersApi/check-email?email=${encodeURIComponent(email)}&excludeUserId=${this.userId}`).subscribe({
      next: (res) => {
        this.isCheckingEmail = false;
        if (res?.data?.isAvailable) {
          this.emailCheckValid = true;
          this.emailCheckError = '';
        } else {
          this.emailCheckValid = false;
          this.emailCheckError = res?.data?.message || this.translationService.translate('user_edit.err_email_taken', 'This email address is already in use by another account.');
        }
      },
      error: (err) => {
        this.isCheckingEmail = false;
        this.emailCheckValid = false;
        this.emailCheckError = err?.error?.message || this.translationService.translate('user_edit.err_check_failed', 'Could not verify email availability. Please try again.');
      }
    });
  }

  applyEmailChange(): void {
    if (!this.canApplyEmailChange) return;

    this.isSavingEmail = true;
    const updatePayload = {
      ...this.model,
      email: this.newEmail.trim()
    };

    this.api.put<any>(`UsersApi/${this.userId}`, updatePayload).subscribe({
      next: (res) => {
        this.isSavingEmail = false;
        this.model.email = this.newEmail.trim();
        this.model.emailConfirmed = false;
        this.isChangingEmail = false;
        this.toast.success(res?.message || 'Email updated successfully! Notification dispatched to the new address.');
      },
      error: (err) => {
        this.isSavingEmail = false;
        this.toast.error(err?.error?.message || 'Failed to update email address.');
      }
    });
  }

  resendInvite(): void {
    if (this.isResendingInvite || !this.userId) return;

    this.isResendingInvite = true;
    this.api.post<any>(`UsersApi/${this.userId}/resend-invite`, {}).subscribe({
      next: (res) => {
        this.isResendingInvite = false;
        this.toast.success(res?.message || 'Invitation email resent successfully!');
      },
      error: (err) => {
        this.isResendingInvite = false;
        this.toast.error(err?.error?.message || 'Failed to resend invitation email.');
      }
    });
  }

  saveUser(): void {
    if (!this.model.firstName || !this.model.lastName) {
      this.toast.warning('First name and last name are required.');
      return;
    }

    this.isSaving = true;
    this.api.put<any>(`UsersApi/${this.userId}`, this.model).subscribe({
      next: () => {
        // Persist multi-group memberships & recalculate merged effective permissions
        this.api.put<any>(`v1/user-groups/user/${this.userId}`, { groupIds: this.selectedUserGroupIds }).subscribe({
          next: () => {
            this.isSaving = false;
            this.toast.success('Member profile and user groups updated successfully!');
            this.router.navigate(['/users/console/details', this.userId]);
          },
          error: () => {
            this.isSaving = false;
            this.toast.success('Member profile updated successfully!');
            this.router.navigate(['/users/console/details', this.userId]);
          }
        });
      },
      error: (err) => {
        this.isSaving = false;
        this.toast.error(err?.error?.message || 'Failed to update member.');
      }
    });
  }
}
