import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { WorkforceService, ClientSite } from '../../../core/services/workforce.service';
import { ToastService } from '../../../core/services/toast.service';

/**
 * Administrator Client Sites & Posts Directory (`/admin/workforce/sites`).
 * Manages client locations, GPS coordinates, geofence radius boundaries,
 * Site Assignment Instructions (SIs), and SIA licensing requirements.
 */
import { OzCanEditDirective } from '../../../shared/directives/oz-can-edit.directive';

@Component({
  selector: 'app-workforce-sites',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, OzCanEditDirective],
  template: `
    <div class="bcp-page-container">
      <!-- 1. Canonical Page Header -->
      <div class="page-header">
        <div class="header-left">
          <div class="breadcrumb">
            <a routerLink="/admin/dashboard">Command Center</a>
            <span class="sep">/</span>
            <span>Workforce &amp; Shifts</span>
            <span class="sep">/</span>
            <span class="current">Client Sites &amp; Geofences</span>
          </div>
          <div class="title-row">
            <h1>Client Sites &amp; Geofences</h1>
            <span class="badge-suite">Suite: Workforce &amp; Shifts</span>
          </div>
          <p class="subtitle">Manage operating customer sites, GPS geofence zones, and Site Assignment Instructions (SIs).</p>
        </div>
        <div class="header-actions">
          <a routerLink="/workforce/console/schedule" class="btn btn-outline" title="Back to Rota & Shift Management">
            <span class="material-symbols-outlined">arrow_back</span>
            <span>Back to Rota</span>
          </a>
          <button type="button" class="btn btn-outline" (click)="loadSites()">
            <span class="material-symbols-outlined" [class.spin]="isLoading">refresh</span>
            <span>Refresh</span>
          </button>
          <a *ozCanEdit="'bcp-staff-rota'" routerLink="/workforce/console/sites/create" class="btn btn-primary">
            <span class="material-symbols-outlined">add_location_alt</span>
            <span>Add Client Site</span>
          </a>
        </div>
      </div>

      <!-- 2. Toolbar & View Mode Switcher -->
      <div class="toolbar-card">
        <div class="toolbar-left">
          <div class="search-input-box">
            <span class="material-symbols-outlined">search</span>
            <input
              type="text"
              [(ngModel)]="searchQuery"
              placeholder="Search sites by name, code, or city..."
              class="search-input"
            />
            <button type="button" class="clear-search-btn" *ngIf="searchQuery" (click)="searchQuery = ''">&times;</button>
          </div>
          <select class="filter-dropdown" [(ngModel)]="selectedLicenceFilter">
            <option value="">All Credential Requirements</option>
            <option *ngFor="let cat of documentCategories" [value]="cat.name">{{ cat.name }}</option>
          </select>
          <div class="status-filter-pills">
            <button
              type="button"
              class="status-pill-btn"
              [class.active]="statusFilter === 'active'"
              (click)="statusFilter = 'active'"
            >
              Active Sites ({{ activeSitesCount }})
            </button>
            <button
              type="button"
              class="status-pill-btn"
              [class.active]="statusFilter === 'archived'"
              (click)="statusFilter = 'archived'"
            >
              Archived ({{ archivedSitesCount }})
            </button>
            <button
              type="button"
              class="status-pill-btn"
              [class.active]="statusFilter === 'all'"
              (click)="statusFilter = 'all'"
            >
              All ({{ sites.length }})
            </button>
          </div>
        </div>
        <div class="toolbar-right">
          <span class="count-badge">{{ filteredSites.length }} Sites</span>
          <div class="view-mode-toggle">
            <button
              type="button"
              class="view-btn"
              [class.active]="viewMode === 'cards'"
              (click)="viewMode = 'cards'"
              title="Cards View"
            >
              <span class="material-symbols-outlined">grid_view</span>
              <span>Cards</span>
            </button>
            <button
              type="button"
              class="view-btn"
              [class.active]="viewMode === 'table'"
              (click)="viewMode = 'table'"
              title="Table View"
            >
              <span class="material-symbols-outlined">table_rows</span>
              <span>Table</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Loading State -->
      <div class="loading-state-card" *ngIf="isLoading && sites.length === 0">
        <div class="spinner-ring"></div>
        <p>Loading operating sites and geofence perimeters...</p>
      </div>

      <!-- 3. Sites Cards Grid (When viewMode === 'cards') -->
      <div class="sites-grid" *ngIf="!isLoading && viewMode === 'cards' && filteredSites.length > 0">
        <div class="site-card" *ngFor="let s of filteredSites">
          <div class="site-card-header">
            <div class="header-badges-left">
              <div class="code-badge">{{ s.siteCode }}</div>
              <span class="status-badge archived" *ngIf="s.isActive === false">
                <span class="material-symbols-outlined archived-icon">archive</span> Archived
              </span>
            </div>
            <span class="status-badge active" *ngIf="s.isActive !== false && s.activeShiftsCount > 0">
              <span class="live-dot"></span> {{ s.activeShiftsCount }} Active Shifts
            </span>
            <span class="status-badge idle" *ngIf="s.isActive !== false && s.activeShiftsCount === 0">0 Active Shifts</span>
          </div>

          <a [routerLink]="['/workforce/console/sites', s.id, 'activity']" class="site-title-link">
            <h3 class="site-title">{{ s.siteName }}</h3>
          </a>
          <div class="org-pill-row" *ngIf="s.clientOrganizationName">
            <span class="org-pill">
              <span class="material-symbols-outlined">corporate_fare</span>
              {{ s.clientOrganizationName }}
            </span>
          </div>
          <p class="site-location">
            <span class="material-symbols-outlined pin-icon">pin_drop</span>
            <span>{{ s.address }}, {{ s.city }}</span>
          </p>

          <!-- Geofence Coordinates & Radius Box -->
          <div class="geofence-box">
            <div class="geofence-row">
              <span class="geofence-label">Geofence Radius:</span>
              <span class="radius-chip">{{ s.geofenceRadiusMeters || 50 }} meters</span>
            </div>
            <div class="gps-coords" *ngIf="s.latitude && s.longitude">
              <span class="material-symbols-outlined coord-icon">my_location</span>
              <span>GPS: {{ s.latitude | number:'1.4-4' }}, {{ s.longitude | number:'1.4-4' }}</span>
            </div>
            <div class="gps-unconfigured" *ngIf="!s.latitude || !s.longitude">
              <span class="material-symbols-outlined">warning</span>
              <span>No GPS coordinates configured</span>
            </div>
          </div>

          <!-- SIA Licensing Tag -->
          <div class="licence-tag-row" *ngIf="s.requiredSiaLicenceType">
            <span class="licence-label">Required Licence:</span>
            <span class="licence-badge">{{ s.requiredSiaLicenceType }}</span>
          </div>

          <!-- Emergency Duty Contact -->
          <div class="emergency-contact-card" *ngIf="s.emergencyContactPhone">
            <div class="contact-header">
              <span class="material-symbols-outlined">call</span>
              <strong>{{ s.emergencyContactName || 'Site Contact' }}</strong>
            </div>
            <div class="contact-phone">{{ s.emergencyContactPhone }}</div>
          </div>

          <div class="site-card-actions">
            <a [routerLink]="['/workforce/console/sites', s.id, 'activity']" class="btn btn-primary full-width">
              <span class="material-symbols-outlined">assignment_ind</span>
              <span>Duty History &amp; Staff</span>
            </a>
            <a *ozCanEdit="'bcp-staff-rota'" [routerLink]="['/workforce/console/sites/edit', s.id]" class="btn btn-outline full-width">
              <span class="material-symbols-outlined">tune</span>
              <span>Edit Geofence &amp; Orders</span>
            </a>
            <div class="site-card-subactions" *ozCanEdit="'bcp-staff-rota'">
              <button
                type="button"
                class="btn-subaction"
                *ngIf="s.isActive !== false"
                (click)="openArchiveModal(s, true)"
                title="Archive site to hide from active roster creation"
              >
                <span class="material-symbols-outlined">archive</span>
                <span>Archive</span>
              </button>
              <button
                type="button"
                class="btn-subaction text-success"
                *ngIf="s.isActive === false"
                (click)="openArchiveModal(s, false)"
                title="Restore site to active scheduling"
              >
                <span class="material-symbols-outlined">unarchive</span>
                <span>Restore</span>
              </button>

              <button
                type="button"
                class="btn-subaction text-danger"
                *ngIf="(s.totalShiftsCount || 0) === 0"
                (click)="openDeleteModal(s)"
                title="Permanently delete site (0 shifts recorded)"
              >
                <span class="material-symbols-outlined">delete</span>
                <span>Delete</span>
              </button>
              <span
                class="btn-subaction-disabled"
                *ngIf="(s.totalShiftsCount || 0) > 0"
                [title]="'Cannot delete: site has ' + s.totalShiftsCount + ' recorded shift(s). Use Archive instead.'"
              >
                <span class="material-symbols-outlined">lock</span>
                <span>{{ s.totalShiftsCount }} Shifts</span>
              </span>
            </div>
          </div>
        </div>
      </div>

      <!-- 4. Sites Table (When viewMode === 'table') -->
      <div class="cms-card" *ngIf="!isLoading && viewMode === 'table' && filteredSites.length > 0">
        <div class="table-responsive">
          <table class="cms-table">
            <thead>
              <tr>
                <th class="sortable-th" [class.active-sort]="sortCol === 'siteCode'" (click)="toggleSort('siteCode')">
                  <span class="th-sort-wrap">SITE CODE <span class="material-symbols-outlined sort-icon">{{ getSortIcon('siteCode') }}</span></span>
                </th>
                <th class="sortable-th" [class.active-sort]="sortCol === 'siteName'" (click)="toggleSort('siteName')">
                  <span class="th-sort-wrap">VENUE NAME &amp; ADDRESS <span class="material-symbols-outlined sort-icon">{{ getSortIcon('siteName') }}</span></span>
                </th>
                <th class="sortable-th" [class.active-sort]="sortCol === 'city'" (click)="toggleSort('city')">
                  <span class="th-sort-wrap">CITY <span class="material-symbols-outlined sort-icon">{{ getSortIcon('city') }}</span></span>
                </th>
                <th class="sortable-th" [class.active-sort]="sortCol === 'geofenceRadiusMeters'" (click)="toggleSort('geofenceRadiusMeters')">
                  <span class="th-sort-wrap">GEOFENCE RADIUS <span class="material-symbols-outlined sort-icon">{{ getSortIcon('geofenceRadiusMeters') }}</span></span>
                </th>
                <th class="sortable-th" [class.active-sort]="sortCol === 'latitude'" (click)="toggleSort('latitude')">
                  <span class="th-sort-wrap">GPS COORDINATES <span class="material-symbols-outlined sort-icon">{{ getSortIcon('latitude') }}</span></span>
                </th>
                <th class="sortable-th" [class.active-sort]="sortCol === 'requiredSiaLicenceType'" (click)="toggleSort('requiredSiaLicenceType')">
                  <span class="th-sort-wrap">REQUIRED CREDENTIAL <span class="material-symbols-outlined sort-icon">{{ getSortIcon('requiredSiaLicenceType') }}</span></span>
                </th>
                <th class="sortable-th" [class.active-sort]="sortCol === 'activeShiftsCount'" (click)="toggleSort('activeShiftsCount')">
                  <span class="th-sort-wrap">ACTIVE SHIFTS <span class="material-symbols-outlined sort-icon">{{ getSortIcon('activeShiftsCount') }}</span></span>
                </th>
                <th style="text-align: right;">ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let s of filteredSites">
                <td>
                  <span class="code-badge">{{ s.siteCode }}</span>
                </td>
                <td>
                  <div class="site-table-cell">
                    <a [routerLink]="['/workforce/console/sites', s.id, 'activity']" class="site-table-link">
                      <strong>{{ s.siteName }}</strong>
                    </a>
                    <span class="org-pill-sm" *ngIf="s.clientOrganizationName">
                      <span class="material-symbols-outlined">corporate_fare</span>
                      {{ s.clientOrganizationName }}
                    </span>
                    <span class="address-sub">{{ s.address }}</span>
                  </div>
                </td>
                <td>{{ s.city }}</td>
                <td>
                  <span class="radius-chip">{{ s.geofenceRadiusMeters || 50 }}m</span>
                </td>
                <td>
                  <span class="gps-text" *ngIf="s.latitude && s.longitude">
                    {{ s.latitude | number:'1.4-4' }}, {{ s.longitude | number:'1.4-4' }}
                  </span>
                  <span class="text-danger-mini" *ngIf="!s.latitude || !s.longitude">Unconfigured</span>
                </td>
                <td>
                  <span class="licence-badge" *ngIf="s.requiredSiaLicenceType">{{ s.requiredSiaLicenceType }}</span>
                  <span class="text-muted-mini" *ngIf="!s.requiredSiaLicenceType">None</span>
                </td>
                <td>
                  <span class="status-badge archived-sm" *ngIf="s.isActive === false">
                    <span class="material-symbols-outlined archived-icon-sm">archive</span> Archived
                  </span>
                  <span class="status-badge active" *ngIf="s.isActive !== false && s.activeShiftsCount > 0">
                    <span class="live-dot"></span> {{ s.activeShiftsCount }} Active
                  </span>
                  <span class="status-badge idle" *ngIf="s.isActive !== false && s.activeShiftsCount === 0">0 Active</span>
                  <div class="total-shifts-sub">{{ s.totalShiftsCount || 0 }} total shifts</div>
                </td>
                <td style="text-align: right;">
                  <div class="table-actions-row">
                    <a [routerLink]="['/workforce/console/sites', s.id, 'activity']" class="btn-action-sm btn-action-primary" title="Duty History &amp; Staff">
                      <span class="material-symbols-outlined">assignment_ind</span>
                      <span>Duty &amp; Staff</span>
                    </a>
                    <ng-container *ozCanEdit="'bcp-staff-rota'">
                    <a [routerLink]="['/workforce/console/sites/edit', s.id]" class="btn-action-sm" title="Edit Geofence &amp; Orders">
                      <span class="material-symbols-outlined">edit</span>
                      <span>Edit</span>
                    </a>
                    <button
                      type="button"
                      class="btn-action-sm"
                      *ngIf="s.isActive !== false"
                      (click)="openArchiveModal(s, true)"
                      title="Archive Site"
                    >
                      <span class="material-symbols-outlined">archive</span>
                      <span>Archive</span>
                    </button>
                    <button
                      type="button"
                      class="btn-action-sm btn-action-restore"
                      *ngIf="s.isActive === false"
                      (click)="openArchiveModal(s, false)"
                      title="Restore Site"
                    >
                      <span class="material-symbols-outlined">unarchive</span>
                      <span>Restore</span>
                    </button>
                    <button
                      type="button"
                      class="btn-action-sm btn-action-danger"
                      *ngIf="(s.totalShiftsCount || 0) === 0"
                      (click)="openDeleteModal(s)"
                      title="Delete Site (0 shifts recorded)"
                    >
                      <span class="material-symbols-outlined">delete</span>
                      <span>Delete</span>
                    </button>
                    </ng-container>
                    <span
                      class="btn-action-sm btn-action-locked"
                      *ngIf="(s.totalShiftsCount || 0) > 0"
                      [title]="'Cannot delete: site has ' + s.totalShiftsCount + ' recorded shift(s). Use Archive instead.'"
                    >
                      <span class="material-symbols-outlined">lock</span>
                      <span>Locked ({{ s.totalShiftsCount }})</span>
                    </span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- 5. Empty State Card -->
      <div class="empty-state-card" *ngIf="!isLoading && filteredSites.length === 0">
        <div class="empty-icon-circle">
          <span class="material-symbols-outlined">location_off</span>
        </div>
        <h3>No Operating Sites Found</h3>
        <p *ngIf="searchQuery || selectedLicenceFilter">No client sites match the current search filters. Clear your filters to see all sites.</p>
        <p *ngIf="!searchQuery && !selectedLicenceFilter">Add your customer posts and geofence locations to begin scheduling shifts and enforcing check-in bounds.</p>
        <ng-container *ozCanEdit="'bcp-staff-rota'">
        <a routerLink="/workforce/console/sites/create" class="btn btn-primary" *ngIf="!searchQuery && !selectedLicenceFilter">
          <span class="material-symbols-outlined">add_location_alt</span>
          <span>Add Client Site</span>
        </a>
        </ng-container>
      </div>

      <!-- 6. Info Modal (i) -->
      <div class="modal-backdrop" *ngIf="showInfoModal" (click)="showInfoModal = false">
        <div class="modal-card modal-large" (click)="$event.stopPropagation()">
          <div class="modal-header">
            <div class="modal-title-group">
              <span class="material-symbols-outlined text-blue">info</span>
              <div>
                <h3>About Client Sites &amp; Geofencing</h3>
                <p class="modal-subtitle">How geofences, arbitrary radius boundaries, and post orders work.</p>
              </div>
            </div>
            <button type="button" class="btn-close" (click)="showInfoModal = false">&times;</button>
          </div>

          <div class="modal-body info-guide-body">
            <div class="info-guide-section">
              <h4><span class="material-symbols-outlined text-blue">radar</span> GPS Geofence Boundaries</h4>
              <p>
                Each operating post has exact latitude and longitude coordinates. Administrators can set an arbitrary meter radius (e.g. <strong>4 meters</strong> for a tight security gatehouse, or <strong>150 meters</strong> for a multi-building logistics park).
              </p>
              <p>
                When guards clock in or out via the mobile or desktop portal, the system calculates their Haversine distance from the center pin. Check-ins outside the geofence perimeter trigger an instant geofence violation alert in the control room.
              </p>
            </div>

            <div class="info-guide-section">
              <h4><span class="material-symbols-outlined text-green">description</span> Site Assignment Instructions (SIs)</h4>
              <p>
                Post orders entered here sync directly to the assigned staff member's shift detail view so they always have access to key access codes, emergency evacuation protocols, and client handover procedures.
              </p>
            </div>
          </div>

          <div class="modal-footer">
            <button type="button" class="btn btn-primary" (click)="showInfoModal = false">Understood</button>
          </div>
        </div>
      </div>

      <!-- 7. Delete Site Confirmation Modal -->
      <div class="modal-backdrop" *ngIf="showDeleteModal && selectedSiteForAction">
        <div class="modal-card">
          <div class="modal-header">
            <div class="modal-title-group">
              <span class="material-symbols-outlined text-danger">delete_forever</span>
              <div>
                <h3>Delete Client Site</h3>
                <p class="modal-subtitle">Permanent removal of client location</p>
              </div>
            </div>
            <button type="button" class="btn-close" (click)="showDeleteModal = false">&times;</button>
          </div>
          <div class="modal-body">
            <p>
              Are you sure you want to permanently delete <strong>{{ selectedSiteForAction.siteName }}</strong> (<code>{{ selectedSiteForAction.siteCode }}</code>)?
            </p>
            <div class="alert-info-box alert-warning-box">
              <span class="material-symbols-outlined">info</span>
              <div>
                <strong>Zero-Shift Deletion Policy:</strong> This site has 0 recorded shifts and can be safely removed. Once deleted, this operating location and its geofence perimeter cannot be recovered.
              </div>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline" (click)="showDeleteModal = false" [disabled]="isActionBusy">Cancel</button>
            <button type="button" class="btn btn-danger" (click)="executeDeleteSite()" [disabled]="isActionBusy">
              <span class="material-symbols-outlined" *ngIf="!isActionBusy">delete</span>
              <span class="material-symbols-outlined spin" *ngIf="isActionBusy">sync</span>
              <span>{{ isActionBusy ? 'Deleting...' : 'Delete' }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- 8. Archive / Restore Site Confirmation Modal -->
      <div class="modal-backdrop" *ngIf="showArchiveModal && selectedSiteForAction">
        <div class="modal-card">
          <div class="modal-header">
            <div class="modal-title-group">
              <span class="material-symbols-outlined text-blue" *ngIf="archiveActionTarget">archive</span>
              <span class="material-symbols-outlined text-success" *ngIf="!archiveActionTarget">unarchive</span>
              <div>
                <h3>{{ archiveActionTarget ? 'Archive Client Site' : 'Restore Client Site' }}</h3>
                <p class="modal-subtitle">{{ archiveActionTarget ? 'Hide site from active roster creation' : 'Reactivate site for scheduling' }}</p>
              </div>
            </div>
            <button type="button" class="btn-close" (click)="showArchiveModal = false">&times;</button>
          </div>
          <div class="modal-body">
            <p *ngIf="archiveActionTarget">
              Are you sure you want to archive <strong>{{ selectedSiteForAction.siteName }}</strong> (<code>{{ selectedSiteForAction.siteCode }}</code>)?
            </p>
            <p *ngIf="!archiveActionTarget">
              Are you sure you want to restore <strong>{{ selectedSiteForAction.siteName }}</strong> (<code>{{ selectedSiteForAction.siteCode }}</code>) to active duty?
            </p>
            <div class="alert-info-box">
              <span class="material-symbols-outlined">info</span>
              <div *ngIf="archiveActionTarget">
                Archiving hides this site from active roster creation and open shift listings, while preserving all historical attendance, reports, and staff duty records.
              </div>
              <div *ngIf="!archiveActionTarget">
                Restoring this site will immediately re-enable it for roster planning, guard allocations, and shift scheduling.
              </div>
            </div>
          </div>
          <div class="modal-footer">
            <button type="button" class="btn btn-outline" (click)="showArchiveModal = false" [disabled]="isActionBusy">Cancel</button>
            <button
              type="button"
              [ngClass]="archiveActionTarget ? 'btn btn-primary' : 'btn btn-success'"
              (click)="executeArchiveSite()"
              [disabled]="isActionBusy"
            >
              <span class="material-symbols-outlined" *ngIf="!isActionBusy">{{ archiveActionTarget ? 'archive' : 'unarchive' }}</span>
              <span class="material-symbols-outlined spin" *ngIf="isActionBusy">sync</span>
              <span>{{ isActionBusy ? 'Updating...' : (archiveActionTarget ? 'Archive' : 'Restore') }}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .bcp-page-container {
      display: flex;
      flex-direction: column;
      gap: 24px;
      padding: 0 4px 32px 4px;
    }

    /* Page Header */
    .page-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      background: var(--md-sys-color-surface, #ffffff);
      padding: 24px 28px;
      border-radius: 16px;
      border: 1px solid var(--md-sys-color-outline, #e2e8f0);
      box-shadow: 0 4px 20px rgba(0,0,0,0.03);
    }
    .breadcrumb {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
      color: #64748b;
      margin-bottom: 6px;
    }
    .breadcrumb a {
      color: #0050e5;
      text-decoration: none;
      font-weight: 600;
    }
    .breadcrumb .sep {
      color: #cbd5e1;
    }
    .breadcrumb .current {
      color: #334155;
      font-weight: 600;
    }
    .title-row {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 4px;
    }
    .title-row h1 {
      font-size: 26px;
      font-weight: 800;
      color: var(--md-sys-color-on-surface, #0f172a);
      margin: 0;
      letter-spacing: -0.5px;
    }
    .badge-suite {
      font-size: 11px;
      font-weight: 700;
      background: #eff6ff;
      color: #0050e5;
      padding: 3px 10px;
      border-radius: 20px;
      border: 1px solid #bfdbfe;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }
    .info-trigger-btn {
      background: none;
      border: none;
      padding: 0;
      cursor: pointer;
      color: #64748b;
      display: inline-flex;
      align-items: center;
      transition: color 0.2s;
    }
    .info-trigger-btn:hover {
      color: #0050e5;
    }
    .subtitle {
      color: #64748b;
      font-size: 14px;
      margin: 0;
    }
    .header-actions {
      display: flex;
      gap: 12px;
    }

    /* Buttons */
    .btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 10px 18px;
      border-radius: 10px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      text-decoration: none;
      transition: all 0.2s;
    }
    .btn-primary {
      background: #0050e5;
      color: #ffffff;
      border: 1px solid #0050e5;
    }
    .btn-primary:hover:not(:disabled) {
      background: #003ebd;
      transform: translateY(-1px);
      box-shadow: 0 4px 12px rgba(0, 80, 229, 0.25);
    }
    .btn-primary:disabled {
      opacity: 0.6;
      cursor: not-allowed;
    }
    .btn-outline {
      background: #ffffff;
      border: 1px solid #cbd5e1;
      color: #334155;
    }
    .btn-outline:hover {
      background: #f8fafc;
      border-color: #94a3b8;
    }
    .full-width {
      width: 100%;
      justify-content: center;
    }
    .spin {
      animation: spin 1s linear infinite;
    }
    @keyframes spin {
      100% { transform: rotate(360deg); }
    }

    /* Toolbar Card */
    .toolbar-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 14px 20px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
      box-shadow: 0 2px 8px rgba(0,0,0,0.02);
    }
    .toolbar-left, .toolbar-right {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .search-input-box {
      position: relative;
      display: flex;
      align-items: center;
    }
    .search-input-box .material-symbols-outlined {
      position: absolute;
      left: 12px;
      color: #94a3b8;
      font-size: 18px;
    }
    .search-input {
      padding: 8px 32px 8px 36px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-size: 13px;
      width: 260px;
      outline: none;
      transition: border-color 0.2s;
    }
    .search-input:focus {
      border-color: #0050e5;
      box-shadow: 0 0 0 3px rgba(0, 80, 229, 0.1);
    }
    .clear-search-btn {
      position: absolute;
      right: 10px;
      background: none;
      border: none;
      font-size: 18px;
      color: #94a3b8;
      cursor: pointer;
    }
    .filter-dropdown {
      padding: 8px 12px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-size: 13px;
      color: #334155;
      background: #ffffff;
      outline: none;
    }
    .count-badge {
      font-size: 12px;
      font-weight: 700;
      background: #eff6ff;
      color: #0050e5;
      padding: 4px 12px;
      border-radius: 12px;
      border: 1px solid #bfdbfe;
    }
    .view-mode-toggle {
      display: inline-flex;
      background: #f1f5f9;
      padding: 3px;
      border-radius: 8px;
      gap: 2px;
    }
    .view-btn {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 6px 12px;
      border-radius: 6px;
      border: none;
      background: none;
      font-size: 12px;
      font-weight: 600;
      color: #64748b;
      cursor: pointer;
      transition: all 0.15s;
    }
    .view-btn .material-symbols-outlined {
      font-size: 16px;
    }
    .view-btn.active {
      background: #ffffff;
      color: #0050e5;
      box-shadow: 0 1px 3px rgba(0,0,0,0.08);
    }

    /* Sites Cards Grid */
    .sites-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
      gap: 20px;
    }
    .site-card {
      background: var(--md-sys-color-surface, #ffffff);
      border: 1px solid var(--md-sys-color-outline, #e2e8f0);
      border-radius: 16px;
      padding: 22px;
      box-shadow: 0 4px 15px rgba(0,0,0,0.02);
      display: flex;
      flex-direction: column;
      transition: transform 0.2s, box-shadow 0.2s;
    }
    .site-card:hover {
      transform: translateY(-2px);
      box-shadow: 0 10px 24px rgba(0, 80, 229, 0.08);
      border-color: #cbd5e1;
    }
    .site-card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }
    .code-badge {
      font-size: 12px;
      font-weight: 800;
      font-family: monospace;
      color: #0050e5;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      padding: 3px 8px;
      border-radius: 6px;
    }
    .org-pill-row {
      margin-bottom: 6px;
    }
    .org-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      font-weight: 700;
      color: #0369a1;
      background: #f0f9ff;
      border: 1px solid #bae6fd;
      padding: 2px 7px;
      border-radius: 9999px;
    }
    .org-pill .material-symbols-outlined {
      font-size: 13px;
    }
    .org-pill-sm {
      display: inline-flex;
      align-items: center;
      gap: 3px;
      font-size: 11px;
      font-weight: 600;
      color: #0369a1;
      background: #f0f9ff;
      border: 1px solid #bae6fd;
      padding: 1px 6px;
      border-radius: 4px;
      margin-top: 2px;
    }
    .org-pill-sm .material-symbols-outlined {
      font-size: 12px;
    }
    .status-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11px;
      font-weight: 700;
      padding: 3px 8px;
      border-radius: 6px;
    }
    .status-badge.active {
      background: #f0fdf4;
      color: #166534;
      border: 1px solid #bbf7d0;
    }
    .status-badge.idle {
      background: #f8fafc;
      color: #64748b;
      border: 1px solid #e2e8f0;
    }
    .live-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #16a34a;
      display: inline-block;
      animation: pulse 1.5s infinite;
    }
    @keyframes pulse {
      0% { opacity: 1; transform: scale(1); }
      50% { opacity: 0.4; transform: scale(0.85); }
      100% { opacity: 1; transform: scale(1); }
    }

    .site-title-link {
      text-decoration: none;
      display: block;
    }
    .site-title-link:hover .site-title {
      color: #0050e5;
    }
    .site-table-link {
      color: #0f172a;
      text-decoration: none;
      font-size: 14px;
      transition: color 0.15s ease;
    }
    .site-table-link:hover {
      color: #0050e5;
    }
    .table-actions-row {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .btn-action-primary {
      background: #eff6ff !important;
      border-color: #bfdbfe !important;
      color: #0050e5 !important;
      font-weight: 600;
    }
    .btn-action-primary:hover {
      background: #0050e5 !important;
      color: #ffffff !important;
    }

    .site-title {
      font-size: 17px;
      font-weight: 800;
      color: #0f172a;
      margin: 0 0 6px 0;
      transition: color 0.15s ease;
    }
    .site-location {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 13px;
      color: #64748b;
      margin: 0 0 16px 0;
    }
    .pin-icon {
      font-size: 16px;
      color: #94a3b8;
    }

    /* Geofence Box */
    .geofence-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 12px 14px;
      margin-bottom: 14px;
    }
    .geofence-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 6px;
      font-size: 12.5px;
    }
    .geofence-label {
      font-weight: 600;
      color: #475569;
    }
    .radius-chip {
      font-size: 11px;
      font-weight: 800;
      font-family: monospace;
      background: #e0f2fe;
      color: #0369a1;
      padding: 2px 8px;
      border-radius: 6px;
      border: 1px solid #bae6fd;
    }
    .gps-coords {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      font-family: monospace;
      color: #334155;
    }
    .coord-icon {
      font-size: 14px;
      color: #0050e5;
    }
    .gps-unconfigured {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: #dc2626;
      font-weight: 600;
    }
    .gps-unconfigured .material-symbols-outlined {
      font-size: 16px;
    }

    .licence-tag-row {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      margin-bottom: 12px;
    }
    .licence-label {
      color: #64748b;
    }
    .licence-badge {
      font-size: 11px;
      font-weight: 700;
      background: #f1f5f9;
      color: #0f172a;
      padding: 3px 8px;
      border-radius: 6px;
      border: 1px solid #cbd5e1;
    }

    .emergency-contact-card {
      background: #fffbeb;
      border: 1px solid #fde68a;
      border-radius: 8px;
      padding: 10px 12px;
      margin-bottom: 16px;
      font-size: 12px;
    }
    .contact-header {
      display: flex;
      align-items: center;
      gap: 6px;
      color: #92400e;
      margin-bottom: 2px;
    }
    .contact-header .material-symbols-outlined {
      font-size: 15px;
    }
    .contact-phone {
      font-family: monospace;
      color: #78350f;
      font-weight: 600;
      margin-left: 21px;
    }

    .site-card-actions {
      margin-top: auto;
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding-top: 6px;
    }
    .site-card-actions .btn {
      height: 38px;
      padding: 0 14px;
      font-size: 12.5px;
      font-weight: 700;
      border-radius: 10px;
      margin: 0;
      width: 100%;
      box-sizing: border-box;
      justify-content: center;
    }
    .site-card-actions .btn .material-symbols-outlined {
      font-size: 17px;
    }
    .site-card-actions .btn-primary {
      box-shadow: 0 2px 8px rgba(0, 80, 229, 0.22);
    }
    .site-card-actions .btn-outline {
      background: #f8fafc;
    }
    .site-card-actions .btn-outline:hover {
      background: #eff6ff;
      border-color: #93c5fd;
      color: #0050e5;
    }

    /* CMS Table Styles */
    .cms-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 4px 15px rgba(0,0,0,0.02);
    }
    .table-responsive {
      overflow-x: auto;
    }
    .cms-table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;
    }
    .cms-table thead th {
      background: #f8fafc;
      padding: 14px 20px;
      font-size: 11px;
      font-weight: 700;
      color: #64748b;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      border-bottom: 1px solid #e2e8f0;
      white-space: nowrap;
    }
    .cms-table tbody tr {
      border-bottom: 1px solid #f1f5f9;
      transition: background 0.15s;
    }
    .cms-table tbody tr:hover {
      background: #f8fafc;
    }
    .cms-table tbody td {
      padding: 16px 20px;
      font-size: 13px;
      color: #334155;
      vertical-align: middle;
    }
    .site-table-cell {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .address-sub {
      font-size: 12px;
      color: #64748b;
    }
    .gps-text {
      font-family: monospace;
      font-size: 12px;
    }
    .text-danger-mini {
      font-size: 11.5px;
      color: #dc2626;
      font-weight: 600;
    }
    .text-muted-mini {
      font-size: 12px;
      color: #94a3b8;
    }

    .btn-action-sm {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 12px;
      background: #ffffff;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-size: 12px;
      font-weight: 600;
      color: #334155;
      cursor: pointer;
      transition: all 0.2s;
    }
    .btn-action-sm .material-symbols-outlined {
      font-size: 16px;
      color: #0050e5;
    }
    .btn-action-sm:hover {
      background: #eff6ff;
      border-color: #93c5fd;
      color: #0050e5;
    }

    /* Empty State Card */
    .empty-state-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 64px 24px;
      text-align: center;
      width: 100%;
      box-sizing: border-box;
      margin: 20px 0;
      box-shadow: 0 1px 3px rgba(0,0,0,0.02);
    }
    .empty-icon-circle {
      width: 56px;
      height: 56px;
      border-radius: 50%;
      background: #f1f5f9;
      color: #64748b;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 16px;
    }
    .empty-icon-circle .material-symbols-outlined {
      font-size: 28px;
    }
    .empty-state-card h3 {
      font-size: 17px;
      font-weight: 800;
      color: #0f172a;
      margin: 0 0 6px 0;
    }
    .empty-state-card p {
      font-size: 13.5px;
      color: #64748b;
      margin: 0 auto 20px auto;
      max-width: 540px;
      line-height: 1.5;
    }

    /* Modals */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.6);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 2000;
      padding: 20px;
    }
    .modal-card {
      background: #ffffff;
      border-radius: 16px;
      width: 100%;
      max-width: 520px;
      box-shadow: 0 25px 60px rgba(0,0,0,0.3);
      overflow: hidden;
      animation: modalSlide 0.2s ease-out;
    }
    .modal-card.modal-large {
      max-width: 680px;
    }
    @keyframes modalSlide {
      from { transform: translateY(12px); opacity: 0; }
      to { transform: translateY(0); opacity: 1; }
    }
    .modal-header {
      padding: 20px 24px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 1px solid #e2e8f0;
    }
    .modal-title-group {
      display: flex;
      align-items: flex-start;
      gap: 12px;
    }
    .modal-title-group .material-symbols-outlined {
      font-size: 26px;
      margin-top: 2px;
    }
    .text-blue { color: #0050e5; }
    .modal-title-group h3 {
      font-size: 18px;
      font-weight: 800;
      color: #0f172a;
      margin: 0 0 4px 0;
    }
    .modal-subtitle {
      font-size: 13px;
      color: #64748b;
      margin: 0;
    }
    .btn-close {
      background: none;
      border: none;
      font-size: 24px;
      color: #94a3b8;
      cursor: pointer;
      line-height: 1;
    }
    .btn-close:hover {
      color: #334155;
    }
    .modal-body {
      padding: 24px;
      display: flex;
      flex-direction: column;
      gap: 16px;
      max-height: 72vh;
      overflow-y: auto;
    }
    .form-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .form-row-dual {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 14px;
    }
    .form-row-triple {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 12px;
    }
    .form-label {
      font-size: 13px;
      font-weight: 700;
      color: #334155;
    }
    .form-label .required {
      color: #ef4444;
    }
    .form-control {
      padding: 10px 14px;
      border: 1px solid #cbd5e1;
      border-radius: 8px;
      font-size: 13.5px;
      color: #0f172a;
      outline: none;
      transition: border-color 0.2s;
      font-family: inherit;
    }
    .form-control:focus {
      border-color: #0050e5;
      box-shadow: 0 0 0 3px rgba(0, 80, 229, 0.1);
    }
    .modal-footer {
      padding: 16px 24px;
      background: #f8fafc;
      border-top: 1px solid #e2e8f0;
      display: flex;
      justify-content: flex-end;
      gap: 12px;
    }

    /* GPS Config Box in Modal */
    .gps-config-panel {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 16px;
    }
    .gps-config-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }
    .gps-config-header strong {
      font-size: 13.5px;
      color: #0f172a;
    }
    .gps-config-header .sub {
      font-size: 12px;
      color: #64748b;
      margin: 2px 0 0 0;
    }
    .btn-detect-gps {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      color: #0050e5;
      padding: 6px 12px;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      transition: all 0.2s;
    }
    .btn-detect-gps .material-symbols-outlined {
      font-size: 16px;
    }
    .btn-detect-gps:hover {
      background: #dbeafe;
    }

    /* Info Guide */
    .info-guide-body {
      gap: 20px;
    }
    .info-guide-section h4 {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 15px;
      font-weight: 700;
      color: #0f172a;
      margin: 0 0 6px 0;
    }
    .info-guide-section p {
      font-size: 13px;
      color: #475569;
      line-height: 1.55;
      margin: 0 0 6px 0;
    }

    /* Loading state */
    .loading-state-card {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 60px 20px;
      text-align: center;
      color: #64748b;
    }
    .spinner-ring {
      width: 36px;
      height: 36px;
      border: 3px solid #e2e8f0;
      border-top-color: #0050e5;
      border-radius: 50%;
      margin: 0 auto 16px auto;
      animation: spin 0.8s linear infinite;
    }

    /* Status Filter Pills */
    .status-filter-pills {
      display: flex;
      align-items: center;
      gap: 6px;
      background: #f1f5f9;
      padding: 3px;
      border-radius: 8px;
    }
    .status-pill-btn {
      padding: 5px 12px;
      border: none;
      background: transparent;
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
      color: #64748b;
      cursor: pointer;
      transition: all 0.15s ease;
      white-space: nowrap;
    }
    .status-pill-btn:hover {
      color: #0f172a;
    }
    .status-pill-btn.active {
      background: #ffffff;
      color: #0050e5;
      box-shadow: 0 1px 3px rgba(0,0,0,0.08);
    }

    /* Header Badges Left */
    .header-badges-left {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .status-badge.archived {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: #fef3c7;
      color: #92400e;
      border: 1px solid #fde68a;
      font-size: 11px;
      font-weight: 700;
      padding: 3px 8px;
      border-radius: 6px;
    }
    .archived-icon {
      font-size: 14px;
      color: #92400e;
    }
    .status-badge.archived-sm {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      background: #fef3c7;
      color: #92400e;
      border: 1px solid #fde68a;
      font-size: 10.5px;
      font-weight: 700;
      padding: 2px 6px;
      border-radius: 4px;
      margin-bottom: 3px;
    }
    .archived-icon-sm {
      font-size: 13px;
      color: #92400e;
    }
    .total-shifts-sub {
      font-size: 11px;
      color: #94a3b8;
      margin-top: 3px;
      font-weight: 500;
    }

    /* Subactions on Card */
    .site-card-subactions {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-top: 4px;
      padding-top: 10px;
      border-top: 1px dashed #e2e8f0;
    }
    .btn-subaction {
      flex: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      padding: 7px 10px;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      background: #f8fafc;
      font-size: 12px;
      font-weight: 600;
      color: #475569;
      cursor: pointer;
      transition: all 0.15s ease;
    }
    .btn-subaction:hover {
      background: #f1f5f9;
      border-color: #cbd5e1;
      color: #0f172a;
    }
    .btn-subaction.text-danger {
      color: #dc2626;
      border-color: #fecaca;
      background: #fff5f5;
    }
    .btn-subaction.text-danger:hover {
      background: #fee2e2;
      border-color: #f87171;
    }
    .btn-subaction.text-success {
      color: #16a34a;
      border-color: #bbf7d0;
      background: #f0fdf4;
    }
    .btn-subaction.text-success:hover {
      background: #dcfce7;
      border-color: #86efac;
    }
    .btn-subaction-disabled {
      flex: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      padding: 7px 10px;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      background: #f8fafc;
      font-size: 11.5px;
      font-weight: 600;
      color: #94a3b8;
      cursor: not-allowed;
    }
    .btn-subaction-disabled .material-symbols-outlined {
      font-size: 14px;
      color: #94a3b8;
    }

    /* Table Actions Extras */
    .btn-action-restore {
      color: #16a34a !important;
      border-color: #bbf7d0 !important;
      background: #f0fdf4 !important;
    }
    .btn-action-restore .material-symbols-outlined {
      color: #16a34a !important;
    }
    .btn-action-danger {
      color: #dc2626 !important;
      border-color: #fecaca !important;
      background: #fff5f5 !important;
    }
    .btn-action-danger .material-symbols-outlined {
      color: #dc2626 !important;
    }
    .btn-action-locked {
      background: #f8fafc;
      border: 1px dashed #cbd5e1;
      color: #94a3b8;
      cursor: not-allowed;
      padding: 5px 8px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 600;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .btn-action-locked .material-symbols-outlined {
      font-size: 13px;
      color: #94a3b8;
    }

    /* Alert Info & Warning Boxes in Modals */
    .alert-info-box {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      padding: 14px 16px;
      border-radius: 10px;
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      color: #1e40af;
      font-size: 13px;
      line-height: 1.5;
    }
    .alert-info-box .material-symbols-outlined {
      font-size: 20px;
      color: #0050e5;
      flex-shrink: 0;
    }
    .alert-warning-box {
      background: #fffbeb;
      border-color: #fde68a;
      color: #92400e;
    }
    .alert-warning-box .material-symbols-outlined {
      color: #d97706;
    }
    .text-danger { color: #dc2626 !important; }
    .text-success { color: #16a34a !important; }
    .btn-danger {
      background: #dc2626;
      color: #ffffff;
      border: 1px solid #b91c1c;
      padding: 8px 16px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: background 0.15s;
    }
    .btn-danger:hover {
      background: #b91c1c;
    }
    .btn-success {
      background: #16a34a;
      color: #ffffff;
      border: 1px solid #15803d;
      padding: 8px 16px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: background 0.15s;
    }
    .btn-success:hover {
      background: #15803d;
    }
  `]
})
export class WorkforceSitesComponent implements OnInit {
  sites: ClientSite[] = [];
  isLoading = false;
  showInfoModal = false;

