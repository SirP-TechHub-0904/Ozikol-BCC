import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { PageHeaderComponent, PageHeaderButton } from '../../../shared/components/page-header/page-header.component';

@Component({
  selector: 'app-product-details',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, PageHeaderComponent],
  template: `
    <div class="details-page">
      <app-page-header
        eyebrow="STORE"
        icon="inventory_2"
        [title]="product?.title || 'Product Details'"
        [subtitle]="product?.category?.title ? ('Category: ' + product.category.title + ' · ' + getStatusLabel(product?.publishStatus)) : 'Review product media, pricing, options, channels, and related items.'"
        [buttons]="headerButtons"
      ></app-page-header>

      <div *ngIf="isLoading" class="loading-card">
        <div class="spinner"></div>
        <span>Loading product details...</span>
      </div>

      <div *ngIf="!isLoading && !product" class="empty-card">
        <span class="material-symbols-outlined empty-icon">error_outline</span>
        <h3>{{ loadError ? 'Unable to load product details' : 'Product not found' }}</h3>
        <p>{{ loadError || 'This product may have been removed or is no longer available.' }}</p>
        <a routerLink="/products/console" class="btn btn-primary btn-sm">Back to Products</a>
      </div>

      <ng-container *ngIf="!isLoading && product">
        <div class="details-grid">
          <!-- Left Main Column: Media, Description, Options -->
          <div class="left-col">
            <!-- Media Gallery Card (Vertical Thumb Rail + Hover Zoom + Default Picker + Video View) -->
            <div class="card">
              <div class="media-card-head">
                <div class="card-head" style="margin-bottom: 0; border-bottom: none; padding-bottom: 0;">
                  <span class="material-symbols-outlined">photo_library</span>
                  <h3>Product Media</h3>
                </div>
                <div class="media-upload-btns">
                  <button type="button" class="btn-mini-media" [disabled]="isUploadingImages" (click)="addImagesInput.click()">
                    <span class="material-symbols-outlined">add_photo_alternate</span>
                    <span>{{ isUploadingImages ? 'Uploading...' : 'Add Images' }}</span>
                  </button>
                  <input #addImagesInput type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" (change)="onAddImagesSelected($event)" style="display:none;" />

                  <button type="button" class="btn-mini-media" [disabled]="isUploadingVideo" (click)="addVideoInput.click()">
                    <span class="material-symbols-outlined">videocam</span>
                    <span>{{ isUploadingVideo ? 'Uploading...' : (product.demoVideoUrl ? 'Replace Video' : 'Upload Video') }}</span>
                  </button>
                  <input #addVideoInput type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" (change)="onVideoFileSelected($event)" style="display:none;" />
                </div>
              </div>

              <div class="gallery-showcase">
                <!-- Left Vertical Thumbnail Rail (Horizontal on mobile) -->
                <div class="vertical-rail">
                  <button
                    type="button"
                    *ngFor="let img of galleryImages; let idx = index"
                    class="rail-thumb"
                    [class.active]="activeMediaMode === 'image' && activeImageUrl === img"
                    (click)="selectImage(img)"
                    [title]="idx === 0 ? 'Default Cover Image' : 'Product Image ' + (idx + 1)"
                  >
                    <img [src]="img" [alt]="product.title" />
                    <span *ngIf="img === product.coverImageUrl" class="rail-default-tag">Default</span>
                  </button>

                  <!-- Video Thumbnail Tile -->
                  <button
                    type="button"
                    *ngIf="product.demoVideoUrl"
                    class="rail-thumb rail-video-tile"
                    [class.active]="activeMediaMode === 'video'"
                    (click)="selectVideo()"
                    title="Watch Product Video"
                  >
                    <span class="material-symbols-outlined">play_circle</span>
                    <span>Video</span>
                  </button>

                  <!-- Inline Add Image Tile -->
                  <button
                    type="button"
                    class="rail-thumb rail-add-tile"
                    [disabled]="isUploadingImages || isUploadingVideo"
                    (click)="addImagesInput.click()"
                    title="Add Product Images or Video"
                  >
                    <span class="material-symbols-outlined">add</span>
                    <span>Add</span>
                  </button>
                </div>

                <!-- Main Interactive Stage (Hover Zoom + Prev/Next Arrows + Video Player) -->
                <div class="main-stage-col">
                  <div
                    class="main-media-stage"
                    [class.zoomable]="activeMediaMode === 'image' && !!activeImageUrl"
                    [class.is-zoomed]="isZooming"
                    (mousemove)="onStageMouseMove($event)"
                    (mouseenter)="onStageMouseEnter()"
                    (mouseleave)="onStageMouseLeave()"
                  >
                    <video
                      *ngIf="activeMediaMode === 'video' && product.demoVideoUrl"
                      [src]="product.demoVideoUrl"
                      controls
                      class="stage-video"
                    ></video>

                    <img
                      *ngIf="activeMediaMode === 'image' && activeImageUrl"
                      [src]="activeImageUrl"
                      [alt]="product.title"
                      class="main-media-img"
                      [style.transform]="isZooming ? 'scale(2.15)' : 'scale(1)'"
                      [style.transformOrigin]="zoomOrigin"
                    />

                    <div *ngIf="activeMediaMode === 'image' && !activeImageUrl" class="media-empty">
                      <span class="material-symbols-outlined">image</span>
                      <span>No cover image uploaded</span>
                      <button type="button" class="btn-mini-media" style="margin-top:6px;" (click)="addImagesInput.click()">
                        <span class="material-symbols-outlined">add_photo_alternate</span>
                        <span>Upload First Image</span>
                      </button>
                    </div>

                    <span class="zoom-hint-pill" *ngIf="activeMediaMode === 'image' && activeImageUrl && !isZooming">
                      <span class="material-symbols-outlined">zoom_in</span>
                      <span>Hover to zoom</span>
                    </span>

                    <!-- Carousel Arrows -->
                    <button
                      *ngIf="totalMediaSlots > 1"
                      type="button"
                      class="stage-nav-btn prev"
                      (click)="$event.stopPropagation(); stepMedia(-1)"
                      aria-label="Previous media"
                    >
                      <span class="material-symbols-outlined">chevron_left</span>
                    </button>
                    <button
                      *ngIf="totalMediaSlots > 1"
                      type="button"
                      class="stage-nav-btn next"
                      (click)="$event.stopPropagation(); stepMedia(1)"
                      aria-label="Next media"
                    >
                      <span class="material-symbols-outlined">chevron_right</span>
                    </button>
                  </div>

                  <!-- Media Controls Bar (Set as Default / Remove) -->
                  <div class="media-action-bar" *ngIf="activeImageUrl || (activeMediaMode === 'video' && product.demoVideoUrl)">
                    <ng-container *ngIf="activeMediaMode === 'image' && activeImageUrl">
                      <span *ngIf="activeImageUrl === product.coverImageUrl" class="default-indicator">
                        <span class="material-symbols-outlined">check_circle</span>
                        <span>Default Cover Image</span>
                      </span>
                      <button
                        *ngIf="activeImageUrl !== product.coverImageUrl"
                        type="button"
                        class="btn-set-default"
                        [disabled]="isSavingMedia"
                        (click)="setAsDefaultImage(activeImageUrl)"
                      >
                        <span class="material-symbols-outlined">star</span>
                        <span>Set as Default Cover</span>
                      </button>
                      <button
                        type="button"
                        class="btn-remove-media"
                        [disabled]="isSavingMedia"
                        (click)="removeCurrentImage()"
                      >
                        <span class="material-symbols-outlined">delete</span>
                        <span>Remove Image</span>
                      </button>
                    </ng-container>

                    <ng-container *ngIf="activeMediaMode === 'video' && product.demoVideoUrl">
                      <span class="default-indicator">
                        <span class="material-symbols-outlined">videocam</span>
                        <span>Product Video</span>
                      </span>
                      <button
                        type="button"
                        class="btn-remove-media"
                        [disabled]="isSavingMedia"
                        (click)="removeVideo()"
                      >
                        <span class="material-symbols-outlined">delete</span>
                        <span>Remove Video</span>
                      </button>
                    </ng-container>
                  </div>
                </div>
              </div>
            </div>

            <!-- Descriptions & Attributes (Short Summary + Full Description + Read More Modal) -->
            <div class="card">
              <div class="card-head">
                <span class="material-symbols-outlined">description</span>
                <h3>Description &amp; Attributes</h3>
              </div>

              <div class="desc-section">
                <div class="sub-label">Short Summary / Tagline</div>
                <p *ngIf="product.shortDescription" class="short-desc clamped-2">{{ product.shortDescription }}</p>
                <p *ngIf="!product.shortDescription" class="muted-text">No short summary added yet.</p>
              </div>

              <div class="desc-section">
                <div class="sub-label">Full Product Description</div>
                <div *ngIf="product.fullDescription" class="full-desc clamped-3" [innerHTML]="product.fullDescription"></div>
                <p *ngIf="!product.fullDescription" class="muted-text">
                  No full description added yet.
                  <a [routerLink]="['/products/console/edit', product.id]" class="inline-edit-link">Add full description</a>
                </p>
              </div>

              <div class="read-more-row" *ngIf="hasExpandableDescription">
                <button type="button" class="btn-read-more" (click)="showDescriptionModal = true">
                  <span>Read more</span>
                  <span class="material-symbols-outlined">open_in_full</span>
                </button>
              </div>

              <div class="desc-section" *ngIf="parsedAttributes.length > 0">
                <div class="sub-label">Attributes &amp; Tags</div>
                <div class="chip-list">
                  <span class="attr-chip" *ngFor="let attr of parsedAttributes">{{ attr }}</span>
                </div>
              </div>

              <div class="desc-section" *ngIf="parsedOptions.length > 0">
                <div class="sub-label">Customizable Options &amp; Add-ons</div>
                <div class="options-list">
                  <div class="option-row" *ngFor="let opt of parsedOptions">
                    <div class="option-group-name">
                      <strong>{{ opt.group || opt.name }}</strong>
                      <span *ngIf="opt.extraPrice" class="extra-price">+{{ currencySymbol }}{{ opt.extraPrice | number:'1.2-2' }}</span>
                    </div>
                    <div class="chip-list">
                      <span class="choice-chip" *ngFor="let ch of (opt.choices || [])">{{ ch }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Right Sidebar Column: Pricing, Inventory, Channels, Metadata -->
          <div class="right-col">
            <!-- Commercial & Pricing Card -->
            <div class="card">
              <div class="card-head">
                <span class="material-symbols-outlined">sell</span>
                <h3>Pricing &amp; Status</h3>
              </div>

              <div class="price-banner">
                <div class="price-main">{{ currencySymbol }}{{ product.price | number:'1.2-2' }}</div>
                <div class="price-compare" *ngIf="product.compareAtPrice">
                  {{ currencySymbol }}{{ product.compareAtPrice | number:'1.2-2' }}
                </div>
              </div>

              <div class="kv-list">
                <div class="kv-row">
                  <span class="kv-key">Status</span>
                  <span class="status-pill" [ngClass]="'status-' + product.publishStatus">
                    <span class="status-dot"></span>
                    <span>{{ getStatusLabel(product.publishStatus) }}</span>
                  </span>
                </div>
                <div class="kv-row">
                  <span class="kv-key">Category</span>
                  <span class="kv-val">{{ product.category?.title || 'Uncategorized' }}</span>
                </div>
                <div class="kv-row">
                  <span class="kv-key">Total Orders</span>
                  <span class="kv-val"><strong>{{ orderCount }}</strong> order(s)</span>
                </div>
                <div class="kv-row" *ngIf="product.isFeatured">
                  <span class="kv-key">Visibility</span>
                  <span class="featured-pill">Featured on Storefront</span>
                </div>
                <div class="kv-row" *ngIf="product.sku">
                  <span class="kv-key">SKU</span>
                  <code class="meta-code">{{ product.sku }}</code>
                </div>
                <div class="kv-row" *ngIf="product.barcode">
                  <span class="kv-key">Barcode</span>
                  <code class="meta-code">{{ product.barcode }}</code>
                </div>
                <div class="kv-row" *ngIf="product.weightKg">
                  <span class="kv-key">Weight</span>
                  <span class="kv-val">{{ product.weightKg }} kg</span>
                </div>
              </div>
            </div>

            <!-- Availability & Sales Channels -->
            <div class="card">
              <div class="card-head">
                <span class="material-symbols-outlined">local_shipping</span>
                <h3>Availability &amp; Channels</h3>
              </div>

              <div class="kv-list">
                <div class="kv-row">
                  <span class="kv-key">Stock Mode</span>
                  <span class="kv-val" *ngIf="product.trackInventory">
                    <strong>{{ product.stockQuantity }}</strong> in stock
                    <span *ngIf="isFoodAndBeverage" class="muted-note">(Already made / zero wait)</span>
                  </span>
                  <span class="kv-val" *ngIf="!product.trackInventory">
                    {{ isFoodAndBeverage ? 'Made-to-Order / Available' : 'Unlimited / Available' }}
                  </span>
                </div>
              </div>

              <div class="channels-grid">
                <div class="channel-badge" *ngIf="enableDelivery" [class.enabled]="product.availableForDelivery">
                  <span class="material-symbols-outlined">{{ product.availableForDelivery ? 'check_circle' : 'cancel' }}</span>
                  <span>Delivery</span>
                </div>
                <div class="channel-badge" *ngIf="enablePickup" [class.enabled]="product.availableForPickup">
                  <span class="material-symbols-outlined">{{ product.availableForPickup ? 'check_circle' : 'cancel' }}</span>
                  <span>Click &amp; Collect</span>
                </div>
                <div class="channel-badge" *ngIf="enableCounterSales" [class.enabled]="product.availableForPos">
                  <span class="material-symbols-outlined">{{ product.availableForPos ? 'check_circle' : 'cancel' }}</span>
                  <span>Counter POS</span>
                </div>
              </div>
            </div>

            <!-- Metadata Card -->
            <div class="card">
              <div class="card-head">
                <span class="material-symbols-outlined">link</span>
                <h3>Storefront &amp; Metadata</h3>
              </div>
              <div class="kv-list">
                <div class="kv-row">
                  <span class="kv-key">Public URL</span>
                  <code class="meta-code">/store/product/{{ product.slug }}</code>
                </div>
                <div class="kv-row" *ngIf="product.tags">
                  <span class="kv-key">Tags</span>
                  <span class="kv-val">{{ product.tags }}</span>
                </div>
                <div class="kv-row">
                  <span class="kv-key">Created</span>
                  <span class="kv-val">{{ product.createdAtUtc | date:'medium' }}</span>
                </div>
                <div class="kv-row" *ngIf="product.updatedAtUtc">
                  <span class="kv-key">Last Updated</span>
                  <span class="kv-val">{{ product.updatedAtUtc | date:'medium' }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Related / Suggested Add-On Products Section (Search + Checkboxes + Instant Save) -->
        <div class="card related-card">
          <div class="related-head">
            <div class="card-head" style="margin-bottom: 0; border-bottom: none; padding-bottom: 0;">
              <span class="material-symbols-outlined">hub</span>
              <div>
                <h3>Related &amp; Suggested Add-On Products</h3>
                <p class="related-sub">
                  Check the exact items customers should be offered when ordering this product (e.g., dips, sides, drinks, or accessories). Only checked items will appear — no unrelated suggestions.
                </p>
              </div>
            </div>
            <button
              type="button"
              class="btn btn-primary btn-sm"
              [disabled]="isSavingRelated || !hasRelatedChanges"
              (click)="saveRelatedProducts()"
            >
              <span class="material-symbols-outlined">save</span>
              <span>{{ isSavingRelated ? 'Saving...' : 'Save Related Products' }}</span>
            </button>
          </div>

          <!-- Currently Checked Summary Chips -->
          <div class="selected-strip" *ngIf="selectedRelatedIds.length > 0">
            <span class="selected-label">Checked ({{ selectedRelatedIds.length }}/12):</span>
            <div class="selected-chips">
              <div class="sel-chip" *ngFor="let item of selectedRelatedItems">
                <img *ngIf="item.coverImageUrl" [src]="item.coverImageUrl" [alt]="item.title" class="sel-chip-img" />
                <a [routerLink]="['/products/console/details', item.id]" class="sel-chip-link">{{ item.title }}</a>
                <span class="sel-chip-price">{{ currencySymbol }}{{ item.price | number:'1.2-2' }}</span>
                <button type="button" class="sel-chip-remove" (click)="toggleRelatedId(item.id)" title="Uncheck">
                  <span class="material-symbols-outlined">close</span>
                </button>
              </div>
            </div>
          </div>

          <div *ngIf="selectedRelatedIds.length === 0" class="none-selected-banner">
            <span class="material-symbols-outlined">info</span>
            <span>No related add-on products checked yet. Search or filter by category below and check items to offer alongside this product.</span>
          </div>

          <!-- Search + Category Filter + Checkbox List -->
          <div class="picker-toolbar">
            <div class="picker-search-wrap">
              <span class="material-symbols-outlined">search</span>
              <input
                type="text"
                [(ngModel)]="relatedSearch"
                placeholder="Search products to add as checkbox options..."
                class="picker-search-input"
              />
              <button *ngIf="relatedSearch" type="button" class="picker-clear" (click)="relatedSearch = ''">✕</button>
            </div>
            <select [(ngModel)]="relatedCategoryFilter" class="picker-cat-select">
              <option value="">All Categories</option>
              <option *ngFor="let c of allCategories" [value]="c.title">{{ c.title }}</option>
            </select>
            <label class="only-checked-toggle">
              <input type="checkbox" [(ngModel)]="showOnlyChecked" />
              <span>Show checked only</span>
            </label>
          </div>

          <div class="checkbox-catalog-grid" *ngIf="filteredPickerProducts.length > 0">
            <label
              class="check-prod-row"
              *ngFor="let p of filteredPickerProducts"
              [class.checked]="isRelatedChecked(p.id)"
            >
              <input
                type="checkbox"
                [checked]="isRelatedChecked(p.id)"
                (change)="toggleRelatedId(p.id)"
              />
              <div class="cp-thumb">
                <img *ngIf="p.coverImageUrl" [src]="p.coverImageUrl" [alt]="p.title" />
                <span *ngIf="!p.coverImageUrl" class="material-symbols-outlined">inventory_2</span>
              </div>
              <div class="cp-info">
                <div class="cp-title">{{ p.title }}</div>
                <div class="cp-meta">{{ p.categoryTitle }} · <strong>{{ currencySymbol }}{{ p.price | number:'1.2-2' }}</strong></div>
              </div>
            </label>
          </div>

          <div *ngIf="filteredPickerProducts.length === 0" class="muted-text" style="padding: 12px 0;">
            No products match your search filter.
          </div>
        </div>

        <!-- Full Product Description Modal -->
        <div class="desc-modal-backdrop" *ngIf="showDescriptionModal" (click)="showDescriptionModal = false">
          <div class="desc-modal" (click)="$event.stopPropagation()">
            <div class="desc-modal-head">
              <div>
                <span class="desc-modal-eyebrow">{{ product.category?.title || 'Product' }}</span>
                <h3>{{ product.title }}</h3>
              </div>
              <button type="button" class="desc-modal-close" (click)="showDescriptionModal = false" aria-label="Close">✕</button>
            </div>
            <div class="desc-modal-body">
              <div class="desc-section" *ngIf="product.shortDescription">
                <div class="sub-label">Short Description</div>
                <p class="short-desc">{{ product.shortDescription }}</p>
              </div>
              <div class="desc-section" *ngIf="product.fullDescription">
                <div class="sub-label">Full Description</div>
                <div class="full-desc" [innerHTML]="product.fullDescription"></div>
              </div>
              <div class="desc-section" *ngIf="parsedAttributes.length > 0">
                <div class="sub-label">Attributes &amp; Tags</div>
                <div class="chip-list">
                  <span class="attr-chip" *ngFor="let attr of parsedAttributes">{{ attr }}</span>
                </div>
              </div>
            </div>
            <div class="desc-modal-foot">
              <button type="button" class="btn btn-primary btn-sm" (click)="showDescriptionModal = false">Close</button>
            </div>
          </div>
        </div>
      </ng-container>
    </div>
  `,
  styles: [`
    .details-page { display: flex; flex-direction: column; gap: 20px; width: 100%; }
    .loading-card, .empty-card {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px;
      padding: 56px 20px; text-align: center; color: #64748b;
    }
    .empty-icon { font-size: 48px; color: #94a3b8; margin-bottom: 8px; }
    .spinner { width: 32px; height: 32px; border: 3px solid #e2e8f0; border-top-color: #0050e5; border-radius: 50%; animation: spin 0.8s linear infinite; margin: 0 auto 12px; }
    @keyframes spin { to { transform: rotate(360deg); } }

    .details-grid { display: grid; grid-template-columns: minmax(0, 1.45fr) minmax(300px, 1fr); gap: 20px; align-items: start; }
    .left-col, .right-col { display: flex; flex-direction: column; gap: 20px; min-width: 0; }
    @media (max-width: 960px) { .details-grid { grid-template-columns: 1fr; } }

    .card {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px;
    }
    .card-head {
      display: flex; align-items: center; gap: 10px; padding-bottom: 12px; margin-bottom: 16px;
      border-bottom: 1px solid #f1f5f9;
    }
    .card-head .material-symbols-outlined { color: #0050e5; font-size: 21px; }
    .card-head h3 { margin: 0; font-size: 15px; font-weight: 700; color: #0f172a; }

    .media-card-head {
      display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;
      padding-bottom: 12px; margin-bottom: 16px; border-bottom: 1px solid #f1f5f9;
    }
    .media-upload-btns { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .btn-mini-media {
      display: inline-flex; align-items: center; gap: 5px; padding: 6px 11px; border-radius: 8px;
      border: 1px solid #cbd5e1; background: #ffffff; color: #334155; font-size: 12px; font-weight: 600;
      cursor: pointer; transition: all 0.15s;
    }
    .btn-mini-media:hover:not(:disabled) { border-color: #0050e5; color: #0050e5; background: rgba(0,80,229,0.04); }
    .btn-mini-media:disabled { opacity: 0.5; cursor: not-allowed; }
    .btn-mini-media .material-symbols-outlined { font-size: 16px; }

    .gallery-showcase { display: grid; grid-template-columns: 78px minmax(0, 1fr); gap: 14px; align-items: start; }
    .vertical-rail {
      display: flex; flex-direction: column; gap: 8px; max-height: 410px; overflow-y: auto;
      scrollbar-width: thin; padding-right: 2px;
    }
    @media (max-width: 640px) {
      .gallery-showcase { grid-template-columns: 1fr; }
      .vertical-rail { flex-direction: row; order: 2; max-height: none; overflow-x: auto; padding-bottom: 4px; }
    }
    .rail-thumb {
      width: 72px; height: 72px; padding: 0; border-radius: 9px; overflow: hidden; position: relative;
      border: 2px solid #e2e8f0; background: #ffffff; cursor: pointer; flex-shrink: 0;
      display: flex; flex-direction: column; align-items: center; justify-content: center; transition: all 0.15s;
    }
    .rail-thumb:hover { border-color: #94a3b8; }
    .rail-thumb.active { border-color: #0050e5; box-shadow: 0 0 0 2px rgba(0,80,229,0.2); }
    .rail-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .rail-default-tag {
      position: absolute; bottom: 0; left: 0; right: 0; background: rgba(0,80,229,0.88);
      color: #ffffff; font-size: 9.5px; font-weight: 700; text-align: center; padding: 1px 2px;
      text-transform: uppercase; letter-spacing: 0.3px;
    }
    .rail-video-tile { background: #0f172a; color: #ffffff; gap: 2px; font-size: 10.5px; font-weight: 700; }
    .rail-video-tile .material-symbols-outlined { font-size: 24px; color: #60a5fa; }
    .rail-add-tile { border-style: dashed; border-color: #cbd5e1; background: #f8fafc; color: #64748b; gap: 2px; font-size: 11px; font-weight: 600; }
    .rail-add-tile:hover { border-color: #0050e5; color: #0050e5; background: rgba(0,80,229,0.04); }
    .rail-add-tile .material-symbols-outlined { font-size: 20px; }

    .main-stage-col { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
    .main-media-stage {
      width: 100%; height: 390px; border-radius: 10px; overflow: hidden; position: relative;
      background: #f8fafc; border: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: center;
    }
    .main-media-stage.zoomable { cursor: zoom-in; }
    .main-media-stage.is-zoomed { cursor: crosshair; }
    .main-media-img {
      width: 100%; height: 100%; object-fit: contain; background: #f8fafc;
      transition: transform 0.14s ease-out; will-change: transform; pointer-events: none;
    }
    .stage-video { width: 100%; height: 100%; object-fit: contain; background: #0f172a; }
    .media-empty { display: flex; flex-direction: column; align-items: center; gap: 6px; color: #94a3b8; font-size: 13px; }
    .media-empty .material-symbols-outlined { font-size: 42px; }
    .zoom-hint-pill {
      position: absolute; bottom: 10px; right: 10px; display: inline-flex; align-items: center; gap: 4px;
      padding: 4px 9px; border-radius: 999px; background: rgba(15,23,42,0.68); color: #ffffff;
      font-size: 11px; font-weight: 600; pointer-events: none;
    }
    .zoom-hint-pill .material-symbols-outlined { font-size: 14px; }

    .stage-nav-btn {
      position: absolute; top: 50%; transform: translateY(-50%); width: 36px; height: 48px;
      border: none; border-radius: 8px; background: rgba(15,23,42,0.48); color: #ffffff;
      display: inline-flex; align-items: center; justify-content: center; cursor: pointer; transition: background 0.15s;
    }
    .stage-nav-btn:hover { background: rgba(15,23,42,0.76); }
    .stage-nav-btn.prev { left: 10px; }
    .stage-nav-btn.next { right: 10px; }
    .stage-nav-btn .material-symbols-outlined { font-size: 22px; }

    .media-action-bar {
      display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;
      padding: 8px 12px; border-radius: 8px; background: #f8fafc; border: 1px solid #e2e8f0;
    }
    .default-indicator { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 600; color: #047857; }
    .default-indicator .material-symbols-outlined { font-size: 17px; color: #10b981; }
    .btn-set-default {
      display: inline-flex; align-items: center; gap: 5px; padding: 5px 11px; border-radius: 7px;
      border: 1px solid #0050e5; background: rgba(0,80,229,0.08); color: #0050e5; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .btn-set-default:hover:not(:disabled) { background: #0050e5; color: #ffffff; }
    .btn-set-default .material-symbols-outlined { font-size: 15px; }
    .btn-remove-media {
      display: inline-flex; align-items: center; gap: 5px; padding: 5px 10px; border-radius: 7px;
      border: 1px solid #fecaca; background: #fef2f2; color: #dc2626; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .btn-remove-media:hover:not(:disabled) { background: #dc2626; color: #ffffff; border-color: #dc2626; }
    .btn-remove-media .material-symbols-outlined { font-size: 15px; }

    .sub-label { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.4px; color: #64748b; margin-bottom: 6px; }
    .desc-section { margin-bottom: 14px; }
    .desc-section:last-child { margin-bottom: 0; }
    .short-desc { margin: 0; font-size: 14px; color: #334155; line-height: 1.6; }
    .full-desc { font-size: 14px; color: #334155; line-height: 1.65; }
    .clamped-2 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .clamped-3 { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
    .read-more-row { margin-top: -4px; margin-bottom: 14px; }
    .btn-read-more {
      display: inline-flex; align-items: center; gap: 5px; padding: 5px 11px; border-radius: 7px;
      border: 1px solid rgba(0,80,229,0.25); background: rgba(0,80,229,0.06); color: #0050e5;
      font-size: 12.5px; font-weight: 600; cursor: pointer; transition: all 0.15s;
    }
    .btn-read-more:hover { background: #0050e5; color: #ffffff; border-color: #0050e5; }
    .btn-read-more .material-symbols-outlined { font-size: 15px; }

    .desc-modal-backdrop {
      position: fixed; inset: 0; background: rgba(15,23,42,0.55); display: flex; align-items: center; justify-content: center;
      z-index: 2200; padding: 16px;
    }
    .desc-modal {
      background: #ffffff; border-radius: 14px; width: 100%; max-width: 660px; max-height: 85vh;
      display: flex; flex-direction: column; overflow: hidden; box-shadow: 0 20px 50px rgba(15,23,42,0.25);
    }
    .desc-modal-head {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;
      padding: 18px 22px; border-bottom: 1px solid #e2e8f0;
    }
    .desc-modal-eyebrow { font-size: 11px; font-weight: 700; color: #0050e5; text-transform: uppercase; letter-spacing: 0.6px; }
    .desc-modal-head h3 { margin: 2px 0 0; font-size: 18px; font-weight: 700; color: #0f172a; }
    .desc-modal-close { background: none; border: none; font-size: 18px; color: #64748b; cursor: pointer; }
    .desc-modal-body { padding: 20px 22px; overflow-y: auto; flex: 1; }
    .desc-modal-foot { padding: 12px 22px; border-top: 1px solid #e2e8f0; background: #f8fafc; display: flex; justify-content: flex-end; }
    .muted-text { font-size: 13px; color: #94a3b8; margin: 0; }
    .inline-edit-link { color: #0050e5; font-weight: 600; text-decoration: none; margin-left: 4px; }
    .inline-edit-link:hover { text-decoration: underline; }
    .muted-note { font-size: 11.5px; color: #64748b; margin-left: 4px; }

    .chip-list { display: flex; flex-wrap: wrap; gap: 6px; }
    .attr-chip {
      font-size: 12px; font-weight: 600; padding: 4px 10px; border-radius: 999px;
      background: rgba(0,80,229,0.08); color: #0050e5;
    }
    .choice-chip {
      font-size: 12px; padding: 3px 9px; border-radius: 6px;
      background: #f1f5f9; color: #334155; border: 1px solid #e2e8f0;
    }
    .options-list { display: flex; flex-direction: column; gap: 10px; }
    .option-row { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; }
    .option-group-name { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; font-size: 13px; color: #0f172a; }
    .extra-price { font-size: 12px; font-weight: 700; color: #0050e5; }

    .price-banner { display: flex; align-items: baseline; gap: 10px; margin-bottom: 16px; }
    .price-main { font-size: 28px; font-weight: 800; color: #0f172a; }
    .price-compare { font-size: 15px; color: #94a3b8; text-decoration: line-through; }

    .kv-list { display: flex; flex-direction: column; gap: 10px; }
    .kv-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 13.5px; padding-bottom: 8px; border-bottom: 1px dashed #f1f5f9; }
    .kv-row:last-child { border-bottom: none; padding-bottom: 0; }
    .kv-key { color: #64748b; font-weight: 500; }
    .kv-val { color: #0f172a; font-weight: 500; text-align: right; }
    .meta-code { font-size: 12px; background: #f1f5f9; padding: 2px 7px; border-radius: 5px; color: #334155; word-break: break-all; }

    .status-pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; font-size: 12px; font-weight: 600; }
    .status-dot { width: 6px; height: 6px; border-radius: 50%; }
    .status-1 { background: #ecfdf5; color: #047857; } .status-1 .status-dot { background: #10b981; }
    .status-0 { background: #f1f5f9; color: #475569; } .status-0 .status-dot { background: #94a3b8; }
    .status-2 { background: #f5f3ff; color: #6d28d9; } .status-2 .status-dot { background: #8b5cf6; }
    .status-3 { background: #fef2f2; color: #b91c1c; } .status-3 .status-dot { background: #ef4444; }
    .featured-pill { font-size: 11px; font-weight: 700; background: #fef3c7; color: #b45309; padding: 3px 8px; border-radius: 6px; }

    .channels-grid { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
    .channel-badge {
      display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 8px;
      font-size: 12.5px; font-weight: 600; background: #f1f5f9; color: #94a3b8; border: 1px solid #e2e8f0;
    }
    .channel-badge.enabled { background: #ecfdf5; color: #047857; border-color: #bbf7d0; }
    .channel-badge .material-symbols-outlined { font-size: 16px; }

    .related-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 14px; padding-bottom: 12px; border-bottom: 1px solid #f1f5f9; }
    .related-sub { margin: 2px 0 0; font-size: 12.5px; color: #64748b; max-width: 760px; }

    .selected-strip { display: flex; flex-direction: column; gap: 8px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 12px; margin-bottom: 14px; }
    .selected-label { font-size: 12px; font-weight: 700; color: #0f172a; text-transform: uppercase; letter-spacing: 0.4px; }
    .selected-chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .sel-chip { display: inline-flex; align-items: center; gap: 7px; padding: 5px 9px; border-radius: 8px; background: #ffffff; border: 1px solid rgba(0,80,229,0.28); font-size: 12.5px; }
    .sel-chip-img { width: 22px; height: 22px; border-radius: 4px; object-fit: cover; }
    .sel-chip-link { font-weight: 600; color: #0f172a; text-decoration: none; }
    .sel-chip-link:hover { color: #0050e5; text-decoration: underline; }
    .sel-chip-price { color: #0050e5; font-weight: 700; font-size: 12px; }
    .sel-chip-remove { background: none; border: none; color: #64748b; cursor: pointer; display: inline-flex; padding: 0; }
    .sel-chip-remove:hover { color: #dc2626; }
    .sel-chip-remove .material-symbols-outlined { font-size: 16px; }

    .none-selected-banner { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-radius: 8px; background: #f8fafc; border: 1px dashed #cbd5e1; font-size: 12.5px; color: #475569; margin-bottom: 14px; }
    .none-selected-banner .material-symbols-outlined { font-size: 18px; color: #0050e5; }

    .picker-toolbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
    .picker-search-wrap { position: relative; flex: 1; min-width: 220px; display: flex; align-items: center; }
    .picker-search-wrap .material-symbols-outlined { position: absolute; left: 10px; font-size: 18px; color: #94a3b8; pointer-events: none; }
    .picker-search-input { width: 100%; padding: 8px 32px 8px 34px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; outline: none; }
    .picker-search-input:focus { border-color: #0050e5; box-shadow: 0 0 0 3px rgba(0,80,229,0.12); }
    .picker-clear { position: absolute; right: 8px; background: none; border: none; color: #94a3b8; cursor: pointer; }
    .picker-cat-select { padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; background: #fff; outline: none; }
    .only-checked-toggle { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 600; color: #334155; cursor: pointer; user-select: none; }

    .checkbox-catalog-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 8px;
      max-height: 320px; overflow-y: auto; padding: 4px 2px;
    }
    .check-prod-row {
      display: flex; align-items: center; gap: 10px; padding: 9px 11px; border-radius: 9px;
      border: 1px solid #e2e8f0; background: #ffffff; cursor: pointer; transition: all 0.14s;
    }
    .check-prod-row:hover { border-color: #94a3b8; background: #f8fafc; }
    .check-prod-row.checked { border-color: #0050e5; background: rgba(0,80,229,0.05); }
    .check-prod-row input[type="checkbox"] { width: 16px; height: 16px; accent-color: #0050e5; flex-shrink: 0; cursor: pointer; }
    .cp-thumb { width: 38px; height: 38px; border-radius: 7px; overflow: hidden; background: #f1f5f9; flex-shrink: 0; display: flex; align-items: center; justify-content: center; }
    .cp-thumb img { width: 100%; height: 100%; object-fit: cover; }
    .cp-thumb .material-symbols-outlined { font-size: 20px; color: #94a3b8; }
    .cp-info { min-width: 0; flex: 1; }
    .cp-title { font-size: 13px; font-weight: 600; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cp-meta { font-size: 11.5px; color: #64748b; }
    .cp-meta strong { color: #0f172a; }
  `]
})
export class ProductDetailsComponent implements OnInit {
  product: any = null;
  loadError = '';
  relatedProducts: any[] = [];
  hasManualRelated = false;
  orderCount = 0;
  isLoading = true;

