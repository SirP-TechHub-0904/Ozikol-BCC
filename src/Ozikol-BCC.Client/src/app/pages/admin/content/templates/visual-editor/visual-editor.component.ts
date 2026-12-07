import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnInit,
  OnDestroy,
  AfterViewInit,
  OnChanges,
  SimpleChanges,
  ViewChild,
  ElementRef,
  ChangeDetectorRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { MonacoLoaderService } from '../services/monaco-loader.service';
import { HtmlAssemblerService } from '../services/html-assembler.service';
import { TemplateHydrationService } from '../services/template-hydration.service';
import { ToastService } from '../../../../../core/services/toast.service';
import { ApiService } from '../../../../../core/services/api.service';
import { TemplateAiService } from '../services/template-ai.service';

/**
 * Blueprint archetype preset definition.
 */
export interface SectionPreset {
  name: string;
  icon?: string;
  badge?: string;
  description?: string;
  html: string;
  css: string;
  js?: string;
  sampleContent?: any;
}

/**
 * Reusable full-featured visual code and content editor component for CMS template blueprints.
 * Features Monaco Editor with deep code folding (minimizing HTML divs, CSS rulesets, and JS functions),
 * live responsive iframe preview (Desktop, Tablet, Mobile), token insertion, and AI placeholder copilot.
 */
