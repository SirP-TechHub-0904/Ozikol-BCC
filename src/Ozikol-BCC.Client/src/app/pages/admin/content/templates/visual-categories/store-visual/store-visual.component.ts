import { Component, Input, Output, EventEmitter, OnInit, OnChanges, SimpleChanges } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { VisualEditorComponent } from '../../visual-editor/visual-editor.component';
import { ApiService } from '../../../../../../core/services/api.service';
import { ToastService } from '../../../../../../core/services/toast.service';
import { UniversalPreviewModalService } from '../../services/universal-preview-modal.service';
import { TemplateSecurityScannerService, SecurityScanOverride } from '../../services/template-security-scanner.service';

export type StoreCategoryKey =
  | 'store_nav'
  | 'store_banner'
  | 'store_catalog'
  | 'store_menu'
  | 'store_product_detail'
  | 'store_cart'
  | 'store_checkout';

interface StoreCategoryMeta {
  label: string;
  icon: string;
  prefix: string;
  placeholderName: string;
  placeholderDesc: string;
  tokens: Array<{ label: string; token: string; htmlSnippet?: string; description?: string }>;
}

const STORE_CATEGORY_META: Record<StoreCategoryKey, StoreCategoryMeta> = {
  store_nav: {
    label: 'Store Navigation',
    icon: 'storefront',
    prefix: 'STORE_NAV',
    placeholderName: 'e.g. Modern Commerce Sticky Header',
    placeholderDesc: 'Sticky store header with logo, CMS pages, category strip, category-with-products dropdown, search, and live cart badge',
    tokens: [
      { label: 'Store Name', token: '{{StoreDisplayName}}' },
      { label: 'Brand Logo', token: '{{#if BrandLogo}}<img src="{{ BrandLogo }}" alt="{{ BrandName }}" />{{else}}<span>{{ BrandName }}</span>{{/if}}' },
      { label: 'Home URL', token: '{{ HomeUrl }}' },
      { label: 'Nav First', token: '{{#each NavItems="first"}}<li><a href="{{ Url }}">{{ Title }}</a></li>{{/each}}' },
      { label: 'Nav Middle', token: '{{#each NavItems="middle"}}<li><a href="{{ Url }}">{{ Title }}</a></li>{{/each}}' },
      { label: 'Nav Last', token: '{{#each NavItems="last"}}<li><a href="{{ Url }}">{{ Title }}</a></li>{{/each}}' },
      { label: 'Category-Only Loop', token: '{{#each StoreNavCategories}}<a href="{{CategoryUrl}}">{{CategoryTitle}} ({{CategoryProductCount}})</a>{{/each}}' },
      { label: 'Category + Products Dropdown', token: '{{#each StoreNavCategoryDropdowns}}<div><a href="{{CategoryUrl}}">{{CategoryTitle}}</a>{{#each CategoryProducts}}<a href="{{ProductUrl}}">{{ProductTitle}}</a>{{/each}}</div>{{/each}}' },
      { label: 'Search Input', token: '{{StoreSearchInput}}' },
      { label: 'Live Cart Badge', token: '{{StoreCartBadgeSlot}}' },
      { label: 'Profile / Login Button', token: '{{StoreProfileSlot}}' },
      { label: 'Track Order URL', token: '{{StoreTrackOrderUrl}}' },
      { label: 'My Orders URL', token: '{{StoreAccountUrl}}' },
      { label: 'Checkout URL', token: '{{StoreCheckoutUrl}}' }
    ]
  },
  store_banner: {
    label: 'Store Banners',
    icon: 'campaign',
    prefix: 'STORE_BANNER',
    placeholderName: 'e.g. Seasonal Promo Full-Width Banner',
    placeholderDesc: 'Full-width, short in-between, or vertical promotional banner with coupon copy button',
    tokens: [
      { label: 'Banner Badge', token: '{{BannerBadge}}' },
      { label: 'Banner Title', token: '{{BannerTitle}}' },
      { label: 'Banner Subtitle', token: '{{BannerSubtitle}}' },
      { label: 'Banner Image', token: '{{BannerImageUrl}}' },
      { label: 'CTA Text', token: '{{BannerCtaText}}' },
      { label: 'CTA URL', token: '{{BannerCtaUrl}}' },
      { label: 'Coupon Block', token: '{{#if BannerCouponCode}}<button type="button" data-oz-copy-coupon="{{BannerCouponCode}}">Code: {{BannerCouponCode}}</button>{{/if}}' }
    ]
  },
  store_catalog: {
    label: 'Storefront & Catalog',
    icon: 'shopping_bag',
    prefix: 'STORE_CATALOG',
    placeholderName: 'e.g. Modern Responsive Product Grid',
    placeholderDesc: 'Product catalog with promo banner slots, category tabs, search, and dual-state Add to Cart / Buy Now cards',
    tokens: [
      { label: 'Full Banner Slot', token: '{{StoreBannerFull}}' },
      { label: 'Short Inline Banner', token: '{{StoreBannerShort}}' },
      { label: 'Vertical Banner Slot', token: '{{StoreBannerVertical}}' },
      { label: 'Search Input', token: '{{StoreSearchInput}}' },
      { label: 'Categories Loop', token: '{{#each StoreCategories}}<button data-oz-cat="{{CategoryId}}">{{CategoryTitle}} ({{CategoryProductCount}})</button>{{/each}}' },
      { label: 'Products Loop', token: '{{#each StoreProducts}}<article><h3>{{ProductTitle}}</h3><div>{{ProductCurrencySymbol}}{{ProductPrice}}</div>{{AddToCartButton}}{{BuyNowButton}}</article>{{/each}}' },
      { label: 'Add to Cart (Dual-State)', token: '{{AddToCartButton}}' },
      { label: 'Buy Now Button', token: '{{BuyNowButton}}' },
      { label: 'Product URL', token: '{{ProductUrl}}' },
      { label: 'Product Image', token: '{{ProductImageUrl}}' }
    ]
  },
  store_menu: {
    label: 'Store Menu & Price List',
    icon: 'restaurant_menu',
    prefix: 'STORE_MENU',
    placeholderName: 'e.g. Categorized Food & Service Menu',
    placeholderDesc: 'Grouped Categories & Products menu page (/store/menu) with Order Now direct-to-checkout buttons',
    tokens: [
      { label: 'Menu Page Title', token: '{{MenuPageTitle}}' },
      { label: 'Menu Subtitle', token: '{{MenuPageSubtitle}}' },
      { label: 'Store URL', token: '{{StoreUrl}}' },
      { label: 'Menu URL', token: '{{StoreMenuUrl}}' },
      { label: 'Category Jump Pills', token: '{{#each StoreCategories}}<a href="#menu-cat-{{CategoryId}}">{{CategoryTitle}}</a>{{/each}}' },
      { label: 'Grouped Menu Loop', token: '{{#each StoreMenuCategories}}<h2>{{CategoryTitle}}</h2>{{#each Products}}<div><h3>{{ProductTitle}}</h3><span>{{ProductCurrencySymbol}}{{ProductPrice}}</span><button type="button" data-oz-buy-now="{{ProductId}}">Order Now</button></div>{{/each}}{{/each}}' },
      { label: 'Order / Buy Now Attr', token: 'data-oz-buy-now="{{ProductId}}"' },
      { label: 'Product URL', token: '{{ProductUrl}}' },
      { label: 'Product Image', token: '{{ProductImageUrl}}' }
    ]
  },
  store_product_detail: {
    label: 'Product Details',
    icon: 'inventory_2',
    prefix: 'STORE_PDP',
    placeholderName: 'e.g. Split Product Detail & Related Grid',
    placeholderDesc: 'Product detail view with gallery slot, price, dual-state cart actions, add-ons, and related products',
    tokens: [
      { label: 'Gallery Slot', token: '{{ProductGallerySlot}}' },
      { label: 'Product Title', token: '{{ProductTitle}}' },
      { label: 'Product Category', token: '{{ProductCategoryTitle}}' },
      { label: 'Currency + Price', token: '{{ProductCurrencySymbol}}{{ProductPrice}}' },
      { label: 'Compare Price', token: '{{#if ProductCompareAtPrice}}{{ProductCurrencySymbol}}{{ProductCompareAtPrice}}{{/if}}' },
      { label: 'Stock Label', token: '{{ProductStockLabel}}' },
      { label: 'Short Summary', token: '{{ProductShortSummary}}' },
      { label: 'Full Description (HTML)', token: '{{{ProductFullDescription}}}' },
      { label: 'Add to Cart Button', token: '{{AddToCartButton}}' },
      { label: 'Buy Now Button', token: '{{BuyNowButton}}' },
      { label: 'Add-Ons Slot', token: '{{RelatedAddOnsSlot}}' },
      { label: 'Related Products Loop', token: '{{#each RelatedProducts}}<article><a href="{{ProductUrl}}">{{ProductTitle}}</a><span>{{ProductCurrencySymbol}}{{ProductPrice}}</span>{{AddToCartButton}}</article>{{/each}}' }
    ]
  },
  store_cart: {
    label: 'Shopping Cart & Drawer',
    icon: 'shopping_cart',
    prefix: 'STORE_CART',
    placeholderName: 'e.g. Branded Cart Summary Container',
    placeholderDesc: 'Shopping cart container hosting the interactive StoreCartWidgetSlot and checkout summary',
    tokens: [
      { label: 'Live Cart Widget Slot', token: '{{StoreCartWidgetSlot}}' },
      { label: 'Cart Item Count', token: '{{StoreCartCount}}' },
      { label: 'Cart Subtotal', token: '{{StoreCartTotal}}' },
      { label: 'Store URL', token: '{{StoreUrl}}' },
      { label: 'Checkout URL', token: '{{StoreCheckoutUrl}}' }
    ]
  },
  store_checkout: {
    label: 'Store Checkout & Tracker',
    icon: 'point_of_sale',
    prefix: 'STORE_CHECKOUT',
    placeholderName: 'e.g. Secure Checkout & Order Tracker Shell',
    placeholderDesc: 'Checkout layout hosting delivery/pickup address, coupons, payment gateway, and order tracker slots',
    tokens: [
      { label: 'Full Checkout Slot', token: '{{StoreCheckoutSlot}}' },
      { label: 'Fulfillment & Address Slot', token: '{{StoreFulfillmentAddressSlot}}' },
      { label: 'Coupon Box Slot', token: '{{StoreCouponBoxSlot}}' },
      { label: 'Payment Form Slot', token: '{{StorePaymentFormSlot}}' },
      { label: 'Order Tracker Slot', token: '{{StoreOrderTrackerSlot}}' },
      { label: 'Back to Store URL', token: '{{StoreUrl}}' }
    ]
  }
};