  // Search, Filter & Sort (Default: Backend Latest-First order until user clicks a column)
  searchQuery = '';
  selectedLicenceFilter = '';
  statusFilter: 'all' | 'active' | 'archived' = 'active';
  viewMode: 'cards' | 'table' = 'cards';
  documentCategories: any[] = [];
  sortCol = '';
  sortDir: 'asc' | 'desc' = 'desc';

  // Lifecycle & Management Modals
  showDeleteModal = false;
  showArchiveModal = false;
  selectedSiteForAction: ClientSite | null = null;
  archiveActionTarget = true;
  isActionBusy = false;

  get activeSitesCount(): number {
    return this.sites.filter(s => s.isActive !== false).length;
  }

  get archivedSitesCount(): number {
    return this.sites.filter(s => s.isActive === false).length;
  }

  toggleSort(col: string): void {
    if (this.sortCol === col) {
      this.sortDir = this.sortDir === 'asc' ? 'desc' : 'asc';
    } else {
      this.sortCol = col;
      this.sortDir = ['geofenceRadiusMeters', 'activeShiftsCount', 'latitude'].includes(col) ? 'desc' : 'asc';
    }
  }

  getSortIcon(col: string): string {
    if (this.sortCol !== col) return 'unfold_more';
    return this.sortDir === 'asc' ? 'arrow_upward' : 'arrow_downward';
  }