  allCatalogProducts: any[] = [];
  allCategories: any[] = [];
  selectedRelatedIds: string[] = [];
  savedRelatedIds: string[] = [];
  relatedSearch = '';
  relatedCategoryFilter = '';
  showOnlyChecked = false;
  isSavingRelated = false;

  currencyCode = '';
  currencySymbol = '';
  isFoodAndBeverage = false;
  enableDelivery = true;
  enablePickup = true;
  enableCounterSales = true;

  galleryImages: string[] = [];
  activeImageUrl: string | null = null;
  activeMediaMode: 'image' | 'video' = 'image';
  isZooming = false;
  zoomOrigin = '50% 50%';
  isUploadingImages = false;
  isUploadingVideo = false;
  isSavingMedia = false;
  showDescriptionModal = false;
  parsedAttributes: string[] = [];
  parsedOptions: any[] = [];

  get totalMediaSlots(): number {
    return this.galleryImages.length + (this.product?.demoVideoUrl ? 1 : 0);
  }

  get hasExpandableDescription(): boolean {
    const shortLen = (this.product?.shortDescription || '').trim().length;
    const fullLen = (this.product?.fullDescription || '').replace(/<[^>]+>/g, '').trim().length;
    return fullLen > 0 || shortLen > 95;
  }

  selectImage(url: string): void {
    this.activeMediaMode = 'image';
    this.activeImageUrl = url;
    this.isZooming = false;
  }

