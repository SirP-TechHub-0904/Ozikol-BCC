import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { PageHeaderComponent, PageHeaderButton } from '../../../shared/components/page-header/page-header.component';

@Component({
  selector: 'app-store-coupons',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, PageHeaderComponent],
  template: `
    <div class="coupons-page">
      <app-page-header
        eyebrow="STORE"
        icon="confirmation_number"
        title="Coupons &amp; Discounts"
        subtitle="Create order item coupons, delivery fee waivers, and overall order discounts — and track every redemption."
        [buttons]="headerButtons"
      ></app-page-header>

      <!-- KPI Summary Strip -->
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-icon blue"><span class="material-symbols-outlined">confirmation_number</span></div>
          <div>
            <div class="kpi-val">{{ summary.activeCount }}</div>
            <div class="kpi-lbl">Active Coupons</div>
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-icon emerald"><span class="material-symbols-outlined">redeem</span></div>
          <div>
            <div class="kpi-val">{{ summary.totalRedemptions }}</div>
            <div class="kpi-lbl">Total Redemptions</div>
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-icon indigo"><span class="material-symbols-outlined">savings</span></div>
          <div>
            <div class="kpi-val">{{ currencySymbol }}{{ summary.totalDiscountGranted | number:'1.2-2' }}</div>
            <div class="kpi-lbl">Total Savings Granted</div>
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-icon amber"><span class="material-symbols-outlined">event_busy</span></div>
          <div>
            <div class="kpi-val">{{ summary.exhaustedOrExpiredCount }}</div>
            <div class="kpi-lbl">Expired / Exhausted</div>
          </div>
        </div>
      </div>

      <!-- Main Tabs: Coupons vs Consumption History -->
      <div class="tabs-bar">
        <button type="button" class="tab-pill" [class.active]="activeTab === 'coupons'" (click)="activeTab = 'coupons'">
          <span class="material-symbols-outlined">local_offer</span>
          <span>Coupons</span>
          <span class="tab-count">{{ coupons.length }}</span>
        </button>
        <button type="button" class="tab-pill" [class.active]="activeTab === 'redemptions'" (click)="openRedemptionsTab(null)">
          <span class="material-symbols-outlined">receipt_long</span>
          <span>Consumption History</span>
          <span class="tab-count">{{ redemptions.length }}</span>
        </button>
      </div>

      <!-- TAB 1: COUPONS LIST -->
      <ng-container *ngIf="activeTab === 'coupons'">
        <div class="toolbar-card">
          <div class="search-box">
            <span class="material-symbols-outlined search-icon">search</span>
            <input
              type="text"
              [(ngModel)]="searchQuery"
              (ngModelChange)="page = 1"
              placeholder="Search by code, title, or description..."
              class="search-input"
            />
            <button *ngIf="searchQuery" type="button" class="clear-btn" (click)="searchQuery=''; page=1">✕</button>
          </div>
          <div class="toolbar-actions">
            <select [(ngModel)]="scopeFilter" (change)="page = 1" class="select-filter">
              <option value="all">All Coupon Types</option>
              <option value="OrderItems">Order Items Coupon</option>
              <option value="DeliveryFee">Delivery Coupon</option>
              <option value="OverallOrder">Overall Order Discount</option>
            </select>
            <select [(ngModel)]="statusFilter" (change)="page = 1" class="select-filter">
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="inactive">Paused</option>
              <option value="expired">Expired / Exhausted</option>
            </select>
            <button type="button" class="btn btn-outline btn-sm" (click)="resetCouponFilters()">
              <span class="material-symbols-outlined">restart_alt</span>
              <span>Reset</span>
            </button>
          </div>
        </div>

        <div class="table-container">
          <div *ngIf="isLoading" class="loading-state">
            <div class="spinner"></div>
            <span>Loading coupons...</span>
          </div>

          <div class="table-scroll-wrap" *ngIf="!isLoading">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width: 56px; text-align: center;">S/N</th>
                  <th>Coupon Code</th>
                  <th>Scope / Applies To</th>
                  <th>Discount Value</th>
                  <th style="text-align: center;">Consumption</th>
                  <th style="text-align: right;">Savings Granted</th>
                  <th style="text-align: center;">Status</th>
                  <th style="text-align: right; width: 170px;">Actions</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let c of pagedCoupons; let i = index">
                  <td class="sn-cell">{{ (page - 1) * pageSize + i + 1 }}</td>
                  <td>
                    <div class="code-row">
                      <code class="coupon-code-pill">{{ c.code }}</code>
                      <button type="button" class="copy-mini" (click)="copyCode(c.code)" title="Copy code">
                        <span class="material-symbols-outlined">content_copy</span>
                      </button>
                    </div>
                    <div class="coupon-title">{{ c.title }}</div>
                    <div class="coupon-meta" *ngIf="c.minimumOrderAmount || c.expiresAtUtc">
                      <span *ngIf="c.minimumOrderAmount">Min spend: {{ currencySymbol }}{{ c.minimumOrderAmount | number:'1.2-2' }}</span>
                      <span *ngIf="c.minimumOrderAmount && c.expiresAtUtc"> · </span>
                      <span *ngIf="c.expiresAtUtc">Expires: {{ c.expiresAtUtc | date:'mediumDate' }}</span>
                    </div>
                  </td>
                  <td>
                    <span class="scope-badge" [ngClass]="'scope-' + c.couponScope">
                      <span class="material-symbols-outlined">{{ getScopeIcon(c.couponScope) }}</span>
                      <span>{{ getScopeLabel(c.couponScope) }}</span>
                    </span>
                  </td>
                  <td>
                    <div class="discount-main">{{ formatDiscount(c) }}</div>
                    <div class="coupon-meta" *ngIf="c.maxDiscountCap">Max cap: {{ currencySymbol }}{{ c.maxDiscountCap | number:'1.2-2' }}</div>
                  </td>
                  <td style="text-align: center;">
                    <div class="usage-text">
                      <strong>{{ c.usedCount }}</strong> / {{ c.maxTotalUses ? c.maxTotalUses : 'Unlimited' }}
                    </div>
                    <div class="coupon-meta" *ngIf="c.maxUsesPerCustomer">{{ c.maxUsesPerCustomer }}x per customer</div>
                  </td>
                  <td style="text-align: right;">
                    <strong class="savings-val">{{ currencySymbol }}{{ c.totalDiscountGranted | number:'1.2-2' }}</strong>
                  </td>
                  <td style="text-align: center;">
                    <span class="status-pill" [ngClass]="getCouponStatusClass(c)">
                      <span class="status-dot"></span>
                      <span>{{ getCouponStatusLabel(c) }}</span>
                    </span>
                  </td>
                  <td style="text-align: right;">
                    <div class="actions-group">
                      <button type="button" class="btn-action" (click)="openRedemptionsTab(c)" title="View Consumption History">
                        <span class="material-symbols-outlined">history</span>
                      </button>
                      <button type="button" class="btn-action" (click)="toggleCoupon(c)" [title]="c.isActive ? 'Pause Coupon' : 'Activate Coupon'">
                        <span class="material-symbols-outlined">{{ c.isActive ? 'pause_circle' : 'play_circle' }}</span>
                      </button>
                      <button type="button" class="btn-action btn-edit" (click)="openEditModal(c)" title="Edit Coupon">
                        <span class="material-symbols-outlined">edit</span>
                      </button>
                      <button type="button" class="btn-action btn-delete" (click)="deleteCoupon(c)" title="Delete / Deactivate">
                        <span class="material-symbols-outlined">delete</span>
                      </button>
                    </div>
                  </td>
                </tr>

                <tr *ngIf="filteredCoupons.length === 0">
                  <td colspan="8" class="empty-state">
                    <span class="material-symbols-outlined empty-icon">confirmation_number</span>
                    <h3>No coupons found</h3>
                    <p>Create your first Order Items, Delivery, or Overall Order discount coupon to reward customers at checkout.</p>
                    <button type="button" class="btn btn-primary btn-sm" style="margin-top:12px;" (click)="openCreateModal()">
                      <span class="material-symbols-outlined">add</span>
                      <span>Create Coupon</span>
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div *ngIf="!isLoading && filteredCoupons.length > 0" class="pagination-bar">
            <div class="page-size-control">
              <span>Show</span>
              <select [(ngModel)]="pageSize" (change)="page = 1" class="page-size-select">
                <option *ngFor="let opt of pageSizeOptions" [ngValue]="opt">{{ opt }}</option>
              </select>
              <span>entries per page</span>
              <span class="page-range-sep">·</span>
              <span class="page-range-text">Showing {{ (page - 1) * pageSize + 1 }}–{{ Math.min(page * pageSize, filteredCoupons.length) }} of {{ filteredCoupons.length }}</span>
            </div>
            <div class="page-nav">
              <button type="button" class="page-btn" [disabled]="page <= 1" (click)="page = page - 1">
                <span class="material-symbols-outlined">chevron_left</span>
              </button>
              <button *ngFor="let p of couponPageNumbers" type="button" class="page-btn" [class.active]="p === page" (click)="page = p">{{ p }}</button>
              <button type="button" class="page-btn" [disabled]="page >= totalCouponPages" (click)="page = page + 1">
                <span class="material-symbols-outlined">chevron_right</span>
              </button>
            </div>
          </div>
        </div>
      </ng-container>

      <!-- TAB 2: CONSUMPTION / REDEMPTION HISTORY -->
      <ng-container *ngIf="activeTab === 'redemptions'">
        <div class="toolbar-card">
          <div class="search-box">
            <span class="material-symbols-outlined search-icon">search</span>
            <input
              type="text"
              [(ngModel)]="redemptionSearch"
              (ngModelChange)="redPage = 1"
              placeholder="Search by code, order #, customer name or email..."
              class="search-input"
            />
            <button *ngIf="redemptionSearch" type="button" class="clear-btn" (click)="redemptionSearch=''; redPage=1">✕</button>
          </div>
          <div class="toolbar-actions">
            <span class="filter-chip" *ngIf="selectedCouponForHistory">
              Showing: <strong>{{ selectedCouponForHistory.code }}</strong>
              <button type="button" (click)="openRedemptionsTab(null)">✕</button>
            </span>
            <button type="button" class="btn btn-outline btn-sm" (click)="loadRedemptions()">
              <span class="material-symbols-outlined">refresh</span>
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div class="table-container">
          <div *ngIf="isLoadingRedemptions" class="loading-state">
            <div class="spinner"></div>
            <span>Loading consumption history...</span>
          </div>

          <div class="table-scroll-wrap" *ngIf="!isLoadingRedemptions">
            <table class="data-table">
              <thead>
                <tr>
                  <th style="width: 56px; text-align: center;">S/N</th>
                  <th>Coupon Code</th>
                  <th>Scope</th>
                  <th>Order Reference</th>
                  <th>Customer</th>
                  <th style="text-align: right;">Order Subtotal</th>
                  <th style="text-align: right;">Discount Consumed</th>
                  <th style="text-align: right;">Redeemed At</th>
                </tr>
              </thead>
              <tbody>
                <tr *ngFor="let r of pagedRedemptions; let i = index">
                  <td class="sn-cell">{{ (redPage - 1) * redPageSize + i + 1 }}</td>
                  <td><code class="coupon-code-pill">{{ r.couponCode }}</code></td>
                  <td>
                    <span class="scope-badge" [ngClass]="'scope-' + r.couponScope">
                      <span class="material-symbols-outlined">{{ getScopeIcon(r.couponScope) }}</span>
                      <span>{{ getScopeLabel(r.couponScope) }}</span>
                    </span>
                  </td>
                  <td>
                    <a *ngIf="r.bcpProductOrderId" [routerLink]="['/store/console/orders/details', r.bcpProductOrderId]" class="order-link">{{ r.orderNumber }}</a>
                    <span *ngIf="!r.bcpProductOrderId">{{ r.orderNumber }}</span>
                  </td>
                  <td>
                    <div class="coupon-title">{{ r.customerName }}</div>
                    <div class="coupon-meta">{{ r.customerEmail }}</div>
                  </td>
                  <td style="text-align: right;">{{ currencySymbol }}{{ r.orderSubtotal | number:'1.2-2' }}</td>
                  <td style="text-align: right;"><strong class="discount-applied">-{{ currencySymbol }}{{ r.discountApplied | number:'1.2-2' }}</strong></td>
                  <td style="text-align: right;" class="coupon-meta">{{ r.redeemedAtUtc | date:'medium' }}</td>
                </tr>

                <tr *ngIf="filteredRedemptions.length === 0">
                  <td colspan="8" class="empty-state">
                    <span class="material-symbols-outlined empty-icon">receipt_long</span>
                    <h3>No coupon redemptions yet</h3>
                    <p>When customers apply a coupon at checkout and place an order, every consumption appears here automatically.</p>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <div *ngIf="!isLoadingRedemptions && filteredRedemptions.length > 0" class="pagination-bar">
            <div class="page-size-control">
              <span>Show</span>
              <select [(ngModel)]="redPageSize" (change)="redPage = 1" class="page-size-select">
                <option *ngFor="let opt of pageSizeOptions" [ngValue]="opt">{{ opt }}</option>
              </select>
              <span>entries per page</span>
              <span class="page-range-sep">·</span>
              <span class="page-range-text">Showing {{ (redPage - 1) * redPageSize + 1 }}–{{ Math.min(redPage * redPageSize, filteredRedemptions.length) }} of {{ filteredRedemptions.length }}</span>
            </div>
            <div class="page-nav">
              <button type="button" class="page-btn" [disabled]="redPage <= 1" (click)="redPage = redPage - 1">
                <span class="material-symbols-outlined">chevron_left</span>
              </button>
              <button *ngFor="let p of redemptionPageNumbers" type="button" class="page-btn" [class.active]="p === redPage" (click)="redPage = p">{{ p }}</button>
              <button type="button" class="page-btn" [disabled]="redPage >= totalRedemptionPages" (click)="redPage = redPage + 1">
                <span class="material-symbols-outlined">chevron_right</span>
              </button>
            </div>
          </div>
        </div>
      </ng-container>

      <!-- CREATE / EDIT COUPON MODAL -->
      <div class="modal-backdrop" *ngIf="showModal" (click)="!isSaving && closeModal()">
        <div class="coupon-modal" (click)="$event.stopPropagation()">
          <div class="modal-head">
            <div class="modal-title-wrap">
              <span class="material-symbols-outlined">confirmation_number</span>
              <div>
                <h3>{{ editingId ? 'Edit Coupon' : 'Create Store Coupon' }}</h3>
                <p>Configure discount scope, value, spend threshold, and redemption limits.</p>
              </div>
            </div>
            <button type="button" class="modal-close" [disabled]="isSaving" (click)="closeModal()">✕</button>
          </div>

          <form (ngSubmit)="saveCoupon()" class="modal-body">
            <!-- Step 1: Coupon Scope Selector -->
            <div class="form-group">
              <label class="form-label">Coupon Type (What It Discounts) *</label>
              <div class="scope-picker">
                <button type="button" class="scope-card" [class.active]="form.couponScope === 'OrderItems'" (click)="setScope('OrderItems')">
                  <span class="material-symbols-outlined">shopping_bag</span>
                  <strong>Order Items Coupon</strong>
                  <small>Discounts the products subtotal only</small>
                </button>
                <button type="button" class="scope-card" [class.active]="form.couponScope === 'DeliveryFee'" (click)="setScope('DeliveryFee')">
                  <span class="material-symbols-outlined">local_shipping</span>
                  <strong>Delivery Coupon</strong>
                  <small>Free delivery or % / amount off delivery fee</small>
                </button>
                <button type="button" class="scope-card" [class.active]="form.couponScope === 'OverallOrder'" (click)="setScope('OverallOrder')">
                  <span class="material-symbols-outlined">receipt_long</span>
                  <strong>Overall Order Discount</strong>
                  <small>Discounts the entire order total + delivery</small>
                </button>
              </div>
            </div>

            <!-- Code & Title -->
            <div class="row-2">
              <div class="form-group">
                <label class="form-label">Coupon Code *</label>
                <div class="code-input-row">
                  <input
                    type="text"
                    [(ngModel)]="form.code"
                    name="code"
                    required
                    placeholder="e.g. SAVE15 or FREEDEL"
                    class="form-control code-input"
                  />
                  <button type="button" class="btn-gen" (click)="generateRandomCode()">Generate</button>
                </div>
              </div>
              <div class="form-group">
                <label class="form-label">Promotion Title *</label>
                <input
                  type="text"
                  [(ngModel)]="form.title"
                  name="title"
                  required
                  placeholder="e.g. Weekend 15% Off Order"
                  class="form-control"
                />
              </div>
            </div>

            <!-- Discount Calculation -->
            <div class="row-3">
              <div class="form-group">
                <label class="form-label">Discount Method *</label>
                <select [(ngModel)]="form.discountType" name="discountType" class="form-control">
                  <option value="Percentage">Percentage (%)</option>
                  <option value="FixedAmount">Fixed Amount ({{ currencySymbol || 'Flat' }})</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">
                  {{ form.discountType === 'Percentage' ? 'Percentage Off (%)' : ('Amount Off (' + currencySymbol + ')') }} *
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  [max]="form.discountType === 'Percentage' ? 100 : null"
                  [(ngModel)]="form.discountValue"
                  name="discountValue"
                  required
                  class="form-control"
                />
              </div>
              <div class="form-group" *ngIf="form.discountType === 'Percentage'">
                <label class="form-label">Max Discount Cap ({{ currencySymbol }})</label>
                <input type="number" step="0.01" min="0" [(ngModel)]="form.maxDiscountCap" name="maxDiscountCap" placeholder="Optional cap" class="form-control" />
              </div>
              <div class="form-group" *ngIf="form.discountType === 'FixedAmount'">
                <label class="form-label">Min Order Spend ({{ currencySymbol }})</label>
                <input type="number" step="0.01" min="0" [(ngModel)]="form.minimumOrderAmount" name="minimumOrderAmount" placeholder="Optional min" class="form-control" />
              </div>
            </div>

            <!-- Quick Free Delivery Shortcut -->
            <div class="shortcut-row" *ngIf="form.couponScope === 'DeliveryFee'">
              <button type="button" class="btn-shortcut" (click)="applyFreeDeliveryPreset()">
                <span class="material-symbols-outlined">bolt</span>
                <span>Set to 100% Free Delivery</span>
              </button>
            </div>

            <!-- Threshold & Usage Caps -->
            <div class="row-3">
              <div class="form-group" *ngIf="form.discountType === 'Percentage'">
                <label class="form-label">Min Order Spend ({{ currencySymbol }})</label>
                <input type="number" step="0.01" min="0" [(ngModel)]="form.minimumOrderAmount" name="minimumOrderAmount2" placeholder="No minimum" class="form-control" />
              </div>
              <div class="form-group">
                <label class="form-label">Max Total Redemptions</label>
                <input type="number" min="1" [(ngModel)]="form.maxTotalUses" name="maxTotalUses" placeholder="Unlimited" class="form-control" />
              </div>
              <div class="form-group">
                <label class="form-label">Max Uses Per Customer</label>
                <input type="number" min="1" [(ngModel)]="form.maxUsesPerCustomer" name="maxUsesPerCustomer" placeholder="Unlimited" class="form-control" />
              </div>
            </div>

            <!-- Validity Window -->
            <div class="row-2">
              <div class="form-group">
                <label class="form-label">Valid From (Optional)</label>
                <input type="datetime-local" [(ngModel)]="form.startsAtLocal" name="startsAtLocal" class="form-control" />
              </div>
              <div class="form-group">
                <label class="form-label">Expires At (Optional)</label>
                <input type="datetime-local" [(ngModel)]="form.expiresAtLocal" name="expiresAtLocal" class="form-control" />
              </div>
            </div>

            <div class="form-group">
              <label class="form-label">Description / Terms (Optional)</label>
              <input type="text" [(ngModel)]="form.description" name="description" placeholder="e.g. Valid on delivery orders over £20" class="form-control" />
            </div>

            <label class="active-checkbox">
              <input type="checkbox" [(ngModel)]="form.isActive" name="isActive" />
              <span>Coupon is active and redeemable at checkout</span>
            </label>

            <div class="modal-foot">
              <button type="button" class="btn btn-outline" [disabled]="isSaving" (click)="closeModal()">Cancel</button>
              <button type="submit" class="btn btn-primary" [disabled]="isSaving">
                <span class="material-symbols-outlined">save</span>
                <span>{{ isSaving ? 'Saving...' : (editingId ? 'Save Changes' : 'Create Coupon') }}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .coupons-page { display: flex; flex-direction: column; gap: 20px; width: 100%; }

    .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 14px; }
    .kpi-card { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px 18px; display: flex; align-items: center; gap: 14px; }
    .kpi-icon { width: 44px; height: 44px; border-radius: 10px; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
    .kpi-icon.blue { background: rgba(0,80,229,0.09); color: #0050e5; }
    .kpi-icon.emerald { background: #ecfdf5; color: #059669; }
    .kpi-icon.indigo { background: #eef2ff; color: #4f46e5; }
    .kpi-icon.amber { background: #fffbeb; color: #d97706; }
    .kpi-val { font-size: 22px; font-weight: 800; color: #0f172a; line-height: 1.2; }
    .kpi-lbl { font-size: 12px; font-weight: 600; color: #64748b; margin-top: 2px; }

    .tabs-bar { display: flex; align-items: center; gap: 8px; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 6px; width: fit-content; max-width: 100%; overflow-x: auto; }
    .tab-pill { display: inline-flex; align-items: center; gap: 7px; padding: 8px 16px; border-radius: 8px; border: none; background: transparent; color: #475569; font-size: 13.5px; font-weight: 600; cursor: pointer; white-space: nowrap; transition: all 0.15s; }
    .tab-pill:hover { background: #f1f5f9; color: #0f172a; }
    .tab-pill.active { background: #0050e5; color: #ffffff; }
    .tab-pill .material-symbols-outlined { font-size: 18px; }
    .tab-count { font-size: 11px; padding: 1px 7px; border-radius: 999px; background: #f1f5f9; color: #475569; }
    .tab-pill.active .tab-count { background: rgba(255,255,255,0.22); color: #ffffff; }

    .toolbar-card { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; background: #ffffff; padding: 14px 16px; border-radius: 10px; border: 1px solid #e2e8f0; }
    .search-box { position: relative; flex: 1; min-width: 240px; max-width: 440px; display: flex; align-items: center; }
    .search-icon { position: absolute; left: 12px; color: #94a3b8; font-size: 20px; pointer-events: none; }
    .search-input { width: 100%; padding: 9px 34px 9px 38px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13.5px; outline: none; }
    .search-input:focus { border-color: #0050e5; box-shadow: 0 0 0 3px rgba(0,80,229,0.12); }
    .clear-btn { position: absolute; right: 10px; background: none; border: none; color: #94a3b8; cursor: pointer; }
    .toolbar-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .select-filter { padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; background: #ffffff; outline: none; }
    .filter-chip { display: inline-flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 999px; background: rgba(0,80,229,0.08); color: #0050e5; font-size: 12.5px; }
    .filter-chip button { border: none; background: none; color: #0050e5; cursor: pointer; font-weight: 700; }

    .table-container { background: #ffffff; border-radius: 10px; border: 1px solid #e2e8f0; overflow: hidden; }
    .table-scroll-wrap { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; }
    .data-table { width: 100%; border-collapse: collapse; text-align: left; }
    .data-table th { background: #f8fafc; padding: 12px 16px; font-size: 12px; font-weight: 600; color: #475569; text-transform: uppercase; border-bottom: 1px solid #e2e8f0; white-space: nowrap; }
    .data-table td { padding: 14px 16px; border-bottom: 1px solid #f1f5f9; font-size: 13.5px; color: #1e293b; vertical-align: middle; }
    .data-table tr:hover { background: #f8fafc; }
    .sn-cell { text-align: center; font-weight: 600; color: #64748b; font-variant-numeric: tabular-nums; }

    .code-row { display: inline-flex; align-items: center; gap: 6px; }
    .coupon-code-pill { font-family: monospace; font-size: 13px; font-weight: 800; letter-spacing: 0.6px; background: rgba(0,80,229,0.08); color: #0050e5; padding: 3px 9px; border-radius: 6px; border: 1px dashed rgba(0,80,229,0.35); }
    .copy-mini { border: none; background: none; color: #64748b; cursor: pointer; display: inline-flex; padding: 2px; }
    .copy-mini:hover { color: #0050e5; }
    .copy-mini .material-symbols-outlined { font-size: 15px; }
    .coupon-title { font-weight: 600; color: #0f172a; margin-top: 3px; }
    .coupon-meta { font-size: 11.5px; color: #64748b; margin-top: 2px; }

    .scope-badge { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; font-size: 11.5px; font-weight: 700; white-space: nowrap; }
    .scope-badge .material-symbols-outlined { font-size: 14px; }
    .scope-OrderItems { background: #e0e7ff; color: #3730a3; }
    .scope-DeliveryFee { background: #ecfdf5; color: #047857; }
    .scope-OverallOrder { background: #fef3c7; color: #b45309; }

    .discount-main { font-weight: 800; color: #0f172a; font-size: 14px; }
    .usage-text { font-size: 13px; color: #334155; }
    .savings-val { color: #0f172a; }
    .discount-applied { color: #059669; }
    .order-link { font-weight: 700; color: #0050e5; text-decoration: none; }
    .order-link:hover { text-decoration: underline; }

    .status-pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; font-size: 11.5px; font-weight: 600; }
    .status-dot { width: 6px; height: 6px; border-radius: 50%; }
    .st-active { background: #ecfdf5; color: #047857; } .st-active .status-dot { background: #10b981; }
    .st-paused { background: #f1f5f9; color: #475569; } .st-paused .status-dot { background: #94a3b8; }
    .st-expired { background: #fef2f2; color: #b91c1c; } .st-expired .status-dot { background: #ef4444; }

    .actions-group { display: flex; align-items: center; justify-content: flex-end; gap: 6px; }
    .btn-action { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 6px; color: #64748b; border: 1px solid #e2e8f0; background: #ffffff; cursor: pointer; }
    .btn-action:hover { color: #0050e5; border-color: #0050e5; background: rgba(0,80,229,0.05); }
    .btn-delete:hover { color: #ef4444; border-color: #ef4444; background: #fef2f2; }
    .btn-action .material-symbols-outlined { font-size: 18px; }

    .loading-state, .empty-state { text-align: center; padding: 48px 16px; color: #64748b; }
    .empty-icon { font-size: 48px; color: #94a3b8; margin-bottom: 8px; }
    .spinner { width: 32px; height: 32px; border: 3px solid #e2e8f0; border-top-color: #0050e5; border-radius: 50%; animation: spin 0.8s linear infinite; margin: 0 auto 12px; }
    @keyframes spin { to { transform: rotate(360deg); } }

    .pagination-bar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; padding: 14px 18px; background: #ffffff; border-top: 1px solid #e2e8f0; font-size: 13px; color: #64748b; }
    .page-size-control { display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .page-size-select { padding: 6px 10px; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; font-size: 13px; }
    .page-range-sep { color: #cbd5e1; }
    .page-range-text { font-size: 12.5px; }
    .page-nav { display: inline-flex; align-items: center; gap: 6px; }
    .page-btn { display: inline-flex; align-items: center; justify-content: center; min-width: 34px; height: 34px; padding: 0 8px; border-radius: 8px; border: 1px solid #e2e8f0; background: #fff; color: #334155; font-size: 13px; font-weight: 600; cursor: pointer; }
    .page-btn.active { background: #0050e5; border-color: #0050e5; color: #fff; }
    .page-btn:disabled { opacity: 0.45; cursor: not-allowed; }

    .modal-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,0.55); display: flex; align-items: center; justify-content: center; z-index: 2200; padding: 16px; }
    .coupon-modal { background: #ffffff; border-radius: 14px; width: 100%; max-width: 680px; max-height: 92vh; overflow-y: auto; box-shadow: 0 20px 50px rgba(15,23,42,0.25); }
    .modal-head { display: flex; justify-content: space-between; align-items: flex-start; padding: 18px 22px; border-bottom: 1px solid #e2e8f0; }
    .modal-title-wrap { display: flex; align-items: flex-start; gap: 10px; }
    .modal-title-wrap .material-symbols-outlined { color: #0050e5; font-size: 26px; margin-top: 2px; }
    .modal-title-wrap h3 { margin: 0 0 3px; font-size: 17px; font-weight: 700; color: #0f172a; }
    .modal-title-wrap p { margin: 0; font-size: 12.5px; color: #64748b; }
    .modal-close { background: none; border: none; font-size: 18px; color: #64748b; cursor: pointer; }
    .modal-body { padding: 18px 22px; display: flex; flex-direction: column; gap: 14px; }
    .form-group { display: flex; flex-direction: column; gap: 5px; }
    .form-label { font-size: 12.5px; font-weight: 700; color: #1e293b; }
    .form-control { padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13.5px; outline: none; background: #fff; }
    .form-control:focus { border-color: #0050e5; box-shadow: 0 0 0 3px rgba(0,80,229,0.12); }
    .code-input-row { display: flex; gap: 8px; }
    .code-input { flex: 1; font-family: monospace; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; }
    .btn-gen { padding: 0 12px; border: 1px solid #cbd5e1; border-radius: 8px; background: #f8fafc; color: #0050e5; font-size: 12.5px; font-weight: 700; cursor: pointer; }
    .btn-gen:hover { border-color: #0050e5; background: rgba(0,80,229,0.06); }
    .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .row-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
    @media (max-width: 640px) { .row-2, .row-3, .scope-picker { grid-template-columns: 1fr !important; } }

    .scope-picker { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
    .scope-card {
      text-align: left; padding: 12px; border-radius: 10px; border: 2px solid #e2e8f0; background: #f8fafc;
      display: flex; flex-direction: column; gap: 4px; cursor: pointer; transition: all 0.15s;
    }
    .scope-card:hover { border-color: #94a3b8; }
    .scope-card.active { border-color: #0050e5; background: rgba(0,80,229,0.06); }
    .scope-card .material-symbols-outlined { color: #0050e5; font-size: 22px; }
    .scope-card strong { font-size: 13px; color: #0f172a; }
    .scope-card small { font-size: 11.5px; color: #64748b; line-height: 1.35; }

    .shortcut-row { display: flex; }
    .btn-shortcut { display: inline-flex; align-items: center; gap: 5px; padding: 6px 12px; border-radius: 8px; border: 1px solid #bbf7d0; background: #ecfdf5; color: #047857; font-size: 12px; font-weight: 700; cursor: pointer; }
    .btn-shortcut .material-symbols-outlined { font-size: 16px; }
    .active-checkbox { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; color: #0f172a; cursor: pointer; }
    .modal-foot { display: flex; justify-content: flex-end; gap: 10px; padding-top: 12px; border-top: 1px solid #e2e8f0; }
  `]
})
export class StoreCouponsComponent implements OnInit {
  activeTab: 'coupons' | 'redemptions' = 'coupons';
  coupons: any[] = [];
  redemptions: any[] = [];
  selectedCouponForHistory: any = null;

