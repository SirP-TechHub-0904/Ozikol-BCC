import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { Subscription } from 'rxjs';
import { ApiService } from '../../core/services/api.service';
import { CartService } from '../../core/services/cart.service';
import { ToastService } from '../../core/services/toast.service';
import { StorePresenceService } from '../../core/services/store-presence.service';
import { ContentHydrationService } from '../admin/content/templates/services/content-hydration.service';

@Component({
  selector: 'app-store-product-details',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  template: `
    <!-- Live Hydrated Custom Product Detail Template (when an active store_product_detail template is installed in DB) -->
    <div
      *ngIf="!isLoading && product && hydratedPdpHtml"
      class="oz-hydrated-store-pdp"
      [innerHTML]="hydratedPdpHtml"
      (click)="onHydratedClick($event)"
    ></div>

    <!-- Built-in Product Details UI (fallback when no active store_product_detail template is installed) -->
    <div class="product-details-container" *ngIf="!hydratedPdpHtml || isLoading">
      <!-- Breadcrumbs -->
      <nav class="breadcrumb-nav">
        <a routerLink="/store" class="crumb-link">Storefront</a>
        <span class="crumb-sep">/</span>
        <span *ngIf="product?.category" class="crumb-link">{{ product.category.title }}</span>
        <span *ngIf="product?.category" class="crumb-sep">/</span>
        <span class="current">{{ product?.title || 'Product Details' }}</span>
      </nav>

      <div *ngIf="isLoading" class="loading-state">
        <div class="spinner"></div>
        <span>Loading product details...</span>
      </div>

      <div *ngIf="!isLoading && product" class="details-grid">
        <!-- Media Column (Vertical Thumbnail Rail + On-Hover Zoom + Carousel Arrows + Video View) -->
        <div class="media-column">
          <div class="store-gallery-showcase">
            <!-- Left Vertical Thumbnail Rail (Horizontal on mobile) -->
            <div class="store-vertical-rail" *ngIf="allImages.length > 1 || product.demoVideoUrl">
              <button
                type="button"
                class="media-thumb"
                *ngFor="let img of allImages"
                [class.active]="activeMediaType === 'image' && activeImageUrl === img"
                (click)="selectImage(img)"
              >
                <img [src]="img" [alt]="product.title" />
              </button>
              <button
                type="button"
                class="media-thumb video-thumb"
                *ngIf="product.demoVideoUrl"
                [class.active]="activeMediaType === 'video'"
                (click)="selectVideo()"
                title="Play Product Video"
              >
                <span class="material-symbols-outlined">play_circle</span>
                <span>Video</span>
              </button>
            </div>

            <!-- Main Interactive Stage -->
            <div
              class="main-image-card"
              [class.zoomable]="activeMediaType === 'image' && !!activeImageUrl"
              [class.is-zoomed]="isZooming"
              (mousemove)="onStageMouseMove($event)"
              (mouseenter)="onStageMouseEnter()"
              (mouseleave)="onStageMouseLeave()"
            >
              <video *ngIf="activeMediaType === 'video' && product.demoVideoUrl" [src]="product.demoVideoUrl" controls class="product-video"></video>
              <img
                *ngIf="activeMediaType === 'image' && activeImageUrl"
                [src]="activeImageUrl"
                [alt]="product.title"
                class="product-cover"
                [style.transform]="isZooming ? 'scale(2.15)' : 'scale(1)'"
                [style.transformOrigin]="zoomOrigin"
              />
              <div *ngIf="activeMediaType === 'image' && !activeImageUrl" class="cover-placeholder">
                <span class="material-symbols-outlined">{{ getTypeIcon(product.type) }}</span>
              </div>
              <span *ngIf="showTypeBadge" class="type-badge" [ngClass]="'badge-' + product.type">{{ getTypeName(product.type) }}</span>

              <span class="zoom-hint-pill" *ngIf="activeMediaType === 'image' && activeImageUrl && !isZooming">
                <span class="material-symbols-outlined">zoom_in</span>
                <span>Hover to zoom</span>
              </span>

              <button
                *ngIf="totalMediaSlots > 1"
                type="button"
                class="stage-nav-btn prev"
                (click)="$event.stopPropagation(); stepMedia(-1)"
                aria-label="Previous image"
              >
                <span class="material-symbols-outlined">chevron_left</span>
              </button>
              <button
                *ngIf="totalMediaSlots > 1"
                type="button"
                class="stage-nav-btn next"
                (click)="$event.stopPropagation(); stepMedia(1)"
                aria-label="Next image"
              >
                <span class="material-symbols-outlined">chevron_right</span>
              </button>
            </div>
          </div>
        </div>

        <!-- Info Column -->
        <div class="info-column">
          <div class="category-eyebrow">{{ product.category?.title || 'General' }}</div>
          <h1 class="product-title">{{ product.title }}</h1>

          <div class="price-strip">
            <span class="main-price">{{ currencySymbol }}{{ product.price | number:'1.2-2' }}</span>
            <span *ngIf="product.compareAtPrice" class="compare-price">{{ currencySymbol }}{{ product.compareAtPrice | number:'1.2-2' }}</span>
            <span class="currency-tag">{{ currencyCode }}</span>
          </div>

          <div *ngIf="product.shortDescription || product.fullDescription" class="desc-preview-block">
            <p *ngIf="product.shortDescription" class="short-desc clamped-2">{{ product.shortDescription }}</p>
            <button *ngIf="hasExpandableDescription" type="button" class="btn-read-more" (click)="showDescriptionModal = true">
              <span>Read more</span>
              <span class="material-symbols-outlined">open_in_full</span>
            </button>
          </div>

          <!-- Specifications Box -->
          <div class="specs-card">
            <h3 class="specs-title">
              <span class="material-symbols-outlined">verified</span>
              <span>Included Specifications & Features</span>
            </h3>

            <!-- Software specs -->
            <div *ngIf="product.type === 0" class="spec-rows">
              <div *ngIf="product.versionTag" class="spec-item">
                <span class="spec-k">Version:</span>
                <span class="spec-v font-mono">{{ product.versionTag }}</span>
              </div>
              <div *ngIf="product.fileSize" class="spec-item">
                <span class="spec-k">Package Size:</span>
                <span class="spec-v">{{ product.fileSize }}</span>
              </div>
              <div *ngIf="product.requiresLicenseKey" class="spec-item">
                <span class="spec-k">Licensing:</span>
                <span class="spec-v text-blue">Unique License Key Issued on Purchase</span>
              </div>
            </div>

            <!-- Service specs -->
            <div *ngIf="product.type === 1" class="spec-rows">
              <div *ngIf="product.deliveryTimeframeDays" class="spec-item">
                <span class="spec-k">Delivery Turnaround:</span>
                <span class="spec-v">{{ product.deliveryTimeframeDays }} business days</span>
              </div>
              <div *ngIf="product.consultationDurationMinutes" class="spec-item">
                <span class="spec-k">Consultation Time:</span>
                <span class="spec-v">{{ product.consultationDurationMinutes }} minutes</span>
              </div>
              <div *ngIf="product.deliverablesSummary" class="spec-item">
                <span class="spec-k">Scope:</span>
                <span class="spec-v">{{ product.deliverablesSummary }}</span>
              </div>
            </div>

            <!-- Physical / Food & Beverage specs -->
            <div *ngIf="product.type === 2" class="spec-rows">
              <div class="spec-item">
                <span class="spec-k">Availability:</span>
                <span class="spec-v text-green" *ngIf="!product.trackInventory">Available</span>
                <span class="spec-v text-green" *ngIf="product.trackInventory && product.stockQuantity > 0">{{ product.stockQuantity }} in stock</span>
                <span class="spec-v" style="color:#dc2626;" *ngIf="product.trackInventory && product.stockQuantity <= 0">Sold Out</span>
              </div>
              <div *ngIf="product.weightKg" class="spec-item">
                <span class="spec-k">Weight:</span>
                <span class="spec-v">{{ product.weightKg }} kg</span>
              </div>
              <div *ngIf="productAttributes.length > 0" class="attr-pills-row">
                <span class="attr-pill" *ngFor="let attr of productAttributes">{{ attr }}</span>
              </div>
            </div>

            <!-- Selectable Product Options / Add-ons -->
            <div *ngIf="productOptions.length > 0" class="options-selector-box">
              <div class="opt-group" *ngFor="let og of productOptions">
                <span class="opt-group-label">{{ og.group }} <span *ngIf="og.extraPrice > 0" class="opt-extra">(+{{ currencySymbol }}{{ og.extraPrice | number:'1.2-2' }})</span></span>
                <div class="opt-choices">
                  <button
                    type="button"
                    class="opt-choice-btn"
                    *ngFor="let choice of og.choices"
                    [class.active]="selectedOptions[og.group] === choice"
                    (click)="selectedOptions[og.group] = choice"
                  >{{ choice }}</button>
                </div>
              </div>
            </div>

            <!-- Subscription specs -->
            <div *ngIf="product.type === 3" class="spec-rows">
              <div class="spec-item">
                <span class="spec-k">Billing Cycle:</span>
                <span class="spec-v">{{ product.billingInterval === 0 ? 'Monthly' : (product.billingInterval === 1 ? 'Quarterly' : 'Yearly') }}</span>
              </div>
              <div *ngIf="product.trialPeriodDays" class="spec-item">
                <span class="spec-k">Free Trial:</span>
                <span class="spec-v text-emerald">{{ product.trialPeriodDays }} days free</span>
              </div>
            </div>
          </div>

          <!-- Optional Add-On / Frequently Added Checkboxes (Curated by Store) -->
          <div class="upsell-box" *ngIf="relatedProducts.length > 0">
            <div class="upsell-head">
              <span class="material-symbols-outlined">add_circle</span>
              <span>Would you like to add?</span>
            </div>
            <div class="upsell-list">
              <label
                class="upsell-row"
                *ngFor="let rp of relatedProducts"
                [class.checked]="isAddonChecked(rp.id)"
              >
                <input
                  type="checkbox"
                  [checked]="isAddonChecked(rp.id)"
                  (change)="toggleAddon(rp.id)"
                />
                <img *ngIf="rp.coverImageUrl" [src]="rp.coverImageUrl" [alt]="rp.title" class="upsell-thumb" />
                <div class="upsell-info">
                  <span class="upsell-title">{{ rp.title }}</span>
                  <span class="upsell-cat">{{ rp.categoryTitle }}</span>
                </div>
                <span class="upsell-price">+{{ currencySymbol }}{{ rp.price | number:'1.2-2' }}</span>
              </label>
            </div>
          </div>

          <!-- Purchase Controls -->
          <div class="purchase-controls">
            <div class="quantity-picker">
              <button type="button" (click)="qty = Math.max(1, qty - 1)" class="qty-btn">-</button>
              <input type="number" [(ngModel)]="qty" min="1" class="qty-input" />
              <button type="button" (click)="qty = qty + 1" class="qty-btn">+</button>
            </div>

            <button type="button" (click)="onAddToCart()" class="btn-cart">
              <span class="material-symbols-outlined">shopping_cart</span>
              <span>{{ checkedAddonIds.length > 0 ? ('Add to Cart · ' + currencySymbol + (combinedTotal | number:'1.2-2')) : 'Add to Cart' }}</span>
            </button>

            <button type="button" (click)="onBuyNow()" class="btn-buy-now">
              <span>Buy Now</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Full Description Modal -->
      <div class="desc-modal-backdrop" *ngIf="showDescriptionModal && product" (click)="showDescriptionModal = false">
        <div class="desc-modal" (click)="$event.stopPropagation()">
          <div class="desc-modal-head">
            <div>
              <span class="desc-modal-eyebrow">{{ product.category?.title || 'Product Details' }}</span>
              <h3>{{ product.title }}</h3>
            </div>
            <button type="button" class="desc-modal-close" (click)="showDescriptionModal = false" aria-label="Close">✕</button>
          </div>
          <div class="desc-modal-body">
            <div class="modal-sec" *ngIf="product.shortDescription">
              <div class="modal-sub-label">Overview</div>
              <p class="modal-short-desc">{{ product.shortDescription }}</p>
            </div>
            <div class="modal-sec" *ngIf="product.fullDescription">
              <div class="modal-sub-label">Full Description</div>
              <div class="rich-html-body" [innerHTML]="product.fullDescription"></div>
            </div>
            <div class="modal-sec" *ngIf="productAttributes.length > 0">
              <div class="modal-sub-label">Attributes</div>
              <div class="attr-pills-row">
                <span class="attr-pill" *ngFor="let attr of productAttributes">{{ attr }}</span>
              </div>
            </div>
          </div>
          <div class="desc-modal-foot">
            <button type="button" class="btn-modal-close" (click)="showDescriptionModal = false">Close</button>
          </div>
        </div>
      </div>

      <!-- Related Products / You May Also Like -->
      <section *ngIf="!isLoading && relatedProducts.length > 0" class="related-section">
        <div class="related-header">
          <div>
            <h2 class="related-heading">You May Also Like</h2>
            <p class="related-sub">Recommended pairings and similar items from our store.</p>
          </div>
          <a routerLink="/store" class="related-all-link">
            <span>Browse Full Store</span>
            <span class="material-symbols-outlined">arrow_forward</span>
          </a>
        </div>

        <div class="related-grid">
          <div class="related-card" *ngFor="let rp of relatedProducts">
            <a [routerLink]="['/store/product', rp.slug]" class="rel-media">
              <img *ngIf="rp.coverImageUrl" [src]="rp.coverImageUrl" [alt]="rp.title" class="rel-img" />
              <div *ngIf="!rp.coverImageUrl" class="rel-placeholder">
                <span class="material-symbols-outlined">{{ getTypeIcon(rp.type) }}</span>
              </div>
            </a>
            <div class="rel-body">
              <span class="rel-category">{{ rp.categoryTitle }}</span>
              <a [routerLink]="['/store/product', rp.slug]" class="rel-title">{{ rp.title }}</a>
              <p *ngIf="rp.shortDescription" class="rel-desc">{{ rp.shortDescription }}</p>
              <div class="rel-footer">
                <div class="rel-price-wrap">
                  <span class="rel-price">{{ currencySymbol }}{{ rp.price | number:'1.2-2' }}</span>
                  <span *ngIf="rp.compareAtPrice" class="rel-compare">{{ currencySymbol }}{{ rp.compareAtPrice | number:'1.2-2' }}</span>
                </div>
                <button type="button" class="rel-add-btn" (click)="addRelatedToCart(rp)" title="Add to Cart">
                  <span class="material-symbols-outlined">add_shopping_cart</span>
                  <span>Add</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  `,
  styles: [`
    .product-details-container { width: 100%; padding: 20px 24px; box-sizing: border-box; }

    .breadcrumb-nav { display: flex; align-items: center; gap: 8px; font-size: 13px; color: #64748b; margin-bottom: 24px; }
    .crumb-link { color: #0050e5; text-decoration: none; }
    .crumb-link:hover { text-decoration: underline; }
    .crumb-sep { color: #cbd5e1; }
    .current { color: #1e293b; font-weight: 600; }

    .details-grid { display: grid; grid-template-columns: minmax(340px, 520px) 1fr; gap: 36px; margin-bottom: 40px; }
    @media (max-width: 900px) { .details-grid { grid-template-columns: 1fr; } }

    .store-gallery-showcase { display: flex; gap: 12px; align-items: flex-start; }
    .store-vertical-rail {
      display: flex; flex-direction: column; gap: 8px; max-height: 410px; overflow-y: auto;
      scrollbar-width: thin; flex-shrink: 0;
    }
    @media (max-width: 640px) {
      .store-gallery-showcase { flex-direction: column-reverse; }
      .store-vertical-rail { flex-direction: row; width: 100%; max-height: none; overflow-x: auto; padding-bottom: 4px; }
    }

    .main-image-card {
      flex: 1; width: 100%; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; position: relative;
      height: 410px; display: flex; align-items: center; justify-content: center;
    }
    .main-image-card.zoomable { cursor: zoom-in; }
    .main-image-card.is-zoomed { cursor: crosshair; }
    .product-cover { width: 100%; height: 100%; object-fit: contain; background: #f8fafc; transition: transform 0.14s ease-out; will-change: transform; pointer-events: none; }
    .product-video { width: 100%; height: 100%; object-fit: contain; background: #0f172a; }
    .zoom-hint-pill {
      position: absolute; bottom: 12px; right: 12px; display: inline-flex; align-items: center; gap: 4px;
      padding: 4px 9px; border-radius: 999px; background: rgba(15,23,42,0.68); color: #ffffff;
      font-size: 11px; font-weight: 600; pointer-events: none;
    }
    .zoom-hint-pill .material-symbols-outlined { font-size: 14px; }
    .stage-nav-btn {
      position: absolute; top: 50%; transform: translateY(-50%); width: 36px; height: 48px;
      border: none; border-radius: 8px; background: rgba(15,23,42,0.48); color: #ffffff;
      display: inline-flex; align-items: center; justify-content: center; cursor: pointer; transition: background 0.15s;
    }
    .stage-nav-btn:hover { background: rgba(15,23,42,0.78); }
    .stage-nav-btn.prev { left: 10px; }
    .stage-nav-btn.next { right: 10px; }
    .stage-nav-btn .material-symbols-outlined { font-size: 22px; }
    .media-thumb {
      width: 68px; height: 68px; border-radius: 8px; overflow: hidden; border: 2px solid #e2e8f0;
      padding: 0; background: #fff; cursor: pointer; flex-shrink: 0; display: flex; flex-direction: column;
      align-items: center; justify-content: center; gap: 2px;
    }
    .media-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .media-thumb.active { border-color: #0050e5; box-shadow: 0 0 0 2px rgba(0,80,229,0.2); }
    .video-thumb { background: #0f172a; color: #fff; font-size: 11px; font-weight: 700; }
    .video-thumb .material-symbols-outlined { font-size: 24px; color: #60a5fa; }
    .cover-placeholder { color: #94a3b8; font-size: 64px; }
    .cover-placeholder span { font-size: 80px; }

    .type-badge {
      position: absolute; top: 16px; left: 16px; font-size: 11px; font-weight: 700; padding: 4px 10px; border-radius: 6px;
      text-transform: uppercase; letter-spacing: 0.5px;
    }
    .badge-0 { background: #e0e7ff; color: #4338ca; }
    .badge-1 { background: #dcfce7; color: #15803d; }
    .badge-2 { background: #fef3c7; color: #b45309; }
    .badge-3 { background: #f3e8ff; color: #7e22ce; }

    .info-column { display: flex; flex-direction: column; }
    .category-eyebrow { font-size: 12px; font-weight: 700; color: #0050e5; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 6px; }
    .product-title { font-size: 28px; font-weight: 800; color: #0f172a; margin: 0 0 14px; line-height: 1.25; }

    .price-strip { display: flex; align-items: baseline; gap: 10px; margin-bottom: 16px; }
    .main-price { font-size: 32px; font-weight: 800; color: #0f172a; }
    .compare-price { font-size: 18px; color: #94a3b8; text-decoration: line-through; }
    .currency-tag { font-size: 13px; font-weight: 600; color: #64748b; background: #f1f5f9; padding: 2px 8px; border-radius: 4px; }

    .desc-preview-block { margin-bottom: 20px; }
    .short-desc { font-size: 15px; color: #475569; line-height: 1.6; margin: 0 0 8px; }
    .clamped-2 { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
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
    .modal-sec { margin-bottom: 16px; }
    .modal-sec:last-child { margin-bottom: 0; }
    .modal-sub-label { font-size: 11.5px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.4px; margin-bottom: 6px; }
    .modal-short-desc { margin: 0; font-size: 14.5px; color: #334155; line-height: 1.65; }
    .desc-modal-foot { padding: 12px 22px; border-top: 1px solid #e2e8f0; background: #f8fafc; display: flex; justify-content: flex-end; }
    .btn-modal-close { padding: 8px 18px; border-radius: 8px; border: none; background: #0050e5; color: #ffffff; font-size: 13.5px; font-weight: 600; cursor: pointer; }
    .btn-modal-close:hover { background: #003ebd; }

    .specs-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px; margin-bottom: 24px; }
    .specs-title {
      display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 700; color: #1e293b; text-transform: uppercase;
      letter-spacing: 0.5px; margin: 0 0 12px;
    }
    .specs-title span { font-size: 18px; color: #0050e5; }
    .spec-rows { display: flex; flex-direction: column; gap: 8px; }
    .spec-item { display: flex; justify-content: space-between; font-size: 13px; padding-bottom: 6px; border-bottom: 1px dashed #e2e8f0; }
    .spec-item:last-child { border-bottom: none; padding-bottom: 0; }
    .spec-k { color: #64748b; font-weight: 500; }
    .spec-v { font-weight: 600; color: #0f172a; }
    .font-mono { font-family: monospace; }
    .text-blue { color: #0050e5; }
    .text-green { color: #16a34a; }
    .text-emerald { color: #059669; }
    .attr-pills-row { display: flex; flex-wrap: wrap; gap: 6px; padding-top: 6px; }
    .attr-pill { background: #e0f2fe; color: #0369a1; font-size: 11.5px; font-weight: 600; padding: 3px 9px; border-radius: 999px; }
    .options-selector-box { margin-top: 12px; padding-top: 12px; border-top: 1px dashed #e2e8f0; display: flex; flex-direction: column; gap: 10px; }
    .opt-group-label { display: block; font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 6px; }
    .opt-extra { color: #0050e5; font-weight: 600; }
    .opt-choices { display: flex; flex-wrap: wrap; gap: 6px; }
    .opt-choice-btn { padding: 5px 12px; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; color: #334155; font-size: 12.5px; font-weight: 600; cursor: pointer; }
    .opt-choice-btn.active { border-color: #0050e5; background: rgba(0,80,229,0.08); color: #0050e5; }

    .upsell-box { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; margin-bottom: 20px; }
    .upsell-head { display: flex; align-items: center; gap: 7px; font-size: 13.5px; font-weight: 700; color: #0f172a; margin-bottom: 10px; }
    .upsell-head .material-symbols-outlined { font-size: 18px; color: #0050e5; }
    .upsell-list { display: flex; flex-direction: column; gap: 7px; }
    .upsell-row {
      display: flex; align-items: center; gap: 10px; padding: 8px 10px; border-radius: 9px;
      border: 1px solid #e2e8f0; background: #f8fafc; cursor: pointer; transition: all 0.14s;
    }
    .upsell-row:hover { border-color: #94a3b8; }
    .upsell-row.checked { border-color: #0050e5; background: rgba(0,80,229,0.06); }
    .upsell-row input[type="checkbox"] { width: 16px; height: 16px; accent-color: #0050e5; cursor: pointer; flex-shrink: 0; }
    .upsell-thumb { width: 34px; height: 34px; border-radius: 6px; object-fit: cover; flex-shrink: 0; }
    .upsell-info { display: flex; flex-direction: column; flex: 1; min-width: 0; }
    .upsell-title { font-size: 13px; font-weight: 600; color: #0f172a; }
    .upsell-cat { font-size: 11px; color: #64748b; }
    .upsell-price { font-size: 13px; font-weight: 700; color: #0050e5; white-space: nowrap; }

    .purchase-controls { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
    .quantity-picker { display: flex; align-items: center; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; }
    .qty-btn { width: 36px; height: 42px; border: none; background: transparent; font-size: 16px; cursor: pointer; color: #475569; }
    .qty-input { width: 44px; text-align: center; border: none; font-size: 15px; font-weight: 600; outline: none; }

    .btn-cart {
      flex: 1; min-width: 140px; display: inline-flex; align-items: center; justify-content: center; gap: 8px;
      background: rgba(0,80,229,0.08); color: #0050e5; border: 1px solid rgba(0,80,229,0.25); height: 44px; border-radius: 8px;
      font-size: 15px; font-weight: 700; cursor: pointer; transition: all 0.2s;
    }
    .btn-cart:hover { background: #0050e5; color: #fff; }

    .btn-buy-now {
      flex: 1; min-width: 140px; background: #0050e5; color: #ffffff; border: none; height: 44px; border-radius: 8px;
      font-size: 15px; font-weight: 700; cursor: pointer; transition: background 0.2s;
    }
    .btn-buy-now:hover { background: #003ebd; }

    .rich-description-section {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 32px; margin-top: 20px;
    }
    .section-heading { font-size: 20px; font-weight: 700; color: #0f172a; margin: 0 0 18px; padding-bottom: 12px; border-bottom: 1px solid #e2e8f0; }
    .rich-html-body { font-size: 15px; line-height: 1.7; color: #334155; }

    .related-section { margin-top: 40px; padding-top: 28px; border-top: 1px solid #e2e8f0; }
    .related-header { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; flex-wrap: wrap; margin-bottom: 20px; }
    .related-heading { margin: 0 0 4px; font-size: 22px; font-weight: 800; color: #0f172a; }
    .related-sub { margin: 0; font-size: 13.5px; color: #64748b; }
    .related-all-link { display: inline-flex; align-items: center; gap: 5px; font-size: 13.5px; font-weight: 600; color: #0050e5; text-decoration: none; }
    .related-all-link:hover { text-decoration: underline; }
    .related-all-link .material-symbols-outlined { font-size: 17px; }
    .related-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); gap: 20px; }
    .related-card {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;
      display: flex; flex-direction: column; transition: transform 0.2s, box-shadow 0.2s, border-color 0.2s;
    }
    .related-card:hover { transform: translateY(-3px); box-shadow: 0 10px 18px -6px rgba(15,23,42,0.1); border-color: #cbd5e1; }
    .rel-media { display: block; height: 165px; background: #f8fafc; overflow: hidden; }
    .rel-img { width: 100%; height: 100%; object-fit: cover; transition: transform 0.3s; }
    .related-card:hover .rel-img { transform: scale(1.04); }
    .rel-placeholder { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: #94a3b8; }
    .rel-placeholder .material-symbols-outlined { font-size: 42px; }
    .rel-body { padding: 14px; display: flex; flex-direction: column; flex: 1; }
    .rel-category { font-size: 11px; font-weight: 600; color: #64748b; text-transform: uppercase; margin-bottom: 4px; }
    .rel-title { font-size: 15px; font-weight: 700; color: #0f172a; text-decoration: none; line-height: 1.3; margin-bottom: 6px; }
    .rel-title:hover { color: #0050e5; }
    .rel-desc { font-size: 12.5px; color: #64748b; margin: 0 0 12px; line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .rel-footer { display: flex; align-items: center; justify-content: space-between; margin-top: auto; padding-top: 10px; border-top: 1px solid #f1f5f9; gap: 8px; }
    .rel-price-wrap { display: flex; align-items: baseline; gap: 6px; }
    .rel-price { font-size: 16px; font-weight: 800; color: #0f172a; }
    .rel-compare { font-size: 12px; color: #94a3b8; text-decoration: line-through; }
    .rel-add-btn {
      display: inline-flex; align-items: center; gap: 5px; padding: 6px 12px; border-radius: 8px;
      background: rgba(0,80,229,0.08); color: #0050e5; border: 1px solid rgba(0,80,229,0.22);
      font-size: 12.5px; font-weight: 600; cursor: pointer; transition: all 0.16s;
    }
    .rel-add-btn:hover { background: #0050e5; color: #ffffff; border-color: #0050e5; }
    .rel-add-btn .material-symbols-outlined { font-size: 16px; }

    .loading-state { text-align: center; padding: 64px; color: #64748b; }
    .spinner { width: 36px; height: 36px; border: 3px solid #e2e8f0; border-top-color: #0050e5; border-radius: 50%; animation: spin 0.8s linear infinite; margin: 0 auto 12px; }
    @keyframes spin { to { transform: rotate(360deg); } }
  `]
})
export class StoreProductDetailsComponent implements OnInit, OnDestroy {
  product: any = null;
  relatedProducts: any[] = [];
  checkedAddonIds: string[] = [];
  allImages: string[] = [];
  productOptions: Array<{ group: string; choices: string[]; extraPrice: number }> = [];
  productAttributes: string[] = [];
  selectedOptions: Record<string, string> = {};
  activeImageUrl = '';
  activeMediaType: 'image' | 'video' = 'image';
  isZooming = false;
  zoomOrigin = '50% 50%';
  showDescriptionModal = false;
  qty = 1;
  isLoading = true;
  currencySymbol = '';
  currencyCode = '';
  enabledProductTypes: number[] = [2];
  Math = Math;