  selectVideo(): void {
    this.activeMediaMode = 'video';
    this.isZooming = false;
  }

  stepMedia(delta: number): void {
    const slots: Array<{ mode: 'image' | 'video'; url: string }> = this.galleryImages.map(u => ({ mode: 'image', url: u }));
    if (this.product?.demoVideoUrl) {
      slots.push({ mode: 'video', url: this.product.demoVideoUrl });
    }
    if (slots.length <= 1) return;

    let currentIdx = this.activeMediaMode === 'video'
      ? slots.length - 1
      : slots.findIndex(s => s.mode === 'image' && s.url === this.activeImageUrl);
    if (currentIdx < 0) currentIdx = 0;

    const nextIdx = (currentIdx + delta + slots.length) % slots.length;
    const target = slots[nextIdx];
    this.activeMediaMode = target.mode;
    if (target.mode === 'image') this.activeImageUrl = target.url;
    this.isZooming = false;
  }

  onStageMouseEnter(): void {
    if (this.activeMediaMode === 'image' && this.activeImageUrl) {
      this.isZooming = true;
    }
  }

  onStageMouseMove(event: MouseEvent): void {
    if (this.activeMediaMode !== 'image' || !this.activeImageUrl) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
    this.zoomOrigin = `${x.toFixed(1)}% ${y.toFixed(1)}%`;
    this.isZooming = true;
  }