  summary = {
    totalCoupons: 0,
    activeCount: 0,
    totalRedemptions: 0,
    totalDiscountGranted: 0,
    exhaustedOrExpiredCount: 0
  };

  currencyCode = '';
  currencySymbol = '';
  isLoading = true;
  isLoadingRedemptions = false;

  searchQuery = '';
  scopeFilter = 'all';
  statusFilter = 'all';
  page = 1;
  pageSize = 10;
  pageSizeOptions = [10, 15, 25, 50, 100];

  redemptionSearch = '';
  redPage = 1;
  redPageSize = 10;
  Math = Math;

  showModal = false;
  isSaving = false;
  editingId: string | null = null;
  form: any = this.createDefaultForm();

  headerButtons: PageHeaderButton[] = [
    {
      text: 'New Coupon',
      icon: 'add',
      isPrimary: true,
      action: () => this.openCreateModal()
    },
    {
      text: 'Store Dashboard',
      icon: 'storefront',
      routerLink: '/store/console'
    }
  ];

  constructor(private api: ApiService, private toast: ToastService) {}

  ngOnInit(): void {
    this.loadCoupons();
    this.loadRedemptions();
  }

  private createDefaultForm(): any {
    return {
      code: '',
      title: '',
      description: '',
      couponScope: 'OverallOrder',
      discountType: 'Percentage',
      discountValue: 10,
      maxDiscountCap: null,
      minimumOrderAmount: null,
      maxTotalUses: null,
      maxUsesPerCustomer: null,
      startsAtLocal: '',
      expiresAtLocal: '',
      isActive: true
    };
  }

