import { Component, OnInit, ElementRef, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { PageHeaderComponent, PageHeaderButton } from '../../../shared/components/page-header/page-header.component';

@Component({
  selector: 'app-product-edit',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, PageHeaderComponent],
  template: `
    <div class="product-form-page">
      <app-page-header
        eyebrow="STORE"
        icon="edit_note"
        [title]="'Edit: ' + (model.title || 'Product')"
        subtitle="Modify product attributes, media gallery, pricing, and stock management."
        [buttons]="headerButtons"
      ></app-page-header>

      <div *ngIf="isLoading" class="loading-state">
        <div class="spinner"></div>
        <span>Loading product details...</span>
      </div>

      <form *ngIf="!isLoading" (ngSubmit)="onSubmit()" class="form-layout">
        <!-- LEFT COLUMN: Main Product Content -->
        <div class="form-main">
          <!-- 1. General Identification Card -->
          <div class="form-card">
            <h3 class="card-title">
              <span class="material-symbols-outlined icon-blue">description</span>
              <span>General Information</span>
            </h3>

            <div class="form-group">
              <label class="form-label">Product Title <span class="req">*</span></label>
              <input
                type="text"
                [(ngModel)]="model.title"
                name="title"
                required
                class="form-control"
              />
            </div>

            <div class="form-group">
              <label class="form-label">URL Slug (Direct Link)</label>
              <input
                type="text"
                [(ngModel)]="model.slug"
                name="slug"
                class="form-control font-mono"
              />
            </div>

            <div class="form-group">
              <label class="form-label">Short Summary / Tagline</label>
              <input
                type="text"
                [(ngModel)]="model.shortDescription"
                name="shortDescription"
                class="form-control"
              />
            </div>

            <!-- Rich Text WYSIWYG Description -->
            <div class="form-group">
              <label class="form-label">Full Product Description (Rich Text HTML)</label>
              
              <div class="rich-toolbar">
                <button type="button" (click)="execFormat('bold')" title="Bold"><b>B</b></button>
                <button type="button" (click)="execFormat('italic')" title="Italic"><i>I</i></button>
                <button type="button" (click)="execFormat('underline')" title="Underline"><u>U</u></button>
                <span class="tool-sep"></span>
                <button type="button" (click)="execFormat('formatBlock', '<h2>')" title="Heading 2">H2</button>
                <button type="button" (click)="execFormat('formatBlock', '<h3>')" title="Heading 3">H3</button>
                <button type="button" (click)="execFormat('formatBlock', '<p>')" title="Paragraph">¶</button>
                <span class="tool-sep"></span>
                <button type="button" (click)="execFormat('insertUnorderedList')" title="Bullet List">• List</button>
                <button type="button" (click)="execFormat('insertOrderedList')" title="Numbered List">1. List</button>
                <button type="button" (click)="insertLink()" title="Hyperlink">Link</button>
              </div>

              <div
                #editor
                contenteditable="true"
                class="rich-editor-box"
                (input)="onEditorInput($event)"
                placeholder="Enter rich details, features, specifications, deliverables..."
              ></div>
            </div>
          </div>

          <!-- 2. Product Type Configuration -->
          <div class="form-card">
            <h3 class="card-title">
              <span class="material-symbols-outlined icon-purple">category</span>
              <span>{{ showTypeSelector ? 'Product Type & Fulfillment Attributes' : getSingleTypeTitle() }}</span>
            </h3>

            <div class="archetype-grid" *ngIf="showTypeSelector">
              <label class="archetype-tile" *ngIf="isTypeEnabled(2)" [class.selected]="model.type === 2">
                <input type="radio" [(ngModel)]="model.type" name="type" [value]="2" />
                <span class="material-symbols-outlined tile-icon">inventory_2</span>
                <strong>Physical Product</strong>
                <p>Tracked stock, pickup, or delivery</p>
              </label>

              <label class="archetype-tile" *ngIf="isTypeEnabled(0)" [class.selected]="model.type === 0">
                <input type="radio" [(ngModel)]="model.type" name="type" [value]="0" />
                <span class="material-symbols-outlined tile-icon">download</span>
                <strong>Digital Item</strong>
                <p>Downloadable files or license keys</p>
              </label>

              <label class="archetype-tile" *ngIf="isTypeEnabled(1)" [class.selected]="model.type === 1">
                <input type="radio" [(ngModel)]="model.type" name="type" [value]="1" />
                <span class="material-symbols-outlined tile-icon">handshake</span>
                <strong>Service</strong>
                <p>Bookings, appointments, or deliverables</p>
              </label>

              <label class="archetype-tile" *ngIf="isTypeEnabled(3)" [class.selected]="model.type === 3">
                <input type="radio" [(ngModel)]="model.type" name="type" [value]="3" />
                <span class="material-symbols-outlined tile-icon">autorenew</span>
                <strong>Subscription</strong>
                <p>Recurring billing plans</p>
              </label>
            </div>

            <!-- Dynamic Fields: Type 0 (Digital) -->
            <div *ngIf="model.type === 0" class="type-subcard">
              <h4 class="subcard-title">Digital Download Specifications</h4>
              <div class="form-row-2">
                <div class="form-group">
                  <label class="form-label">Download File URL</label>
                  <input type="text" [(ngModel)]="model.downloadFileUrl" name="downloadFileUrl" class="form-control" />
                </div>
                <div class="form-group">
                  <label class="form-label">Version Tag</label>
                  <input type="text" [(ngModel)]="model.versionTag" name="versionTag" class="form-control" />
                </div>
              </div>
              <div class="form-row-2">
                <div class="form-group">
                  <label class="form-label">File Size</label>
                  <input type="text" [(ngModel)]="model.fileSize" name="fileSize" class="form-control" />
                </div>
                <div class="form-group checkbox-group" style="padding-top: 26px;">
                  <label class="checkbox-label">
                    <input type="checkbox" [(ngModel)]="model.requiresLicenseKey" name="requiresLicenseKey" />
                    <span>Auto-generate unique license key on purchase</span>
                  </label>
                </div>
              </div>
            </div>

            <!-- Dynamic Fields: Type 1 (Service) -->
            <div *ngIf="model.type === 1" class="type-subcard">
              <h4 class="subcard-title">Service &amp; Deliverable Specifications</h4>
              <div class="form-row-2">
                <div class="form-group">
                  <label class="form-label">Delivery Turnaround (Days)</label>
                  <input type="number" [(ngModel)]="model.deliveryTimeframeDays" name="deliveryTimeframeDays" class="form-control" />
                </div>
                <div class="form-group">
                  <label class="form-label">Session Duration (Minutes)</label>
                  <input type="number" [(ngModel)]="model.consultationDurationMinutes" name="consultationDurationMinutes" class="form-control" />
                </div>
              </div>
              <div class="form-group">
                <label class="form-label">Deliverables Summary</label>
                <input type="text" [(ngModel)]="model.deliverablesSummary" name="deliverablesSummary" class="form-control" />
              </div>
            </div>

            <!-- Dynamic Fields: Type 2 (Physical / Food & Beverage) -->
            <div *ngIf="model.type === 2" class="type-subcard">
              <h4 class="subcard-title">{{ isFoodAndBeverage ? 'Availability & Daily Stock' : 'Inventory & Availability' }}</h4>
              <div [ngClass]="enableProductWeight ? 'form-row-3' : 'form-row-2'" *ngIf="model.trackInventory || !isFoodAndBeverage">
                <div class="form-group">
                  <label class="form-label">{{ isFoodAndBeverage ? 'Daily Stock Count' : 'Stock Quantity' }}</label>
                  <input type="number" [(ngModel)]="model.stockQuantity" name="stockQuantity" class="form-control" />
                </div>
                <div class="form-group">
                  <label class="form-label">Low Stock Alert Threshold</label>
                  <input type="number" [(ngModel)]="model.lowStockThreshold" name="lowStockThreshold" class="form-control" />
                </div>
                <div class="form-group" *ngIf="enableProductWeight">
                  <label class="form-label">Weight (Kg)</label>
                  <input type="number" step="0.01" [(ngModel)]="model.weightKg" name="weightKg" class="form-control" />
                </div>
              </div>
              <div class="form-row-2" *ngIf="enableProductExpiryDate">
                <div class="form-group">
                  <label class="form-label">Expiry Date (Optional)</label>
                  <input type="date" [ngModel]="model.expiryDate ? (model.expiryDate | slice:0:10) : ''" (ngModelChange)="model.expiryDate = $event || null" name="expiryDate" class="form-control" />
                </div>
              </div>
              <div class="form-row-2">
                <div class="form-group checkbox-group">
                  <label class="checkbox-label">
                    <input type="checkbox" [(ngModel)]="model.trackInventory" name="trackInventory" />
                    <span>{{ isFoodAndBeverage ? 'Already made (zero wait time)' : 'Track inventory levels automatically' }}</span>
                  </label>
                </div>
                <div class="form-group checkbox-group" *ngIf="showChannelOverrides && storeEnableDelivery">
                  <label class="checkbox-label">
                    <input type="checkbox" [(ngModel)]="model.availableForDelivery" name="availableForDelivery" />
                    <span>Available for Delivery</span>
                  </label>
                </div>
              </div>
              <div class="form-row-2" *ngIf="showChannelOverrides && (storeEnablePickup || storeEnableCounterSales)">
                <div class="form-group checkbox-group" *ngIf="storeEnablePickup">
                  <label class="checkbox-label">
                    <input type="checkbox" [(ngModel)]="model.availableForPickup" name="availableForPickup" />
                    <span>Available for Click &amp; Collect / Pickup</span>
                  </label>
                </div>
                <div class="form-group checkbox-group" *ngIf="storeEnableCounterSales">
                  <label class="checkbox-label">
                    <input type="checkbox" [(ngModel)]="model.availableForPos" name="availableForPos" />
                    <span>Available on Counter POS</span>
                  </label>
                </div>
              </div>

              <!-- Universal Options / Add-ons & Attributes -->
              <div class="options-block">
                <div class="media-header-row">
                  <label class="form-label" style="margin: 0;">{{ isFoodAndBeverage ? 'Options & Add-ons (Size, Milk, Extras)' : 'Product Options / Variants (Size, Color, etc.)' }}</label>
                  <button type="button" class="btn-add-media" (click)="addOptionGroup()">
                    <span class="material-symbols-outlined">add</span>
                    <span>Add Option Group</span>
                  </button>
                </div>
                <div class="option-row" *ngFor="let opt of productOptions; let i = index">
                  <input type="text" [(ngModel)]="opt.group" [name]="'optGroup' + i" [placeholder]="isFoodAndBeverage ? 'Group (e.g. Size, Milk)' : 'Group (e.g. Size, Color)'" class="form-control" />
                  <input type="text" [(ngModel)]="opt.choices" [name]="'optChoices' + i" [placeholder]="isFoodAndBeverage ? 'Choices (e.g. Regular, Large)' : 'Choices (e.g. S, M, L)'" class="form-control" />
                  <input type="number" step="0.01" min="0" [(ngModel)]="opt.extraPrice" [name]="'optExtra' + i" [placeholder]="'+' + (currencySymbol || '') + '0.00'" class="form-control" style="max-width: 110px;" />
                  <button type="button" class="btn-remove-opt" (click)="removeOptionGroup(i)" title="Remove Option">✕</button>
                </div>
                <p *ngIf="productOptions.length === 0" class="media-hint">Optional — define selectable sizes, add-ons, or variants for this item.</p>
              </div>

              <div class="form-group" style="margin-top: 12px; margin-bottom: 0;">
                <label class="form-label">{{ isFoodAndBeverage ? 'Dietary, Allergen & Item Attributes (comma-separated)' : 'Item Attributes / Specifications (comma-separated)' }}</label>
                <input
                  type="text"
                  [(ngModel)]="productAttributesInput"
                  name="productAttributesInput"
                  [placeholder]="isFoodAndBeverage ? 'e.g. Contains Dairy, Vegetarian, Gluten-Free' : 'e.g. Organic, Handmade, 1-Year Warranty'"
                  class="form-control"
                />
              </div>
            </div>

            <!-- Dynamic Fields: Type 3 (Subscription) -->
            <div *ngIf="model.type === 3" class="type-subcard">
              <h4 class="subcard-title">Subscription Billing &amp; Cycle Rules</h4>
              <div class="form-row-3">
                <div class="form-group">
                  <label class="form-label">Billing Interval</label>
                  <select [(ngModel)]="model.billingInterval" name="billingInterval" class="form-control">
                    <option [ngValue]="0">Monthly</option>
                    <option [ngValue]="1">Quarterly</option>
                    <option [ngValue]="2">Yearly</option>
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label">Free Trial Period (Days)</label>
                  <input type="number" [(ngModel)]="model.trialPeriodDays" name="trialPeriodDays" class="form-control" />
                </div>
                <div class="form-group checkbox-group" style="padding-top: 26px;">
                  <label class="checkbox-label">
                    <input type="checkbox" [(ngModel)]="model.autoRenew" name="autoRenew" />
                    <span>Auto-renew by default</span>
                  </label>
                </div>
              </div>
            </div>
          </div>

          <!-- 3. Media Gallery & Video (Security-Scanned Cloud Storage) -->
          <div class="form-card">
            <h3 class="card-title">
              <span class="material-symbols-outlined icon-green">photo_library</span>
              <span>Media Assets, Gallery &amp; Video</span>
            </h3>

            <div class="form-group">
              <label class="form-label">Primary Cover Image</label>
              <div class="media-dropzone" (click)="fileInput.click()">
                <input #fileInput type="file" (change)="onCoverFileSelected($event)" accept=".png,.jpg,.jpeg,.webp,.gif" style="display:none;" />
                <div *ngIf="!model.coverImageUrl && !isUploadingMedia" class="dropzone-prompt">
                  <span class="material-symbols-outlined upload-icon">cloud_upload</span>
                  <p>Click to upload primary product image</p>
                  <span>PNG, JPG, WebP, GIF up to 10 MB (security-scanned)</span>
                </div>
                <div *ngIf="isUploadingMedia" class="uploading-state">
                  <div class="spinner"></div>
                  <span>Scanning &amp; uploading to cloud storage...</span>
                </div>
                <div *ngIf="model.coverImageUrl && !isUploadingMedia" class="cover-preview-box">
                  <img [src]="model.coverImageUrl" alt="Cover Preview" class="cover-preview-img" />
                  <button type="button" class="btn-remove-cover" (click)="$event.stopPropagation(); removeCoverImage()" title="Remove Cover">✕</button>
                </div>
              </div>
            </div>

            <!-- Additional Multi-Image Gallery -->
            <div class="form-group" style="margin-top: 16px;">
              <div class="media-header-row">
                <label class="form-label" style="margin: 0;">Additional Gallery Images ({{ galleryImages.length }})</label>
                <button type="button" class="btn-add-media" [disabled]="isUploadingGallery" (click)="galleryInput.click()">
                  <span class="material-symbols-outlined">add_photo_alternate</span>
                  <span>{{ isUploadingGallery ? 'Uploading...' : 'Add Images' }}</span>
                </button>
                <input #galleryInput type="file" multiple (change)="onGalleryFilesSelected($event)" accept=".png,.jpg,.jpeg,.webp,.gif" style="display:none;" />
              </div>

              <div *ngIf="galleryImages.length > 0" class="gallery-grid">
                <div class="gallery-thumb-card" *ngFor="let img of galleryImages; let i = index">
                  <img [src]="img" alt="Gallery Image" />
                  <div class="gallery-thumb-actions">
                    <button type="button" class="thumb-btn" (click)="promoteGalleryToCover(i)" title="Set as Primary Cover">
                      <span class="material-symbols-outlined">star</span>
                    </button>
                    <button type="button" class="thumb-btn danger" (click)="removeGalleryImage(i)" title="Remove">
                      <span class="material-symbols-outlined">close</span>
                    </button>
                  </div>
                </div>
              </div>
              <p *ngIf="galleryImages.length === 0" class="media-hint">Select multiple images at once to show extra product angles on your storefront.</p>
            </div>

            <!-- Product Video Upload -->
            <div class="form-group" style="margin-top: 16px;">
              <div class="media-header-row">
                <label class="form-label" style="margin: 0;">Product Video (Optional)</label>
                <button type="button" class="btn-add-media" [disabled]="isUploadingVideo" (click)="videoInput.click()">
                  <span class="material-symbols-outlined">videocam</span>
                  <span>{{ isUploadingVideo ? 'Uploading Video...' : 'Upload Video' }}</span>
                </button>
                <input #videoInput type="file" (change)="onVideoFileSelected($event)" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" style="display:none;" />
              </div>

              <div *ngIf="model.demoVideoUrl" class="video-preview-wrap">
                <video [src]="model.demoVideoUrl" controls class="video-preview-player"></video>
                <button type="button" class="btn-remove-video" (click)="model.demoVideoUrl = ''">Remove Video</button>
              </div>
              <p *ngIf="!model.demoVideoUrl" class="media-hint">MP4, WebM, or MOV up to 50 MB (security-scanned &amp; streamed via cloud CDN).</p>
            </div>
          </div>

          <!-- 4. Related Products (Cross-Sell / Upsell) -->
          <div class="form-card">
            <h3 class="card-title">
              <span class="material-symbols-outlined icon-blue">hub</span>
              <span>Related Products (Optional)</span>
            </h3>
            <p class="media-hint" style="margin-top: -6px; margin-bottom: 12px;">
              Link complementary items (e.g., sides, drinks, or accessories). Leave empty to automatically recommend items from the same category.
            </p>

            <div class="related-selected-list" *ngIf="selectedRelatedProducts.length > 0">
              <div class="related-chip" *ngFor="let rp of selectedRelatedProducts">
                <img *ngIf="rp.coverImageUrl" [src]="rp.coverImageUrl" [alt]="rp.title" class="related-chip-img" />
                <span class="related-chip-text">{{ rp.title }} <small>({{ currencySymbol }}{{ rp.price | number:'1.2-2' }})</small></span>
                <button type="button" class="related-chip-remove" (click)="removeRelatedProduct(rp.id)" title="Remove">
                  <span class="material-symbols-outlined">close</span>
                </button>
              </div>
            </div>

            <div class="form-group" style="margin-bottom: 8px;">
              <input
                type="text"
                [(ngModel)]="relatedSearch"
                name="relatedSearch"
                placeholder="Search products by title or category to link..."
                class="form-control"
              />
            </div>

            <div class="related-results-list" *ngIf="filteredRelatedCandidates.length > 0">
              <button
                type="button"
                class="related-candidate-row"
                *ngFor="let cand of filteredRelatedCandidates"
                (click)="addRelatedProduct(cand.id)"
              >
                <div class="cand-info">
                  <img *ngIf="cand.coverImageUrl" [src]="cand.coverImageUrl" [alt]="cand.title" class="cand-thumb" />
                  <span *ngIf="!cand.coverImageUrl" class="material-symbols-outlined cand-thumb-placeholder">inventory_2</span>
                  <div>
                    <div class="cand-title">{{ cand.title }}</div>
                    <div class="cand-meta">{{ cand.categoryTitle }} · {{ currencySymbol }}{{ cand.price | number:'1.2-2' }}</div>
                  </div>
                </div>
                <span class="cand-add-pill">+ Link</span>
              </button>
            </div>
          </div>
        </div>

        <!-- RIGHT COLUMN: Pricing, Taxonomy, Scheduling & Actions -->
        <div class="form-sidebar">
          <!-- 1. Pricing Card -->
          <div class="form-card">
            <h3 class="card-title">
              <span class="material-symbols-outlined icon-emerald">payments</span>
              <span>{{ enableProductSkuAndBarcode ? 'Pricing & Identifiers' : 'Pricing' }}</span>
            </h3>

            <div class="currency-pill">
              <span class="material-symbols-outlined">currency_exchange</span>
              <span>Active Currency: <strong>{{ currencyCode }} ({{ currencySymbol }})</strong></span>
            </div>

            <div class="form-group">
              <label class="form-label">Selling Price ({{ currencySymbol }}) <span class="req">*</span></label>
              <input
                type="number"
                step="0.01"
                [(ngModel)]="model.price"
                name="price"
                required
                class="form-control price-input"
              />
            </div>

            <div class="form-group">
              <label class="form-label">Compare-At Price ({{ currencySymbol }})</label>
              <input
                type="number"
                step="0.01"
                [(ngModel)]="model.compareAtPrice"
                name="compareAtPrice"
                class="form-control"
              />
            </div>

            <div class="form-group">
              <label class="form-label">
                Buying / Cost Price ({{ currencySymbol }})
                <small *ngIf="model.price > 0 && model.costPrice > 0" style="color:#059669; font-weight:700; margin-left:6px;">
                  Profit: {{ currencySymbol }}{{ (model.price - model.costPrice) | number:'1.2-2' }}/unit
                </small>
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                [(ngModel)]="model.costPrice"
                name="costPrice"
                placeholder="0.00 (wholesale/cost per unit)"
                class="form-control"
              />
            </div>

            <div class="form-group" *ngIf="enableProductSkuAndBarcode">
              <label class="form-label">SKU</label>
              <input type="text" [(ngModel)]="model.sku" name="sku" class="form-control font-mono" />
            </div>

            <div class="form-group" *ngIf="enableProductSkuAndBarcode">
              <label class="form-label">Barcode</label>
              <input type="text" [(ngModel)]="model.barcode" name="barcode" class="form-control font-mono" />
            </div>
          </div>

          <!-- 2. Organization & Category Taxonomy -->
          <div class="form-card">
            <h3 class="card-title">
              <span class="material-symbols-outlined icon-amber">folder_open</span>
              <span>Taxonomy & Placement</span>
            </h3>

            <div class="form-group">
              <label class="form-label">Category</label>
              <select [(ngModel)]="model.bcpProductCategoryId" name="bcpProductCategoryId" class="form-control">
                <option [ngValue]="null">Uncategorized</option>
                <option *ngFor="let cat of categories" [ngValue]="cat.id">{{ cat.title }}</option>
              </select>
            </div>

            <div class="form-group">
              <label class="form-label">Tags</label>
              <input type="text" [(ngModel)]="model.tags" name="tags" class="form-control" />
            </div>

            <div class="form-group checkbox-group">
              <label class="checkbox-label">
                <input type="checkbox" [(ngModel)]="model.isFeatured" name="isFeatured" />
                <span>Feature on Storefront Homepage</span>
              </label>
            </div>
          </div>

          <!-- 3. Publishing & Scheduling Queue -->
          <div class="form-card">
            <h3 class="card-title">
              <span class="material-symbols-outlined icon-indigo">schedule_send</span>
              <span>Publishing & Status</span>
            </h3>

            <div class="form-group">
              <label class="form-label">Publish Status</label>
              <select [(ngModel)]="model.publishStatus" name="publishStatus" class="form-control">
                <option [ngValue]="1">Published (Live on Store)</option>
                <option [ngValue]="0">Draft (Hidden)</option>
                <option [ngValue]="2">Scheduled Release</option>
                <option [ngValue]="3">Archived / Disabled</option>
              </select>
            </div>

            <div class="form-group checkbox-group">
              <label class="checkbox-label">
                <input type="checkbox" [(ngModel)]="model.isScheduled" name="isScheduled" />
                <span>Schedule Automated Release</span>
              </label>
            </div>

            <div *ngIf="model.isScheduled" class="form-group schedule-box">
              <label class="form-label">Scheduled Release Date & Time</label>
              <input type="datetime-local" [(ngModel)]="scheduledDateTimeString" name="scheduledDateTimeString" class="form-control" />
            </div>
          </div>

          <!-- Action Buttons -->
          <div class="submit-card">
            <button type="submit" [disabled]="isSubmitting" class="btn btn-primary btn-block btn-lg">
              <span class="material-symbols-outlined">save</span>
              <span>{{ isSubmitting ? 'Saving Changes...' : 'Update Product' }}</span>
            </button>
            <a [routerLink]="['/products/console/delete', productId]" class="btn btn-danger-outline btn-block">
              <span class="material-symbols-outlined">delete</span>
              <span>Delete Product...</span>
            </a>
            <a routerLink="/products/console" class="btn btn-outline btn-block">Cancel</a>
          </div>
        </div>
      </form>
    </div>
  `,
  styles: [`
    .product-form-page { display: flex; flex-direction: column; gap: 20px; width: 100%; }
    .form-layout { display: grid; grid-template-columns: 1fr 360px; gap: 24px; }
    @media (max-width: 960px) { .form-layout { grid-template-columns: 1fr; } }

    .form-main, .form-sidebar { display: flex; flex-direction: column; gap: 20px; }

    .related-selected-list { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
    .related-chip { display: inline-flex; align-items: center; gap: 7px; padding: 5px 8px; border-radius: 8px; background: rgba(0,80,229,0.07); border: 1px solid rgba(0,80,229,0.22); font-size: 12.5px; font-weight: 600; color: #0f172a; }
    .related-chip-img { width: 22px; height: 22px; border-radius: 4px; object-fit: cover; }
    .related-chip-text small { color: #475569; font-weight: 500; }
    .related-chip-remove { background: none; border: none; color: #64748b; cursor: pointer; display: inline-flex; padding: 0; }
    .related-chip-remove:hover { color: #dc2626; }
    .related-chip-remove .material-symbols-outlined { font-size: 16px; }
    .related-results-list { display: flex; flex-direction: column; gap: 6px; max-height: 220px; overflow-y: auto; border: 1px solid #e2e8f0; border-radius: 8px; padding: 6px; background: #f8fafc; }
    .related-candidate-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; width: 100%; padding: 7px 10px; border: 1px solid transparent; border-radius: 7px; background: #ffffff; cursor: pointer; text-align: left; transition: all 0.14s; }
    .related-candidate-row:hover { border-color: #0050e5; background: rgba(0,80,229,0.03); }
    .cand-info { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .cand-thumb { width: 32px; height: 32px; border-radius: 6px; object-fit: cover; flex-shrink: 0; }
    .cand-thumb-placeholder { width: 32px; height: 32px; border-radius: 6px; background: #f1f5f9; color: #94a3b8; display: inline-flex; align-items: center; justify-content: center; font-size: 18px; flex-shrink: 0; }
    .cand-title { font-size: 13px; font-weight: 600; color: #0f172a; }
    .cand-meta { font-size: 11.5px; color: #64748b; }
    .cand-add-pill { font-size: 11.5px; font-weight: 700; color: #0050e5; background: rgba(0,80,229,0.08); padding: 3px 9px; border-radius: 999px; flex-shrink: 0; }

    .form-card { background: #ffffff; padding: 20px; border-radius: 10px; border: 1px solid #e2e8f0; }
    .card-title {
      display: flex; align-items: center; gap: 8px; font-size: 15px; font-weight: 600; color: #0f172a;
      margin-top: 0; margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px solid #f1f5f9;
    }
    .icon-blue { color: #0050e5; }
    .icon-purple { color: #8b5cf6; }
    .icon-green { color: #10b981; }
    .icon-emerald { color: #059669; }
    .icon-amber { color: #f59e0b; }
    .icon-indigo { color: #6366f1; }

    .form-group { margin-bottom: 16px; }
    .form-group:last-child { margin-bottom: 0; }
    .form-label { display: block; font-size: 13px; font-weight: 600; color: #334155; margin-bottom: 6px; }
    .req { color: #ef4444; }
    .form-control {
      width: 100%; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px;
      outline: none; background: #ffffff; box-sizing: border-box;
    }
    .form-control:focus { border-color: #0050e5; box-shadow: 0 0 0 3px rgba(0,80,229,0.12); }
    .price-input { font-size: 16px; font-weight: 700; color: #0f172a; }
    .font-mono { font-family: monospace; }

    .form-row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
    .form-row-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px; }

    .checkbox-group { display: flex; align-items: center; }
    .checkbox-label { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 500; color: #334155; cursor: pointer; }
    .checkbox-label input { width: 16px; height: 16px; accent-color: #0050e5; }

    .rich-toolbar {
      display: flex; align-items: center; gap: 4px; background: #f8fafc; padding: 6px 10px;
      border: 1px solid #cbd5e1; border-bottom: none; border-radius: 8px 8px 0 0; flex-wrap: wrap;
    }
    .rich-toolbar button {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 4px; padding: 4px 8px;
      font-size: 12px; font-weight: 600; color: #475569; cursor: pointer;
    }
    .rich-toolbar button:hover { background: #e0e7ff; color: #0050e5; }
    .tool-sep { width: 1px; height: 16px; background: #cbd5e1; margin: 0 4px; }

    .rich-editor-box {
      min-height: 180px; max-height: 400px; overflow-y: auto; padding: 12px; border: 1px solid #cbd5e1;
      border-radius: 0 0 8px 8px; outline: none; font-size: 14px; line-height: 1.6; background: #fff;
    }

    .archetype-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px; }
    .archetype-tile {
      display: flex; flex-direction: column; padding: 14px; border: 2px solid #e2e8f0; border-radius: 8px;
      cursor: pointer; position: relative;
    }
    .archetype-tile input { position: absolute; top: 12px; right: 12px; }
    .archetype-tile.selected { border-color: #0050e5; background: rgba(0,80,229,0.03); }
    .tile-icon { font-size: 24px; color: #0050e5; margin-bottom: 6px; }
    .archetype-tile strong { font-size: 13px; color: #0f172a; }
    .archetype-tile p { font-size: 11px; color: #64748b; margin: 4px 0 0; }

    .type-subcard { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin-top: 12px; }
    .subcard-title { font-size: 13px; font-weight: 600; color: #1e293b; margin-top: 0; margin-bottom: 12px; }

    .media-dropzone {
      border: 2px dashed #cbd5e1; border-radius: 8px; padding: 24px; text-align: center; cursor: pointer;
      background: #f8fafc; position: relative;
    }
    .upload-icon { font-size: 36px; color: #0050e5; margin-bottom: 6px; }
    .dropzone-prompt p { font-size: 13px; font-weight: 600; color: #334155; margin: 0 0 4px; }
    .cover-preview-box { position: relative; display: inline-block; max-height: 180px; }
    .cover-preview-img { max-height: 180px; max-width: 100%; border-radius: 6px; }
    .btn-remove-cover {
      position: absolute; top: 6px; right: 6px; background: rgba(0,0,0,0.6); color: #fff; border: none;
      border-radius: 50%; width: 24px; height: 24px; cursor: pointer;
    }
    .media-header-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 8px; }
    .btn-add-media {
      display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 7px;
      border: 1px solid #cbd5e1; background: #fff; color: #0050e5; font-size: 12px; font-weight: 600; cursor: pointer;
    }
    .btn-add-media:hover:not(:disabled) { border-color: #0050e5; background: rgba(0,80,229,0.05); }
    .btn-add-media:disabled { opacity: 0.6; cursor: not-allowed; }
    .btn-add-media .material-symbols-outlined { font-size: 16px; }
    .media-hint { margin: 4px 0 0; font-size: 11.5px; color: #64748b; }
    .gallery-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 10px; margin-top: 8px; }
    .gallery-thumb-card { position: relative; border-radius: 8px; overflow: hidden; border: 1px solid #e2e8f0; aspect-ratio: 1; background: #f8fafc; }
    .gallery-thumb-card img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .gallery-thumb-actions { position: absolute; top: 4px; right: 4px; display: flex; gap: 4px; }
    .thumb-btn {
      width: 22px; height: 22px; border-radius: 50%; border: none; background: rgba(15,23,42,0.72); color: #fff;
      display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0;
    }
    .thumb-btn .material-symbols-outlined { font-size: 14px; }
    .thumb-btn.danger:hover { background: #dc2626; }
    .video-preview-wrap { margin-top: 8px; display: flex; flex-direction: column; gap: 8px; }
    .video-preview-player { width: 100%; max-height: 240px; border-radius: 8px; background: #0f172a; }
    .btn-remove-video { align-self: flex-start; border: 1px solid #fecaca; background: #fff5f5; color: #dc2626; padding: 5px 10px; border-radius: 6px; font-size: 12px; font-weight: 600; cursor: pointer; }
    .options-block { margin-top: 14px; padding-top: 12px; border-top: 1px dashed #cbd5e1; }
    .option-row { display: flex; gap: 8px; align-items: center; margin-top: 8px; flex-wrap: wrap; }
    .option-row .form-control { flex: 1; min-width: 120px; }
    .btn-remove-opt { border: 1px solid #fecaca; background: #fff5f5; color: #dc2626; width: 32px; height: 34px; border-radius: 6px; cursor: pointer; font-weight: 700; }

    .currency-pill {
      display: flex; align-items: center; gap: 6px; font-size: 12px; color: #047857; background: #ecfdf5;
      padding: 6px 10px; border-radius: 6px; border: 1px solid #a7f3d0; margin-bottom: 14px;
    }

    .schedule-box { background: #f5f3ff; border: 1px solid #ddd6fe; border-radius: 6px; padding: 10px; }

    .submit-card { display: flex; flex-direction: column; gap: 10px; }
    .btn-block { width: 100%; }
    .btn-lg { padding: 12px; font-size: 15px; font-weight: 600; }
    .btn-danger-outline {
      display: flex; align-items: center; justify-content: center; gap: 6px; padding: 9px;
      border: 1px solid #fecaca; background: #fff5f5; color: #dc2626; border-radius: 6px; text-decoration: none; font-weight: 600; font-size: 13px;
    }
    .btn-danger-outline:hover { background: #fee2e2; }

    .loading-state { text-align: center; padding: 48px; color: #64748b; }
    .spinner { width: 32px; height: 32px; border: 3px solid #e2e8f0; border-top-color: #0050e5; border-radius: 50%; animation: spin 0.8s linear infinite; margin: 0 auto 12px; }
    @keyframes spin { to { transform: rotate(360deg); } }
  `]
})
export class ProductEditComponent implements OnInit {
  @ViewChild('editor') editorRef!: ElementRef;