/**
 * Unified Category Visual Editor for all 6 Storefront template categories.
 * Wires into VisualEditorComponent so every Store category gets the Smart Auto-Inject Placeholders AI button,
 * category-specific + Insert Token chips, live preview hydration, and pre-flight security scanning.
 */
@Component({
  selector: 'app-store-visual',
  standalone: true,
  imports: [CommonModule, FormsModule, VisualEditorComponent],
  template: `
    <div class="category-visual-layout">
      <div class="meta-config-card">
        <div class="meta-config-row">
          <div class="config-col flex-2">
            <label class="config-label">TEMPLATE NAME <span class="required">*</span></label>
            <input
              type="text"
              [(ngModel)]="templateName"
              class="form-control config-input"
              [placeholder]="meta.placeholderName"
            />
          </div>

          <div class="config-col flex-2">
            <label class="config-label">VARIANT CODE / KEY <span class="required">*</span></label>
            <div class="input-with-action">
              <input
                type="text"
                [(ngModel)]="variantCode"
                class="form-control config-input font-mono"
                readonly
              />
              <button
                type="button"
                class="btn-regen-key"
                (click)="regenerateVariantCode()"
                title="Regenerate random 5-character suffix"
              >
                <span class="material-symbols-outlined">refresh</span>
              </button>
            </div>
          </div>

          <div class="config-col flex-1 actions-col">
            <button
              type="button"
              class="btn btn-save-vault"
              [disabled]="isSaving"
              (click)="saveStoreTemplate()"
            >
              <span class="material-symbols-outlined btn-icon" *ngIf="!isSaving">check_circle</span>
              <span class="material-symbols-outlined btn-icon spin" *ngIf="isSaving">sync</span>
              <span>{{ isSaving ? 'Saving...' : (isEditMode ? 'Update Template' : 'Save Template') }}</span>
            </button>
          </div>
        </div>

        <div class="config-col col-span-full" style="margin-top: 14px;">
          <label class="config-label">DESCRIPTION (OPTIONAL)</label>
          <input
            type="text"
            [(ngModel)]="description"
            class="form-control config-input"
            [placeholder]="meta.placeholderDesc"
          />
        </div>
      </div>

      <div class="code-editor-card">
        <div class="studio-card-header">
          <div class="studio-title-block">
            <span class="material-symbols-outlined studio-code-icon">{{ meta.icon }}</span>
            <div>
              <h4 class="studio-title">{{ meta.label }} — Template Code Studio</h4>
              <p class="studio-subtitle">Paste your custom HTML/CSS, click Smart Auto-Inject Placeholders, and preview with live store simulation</p>
            </div>
          </div>
          <div class="studio-header-actions">
            <button type="button" class="btn btn-preview-demo" (click)="openPreviewModal()">
              <span class="material-symbols-outlined">visibility</span>
              <span>Preview Demo</span>
            </button>
            <button
              type="button"
              class="btn btn-reset-default"
              [disabled]="isResetting"
              (click)="resetToDefaultBlueprint()"
              title="Reload the latest factory default HTML, CSS, JS, and sample content for this category"
            >
              <span class="material-symbols-outlined" [class.spin]="isResetting">restart_alt</span>
              <span>{{ isResetting ? 'Loading Default...' : 'Reset to Default' }}</span>
            </button>
          </div>
        </div>

        <div class="editor-tabs-bar">
          <div class="tabs-group">
            <button type="button" class="editor-tab-btn" [class.active]="activeEditorTab === 'html'" (click)="activeEditorTab = 'html'">
              <span class="tab-badge-pill">HTML</span>
              <span>Semantic HTML Markup</span>
            </button>
            <button type="button" class="editor-tab-btn" [class.active]="activeEditorTab === 'css'" (click)="activeEditorTab = 'css'">
              <span class="tab-badge-pill">CSS</span>
              <span>Scoped CSS Styles</span>
            </button>
            <button type="button" class="editor-tab-btn" [class.active]="activeEditorTab === 'js'" (click)="activeEditorTab = 'js'">
              <span class="tab-badge-pill">JS</span>
              <span>Client JS (Optional)</span>
            </button>
          </div>
        </div>

        <div class="editor-pane-body">
          <app-visual-editor
            [category]="storeCategory"
            [categoryName]="meta.label"
            [activeTab]="activeEditorTab"
            [hideInternalTabs]="true"
            [htmlTemplate]="htmlTemplate"
            [cssStyles]="cssStyles"
            [jsScript]="jsScript"
            [sampleContent]="sampleContent"
            [specificTokens]="meta.tokens"
            [isEditMode]="isEditMode"
            [editorTokens]="editorTokens"
            (htmlTemplateChange)="htmlTemplate = $event"
            (cssStylesChange)="cssStyles = $event"
            (jsScriptChange)="jsScript = $event"
            (sampleContentChange)="sampleContent = $event"
          ></app-visual-editor>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .category-visual-layout { display: flex; flex-direction: column; gap: 20px; }
    .meta-config-card, .code-editor-card {
      background: #ffffff;
      border: 1.5px solid #e2e8f0;
      border-radius: 16px;
      padding: 20px 24px;
      box-shadow: 0 4px 14px rgba(15, 23, 42, 0.04);
    }
    .meta-config-row { display: flex; flex-wrap: wrap; gap: 20px; align-items: flex-end; }
    .config-col { display: flex; flex-direction: column; gap: 6px; min-width: 220px; box-sizing: border-box; }
    .col-span-full { width: 100%; }
    .flex-2 { flex: 2 1 260px; min-width: 0; }
    .flex-1 { flex: 1 1 180px; min-width: 0; }
    .config-label { font-size: 11.5px; font-weight: 700; color: #475569; letter-spacing: 0.04em; }
    .required { color: #dc2626; }
    .config-input {
      width: 100%;
      box-sizing: border-box;
      padding: 10px 12px;
      border: 1.5px solid #cbd5e1;
      border-radius: 10px;
      font-size: 14px;
      color: #0f172a;
    }
    .font-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background: #f8fafc; }
    .input-with-action { display: flex; gap: 8px; width: 100%; box-sizing: border-box; }
    .input-with-action .config-input { flex: 1; min-width: 0; }
    .btn-regen-key {
      border: 1.5px solid #cbd5e1;
      background: #f8fafc;
      border-radius: 10px;
      padding: 0 12px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
    }
    .btn-save-vault {
      width: 100%;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      background: #0050E5;
      color: #ffffff;
      border: none;
      border-radius: 10px;
      padding: 11px 18px;
      font-weight: 700;
      font-size: 14px;
      cursor: pointer;
    }
    .btn-save-vault:hover { background: #003fb8; }
    .studio-card-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 12px;
      margin-bottom: 14px;
    }
    .studio-title-block { display: flex; align-items: center; gap: 12px; }
    .studio-code-icon {
      font-size: 28px;
      color: #0050E5;
      background: #eff6ff;
      padding: 8px;
      border-radius: 12px;
    }
    .studio-title { margin: 0; font-size: 16px; font-weight: 800; color: #0f172a; }
    .studio-subtitle { margin: 2px 0 0 0; font-size: 13px; color: #64748b; }
    .studio-header-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .btn-preview-demo {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #eff6ff;
      color: #0050E5;
      border: 1px solid #bfdbfe;
      border-radius: 10px;
      padding: 8px 14px;
      font-weight: 700;
      font-size: 13px;
      cursor: pointer;
    }
    .btn-reset-default {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      background: #ffffff;
      color: #475569;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      padding: 8px 14px;
      font-weight: 700;
      font-size: 13px;
      cursor: pointer;
    }
    .btn-reset-default:hover { background: #f8fafc; color: #0f172a; border-color: #94a3b8; }
    .editor-tabs-bar {
      display: flex;
      border-bottom: 1.5px solid #e2e8f0;
      margin-bottom: 16px;
    }
    .tabs-group { display: flex; gap: 8px; flex-wrap: wrap; }
    .editor-tab-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 10px 16px;
      border: none;
      background: transparent;
      color: #64748b;
      font-weight: 600;
      font-size: 13.5px;
      cursor: pointer;
      border-bottom: 2.5px solid transparent;
    }
    .editor-tab-btn.active { color: #0050E5; border-bottom-color: #0050E5; }
    .tab-badge-pill {
      font-size: 10.5px;
      font-weight: 800;
      padding: 2px 6px;
      border-radius: 6px;
      background: #f1f5f9;
      color: #334155;
    }
    .spin { animation: spin 1s linear infinite; }
    @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
  `]
})
export class StoreVisualComponent implements OnInit, OnChanges {
  @Input() storeCategory: StoreCategoryKey = 'store_catalog';
  @Input() isEditMode: boolean = false;
  @Input() existingTemplateId?: string;
  @Input() editorTokens: any = {};
  @Output() templateSaved = new EventEmitter<any>();