  loadCoupons(): void {
    this.isLoading = true;
    this.api.get<any>('StoreCouponsApi').subscribe({
      next: (res) => {
        this.isLoading = false;
        this.coupons = res?.data?.items || [];
        if (res?.data?.summary) this.summary = res.data.summary;
        this.currencyCode = res?.data?.currencyCode || '';
        this.currencySymbol = res?.data?.currencySymbol || '';
      },
      error: (err) => {
        this.isLoading = false;
        this.toast.error(err?.error?.message || 'Failed to load coupons.');
      }
    });
  }

  loadRedemptions(couponId?: string | null): void {
    this.isLoadingRedemptions = true;
    let url = 'StoreCouponsApi/redemptions';
    if (couponId) url += `?couponId=${encodeURIComponent(couponId)}`;
    this.api.get<any>(url).subscribe({
      next: (res) => {
        this.isLoadingRedemptions = false;
        this.redemptions = res?.data?.items || [];
        if (!this.currencySymbol && res?.data?.currencySymbol) {
          this.currencySymbol = res.data.currencySymbol;
        }
      },
      error: () => {
        this.isLoadingRedemptions = false;
      }
    });
  }

  openRedemptionsTab(coupon: any | null): void {
    this.activeTab = 'redemptions';
    this.selectedCouponForHistory = coupon;
    this.redPage = 1;
    this.loadRedemptions(coupon?.id || null);
  }