  onStageMouseLeave(): void {
    this.isZooming = false;
    this.zoomOrigin = '50% 50%';
  }

  onAddImagesSelected(event: any): void {
    const files: File[] = Array.from(event.target.files || []);
    event.target.value = '';
    if (files.length === 0 || !this.product?.id) return;

    const videoExts = ['.mp4', '.webm', '.mov'];
    const isVideoFile = (f: File) =>
      (f.type && f.type.toLowerCase().startsWith('video/')) ||
      videoExts.some(ext => f.name.toLowerCase().endsWith(ext));

    const imageFiles = files.filter(f => !isVideoFile(f));
    const videoFiles = files.filter(f => isVideoFile(f));

    if (videoFiles.length > 0) {
      this.uploadVideoFile(videoFiles[0]);
    }

    if (imageFiles.length === 0) return;

    this.isUploadingImages = true;
    let remaining = imageFiles.length;
    let addedUrls: string[] = [];

    for (const file of imageFiles) {
      const fd = new FormData();
      fd.append('file', file, file.name);
      fd.append('folder', 'store-products');

      this.api.post<any>('ProductsApi/upload-media', fd).subscribe({
        next: (res) => {
          if (res?.data?.url) addedUrls.push(res.data.url);
          remaining--;
          if (remaining === 0) this.finishImageUpload(addedUrls);
        },
        error: (err) => {
          this.toast.error(err?.error?.message || `Failed to upload '${file.name}'.`);
          remaining--;
          if (remaining === 0) this.finishImageUpload(addedUrls);
        }
      });
    }
  }

