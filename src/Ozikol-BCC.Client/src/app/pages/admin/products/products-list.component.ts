import { Component, ElementRef, OnInit, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { PageHeaderComponent, PageHeaderButton } from '../../../shared/components/page-header/page-header.component';

@Component({
  selector: 'app-products-list',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, PageHeaderComponent],
  template: `
    <div class="products-page">
      <app-page-header
        eyebrow="STORE"
        icon="storefront"
        title="Products & Inventory"
        subtitle="Manage your store products, pricing, categories, stock levels, and availability."
        [buttons]="headerButtons"
      ></app-page-header>

      <!-- Dynamic Category Filter Tabs (Single-line + Horizontal Scroll on Mobile & Desktop) -->
      <div class="filter-tabs-bar">
        <button type="button" class="tab-scroll-btn" (click)="scrollTabs(-260)" aria-label="Scroll categories left">
          <span class="material-symbols-outlined">chevron_left</span>
        </button>
        <div class="filter-tabs" #tabsScroll>
          <button type="button" class="filter-tab" [class.active]="selectedCategory === null" (click)="filterByCategory(null)">
            <span class="material-symbols-outlined tab-icon">apps</span>
            <span>All Products</span>
            <span class="count-pill">{{ allProductsCount }}</span>
          </button>
          <button
            type="button"
            class="filter-tab"
            *ngFor="let cat of categories"
            [class.active]="selectedCategory === cat.id"
            (click)="filterByCategory(cat.id)"
          >
            <span class="material-symbols-outlined tab-icon">{{ cat.icon || 'category' }}</span>
            <span>{{ cat.title }}</span>
            <span class="count-pill" *ngIf="cat.productCount !== undefined && cat.productCount !== null">{{ cat.productCount }}</span>
          </button>
        </div>
        <button type="button" class="tab-scroll-btn" (click)="scrollTabs(260)" aria-label="Scroll categories right">
          <span class="material-symbols-outlined">chevron_right</span>
        </button>
      </div>

      <!-- Storefront Sort Order & Grid Layout Bar -->
      <div class="sort-layout-bar">
        <div class="sort-layout-left">
          <button type="button" class="btn-sort-cats" [class.active]="showCategorySortPanel" (click)="toggleCategorySortPanel()">
            <span class="material-symbols-outlined">swap_vert</span>
            <span>Reorder Categories</span>
          </button>
          <span class="sort-hint-text">
            <span class="material-symbols-outlined" style="font-size:15px; vertical-align:-3px;">drag_indicator</span>
            Drag rows or use ↑/↓ arrows — live Store &amp; Menu match this exact order (no duplicates).
          </span>
        </div>

        <div class="sort-layout-right">
          <label class="cols-picker">
            <span>Store / Row:</span>
            <select [(ngModel)]="storeProductsPerRow" (change)="saveDisplaySettings()" class="cols-select">
              <option [ngValue]="1">1</option>
              <option [ngValue]="2">2</option>
              <option [ngValue]="3">3</option>
              <option [ngValue]="4">4</option>
              <option [ngValue]="5">5</option>
              <option [ngValue]="6">6</option>
            </select>
          </label>
          <label class="cols-picker">
            <span>Menu / Row:</span>
            <select [(ngModel)]="menuProductsPerRow" (change)="saveDisplaySettings()" class="cols-select">
              <option [ngValue]="1">1</option>
              <option [ngValue]="2">2</option>
              <option [ngValue]="3">3</option>
              <option [ngValue]="4">4</option>
              <option [ngValue]="5">5</option>
              <option [ngValue]="6">6</option>
            </select>
          </label>
        </div>
      </div>

      <!-- Inline Category Sort Order Panel -->
      <div class="cat-sort-panel" *ngIf="showCategorySortPanel">
        <div class="cat-sort-head">
          <div>
            <strong>Category Display Order (1, 2, 3...)</strong>
            <span class="muted" style="margin-left: 8px; font-size: 12px;">Drag or use arrows to reorder how categories appear on Store, Menu &amp; Navigation.</span>
          </div>
          <button type="button" class="btn btn-outline btn-sm" (click)="showCategorySortPanel = false">Done</button>
        </div>
        <div class="cat-sort-list">
          <div
            class="cat-sort-row"
            *ngFor="let cat of categories; let ci = index"
            draggable="true"
            (dragstart)="onCategoryDragStart(ci)"
            (dragover)="onDragOver($event)"
            (drop)="onCategoryDrop(ci)"
            [class.dragging]="draggedCategoryIndex === ci"
          >
            <div class="cat-sort-left">
              <span class="material-symbols-outlined drag-grip">drag_indicator</span>
              <span class="sort-num-badge">{{ ci + 1 }}</span>
              <span class="material-symbols-outlined tab-icon" style="color:#0050e5;">{{ cat.icon || 'category' }}</span>
              <strong>{{ cat.title }}</strong>
              <span class="count-pill">{{ cat.productCount ?? 0 }}</span>
            </div>
            <div class="sort-arrows">
              <button type="button" class="btn-arrow" [disabled]="ci === 0 || isSavingSort" (click)="moveCategory(ci, -1)" title="Move up">
                <span class="material-symbols-outlined">arrow_upward</span>
              </button>
              <button type="button" class="btn-arrow" [disabled]="ci === categories.length - 1 || isSavingSort" (click)="moveCategory(ci, 1)" title="Move down">
                <span class="material-symbols-outlined">arrow_downward</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Search & Filters Toolbar -->
      <div class="toolbar-card">
        <div class="search-box">
          <span class="material-symbols-outlined search-icon">search</span>
          <input
            type="text"
            [(ngModel)]="searchQuery"
            (keyup.enter)="onFilterChanged()"
            placeholder="Search by title, SKU, description..."
            class="search-input"
          />
          <button *ngIf="searchQuery" (click)="searchQuery=''; onFilterChanged()" class="clear-search">✕</button>
        </div>

        <div class="toolbar-actions">
          <select *ngIf="showTypeFilter" [(ngModel)]="selectedType" (change)="onFilterChanged()" class="select-filter">
            <option [ngValue]="null">All Types</option>
            <option *ngIf="isTypeEnabled(2)" [ngValue]="2">Physical</option>
            <option *ngIf="isTypeEnabled(0)" [ngValue]="0">Digital</option>
            <option *ngIf="isTypeEnabled(1)" [ngValue]="1">Service</option>
            <option *ngIf="isTypeEnabled(3)" [ngValue]="3">Subscription</option>
          </select>

          <select [(ngModel)]="selectedStatus" (change)="onFilterChanged()" class="select-filter">
            <option [ngValue]="null">All Statuses</option>
            <option [ngValue]="1">Published</option>
            <option [ngValue]="0">Draft</option>
            <option [ngValue]="2">Scheduled</option>
            <option [ngValue]="3">Archived / Disabled</option>
          </select>

          <select [(ngModel)]="selectedStockFilter" (change)="onFilterChanged()" class="select-filter">
            <option value="">All Stock / Sales</option>
            <option value="low-stock">Low Stock Only</option>
            <option value="zero-sale">Zero-Sale Products</option>
            <option value="selling">Active Selling Items</option>
          </select>

          <button type="button" class="btn btn-outline btn-sm" (click)="resetFilters()" title="Reset Filters">
            <span class="material-symbols-outlined">restart_alt</span>
            <span>Reset</span>
          </button>

          <button type="button" class="btn btn-outline btn-sm" (click)="openLedgerModal()" title="View Inventory Movement Ledger (Orders, Restocks, In-House Usage)">
            <span class="material-symbols-outlined">receipt_long</span>
            <span>Stock Ledger</span>
          </button>
        </div>
      </div>

      <!-- Products Data Table -->
      <div class="table-container">
        <div *ngIf="isLoading" class="loading-state">
          <div class="spinner"></div>
          <span>Loading catalog...</span>
        </div>

        <div class="table-scroll-wrap" *ngIf="!isLoading">
        <table class="data-table">
          <thead>
            <tr>
              <th style="width: 112px; text-align: center;">Order</th>
              <th style="width: 70px;">Media</th>
              <th>Product Details</th>
              <th *ngIf="showTypeFilter">Type</th>
              <th>Category</th>
              <th style="text-align: right;">Price</th>
              <th style="text-align: center;">Inventory / Orders</th>
              <th style="text-align: center;">Status</th>
              <th style="text-align: right; width: 120px;">Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr
              *ngFor="let p of products; let i = index"
              [class.archived-row]="p.publishStatus === 3"
              [class.dragging-row]="draggedProductIndex === i"
              [attr.draggable]="canReorderProducts"
              (dragstart)="onProductDragStart(i)"
              (dragover)="onDragOver($event)"
              (drop)="onProductDrop(i)"
            >
              <!-- Sort Order + Drag Handle + Up/Down Arrows -->
              <td class="sn-cell">
                <div class="order-cell-wrap">
                  <span class="material-symbols-outlined drag-grip" *ngIf="canReorderProducts" title="Drag to reorder">drag_indicator</span>
                  <span class="sort-num-badge" title="Unique Sort Order">{{ p.sortOrder || ((page - 1) * pageSize + i + 1) }}</span>
                  <div class="sort-arrows" *ngIf="canReorderProducts">
                    <button type="button" class="btn-arrow" [disabled]="i === 0 || isSavingSort" (click)="moveProduct(i, -1)" title="Move Up">
                      <span class="material-symbols-outlined">arrow_upward</span>
                    </button>
                    <button type="button" class="btn-arrow" [disabled]="i === products.length - 1 || isSavingSort" (click)="moveProduct(i, 1)" title="Move Down">
                      <span class="material-symbols-outlined">arrow_downward</span>
                    </button>
                  </div>
                </div>
              </td>

              <!-- Thumbnail -->
              <td>
                <div class="thumb-box">
                  <img *ngIf="p.coverImageUrl" [src]="p.coverImageUrl" [alt]="p.title" class="thumb-img" />
                  <span *ngIf="!p.coverImageUrl" class="material-symbols-outlined thumb-placeholder">{{ getTypeIcon(p.type) }}</span>
                </div>
              </td>

              <!-- Title, Quick Featured Button & SKU -->
              <td>
                <div class="product-title-row">
                  <a [routerLink]="['/products/console/details', p.id]" class="product-title-link">
                    {{ p.title }}
                  </a>
                  <button
                    type="button"
                    class="btn-feature-toggle"
                    [class.is-featured]="p.isFeatured"
                    (click)="toggleFeatured(p)"
                    [title]="p.isFeatured ? 'Remove from Featured' : 'Add as Featured Product'"
                  >
                    <span class="material-symbols-outlined">{{ p.isFeatured ? 'star' : 'star_border' }}</span>
                    <span>{{ p.isFeatured ? 'Featured' : 'Feature' }}</span>
                  </button>
                </div>
                <div class="product-subtext">
                  <span *ngIf="p.sku" class="sku-tag">SKU: {{ p.sku }}</span>
                  <span *ngIf="p.isScheduled" class="scheduled-tag">
                    <span class="material-symbols-outlined micro-icon">schedule</span>
                    Release: {{ p.scheduledReleaseUtc | date:'shortDate' }}
                  </span>
                </div>
              </td>

              <!-- Archetype Pill -->
              <td *ngIf="showTypeFilter">
                <span class="type-pill" [ngClass]="'type-' + p.type">
                  <span class="material-symbols-outlined type-icon">{{ getTypeIcon(p.type) }}</span>
                  <span>{{ p.typeName }}</span>
                </span>
              </td>

              <!-- Category -->
              <td>
                <span class="cat-badge">{{ p.categoryTitle }}</span>
              </td>

              <!-- Price -->
              <td style="text-align: right;">
                <div class="price-val">{{ currencySymbol }}{{ p.price | number:'1.2-2' }}</div>
                <div *ngIf="p.compareAtPrice" class="compare-price">{{ currencySymbol }}{{ p.compareAtPrice | number:'1.2-2' }}</div>
              </td>

              <!-- Inventory & Orders -->
              <td style="text-align: center;">
                <div *ngIf="p.type === 2 && p.trackInventory" class="stock-indicator" [class.low-stock]="p.stockQuantity <= 5">
                  <span class="stock-qty">{{ p.stockQuantity }} in stock</span>
                </div>
                <div *ngIf="p.type !== 2 || !p.trackInventory" class="unlimited-stock">
                  <span>Unlimited</span>
                </div>
                <div class="orders-count">
                  <span class="material-symbols-outlined micro-icon">shopping_bag</span>
                  <span>{{ p.orderCount }} orders</span>
                </div>
              </td>

              <!-- Status -->
              <td style="text-align: center;">
                <span class="status-pill" [ngClass]="'status-' + p.publishStatus">
                  <span class="status-dot"></span>
                  <span>{{ p.statusName }}</span>
                </span>
              </td>

              <!-- Actions -->
              <td style="text-align: right;">
                <div class="actions-group">
                  <button type="button" class="btn-action btn-edit" (click)="openStockModal(p)" title="Restock / In-House Usage / Adjust Stock">
                    <span class="material-symbols-outlined">inventory</span>
                  </button>
                  <a [routerLink]="['/products/console/details', p.id]" class="btn-action btn-view" title="View Product Details">
                    <span class="material-symbols-outlined">visibility</span>
                  </a>
                  <a [routerLink]="['/products/console/edit', p.id]" class="btn-action btn-edit" title="Edit Product">
                    <span class="material-symbols-outlined">edit</span>
                  </a>
                  <a [routerLink]="['/products/console/delete', p.id]" class="btn-action btn-delete" title="Delete Product">
                    <span class="material-symbols-outlined">delete</span>
                  </a>
                </div>
              </td>
            </tr>

            <tr *ngIf="products.length === 0">
              <td [attr.colspan]="showTypeFilter ? 9 : 8" class="empty-state">
                <span class="material-symbols-outlined empty-icon">inventory_2</span>
                <h3>No products found</h3>
                <p>Add your first product to start selling in your store.</p>
                <a routerLink="/products/console/create" class="btn btn-primary btn-sm" style="margin-top:12px;">
                  <span class="material-symbols-outlined">add</span>
                  <span>Create Product</span>
                </a>
              </td>
            </tr>
          </tbody>
        </table>
        </div>

        <!-- Pagination & Entries Per Page Bar -->
        <div *ngIf="!isLoading && totalCount > 0" class="pagination-bar">
          <div class="page-size-control">
            <span>Show</span>
            <select [(ngModel)]="pageSize" (change)="onPageSizeChange()" class="page-size-select" aria-label="Entries per page">
              <option *ngFor="let opt of pageSizeOptions" [ngValue]="opt">{{ opt }}</option>
            </select>
            <span>entries per page</span>
            <span class="page-range-sep">·</span>
            <span class="page-range-text">Showing {{ (page - 1) * pageSize + 1 }}–{{ Math.min(page * pageSize, totalCount) }} of {{ totalCount }}</span>
          </div>

          <div class="page-nav">
            <button
              type="button"
              class="page-btn"
              [disabled]="page <= 1"
              (click)="setPage(page - 1)"
              aria-label="Previous page"
            >
              <span class="material-symbols-outlined">chevron_left</span>
            </button>

            <ng-container *ngFor="let item of visiblePages">
              <span *ngIf="item === '...'" class="page-ellipsis">...</span>
              <button
                *ngIf="item !== '...'"
                type="button"
                class="page-btn"
                [class.active]="item === page"
                (click)="setPage(+item)"
              >
                {{ item }}
              </button>
            </ng-container>

            <button
              type="button"
              class="page-btn"
              [disabled]="page >= totalPages"
              (click)="setPage(page + 1)"
              aria-label="Next page"
            >
              <span class="material-symbols-outlined">chevron_right</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Duplicate-Safe Bulk Catalog Import Modal -->
      <div class="import-backdrop" *ngIf="showImportModal" (click)="!isImporting && closeImportModal()">
        <div class="import-modal" (click)="$event.stopPropagation()">
          <div class="import-header">
            <div class="import-title-group">
              <span class="material-symbols-outlined">upload_file</span>
              <div>
                <h3>Import Store Catalog</h3>
                <p>Bulk upload categories, products, and security-scanned product images with automatic duplicate checks.</p>
              </div>
            </div>
            <button type="button" class="import-close" [disabled]="isImporting" (click)="closeImportModal()">✕</button>
          </div>

          <div class="import-body">
            <!-- Format Guide & Downloadable Templates -->
            <div class="guide-box">
              <div class="guide-top">
                <span class="guide-label">
                  <span class="material-symbols-outlined">menu_book</span>
                  <span>Templates &amp; Format Guide</span>
                </span>
                <div class="guide-actions">
                  <button type="button" class="btn-mini" (click)="downloadCsvTemplate()">
                    <span class="material-symbols-outlined">download</span> CSV Template
                  </button>
                  <button type="button" class="btn-mini" (click)="downloadJsonTemplate()">
                    <span class="material-symbols-outlined">download</span> JSON Template
                  </button>
                  <button type="button" class="btn-mini" (click)="copyAiFormatPrompt()">
                    <span class="material-symbols-outlined">content_copy</span> Copy AI Prompt
                  </button>
                  <button type="button" class="btn-mini" (click)="showFormatGuide = !showFormatGuide">
                    <span class="material-symbols-outlined">{{ showFormatGuide ? 'expand_less' : 'help' }}</span>
                    {{ showFormatGuide ? 'Hide Guide' : 'View Guide' }}
                  </button>
                </div>
              </div>

              <div class="guide-details" *ngIf="showFormatGuide">
                <p><strong>Supported files:</strong> <code>.csv</code> (Excel / Google Sheets) or <code>.json</code>.</p>
                <ul>
                  <li><strong>Required columns:</strong> <code>Category</code>, <code>Title</code>, <code>Price</code> (numbers only, e.g. <code>7.90</code> — currency comes from System Settings).</li>
                  <li><strong>Optional columns:</strong> <code>Description</code>, <code>ImageFileName</code> (e.g. <code>item1.jpg</code>), <code>Attributes</code> (pipe-separated, e.g. <code>Vegetarian|Gluten-Free</code>), <code>TrackInventory</code> (<code>true</code>/<code>false</code>), <code>StockQuantity</code>.</li>
                  <li><strong>Attaching images:</strong> Put the exact filename in <code>ImageFileName</code>, then choose your local images folder in Step 2 — files are matched automatically and uploaded to cloud storage.</li>
                  <li><strong>Converting a PDF / HTML / Photo menu:</strong> Click <em>Copy AI Prompt</em>, paste it with your menu into any AI assistant, save its JSON output, and upload it here.</li>
                </ul>
              </div>
            </div>

            <!-- Step 1: CSV or JSON File -->
            <div class="import-step">
              <label class="step-label">1. Select Catalog File (.csv or .json) *</label>
              <div class="file-pick-row">
                <button type="button" class="btn-pick" [disabled]="isImporting" (click)="jsonFileInput.click()">
                  <span class="material-symbols-outlined">description</span>
                  <span>{{ importJsonFileName || 'Choose catalog.csv or catalog.json' }}</span>
                </button>
                <input #jsonFileInput type="file" accept=".json,.csv,application/json,text/csv" (change)="onImportJsonSelected($event)" style="display:none;" />
              </div>
              <div class="preview-pills" *ngIf="importPayload">
                <span class="pill-blue">{{ importPayload.categories.length }} Categories</span>
                <span class="pill-blue">{{ importPayload.products.length }} Products</span>
                <span class="pill-slate">{{ importImageRefCount }} Image Reference(s)</span>
              </div>
            </div>

            <!-- Step 2: Optional Local Images Folder -->
            <div class="import-step">
              <label class="step-label">2. Select Product Images Folder (Optional)</label>
              <div class="file-pick-row">
                <button type="button" class="btn-pick" [disabled]="isImporting" (click)="imgFolderInput.click()">
                  <span class="material-symbols-outlined">folder_open</span>
                  <span>{{ localImageMap.size > 0 ? (localImageMap.size + ' local image(s) loaded') : 'Choose Images Folder' }}</span>
                </button>
                <input #imgFolderInput type="file" webkitdirectory multiple (change)="onImportImagesFolderSelected($event)" style="display:none;" />
              </div>
              <p class="step-hint" *ngIf="importPayload && localImageMap.size > 0">
                Matched <strong>{{ matchedLocalImagesCount }}</strong> of {{ importImageRefCount }} product image references. Every image is security-scanned and uploaded to Cloudflare R2 / your custom storage.
              </p>
              <p class="step-hint" *ngIf="!importPayload || localImageMap.size === 0">
                Optional — pick your local folder (e.g. <code>*_files</code>) to automatically upload and attach matching product images.
              </p>
            </div>

            <!-- Step 3: Duplicate Policy -->
            <div class="import-step">
              <label class="step-label">3. Duplicate Handling Policy</label>
              <select [(ngModel)]="importDuplicateMode" [disabled]="isImporting" class="import-select">
                <option value="skip">Skip Duplicates (Recommended — reuses existing categories, never duplicates products)</option>
                <option value="update">Update Existing Products (reuses existing categories, updates price/description/image of matches)</option>
              </select>
            </div>

            <!-- Live Progress -->
            <div class="import-progress" *ngIf="isImporting">
              <div class="progress-text">{{ importProgressLabel }}</div>
              <div class="progress-track">
                <div class="progress-fill" [style.width.%]="importProgressPercent"></div>
              </div>
            </div>

            <!-- Final Summary Report -->
            <div class="import-result" *ngIf="importResult">
              <div class="import-success-head">
                <span class="material-symbols-outlined">check_circle</span>
                <h4>{{ importWarnings.length > 0 ? 'Import Completed with Notes' : 'Import Successful' }}</h4>
              </div>
              <div class="result-grid">
                <div class="res-box"><strong>{{ importResult.categoriesCreated }}</strong><span>Categories Created</span></div>
                <div class="res-box"><strong>{{ importResult.categoriesReused }}</strong><span>Categories Reused</span></div>
                <div class="res-box"><strong>{{ importResult.productsCreated }}</strong><span>Products Created</span></div>
                <div class="res-box"><strong>{{ importResult.productsUpdated }}</strong><span>Products Updated</span></div>
                <div class="res-box"><strong>{{ importResult.productsSkipped }}</strong><span>Duplicates Skipped</span></div>
                <div class="res-box"><strong>{{ importImagesUploaded }}</strong><span>Images Uploaded</span></div>
              </div>
              <div class="warn-list" *ngIf="importWarnings.length > 0">
                <strong>Notes / Warnings ({{ importWarnings.length }}):</strong>
                <ul>
                  <li *ngFor="let w of importWarnings.slice(0, 8)">{{ w }}</li>
                </ul>
              </div>
            </div>
          </div>

          <div class="import-footer">
            <ng-container *ngIf="!importResult; else importDoneFooter">
              <button type="button" class="btn btn-outline" [disabled]="isImporting" (click)="closeImportModal()">Cancel</button>
              <button
                type="button"
                class="btn btn-primary"
                [disabled]="isImporting || !importPayload"
                (click)="runCatalogImport()"
              >
                <span class="material-symbols-outlined">cloud_upload</span>
                <span>{{ isImporting ? 'Importing...' : 'Start Duplicate-Safe Import' }}</span>
              </button>
            </ng-container>
            <ng-template #importDoneFooter>
              <button type="button" class="btn btn-primary" (click)="closeImportModal()">
                <span class="material-symbols-outlined">check</span>
                <span>Close</span>
              </button>
            </ng-template>
          </div>
        </div>
      </div>

      <!-- RESTOCK / IN-HOUSE USAGE / STOCK ADJUST MODAL -->
      <div class="import-backdrop" *ngIf="stockModalProduct">
        <div class="import-modal" style="max-width: 520px;">
          <div class="import-header">
            <div style="display:flex; align-items:center; gap:10px;">
              <span class="material-symbols-outlined" style="color:#0050e5;">inventory</span>
              <div>
                <h2 style="margin:0; font-size:17px;">Stock &amp; In-House Usage</h2>
                <p style="margin:2px 0 0; font-size:12.5px; color:#64748b;">{{ stockModalProduct.title }} (Current: {{ stockModalProduct.stockQuantity }})</p>
              </div>
            </div>
            <button type="button" class="btn-close-modal" (click)="stockModalProduct = null">✕</button>
          </div>
          <div class="import-body" style="display:flex; flex-direction:column; gap:12px;">
            <div>
              <label class="step-label">Movement Type *</label>
              <select [(ngModel)]="stockForm.movementType" class="import-select">
                <option value="RestockPurchase">Restock Purchase (+ Add Stock)</option>
                <option value="InHouseUsage">In-House / Staff Usage (- Deduct Stock)</option>
                <option value="Spoilage">Spoilage / Damaged (- Deduct Stock)</option>
                <option value="Adjustment">Manual Stock Adjustment</option>
              </select>
            </div>
            <div>
              <label class="step-label">Quantity (Units) *</label>
              <input type="number" min="1" [(ngModel)]="stockForm.quantity" class="import-select" />
            </div>
            <ng-container *ngIf="stockForm.movementType === 'RestockPurchase'">
              <div>
                <label class="step-label">
                  Total Pack / Carton Buying Cost ({{ currencySymbol }})
                  <small *ngIf="stockForm.totalPurchaseCost > 0 && stockForm.quantity > 0" style="color:#059669; font-weight:700;">
                    = {{ currencySymbol }}{{ (stockForm.totalPurchaseCost / stockForm.quantity) | number:'1.2-2' }}/unit
                  </small>
                </label>
                <input type="number" min="0" step="0.01" [(ngModel)]="stockForm.totalPurchaseCost" placeholder="e.g. 12.00 for 1 carton of 48" class="import-select" />
              </div>
              <label style="display:flex; align-items:center; gap:8px; font-size:12.5px; color:#334155;">
                <input type="checkbox" [(ngModel)]="stockForm.updateCostPrice" />
                <span>Update product Buying Price ({{ currencySymbol }}/unit) from this purchase</span>
              </label>
              <div>
                <label class="step-label">Paid From (Funding Source)</label>
                <select [(ngModel)]="stockForm.fundingSource" class="import-select">
                  <option value="CashDrawer">Cash Drawer (Till)</option>
                  <option value="Bank">Business Bank Account</option>
                  <option value="OwnerCapital">Owner Capital / Pocket</option>
                </select>
              </div>
            </ng-container>
            <div *ngIf="stockForm.movementType === 'Adjustment'">
              <label style="display:flex; align-items:center; gap:8px; font-size:12.5px; color:#334155;">
                <input type="checkbox" [(ngModel)]="stockForm.isDecrease" />
                <span>Deduct quantity instead of adding</span>
              </label>
            </div>
            <div>
              <label class="step-label">Notes / Supplier / Reason</label>
              <input type="text" [(ngModel)]="stockForm.notes" placeholder="e.g. Restock from wholesaler / Staff usage" class="import-select" />
            </div>
          </div>
          <div class="import-footer">
            <button type="button" class="btn btn-outline" (click)="stockModalProduct = null">Cancel</button>
            <button type="button" class="btn btn-primary" [disabled]="savingStock" (click)="submitStockAdjustment()">
              <span>{{ savingStock ? 'Saving...' : 'Record Movement' }}</span>
            </button>
          </div>
        </div>
      </div>

      <!-- INVENTORY MOVEMENT LEDGER MODAL -->
      <div class="import-backdrop" *ngIf="showLedgerModal">
        <div class="import-modal" style="max-width: 920px;">
          <div class="import-header">
            <div style="display:flex; align-items:center; gap:10px;">
              <span class="material-symbols-outlined" style="color:#0050e5;">receipt_long</span>
              <div>
                <h2 style="margin:0; font-size:17px;">Inventory Movement Ledger</h2>
                <p style="margin:2px 0 0; font-size:12.5px; color:#64748b;">Audit every stock change against Online/POS Orders, Restocks, In-House Usage &amp; Spoilage.</p>
              </div>
            </div>
            <button type="button" class="btn-close-modal" (click)="showLedgerModal = false">✕</button>
          </div>
          <div class="import-body">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; margin-bottom:12px;">
              <select [(ngModel)]="ledgerTypeFilter" (change)="loadLedger()" class="select-filter">
                <option value="">All Movement Types</option>
                <option value="OrderSale">Online Order Sales</option>
                <option value="PosSale">Counter POS Sales</option>
                <option value="RestockPurchase">Restock Purchases</option>
                <option value="InHouseUsage">In-House Usage</option>
                <option value="Spoilage">Spoilage / Damaged</option>
                <option value="RefundRestock">Refund Restocks</option>
              </select>
              <span class="muted" style="font-size:12.5px;">Showing latest {{ ledgerItems.length }} of {{ ledgerTotal }} movements</span>
            </div>
            <div class="table-scroll-wrap" style="max-height: 420px; overflow-y: auto; border: 1px solid #e2e8f0; border-radius: 10px;">
              <table class="data-table" style="min-width: 720px;">
                <thead>
                  <tr>
                    <th>Date (UTC)</th>
                    <th>Product</th>
                    <th>Type</th>
                    <th style="text-align:center;">Qty</th>
                    <th style="text-align:center;">After</th>
                    <th style="text-align:right;">Cost</th>
                    <th>Order / Source</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody>
                  <tr *ngFor="let m of ledgerItems">
                    <td style="font-size:12px; color:#64748b;">{{ m.createdAtUtc | date:'dd MMM HH:mm' }}</td>
                    <td style="font-weight:600;">{{ m.productTitle }}</td>
                    <td><span class="cat-badge">{{ m.movementType }}</span></td>
                    <td style="text-align:center; font-weight:800;" [style.color]="m.quantityDelta >= 0 ? '#16a34a' : '#dc2626'">
                      {{ m.quantityDelta >= 0 ? ('+' + m.quantityDelta) : m.quantityDelta }}
                    </td>
                    <td style="text-align:center; font-weight:700;">{{ m.stockAfter }}</td>
                    <td style="text-align:right;">{{ currencySymbol }}{{ m.totalCost | number:'1.2-2' }}</td>
                    <td style="font-size:12px;">{{ m.referenceOrderNumber || m.fundingSource || '—' }}</td>
                    <td style="font-size:12px; color:#475569;">{{ m.notes || '—' }}</td>
                  </tr>
                  <tr *ngIf="ledgerItems.length === 0">
                    <td colspan="8" style="text-align:center; padding:32px; color:#64748b;">No inventory movements recorded yet.</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <div class="import-footer">
            <button type="button" class="btn btn-primary" (click)="showLedgerModal = false">Close</button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .products-page { display: flex; flex-direction: column; gap: 20px; width: 100%; }
    
    .filter-tabs-bar {
      display: flex; align-items: center; gap: 6px; background: #ffffff;
      border: 1px solid #e2e8f0; border-radius: 12px; padding: 6px;
      width: 100%; box-sizing: border-box;
    }
    .tab-scroll-btn {
      display: inline-flex; align-items: center; justify-content: center;
      width: 32px; height: 32px; flex-shrink: 0; border-radius: 8px;
      border: 1px solid #e2e8f0; background: #f8fafc; color: #475569;
      cursor: pointer; transition: all 0.15s; outline: none;
    }
    .tab-scroll-btn:hover { color: #0050e5; border-color: #0050e5; background: rgba(0,80,229,0.06); }
    .tab-scroll-btn .material-symbols-outlined { font-size: 18px; }
    .filter-tabs {
      display: flex; flex-wrap: nowrap; align-items: center; gap: 6px;
      flex: 1; min-width: 0; overflow-x: auto; scroll-behavior: smooth;
      -webkit-overflow-scrolling: touch; scrollbar-width: none; padding: 2px 0;
    }
    .filter-tabs::-webkit-scrollbar { display: none; }
    .filter-tab {
      display: inline-flex; align-items: center; gap: 7px; padding: 8px 14px;
      border: 1px solid transparent; background: transparent; border-radius: 8px;
      font-size: 13px; font-weight: 500; color: #475569; cursor: pointer;
      white-space: nowrap; flex-shrink: 0; outline: none; transition: all 0.16s ease;
    }
    .filter-tab:hover { color: #0f172a; background: #f1f5f9; }
    .filter-tab:focus-visible { box-shadow: 0 0 0 2px rgba(0,80,229,0.3); }
    .filter-tab.active {
      color: #ffffff; background: #0050e5; border-color: #0050e5; font-weight: 600;
      box-shadow: 0 2px 6px rgba(0,80,229,0.22);
    }
    .tab-icon { font-size: 17px; flex-shrink: 0; }
    .count-pill {
      font-size: 11px; font-weight: 600; padding: 1px 7px; border-radius: 999px;
      background: #f1f5f9; color: #475569; line-height: 1.4;
    }
    .filter-tab.active .count-pill { background: rgba(255,255,255,0.22); color: #ffffff; }
    @media (max-width: 768px) {
      .tab-scroll-btn { display: none; }
      .filter-tabs-bar { padding: 6px 8px; }
    }

    .toolbar-card {
      display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap;
      background: #ffffff; padding: 16px; border-radius: 10px; border: 1px solid #e2e8f0;
    }
    .search-box {
      display: flex; align-items: center; position: relative; flex: 1; min-width: 280px; max-width: 480px;
    }
    .search-icon { position: absolute; left: 12px; color: #94a3b8; font-size: 20px; pointer-events: none; }
    .search-input {
      width: 100%; padding: 9px 36px 9px 38px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; outline: none;
    }
    .search-input:focus { border-color: #0050e5; box-shadow: 0 0 0 3px rgba(0,80,229,0.12); }
    .clear-search { position: absolute; right: 10px; background: none; border: none; color: #94a3b8; cursor: pointer; }

    .toolbar-actions { display: flex; align-items: center; gap: 10px; }
    .select-filter { padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; outline: none; background: #fff; }

    .table-container { background: #ffffff; border-radius: 10px; border: 1px solid #e2e8f0; overflow: hidden; }
    .table-scroll-wrap { width: 100%; overflow-x: auto; -webkit-overflow-scrolling: touch; }
    .data-table { width: 100%; border-collapse: collapse; text-align: left; }
    .data-table th { background: #f8fafc; padding: 12px 16px; font-size: 12px; font-weight: 600; color: #475569; text-transform: uppercase; letter-spacing: 0.5px; border-bottom: 1px solid #e2e8f0; white-space: nowrap; }
    .data-table td { padding: 14px 16px; border-bottom: 1px solid #f1f5f9; font-size: 14px; color: #1e293b; vertical-align: middle; }
    .data-table tr:hover { background: #f8fafc; }
    .archived-row { opacity: 0.65; background: #fafafa; }
    .sn-cell { text-align: center; font-size: 13px; font-weight: 600; color: #64748b; font-variant-numeric: tabular-nums; }

    .thumb-box {
      width: 48px; height: 48px; border-radius: 8px; background: #f1f5f9; overflow: hidden; display: flex; align-items: center; justify-content: center;
    }
    .thumb-img { width: 100%; height: 100%; object-fit: cover; }
    .thumb-placeholder { color: #94a3b8; font-size: 24px; }

    .product-title-row { display: flex; align-items: center; gap: 8px; }
    .product-title-link { font-weight: 600; color: #0f172a; text-decoration: none; }
    .product-title-link:hover { color: #0050e5; text-decoration: underline; }
    .badge-featured { font-size: 10px; font-weight: 700; background: #fef3c7; color: #b45309; padding: 2px 6px; border-radius: 4px; }

    .product-subtext { display: flex; align-items: center; gap: 12px; font-size: 12px; color: #64748b; margin-top: 3px; }
    .sku-tag { font-family: monospace; background: #f1f5f9; padding: 1px 6px; border-radius: 4px; }
    .scheduled-tag { display: inline-flex; align-items: center; gap: 4px; color: #8b5cf6; }
    .micro-icon { font-size: 13px; }

    .type-pill {
      display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 20px; font-size: 12px; font-weight: 600;
    }
    .type-icon { font-size: 14px; }
    .type-0 { background: #e0e7ff; color: #4338ca; } /* Software */
    .type-1 { background: #dcfce7; color: #15803d; } /* Service */
    .type-2 { background: #fef3c7; color: #b45309; } /* Physical */
    .type-3 { background: #f3e8ff; color: #7e22ce; } /* Subscription */

    .cat-badge { font-size: 12px; color: #475569; background: #f8fafc; padding: 3px 8px; border-radius: 4px; border: 1px solid #e2e8f0; }

    .price-val { font-weight: 700; color: #0f172a; font-size: 14px; }
    .compare-price { font-size: 11px; color: #94a3b8; text-decoration: line-through; }

    .stock-indicator { font-size: 12px; font-weight: 600; color: #16a34a; }
    .stock-indicator.low-stock { color: #dc2626; }
    .unlimited-stock { font-size: 12px; color: #64748b; }
    .orders-count { font-size: 11px; color: #64748b; display: flex; align-items: center; justify-content: center; gap: 3px; margin-top: 3px; }

    .status-pill {
      display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 12px; font-size: 11px; font-weight: 600;
    }
    .status-dot { width: 6px; height: 6px; border-radius: 50%; }
    .status-1 { background: #ecfdf5; color: #047857; } .status-1 .status-dot { background: #10b981; } /* Published */
    .status-0 { background: #f1f5f9; color: #475569; } .status-0 .status-dot { background: #94a3b8; } /* Draft */
    .status-2 { background: #f5f3ff; color: #6d28d9; } .status-2 .status-dot { background: #8b5cf6; } /* Scheduled */
    .status-3 { background: #fef2f2; color: #b91c1c; } .status-3 .status-dot { background: #ef4444; } /* Archived */

    .actions-group { display: flex; align-items: center; justify-content: flex-end; gap: 6px; }
    .btn-action {
      display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 6px;
      color: #64748b; text-decoration: none; transition: all 0.15s; border: 1px solid #e2e8f0; background: #fff;
    }
    .btn-view:hover { color: #0050e5; border-color: #0050e5; background: rgba(0,80,229,0.05); }
    .btn-edit:hover { color: #0050e5; border-color: #0050e5; background: rgba(0,80,229,0.05); }
    .btn-delete:hover { color: #ef4444; border-color: #ef4444; background: #fef2f2; }

    .sort-layout-bar {
      display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px;
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 14px;
    }
    .sort-layout-left { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
    .sort-layout-right { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
    .btn-sort-cats {
      display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; border-radius: 8px;
      border: 1px solid #cbd5e1; background: #f8fafc; color: #0f172a; font-size: 12.5px; font-weight: 700; cursor: pointer;
    }
    .btn-sort-cats.active, .btn-sort-cats:hover { border-color: #0050e5; color: #0050e5; background: rgba(0,80,229,0.06); }
    .btn-sort-cats .material-symbols-outlined { font-size: 17px; }
    .sort-hint-text { font-size: 12px; color: #64748b; }
    .cols-picker { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 600; color: #334155; }
    .cols-select {
      padding: 5px 10px; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff;
      font-size: 12.5px; font-weight: 700; color: #0f172a; cursor: pointer;
    }
    .cat-sort-panel {
      background: #ffffff; border: 1px solid #bfdbfe; border-radius: 12px; padding: 14px 16px;
      box-shadow: 0 4px 14px rgba(0,80,229,0.06);
    }
    .cat-sort-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 12px; }
    .cat-sort-list { display: grid; grid-template-columns: repeat(auto-fill, minmax(270px, 1fr)); gap: 8px; }
    .cat-sort-row {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      padding: 8px 10px; border: 1px solid #e2e8f0; border-radius: 9px; background: #f8fafc; cursor: grab;
    }
    .cat-sort-row.dragging { opacity: 0.5; border-color: #0050e5; }
    .cat-sort-left { display: flex; align-items: center; gap: 7px; min-width: 0; font-size: 13px; color: #0f172a; }
    .order-cell-wrap { display: inline-flex; align-items: center; justify-content: center; gap: 4px; }
    .drag-grip { font-size: 17px; color: #94a3b8; cursor: grab; }
    .sort-num-badge {
      display: inline-flex; align-items: center; justify-content: center; min-width: 24px; height: 24px; padding: 0 6px;
      border-radius: 6px; background: #eff6ff; color: #0050e5; font-size: 12px; font-weight: 800;
    }
    .sort-arrows { display: inline-flex; align-items: center; gap: 2px; }
    .btn-arrow {
      width: 24px; height: 24px; padding: 0; border-radius: 6px; border: 1px solid #e2e8f0;
      background: #fff; color: #475569; display: inline-flex; align-items: center; justify-content: center; cursor: pointer;
    }
    .btn-arrow:hover:not(:disabled) { border-color: #0050e5; color: #0050e5; background: #eff6ff; }
    .btn-arrow:disabled { opacity: 0.35; cursor: not-allowed; }
    .btn-arrow .material-symbols-outlined { font-size: 15px; }
    tr.dragging-row { opacity: 0.5; background: #eff6ff; }
    .btn-feature-toggle {
      display: inline-flex; align-items: center; gap: 3px; padding: 2px 8px; border-radius: 999px;
      border: 1px solid #e2e8f0; background: #f8fafc; color: #64748b; font-size: 11px; font-weight: 700; cursor: pointer;
    }
    .btn-feature-toggle .material-symbols-outlined { font-size: 14px; }
    .btn-feature-toggle:hover { border-color: #f59e0b; color: #b45309; background: #fffbeb; }
    .btn-feature-toggle.is-featured { border-color: #fbbf24; background: #fef3c7; color: #b45309; }

    .loading-state, .empty-state { text-align: center; padding: 48px 16px; color: #64748b; }
    .empty-icon { font-size: 48px; color: #94a3b8; margin-bottom: 8px; }
    .spinner { width: 32px; height: 32px; border: 3px solid #e2e8f0; border-top-color: #0050e5; border-radius: 50%; animation: spin 0.8s linear infinite; margin: 0 auto 12px; }
    @keyframes spin { to { transform: rotate(360deg); } }

    .pagination-bar {
      display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px;
      padding: 14px 18px; background: #ffffff; border-top: 1px solid #e2e8f0;
      font-size: 13px; color: #64748b;
    }
    .page-size-control {
      display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap;
    }
    .page-size-select {
      padding: 6px 10px; border: 1px solid #cbd5e1; border-radius: 8px;
      background: #ffffff; color: #0f172a; font-size: 13px; font-weight: 500;
      outline: none; cursor: pointer;
    }
    .page-size-select:focus { border-color: #0050e5; box-shadow: 0 0 0 3px rgba(0,80,229,0.12); }
    .page-range-sep { color: #cbd5e1; }
    .page-range-text { color: #64748b; font-size: 12.5px; }
    .page-nav { display: inline-flex; align-items: center; gap: 6px; }
    .page-btn {
      display: inline-flex; align-items: center; justify-content: center;
      min-width: 34px; height: 34px; padding: 0 8px; border-radius: 8px;
      border: 1px solid #e2e8f0; background: #ffffff; color: #334155;
      font-size: 13px; font-weight: 600; cursor: pointer; outline: none; transition: all 0.15s;
    }
    .page-btn:hover:not(:disabled):not(.active) { border-color: #0050e5; color: #0050e5; background: rgba(0,80,229,0.04); }
    .page-btn.active { background: #0050e5; border-color: #0050e5; color: #ffffff; }
    .page-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .page-btn .material-symbols-outlined { font-size: 18px; }
    .page-ellipsis { padding: 0 4px; color: #94a3b8; font-weight: 600; }

    .import-backdrop { position: fixed; inset: 0; background: rgba(15,23,42,0.55); display: flex; align-items: center; justify-content: center; z-index: 2100; padding: 16px; }
    .import-modal { background: #fff; border-radius: 14px; width: 100%; max-width: 620px; max-height: 90vh; overflow-y: auto; box-shadow: 0 20px 50px rgba(15,23,42,0.25); display: flex; flex-direction: column; }
    .import-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 18px 22px; border-bottom: 1px solid #e2e8f0; }
    .import-title-group { display: flex; align-items: flex-start; gap: 10px; }
    .import-title-group .material-symbols-outlined { color: #0050e5; font-size: 26px; margin-top: 2px; }
    .import-title-group h3 { margin: 0 0 3px; font-size: 17px; font-weight: 700; color: #0f172a; }
    .import-title-group p { margin: 0; font-size: 12.5px; color: #64748b; }
    .import-close { background: none; border: none; font-size: 18px; color: #64748b; cursor: pointer; }
    .import-body { padding: 18px 22px; display: flex; flex-direction: column; gap: 16px; }
    .guide-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px 14px; }
    .guide-top { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    .guide-label { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 700; color: #0f172a; }
    .guide-label .material-symbols-outlined { font-size: 18px; color: #0050e5; }
    .guide-actions { display: flex; gap: 6px; flex-wrap: wrap; }
    .btn-mini { display: inline-flex; align-items: center; gap: 4px; padding: 5px 9px; border-radius: 6px; border: 1px solid #cbd5e1; background: #fff; color: #334155; font-size: 11.5px; font-weight: 600; cursor: pointer; }
    .btn-mini:hover { border-color: #0050e5; color: #0050e5; }
    .btn-mini .material-symbols-outlined { font-size: 14px; }
    .guide-details { margin-top: 10px; padding-top: 10px; border-top: 1px dashed #cbd5e1; font-size: 12px; color: #475569; line-height: 1.5; }
    .guide-details p { margin: 0 0 6px; }
    .guide-details ul { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; }
    .guide-details code { background: #e2e8f0; padding: 1px 5px; border-radius: 4px; font-size: 11px; color: #0f172a; }
    .import-step { display: flex; flex-direction: column; gap: 6px; }
    .step-label { font-size: 13px; font-weight: 700; color: #1e293b; }
    .file-pick-row { display: flex; align-items: center; gap: 10px; }
    .btn-pick { display: inline-flex; align-items: center; gap: 8px; padding: 9px 14px; border: 1px dashed #94a3b8; border-radius: 8px; background: #f8fafc; color: #0050e5; font-size: 13px; font-weight: 600; cursor: pointer; }
    .btn-pick:hover:not(:disabled) { border-color: #0050e5; background: rgba(0,80,229,0.05); }
    .preview-pills { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
    .pill-blue { background: rgba(0,80,229,0.08); color: #0050e5; font-size: 12px; font-weight: 700; padding: 3px 10px; border-radius: 999px; }
    .pill-slate { background: #f1f5f9; color: #475569; font-size: 12px; font-weight: 600; padding: 3px 10px; border-radius: 999px; }
    .step-hint { margin: 2px 0 0; font-size: 12px; color: #64748b; }
    .import-select { padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; color: #0f172a; background: #fff; }
    .import-progress { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; }
    .progress-text { font-size: 12.5px; font-weight: 600; color: #0050e5; margin-bottom: 6px; }
    .progress-track { height: 8px; background: #e2e8f0; border-radius: 999px; overflow: hidden; }
    .progress-fill { height: 100%; background: #0050e5; transition: width 0.2s; }
    .import-result { background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 10px; padding: 14px; }
    .import-success-head { display: flex; align-items: center; gap: 8px; margin: 0 0 10px; color: #166534; }
    .import-success-head .material-symbols-outlined { font-size: 20px; color: #16a34a; }
    .import-result h4 { margin: 0; font-size: 14px; font-weight: 700; color: #166534; }
    .result-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
    .res-box { background: #fff; border: 1px solid #dcfce7; border-radius: 8px; padding: 8px; text-align: center; }
    .res-box strong { display: block; font-size: 18px; color: #0f172a; }
    .res-box span { font-size: 11px; color: #64748b; }
    .warn-list { margin-top: 10px; font-size: 12px; color: #92400e; background: #fef3c7; padding: 8px 10px; border-radius: 8px; }
    .warn-list ul { margin: 4px 0 0; padding-left: 18px; }
    .import-footer { display: flex; justify-content: flex-end; gap: 10px; padding: 14px 22px; border-top: 1px solid #e2e8f0; background: #f8fafc; border-radius: 0 0 14px 14px; }
  `]
})
export class ProductsListComponent implements OnInit {
  @ViewChild('tabsScroll') tabsScrollRef?: ElementRef<HTMLDivElement>;