  activeEditorTab: 'html' | 'css' | 'js' = 'html';
  templateName: string = '';
  variantCode: string = '';
  description: string = '';
  htmlTemplate: string = '';
  cssStyles: string = '';
  jsScript: string = '';
  sampleContent: any = {};
  isSaving: boolean = false;
  isResetting: boolean = false;

  get meta(): StoreCategoryMeta {
    return STORE_CATEGORY_META[this.storeCategory] || STORE_CATEGORY_META.store_catalog;
  }

  constructor(
    private api: ApiService,
    private toast: ToastService,
    private previewModal: UniversalPreviewModalService,
    private securityScanner: TemplateSecurityScannerService
  ) {}

  ngOnInit(): void {
    this.initForCategory();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['storeCategory'] || changes['existingTemplateId']) {
      this.initForCategory();
    }
  }

  private initForCategory(): void {
    if (this.existingTemplateId) {
      this.loadExistingTemplate(this.existingTemplateId);
    } else {
      this.templateName = `Custom ${this.meta.label}`;
      this.description = this.meta.placeholderDesc;
      this.regenerateVariantCode();
      this.htmlTemplate = '';
      this.cssStyles = '';
      this.jsScript = '';
      this.sampleContent = {};
    }
  }

  private loadExistingTemplate(id: string): void {
    this.api.get<any>(`ContentApi/templates/${encodeURIComponent(id)}`).subscribe({
      next: (res) => {
        const t = res?.data || res;
        if (!t) return;
        this.templateName = t.name || t.Name || `Custom ${this.meta.label}`;
        this.variantCode = t.variantCode || t.VariantCode || t.templateKey || this.variantCode;
        this.description = t.description || t.Description || '';
        this.htmlTemplate = t.htmlTemplate || t.HtmlTemplate || '';
        this.cssStyles = t.cssStyles || t.CssStyles || '';
        this.jsScript = t.jsScript || t.JsScript || '';
        const rawJson = t.defaultContentJson || t.DefaultContentJson;
        if (rawJson) {
          try {
            this.sampleContent = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
          } catch {
            this.sampleContent = {};
          }
        }
      },
      error: () => {
        this.toast.error('Failed to load Store template from database.');
      }
    });
  }

  regenerateVariantCode(): void {
    const suffix = Math.random().toString(36).substring(2, 7).toUpperCase();
    this.variantCode = `${this.meta.prefix}_${suffix}`;
  }

  openPreviewModal(): void {
    this.previewModal.open({
      title: this.templateName || this.meta.label,
      category: this.storeCategory,
      htmlTemplate: this.htmlTemplate,
      cssStyles: this.cssStyles,
      jsScript: this.jsScript,
      sampleContent: this.sampleContent
    });
  }

  /**
   * Loads the latest factory default HTML, CSS, JS, and sample JSON from the backend Central Blueprint
   * for the active Store category. User can preview immediately or click Update/Save to persist.
   */
  resetToDefaultBlueprint(): void {
    this.isResetting = true;
    this.api.get<any>(`ContentApi/templates/blueprint/${encodeURIComponent(this.storeCategory)}?reload=true`).subscribe({
      next: (res) => {
        this.isResetting = false;
        const bp = res?.data;
        if (!bp) {
          this.toast.error('Default blueprint was not found for this category.');
          return;
        }
        this.htmlTemplate = bp.htmlTemplate || '';
        this.cssStyles = bp.cssStyles || '';
        this.jsScript = bp.jsScript || '';
        const rawSample = bp.defaultContentJson ?? bp.sampleContentJson ?? bp.sampleContent;
        if (rawSample) {
          try {
            this.sampleContent = typeof rawSample === 'string'
              ? JSON.parse(rawSample)
              : rawSample;
          } catch {
            this.sampleContent = {};
          }
        }
        this.toast.success(`Reset ${this.meta.label} to the latest default blueprint. Click Update Template to save.`);
      },
      error: (err) => {
        this.isResetting = false;
        this.toast.error(err?.error?.message || 'Failed to load default blueprint.');
      }
    });
  }

  saveStoreTemplate(): void {
    if (!this.templateName.trim()) {
      this.toast.warning('Please enter a Template Name.');
      return;
    }

    const defaultJson = JSON.stringify(this.sampleContent || {});
    this.securityScanner.scanAndExecute({
      title: this.templateName.trim(),
      category: this.storeCategory,
      html: this.htmlTemplate,
      css: this.cssStyles,
      js: this.jsScript,
      mockJson: defaultJson,
      onConfirmSave: (override?: SecurityScanOverride) => {
        this.isSaving = true;
        const payload: any = {
          name: this.templateName.trim(),
          categoryKey: this.storeCategory,
          variantCode: this.variantCode,
          templateKey: this.variantCode,
          description: this.description.trim(),
          htmlTemplate: this.htmlTemplate,
          cssStyles: this.cssStyles,
          jsScript: this.jsScript,
          defaultContentJson: defaultJson,
          overrideSecurityScan: override?.overrideSecurityScan || false,
          overrideReason: override?.overrideReason || ''
        };

        const req$ = this.isEditMode && this.existingTemplateId
          ? this.api.put<any>(`ContentApi/templates/${encodeURIComponent(this.existingTemplateId)}`, payload)
          : this.api.post<any>('ContentApi/templates', payload);

        req$.subscribe({
          next: (res) => {
            this.isSaving = false;
            this.toast.success(`${this.meta.label} template saved successfully.`);
            this.templateSaved.emit(res?.data || payload);
          },
          error: (err) => {
            this.isSaving = false;
            this.toast.error(err?.error?.message || 'Failed to save Store template.');
          }
        });
      }
    });
  }
}