  productId = '';
  model: any = {};
  categories: any[] = [];
  galleryImages: string[] = [];
  productOptions: Array<{ group: string; choices: string; extraPrice: number | null }> = [];
  productAttributesInput = '';
  isLoading = true;
  isSubmitting = false;
  isUploadingMedia = false;
  isUploadingGallery = false;
  isUploadingVideo = false;
  scheduledDateTimeString = '';
  currencyCode = '';
  currencySymbol = '';
  enabledProductTypes: number[] = [2];
  enableProductWeight = false;
  enableProductSkuAndBarcode = false;
  enableProductExpiryDate = false;
  isFoodAndBeverage = false;
  storeEnableDelivery = true;
  storeEnablePickup = true;
  storeEnableCounterSales = true;

  get showChannelOverrides(): boolean {
    const activeCount = (this.storeEnableDelivery ? 1 : 0) + (this.storeEnablePickup ? 1 : 0) + (this.storeEnableCounterSales ? 1 : 0);
    return activeCount > 1;
  }

  addOptionGroup(): void {
    this.productOptions.push({ group: '', choices: '', extraPrice: null });
  }

  removeOptionGroup(index: number): void {
    this.productOptions.splice(index, 1);
  }

  get showTypeSelector(): boolean {
    if (this.enabledProductTypes.length > 1) return true;
    if (this.model?.type !== undefined && this.model?.type !== null && !this.enabledProductTypes.includes(this.model.type)) {
      return true;
    }
    return false;
  }