  private finishImageUpload(addedUrls: string[]): void {
    this.isUploadingImages = false;
    if (addedUrls.length === 0) return;

    for (const url of addedUrls) {
      if (!this.galleryImages.includes(url)) {
        this.galleryImages.push(url);
      }
    }
    if (!this.product.coverImageUrl && this.galleryImages.length > 0) {
      this.product.coverImageUrl = this.galleryImages[0];
    }
    this.selectImage(addedUrls[addedUrls.length - 1]);
    this.persistMediaChanges(`${addedUrls.length} image(s) added to product gallery.`);
  }

  onVideoFileSelected(event: any): void {
    const file: File | undefined = event.target.files?.[0];
    event.target.value = '';
    if (!file || !this.product?.id) return;
    this.uploadVideoFile(file);
  }

  private uploadVideoFile(file: File): void {
    this.isUploadingVideo = true;
    const fd = new FormData();
    fd.append('file', file, file.name);
    fd.append('folder', 'store-videos');

    this.api.post<any>('ProductsApi/upload-media', fd).subscribe({
      next: (res) => {
        this.isUploadingVideo = false;
        if (res?.data?.url) {
          this.product.demoVideoUrl = res.data.url;
          this.selectVideo();
          this.persistMediaChanges('Product video uploaded.');
        }
      },
      error: (err) => {
        this.isUploadingVideo = false;
        this.toast.error(err?.error?.message || 'Failed to upload video.');
      }
    });
  }