  constructor(
    private readonly workforceService: WorkforceService,
    private readonly toast: ToastService
  ) { }

  ngOnInit(): void {
    this.loadSites();
    this.loadDocumentCategories();
  }

  loadDocumentCategories(): void {
    this.workforceService.getDocumentCategories().subscribe({
      next: (res: any) => {
        if (res?.data && Array.isArray(res.data)) {
          this.documentCategories = res.data;
        }
      },
      error: () => { }
    });
  }

  loadSites(): void {
    this.isLoading = true;
    this.workforceService.getSites(true).subscribe({
      next: (res: any) => {
        this.sites = res?.data || [];
        this.isLoading = false;
      },
      error: () => {
        this.isLoading = false;
        this.toast.error('Failed to load sites.');
      }
    });
  }

  openDeleteModal(site: ClientSite): void {
    this.selectedSiteForAction = site;
    this.showDeleteModal = true;
  }

  executeDeleteSite(): void {
    if (!this.selectedSiteForAction) return;
    const site = this.selectedSiteForAction;
    this.isActionBusy = true;

    this.workforceService.deleteSite(site.id).subscribe({
      next: () => {
        this.isActionBusy = false;
        this.showDeleteModal = false;
        this.sites = this.sites.filter(s => s.id !== site.id);
        this.selectedSiteForAction = null;
        this.toast.success(`Site '${site.siteName}' was permanently deleted.`);
      },
      error: (err: any) => {
        this.isActionBusy = false;
        const msg = err?.error?.message || err?.message || 'Failed to delete site.';
        this.toast.error(msg);
      }
    });
  }