  isTypeEnabled(type: number): boolean {
    return this.enabledProductTypes.includes(type) || this.model?.type === type;
  }

  getSingleTypeTitle(): string {
    switch (this.model?.type) {
      case 0: return 'Digital Download Specifications';
      case 1: return 'Service & Deliverable Specifications';
      case 3: return 'Subscription Billing Rules';
      default: return 'Inventory & Fulfillment';
    }
  }

  headerButtons: PageHeaderButton[] = [
    {
      text: 'Back to Catalog',
      icon: 'arrow_back',
      routerLink: '/products/console'
    }
  ];

  catalogProducts: any[] = [];
  selectedRelatedIds: string[] = [];
  relatedSearch = '';

  get selectedRelatedProducts(): any[] {
    return this.selectedRelatedIds
      .map(id => this.catalogProducts.find(p => p.id === id))
      .filter(Boolean);
  }

  get filteredRelatedCandidates(): any[] {
    const q = this.relatedSearch.trim().toLowerCase();
    return this.catalogProducts
      .filter(p => p.id !== this.productId && !this.selectedRelatedIds.includes(p.id))
      .filter(p => !q || (p.title || '').toLowerCase().includes(q) || (p.categoryTitle || '').toLowerCase().includes(q))
      .slice(0, 8);
  }