  get filteredCoupons(): any[] {
    const q = this.searchQuery.trim().toLowerCase();
    return this.coupons.filter(c => {
      if (this.scopeFilter !== 'all' && c.couponScope !== this.scopeFilter) return false;
      if (this.statusFilter === 'active' && (!c.isActive || c.isExpired || c.isExhausted)) return false;
      if (this.statusFilter === 'inactive' && c.isActive) return false;
      if (this.statusFilter === 'expired' && !c.isExpired && !c.isExhausted) return false;
      if (q) {
        const hay = `${c.code} ${c.title} ${c.description || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  get totalCouponPages(): number {
    return Math.max(1, Math.ceil(this.filteredCoupons.length / this.pageSize));
  }

  get pagedCoupons(): any[] {
    const start = (this.page - 1) * this.pageSize;
    return this.filteredCoupons.slice(start, start + this.pageSize);
  }

  get couponPageNumbers(): number[] {
    return Array.from({ length: this.totalCouponPages }, (_, i) => i + 1).slice(0, 7);
  }

  get filteredRedemptions(): any[] {
    const q = this.redemptionSearch.trim().toLowerCase();
    if (!q) return this.redemptions;
    return this.redemptions.filter(r =>
      `${r.couponCode} ${r.orderNumber} ${r.customerName} ${r.customerEmail}`.toLowerCase().includes(q)
    );
  }

  get totalRedemptionPages(): number {
    return Math.max(1, Math.ceil(this.filteredRedemptions.length / this.redPageSize));
  }

  get pagedRedemptions(): any[] {
    const start = (this.redPage - 1) * this.redPageSize;
    return this.filteredRedemptions.slice(start, start + this.redPageSize);
  }

  get redemptionPageNumbers(): number[] {
    return Array.from({ length: this.totalRedemptionPages }, (_, i) => i + 1).slice(0, 7);
  }

  resetCouponFilters(): void {
    this.searchQuery = '';
    this.scopeFilter = 'all';
    this.statusFilter = 'all';
    this.page = 1;
  }

  openCreateModal(): void {
    this.editingId = null;
    this.form = this.createDefaultForm();
    this.showModal = true;
  }

  openEditModal(c: any): void {
    this.editingId = c.id;
    this.form = {
      code: c.code,
      title: c.title,
      description: c.description || '',
      couponScope: c.couponScope || 'OverallOrder',
      discountType: c.discountType || 'Percentage',
      discountValue: c.discountValue,
      maxDiscountCap: c.maxDiscountCap ?? null,
      minimumOrderAmount: c.minimumOrderAmount ?? null,
      maxTotalUses: c.maxTotalUses ?? null,
      maxUsesPerCustomer: c.maxUsesPerCustomer ?? null,
      startsAtLocal: c.startsAtUtc ? new Date(c.startsAtUtc).toISOString().slice(0, 16) : '',
      expiresAtLocal: c.expiresAtUtc ? new Date(c.expiresAtUtc).toISOString().slice(0, 16) : '',
      isActive: !!c.isActive
    };
    this.showModal = true;
  }

  closeModal(): void {
    this.showModal = false;
  }

  setScope(scope: 'OrderItems' | 'DeliveryFee' | 'OverallOrder'): void {
    this.form.couponScope = scope;
    if (scope === 'DeliveryFee' && !this.editingId && !this.form.title) {
      this.form.discountType = 'Percentage';
      this.form.discountValue = 100;
    }
  }

  applyFreeDeliveryPreset(): void {
    this.form.discountType = 'Percentage';
    this.form.discountValue = 100;
    if (!this.form.code) this.form.code = 'FREEDEL';
    if (!this.form.title) this.form.title = 'Free Delivery';
  }

  generateRandomCode(): void {
    const prefix = this.form.couponScope === 'DeliveryFee' ? 'DEL' : (this.form.couponScope === 'OrderItems' ? 'ITEM' : 'SAVE');
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let suffix = '';
    for (let i = 0; i < 5; i++) suffix += chars[Math.floor(Math.random() * chars.length)];
    this.form.code = `${prefix}${suffix}`;
  }

  saveCoupon(): void {
    if (!this.form.code?.trim() || !this.form.title?.trim()) {
      this.toast.error('Coupon code and title are required.');
      return;
    }

    const payload = {
      code: this.form.code.trim().toUpperCase(),
      title: this.form.title.trim(),
      description: this.form.description?.trim() || null,
      couponScope: this.form.couponScope,
      discountType: this.form.discountType,
      discountValue: Number(this.form.discountValue) || 0,
      maxDiscountCap: this.form.maxDiscountCap ? Number(this.form.maxDiscountCap) : null,
      minimumOrderAmount: this.form.minimumOrderAmount ? Number(this.form.minimumOrderAmount) : null,
      maxTotalUses: this.form.maxTotalUses ? Number(this.form.maxTotalUses) : null,
      maxUsesPerCustomer: this.form.maxUsesPerCustomer ? Number(this.form.maxUsesPerCustomer) : null,
      startsAtUtc: this.form.startsAtLocal ? new Date(this.form.startsAtLocal).toISOString() : null,
      expiresAtUtc: this.form.expiresAtLocal ? new Date(this.form.expiresAtLocal).toISOString() : null,
      isActive: !!this.form.isActive
    };

    this.isSaving = true;
    const req$ = this.editingId
      ? this.api.put<any>(`StoreCouponsApi/${this.editingId}`, payload)
      : this.api.post<any>('StoreCouponsApi', payload);

    req$.subscribe({
      next: (res) => {
        this.isSaving = false;
        this.showModal = false;
        this.toast.success(res?.message || 'Coupon saved.');
        this.loadCoupons();
      },
      error: (err) => {
        this.isSaving = false;
        this.toast.error(err?.error?.message || 'Unable to save coupon.');
      }
    });
  }

  toggleCoupon(c: any): void {
    this.api.patch<any>(`StoreCouponsApi/${c.id}/toggle`, {}).subscribe({
      next: (res) => {
        this.toast.success(res?.message || 'Coupon status updated.');
        this.loadCoupons();
      },
      error: (err) => this.toast.error(err?.error?.message || 'Failed to update coupon.')
    });
  }

  deleteCoupon(c: any): void {
    if (!confirm(`Delete or deactivate coupon '${c.code}'?`)) return;
    this.api.delete<any>(`StoreCouponsApi/${c.id}`).subscribe({
      next: (res) => {
        this.toast.success(res?.message || 'Coupon removed.');
        this.loadCoupons();
      },
      error: (err) => this.toast.error(err?.error?.message || 'Failed to delete coupon.')
    });
  }

  copyCode(code: string): void {
    navigator.clipboard?.writeText(code).then(
      () => this.toast.success(`Copied '${code}'`),
      () => {}
    );
  }

  getScopeLabel(scope: string): string {
    switch (scope) {
      case 'OrderItems': return 'Order Items';
      case 'DeliveryFee': return 'Delivery Fee';
      default: return 'Overall Order';
    }
  }

  getScopeIcon(scope: string): string {
    switch (scope) {
      case 'OrderItems': return 'shopping_bag';
      case 'DeliveryFee': return 'local_shipping';
      default: return 'receipt_long';
    }
  }

  formatDiscount(c: any): string {
    if (c.couponScope === 'DeliveryFee' && c.discountType === 'Percentage' && Number(c.discountValue) >= 100) {
      return 'Free Delivery (100%)';
    }
    if (c.discountType === 'Percentage') {
      return `${c.discountValue}% off`;
    }
    return `${this.currencySymbol}${Number(c.discountValue || 0).toFixed(2)} off`;
  }

  getCouponStatusLabel(c: any): string {
    if (!c.isActive) return 'Paused';
    if (c.isExpired) return 'Expired';
    if (c.isExhausted) return 'Exhausted';
    return 'Active';
  }

  getCouponStatusClass(c: any): string {
    if (!c.isActive) return 'st-paused';
    if (c.isExpired || c.isExhausted) return 'st-expired';
    return 'st-active';
  }
}