  openArchiveModal(site: ClientSite, archive: boolean): void {
    this.selectedSiteForAction = site;
    this.archiveActionTarget = archive;
    this.showArchiveModal = true;
  }

  executeArchiveSite(): void {
    if (!this.selectedSiteForAction) return;
    const site = this.selectedSiteForAction;
    const targetArchive = this.archiveActionTarget;
    this.isActionBusy = true;

    this.workforceService.archiveSite(site.id, targetArchive).subscribe({
      next: () => {
        this.isActionBusy = false;
        this.showArchiveModal = false;
        site.isActive = !targetArchive;
        this.selectedSiteForAction = null;
        this.toast.success(targetArchive
          ? `Site '${site.siteName}' has been archived.`
          : `Site '${site.siteName}' has been restored to active scheduling.`);
      },
      error: (err: any) => {
        this.isActionBusy = false;
        const msg = err?.error?.message || err?.message || 'Failed to update site archive status.';
        this.toast.error(msg);
      }
    });
  }

  get filteredSites(): ClientSite[] {
    let list = this.sites;

    // Status Filter (Active, Archived, All)
    if (this.statusFilter === 'active') {
      list = list.filter(s => s.isActive !== false);
    } else if (this.statusFilter === 'archived') {
      list = list.filter(s => s.isActive === false);
    }

    if (this.selectedLicenceFilter) {
      list = list.filter(s => s.requiredSiaLicenceType === this.selectedLicenceFilter);
    }
    if (this.searchQuery && this.searchQuery.trim()) {
      const q = this.searchQuery.toLowerCase().trim();
      list = list.filter(s =>
        (s.siteName && s.siteName.toLowerCase().includes(q)) ||
        (s.siteCode && s.siteCode.toLowerCase().includes(q)) ||
        (s.city && s.city.toLowerCase().includes(q)) ||
        (s.address && s.address.toLowerCase().includes(q))
      );
    }
    if (!this.sortCol) return list;
    const mult = this.sortDir === 'asc' ? 1 : -1;
    return [...list].sort((a: any, b: any) => {
      if (['geofenceRadiusMeters', 'activeShiftsCount', 'latitude'].includes(this.sortCol)) {
        return ((Number(a[this.sortCol]) || 0) - (Number(b[this.sortCol]) || 0)) * mult;
      }
      const sA = String(a[this.sortCol] || '').toLowerCase();
      const sB = String(b[this.sortCol] || '').toLowerCase();
      return sA.localeCompare(sB, undefined, { numeric: true }) * mult;
    });
  }
}
