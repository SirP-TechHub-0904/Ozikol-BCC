import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { PlatformAlertAudioService, PlatformAlertTone } from '../../../core/services/platform-alert-audio.service';

/**
 * Dedicated 4-Tab Store Settings Studio (/store/console/settings).
 * Manages Storefront Mode (Landing vs /store Page), Payment Gateways (Stripe, PayPal, Paystack, Flutterwave, Pay at Counter),
 * Fulfillment & Delivery (Click & Collect, In-House Zones, Stuart & Gophr keys), and Universal Tax & Refund Policy.
 */
@Component({
  selector: 'app-store-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <div class="store-settings-page">
      <!-- Canonical Page Header Card -->
      <div class="page-header">
        <div class="header-left">
          <div class="breadcrumb">
            <a routerLink="/admin/dashboard">Command Center</a>
            <span class="sep">/</span>
            <a routerLink="/store/console">Store</a>
            <span class="sep">/</span>
            <span class="current">Store Settings</span>
          </div>
          <div class="title-row">
            <span class="material-symbols-outlined header-icon">tune</span>
            <h1>Store Settings</h1>
            <span class="badge-suite">SUITE: STORE</span>
          </div>
          <p class="subtitle">Configure storefront mode, payment gateway keys, click &amp; collect, delivery couriers, and tax or refund policies.</p>
        </div>
        <div class="header-actions">
          <button type="button" class="btn-header-primary" [disabled]="isSaving || isLoading" (click)="saveCurrentTab()">
            <span class="material-symbols-outlined">save</span>
            <span>{{ isSaving ? 'Saving...' : 'Save' }}</span>
          </button>
        </div>
      </div>

      <!-- Active System Currency Pill (Rule 26: Always Linked to Tenant Operational Currency) -->
      <div class="currency-notice" *ngIf="currencyCode">
        <span class="material-symbols-outlined">currency_exchange</span>
        <span>Store Currency is automatically synchronized with your System Currency Setting: <strong>{{ currencyCode }} ({{ currencySymbol }})</strong>.</span>
        <a routerLink="/settings/console/general" class="notice-link">Change in System Settings</a>
      </div>

      <!-- 4 Studio Tabs -->
      <div class="tabs-bar">
        <button type="button" class="tab-btn" [class.active]="activeTab === 'mode'" (click)="activeTab = 'mode'">
          <span class="material-symbols-outlined">storefront</span> Storefront &amp; Mode
        </button>
        <button type="button" class="tab-btn" [class.active]="activeTab === 'payments'" (click)="activeTab = 'payments'">
          <span class="material-symbols-outlined">credit_card</span> Payment Gateways
        </button>
        <button type="button" class="tab-btn" [class.active]="activeTab === 'delivery'" (click)="activeTab = 'delivery'">
          <span class="material-symbols-outlined">local_shipping</span> Sales &amp; Fulfillment Channels
        </button>
        <button type="button" class="tab-btn" [class.active]="activeTab === 'tax'" (click)="activeTab = 'tax'">
          <span class="material-symbols-outlined">receipt</span> Tax &amp; Refunds
        </button>
        <button type="button" class="tab-btn" [class.active]="activeTab === 'alerts'" (click)="activeTab = 'alerts'">
          <span class="material-symbols-outlined">notifications_active</span> Order Alerts &amp; Ringtones
        </button>
        <button type="button" class="tab-btn" [class.active]="activeTab === 'banner'" (click)="activeTab = 'banner'">
          <span class="material-symbols-outlined">campaign</span> Store Banner
        </button>
      </div>

      <!-- TAB 1: STOREFRONT MODE & HOURS -->
      <div class="card-panel" *ngIf="activeTab === 'mode'">
        <h3 class="panel-title">Storefront Operating Mode</h3>
        <p class="panel-sub">Decide whether your Store takes over the main landing page (/) or lives on a dedicated /store page alongside your website.</p>

        <div class="mode-grid">
          <div class="mode-box" [class.active]="mode.storeOperatingMode === 'page'" (click)="mode.storeOperatingMode = 'page'">
            <div class="mode-box-top">
              <span class="material-symbols-outlined">web</span>
              <span class="mode-tag" *ngIf="mode.storeOperatingMode === 'page'">Selected</span>
            </div>
            <strong>Dedicated Store Page (/store)</strong>
            <p>Keeps your organization website at / and places Store in your site menu (just like Blog).</p>
          </div>
          <div class="mode-box" [class.active]="mode.storeOperatingMode === 'landing'" (click)="mode.storeOperatingMode = 'landing'">
            <div class="mode-box-top">
              <span class="material-symbols-outlined">shopping_bag</span>
              <span class="mode-tag" *ngIf="mode.storeOperatingMode === 'landing'">Selected</span>
            </div>
            <strong>Storefront as Default Landing Page (/)</strong>
            <p>Visitors land straight on your Store catalog at /, while other pages remain linked in navigation.</p>
          </div>
        </div>

        <div class="form-grid-2">
          <div class="form-field">
            <label>Store Display Name</label>
            <input type="text" [(ngModel)]="mode.storeDisplayName" placeholder="e.g. Store" />
          </div>
          <div class="form-field">
            <label>Average Preparation / Handling Time (Minutes)</label>
            <input type="number" min="0" max="1440" [(ngModel)]="mode.averagePrepTimeMinutes" />
          </div>
        </div>

        <div class="form-field" style="margin-bottom: 16px;">
          <label>Business Category</label>
          <select [(ngModel)]="mode.storeBusinessCategory" (ngModelChange)="onBusinessCategoryChange($event)">
            <option value="GeneralRetail">General Retail</option>
            <option value="SupermarketGrocery">Supermarket &amp; Grocery (Supports Expiry Date)</option>
            <option value="PharmacyHealthcare">Pharmacy &amp; Healthcare (Supports Expiry Date)</option>
            <option value="FoodRestaurant">Food, Café &amp; Restaurant (Supports Expiry Date)</option>
            <option value="CosmeticsBeauty">Cosmetics &amp; Beauty (Supports Expiry Date)</option>
            <option value="FashionApparel">Fashion &amp; Apparel</option>
            <option value="Electronics">Electronics &amp; Hardware</option>
            <option value="DigitalSoftware">Digital &amp; Software</option>
            <option value="Services">Services &amp; Bookings</option>
          </select>
          <span class="field-hint">Perishable/regulated business categories automatically enable optional product Expiry Dates.</span>
        </div>

        <div class="form-field" style="margin-bottom: 16px;">
          <label>What This Store Sells (Supported Product Types)</label>
          <select [(ngModel)]="mode.supportedProductTypes">
            <option [ngValue]="1">Physical Products Only</option>
            <option [ngValue]="16">Food &amp; Beverage / Café &amp; Restaurant</option>
            <option [ngValue]="17">Food &amp; Beverage + Retail Products</option>
            <option [ngValue]="2">Digital Items Only</option>
            <option [ngValue]="4">Services &amp; Bookings Only</option>
            <option [ngValue]="8">Subscriptions Only</option>
            <option [ngValue]="5">Physical Products &amp; Services</option>
            <option [ngValue]="3">Physical Products &amp; Digital Items</option>
            <option [ngValue]="9">Physical Products &amp; Subscriptions</option>
            <option [ngValue]="6">Digital Items &amp; Services</option>
            <option [ngValue]="10">Digital Items &amp; Subscriptions</option>
            <option [ngValue]="12">Services &amp; Subscriptions</option>
            <option [ngValue]="15">All Product Types (Physical, Digital, Services &amp; Subscriptions)</option>
          </select>
          <span class="field-hint">When a single type is selected, the Product Type switcher is automatically hidden on Add/Edit Product and Products List.</span>
        </div>

        <div class="toggle-list">
          <label class="toggle-row"><input type="checkbox" [(ngModel)]="mode.storefrontEnabled" /> <span><strong>Enable Public Storefront</strong> — Allow buyers to browse and place online orders</span></label>
          <label class="toggle-row"><input type="checkbox" [(ngModel)]="mode.showInNavbar" /> <span><strong>Show Store Link in Top Navigation</strong></span></label>
          <label class="toggle-row"><input type="checkbox" [(ngModel)]="mode.showInFooter" /> <span><strong>Show Store Link in Website Footer</strong></span></label>
          <label class="toggle-row"><input type="checkbox" [(ngModel)]="mode.enableProductWeight" /> <span><strong>Enable Product Weight (Kg)</strong> — Show Weight (Kg) field on Add/Edit Product (for parcel-shipping retail)</span></label>
          <label class="toggle-row"><input type="checkbox" [(ngModel)]="mode.enableProductSkuAndBarcode" /> <span><strong>Enable SKU &amp; Barcode Fields</strong> — Show SKU and Barcode inputs on Add/Edit Product (for warehouse/barcode retail)</span></label>
          <label class="toggle-row"><input type="checkbox" [(ngModel)]="mode.enableProductExpiryDate" /> <span><strong>Enable Product Expiry Date</strong> — Show optional Expiry Date field on Add/Edit Product and alert before expiry</span></label>
          <div *ngIf="mode.enableProductExpiryDate" style="margin: 4px 0 8px 26px; padding: 14px; border: 1px solid #bfdbfe; background: #eff6ff; border-radius: 10px; display: flex; flex-direction: column; gap: 10px;">
            <div class="form-grid-2">
              <div class="form-field">
                <label>Alert Before Expiry (Months)</label>
                <input type="number" min="0" max="24" [(ngModel)]="mode.expiryAlertMonthsBefore" placeholder="e.g. 1" />
                <span class="field-hint">Receive alerts this many months before a product expires (0 = disabled).</span>
              </div>
              <div class="form-field">
                <label>Notification Channels</label>
                <div style="display: flex; gap: 14px; flex-wrap: wrap; padding-top: 8px; font-size: 13px; font-weight: 600;">
                  <label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" [(ngModel)]="mode.expiryAlertEmail" /> Email</label>
                  <label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" [(ngModel)]="mode.expiryAlertPush" /> Push Notification</label>
                  <label style="display:flex;align-items:center;gap:6px;"><input type="checkbox" [(ngModel)]="mode.expiryAlertInApp" /> In-App Notification</label>
                </div>
              </div>
            </div>
          </div>
          <label class="toggle-row" *ngIf="canToggleInventoryLock"><input type="checkbox" [(ngModel)]="lockInventoryEdits" (change)="saveInventoryLockSetting()" /> <span><strong>Lock Inventory Edits (Prevent Edit Without Consent)</strong> — Prevent editing any recorded inventory purchase until unlocked here</span></label>
          <label class="toggle-row" *ngIf="canToggleInventoryLock"><input type="checkbox" [(ngModel)]="allowExpenseDelete" (change)="saveExpenseDeleteSetting()" /> <span><strong>Allow Expense Deletion</strong> — Show Delete button on Expense History (disabled by default for audit safety)</span></label>
          <label class="toggle-row" *ngIf="canToggleInventoryLock"><input type="checkbox" [(ngModel)]="enableRestaurantMode" (change)="saveGovernanceFlag('enableRestaurantMode', enableRestaurantMode)" /> <span><strong>Enable Restaurant / Café Mode</strong> — Show Kitchen Display in sidebar and Table/Dine-In tools in Counter POS</span></label>
          <label class="toggle-row" *ngIf="canToggleInventoryLock"><input type="checkbox" [(ngModel)]="allowPosPercentDiscount" (change)="saveGovernanceFlag('allowPosPercentDiscount', allowPosPercentDiscount)" /> <span><strong>Allow POS Percentage (%) Discount</strong> — Enable % discount button on Counter POS numpad</span></label>
          <label class="toggle-row" *ngIf="canToggleInventoryLock"><input type="checkbox" [(ngModel)]="allowPosCashDiscount" (change)="saveGovernanceFlag('allowPosCashDiscount', allowPosCashDiscount)" /> <span><strong>Allow POS Cash Discount</strong> — Enable fixed cash discount input on Counter POS</span></label>
          <label class="toggle-row" *ngIf="canToggleInventoryLock"><input type="checkbox" [(ngModel)]="allowPosPriceOverride" (change)="saveGovernanceFlag('allowPosPriceOverride', allowPosPriceOverride)" /> <span><strong>Allow POS Price Override</strong> — Enable Price editing on Counter POS touch numpad</span></label>
          <label class="toggle-row"><input type="checkbox" [(ngModel)]="mode.temporarilyPaused" /> <span><strong>Temporarily Pause Incoming Orders</strong> — Display a busy notice at checkout</span></label>
        </div>

        <div class="form-grid-2" *ngIf="canToggleInventoryLock" style="margin-top: 14px;">
          <div class="form-field">
            <label>Counter POS Initial Products to Load (Max 200)</label>
            <div style="display:flex; gap:8px; align-items:center;">
              <input type="number" min="10" max="200" step="10" [(ngModel)]="posInitialLoadLimit" style="max-width:140px;" />
              <button type="button" class="btn-outline" (click)="savePosInitialLoadLimit()">Save Limit</button>
            </div>
            <span class="field-hint">Loads this many items first in Counter POS (max 200), then automatically loads 20 more as you scroll down.</span>
          </div>
        </div>

        <div class="form-field" *ngIf="mode.temporarilyPaused" style="margin-top: 12px;">
          <label>Pause Notice Message</label>
          <input type="text" [(ngModel)]="mode.pauseNoticeMessage" placeholder="e.g. We are currently at peak capacity and will resume online orders shortly." />
        </div>
      </div>

      <!-- TAB 2: PLUG-AND-PLAY PAYMENT GATEWAYS -->
      <div class="card-panel" *ngIf="activeTab === 'payments'">
        <h3 class="panel-title">Plug-and-Play Payment Gateways</h3>
        <p class="panel-sub">Paste your gateway keys below. All secret keys are encrypted at rest and never exposed to storefront visitors.</p>

        <div class="gateway-grid">
          <!-- Stripe -->
          <div class="gateway-card" [class.gw-active]="payments.stripeEnabled" [class.gw-inactive]="!payments.stripeEnabled">
            <div class="gw-head">
              <strong>Stripe (Cards, Apple Pay, Google Pay)</strong>
              <label class="switch-inline switch-lg" [class.is-on]="payments.stripeEnabled">
                <input type="checkbox" [(ngModel)]="payments.stripeEnabled" />
                <span>{{ payments.stripeEnabled ? 'Enabled' : 'Disabled' }}</span>
              </label>
            </div>
            <div class="form-field"><label>Mode</label><select [(ngModel)]="payments.stripeMode"><option value="test">Test / Sandbox</option><option value="live">Live Production</option></select></div>
            <div class="form-field"><label>Publishable Key</label><input type="text" [(ngModel)]="payments.stripePublishableKey" placeholder="pk_live_..." /></div>
            <div class="form-field"><label>Secret Key</label>
              <div class="secret-input-wrap"><input [type]="showSecrets['stripeSecret'] ? 'text' : 'password'" [(ngModel)]="payments.stripeSecretKey" placeholder="sk_live_..." /><button type="button" class="eye-btn" (click)="toggleSecret('stripeSecret', 'stripeSecretKey', payments)" [title]="showSecrets['stripeSecret'] ? 'Hide' : 'Show'"><span class="material-symbols-outlined">{{ showSecrets['stripeSecret'] ? 'visibility_off' : 'visibility' }}</span></button></div>
            </div>
            <div class="form-field"><label>Webhook Signing Secret</label>
              <div class="secret-input-wrap"><input [type]="showSecrets['stripeWebhook'] ? 'text' : 'password'" [(ngModel)]="payments.stripeWebhookSecret" placeholder="whsec_..." /><button type="button" class="eye-btn" (click)="toggleSecret('stripeWebhook', 'stripeWebhookSecret', payments)" [title]="showSecrets['stripeWebhook'] ? 'Hide' : 'Show'"><span class="material-symbols-outlined">{{ showSecrets['stripeWebhook'] ? 'visibility_off' : 'visibility' }}</span></button></div>
            </div>
            <div class="gw-test-row">
              <button type="button" class="btn-outline btn-xs" [disabled]="testingProvider === 'Stripe'" (click)="testProviderConnection('Stripe')">
                {{ testingProvider === 'Stripe' ? 'Testing...' : 'Test Connection' }}
              </button>
              <span *ngIf="testResults['Stripe']" class="gw-test-msg" [class.ok]="testResults['Stripe'].ok" [class.err]="!testResults['Stripe'].ok">{{ testResults['Stripe'].msg }}</span>
            </div>
            <div class="gw-guide-box">
              <div class="gw-links">
                <a href="https://dashboard.stripe.com/test/apikeys" target="_blank" rel="noopener">Sandbox / Test Keys ↗</a>
                <span>&bull;</span>
                <a href="https://dashboard.stripe.com/apikeys" target="_blank" rel="noopener">Live Keys ↗</a>
              </div>
              <p>Open <strong>Developers → API keys</strong>, toggle <strong>Test mode</strong> (or Sandbox) for <code>pk_test_</code> / <code>sk_test_</code>, or Live for <code>pk_live_</code> / <code>sk_live_</code>.</p>
            </div>
          </div>

          <!-- PayPal -->
          <div class="gateway-card" [class.gw-active]="payments.payPalEnabled" [class.gw-inactive]="!payments.payPalEnabled">
            <div class="gw-head">
              <strong>PayPal Checkout</strong>
              <label class="switch-inline switch-lg" [class.is-on]="payments.payPalEnabled">
                <input type="checkbox" [(ngModel)]="payments.payPalEnabled" />
                <span>{{ payments.payPalEnabled ? 'Enabled' : 'Disabled' }}</span>
              </label>
            </div>
            <div class="form-field"><label>Environment</label><select [(ngModel)]="payments.payPalEnvironment"><option value="sandbox">Sandbox</option><option value="live">Live Production</option></select></div>
            <div class="form-field"><label>Client ID</label><input type="text" [(ngModel)]="payments.payPalClientId" placeholder="PayPal Client ID" /></div>
            <div class="form-field"><label>Client Secret</label>
              <div class="secret-input-wrap"><input [type]="showSecrets['paypalSecret'] ? 'text' : 'password'" [(ngModel)]="payments.payPalClientSecret" placeholder="PayPal Client Secret" /><button type="button" class="eye-btn" (click)="toggleSecret('paypalSecret', 'payPalClientSecret', payments)" [title]="showSecrets['paypalSecret'] ? 'Hide' : 'Show'"><span class="material-symbols-outlined">{{ showSecrets['paypalSecret'] ? 'visibility_off' : 'visibility' }}</span></button></div>
            </div>
            <div class="gw-test-row">
              <button type="button" class="btn-outline btn-xs" [disabled]="testingProvider === 'PayPal'" (click)="testProviderConnection('PayPal')">
                {{ testingProvider === 'PayPal' ? 'Testing...' : 'Test Connection' }}
              </button>
              <span *ngIf="testResults['PayPal']" class="gw-test-msg" [class.ok]="testResults['PayPal'].ok" [class.err]="!testResults['PayPal'].ok">{{ testResults['PayPal'].msg }}</span>
            </div>
            <div class="gw-guide-box">
              <div class="gw-links">
                <a href="https://developer.paypal.com/dashboard/applications/sandbox" target="_blank" rel="noopener">Sandbox Apps ↗</a>
                <span>&bull;</span>
                <a href="https://developer.paypal.com/dashboard/applications/live" target="_blank" rel="noopener">Live Apps ↗</a>
              </div>
              <p>Log in, go to <strong>Apps &amp; Credentials</strong>, switch between <strong>Sandbox</strong> and <strong>Live</strong>, open your app, and copy <strong>Client ID</strong> &amp; <strong>Secret</strong>.</p>
            </div>
          </div>

          <!-- Paystack -->
          <div class="gateway-card" [class.gw-active]="payments.paystackEnabled" [class.gw-inactive]="!payments.paystackEnabled">
            <div class="gw-head">
              <strong>Paystack</strong>
              <label class="switch-inline switch-lg" [class.is-on]="payments.paystackEnabled">
                <input type="checkbox" [(ngModel)]="payments.paystackEnabled" />
                <span>{{ payments.paystackEnabled ? 'Enabled' : 'Disabled' }}</span>
              </label>
            </div>
            <div class="form-field"><label>Public Key</label><input type="text" [(ngModel)]="payments.paystackPublicKey" placeholder="pk_live_..." /></div>
            <div class="form-field"><label>Secret Key</label>
              <div class="secret-input-wrap"><input [type]="showSecrets['paystackSecret'] ? 'text' : 'password'" [(ngModel)]="payments.paystackSecretKey" placeholder="sk_live_..." /><button type="button" class="eye-btn" (click)="toggleSecret('paystackSecret', 'paystackSecretKey', payments)" [title]="showSecrets['paystackSecret'] ? 'Hide' : 'Show'"><span class="material-symbols-outlined">{{ showSecrets['paystackSecret'] ? 'visibility_off' : 'visibility' }}</span></button></div>
            </div>
            <div class="gw-test-row">
              <button type="button" class="btn-outline btn-xs" [disabled]="testingProvider === 'Paystack'" (click)="testProviderConnection('Paystack')">
                {{ testingProvider === 'Paystack' ? 'Testing...' : 'Test Connection' }}
              </button>
              <span *ngIf="testResults['Paystack']" class="gw-test-msg" [class.ok]="testResults['Paystack'].ok" [class.err]="!testResults['Paystack'].ok">{{ testResults['Paystack'].msg }}</span>
            </div>
            <div class="gw-guide-box">
              <div class="gw-links">
                <a href="https://dashboard.paystack.com/#/settings/developer" target="_blank" rel="noopener">Paystack API Keys &amp; Webhooks ↗</a>
              </div>
              <p>Open <strong>Settings → API Keys &amp; Webhooks</strong> for both <strong>Test Mode</strong> (<code>pk_test_</code> / <code>sk_test_</code>) and <strong>Live Mode</strong> (<code>pk_live_</code> / <code>sk_live_</code>).</p>
            </div>
          </div>

          <!-- Flutterwave -->
          <div class="gateway-card" [class.gw-active]="payments.flutterwaveEnabled" [class.gw-inactive]="!payments.flutterwaveEnabled">
            <div class="gw-head">
              <strong>Flutterwave</strong>
              <label class="switch-inline switch-lg" [class.is-on]="payments.flutterwaveEnabled">
                <input type="checkbox" [(ngModel)]="payments.flutterwaveEnabled" />
                <span>{{ payments.flutterwaveEnabled ? 'Enabled' : 'Disabled' }}</span>
              </label>
            </div>
            <div class="form-field"><label>Public Key</label><input type="text" [(ngModel)]="payments.flutterwavePublicKey" placeholder="FLWPUBK-..." /></div>
            <div class="form-field"><label>Secret Key</label>
              <div class="secret-input-wrap"><input [type]="showSecrets['flwSecret'] ? 'text' : 'password'" [(ngModel)]="payments.flutterwaveSecretKey" placeholder="FLWSECK-..." /><button type="button" class="eye-btn" (click)="toggleSecret('flwSecret', 'flutterwaveSecretKey', payments)" [title]="showSecrets['flwSecret'] ? 'Hide' : 'Show'"><span class="material-symbols-outlined">{{ showSecrets['flwSecret'] ? 'visibility_off' : 'visibility' }}</span></button></div>
            </div>
            <div class="form-field"><label>Encryption Key</label>
              <div class="secret-input-wrap"><input [type]="showSecrets['flwEnc'] ? 'text' : 'password'" [(ngModel)]="payments.flutterwaveEncryptionKey" placeholder="FLWSECK_TEST..." /><button type="button" class="eye-btn" (click)="toggleSecret('flwEnc', 'flutterwaveEncryptionKey', payments)" [title]="showSecrets['flwEnc'] ? 'Hide' : 'Show'"><span class="material-symbols-outlined">{{ showSecrets['flwEnc'] ? 'visibility_off' : 'visibility' }}</span></button></div>
            </div>
            <div class="gw-test-row">
              <button type="button" class="btn-outline btn-xs" [disabled]="testingProvider === 'Flutterwave'" (click)="testProviderConnection('Flutterwave')">
                {{ testingProvider === 'Flutterwave' ? 'Testing...' : 'Test Connection' }}
              </button>
              <span *ngIf="testResults['Flutterwave']" class="gw-test-msg" [class.ok]="testResults['Flutterwave'].ok" [class.err]="!testResults['Flutterwave'].ok">{{ testResults['Flutterwave'].msg }}</span>
            </div>
            <div class="gw-guide-box">
              <div class="gw-links">
                <a href="https://app.flutterwave.com/dashboard/settings/apis/live" target="_blank" rel="noopener">Flutterwave API Keys ↗</a>
              </div>
              <p>Go to <strong>Settings → API Keys</strong>, toggle <strong>Test Mode</strong> (<code>FLWPUBK_TEST-</code> / <code>FLWSECK_TEST-</code>) or <strong>Live Mode</strong> (<code>FLWPUBK-</code> / <code>FLWSECK-</code>).</p>
            </div>
          </div>
        </div>

        <div class="counter-box">
          <h4>Counter &amp; Manual Payments</h4>
          <label class="toggle-row"><input type="checkbox" [(ngModel)]="payments.enablePayAtCounter" /> <span><strong>Pay at Counter (Cash / Card Machine)</strong> — Allow buyers to pay at collection desk &amp; enable Walk-In Counter POS</span></label>
          <label class="toggle-row"><input type="checkbox" [(ngModel)]="payments.enableCashOnDelivery" /> <span><strong>Cash on Delivery</strong> — Allow buyers to pay in cash when their delivered order arrives</span></label>
          <label class="toggle-row"><input type="checkbox" [(ngModel)]="payments.enableBankTransfer" /> <span><strong>Direct Bank Transfer</strong> — Display bank details at checkout</span></label>
          <div class="form-field" *ngIf="payments.enableBankTransfer" style="margin-top: 10px;">
            <label>Bank Transfer Instructions</label>
            <textarea rows="3" [(ngModel)]="payments.bankTransferInstructions" placeholder="Bank name, account number/IBAN, sort code, and payment reference instructions..."></textarea>
          </div>
        </div>
      </div>

      <!-- TAB 3: SALES & FULFILLMENT CHANNELS (COUNTER POS, PICKUP, DELIVERY) -->
      <div class="card-panel" *ngIf="activeTab === 'delivery'">
        <h3 class="panel-title">Active Store Sales &amp; Fulfillment Channels</h3>
        <p class="panel-sub">Turn on the channels your store operates. Product forms and storefront checkout automatically adapt to what you enable here.</p>

        <div class="channels-switch-grid">
          <label class="channel-card" [class.active]="payments.enablePayAtCounter">
            <input type="checkbox" [(ngModel)]="payments.enablePayAtCounter" />
            <div>
              <strong>Enable Counter Sales (Walk-In POS)</strong>
              <p>Allow in-store walk-in sales and pay-at-counter checkout.</p>
            </div>
          </label>
          <label class="channel-card" [class.active]="delivery.enableClickAndCollect">
            <input type="checkbox" [(ngModel)]="delivery.enableClickAndCollect" />
            <div>
              <strong>Enable Pickup (Click &amp; Collect)</strong>
              <p>Let buyers order online and collect from your store location.</p>
            </div>
          </label>
          <label class="channel-card" [class.active]="delivery.enablePosCashChangeCalculator">
            <input type="checkbox" [(ngModel)]="delivery.enablePosCashChangeCalculator" />
            <div>
              <strong>Cash Received &amp; Change Calculator (POS)</strong>
              <p>Prompt cashiers for Cash Tendered and auto-calculate Change Given on Counter POS cash sales.</p>
            </div>
          </label>
          <label class="channel-card" [class.active]="deliveryMasterEnabled">
            <input type="checkbox" [(ngModel)]="deliveryMasterEnabled" (ngModelChange)="onDeliveryMasterToggle($event)" />
            <div>
              <strong>Enable Delivery</strong>
              <p>Configure in-house delivery zones or third-party courier APIs below.</p>
            </div>
          </label>
        </div>

        <ng-container *ngIf="delivery.enableClickAndCollect">
          <hr class="divider" />
          <h3 class="panel-title">Pickup Configuration (Click &amp; Collect)</h3>
          <div class="form-grid-2">
            <div class="form-field"><label>Pickup Street Address</label><input type="text" [(ngModel)]="delivery.pickupAddressLine1" placeholder="Street address" /></div>
            <div class="form-field"><label>City / Town</label><input type="text" [(ngModel)]="delivery.pickupCity" placeholder="City or town" /></div>
            <div class="form-field"><label>Postal / ZIP Code</label><input type="text" [(ngModel)]="delivery.pickupPostalCode" placeholder="Postal or ZIP code" /></div>
            <div class="form-field"><label>Country</label><input type="text" [(ngModel)]="delivery.pickupCountry" placeholder="Country" /></div>
            <div class="form-field"><label>Store Desk Phone</label><input type="text" [(ngModel)]="delivery.pickupContactPhone" placeholder="e.g. +0 (000) 000-0000" /></div>
            <div class="form-field"><label>Pickup Instructions</label><input type="text" [(ngModel)]="delivery.pickupInstructions" placeholder="e.g. Present your pickup code at the front counter" /></div>
          </div>
        </ng-container>

        <ng-container *ngIf="deliveryMasterEnabled">
          <hr class="divider" />
          <h3 class="panel-title">Delivery Channel 1 — Store Own Local Delivery (In-House)</h3>
          <p class="muted" style="margin: 0 0 12px; font-size: 13px;">Active automatically when <strong>Enable Delivery</strong> is on. Customers will see <strong>Delivery</strong> at checkout using your own rates below.</p>
          <div>
            <div class="form-grid-2">
              <div class="form-field">
                <label>Distance Unit</label>
                <select [(ngModel)]="delivery.distanceUnit">
                  <option value="km">Kilometers (km)</option>
                  <option value="mi">Miles (mi)</option>
                </select>
              </div>
              <div class="form-field">
                <label>Max Delivery Radius ({{ delivery.distanceUnit || 'km' }}, optional)</label>
                <input type="number" min="0" step="0.5" [(ngModel)]="delivery.inHouseMaxDeliveryDistance" placeholder="Blank = unlimited radius" />
              </div>
              <div class="form-field">
                <label>Base / Flat Delivery Fee ({{ currencySymbol }})</label>
                <input type="number" min="0" step="0.01" [(ngModel)]="delivery.inHouseFlatFee" />
              </div>
              <div class="form-field">
                <label>Additional Rate per {{ delivery.distanceUnit || 'km' }} ({{ currencySymbol }}, 0 = flat rate)</label>
                <input type="number" min="0" step="0.01" [(ngModel)]="delivery.inHousePerDistanceUnitFee" />
              </div>
              <div class="form-field">
                <label>Minimum Order for Delivery ({{ currencySymbol }})</label>
                <input type="number" min="0" step="0.01" [(ngModel)]="delivery.inHouseMinOrderAmount" />
              </div>
              <div class="form-field">
                <label>Free Delivery Threshold ({{ currencySymbol }}, optional)</label>
                <input type="number" min="0" step="0.01" [(ngModel)]="delivery.freeDeliveryThreshold" />
              </div>
            </div>

            <div class="form-grid-2">
              <div class="form-field">
                <label>Store Latitude (auto-detected from address on save, or click GPS)</label>
                <input type="number" step="0.000001" [(ngModel)]="delivery.storeLatitude" placeholder="e.g. 51.4875" />
              </div>
              <div class="form-field">
                <label>Store Longitude</label>
                <div style="display: flex; gap: 8px;">
                  <input type="number" step="0.000001" [(ngModel)]="delivery.storeLongitude" placeholder="e.g. -0.3025" style="flex: 1;" />
                  <button type="button" class="btn-gps" (click)="detectStoreGps()" [disabled]="detectingGps">
                    <span class="material-symbols-outlined">my_location</span>
                    <span>{{ detectingGps ? 'Locating...' : 'Use GPS' }}</span>
                  </button>
                </div>
              </div>
            </div>

            <div class="form-field">
              <label>Allowed Postal / Zone Prefixes (Optional comma-separated restriction; blank = all)</label>
              <input type="text" [(ngModel)]="delivery.inHouseAllowedPostalCodes" placeholder="Optional postal or zone prefixes" />
            </div>
          </div>

          <hr class="divider" />

          <h3 class="panel-title">Delivery Channel 2 — Third-Party Real-Time Courier APIs (Stuart &amp; Gophr)</h3>
          <label class="toggle-row" style="margin-bottom: 12px;"><input type="checkbox" [(ngModel)]="delivery.enableThirdPartyDelivery" /> <span><strong>Enable Real-Time Third-Party Delivery</strong></span></label>
          <p *ngIf="delivery.enableThirdPartyDelivery && !isThirdPartyConfigured()" style="margin: 0 0 12px; padding: 10px 12px; border-radius: 8px; background: #fff7ed; color: #9a3412; font-size: 13px;">
            Third-party couriers will <strong>not</strong> show at checkout until you activate Stuart or Gophr below and enter its API credentials.
          </p>
          <div *ngIf="delivery.enableThirdPartyDelivery">
            <div class="form-grid-2">
              <div class="form-field">
                <label>Active Courier Providers</label>
                <select [(ngModel)]="delivery.activeCourierProvider">
                  <option value="None">None</option>
                  <option value="Stuart">Stuart Only</option>
                  <option value="Gophr">Gophr Only</option>
                  <option value="Both">Both Stuart &amp; Gophr (Customer chooses at checkout)</option>
                </select>
              </div>
              <div class="form-field">
                <label>Customer Fee Rule</label>
                <select [(ngModel)]="delivery.courierFeeRule">
                  <option value="PassThrough">Pass-Through (Buyer pays exact courier quote)</option>
                  <option value="Subsidized">Subsidized (Buyer pays fixed amount, store covers remainder)</option>
                  <option value="FlatRate">Flat Rate</option>
                  <option value="Markup">Pass-Through + Packaging Markup</option>
                </select>
              </div>
              <div class="form-field" *ngIf="delivery.courierFeeRule !== 'PassThrough'">
                <label>Fee / Adjustment Amount ({{ currencySymbol }})</label>
                <input type="number" min="0" step="0.01" [(ngModel)]="delivery.courierCustomerFeeAdjustment" />
              </div>
            </div>

            <div class="gateway-grid" style="margin-top: 12px;">
              <div class="gateway-card" [class.gw-active]="isCourierActive('Stuart')" [class.gw-inactive]="!isCourierActive('Stuart')">
                <div class="gw-head" style="display:flex; justify-content:space-between; align-items:center;">
                  <strong>Stuart API Credentials</strong>
                  <label class="switch-inline switch-lg" [class.is-on]="isCourierActive('Stuart')">
                    <input type="checkbox" [checked]="isCourierActive('Stuart')" (change)="toggleCourierProvider('Stuart', $any($event.target).checked)" />
                    <span>{{ isCourierActive('Stuart') ? 'Active' : 'Inactive' }}</span>
                  </label>
                </div>
                <div class="form-field"><label>Environment</label><select [(ngModel)]="delivery.stuartEnvironment"><option value="sandbox">Sandbox</option><option value="production">Production</option></select></div>
                <div class="form-field"><label>Client ID</label>
                  <div class="secret-input-wrap"><input [type]="showSecrets['stuartId'] ? 'text' : 'password'" [(ngModel)]="delivery.stuartClientId" placeholder="Stuart Client ID" /><button type="button" class="eye-btn" (click)="toggleSecret('stuartId', 'stuartClientId', delivery)" [title]="showSecrets['stuartId'] ? 'Hide' : 'Show'"><span class="material-symbols-outlined">{{ showSecrets['stuartId'] ? 'visibility_off' : 'visibility' }}</span></button></div>
                </div>
                <div class="form-field"><label>Client Secret</label>
                  <div class="secret-input-wrap"><input [type]="showSecrets['stuartSecret'] ? 'text' : 'password'" [(ngModel)]="delivery.stuartClientSecret" placeholder="Stuart Client Secret" /><button type="button" class="eye-btn" (click)="toggleSecret('stuartSecret', 'stuartClientSecret', delivery)" [title]="showSecrets['stuartSecret'] ? 'Hide' : 'Show'"><span class="material-symbols-outlined">{{ showSecrets['stuartSecret'] ? 'visibility_off' : 'visibility' }}</span></button></div>
                </div>
                <div class="gw-test-row">
                  <button type="button" class="btn-outline btn-xs" [disabled]="testingProvider === 'Stuart'" (click)="testProviderConnection('Stuart')">
                    {{ testingProvider === 'Stuart' ? 'Testing...' : 'Test Connection' }}
                  </button>
                  <span *ngIf="testResults['Stuart']" class="gw-test-msg" [class.ok]="testResults['Stuart'].ok" [class.err]="!testResults['Stuart'].ok">{{ testResults['Stuart'].msg }}</span>
                </div>
                <div class="gw-guide-box">
                  <div class="gw-links">
                    <a href="https://dashboard.sandbox.stuart.com/settings/api" target="_blank" rel="noopener">Sandbox Portal ↗</a>
                    <span>&bull;</span>
                    <a href="https://dashboard.stuart.com/settings/api" target="_blank" rel="noopener">Live Portal ↗</a>
                  </div>
                  <p>Sandbox and Live use <strong>separate accounts</strong>. Open <strong>Settings → API / Integration</strong> in the matching portal to copy <strong>Client ID</strong> &amp; <strong>Client Secret</strong>.</p>
                  <div class="webhook-copy-row">
                    <span>Webhook URL:</span>
                    <code>{{ getWebhookUrl('stuart') }}</code>
                    <button type="button" class="btn-outline btn-xs" (click)="copyWebhookUrl('stuart')">Copy</button>
                  </div>
                </div>
              </div>
              <div class="gateway-card" [class.gw-active]="isCourierActive('Gophr')" [class.gw-inactive]="!isCourierActive('Gophr')">
                <div class="gw-head" style="display:flex; justify-content:space-between; align-items:center;">
                  <strong>Gophr API Credentials</strong>
                  <label class="switch-inline switch-lg" [class.is-on]="isCourierActive('Gophr')">
                    <input type="checkbox" [checked]="isCourierActive('Gophr')" (change)="toggleCourierProvider('Gophr', $any($event.target).checked)" />
                    <span>{{ isCourierActive('Gophr') ? 'Active' : 'Inactive' }}</span>
                  </label>
                </div>
                <div class="form-field"><label>Environment</label><select [(ngModel)]="delivery.gophrEnvironment"><option value="sandbox">Sandbox</option><option value="production">Production</option></select></div>
                <div class="form-field"><label>API Key</label>
                  <div class="secret-input-wrap"><input [type]="showSecrets['gophrKey'] ? 'text' : 'password'" [(ngModel)]="delivery.gophrApiKey" placeholder="Gophr API Key" /><button type="button" class="eye-btn" (click)="toggleSecret('gophrKey', 'gophrApiKey', delivery)" [title]="showSecrets['gophrKey'] ? 'Hide' : 'Show'"><span class="material-symbols-outlined">{{ showSecrets['gophrKey'] ? 'visibility_off' : 'visibility' }}</span></button></div>
                </div>
                <div class="gw-test-row">
                  <button type="button" class="btn-outline btn-xs" [disabled]="testingProvider === 'Gophr'" (click)="testProviderConnection('Gophr')">
                    {{ testingProvider === 'Gophr' ? 'Testing...' : 'Test Connection' }}
                  </button>
                  <span *ngIf="testResults['Gophr']" class="gw-test-msg" [class.ok]="testResults['Gophr'].ok" [class.err]="!testResults['Gophr'].ok">{{ testResults['Gophr'].msg }}</span>
                </div>
                <div class="gw-guide-box">
                  <div class="gw-links">
                    <a href="https://developers.gophr.com/docs/environments" target="_blank" rel="noopener">Sandbox &amp; Live Docs ↗</a>
                    <span>&bull;</span>
                    <a href="https://uk.gophr.com" target="_blank" rel="noopener">Gophr Live Portal ↗</a>
                  </div>
                  <p>Open <strong>Profile → Developers Hub → API Integration → Create API Key</strong>. Sandbox keys start with <code>sand-</code>; Production keys have no prefix.</p>
                  <div class="webhook-copy-row">
                    <span>Webhook URL:</span>
                    <code>{{ getWebhookUrl('gophr') }}</code>
                    <button type="button" class="btn-outline btn-xs" (click)="copyWebhookUrl('gophr')">Copy</button>
                  </div>
                </div>
              </div>
            </div>
            <label class="toggle-row" style="margin-top: 10px;"><input type="checkbox" [(ngModel)]="delivery.autoDispatchCourier" /> <span><strong>Auto-Dispatch Courier on Order Acceptance</strong> (uses preparation time buffer)</span></label>
          </div>
        </ng-container>
      </div>

      <!-- TAB 4: UNIVERSAL TAX & REFUNDS -->
      <div class="card-panel" *ngIf="activeTab === 'tax'">
        <h3 class="panel-title">Tax Configuration (VAT / GST / Sales Tax)</h3>
        <label class="toggle-row" style="margin-bottom: 12px;"><input type="checkbox" [(ngModel)]="tax.taxEnabled" /> <span><strong>Enable Tax Calculation &amp; Receipt Breakdown</strong></span></label>
        <div class="form-grid-2" *ngIf="tax.taxEnabled">
          <div class="form-field"><label>Tax Label</label><input type="text" [(ngModel)]="tax.taxLabel" placeholder="e.g. VAT, GST, Sales Tax" /></div>
          <div class="form-field"><label>Standard Tax Rate (%)</label><input type="number" min="0" max="100" step="0.1" [(ngModel)]="tax.defaultTaxRatePercent" /></div>
          <div class="form-field"><label>Tax Registration Number (Optional)</label><input type="text" [(ngModel)]="tax.taxRegistrationNumber" placeholder="Tax registration ID" /></div>
          <div class="form-field">
            <label>Pricing Mode</label>
            <select [(ngModel)]="tax.pricesIncludeTax">
              <option [ngValue]="true">Prices Include Tax (Tax-Inclusive B2C)</option>
              <option [ngValue]="false">Add Tax at Checkout (Tax-Exclusive)</option>
            </select>
          </div>
        </div>

        <hr class="divider" />

        <h3 class="panel-title">Returns &amp; Refund Policy</h3>
        <div class="refund-toggle-row">
          <label class="switch-label">
            <input type="checkbox" [checked]="tax.refundWindowDays > 0" (change)="toggleRefundsEnabled($any($event.target).checked)" />
            <span><strong>Allow Order Refunds</strong> — {{ tax.refundWindowDays > 0 ? 'Staff can issue full or partial refunds on orders' : 'Disabled (all Refund actions are hidden and blocked across Orders & POS)' }}</span>
          </label>
        </div>
        <div class="form-grid-2" *ngIf="tax.refundWindowDays > 0">
          <div class="form-field"><label>Refund / Return Window (Days)</label><input type="number" min="1" max="365" [(ngModel)]="tax.refundWindowDays" /></div>
        </div>
        <div class="form-field">
          <label>Store Refund &amp; Order Policy Notice</label>
          <textarea rows="4" [(ngModel)]="tax.refundPolicyText" placeholder="Describe your return window, cancellation rules, and refund timelines..."></textarea>
        </div>
      </div>

      <!-- TAB 5: ORDER ALERTS & RINGTONES -->
      <div class="card-panel" *ngIf="activeTab === 'alerts'">
        <h3 class="panel-title">Live Order Ringtone &amp; Device Alerts</h3>
        <p class="panel-sub">
          Choose which ringtone plays on signed-in Store staff &amp; admin devices whenever a customer places a new order. Ringtones are uploaded centrally in Ozikol Central and shared across tenants.
        </p>

        <div class="toggle-list" style="margin-bottom: 16px;">
          <label class="toggle-row">
            <input type="checkbox" [(ngModel)]="orderAlert.isEnabled" />
            <span><strong>Ring Devices on New Incoming Orders</strong> — Automatically plays audio and pops a live order banner across all admin pages</span>
          </label>
        </div>

        <ng-container *ngIf="orderAlert.isEnabled">
          <div class="form-grid-2">
            <div class="form-field">
              <label>Incoming Order Ringtone</label>
              <div class="tone-picker-row">
                <select [(ngModel)]="orderAlert.masterAlertToneId" style="flex:1;">
                  <option [ngValue]="null">Platform Default / Built-in Chime</option>
                  <option *ngFor="let t of alertTones" [ngValue]="t.id">
                    {{ t.name }} ({{ t.category }}{{ t.isDefaultForCategory ? ' · Default' : '' }})
                  </option>
                </select>
                <button type="button" class="btn-gps" (click)="testOrderRingtone()" title="Play selected ringtone">
                  <span class="material-symbols-outlined">volume_up</span>
                  <span>Test Ring</span>
                </button>
              </div>
              <span class="field-hint" *ngIf="alertTones.length === 0">
                No custom ringtones uploaded in Central yet — the crisp built-in triple-chime bell will play until tones are added.
              </span>
            </div>

            <div class="form-field">
              <label>Ringing Mode</label>
              <select [(ngModel)]="orderAlert.repeatMode">
                <option value="RepeatUntilAcknowledged">Keep Ringing Until Acknowledged (Recommended for busy counters / kitchens)</option>
                <option value="Once">Ring Once (Quiet retail / office)</option>
              </select>
            </div>

            <div class="form-field" *ngIf="orderAlert.repeatMode === 'RepeatUntilAcknowledged'">
              <label>Repeat Interval (Seconds)</label>
              <select [(ngModel)]="orderAlert.repeatIntervalSeconds">
                <option [ngValue]="5">Every 5 seconds</option>
                <option [ngValue]="8">Every 8 seconds (Recommended)</option>
                <option [ngValue]="12">Every 12 seconds</option>
                <option [ngValue]="20">Every 20 seconds</option>
              </select>
            </div>

            <div class="form-field">
              <label>Ringtone Volume: <strong>{{ orderAlert.volumePercent }}%</strong></label>
              <input type="range" min="10" max="100" step="5" [(ngModel)]="orderAlert.volumePercent" style="padding: 6px 0;" />
            </div>
          </div>

          <div class="alert-device-box">
            <div>
              <strong>Background Browser &amp; OS Notifications</strong>
              <p>Allow browser notifications on this device so incoming orders also display a native alert banner even when the browser tab is minimized.</p>
            </div>
            <button type="button" class="btn-gps" (click)="enableBrowserNotifications()">
              <span class="material-symbols-outlined">notifications_active</span>
              <span>{{ browserNotifGranted ? 'Desktop Alerts Enabled' : 'Enable on This Device' }}</span>
            </button>
          </div>
        </ng-container>
      </div>

      <!-- TAB 6: STORE PROMOTIONAL BANNER -->
      <div class="card-panel" *ngIf="activeTab === 'banner'">
        <h3 class="panel-title">Store Promotional Banner</h3>
        <p class="panel-sub">Turn your storefront promo banner on or off, upload banner images, and customize its headline, button, and coupon code.</p>

        <div class="refund-toggle-row" style="margin-bottom: 18px;">
          <label class="switch-label">
            <input type="checkbox" [(ngModel)]="banner.enabled" />
            <span><strong>Show Store Promotional Banner</strong> — {{ banner.enabled ? 'Visible on the live storefront' : 'Hidden from the live storefront' }}</span>
          </label>
        </div>

        <ng-container *ngIf="banner.enabled">
          <div class="form-grid-2">
            <div class="form-field">
              <label>Eyebrow Badge <small style="color:#64748b;">({{ '{{ BannerBadge }}' }})</small></label>
              <input type="text" [(ngModel)]="banner.badge" placeholder="e.g. LIMITED SEASONAL OFFER" />
            </div>
            <div class="form-field">
              <label>Coupon / Promo Code (Optional) <small style="color:#64748b;">({{ '{{ BannerCouponCode }}' }})</small></label>
              <input type="text" [(ngModel)]="banner.couponCode" placeholder="e.g. SAVE15 (leave blank to hide)" />
            </div>
          </div>

          <div class="form-field" style="margin-top: 12px;">
            <label>Banner Headline <small style="color:#64748b;">({{ '{{ BannerTitle }}' }})</small></label>
            <input type="text" [(ngModel)]="banner.title" placeholder="e.g. Save 15% on Featured Collections This Week" />
          </div>

          <div class="form-field" style="margin-top: 12px;">
            <label>Banner Subtitle <small style="color:#64748b;">({{ '{{ BannerSubtitle }}' }})</small></label>
            <textarea rows="2" [(ngModel)]="banner.subtitle" placeholder="e.g. Enjoy fast delivery and instant pickup on all in-stock items."></textarea>
          </div>

          <div class="form-grid-2" style="margin-top: 12px;">
            <div class="form-field">
              <label>Button Text <small style="color:#64748b;">({{ '{{ BannerCtaText }}' }})</small></label>
              <input type="text" [(ngModel)]="banner.ctaText" placeholder="e.g. Shop Featured Deals" />
            </div>
            <div class="form-field">
              <label>Button Link URL <small style="color:#64748b;">({{ '{{ BannerCtaUrl }}' }})</small></label>
              <input type="text" [(ngModel)]="banner.ctaUrl" placeholder="e.g. /store or /store/menu" />
            </div>
          </div>

          <hr class="divider" />

          <h4 style="margin: 0 0 12px; font-size: 14px; font-weight: 700; color: #0f172a;">Banner Images</h4>
          <div class="form-grid-2">
            <!-- Desktop Image Upload -->
            <div class="form-field">
              <label>Desktop Banner Image <small style="color:#64748b;">({{ '{{ BannerImageUrl }}' }})</small></label>
              <div class="banner-upload-box">
                <img *ngIf="banner.imageUrl" [src]="banner.imageUrl" alt="Desktop banner preview" class="banner-preview-img" />
                <div class="banner-upload-actions">
                  <label class="btn-gps" style="cursor:pointer;">
                    <span class="material-symbols-outlined">{{ uploadingDesktopBanner ? 'hourglass_top' : 'upload' }}</span>
                    <span>{{ uploadingDesktopBanner ? 'Uploading...' : (banner.imageUrl ? 'Replace Image' : 'Upload Image') }}</span>
                    <input type="file" accept="image/*" style="display:none" [disabled]="uploadingDesktopBanner" (change)="uploadBannerImage($event, 'imageUrl')" />
                  </label>
                  <button *ngIf="banner.imageUrl" type="button" class="btn-gps" style="color:#dc2626;" (click)="banner.imageUrl = ''">
                    <span class="material-symbols-outlined">delete</span> Remove
                  </button>
                </div>
                <input type="text" [(ngModel)]="banner.imageUrl" placeholder="Or paste image URL..." style="margin-top: 8px;" />
              </div>
            </div>

            <!-- Mobile Image Upload (Optional) -->
            <div class="form-field">
              <label>Mobile Banner Image (Optional) <small style="color:#64748b;">({{ '{{ BannerMobileImageUrl }}' }})</small></label>
              <div class="banner-upload-box">
                <img *ngIf="banner.mobileImageUrl" [src]="banner.mobileImageUrl" alt="Mobile banner preview" class="banner-preview-img" />
                <div class="banner-upload-actions">
                  <label class="btn-gps" style="cursor:pointer;">
                    <span class="material-symbols-outlined">{{ uploadingMobileBanner ? 'hourglass_top' : 'upload' }}</span>
                    <span>{{ uploadingMobileBanner ? 'Uploading...' : (banner.mobileImageUrl ? 'Replace Image' : 'Upload Mobile Image') }}</span>
                    <input type="file" accept="image/*" style="display:none" [disabled]="uploadingMobileBanner" (change)="uploadBannerImage($event, 'mobileImageUrl')" />
                  </label>
                  <button *ngIf="banner.mobileImageUrl" type="button" class="btn-gps" style="color:#dc2626;" (click)="banner.mobileImageUrl = ''">
                    <span class="material-symbols-outlined">delete</span> Remove
                  </button>
                </div>
                <input type="text" [(ngModel)]="banner.mobileImageUrl" placeholder="Falls back to desktop image if blank" style="margin-top: 8px;" />
              </div>
            </div>
          </div>
        </ng-container>
      </div>
    </div>
  `,
  styles: [`
    .store-settings-page { display: flex; flex-direction: column; gap: 18px; width: 100%; padding: 0 4px 40px 4px; box-sizing: border-box; }
    .page-header { display: flex; justify-content: space-between; align-items: center; gap: 16px; flex-wrap: wrap; background: #ffffff; padding: 18px 22px; border-radius: 14px; border: 1px solid #e2e8f0; box-shadow: 0 2px 10px rgba(0,0,0,0.02); }
    .header-left { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
    .breadcrumb { display: flex; align-items: center; gap: 6px; font-size: 12px; color: #64748b; }
    .breadcrumb a { color: #0050e5; text-decoration: none; font-weight: 500; }
    .breadcrumb .sep { color: #cbd5e1; }
    .breadcrumb .current { color: #0f172a; font-weight: 600; }
    .title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .header-icon { color: #0050e5; font-size: 26px; }
    .title-row h1 { margin: 0; font-size: 22px; font-weight: 800; color: #0f172a; }
    .badge-suite { background: rgba(0,80,229,0.08); color: #0050e5; font-size: 11px; font-weight: 700; padding: 3px 10px; border-radius: 999px; letter-spacing: 0.04em; }
    .subtitle { margin: 0; font-size: 13px; color: #64748b; }
    .header-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .btn-header-primary { display: inline-flex; align-items: center; gap: 6px; background: #0050e5; color: #fff; border: none; border-radius: 8px; padding: 10px 18px; font-weight: 700; font-size: 13px; cursor: pointer; }
    .btn-header-primary:disabled { opacity: 0.6; cursor: not-allowed; }
    .currency-notice { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; background: rgba(0,80,229,0.06); border: 1px solid rgba(0,80,229,0.2); border-radius: 10px; padding: 12px 16px; font-size: 13px; color: #0f172a; }
    .currency-notice .material-symbols-outlined { color: #0050e5; }
    .notice-link { margin-left: auto; color: #0050e5; font-weight: 700; text-decoration: none; }
    .tabs-bar { display: flex; gap: 8px; flex-wrap: wrap; }
    .tab-btn { display: inline-flex; align-items: center; gap: 8px; padding: 10px 16px; border-radius: 10px; border: 1px solid #e2e8f0; background: #fff; color: #475569; font-weight: 600; font-size: 13px; cursor: pointer; }
    .tab-btn.active { background: #0050e5; color: #fff; border-color: #0050e5; }
    .card-panel { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 22px; }
    .panel-title { margin: 0 0 6px; font-size: 16px; font-weight: 700; color: #0f172a; }
    .panel-sub { margin: 0 0 18px; font-size: 13px; color: #64748b; }
    .mode-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 14px; margin-bottom: 20px; }
    .mode-box { border: 2px solid #e2e8f0; border-radius: 12px; padding: 16px; cursor: pointer; background: #f8fafc; }
    .mode-box.active { border-color: #0050e5; background: rgba(0,80,229,0.05); }
    .mode-box-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .mode-box-top .material-symbols-outlined { color: #0050e5; font-size: 26px; }
    .mode-tag { background: #0050e5; color: #fff; font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; }
    .mode-box strong { display: block; font-size: 14px; margin-bottom: 4px; color: #0f172a; }
    .mode-box p { margin: 0; font-size: 12.5px; color: #64748b; }
    .form-grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(260px, 100%), 1fr)); gap: 14px; margin-bottom: 14px; }
    .form-field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 10px; }
    .form-field label { font-size: 12.5px; font-weight: 600; color: #334155; }
    .form-field input, .form-field select, .form-field textarea { padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; color: #0f172a; }
    .secret-input-wrap { position: relative; display: flex; align-items: center; }
    .secret-input-wrap input { width: 100%; padding-right: 38px; box-sizing: border-box; }
    .eye-btn { position: absolute; right: 6px; background: transparent; border: none; color: #64748b; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; padding: 4px; border-radius: 6px; }
    .eye-btn:hover { color: #0f172a; background: #f1f5f9; }
    .eye-btn .material-symbols-outlined { font-size: 18px; }
    .field-hint { font-size: 12px; color: #64748b; }
    .toggle-list { display: flex; flex-direction: column; gap: 10px; margin-top: 8px; }
    .toggle-row { display: flex; align-items: center; gap: 10px; font-size: 13px; color: #1e293b; cursor: pointer; }
    .gateway-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(280px, 100%), 1fr)); gap: 16px; margin-bottom: 18px; }
    .gateway-card { border: 2px solid #e2e8f0; border-radius: 12px; padding: 16px; background: #f8fafc; transition: border-color 0.2s, background-color 0.2s; }
    .gateway-card.gw-active { border-color: #16a34a; background: #f0fdf4; }
    .gateway-card.gw-inactive { border-color: #ef4444; background: #fef2f2; }
    .gw-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; font-size: 13.5px; color: #0f172a; gap: 8px; flex-wrap: wrap; }
    .gw-test-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 10px; padding-top: 10px; border-top: 1px dashed #e2e8f0; }
    .btn-xs { padding: 5px 10px !important; font-size: 12px !important; }
    .gw-test-msg { font-size: 11.5px; font-weight: 600; }
    .gw-test-msg.ok { color: #16a34a; }
    .gw-test-msg.err { color: #dc2626; }
    .gw-guide-box { margin-top: 10px; padding: 8px 10px; border-radius: 8px; background: rgba(255, 255, 255, 0.85); border: 1px solid #e2e8f0; font-size: 11.5px; color: #475569; line-height: 1.45; }
    .gw-links { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 4px; font-weight: 700; }
    .gw-links a { color: #0050e5; text-decoration: none; }
    .gw-links a:hover { text-decoration: underline; }
    .gw-guide-box p { margin: 0; }
    .gw-guide-box code { font-size: 11px; background: #f1f5f9; padding: 1px 4px; border-radius: 4px; color: #0f172a; }
    .webhook-copy-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 6px; padding-top: 6px; border-top: 1px dashed #cbd5e1; font-size: 11px; color: #334155; }
    .webhook-copy-row code { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .switch-inline { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 600; color: #0050e5; cursor: pointer; }
    .switch-inline.switch-lg { padding: 6px 12px; border-radius: 999px; font-size: 13.5px; font-weight: 700; border: 1.5px solid #fca5a5; background: #fee2e2; color: #b91c1c; user-select: none; }
    .switch-inline.switch-lg.is-on { border-color: #86efac; background: #dcfce7; color: #15803d; }
    .switch-inline.switch-lg input[type="checkbox"] { width: 18px; height: 18px; accent-color: #16a34a; cursor: pointer; margin: 0; }
    .counter-box { border: 1px solid #e2e8f0; border-radius: 12px; padding: 16px; background: #fff; }
    .counter-box h4 { margin: 0 0 10px; font-size: 14px; color: #0f172a; }
    .divider { border: none; border-top: 1px solid #e2e8f0; margin: 22px 0; }
    .channels-switch-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; margin-top: 10px; }
    .channel-card { display: flex; align-items: flex-start; gap: 10px; padding: 14px; border: 2px solid #e2e8f0; border-radius: 12px; background: #f8fafc; cursor: pointer; }
    .channel-card.active { border-color: #0050e5; background: rgba(0,80,229,0.05); }
    .channel-card input { margin-top: 3px; width: 16px; height: 16px; accent-color: #0050e5; }
    .channel-card strong { display: block; font-size: 13.5px; color: #0f172a; margin-bottom: 3px; }
    .channel-card p { margin: 0; font-size: 12px; color: #64748b; }
    .btn-gps { display: inline-flex; align-items: center; gap: 5px; padding: 8px 12px; border: 1px solid #cbd5e1; border-radius: 8px; background: #fff; color: #0050e5; font-size: 12.5px; font-weight: 600; cursor: pointer; white-space: nowrap; }
    .btn-gps:hover:not(:disabled) { border-color: #0050e5; background: rgba(0,80,229,0.05); }
    .btn-gps .material-symbols-outlined { font-size: 16px; }
    .tone-picker-row { display: flex; align-items: center; gap: 8px; }
    .alert-device-box { margin-top: 16px; padding: 14px 16px; border-radius: 10px; background: #f8fafc; border: 1px solid #e2e8f0; display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap; }
    .alert-device-box strong { display: block; font-size: 13.5px; color: #0f172a; margin-bottom: 2px; }
    .alert-device-box p { margin: 0; font-size: 12.5px; color: #64748b; }
    .banner-upload-box { padding: 12px; border: 1px dashed #cbd5e1; border-radius: 10px; background: #f8fafc; }
    .banner-preview-img { width: 100%; max-height: 150px; object-fit: cover; border-radius: 8px; margin-bottom: 10px; border: 1px solid #e2e8f0; display: block; }
    .banner-upload-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  `]
})
export class StoreSettingsComponent implements OnInit {
  activeTab: 'mode' | 'payments' | 'delivery' | 'tax' | 'alerts' | 'banner' = 'mode';
  isLoading = true;
  isSaving = false;
  currencyCode = '';
  currencySymbol = '';
  deliveryMasterEnabled = true;
  detectingGps = false;
  alertTones: PlatformAlertTone[] = [];
  browserNotifGranted = typeof Notification !== 'undefined' && Notification.permission === 'granted';
  orderAlert = {
    eventKey: 'StoreNewOrder',
    masterAlertToneId: null as string | null,
    isEnabled: true,
    repeatMode: 'RepeatUntilAcknowledged' as 'Once' | 'RepeatUntilAcknowledged',
    repeatIntervalSeconds: 8,
    volumePercent: 90
  };

  mode: any = {
    storefrontEnabled: true, storeOperatingMode: 'page', supportedProductTypes: 1,
    storeBusinessCategory: 'GeneralRetail',
    enableProductWeight: false, enableProductSkuAndBarcode: false,
    enableProductExpiryDate: false, expiryAlertMonthsBefore: 1,
    expiryAlertEmail: true, expiryAlertPush: true, expiryAlertInApp: true,
    storeDisplayName: 'Store',
    showInNavbar: true, showInFooter: true, averagePrepTimeMinutes: 15,
    temporarilyPaused: false, pauseNoticeMessage: ''
  };

  onBusinessCategoryChange(cat: string): void {
    const perishable = ['SupermarketGrocery', 'PharmacyHealthcare', 'FoodRestaurant', 'CosmeticsBeauty'];
    this.mode.enableProductExpiryDate = perishable.includes(cat);
  }

  payments: any = {
    stripeEnabled: false, stripeMode: 'test', stripePublishableKey: '', stripeSecretKey: '', stripeWebhookSecret: '',
    payPalEnabled: false, payPalEnvironment: 'sandbox', payPalClientId: '', payPalClientSecret: '',
    paystackEnabled: false, paystackPublicKey: '', paystackSecretKey: '',
    flutterwaveEnabled: false, flutterwavePublicKey: '', flutterwaveSecretKey: '', flutterwaveEncryptionKey: '',
    enablePayAtCounter: true, enableCashOnDelivery: false, enableBankTransfer: false, bankTransferInstructions: ''
  };

  delivery: any = {
    enableClickAndCollect: true, enablePosCashChangeCalculator: true, pickupAddressLine1: '', pickupCity: '', pickupPostalCode: '', pickupCountry: '', pickupContactPhone: '', pickupInstructions: '',
    storeLatitude: null, storeLongitude: null, distanceUnit: 'km',
    enableInHouseDelivery: true, inHouseAllowedPostalCodes: '', inHouseFlatFee: 0, inHousePerDistanceUnitFee: 0, inHouseMaxDeliveryDistance: null, inHouseMinOrderAmount: 0, freeDeliveryThreshold: null,
    enableThirdPartyDelivery: false, activeCourierProvider: 'None', stuartEnvironment: 'sandbox', stuartClientId: '', stuartClientSecret: '',
    gophrEnvironment: 'sandbox', gophrApiKey: '', courierFeeRule: 'PassThrough', courierCustomerFeeAdjustment: 0, autoDispatchCourier: false
  };

  tax: any = {
    taxEnabled: false, taxLabel: 'Tax', taxRegistrationNumber: '', defaultTaxRatePercent: 0, pricesIncludeTax: true, refundWindowDays: 14, refundPolicyText: ''
  };

  banner: any = {
    enabled: true, badge: '', title: '', subtitle: '', imageUrl: '', mobileImageUrl: '', ctaText: 'Shop Now', ctaUrl: '/store', couponCode: ''
  };
  uploadingDesktopBanner = false;
  uploadingMobileBanner = false;

  toggleRefundsEnabled(enabled: boolean): void {
    this.tax.refundWindowDays = enabled ? (this.tax.refundWindowDays > 0 ? this.tax.refundWindowDays : 14) : 0;
  }

  isCourierActive(provider: 'Stuart' | 'Gophr'): boolean {
    const val = (this.delivery?.activeCourierProvider || '').toLowerCase();
    return val === 'both' || val === provider.toLowerCase();
  }

  getWebhookUrl(provider: 'stuart' | 'gophr'): string {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return `${origin}/api/StorePublicApi/webhooks/${provider}`;
  }

  copyWebhookUrl(provider: 'stuart' | 'gophr'): void {
    const url = this.getWebhookUrl(provider);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(url).then(() => {
        this.toast.success(`${provider === 'stuart' ? 'Stuart' : 'Gophr'} webhook URL copied.`);
      }).catch(() => {});
    }
  }

  toggleCourierProvider(provider: 'Stuart' | 'Gophr', checked: boolean): void {
    let stuart = this.isCourierActive('Stuart');
    let gophr = this.isCourierActive('Gophr');
    if (provider === 'Stuart') stuart = checked;
    if (provider === 'Gophr') gophr = checked;
    if (stuart && gophr) this.delivery.activeCourierProvider = 'Both';
    else if (stuart) this.delivery.activeCourierProvider = 'Stuart';
    else if (gophr) this.delivery.activeCourierProvider = 'Gophr';
    else this.delivery.activeCourierProvider = 'None';
  }

  constructor(
    private api: ApiService,
    private toast: ToastService,
    private alertAudio: PlatformAlertAudioService
  ) {}

  lockInventoryEdits = true;
  allowExpenseDelete = false;
  enableRestaurantMode = false;
  allowPosPercentDiscount = false;
  allowPosCashDiscount = false;
  allowPosPriceOverride = false;
  canToggleInventoryLock = false;

  ngOnInit(): void {
    this.loadSettings();
    this.loadAlertToneSettings();
    this.loadInventoryLockSetting();
  }

  loadInventoryLockSetting(): void {
    this.api.get<any>('ProductsApi/inventory-settings').subscribe({
      next: (res) => {
        const d = res?.data ?? res;
        if (typeof d?.lockInventoryEdits === 'boolean') this.lockInventoryEdits = d.lockInventoryEdits;
        if (typeof d?.allowExpenseDelete === 'boolean') this.allowExpenseDelete = d.allowExpenseDelete;
        if (typeof d?.enableRestaurantMode === 'boolean') this.enableRestaurantMode = d.enableRestaurantMode;
        if (typeof d?.allowPosPercentDiscount === 'boolean') this.allowPosPercentDiscount = d.allowPosPercentDiscount;
        if (typeof d?.allowPosCashDiscount === 'boolean') this.allowPosCashDiscount = d.allowPosCashDiscount;
        if (typeof d?.allowPosPriceOverride === 'boolean') this.allowPosPriceOverride = d.allowPosPriceOverride;
        if (typeof d?.posInitialLoadLimit === 'number') this.posInitialLoadLimit = d.posInitialLoadLimit;
        if (typeof d?.canToggleInventoryLock === 'boolean') this.canToggleInventoryLock = d.canToggleInventoryLock;
      },
      error: () => {}
    });
  }

  saveGovernanceFlag(key: string, value: boolean): void {
    this.api.put<any>('ProductsApi/inventory-settings', { [key]: value }).subscribe({
      next: () => this.toast.success('POS setting updated.'),
      error: (err) => this.toast.error(err?.error?.message || 'Unable to update setting.')
    });
  }

  posInitialLoadLimit = 40;
  testingProvider: string | null = null;
  testResults: Record<string, { ok: boolean; msg: string }> = {};
  showSecrets: Record<string, boolean> = {};

  toggleSecret(uiKey: string, apiField: string, targetObj: any): void {
    const next = !this.showSecrets[uiKey];
    this.showSecrets[uiKey] = next;
    if (next && targetObj && targetObj[apiField] === '••••••••') {
      this.api.post<any>('StoreSettingsApi/reveal-secret', { field: apiField }).subscribe({
        next: (res) => {
          const val = res?.data?.value;
          if (typeof val === 'string' && val.length > 0) {
            targetObj[apiField] = val;
          }
        },
        error: () => this.toast.error('Unable to reveal saved secret.')
      });
    }
  }

  testProviderConnection(provider: 'Stripe' | 'PayPal' | 'Paystack' | 'Flutterwave' | 'Stuart' | 'Gophr'): void {
    this.testingProvider = provider;
    const payload: any = { provider };
    if (provider === 'Stripe') {
      payload.environment = this.payments.stripeMode;
      payload.publicKey = this.payments.stripePublishableKey;
      payload.secretKey = this.payments.stripeSecretKey;
    } else if (provider === 'PayPal') {
      payload.environment = this.payments.payPalEnvironment;
      payload.publicKey = this.payments.payPalClientId;
      payload.secretKey = this.payments.payPalClientSecret;
    } else if (provider === 'Paystack') {
      payload.publicKey = this.payments.paystackPublicKey;
      payload.secretKey = this.payments.paystackSecretKey;
    } else if (provider === 'Flutterwave') {
      payload.publicKey = this.payments.flutterwavePublicKey;
      payload.secretKey = this.payments.flutterwaveSecretKey;
    } else if (provider === 'Stuart') {
      payload.environment = this.delivery.stuartEnvironment;
      payload.publicKey = this.delivery.stuartClientId;
      payload.secretKey = this.delivery.stuartClientSecret;
    } else if (provider === 'Gophr') {
      payload.environment = this.delivery.gophrEnvironment;
      payload.secretKey = this.delivery.gophrApiKey;
    }

    this.api.post<any>('StoreSettingsApi/test-connection', payload).subscribe({
      next: (res) => {
        this.testingProvider = null;
        const msg = res?.message || `${provider} connected!`;
        this.testResults[provider] = { ok: true, msg };
        this.toast.success(msg);
      },
      error: (err) => {
        this.testingProvider = null;
        const msg = err?.error?.message || `${provider} connection failed.`;
        this.testResults[provider] = { ok: false, msg };
        this.toast.error(msg);
      }
    });
  }

  savePosInitialLoadLimit(): void {
    const clamped = Math.min(200, Math.max(10, Number(this.posInitialLoadLimit) || 40));
    this.posInitialLoadLimit = clamped;
    this.api.put<any>('ProductsApi/inventory-settings', { posInitialLoadLimit: clamped }).subscribe({
      next: () => this.toast.success(`Counter POS initial load limit set to ${clamped} items.`),
      error: (err) => this.toast.error(err?.error?.message || 'Unable to update POS load limit.')
    });
  }

  saveInventoryLockSetting(): void {
    this.api.put<any>('ProductsApi/inventory-settings', { lockInventoryEdits: this.lockInventoryEdits }).subscribe({
      next: (res) => this.toast.success(this.lockInventoryEdits ? 'Inventory edits locked.' : 'Inventory edits unlocked.'),
      error: (err) => {
        this.lockInventoryEdits = !this.lockInventoryEdits;
        this.toast.error(err?.error?.message || 'Unable to update inventory lock setting.');
      }
    });
  }

  saveExpenseDeleteSetting(): void {
    this.api.put<any>('ProductsApi/inventory-settings', { allowExpenseDelete: this.allowExpenseDelete }).subscribe({
      next: () => this.toast.success(this.allowExpenseDelete ? 'Expense deletion enabled.' : 'Expense deletion disabled.'),
      error: (err) => {
        this.allowExpenseDelete = !this.allowExpenseDelete;
        this.toast.error(err?.error?.message || 'Unable to update expense deletion setting.');
      }
    });
  }

  loadAlertToneSettings(): void {
    this.api.get<any>('AlertTonesApi/catalog').subscribe({
      next: (res) => {
        this.alertTones = Array.isArray(res?.data?.tones) ? res.data.tones : [];
        const prefs: any[] = Array.isArray(res?.data?.preferences) ? res.data.preferences : [];
        const storeOrderPref = prefs.find(p => p?.eventKey === 'StoreNewOrder');
        if (storeOrderPref) {
          this.orderAlert = {
            eventKey: 'StoreNewOrder',
            masterAlertToneId: storeOrderPref.masterAlertToneId || null,
            isEnabled: storeOrderPref.isEnabled !== false,
            repeatMode: storeOrderPref.repeatMode === 'Once' ? 'Once' : 'RepeatUntilAcknowledged',
            repeatIntervalSeconds: Number(storeOrderPref.repeatIntervalSeconds) || 8,
            volumePercent: Number(storeOrderPref.volumePercent) || 90
          };
        }
      }
    });
  }

  testOrderRingtone(): void {
    const selected = this.orderAlert.masterAlertToneId
      ? this.alertTones.find(t => t.id === this.orderAlert.masterAlertToneId)
      : (this.alertTones.find(t => t.category === 'Order' && t.isDefaultForCategory) || this.alertTones.find(t => t.category === 'Order'));
    this.alertAudio.previewTone(selected?.fileUrl || null, this.orderAlert.volumePercent);
  }

  async enableBrowserNotifications(): Promise<void> {
    const granted = await this.alertAudio.requestDesktopNotificationPermission();
    this.browserNotifGranted = granted;
    if (granted) {
      this.toast.success('Browser notifications enabled on this device.');
    } else {
      this.toast.error('Browser notification permission was not granted.');
    }
  }

  loadSettings(): void {
    this.isLoading = true;
    this.api.get<any>('StoreSettingsApi/summary').subscribe({
      next: (res) => {
        if (res?.isSuccess && res.data) {
          this.currencyCode = res.data.currencyCode || '';
          this.currencySymbol = res.data.currencySymbol || '';
          if (res.data.mode) this.mode = { ...this.mode, ...res.data.mode };
          if (res.data.payments) this.payments = { ...this.payments, ...res.data.payments };
          if (res.data.delivery) {
            this.delivery = { ...this.delivery, ...res.data.delivery };
            this.deliveryMasterEnabled = !!(this.delivery.enableInHouseDelivery || this.delivery.enableThirdPartyDelivery);
            this.delivery.enableInHouseDelivery = this.deliveryMasterEnabled;
          }
          if (res.data.taxAndRefunds) this.tax = { ...this.tax, ...res.data.taxAndRefunds };
          if (res.data.banner) this.banner = { ...this.banner, ...res.data.banner };
        }
        this.isLoading = false;
      },
      error: () => { this.isLoading = false; }
    });
  }

  onDeliveryMasterToggle(enabled: boolean): void {
    this.deliveryMasterEnabled = enabled;
    // "Enable Delivery" = store's own delivery. Third-party is a separate opt-in below.
    this.delivery.enableInHouseDelivery = enabled;
    if (!enabled) {
      this.delivery.enableThirdPartyDelivery = false;
    }
  }

  isThirdPartyConfigured(): boolean {
    const stuartOk = this.isCourierActive('Stuart') && !!(this.delivery.stuartClientId || '').trim() && !!(this.delivery.stuartClientSecret || '').trim();
    const gophrOk = this.isCourierActive('Gophr') && !!(this.delivery.gophrApiKey || '').trim();
    return stuartOk || gophrOk;
  }

  detectStoreGps(): void {
    if (!navigator.geolocation) {
      this.toast.error('Geolocation is not supported by your browser.');
      return;
    }
    this.detectingGps = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.detectingGps = false;
        this.delivery.storeLatitude = Number(pos.coords.latitude.toFixed(6));
        this.delivery.storeLongitude = Number(pos.coords.longitude.toFixed(6));
        this.toast.success('Store GPS coordinates captured. Click Save to apply.');
      },
      () => {
        this.detectingGps = false;
        this.toast.error('Unable to read GPS location. Check browser location permissions or save your address to auto-geocode.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  uploadBannerImage(event: any, field: 'imageUrl' | 'mobileImageUrl'): void {
    const file = event.target?.files?.[0];
    if (!file) return;

    if (field === 'imageUrl') this.uploadingDesktopBanner = true;
    else this.uploadingMobileBanner = true;

    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', 'bcp-cms/store-banners');

    this.api.post<any>('ContentApi/upload-media', formData).subscribe({
      next: (res) => {
        this.uploadingDesktopBanner = false;
        this.uploadingMobileBanner = false;
        if (res?.data?.url) {
          this.banner[field] = res.data.url;
          this.toast.success('Banner image uploaded. Click Save Changes to apply.');
        }
      },
      error: (err) => {
        this.uploadingDesktopBanner = false;
        this.uploadingMobileBanner = false;
        this.toast.error(err?.error?.message || 'Banner image upload failed.');
      }
    });
  }

  saveCurrentTab(): void {
    this.isSaving = true;

    let req$;
    if (this.activeTab === 'mode') {
      req$ = this.api.put<any>('StoreSettingsApi/mode', this.mode);
    } else if (this.activeTab === 'payments') {
      req$ = this.api.put<any>('StoreSettingsApi/payments', this.payments);
    } else if (this.activeTab === 'banner') {
      req$ = this.api.put<any>('StoreSettingsApi/banner', this.banner);
    } else if (this.activeTab === 'alerts') {
      req$ = this.api.put<any>('AlertTonesApi/preferences/StoreNewOrder', {
        masterAlertToneId: this.orderAlert.masterAlertToneId,
        isEnabled: this.orderAlert.isEnabled,
        repeatMode: this.orderAlert.repeatMode,
        repeatIntervalSeconds: this.orderAlert.repeatIntervalSeconds,
        volumePercent: this.orderAlert.volumePercent
      });
    } else {
      req$ = this.api.put<any>('StoreSettingsApi/delivery', {
        ...this.delivery,
        ...this.tax,
        inHouseFlatFee: Number(this.delivery.inHouseFlatFee) || 0,
        inHousePerDistanceUnitFee: Number(this.delivery.inHousePerDistanceUnitFee) || 0,
        inHouseMinOrderAmount: Number(this.delivery.inHouseMinOrderAmount) || 0,
        courierCustomerFeeAdjustment: Number(this.delivery.courierCustomerFeeAdjustment) || 0,
        defaultTaxRatePercent: Number(this.tax.defaultTaxRatePercent) || 0,
        refundWindowDays: Number(this.tax.refundWindowDays) || 0,
        enableCounterSales: !!this.payments.enablePayAtCounter
      });
    }

    req$.subscribe({
      next: () => {
        this.isSaving = false;
        if (this.activeTab === 'alerts') {
          this.alertAudio.updateCachedPreference({ ...this.orderAlert });
          this.alertAudio.loadCatalog(true);
        }
        this.toast.success('Store settings saved.');
      },
      error: (err) => {
        this.isSaving = false;
        this.toast.error(err?.error?.message || 'Unable to save settings.');
      }
    });
  }
}