  setAsDefaultImage(url: string): void {
    if (!url || !this.product?.id) return;
    this.product.coverImageUrl = url;
    // Move new default to index 0 of the vertical rail
    this.galleryImages = [url, ...this.galleryImages.filter(u => u !== url)];
    this.activeImageUrl = url;
    this.persistMediaChanges('Default cover image updated.');
  }

  removeCurrentImage(): void {
    if (!this.activeImageUrl || !this.product?.id) return;
    const removed = this.activeImageUrl;
    this.galleryImages = this.galleryImages.filter(u => u !== removed);
    if (this.product.coverImageUrl === removed) {
      this.product.coverImageUrl = this.galleryImages.length > 0 ? this.galleryImages[0] : null;
    }
    this.activeImageUrl = this.galleryImages.length > 0 ? this.galleryImages[0] : null;
    this.persistMediaChanges('Image removed.');
  }

  removeVideo(): void {
    if (!this.product?.id) return;
    this.product.demoVideoUrl = null;
    this.activeMediaMode = 'image';
    this.activeImageUrl = this.galleryImages.length > 0 ? this.galleryImages[0] : null;
    this.persistMediaChanges('Product video removed.');
  }

  private persistMediaChanges(successMsg: string): void {
    if (!this.product?.id) return;
    this.isSavingMedia = true;
    const cover = this.product.coverImageUrl || null;
    const extraGallery = this.galleryImages.filter(u => u !== cover);

    this.api.put<any>(`ProductsApi/${this.product.id}/media`, {
      coverImageUrl: cover,
      galleryImagesJson: extraGallery.length > 0 ? JSON.stringify(extraGallery) : null,
      demoVideoUrl: this.product.demoVideoUrl || null
    }).subscribe({
      next: () => {
        this.isSavingMedia = false;
        this.toast.success(successMsg);
      },
      error: (err) => {
        this.isSavingMedia = false;
        this.toast.error(err?.error?.message || 'Failed to save media changes.');
      }
    });
  }