  // Active DB Template Hydration State
  isLandingMode = false;
  activePdpTemplate: any = null;
  hydratedPdpHtml: SafeHtml | null = null;
  private cartSub?: Subscription;
  private readonly styleElementId = 'oz-store-pdp-tpl-css';

  get showTypeBadge(): boolean {
    return this.enabledProductTypes.length > 1;
  }

  get totalMediaSlots(): number {
    return this.allImages.length + (this.product?.demoVideoUrl ? 1 : 0);
  }

  get hasExpandableDescription(): boolean {
    const shortLen = (this.product?.shortDescription || '').trim().length;
    const fullLen = (this.product?.fullDescription || '').replace(/<[^>]+>/g, '').trim().length;
    return fullLen > 0 || shortLen > 95;
  }

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private api: ApiService,
    private cartService: CartService,
    private toast: ToastService,
    private presence: StorePresenceService,
    private sanitizer: DomSanitizer,
    private contentHydrator: ContentHydrationService
  ) {}

  ngOnInit(): void {
    this.api.get<any>('StorePublicApi/bootstrap').subscribe({
      next: (raw) => { const res: any = raw?.value ?? raw;
        this.isLandingMode = res?.data?.storeOperatingMode === 'landing';
        if (this.activePdpTemplate && this.product) this.rebuildHydratedPdp();
      }
    });

    this.api.get<any>('WebsiteContentApi/theme/active-templates').subscribe({
      next: (res) => {
        const list: any[] = res?.data || [];
        const tpl = list.find(t => (t.categoryKey || '').toLowerCase() === 'store_product_detail' && t.htmlTemplate);
        if (tpl) {
          this.activePdpTemplate = tpl;
          this.injectTemplateCss(tpl.cssStyles || '');
          if (this.product) this.rebuildHydratedPdp();
        }
      },
      error: () => { /* gracefully stay on built-in PDP */ }
    });

    this.cartSub = this.cartService.items$.subscribe(() => {
      if (this.activePdpTemplate && this.product) {
        this.rebuildHydratedPdp();
      }
    });

    this.route.paramMap.subscribe(params => {
      const slug = params.get('slug');
      if (slug) {
        this.qty = 1;
        this.loadProduct(slug);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  }

  ngOnDestroy(): void {
    this.cartSub?.unsubscribe();
    const el = document.getElementById(this.styleElementId);
    if (el) el.remove();
  }

  private injectTemplateCss(css: string): void {
    let styleEl = document.getElementById(this.styleElementId) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = this.styleElementId;
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = css || '';
  }

  private rebuildHydratedPdp(): void {
    if (!this.activePdpTemplate?.htmlTemplate || !this.product) {
      this.hydratedPdpHtml = null;
      return;
    }

    const cartQtyMap: Record<string, number> = {};
    const items: any[] = (this.cartService as any).itemsSubject?.value || [];
    for (const it of items) {
      if (it?.productId) {
        cartQtyMap[it.productId] = Number(it.quantity) || 0;
      }
    }

    const prodForHydration = {
      ...this.product,
      categoryTitle: this.product.categoryTitle || this.product.category?.title || '',
      descriptionHtml: this.product.fullDescription || this.product.descriptionHtml || this.product.shortDescription || ''
    };

    const html = this.contentHydrator.hydrate(
      this.activePdpTemplate.htmlTemplate,
      {
        companyName: localStorage.getItem('tenant_name') || 'Store',
        store: {
          isDefaultLanding: this.isLandingMode,
          currencySymbol: this.currencySymbol,
          product: prodForHydration,
          relatedProducts: this.relatedProducts,
          cartQtyMap
        }
      } as any,
      'store_product_detail'
    );

    this.hydratedPdpHtml = this.sanitizer.bypassSecurityTrustHtml(html);
  }

  onHydratedClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target) return;

    const addBtn = target.closest('[data-oz-add-to-cart]') as HTMLElement | null;
    if (addBtn) {
      event.preventDefault();
      const pid = addBtn.getAttribute('data-oz-add-to-cart');
      if (this.product && pid === this.product.id) {
        this.onAddToCart();
      } else {
        const rp = this.relatedProducts.find(r => r.id === pid);
        if (rp) this.addRelatedToCart(rp);
      }
      return;
    }

    const buyBtn = target.closest('[data-oz-buy-now]') as HTMLElement | null;
    if (buyBtn) {
      event.preventDefault();
      const pid = buyBtn.getAttribute('data-oz-buy-now');
      if (this.product && pid === this.product.id) {
        this.cartService.addItem(this.product, this.qty);
        this.router.navigate([this.isLandingMode ? '/checkout' : '/store/checkout']);
      } else {
        const rp = this.relatedProducts.find(r => r.id === pid);
        if (rp) {
          this.cartService.addItem(rp, 1);
          this.router.navigate([this.isLandingMode ? '/checkout' : '/store/checkout']);
        }
      }
      return;
    }

    const link = target.closest('a[href]') as HTMLAnchorElement | null;
    if (link) {
      const href = link.getAttribute('href') || '';
      if (href.startsWith('/')) {
        event.preventDefault();
        this.router.navigateByUrl(href);
      }
    }
  }

  loadProduct(slug: string): void {
    this.isLoading = true;
    this.api.get<any>(`ProductsApi/public/${slug}`).subscribe({
      next: (res) => {
        this.isLoading = false;
        this.product = res?.data?.product;
        if (this.product?.title) {
          this.presence.trackPage(this.product.title);
        }
        this.relatedProducts = Array.isArray(res?.data?.relatedProducts) ? res.data.relatedProducts : [];
        this.checkedAddonIds = [];
        this.currencySymbol = res?.data?.currencySymbol || '';
        this.currencyCode = res?.data?.currencyCode || '';
        if (Array.isArray(res?.data?.enabledProductTypes) && res.data.enabledProductTypes.length > 0) {
          this.enabledProductTypes = res.data.enabledProductTypes;
        }
        this.initMedia();
        if (this.activePdpTemplate && this.product) {
          this.rebuildHydratedPdp();
        }
      },
      error: () => {
        this.isLoading = false;
        this.toast.error('Product not found.');
        this.router.navigate(['/store']);
      }
    });
  }

  addRelatedToCart(rp: any): void {
    if (!rp) return;
    this.cartService.addItem(rp, 1);
    this.toast.success(`"${rp.title}" added to cart.`);
  }

  initMedia(): void {
    const imgs: string[] = [];
    if (this.product?.coverImageUrl) imgs.push(this.product.coverImageUrl);
    if (this.product?.galleryImagesJson) {
      try {
        const parsed = JSON.parse(this.product.galleryImagesJson);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            const url = typeof item === 'string' ? item : item?.url;
            if (url && !imgs.includes(url)) imgs.push(url);
          }
        }
      } catch {}
    }
    this.allImages = imgs;
    this.activeImageUrl = imgs[0] || '';
    this.activeMediaType = this.activeImageUrl ? 'image' : (this.product?.demoVideoUrl ? 'video' : 'image');

    this.productOptions = [];
    this.selectedOptions = {};
    if (this.product?.productOptionsJson) {
      try {
        const parsed = JSON.parse(this.product.productOptionsJson);
        if (Array.isArray(parsed)) {
          this.productOptions = parsed
            .filter((o: any) => o?.group && Array.isArray(o?.choices) && o.choices.length > 0)
            .map((o: any) => ({ group: o.group, choices: o.choices, extraPrice: Number(o.extraPrice) || 0 }));
          for (const og of this.productOptions) {
            this.selectedOptions[og.group] = og.choices[0];
          }
        }
      } catch {}
    }

    this.productAttributes = [];
    if (this.product?.productAttributesJson) {
      try {
        const parsed = JSON.parse(this.product.productAttributesJson);
        if (Array.isArray(parsed)) {
          this.productAttributes = parsed.filter((a: any) => typeof a === 'string' && a.trim().length > 0);
        }
      } catch {}
    }
  }

  selectImage(url: string): void {
    this.activeImageUrl = url;
    this.activeMediaType = 'image';
    this.isZooming = false;
  }

  selectVideo(): void {
    this.activeMediaType = 'video';
    this.isZooming = false;
  }

  stepMedia(delta: number): void {
    const slots: Array<{ mode: 'image' | 'video'; url: string }> = this.allImages.map(u => ({ mode: 'image', url: u }));
    if (this.product?.demoVideoUrl) {
      slots.push({ mode: 'video', url: this.product.demoVideoUrl });
    }
    if (slots.length <= 1) return;

    let currentIdx = this.activeMediaType === 'video'
      ? slots.length - 1
      : slots.findIndex(s => s.mode === 'image' && s.url === this.activeImageUrl);
    if (currentIdx < 0) currentIdx = 0;

    const nextIdx = (currentIdx + delta + slots.length) % slots.length;
    const target = slots[nextIdx];
    this.activeMediaType = target.mode;
    if (target.mode === 'image') this.activeImageUrl = target.url;
    this.isZooming = false;
  }

  onStageMouseEnter(): void {
    if (this.activeMediaType === 'image' && this.activeImageUrl) {
      this.isZooming = true;
    }
  }

  onStageMouseMove(event: MouseEvent): void {
    if (this.activeMediaType !== 'image' || !this.activeImageUrl) return;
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

  get combinedTotal(): number {
    const base = (Number(this.product?.price) || 0) * Math.max(1, this.qty || 1);
    const addons = this.relatedProducts
      .filter(rp => this.checkedAddonIds.includes(rp.id))
      .reduce((sum, rp) => sum + (Number(rp.price) || 0), 0);
    return base + addons;
  }

  isAddonChecked(id: string): boolean {
    return this.checkedAddonIds.includes(id);
  }

  toggleAddon(id: string): void {
    if (this.checkedAddonIds.includes(id)) {
      this.checkedAddonIds = this.checkedAddonIds.filter(x => x !== id);
    } else {
      this.checkedAddonIds = [...this.checkedAddonIds, id];
    }
  }

  onAddToCart(): void {
    if (!this.product) return;
    this.cartService.addItem(this.product, this.qty);
    const checkedAddons = this.relatedProducts.filter(rp => this.checkedAddonIds.includes(rp.id));
    for (const addon of checkedAddons) {
      this.cartService.addItem(addon, 1);
    }
    if (checkedAddons.length > 0) {
      this.toast.success(`Added ${this.product.title} + ${checkedAddons.length} add-on(s) to cart.`);
    } else {
      this.toast.success(`Added ${this.qty} item(s) to cart.`);
    }
  }

  onBuyNow(): void {
    if (!this.product) return;
    this.cartService.addItem(this.product, this.qty);
    const checkedAddons = this.relatedProducts.filter(rp => this.checkedAddonIds.includes(rp.id));
    for (const addon of checkedAddons) {
      this.cartService.addItem(addon, 1);
    }
    this.router.navigate(['/store/checkout']);
  }

  getTypeName(type: number): string {
    switch (type) {
      case 0: return 'Digital';
      case 1: return 'Service';
      case 2: return 'Physical';
      case 3: return 'Subscription';
      default: return 'Item';
    }
  }

  getTypeIcon(type: number): string {
    switch (type) {
      case 0: return 'terminal';
      case 1: return 'handshake';
      case 2: return 'inventory_2';
      case 3: return 'autorenew';
      default: return 'category';
    }
  }
}