  addRelatedProduct(id: string): void {
    if (!id || id === this.productId || this.selectedRelatedIds.includes(id)) return;
    if (this.selectedRelatedIds.length >= 12) {
      this.toast.error('You can link up to 12 related products.');
      return;
    }
    this.selectedRelatedIds.push(id);
  }

  removeRelatedProduct(id: string): void {
    this.selectedRelatedIds = this.selectedRelatedIds.filter(x => x !== id);
  }

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private api: ApiService,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    this.productId = this.route.snapshot.paramMap.get('id') || '';
    if (this.productId) {
      this.headerButtons = [
        {
          text: 'View Details',
          icon: 'visibility',
          routerLink: `/products/console/details/${this.productId}`
        },
        {
          text: 'Back to Catalog',
          icon: 'arrow_back',
          routerLink: '/products/console'
        }
      ];
    }
    this.loadCategories();
    this.loadCatalogCandidates();
    this.loadProduct();
  }

  loadCatalogCandidates(): void {
    this.api.get<any>('ProductsApi?page=1&pageSize=200').subscribe({
      next: (res) => {
        this.catalogProducts = res?.data?.items || [];
      }
    });
  }

  loadCategories(): void {
    this.api.get<any>('ProductsApi/categories').subscribe({
      next: (res) => {
        this.categories = res?.data || [];
      }
    });
  }

  loadProduct(): void {
    this.isLoading = true;
    this.api.get<any>(`ProductsApi/${this.productId}`).subscribe({
      next: (res) => {
        this.isLoading = false;
        this.model = res?.data?.product || {};
        this.galleryImages = this.parseGallery(this.model.galleryImagesJson);
        this.productOptions = this.parseOptions(this.model.productOptionsJson);
        this.productAttributesInput = this.parseAttributes(this.model.productAttributesJson);
        this.selectedRelatedIds = this.parseRelatedIds(this.model.relatedProductIdsJson);
        this.currencyCode = res?.data?.currencyCode || '';
        this.currencySymbol = res?.data?.currencySymbol || '';
        this.enableProductWeight = !!res?.data?.enableProductWeight;
        this.enableProductSkuAndBarcode = !!res?.data?.enableProductSkuAndBarcode;
        this.enableProductExpiryDate = !!res?.data?.enableProductExpiryDate;
        this.isFoodAndBeverage = !!res?.data?.isFoodAndBeverage;
        if (res?.data?.enableDelivery !== undefined) this.storeEnableDelivery = !!res.data.enableDelivery;
        if (res?.data?.enablePickup !== undefined) this.storeEnablePickup = !!res.data.enablePickup;
        if (res?.data?.enableCounterSales !== undefined) this.storeEnableCounterSales = !!res.data.enableCounterSales;
        if (Array.isArray(res?.data?.enabledProductTypes) && res.data.enabledProductTypes.length > 0) {
          this.enabledProductTypes = res.data.enabledProductTypes;
        }

        if (this.model.scheduledReleaseUtc) {
          const d = new Date(this.model.scheduledReleaseUtc);
          this.scheduledDateTimeString = d.toISOString().slice(0, 16);
        }

        setTimeout(() => {
          if (this.editorRef && this.model.fullDescription) {
            this.editorRef.nativeElement.innerHTML = this.model.fullDescription;
          }
        }, 100);
      },
      error: (err) => {
        this.isLoading = false;
        this.toast.error(err?.error?.message || 'Failed to load product.');
        this.router.navigate(['/products/console']);
      }
    });
  }

  onEditorInput(event: any): void {
    this.model.fullDescription = event.target.innerHTML;
  }

  execFormat(command: string, value: string = ''): void {
    document.execCommand(command, false, value);
  }

  insertLink(): void {
    const url = prompt('Enter destination URL:');
    if (url) {
      document.execCommand('createLink', false, url);
    }
  }

  parseGallery(raw?: string): string[] {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed
          .map((item: any) => typeof item === 'string' ? item : item?.url)
          .filter((u: any) => typeof u === 'string' && u.trim().length > 0);
      }
    } catch {}
    return [];
  }

  parseOptions(raw?: string): Array<{ group: string; choices: string; extraPrice: number | null }> {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((o: any) => ({
          group: o?.group || '',
          choices: Array.isArray(o?.choices) ? o.choices.join(', ') : (o?.choices || ''),
          extraPrice: o?.extraPrice ?? null
        }));
      }
    } catch {}
    return [];
  }

  parseAttributes(raw?: string): string {
    if (!raw) return '';
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((a: any) => typeof a === 'string').join(', ');
      }
    } catch {}
    return raw;
  }

  parseRelatedIds(raw?: string): string[] {
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter((x: any) => typeof x === 'string' && x.trim().length > 0 && x !== this.productId);
      }
    } catch {}
    return [];
  }

  onCoverFileSelected(event: any): void {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      this.toast.error('Image exceeds the 10 MB limit.');
      return;
    }

    this.isUploadingMedia = true;
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', 'store-products');

    this.api.post<any>('ProductsApi/upload-media', formData).subscribe({
      next: (res) => {
        this.isUploadingMedia = false;
        this.model.coverImageUrl = res?.data?.url;
        this.model.coverImageKey = res?.data?.key;
        this.toast.success('Product cover image updated.');
      },
      error: (err) => {
        this.isUploadingMedia = false;
        this.toast.error(err?.error?.message || 'Failed to upload image.');
      }
    });
  }

  onGalleryFilesSelected(event: any): void {
    const files: File[] = Array.from(event.target.files || []);
    event.target.value = '';
    if (files.length === 0) return;

    this.isUploadingGallery = true;
    let remaining = files.length;
    let uploadedCount = 0;

    for (const file of files) {
      if (file.size > 10 * 1024 * 1024) {
        this.toast.error(`'${file.name}' exceeds the 10 MB image limit.`);
        remaining--;
        if (remaining === 0) this.isUploadingGallery = false;
        continue;
      }

      const formData = new FormData();
      formData.append('file', file);
      formData.append('folder', 'store-products');

      this.api.post<any>('ProductsApi/upload-media', formData).subscribe({
        next: (res) => {
          if (res?.data?.url) {
            this.galleryImages.push(res.data.url);
            uploadedCount++;
          }
          remaining--;
          if (remaining === 0) {
            this.isUploadingGallery = false;
            if (uploadedCount > 0) this.toast.success(`${uploadedCount} gallery image(s) uploaded.`);
          }
        },
        error: (err) => {
          this.toast.error(err?.error?.message || `Blocked or failed to upload '${file.name}'.`);
          remaining--;
          if (remaining === 0) this.isUploadingGallery = false;
        }
      });
    }
  }

  promoteGalleryToCover(index: number): void {
    const selected = this.galleryImages[index];
    if (!selected) return;
    const prevCover = this.model.coverImageUrl;
    this.model.coverImageUrl = selected;
    this.galleryImages.splice(index, 1);
    if (prevCover) {
      this.galleryImages.unshift(prevCover);
    }
  }

  removeGalleryImage(index: number): void {
    this.galleryImages.splice(index, 1);
  }

  onVideoFileSelected(event: any): void {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      this.toast.error('Video exceeds the 50 MB limit.');
      return;
    }

    this.isUploadingVideo = true;
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', 'store-videos');

    this.api.post<any>('ProductsApi/upload-media', formData).subscribe({
      next: (res) => {
        this.isUploadingVideo = false;
        this.model.demoVideoUrl = res?.data?.url || '';
        this.toast.success('Product video uploaded.');
      },
      error: (err) => {
        this.isUploadingVideo = false;
        this.toast.error(err?.error?.message || 'Failed to upload video.');
      }
    });
  }

  removeCoverImage(): void {
    this.model.coverImageUrl = '';
    this.model.coverImageKey = '';
  }

  onSubmit(): void {
    if (!this.model.title?.trim()) {
      this.toast.error('Product title is required.');
      return;
    }

    this.model.galleryImagesJson = this.galleryImages.length > 0 ? JSON.stringify(this.galleryImages) : '';
    const cleanedOptions = this.productOptions
      .filter(o => o.group.trim() && o.choices.trim())
      .map(o => ({
        group: o.group.trim(),
        choices: o.choices.split(',').map(c => c.trim()).filter(Boolean),
        extraPrice: Number(o.extraPrice) || 0
      }));
    this.model.productOptionsJson = cleanedOptions.length > 0 ? JSON.stringify(cleanedOptions) : '';
    const cleanedAttrs = this.productAttributesInput
      .split(',')
      .map(a => a.trim())
      .filter(Boolean);
    this.model.productAttributesJson = cleanedAttrs.length > 0 ? JSON.stringify(cleanedAttrs) : '';
    this.model.relatedProductIdsJson = this.selectedRelatedIds.length > 0 ? JSON.stringify(this.selectedRelatedIds) : null;

    if (this.model.isScheduled && this.scheduledDateTimeString) {
      this.model.scheduledReleaseUtc = new Date(this.scheduledDateTimeString).toISOString();
    }

    this.isSubmitting = true;
    this.api.put<any>(`ProductsApi/${this.productId}`, this.model).subscribe({
      next: () => {
        this.isSubmitting = false;
        this.toast.success(`Product '${this.model.title}' updated successfully.`);
        this.router.navigate(['/products/console']);
      },
      error: (err) => {
        this.isSubmitting = false;
        this.toast.error(err?.error?.message || 'Failed to update product.');
      }
    });
  }
}