  headerButtons: PageHeaderButton[] = [];

  get hasRelatedChanges(): boolean {
    if (this.selectedRelatedIds.length !== this.savedRelatedIds.length) return true;
    return this.selectedRelatedIds.some((id, idx) => id !== this.savedRelatedIds[idx]);
  }

  get selectedRelatedItems(): any[] {
    return this.selectedRelatedIds
      .map(id => this.allCatalogProducts.find(p => p.id === id) || this.relatedProducts.find(p => p.id === id))
      .filter(Boolean);
  }

  get filteredPickerProducts(): any[] {
    const q = this.relatedSearch.trim().toLowerCase();
    const cat = this.relatedCategoryFilter.trim().toLowerCase();
    return this.allCatalogProducts
      .filter(p => p.id !== this.product?.id)
      .filter(p => !this.showOnlyChecked || this.selectedRelatedIds.includes(p.id))
      .filter(p => !cat || (p.categoryTitle || '').toLowerCase() === cat)
      .filter(p => !q || (p.title || '').toLowerCase().includes(q) || (p.categoryTitle || '').toLowerCase().includes(q));
  }

  isRelatedChecked(id: string): boolean {
    return this.selectedRelatedIds.includes(id);
  }

  toggleRelatedId(id: string): void {
    if (!id || id === this.product?.id) return;
    if (this.selectedRelatedIds.includes(id)) {
      this.selectedRelatedIds = this.selectedRelatedIds.filter(x => x !== id);
    } else {
      if (this.selectedRelatedIds.length >= 12) {
        this.toast.error('You can link up to 12 related add-on products.');
        return;
      }
      this.selectedRelatedIds = [...this.selectedRelatedIds, id];
    }
  }