  products: any[] = [];
  categories: any[] = [];
  totalCount = 0;
  allProductsCount = 0;
  page = 1;
  pageSize = 25;
  pageSizeOptions = [10, 15, 25, 50, 100, 500];
  searchQuery = '';
  selectedType: number | null = null;
  selectedCategory: string | null = null;
  selectedCategoryName = '';
  selectedStockFilter = '';
  selectedStatus: number | null = null;
  isLoading = false;
  currencyCode = '';
  currencySymbol = '';
  enabledProductTypes: number[] = [2];
  storeProductsPerRow = 4;
  menuProductsPerRow = 2;
  showCategorySortPanel = false;
  isSavingSort = false;
  draggedProductIndex: number | null = null;
  draggedCategoryIndex: number | null = null;
  stockModalProduct: any = null;
  savingStock = false;
  stockForm: any = {
    movementType: 'RestockPurchase',
    quantity: 1,
    totalPurchaseCost: null,
    updateCostPrice: true,
    fundingSource: 'CashDrawer',
    isDecrease: false,
    notes: ''
  };
  showLedgerModal = false;
  ledgerItems: any[] = [];
  ledgerTotal = 0;
  ledgerTypeFilter = '';
  Math = Math;

  get canReorderProducts(): boolean {
    return !this.searchQuery.trim()
      && this.selectedType === null
      && !this.selectedStockFilter
      && this.selectedStatus === null;
  }