@Component({
  selector: 'app-visual-editor',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="visual-editor-container">
      <!-- Toolbar Row: Tabs, Viewport Controls, Tokens & Actions -->
      <div class="editor-toolbar">
        <div class="toolbar-left">
          <!-- Editor Code & Data Tabs -->
          <div class="editor-tabs-group" *ngIf="!hideInternalTabs">
            <button
              type="button"
              class="tab-btn"
              [class.active]="activeTab === 'html'"
              (click)="switchTab('html')"
            >
              <span class="tab-badge html-badge">&lt;/&gt;</span>
              <span>HTML Markup</span>
            </button>

            <button
              type="button"
              class="tab-btn"
              [class.active]="activeTab === 'css'"
              (click)="switchTab('css')"
            >
              <span class="tab-badge css-badge">#</span>
              <span>Scoped CSS</span>
            </button>

            <button
              type="button"
              class="tab-btn"
              [class.active]="activeTab === 'js'"
              (click)="switchTab('js')"
            >
              <span class="tab-badge js-badge">&#123;&#125;</span>
              <span>JavaScript</span>
            </button>

            <button
              type="button"
              class="tab-btn"
              [class.active]="activeTab === 'data'"
              (click)="switchTab('data')"
            >
              <span class="material-symbols-outlined tab-icon">data_object</span>
              <span>Mock Data JSON</span>
            </button>
          </div>
        </div>

        <div class="toolbar-right">
          <!-- Code Folding Actions -->
          <div class="folding-actions-group">
            <button
              type="button"
              class="fold-btn"
              (click)="foldAllCode()"
              title="Minimise all tags / properties in active editor"
            >
              <span class="material-symbols-outlined">unfold_less</span>
              <span>Minimise All</span>
            </button>
            <button
              type="button"
              class="fold-btn"
              (click)="unfoldAllCode()"
              title="Expand all folded tags / properties"
            >
              <span class="material-symbols-outlined">unfold_more</span>
              <span>Expand All</span>
            </button>
          </div>

          <!-- AI Auto-Transform Copilot Button (Strictly Visible Only in Semantic HTML Tab) -->
          <button
            type="button"
            class="ai-transform-btn"
            *ngIf="activeTab === 'html'"
            [disabled]="isAiTransforming"
            (click)="triggerAiTransform()"
            [title]="'Use AI to analyze ' + categoryName + ' markup and inject standard CMS placeholders'"
          >
            <span class="material-symbols-outlined" [class.spin]="isAiTransforming">auto_awesome</span>
            <span>
              {{ isAiTransforming ? 'Injecting ' + categoryName + ' Placeholders...' : 'Smart Auto-Inject Placeholders (' + categoryName + ')' }}
            </span>
          </button>
        </div>
      </div>

      <!-- Main Workspace: Split Screen (Editor on Left, Live Preview on Right) -->
      <div class="editor-workspace">
        <!-- Left Panel: Monaco Code Editor / Mock Data JSON -->
        <div class="editor-pane">
          <!-- Quick Token Insertion Chips Bar (Row 1: Individual Placeholders) -->
          <div class="token-chips-bar" *ngIf="effectiveTokens && effectiveTokens.length > 0 && activeTab === 'html'">
            <span class="chips-label">Insert Token:</span>
            <div class="chips-scroll">
              <button
                type="button"
                class="token-chip"
                [style.background]="t.isStore ? '#ecfdf5' : null"
                [style.color]="t.isStore ? '#047857' : null"
                [style.border-color]="t.isStore ? '#a7f3d0' : null"
                *ngFor="let t of effectiveTokens"
                (click)="onTokenChipClick(t)"
                [title]="t.description || t.label"
              >
                + {{ t.label }}
              </button>
            </div>
          </div>

          <!-- Section Samples & Archetypes Bar (Row 2: Full Pre-built Blueprints) -->
          <div class="sample-presets-bar" *ngIf="samplePresets && samplePresets.length > 0 && activeTab === 'html'">
            <span class="presets-label">
              <span class="material-symbols-outlined label-icon">widgets</span>
              <span>Samples:</span>
            </span>
            <div class="chips-scroll">
              <button
                type="button"
                class="preset-chip"
                *ngFor="let p of samplePresets"
                (click)="onSamplePresetClick(p)"
                [title]="p.description || p.name"
              >
                <span class="material-symbols-outlined chip-icon" *ngIf="p.icon">{{ p.icon }}</span>
                <span>{{ p.name }}</span>
                <span class="preset-pill-badge" *ngIf="p.badge">{{ p.badge }}</span>
              </button>
            </div>
          </div>

          <!-- Monaco Editor Containers -->
          <div class="monaco-wrapper" [class.hidden]="activeTab !== 'html'">
            <div #monacoHtmlContainer class="monaco-host"></div>

            <!-- HTML Area Loading Overlay during AI Tokenization -->
            <div class="ai-editor-loading-overlay" *ngIf="isAiTransforming">
              <div class="ai-loading-card">
                <div class="ai-loading-spinner-wrap">
                  <div class="ai-spinner-ring"></div>
                  <span class="material-symbols-outlined ai-spinner-icon">auto_awesome</span>
                </div>
                <div class="ai-loading-text-block">
                  <h4 class="ai-loading-title">AI Auto-Injecting {{ categoryName }} Placeholders...</h4>
                  <p class="ai-loading-desc">
                    Analyzing markup structure and surgically replacing static elements with standard CMS tokens while preserving 100% of your styling &amp; markup.
                  </p>
                  <div class="ai-loading-bar-wrap">
                    <div class="ai-loading-bar-fill"></div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="monaco-wrapper" [class.hidden]="activeTab !== 'css'">
            <div #monacoCssContainer class="monaco-host"></div>
          </div>

          <div class="monaco-wrapper" [class.hidden]="activeTab !== 'js'">
            <div #monacoJsContainer class="monaco-host"></div>
          </div>

          <!-- Mock Data JSON Inspector -->
          <div class="data-inspector-wrapper" *ngIf="activeTab === 'data'">
            <div class="data-header">
              <span class="data-title">Preview Mock Data (JSON)</span>
              <button type="button" class="btn-format-json" (click)="formatJsonData()">
                Format JSON
              </button>
            </div>
            <textarea
              class="json-textarea"
              [(ngModel)]="rawJsonText"
              (ngModelChange)="onJsonTextChange($event)"
              placeholder="e.g. { &#34;brandName&#34;: &#34;Your Organization&#34;, ... }"
              spellcheck="false"
            ></textarea>
          </div>
        </div>
      </div>

      <!-- Token Confirmation & Code Preview Modal -->
      <div class="token-modal-backdrop" *ngIf="showTokenConfirmModal" (click)="closeTokenModal()">
        <div class="token-modal-card" (click)="$event.stopPropagation()">
          <div class="token-modal-header">
            <div class="modal-title-wrap">
              <span class="material-symbols-outlined token-modal-icon">integration_instructions</span>
              <div>
                <h3 class="token-modal-title">Insert: {{ selectedTokenForInsert?.label }}</h3>
                <p class="token-modal-subtitle" *ngIf="selectedTokenForInsert?.description">{{ selectedTokenForInsert?.description }}</p>
              </div>
            </div>
            <button type="button" class="btn-close-modal" (click)="closeTokenModal()" title="Close">
              <span class="material-symbols-outlined">close</span>
            </button>
          </div>

          <div class="token-modal-body">
            <!-- If both raw token and ready-to-use HTML snippet exist, display both clear choices -->
            <div class="token-options-container" *ngIf="selectedTokenForInsert?.htmlSnippet; else singleTokenView">
              
              <!-- Choice 1: Full Ready-to-Use HTML Tag / Snippet -->
              <div class="token-option-card highlighted-option">
                <div class="option-header">
                  <div class="option-info">
                    <span class="option-tag tag-primary">HTML Element</span>
                    <h4 class="option-title">Insert with HTML Tag / Snippet</h4>
                    <p class="option-desc">Complete element with attributes and classes ready to customize.</p>
                  </div>
                  <button type="button" class="btn btn-option-insert btn-primary-insert" (click)="confirmInsertCustom(selectedTokenForInsert?.htmlSnippet)">
                    <span class="material-symbols-outlined">code</span>
                    <span>Insert HTML Snippet</span>
                  </button>
                </div>
                <div class="code-preview-wrap">
                  <pre class="token-code-preview"><code>{{ selectedTokenForInsert?.htmlSnippet }}</code></pre>
                </div>
              </div>

              <!-- Choice 2: Raw Token Only -->
              <div class="token-option-card">
                <div class="option-header">
                  <div class="option-info">
                    <span class="option-tag tag-neutral">Token Only</span>
                    <h4 class="option-title">Insert Placeholder Token Only</h4>
                    <p class="option-desc">Inserts just the variable. Best if your HTML tags and classes are already written.</p>
                  </div>
                  <button type="button" class="btn btn-option-insert btn-neutral-insert" (click)="confirmInsertCustom(selectedTokenForInsert?.token)">
                    <span class="material-symbols-outlined">data_object</span>
                    <span>Insert Token Only</span>
                  </button>
                </div>
                <div class="code-preview-wrap">
                  <pre class="token-code-preview"><code>{{ selectedTokenForInsert?.token }}</code></pre>
                </div>
              </div>
            </div>

            <!-- Fallback for tokens with only raw placeholder -->
            <ng-template #singleTokenView>
              <div class="token-guide-banner">
                <span class="material-symbols-outlined guide-icon">info</span>
                <div class="guide-text">
                  <strong>Placeholder Token</strong>
                  <p>Will be inserted at your active cursor position in the HTML editor.</p>
                </div>
              </div>
              <div class="token-code-preview-wrap">
                <pre class="token-code-preview"><code>{{ selectedTokenForInsert?.token }}</code></pre>
              </div>
            </ng-template>
          </div>

          <div class="token-modal-footer">
            <button type="button" class="btn btn-modal-cancel" (click)="closeTokenModal()">
              Cancel
            </button>
            <button
              *ngIf="!selectedTokenForInsert?.htmlSnippet"
              type="button"
              class="btn btn-modal-confirm"
              (click)="confirmInsertCustom(selectedTokenForInsert?.token)"
            >
              <span class="material-symbols-outlined">add_circle</span>
              <span>Click to Add</span>
            </button>
          </div>
        </div>
      </div>

      <!-- Archetype / Preset Confirmation Modal -->
      <div class="token-modal-backdrop" *ngIf="showPresetConfirmModal" (click)="closePresetModal()">
        <div class="token-modal-card preset-modal-card" (click)="$event.stopPropagation()">
          <div class="token-modal-header preset-modal-header">
            <div class="modal-title-wrap">
              <span class="material-symbols-outlined token-modal-icon preset-modal-icon">dashboard_customize</span>
              <div>
                <h3 class="token-modal-title">Load Section Blueprint: {{ selectedPresetForApply?.name }}</h3>
                <p class="token-modal-subtitle" *ngIf="selectedPresetForApply?.description">{{ selectedPresetForApply?.description }}</p>
              </div>
            </div>
            <button type="button" class="btn-close-modal" (click)="closePresetModal()" title="Close">
              <span class="material-symbols-outlined">close</span>
            </button>
          </div>

          <div class="token-modal-body">
            <div class="token-options-container">
              <!-- Choice 1: Complete Archetype (HTML + CSS + Sample Data) -->
              <div class="token-option-card highlighted-option preset-option-card">
                <div class="option-header">
                  <div class="option-info">
                    <span class="option-tag tag-primary">Complete Blueprint (Recommended)</span>
                    <h4 class="option-title">Apply HTML + Scoped CSS + Sample Data</h4>
                    <p class="option-desc">
                      Instantly configures the Handlebars template, applies beautifully matched scoped CSS styles, and populates sample preview data.
                    </p>
                  </div>
                  <button type="button" class="btn btn-option-insert btn-primary-insert" (click)="applyFullPreset()">
                    <span class="material-symbols-outlined">auto_fix_high</span>
                    <span>Apply Complete Section</span>
                  </button>
                </div>
              </div>

              <!-- Choice 2: HTML Markup Only -->
              <div class="token-option-card">
                <div class="option-header">
                  <div class="option-info">
                    <span class="option-tag tag-neutral">HTML Only</span>
                    <h4 class="option-title">Insert HTML Markup Only</h4>
                    <p class="option-desc">Inserts just the HTML structure at your current cursor position without modifying existing CSS or sample data.</p>
                  </div>
                  <button type="button" class="btn btn-option-insert btn-neutral-insert" (click)="applyPresetHtmlOnly()">
                    <span class="material-symbols-outlined">code</span>
                    <span>Insert HTML Only</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div class="token-modal-footer">
            <button type="button" class="btn btn-modal-cancel" (click)="closePresetModal()">
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  `,
  styleUrls: ['./visual-editor.component.scss']
})
export class VisualEditorComponent implements OnInit, OnDestroy, AfterViewInit, OnChanges {
  @Input() htmlTemplate: string = '';
  @Input() cssStyles: string = '';
  @Input() jsScript: string = '';
  @Input() sampleContent: any = {};
  @Input() category: string = 'menu';
  @Input() categoryName: string = 'Navigation';
  @Input() specificTokens: Array<{ label: string; token: string; htmlSnippet?: string; description?: string }> = [];
  @Input() samplePresets: Array<SectionPreset> = [];
  @Input() isEditMode: boolean = false;
  @Input() editorTokens: any = null;

  @Output() htmlTemplateChange = new EventEmitter<string>();
  @Output() cssStylesChange = new EventEmitter<string>();
  @Output() jsScriptChange = new EventEmitter<string>();
  @Output() sampleContentChange = new EventEmitter<any>();
  @Output() aiTransformRequest = new EventEmitter<void>();

  @ViewChild('monacoHtmlContainer', { static: false }) monacoHtmlContainer?: ElementRef<HTMLDivElement>;
  @ViewChild('monacoCssContainer', { static: false }) monacoCssContainer?: ElementRef<HTMLDivElement>;
  @ViewChild('monacoJsContainer', { static: false }) monacoJsContainer?: ElementRef<HTMLDivElement>;
  @ViewChild('previewIframe', { static: false }) previewIframe?: ElementRef<HTMLIFrameElement>;

  @Input() hideInternalTabs: boolean = false;

  @Input()
  get activeTab(): 'html' | 'css' | 'js' | 'data' {
    return this._activeTab;
  }
  set activeTab(val: 'html' | 'css' | 'js' | 'data') {
    if (val && val !== this._activeTab) {
      this._activeTab = val;
      this.switchTab(val);
    }
  }
  private _activeTab: 'html' | 'css' | 'js' | 'data' = 'html';

  previewViewport: 'desktop' | 'tablet' | 'mobile' = 'desktop';
  rawJsonText: string = '{}';
  safePreviewUrl: SafeResourceUrl | null = null;
  isAiTransforming: boolean = false;

  // Token Confirmation Modal State
  showTokenConfirmModal: boolean = false;
  selectedTokenForInsert: { label: string; token: string; htmlSnippet?: string; description?: string } | null = null;

  // Preset / Archetype Confirmation Modal State
  showPresetConfirmModal: boolean = false;
  selectedPresetForApply: SectionPreset | null = null;

  isStoreInstalled: boolean = false;
  previewStoreContext: any = { enabled: false, categories: [], products: [] };

  private readonly embeddedStoreTokenChips: Array<{ label: string; token: string; htmlSnippet?: string; description?: string; isStore?: boolean }> = [
    { label: 'Store URL', token: '{{ StoreUrl }}', description: 'Public Storefront URL (/store or /)', isStore: true },
    { label: 'Store Cart URL', token: '{{ StoreCartUrl }}', description: 'Store Cart URL', isStore: true },
    { label: 'Store Cart Badge', token: '{{ StoreCartBadgeSlot }}', description: 'Live interactive cart badge button', isStore: true },
    {
      label: 'Store Categories Loop',
      token: '{{#each StoreCategories}}',
      htmlSnippet: `<div class="oz-store-cats-grid">\n  {{#each StoreCategories}}\n  <a href="{{ CategoryUrl }}" class="oz-store-cat-card">\n    <img src="{{ CategoryImageUrl }}" alt="{{ CategoryTitle }}" />\n    <span>{{ CategoryTitle }}</span>\n  </a>\n  {{/each}}\n</div>`,
      description: 'Loops active Store Categories (only renders when Store is installed)',
      isStore: true
    },
    {
      label: 'Store Products Loop',
      token: '{{#each StoreProducts}}',
      htmlSnippet: `<div class="oz-store-prods-grid">\n  {{#each StoreProducts}}\n  <div class="oz-store-prod-card">\n    <a href="{{ ProductUrl }}"><img src="{{ ProductImageUrl }}" alt="{{ ProductTitle }}" /></a>\n    <h4>{{ ProductTitle }}</h4>\n    <div>{{ ProductCurrencySymbol }}{{ ProductPrice }}</div>\n    {{ AddToCartButton }}\n  </div>\n  {{/each}}\n</div>`,
      description: 'Loops live Store Products (only renders when Store is installed)',
      isStore: true
    },
    {
      label: 'Store Installed Guard',
      token: '{{#if StoreEnabled}}',
      htmlSnippet: `{{#if StoreEnabled}}\n  <!-- Store content shown only when Store is installed -->\n{{/if}}`,
      description: 'Wraps any Store block so it hides automatically if Store is not installed',
      isStore: true
    }
  ];

  get effectiveTokens(): Array<{ label: string; token: string; htmlSnippet?: string; description?: string; isStore?: boolean }> {
    const base = this.specificTokens || [];
    const cat = (this.category || '').toLowerCase();
    const isDedicatedStore = cat.startsWith('store_') || cat.startsWith('store-');
    if (!this.isStoreInstalled || isDedicatedStore) {
      return base;
    }
    return [...base, ...this.embeddedStoreTokenChips];
  }

  private monacoHtmlInstance: any = null;
  private monacoCssInstance: any = null;
  private monacoJsInstance: any = null;
  private monacoGlobal: any = null;
  private previewDebounceTimer: any = null;

  constructor(
    private monacoLoader: MonacoLoaderService,
    private htmlAssembler: HtmlAssemblerService,
    private hydrationService: TemplateHydrationService,
    private sanitizer: DomSanitizer,
    private toast: ToastService,
    private api: ApiService,
    private templateAiService: TemplateAiService,
    private cdr: ChangeDetectorRef
  ) {}

  ngOnInit(): void {
    try {
      this.rawJsonText = JSON.stringify(this.sampleContent || {}, null, 2);
    } catch {
      this.rawJsonText = '{}';
    }
    this.detectStoreAvailability();
    this.updatePreviewIframe();
  }

  private detectStoreAvailability(): void {
    this.api.get<any>('StorePublicApi/bootstrap').subscribe({
      next: (res) => {
        const boot = res?.data;
        this.isStoreInstalled = !!(res?.isSuccess && boot?.storefrontEnabled);
        if (this.isStoreInstalled) {
          this.api.get<any>('ProductsApi/public/catalog?pageSize=8').subscribe({
            next: (catRes) => {
              const d = catRes?.data || {};
              this.previewStoreContext = {
                enabled: true,
                isDefaultLanding: boot?.storeOperatingMode === 'landing',
                displayName: boot?.storeDisplayName || 'Store',
                currencySymbol: d.currencySymbol || boot?.currencySymbol || '',
                cartCount: 0,
                categories: d.categories || [],
                products: d.items || []
              };
              this.updatePreviewIframe();
            }
          });
        }
        this.cdr.detectChanges();
      },
      error: () => {
        this.isStoreInstalled = false;
      }
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['htmlTemplate'] && !changes['htmlTemplate'].firstChange) {
      if (this.monacoHtmlInstance && this.monacoHtmlInstance.getValue() !== this.htmlTemplate) {
        this.monacoHtmlInstance.setValue(this.htmlTemplate || '');
        this.monacoHtmlInstance.layout();
        this.updatePreviewIframe();
      }
    }
    if (changes['cssStyles'] && !changes['cssStyles'].firstChange) {
      if (this.monacoCssInstance && this.monacoCssInstance.getValue() !== this.cssStyles) {
        this.monacoCssInstance.setValue(this.cssStyles || '');
        this.monacoCssInstance.layout();
        this.updatePreviewIframe();
      }
    }
    if (changes['jsScript'] && !changes['jsScript'].firstChange) {
      if (this.monacoJsInstance && this.monacoJsInstance.getValue() !== this.jsScript) {
        this.monacoJsInstance.setValue(this.jsScript || '');
        this.monacoJsInstance.layout();
        this.updatePreviewIframe();
      }
    }
  }

  ngAfterViewInit(): void {
    this.initializeMonacoEditors();
  }

  ngOnDestroy(): void {
    if (this.previewDebounceTimer) {
      clearTimeout(this.previewDebounceTimer);
    }
    this.monacoHtmlInstance?.dispose();
    this.monacoCssInstance?.dispose();
    this.monacoJsInstance?.dispose();
  }

  /**
   * Switches active editor tab and triggers Monaco layout resize.
   * @param tab Target tab identifier ('html' | 'css' | 'js' | 'data').
   */
  switchTab(tab: 'html' | 'css' | 'js' | 'data'): void {
    this.activeTab = tab;
    this.cdr.detectChanges();
    setTimeout(() => {
      if (tab === 'html') this.monacoHtmlInstance?.layout();
      if (tab === 'css') this.monacoCssInstance?.layout();
      if (tab === 'js') this.monacoJsInstance?.layout();
    }, 50);
  }

  /**
   * Minimises all foldable blocks (tags, divs, CSS rulesets, JS functions) in the currently active editor.
   */
  foldAllCode(): void {
    const editor = this.getActiveMonacoInstance();
    if (editor) {
      editor.trigger('foldAll', 'editor.foldAll', {});
      this.toast.info('Minimised all foldable tags and blocks.');
    }
  }

  /**
   * Expands all folded code blocks in the currently active editor.
   */
  unfoldAllCode(): void {
    const editor = this.getActiveMonacoInstance();
    if (editor) {
      editor.trigger('unfoldAll', 'editor.unfoldAll', {});
      this.toast.info('Expanded all folded blocks.');
    }
  }

  /**
   * Returns the Monaco Editor instance for the currently active tab.
   * @returns Active Monaco editor instance or null.
   */
  private getActiveMonacoInstance(): any {
    if (this.activeTab === 'html') return this.monacoHtmlInstance;
    if (this.activeTab === 'css') return this.monacoCssInstance;
    if (this.activeTab === 'js') return this.monacoJsInstance;
    return null;
  }

  /**
   * Handles token chip click. If a dedicated HTML snippet option exists, opens
   * the choice modal; otherwise directly injects the token into active cursor position.
   * @param tokenObj Token object containing label and token string.
   */
  onTokenChipClick(tokenObj: { label: string; token: string; htmlSnippet?: string; description?: string }): void {
    if (!tokenObj) return;
    if (tokenObj.htmlSnippet) {
      this.selectedTokenForInsert = tokenObj;
      this.showTokenConfirmModal = true;
    } else {
      this.insertToken(tokenObj.token);
    }
  }

  /**
   * Closes the placeholder confirmation modal.
   */
  closeTokenModal(): void {
    this.showTokenConfirmModal = false;
    this.selectedTokenForInsert = null;
  }

  /**
   * Confirms insertion and injects the sample placeholder snippet into Monaco editor.
   */
  confirmInsertToken(): void {
    if (!this.selectedTokenForInsert) return;
    const snippet = this.selectedTokenForInsert.token;
    this.closeTokenModal();
    this.insertToken(snippet);
  }

  /**
   * Confirms insertion and injects either the raw token or the full HTML snippet into Monaco editor.
   * @param snippetToInsert Text snippet to insert into active cursor position.
   */
  confirmInsertCustom(snippetToInsert?: string): void {
    if (!snippetToInsert) return;
    this.closeTokenModal();
    this.insertToken(snippetToInsert);
  }

  /**
   * Opens the section archetype preset modal, offering the choice between:
   * 1. Complete Blueprint (HTML markup + scoped CSS styles + mock sample data)
   * 2. HTML Markup Only (without overriding existing styles)
   * @param preset Blueprint preset object with name, html, css, and sampleContent.
   */
  onSamplePresetClick(preset: SectionPreset): void {
    if (!preset) return;
    this.selectedPresetForApply = preset;
    this.showPresetConfirmModal = true;
  }

  /**
   * Closes the section archetype preset confirmation modal.
   */
  closePresetModal(): void {
    this.showPresetConfirmModal = false;
    this.selectedPresetForApply = null;
  }

  /**
   * Applies complete archetype blueprint (HTML markup + scoped CSS styles + mock data).
   */
  applyFullPreset(): void {
    if (!this.selectedPresetForApply) return;
    const preset = this.selectedPresetForApply;
    this.closePresetModal();

    this.htmlTemplate = preset.html;
    this.cssStyles = preset.css;
    this.jsScript = preset.js || '';

    if (preset.sampleContent) {
      this.sampleContent = JSON.parse(JSON.stringify(preset.sampleContent));
      try {
        this.rawJsonText = JSON.stringify(this.sampleContent, null, 2);
      } catch {
        this.rawJsonText = '{}';
      }
      this.sampleContentChange.emit(this.sampleContent);
    }

    if (this.monacoHtmlInstance) {
      this.monacoHtmlInstance.setValue(this.htmlTemplate);
      this.monacoHtmlInstance.layout();
    }
    if (this.monacoCssInstance) {
      this.monacoCssInstance.setValue(this.cssStyles);
      this.monacoCssInstance.layout();
    }
    if (this.monacoJsInstance) {
      this.monacoJsInstance.setValue(this.jsScript);
      this.monacoJsInstance.layout();
    }

    this.htmlTemplateChange.emit(this.htmlTemplate);
    this.cssStylesChange.emit(this.cssStyles);
    this.jsScriptChange.emit(this.jsScript);

    this.updatePreviewIframe();
    this.cdr.detectChanges();
    this.toast.success(`Applied "${preset.name}" blueprint with HTML, Scoped CSS & Sample Data!`);
  }

  /**
   * Inserts only the HTML markup of the archetype at the current cursor position.
   */
  applyPresetHtmlOnly(): void {
    if (!this.selectedPresetForApply) return;
    const html = this.selectedPresetForApply.html;
    const name = this.selectedPresetForApply.name;
    this.closePresetModal();
    this.insertToken(html);
    this.toast.success(`Inserted "${name}" HTML markup only!`);
  }

  /**
   * Inserts a dynamic Handlebars token at the current cursor position in the HTML editor.
   * If editor is unfocused, safely defaults to current cursor or beginning of document.
   * @param token Handlebars placeholder string (e.g. '{{ Title }}').
   */
  insertToken(token: string): void {
    if (this.activeTab !== 'html') {
      this.switchTab('html');
    }

    if (!this.monacoHtmlInstance) {
      this.htmlTemplate = (this.htmlTemplate || '') + (this.htmlTemplate ? '\n' : '') + token;
      this.htmlTemplateChange.emit(this.htmlTemplate);
      this.schedulePreviewUpdate();
      this.toast.success(`Inserted ${token}!`);
      return;
    }

    let selection = this.monacoHtmlInstance.getSelection();
    if (!selection) {
      const position = this.monacoHtmlInstance.getPosition() || { lineNumber: 1, column: 1 };
      selection = {
        startLineNumber: position.lineNumber,
        startColumn: position.column,
        endLineNumber: position.lineNumber,
        endColumn: position.column
      };
    }

    const op = {
      range: selection,
      text: token,
      forceMoveMarkers: true
    };
    this.monacoHtmlInstance.executeEdits('insertToken', [op]);
    this.monacoHtmlInstance.focus();
    this.monacoHtmlInstance.layout();
    this.htmlTemplate = this.monacoHtmlInstance.getValue();
    this.htmlTemplateChange.emit(this.htmlTemplate);
    this.schedulePreviewUpdate();
    this.toast.success(`Inserted ${token}!`);
  }

  /**
   * Formats JSON text inside the Mock Data tab.
   */
  formatJsonData(): void {
    try {
      const parsed = JSON.parse(this.rawJsonText);
      this.rawJsonText = JSON.stringify(parsed, null, 2);
      this.sampleContent = parsed;
      this.sampleContentChange.emit(this.sampleContent);
      this.schedulePreviewUpdate();
      this.toast.success('Formatted JSON successfully.');
    } catch {
      this.toast.error('Invalid JSON syntax. Please verify commas and quotes.');
    }
  }

  /**
   * Handles changes to the Mock Data JSON text area.
   * @param value Raw JSON string.
   */
  onJsonTextChange(value: string): void {
    try {
      const parsed = JSON.parse(value);
      this.sampleContent = parsed;
      this.sampleContentChange.emit(this.sampleContent);
      this.schedulePreviewUpdate();
    } catch {
      // Ignored while user is typing incomplete JSON
    }
  }

  /**
   * Debounces preview recalculation to maintain 60fps responsiveness during rapid keystrokes.
   */
  private schedulePreviewUpdate(): void {
    if (this.previewDebounceTimer) {
      clearTimeout(this.previewDebounceTimer);
    }
    this.previewDebounceTimer = setTimeout(() => {
      this.updatePreviewIframe();
    }, 180);
  }

  /**
   * Hydrates HTML markup and generates an isolated HTML5 preview document rendered in the iframe.
   */
  updatePreviewIframe(): void {
    const rawHtml = this.htmlTemplate || '';
    const rawCss = this.cssStyles || '';
    const rawJs = this.jsScript || '';

    const previewData = {
      ...(this.sampleContent || {}),
      store: this.isStoreInstalled ? this.previewStoreContext : { enabled: false, categories: [], products: [] }
    };

    // Hydrate template using Master Hydration Service with editor tokens and mock data
    const hydratedHtml = this.hydrationService.hydrateTemplate(
      rawHtml,
      previewData,
      {
        editorTokens: this.editorTokens,
        previewMenuContent: previewData,
        currentTenantBrandName: this.sampleContent?.brandName || 'Your Organization'
      }
    );

    // Assemble self-contained isolated HTML5 preview document via HtmlAssemblerService
    const assembledDoc = this.htmlAssembler.assembleSectionPreview({
      html: hydratedHtml,
      css: rawCss,
      js: rawJs,
      category: this.category,
      pageTitle: `${this.categoryName} Preview`
    });

    if (this.previewIframe?.nativeElement) {
      const iframe = this.previewIframe.nativeElement;
      const doc = iframe.contentDocument || iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(assembledDoc);
        doc.close();
      }
    }
  }

  /**
   * Initializes Monaco Editor instances with code folding enabled across HTML, CSS, and JS tabs.
   */
  private initializeMonacoEditors(): void {
    this.monacoLoader.loadMonaco().then((monaco) => {
      this.monacoGlobal = monaco;

      // Common Monaco options with dark theme and code folding enabled
      const commonOptions = {
        theme: 'ozikol-studio-dark',
        automaticLayout: true,
        folding: true,
        foldingStrategy: 'auto',
        showFoldingControls: 'always',
        matchBrackets: 'always',
        autoClosingBrackets: 'always',
        autoClosingQuotes: 'always',
        lineNumbers: 'on',
        minimap: { enabled: true },
        scrollBeyondLastLine: false,
        wordWrap: 'on',
        fontSize: 13,
        fontFamily: "'Fira Code', 'Cascadia Code', Consolas, 'Courier New', monospace",
        tabSize: 2
      };

      // 1. HTML Editor Instance
      if (this.monacoHtmlContainer?.nativeElement) {
        this.monacoHtmlInstance = monaco.editor.create(this.monacoHtmlContainer.nativeElement, {
          ...commonOptions,
          value: this.htmlTemplate || '',
          language: 'html'
        });
        this.monacoHtmlInstance.onDidChangeModelContent(() => {
          const val = this.monacoHtmlInstance.getValue();
          if (this.htmlTemplate !== val) {
            this.htmlTemplate = val;
            this.htmlTemplateChange.emit(val);
            this.schedulePreviewUpdate();
          }
        });
      }

      // 2. CSS Editor Instance
      if (this.monacoCssContainer?.nativeElement) {
        this.monacoCssInstance = monaco.editor.create(this.monacoCssContainer.nativeElement, {
          ...commonOptions,
          value: this.cssStyles || '',
          language: 'css'
        });
        this.monacoCssInstance.onDidChangeModelContent(() => {
          const val = this.monacoCssInstance.getValue();
          if (this.cssStyles !== val) {
            this.cssStyles = val;
            this.cssStylesChange.emit(val);
            this.schedulePreviewUpdate();
          }
        });
      }

      // 3. JavaScript Editor Instance
      if (this.monacoJsContainer?.nativeElement) {
        this.monacoJsInstance = monaco.editor.create(this.monacoJsContainer.nativeElement, {
          ...commonOptions,
          value: this.jsScript || '',
          language: 'javascript'
        });
        this.monacoJsInstance.onDidChangeModelContent(() => {
          const val = this.monacoJsInstance.getValue();
          if (this.jsScript !== val) {
            this.jsScript = val;
            this.jsScriptChange.emit(val);
            this.schedulePreviewUpdate();
          }
        });
      }

      setTimeout(() => {
        this.monacoHtmlInstance?.layout();
        this.monacoCssInstance?.layout();
        this.monacoJsInstance?.layout();
      }, 100);
      setTimeout(() => {
        this.monacoHtmlInstance?.layout();
        this.monacoCssInstance?.layout();
        this.monacoJsInstance?.layout();
      }, 400);

      this.updatePreviewIframe();
    }).catch((err) => {
      console.warn('Monaco loader failed to load from CDN:', err);
    });
  }

  /**
   * Triggers the AI Copilot to surgically transform raw HTML into standard Handlebars placeholders
   * using the category-specific strategy rules and the unified backend AI copilot pipeline.
   */
  triggerAiTransform(): void {
    const rawHtml = (this.monacoHtmlInstance ? this.monacoHtmlInstance.getValue() : this.htmlTemplate || '').trim();
    if (!rawHtml) {
      this.toast.warning('Please enter HTML markup first.');
      return;
    }

    this.isAiTransforming = true;
    this.cdr.detectChanges();
    this.toast.info(`✨ AI is analyzing ${this.categoryName} structure and transforming placeholders...`);

    const rawCss = (this.monacoCssInstance ? this.monacoCssInstance.getValue() : this.cssStyles) || '';

    this.templateAiService.transformCategoryPlaceholders({
      category: this.category,
      rawHtml,
      rawCss,
      templateName: this.categoryName
    }).subscribe({
      next: (transformedHtml) => {
        this.isAiTransforming = false;
        this.htmlTemplate = transformedHtml;
        this.monacoHtmlInstance?.setValue(transformedHtml);
        this.htmlTemplateChange.emit(transformedHtml);
        this.updatePreviewIframe();
        const meta = this.templateAiService.lastExecutionInfo;
        const metaParts: string[] = [];
        if (meta?.providerUsed) metaParts.push(meta.providerUsed);
        if (typeof meta?.latencyMs === 'number') metaParts.push(`${(meta.latencyMs / 1000).toFixed(1)}s`);
        if (typeof meta?.completionTokens === 'number') metaParts.push(`${meta.completionTokens.toLocaleString()} tokens`);
        const suffix = metaParts.length ? ` (${metaParts.join(' • ')})` : '';
        this.toast.success(`✨ Successfully injected placeholders for ${this.categoryName}${suffix}!`);
        this.cdr.detectChanges();
      },
      error: (err) => {
        this.isAiTransforming = false;
        const msg = err?.message || 'Failed to reach AI service.';
        this.toast.error(`AI Transformation error: ${msg}`);
        this.cdr.detectChanges();
      }
    });
  }
}