  saveRelatedProducts(): void {
    if (!this.product?.id) return;
    this.isSavingRelated = true;
    this.api.put<any>(`ProductsApi/${this.product.id}/related-products`, {
      relatedProductIds: this.selectedRelatedIds
    }).subscribe({
      next: (res) => {
        this.isSavingRelated = false;
        this.relatedProducts = Array.isArray(res?.data?.relatedProducts) ? res.data.relatedProducts : [];
        this.hasManualRelated = !!res?.data?.hasManualRelated;
        this.savedRelatedIds = [...this.selectedRelatedIds];
        this.toast.success(res?.message || 'Related products saved.');
      },
      error: (err) => {
        this.isSavingRelated = false;
        this.toast.error(err?.error?.message || 'Failed to save related products.');
      }
    });
  }

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private api: ApiService,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    this.loadPickerCatalog();
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
        this.loadProduct(id);
      } else {
        this.isLoading = false;
      }
    });
  }

  private loadPickerCatalog(): void {
    this.api.get<any>('ProductsApi?page=1&pageSize=250').subscribe({
      next: (res) => {
        this.allCatalogProducts = res?.data?.items || [];
      }
    });
    this.api.get<any>('ProductsApi/categories').subscribe({
      next: (res) => {
        this.allCategories = res?.data || [];
      }
    });
  }

  loadProduct(id: string): void {
    this.isLoading = true;
    this.loadError = '';
    this.api.get<any>(`ProductsApi/${id}`).subscribe({
      next: (res) => {
        this.isLoading = false;
        const d = res?.data;
        this.product = d?.product || null;
        this.orderCount = d?.orderCount || 0;
        this.relatedProducts = Array.isArray(d?.relatedProducts) ? d.relatedProducts : [];
        this.hasManualRelated = !!d?.hasManualRelated;
        this.selectedRelatedIds = this.relatedProducts.map((rp: any) => rp.id).filter(Boolean);
        this.savedRelatedIds = [...this.selectedRelatedIds];
        this.currencyCode = d?.currencyCode || '';
        this.currencySymbol = d?.currencySymbol || '';
        this.isFoodAndBeverage = !!d?.isFoodAndBeverage;
        this.enableDelivery = d?.enableDelivery !== false;
        this.enablePickup = d?.enablePickup !== false;
        this.enableCounterSales = d?.enableCounterSales !== false;

        this.buildMediaAndMeta();
        this.buildHeaderButtons();
      },
      error: (err) => {
        this.isLoading = false;
        this.product = null;
        if (err?.status !== 404) {
          this.loadError = err?.error?.message || err?.message || `Server error (HTTP ${err?.status || 500}). If you recently added a migration, please run database update.`;
        }
        this.buildHeaderButtons();
      }
    });
  }

  private buildMediaAndMeta(): void {
    const imgs: string[] = [];
    if (this.product?.coverImageUrl) imgs.push(this.product.coverImageUrl);
    if (this.product?.galleryImagesJson) {
      try {
        const parsed = JSON.parse(this.product.galleryImagesJson);
        if (Array.isArray(parsed)) {
          for (const url of parsed) {
            if (url && !imgs.includes(url)) imgs.push(url);
          }
        }
      } catch {}
    }
    this.galleryImages = imgs;
    this.activeImageUrl = imgs.length > 0 ? imgs[0] : null;
    this.activeMediaMode = this.activeImageUrl ? 'image' : (this.product?.demoVideoUrl ? 'video' : 'image');
    this.isZooming = false;

    this.parsedAttributes = [];
    if (this.product?.productAttributesJson) {
      try {
        const attrs = JSON.parse(this.product.productAttributesJson);
        if (Array.isArray(attrs)) this.parsedAttributes = attrs.filter(Boolean);
      } catch {}
    }

    this.parsedOptions = [];
    if (this.product?.productOptionsJson) {
      try {
        const opts = JSON.parse(this.product.productOptionsJson);
        if (Array.isArray(opts)) this.parsedOptions = opts;
      } catch {}
    }
  }

  private buildHeaderButtons(): void {
    const btns: PageHeaderButton[] = [];
    if (this.product?.id) {
      btns.push({
        text: 'Edit Product',
        icon: 'edit',
        routerLink: `/products/console/edit/${this.product.id}`,
        isPrimary: true
      });
      if (this.product.publishStatus === 1 && this.product.slug) {
        btns.push({
          text: 'View on Storefront',
          icon: 'open_in_new',
          action: () => window.open(`/store/product/${this.product.slug}`, '_blank')
        });
      }
    }
    btns.push({
      text: 'Back to Products',
      icon: 'arrow_back',
      routerLink: '/products/console'
    });
    this.headerButtons = btns;
  }

  getStatusLabel(status: number | undefined): string {
    switch (status) {
      case 1: return 'Published';
      case 0: return 'Draft';
      case 2: return 'Scheduled';
      case 3: return 'Archived';
      default: return 'Unknown';
    }
  }
}