  get totalPages(): number {
    return Math.max(1, Math.ceil(this.totalCount / this.pageSize));
  }

  get visiblePages(): Array<number | '...'> {
    const total = this.totalPages;
    const current = this.page;
    if (total <= 7) {
      return Array.from({ length: total }, (_, idx) => idx + 1);
    }
    const pages: Array<number | '...'> = [1];
    if (current > 3) pages.push('...');
    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);
    for (let p = start; p <= end; p++) pages.push(p);
    if (current < total - 2) pages.push('...');
    pages.push(total);
    return pages;
  }

  get showTypeFilter(): boolean {
    return this.enabledProductTypes.length > 1;
  }

  isTypeEnabled(type: number): boolean {
    return this.enabledProductTypes.includes(type);
  }

  headerButtons: PageHeaderButton[] = [
    {
      text: 'New Product',
      icon: 'add',
      routerLink: '/store/console/products/create',
      isPrimary: true
    },
    {
      text: 'Import Catalog',
      icon: 'upload_file',
      action: () => this.openImportModal()
    },
    {
      text: 'Categories',
      icon: 'category',
      routerLink: '/store/console/categories'
    }
  ];

  showImportModal = false;
  showFormatGuide = false;
  isImporting = false;
  importJsonFileName = '';
  importPayload: { categories: any[]; products: any[] } | null = null;
  importDuplicateMode: 'skip' | 'update' = 'skip';
  localImageMap = new Map<string, File>();
  importProgressLabel = '';
  importProgressPercent = 0;
  importImagesUploaded = 0;
  importWarnings: string[] = [];
  importResult: any = null;

  get importImageRefCount(): number {
    if (!this.importPayload) return 0;
    return this.importPayload.products.filter(p => !!p?.imageFileName).length;
  }

  get matchedLocalImagesCount(): number {
    if (!this.importPayload || this.localImageMap.size === 0) return 0;
    return this.importPayload.products.filter(p => p?.imageFileName && this.localImageMap.has(String(p.imageFileName).toLowerCase())).length;
  }

  constructor(private api: ApiService, private toast: ToastService, private route: ActivatedRoute) {}

  ngOnInit(): void {
    this.loadCategories();
    this.route.queryParams.subscribe(p => {
      if (p['search'] !== undefined) this.searchQuery = String(p['search']);
      if (p['categoryId']) {
        this.selectedCategory = String(p['categoryId']);
        this.selectedCategoryName = '';
      } else if (p['categoryName']) {
        this.selectedCategoryName = String(p['categoryName']);
        this.selectedCategory = null;
      } else {
        this.selectedCategory = null;
        this.selectedCategoryName = '';
      }
      if (p['status'] !== undefined && p['status'] !== '') {
        const parsed = Number(p['status']);
        this.selectedStatus = isNaN(parsed) ? null : parsed;
      } else {
        this.selectedStatus = null;
      }
      this.selectedStockFilter = p['stockFilter'] ? String(p['stockFilter']) : '';
      this.page = 1;
      this.loadProducts();
    });
  }

  loadCategories(): void {
    this.api.get<any>('ProductsApi/categories').subscribe({
      next: (res) => {
        this.categories = res?.data || [];
        if (this.allProductsCount === 0 && this.categories.length > 0) {
          this.allProductsCount = this.categories.reduce((sum, c) => sum + (Number(c?.productCount) || 0), 0);
        }
        if (this.selectedCategoryName && !this.selectedCategory) {
          const match = this.categories.find(c => (c.title || '').toLowerCase() === this.selectedCategoryName.toLowerCase());
          if (match) this.selectedCategory = match.id;
        }
      }
    });
  }

  loadProducts(): void {
    this.isLoading = true;
    let url = `ProductsApi?page=${this.page}&pageSize=${this.pageSize}`;
    if (this.searchQuery) url += `&search=${encodeURIComponent(this.searchQuery.trim())}`;
    if (this.selectedType !== null) url += `&type=${this.selectedType}`;
    if (this.selectedCategory) url += `&categoryId=${this.selectedCategory}`;
    else if (this.selectedCategoryName) url += `&categoryName=${encodeURIComponent(this.selectedCategoryName)}`;
    if (this.selectedStockFilter) url += `&stockFilter=${encodeURIComponent(this.selectedStockFilter)}`;
    if (this.selectedStatus !== null) url += `&status=${this.selectedStatus}`;

    const isUnfiltered = !this.searchQuery.trim()
      && this.selectedType === null
      && this.selectedCategory === null
      && !this.selectedCategoryName
      && !this.selectedStockFilter
      && this.selectedStatus === null;

    this.api.get<any>(url).subscribe({
      next: (res) => {
        this.isLoading = false;
        this.products = res?.data?.items || [];
        this.totalCount = res?.data?.totalCount || 0;
        if (isUnfiltered) {
          this.allProductsCount = this.totalCount;
        }
        this.currencyCode = res?.data?.currencyCode || '';
        this.currencySymbol = res?.data?.currencySymbol || '';
        if (Array.isArray(res?.data?.enabledProductTypes) && res.data.enabledProductTypes.length > 0) {
          this.enabledProductTypes = res.data.enabledProductTypes;
        }
        if (res?.data?.displayConfig) {
          this.storeProductsPerRow = Number(res.data.displayConfig.storeProductsPerRow) || 4;
          this.menuProductsPerRow = Number(res.data.displayConfig.menuProductsPerRow) || 2;
        }
      },
      error: () => {
        this.isLoading = false;
      }
    });
  }

  scrollTabs(delta: number): void {
    const el = this.tabsScrollRef?.nativeElement;
    if (el) el.scrollBy({ left: delta, behavior: 'smooth' });
  }

  onFilterChanged(): void {
    this.page = 1;
    this.loadProducts();
  }

  onPageSizeChange(): void {
    this.page = 1;
    this.loadProducts();
  }

  filterByCategory(categoryId: string | null): void {
    this.selectedCategory = categoryId;
    this.selectedCategoryName = '';
    this.page = 1;
    this.loadProducts();
  }

  filterByType(type: number | null): void {
    this.selectedType = type;
    this.page = 1;
    this.loadProducts();
  }

  resetFilters(): void {
    this.searchQuery = '';
    this.selectedType = null;
    this.selectedCategory = null;
    this.selectedCategoryName = '';
    this.selectedStockFilter = '';
    this.selectedStatus = null;
    this.page = 1;
    this.loadProducts();
  }

  setPage(p: number): void {
    if (p < 1 || p > this.totalPages || p === this.page) return;
    this.page = p;
    this.loadProducts();
  }

  getTypeIcon(type: number): string {
    switch (type) {
      case 0: return 'terminal'; // Software
      case 1: return 'handshake'; // Service
      case 2: return 'inventory_2'; // Physical
      case 3: return 'autorenew'; // Subscription
      default: return 'category';
    }
  }

  openImportModal(): void {
    this.showImportModal = true;
    this.importResult = null;
    this.importWarnings = [];
    this.importProgressPercent = 0;
    this.importProgressLabel = '';
  }

  closeImportModal(): void {
    this.showImportModal = false;
  }

  onImportJsonSelected(event: any): void {
    const file: File | undefined = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const isCsv = file.name.toLowerCase().endsWith('.csv');
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const text = String(reader.result || '');
        const parsed = isCsv ? this.parseCsvCatalog(text) : JSON.parse(text);
        const categories = Array.isArray(parsed?.categories) ? parsed.categories : [];
        const products = Array.isArray(parsed?.products) ? parsed.products : [];
        if (categories.length === 0 && products.length === 0) {
          this.toast.error('File contains no valid categories or products.');
          return;
        }
        this.importJsonFileName = file.name;
        this.importPayload = { categories, products };
        this.importResult = null;
        this.importWarnings = [];
      } catch {
        this.toast.error('Unable to parse file. Download the CSV or JSON template to verify the format.');
      }
    };
    reader.readAsText(file);
  }

  private parseCsvCatalog(csvText: string): { categories: any[]; products: any[] } {
    const rows: string[][] = [];
    let currentRow: string[] = [];
    let currentVal = '';
    let inQuotes = false;

    for (let i = 0; i < csvText.length; i++) {
      const ch = csvText[i];
      const next = csvText[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') { currentVal += '"'; i++; }
        else if (ch === '"') { inQuotes = false; }
        else { currentVal += ch; }
      } else {
        if (ch === '"') { inQuotes = true; }
        else if (ch === ',') { currentRow.push(currentVal.trim()); currentVal = ''; }
        else if (ch === '\r' || ch === '\n') {
          if (ch === '\r' && next === '\n') i++;
          currentRow.push(currentVal.trim());
          if (currentRow.some(v => v.length > 0)) rows.push(currentRow);
          currentRow = [];
          currentVal = '';
        } else { currentVal += ch; }
      }
    }
    if (currentVal.length > 0 || currentRow.length > 0) {
      currentRow.push(currentVal.trim());
      if (currentRow.some(v => v.length > 0)) rows.push(currentRow);
    }

    if (rows.length < 2) return { categories: [], products: [] };

    const headers = rows[0].map(h => h.replace(/^\uFEFF/, '').trim().toLowerCase());
    const col = (name: string) => headers.findIndex(h => h === name);
    const idxCat = col('category');
    const idxTitle = col('title') >= 0 ? col('title') : col('name');
    const idxDesc = col('description') >= 0 ? col('description') : col('shortdescription');
    const idxPrice = col('price');
    const idxImg = col('imagefilename') >= 0 ? col('imagefilename') : col('image');
    const idxAttrs = col('attributes');
    const idxTrack = col('trackinventory');
    const idxStock = col('stockquantity');
    const idxSku = col('sku');

    const catMap = new Map<string, any>();
    const products: any[] = [];

    for (let r = 1; r < rows.length; r++) {
      const vals = rows[r];
      const title = idxTitle >= 0 ? (vals[idxTitle] || '').trim() : '';
      if (!title) continue;

      const category = idxCat >= 0 ? (vals[idxCat] || '').trim() : '';
      if (category && !catMap.has(category.toLowerCase())) {
        catMap.set(category.toLowerCase(), {
          title: category,
          description: '',
          icon: 'category',
          sortOrder: catMap.size + 1,
          publish: true
        });
      }

      const rawPrice = idxPrice >= 0 ? (vals[idxPrice] || '0').replace(/[^0-9.]/g, '') : '0';
      const price = parseFloat(rawPrice) || 0;
      const attrsRaw = idxAttrs >= 0 ? (vals[idxAttrs] || '') : '';
      const attributes = attrsRaw ? attrsRaw.split('|').map(a => a.trim()).filter(Boolean) : [];
      const trackVal = idxTrack >= 0 ? (vals[idxTrack] || '').trim().toLowerCase() : '';

      products.push({
        category,
        title,
        shortDescription: idxDesc >= 0 ? (vals[idxDesc] || '').trim() : '',
        price,
        imageFileName: idxImg >= 0 ? (vals[idxImg] || '').trim() : '',
        sku: idxSku >= 0 ? (vals[idxSku] || '').trim() || null : null,
        trackInventory: trackVal === 'true' ? true : (trackVal === 'false' ? false : undefined),
        stockQuantity: idxStock >= 0 ? (parseInt(vals[idxStock] || '0', 10) || 0) : 0,
        attributes,
        options: [],
        publish: true
      });
    }

    return { categories: Array.from(catMap.values()), products };
  }

  downloadCsvTemplate(): void {
    const csv = [
      'Category,Title,Description,Price,ImageFileName,Attributes,TrackInventory,StockQuantity',
      'Hot Drinks,House Espresso,"Rich double-shot espresso brewed fresh",3.50,espresso.jpg,Vegan,false,0',
      'Pastries,Butter Croissant,"Flaky baked pastry made daily",4.20,croissant.jpg,Vegetarian|Contains Dairy,true,20'
    ].join('\n');
    this.triggerFileDownload('store-catalog-template.csv', csv, 'text/csv;charset=utf-8;');
  }

  downloadJsonTemplate(): void {
    const sample = {
      categories: [
        { title: 'Hot Drinks', description: 'Freshly prepared hot beverages', icon: 'local_cafe', sortOrder: 1, publish: true },
        { title: 'Pastries', description: 'Baked goods and snacks', icon: 'bakery_dining', sortOrder: 2, publish: true }
      ],
      products: [
        {
          category: 'Hot Drinks',
          title: 'House Espresso',
          shortDescription: 'Rich double-shot espresso brewed fresh.',
          price: 3.50,
          imageFileName: 'espresso.jpg',
          trackInventory: false,
          attributes: ['Vegan'],
          options: [{ group: 'Size', choices: ['Single', 'Double'], extraPrice: 0.80 }],
          publish: true
        }
      ]
    };
    this.triggerFileDownload('store-catalog-template.json', JSON.stringify(sample, null, 2), 'application/json');
  }

  copyAiFormatPrompt(): void {
    const prompt = [
      'Convert the menu/product list below into valid JSON using this exact schema (output JSON only, no markdown):',
      '{',
      '  "categories": [{ "title": "Category Name", "description": "", "icon": "category", "sortOrder": 1, "publish": true }],',
      '  "products": [{',
      '    "category": "Category Name",',
      '    "title": "Product Name",',
      '    "shortDescription": "Short description",',
      '    "price": 9.99,',
      '    "imageFileName": "",',
      '    "trackInventory": false,',
      '    "attributes": ["Vegetarian"],',
      '    "options": [{ "group": "Size", "choices": ["Regular", "Large"], "extraPrice": 1.50 }],',
      '    "publish": true',
      '  }]',
      '}',
      'Rules: price must be a plain number without currency symbols; preserve all categories in order; remove duplicate items.'
    ].join('\n');

    navigator.clipboard?.writeText(prompt).then(
      () => this.toast.success('AI conversion prompt copied! Paste it with any menu/PDF into an AI tool to generate catalog.json.'),
      () => this.toast.error('Could not copy to clipboard.')
    );
  }

  private triggerFileDownload(fileName: string, content: string, mime: string): void {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  }

  onImportImagesFolderSelected(event: any): void {
    const files: File[] = Array.from(event.target.files || []);
    event.target.value = '';
    this.localImageMap.clear();
    for (const f of files) {
      const ext = f.name.split('.').pop()?.toLowerCase() || '';
      if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) {
        this.localImageMap.set(f.name.toLowerCase(), f);
      }
    }
  }

  async runCatalogImport(): Promise<void> {
    if (!this.importPayload) return;

    this.isImporting = true;
    this.importResult = null;
    this.importWarnings = [];
    this.importImagesUploaded = 0;
    this.importProgressPercent = 5;

    try {
      // 1. Upload unique matched local images through security-scanned Cloudflare R2 / Tenant BYOS pipeline
      const uploadedUrlCache = new Map<string, { url: string; key: string }>();
      const uniqueFilesToUpload: Array<{ key: string; file: File }> = [];
      const seenKeys = new Set<string>();

      for (const prod of this.importPayload.products) {
        const fname = prod?.imageFileName ? String(prod.imageFileName).toLowerCase() : '';
        if (fname && !seenKeys.has(fname) && this.localImageMap.has(fname)) {
          seenKeys.add(fname);
          uniqueFilesToUpload.push({ key: fname, file: this.localImageMap.get(fname)! });
        }
      }

      const totalUploads = uniqueFilesToUpload.length;
      for (let i = 0; i < totalUploads; i++) {
        const entry = uniqueFilesToUpload[i];
        this.importProgressLabel = `Scanning & uploading image ${i + 1} of ${totalUploads}: ${entry.file.name}`;
        this.importProgressPercent = Math.round(5 + ((i + 1) / Math.max(1, totalUploads)) * 75);

        const fd = new FormData();
        fd.append('file', entry.file, entry.file.name);
        fd.append('folder', 'store-products');

        try {
          const res: any = await firstValueFrom(this.api.post<any>('ProductsApi/upload-media', fd));
          if (res?.data?.url) {
            uploadedUrlCache.set(entry.key, { url: res.data.url, key: res.data.key || '' });
            this.importImagesUploaded++;
          } else {
            this.importWarnings.push(`Image '${entry.file.name}' skipped: ${res?.message || 'upload returned no URL'}`);
          }
        } catch (uploadErr: any) {
          const errDetail = uploadErr?.error?.message || uploadErr?.message || `HTTP ${uploadErr?.status || 'error'}`;
          this.importWarnings.push(`Image '${entry.file.name}' skipped: ${errDetail}`);
        }
      }

      // 2. Build duplicate-safe bulk import payload with resolved CDN URLs
      this.importProgressLabel = `Importing ${this.importPayload.categories.length} categories & ${this.importPayload.products.length} products...`;
      this.importProgressPercent = 90;

      const productsToImport = this.importPayload.products.map((p: any) => {
        const fname = p?.imageFileName ? String(p.imageFileName).toLowerCase() : '';
        const uploaded = fname ? uploadedUrlCache.get(fname) : undefined;
        return {
          category: p.category,
          title: p.title,
          shortDescription: p.shortDescription,
          fullDescription: p.fullDescription,
          price: Number(p.price) || 0,
          compareAtPrice: p.compareAtPrice ?? null,
          sku: p.sku ?? null,
          coverImageUrl: uploaded?.url || p.coverImageUrl || null,
          coverImageKey: uploaded?.key || p.coverImageKey || null,
          trackInventory: p.trackInventory,
          stockQuantity: p.stockQuantity ?? 0,
          attributes: Array.isArray(p.attributes) ? p.attributes : [],
          options: Array.isArray(p.options) ? p.options : [],
          publish: p.publish !== false
        };
      });

      const bulkRes: any = await firstValueFrom(this.api.post<any>('ProductsApi/bulk-import', {
        duplicateMode: this.importDuplicateMode,
        categories: this.importPayload.categories,
        products: productsToImport
      }));

      this.importProgressPercent = 100;
      this.importProgressLabel = 'Import complete!';
      this.importResult = bulkRes?.data || null;
      if (Array.isArray(bulkRes?.data?.warnings)) {
        this.importWarnings.push(...bulkRes.data.warnings);
      }

      this.toast.success(bulkRes?.message || 'Catalog imported successfully.');
      this.loadCategories();
      this.loadProducts();
    } catch (err: any) {
      this.toast.error(err?.error?.message || 'Bulk catalog import failed.');
    } finally {
      this.isImporting = false;
    }
  }

  toggleCategorySortPanel(): void {
    this.showCategorySortPanel = !this.showCategorySortPanel;
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
  }

  onProductDragStart(index: number): void {
    if (!this.canReorderProducts) return;
    this.draggedProductIndex = index;
  }

  onProductDrop(targetIndex: number): void {
    if (!this.canReorderProducts || this.draggedProductIndex === null || this.draggedProductIndex === targetIndex) {
      this.draggedProductIndex = null;
      return;
    }
    const moved = this.products.splice(this.draggedProductIndex, 1)[0];
    this.products.splice(targetIndex, 0, moved);
    this.draggedProductIndex = null;
    this.persistProductSortOrder();
  }

  moveProduct(index: number, delta: number): void {
    if (!this.canReorderProducts) return;
    const next = index + delta;
    if (next < 0 || next >= this.products.length) return;
    const copy = [...this.products];
    const [item] = copy.splice(index, 1);
    copy.splice(next, 0, item);
    this.products = copy;
    this.persistProductSortOrder();
  }

  private persistProductSortOrder(): void {
    // Re-number visible items sequentially without duplicates based on their current slot ranks
    const sortedSlots = this.products
      .map((p, idx) => Number(p.sortOrder) || ((this.page - 1) * this.pageSize + idx + 1))
      .sort((a, b) => a - b);
    this.products.forEach((p, idx) => {
      p.sortOrder = sortedSlots[idx];
    });

    this.isSavingSort = true;
    const orderedProductIds = this.products.map(p => p.id);
    this.api.put<any>('ProductsApi/sort-order', { orderedProductIds }).subscribe({
      next: () => {
        this.isSavingSort = false;
        this.toast.success('Product order saved.');
      },
      error: (err) => {
        this.isSavingSort = false;
        this.toast.error(err?.error?.message || 'Unable to save product order.');
        this.loadProducts();
      }
    });
  }

  onCategoryDragStart(index: number): void {
    this.draggedCategoryIndex = index;
  }

  onCategoryDrop(targetIndex: number): void {
    if (this.draggedCategoryIndex === null || this.draggedCategoryIndex === targetIndex) {
      this.draggedCategoryIndex = null;
      return;
    }
    const moved = this.categories.splice(this.draggedCategoryIndex, 1)[0];
    this.categories.splice(targetIndex, 0, moved);
    this.draggedCategoryIndex = null;
    this.persistCategorySortOrder();
  }

  moveCategory(index: number, delta: number): void {
    const next = index + delta;
    if (next < 0 || next >= this.categories.length) return;
    const copy = [...this.categories];
    const [item] = copy.splice(index, 1);
    copy.splice(next, 0, item);
    this.categories = copy;
    this.persistCategorySortOrder();
  }

  private persistCategorySortOrder(): void {
    this.categories.forEach((c, idx) => {
      c.sortOrder = idx + 1;
    });
    this.isSavingSort = true;
    const orderedCategoryIds = this.categories.map(c => c.id);
    this.api.put<any>('ProductsApi/categories/sort-order', { orderedCategoryIds }).subscribe({
      next: () => {
        this.isSavingSort = false;
        this.toast.success('Category order saved.');
      },
      error: (err) => {
        this.isSavingSort = false;
        this.toast.error(err?.error?.message || 'Unable to save category order.');
        this.loadCategories();
      }
    });
  }

  toggleFeatured(product: any): void {
    if (!product?.id) return;
    const nextVal = !product.isFeatured;
    product.isFeatured = nextVal;
    this.api.put<any>(`ProductsApi/${product.id}/featured`, { isFeatured: nextVal }).subscribe({
      next: () => {
        this.toast.success(nextVal ? `"${product.title}" marked as Featured.` : `"${product.title}" removed from Featured.`);
        this.loadProducts();
      },
      error: (err) => {
        product.isFeatured = !nextVal;
        this.toast.error(err?.error?.message || 'Unable to update Featured status.');
      }
    });
  }

  saveDisplaySettings(): void {
    this.api.put<any>('ProductsApi/display-settings', {
      storeProductsPerRow: this.storeProductsPerRow,
      menuProductsPerRow: this.menuProductsPerRow
    }).subscribe({
      next: () => {
        this.toast.success(`Grid updated: Store ${this.storeProductsPerRow}/row, Menu ${this.menuProductsPerRow}/row.`);
      },
      error: (err) => {
        this.toast.error(err?.error?.message || 'Unable to save layout settings.');
      }
    });
  }

  openStockModal(product: any): void {
    this.stockModalProduct = product;
    this.stockForm = {
      movementType: 'RestockPurchase',
      quantity: 1,
      totalPurchaseCost: null,
      updateCostPrice: true,
      fundingSource: 'CashDrawer',
      isDecrease: false,
      notes: ''
    };
  }

  submitStockAdjustment(): void {
    if (!this.stockModalProduct?.id || !this.stockForm.quantity || this.stockForm.quantity <= 0) {
      this.toast.warning('Enter a valid quantity.');
      return;
    }
    this.savingStock = true;
    this.api.post<any>('ProductsApi/inventory-adjust', {
      productId: this.stockModalProduct.id,
      movementType: this.stockForm.movementType,
      quantity: Number(this.stockForm.quantity),
      totalPurchaseCost: this.stockForm.totalPurchaseCost !== null && this.stockForm.totalPurchaseCost !== '' ? Number(this.stockForm.totalPurchaseCost) : null,
      updateCostPrice: !!this.stockForm.updateCostPrice,
      fundingSource: this.stockForm.fundingSource,
      isDecrease: !!this.stockForm.isDecrease,
      notes: this.stockForm.notes
    }).subscribe({
      next: () => {
        this.savingStock = false;
        this.stockModalProduct = null;
        this.toast.success('Inventory movement recorded.');
        this.loadProducts();
      },
      error: (err) => {
        this.savingStock = false;
        this.toast.error(err?.error?.message || 'Unable to record stock movement.');
      }
    });
  }

  openLedgerModal(): void {
    this.showLedgerModal = true;
    this.loadLedger();
  }

  loadLedger(): void {
    let url = 'ProductsApi/inventory-movements?page=1&pageSize=50&includeSales=true';
    if (this.ledgerTypeFilter) url += `&movementType=${encodeURIComponent(this.ledgerTypeFilter)}`;
    this.api.get<any>(url).subscribe({
      next: (res) => {
        this.ledgerItems = res?.data?.items || [];
        this.ledgerTotal = res?.data?.totalCount || 0;
      }
    });
  }
}
