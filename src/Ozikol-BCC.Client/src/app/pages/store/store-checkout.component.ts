import { Component, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { CartService, CartItem } from '../../core/services/cart.service';
import { ApiService } from '../../core/services/api.service';
import { ToastService } from '../../core/services/toast.service';
import { StorePresenceService } from '../../core/services/store-presence.service';
import { ContentHydrationService } from '../admin/content/templates/services/content-hydration.service';

/**
 * Universal Store Checkout Component (/store/checkout).
 * Dynamically adapts to tenant operational currency, Click & Collect vs Delivery quote,
 * plugged-in payment gateways (Stripe, PayPal, Paystack, Flutterwave, Pay at Counter, Bank Transfer), and tax rules.
 */
@Component({
  selector: 'app-store-checkout',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule],
  template: `
    <div *ngIf="checkoutPrefixHtml" [innerHTML]="checkoutPrefixHtml" (click)="onHydratedClick($event)"></div>
    <div class="checkout-shell" [class.in-custom-shell]="!!checkoutPrefixHtml">
      <h1 class="page-title" *ngIf="!checkoutPrefixHtml">Store Checkout</h1>

      <!-- COMPLETED ORDER VIEW -->
      <div *ngIf="completedOrder" class="success-card">
        <span class="material-symbols-outlined ok-icon">check_circle</span>
        <h2>Order Confirmed</h2>
        <div class="pickup-banner" *ngIf="completedOrder.pickupCode">
          <span>PICKUP CODE</span>
          <strong>#{{ completedOrder.pickupCode }}</strong>
        </div>
        <p>Order Reference: <strong>#{{ completedOrder.orderNumber }}</strong></p>
        <p class="muted">Confirmation sent to <strong>{{ form.customerEmail }}</strong>.</p>
        <div class="success-btns">
          <a [routerLink]="['/store/track', completedOrder.orderNumber]" class="btn-blue">Track Order Live</a>
          <a routerLink="/store" class="btn-outline">Return to Store</a>
        </div>
      </div>

      <!-- ACTIVE CHECKOUT FORM -->
      <div *ngIf="!completedOrder" class="checkout-grid">
        <form (ngSubmit)="onPlaceOrder()" class="left-col">
          <!-- 1. Fulfillment Mode -->
          <div class="box-card">
            <h3><span class="material-symbols-outlined">local_shipping</span> 1. Fulfillment Method</h3>
            <div class="fulfill-tabs">
              <button
                type="button"
                class="f-tab"
                *ngIf="bootstrap?.fulfillment?.enableClickAndCollect !== false"
                [class.active]="form.fulfillmentType === 'ClickAndCollect'"
                (click)="setFulfillment('ClickAndCollect')"
              >
                <span class="material-symbols-outlined">storefront</span>
                <strong>Click &amp; Collect</strong>
                <small>Free pickup</small>
              </button>
              <button
                type="button"
                class="f-tab"
                *ngIf="bootstrap?.fulfillment?.enableInHouseDelivery || bootstrap?.fulfillment?.enableThirdPartyDelivery"
                [class.active]="form.fulfillmentType !== 'ClickAndCollect'"
                (click)="setFulfillment('LocalDelivery')"
              >
                <span class="material-symbols-outlined">delivery_dining</span>
                <strong>Delivery</strong>
                <small>{{ deliveryFee > 0 ? (currencySymbol + (deliveryFee | number:'1.2-2')) : 'Check postal code' }}</small>
              </button>
            </div>

            <div class="pickup-info" *ngIf="form.fulfillmentType === 'ClickAndCollect' && bootstrap?.fulfillment?.pickupAddressLine1">
              <strong>Collection Address:</strong>
              {{ bootstrap.fulfillment.pickupAddressLine1 }}, {{ bootstrap.fulfillment.pickupCity }} {{ bootstrap.fulfillment.pickupPostalCode }}
              <div class="muted" *ngIf="bootstrap.fulfillment.pickupInstructions">{{ bootstrap.fulfillment.pickupInstructions }}</div>
            </div>
            <div class="field" *ngIf="form.fulfillmentType === 'ClickAndCollect'" style="margin-top: 10px; margin-bottom: 0;">
              <label>Order / Pickup Note (Optional)</label>
              <input type="text" [(ngModel)]="form.customerOrderNotes" name="pickupOrderNotes" placeholder="Special preparation or pickup requests" />
            </div>

            <div *ngIf="form.fulfillmentType !== 'ClickAndCollect'" class="delivery-fields">
              <!-- Saved Address Picker (always shown when logged in, even if empty) -->
              <div class="saved-addr-picker" *ngIf="loggedInProfile">
                <div class="saved-addr-head">
                  <label>Delivery Address Book</label>
                  <a [routerLink]="isLandingMode ? '/my-orders' : '/store/account'" [queryParams]="{ tab: 'addresses' }" class="manage-addr-link">Manage Addresses</a>
                </div>
                <div class="saved-addr-empty" *ngIf="savedAddresses.length === 0">
                  No saved addresses yet. Enter a delivery address below—you can save it for yourself or when ordering for someone else.
                </div>
                <div class="saved-addr-chips" *ngIf="savedAddresses.length > 0">
                  <button
                    type="button"
                    *ngFor="let addr of savedAddresses"
                    class="saved-addr-chip"
                    [class.active]="selectedAddressId === addr.id"
                    (click)="selectSavedAddress(addr)"
                  >
                    <strong>{{ addr.title }} <span class="def-dot" *ngIf="addr.isDefault">&bull; Default</span></strong>
                    <small *ngIf="addr.recipientName">For: {{ addr.recipientName }}</small>
                    <small>{{ addr.addressLine1 }}, {{ addr.postalCode }}</small>
                  </button>
                  <button
                    type="button"
                    class="saved-addr-chip"
                    [class.active]="selectedAddressId === 'custom'"
                    (click)="useCustomAddress()"
                  >
                    <strong>+ Add / Other Address</strong>
                    <small>Order for someone else or new spot</small>
                  </button>
                </div>
              </div>

              <div class="row-2">
                <div class="field">
                  <label>Postal / ZIP Code *</label>
                  <div class="quote-row">
                    <input type="text" [(ngModel)]="form.shippingPostalCode" name="postalCode" placeholder="Enter postal / ZIP code" required />
                    <button type="button" class="btn-outline" (click)="checkDeliveryQuote()">Check Fee</button>
                    <button type="button" class="btn-outline" (click)="useMyGpsLocation()" [disabled]="detectingGps" title="Calculate exact free distance from your current location">
                      {{ detectingGps ? 'Locating...' : 'Use GPS' }}
                    </button>
                  </div>
                </div>
                <div class="field">
                  <label>City / Town *</label>
                  <input type="text" [(ngModel)]="form.shippingCity" name="city" placeholder="City or town" required />
                </div>
              </div>
              <div class="field">
                <label>Street Address *</label>
                <input type="text" [(ngModel)]="form.shippingAddressLine1" name="addr1" (blur)="checkDeliveryQuote()" placeholder="Building number and street name" required />
              </div>

              <div class="field">
                <label>Delivery Instructions / Note (Optional)</label>
                <input type="text" [(ngModel)]="form.customerOrderNotes" name="orderNotes" placeholder="Gate code, ring bell, leave at reception, etc." />
              </div>

              <!-- Save Address Option (for custom/empty address or new account) -->
              <div class="save-addr-box" *ngIf="(loggedInProfile && (selectedAddressId === 'custom' || savedAddresses.length === 0)) || (!loggedInProfile && form.accountPassword)">
                <label class="save-addr-check">
                  <input type="checkbox" [(ngModel)]="form.saveDeliveryAddress" name="saveDeliveryAddress" />
                  <span>Save this address to address book (for future orders or ordering for someone else)</span>
                </label>
                <div class="save-addr-row" *ngIf="form.saveDeliveryAddress">
                  <input
                    type="text"
                    [(ngModel)]="form.deliveryAddressTitle"
                    name="deliveryAddressTitle"
                    placeholder="Address label (e.g. Home, Office, Mum's House)"
                  />
                  <button
                    type="button"
                    class="btn-outline"
                    *ngIf="loggedInProfile"
                    [disabled]="savingAddress"
                    (click)="saveNewAddressNow()"
                  >
                    {{ savingAddress ? 'Saving...' : 'Save Address Now' }}
                  </button>
                </div>
              </div>

              <div class="quote-banner" *ngIf="quoteMessage" [class.err]="!quoteEligible">
                {{ quoteMessage }}
                <span *ngIf="quoteEligible && estimatedMinutes > 0"> • Est. {{ estimatedMinutes }} mins</span>
              </div>
            </div>
          </div>

          <!-- 2. Contact Details -->
          <div class="box-card">
            <div class="contact-card-head">
              <h3><span class="material-symbols-outlined">person</span> 2. Contact Details <small class="muted" style="font-weight:500; font-size:12px;">(or recipient details if ordering for someone else)</small></h3>
              <div class="signed-in-pill" *ngIf="loggedInProfile">
                <span>Signed in as <strong>{{ loggedInProfile.email }}</strong></span>
                <button type="button" class="btn-link-sm" (click)="signOutAtCheckout()">Sign out</button>
              </div>
            </div>

            <!-- Login / Register-or-Guest Tabs (when not signed in) -->
            <div class="contact-auth-tabs" *ngIf="!loggedInProfile">
              <button
                type="button"
                class="contact-auth-tab"
                [class.active]="contactAuthTab === 'register'"
                (click)="contactAuthTab = 'register'"
              >
                New Customer / Guest
              </button>
              <button
                type="button"
                class="contact-auth-tab"
                [class.active]="contactAuthTab === 'login'"
                (click)="contactAuthTab = 'login'"
              >
                Login (Existing Account)
              </button>
            </div>

            <!-- Tab A: New Customer / Register / Guest (or already signed in) -->
            <ng-container *ngIf="loggedInProfile || contactAuthTab === 'register'">
              <div class="row-2">
                <div class="field">
                  <label>Full Name *</label>
                  <input type="text" [(ngModel)]="form.customerName" name="customerName" placeholder="e.g. First Last" required />
                </div>
                <div class="field">
                  <label>Email Address *</label>
                  <input type="email" [(ngModel)]="form.customerEmail" name="customerEmail" placeholder="name@company.com" required />
                </div>
              </div>
              <div class="row-2" *ngIf="!loggedInProfile; else loggedInPhoneOnly">
                <div class="field">
                  <label>Phone Number</label>
                  <input type="tel" [(ngModel)]="form.customerPhone" name="customerPhone" placeholder="e.g. +0 (000) 000-0000" />
                </div>
                <div class="field">
                  <label>Create Account Password <span class="muted">(Optional)</span></label>
                  <div class="pwd-input-wrap">
                    <input
                      [type]="showCheckoutPassword ? 'text' : 'password'"
                      [(ngModel)]="form.accountPassword"
                      name="accountPassword"
                      autocomplete="new-password"
                      placeholder="Min. 6 chars (blank = guest)"
                    />
                    <button type="button" class="pwd-eye-btn" (click)="showCheckoutPassword = !showCheckoutPassword" [title]="showCheckoutPassword ? 'Hide password' : 'Show password'">
                      <span class="material-symbols-outlined">{{ showCheckoutPassword ? 'visibility_off' : 'visibility' }}</span>
                    </button>
                  </div>
                </div>
              </div>
              <ng-template #loggedInPhoneOnly>
                <div class="field">
                  <label>Phone Number</label>
                  <input type="tel" [(ngModel)]="form.customerPhone" name="customerPhone" placeholder="e.g. +0 (000) 000-0000" />
                </div>
              </ng-template>
            </ng-container>

            <!-- Tab B: Existing Customer Login -->
            <div *ngIf="!loggedInProfile && contactAuthTab === 'login'" class="checkout-login-box">
              <div class="row-2">
                <div class="field">
                  <label>Email Address *</label>
                  <input
                    type="email"
                    [(ngModel)]="loginForm.email"
                    name="checkoutLoginEmail"
                    autocomplete="email"
                    placeholder="name@company.com"
                  />
                </div>
                <div class="field">
                  <label>Password *</label>
                  <div class="pwd-input-wrap">
                    <input
                      [type]="showLoginPassword ? 'text' : 'password'"
                      [(ngModel)]="loginForm.password"
                      name="checkoutLoginPassword"
                      autocomplete="current-password"
                      placeholder="Enter your password"
                      (keyup.enter)="signInAtCheckout()"
                    />
                    <button type="button" class="pwd-eye-btn" (click)="showLoginPassword = !showLoginPassword" [title]="showLoginPassword ? 'Hide password' : 'Show password'">
                      <span class="material-symbols-outlined">{{ showLoginPassword ? 'visibility_off' : 'visibility' }}</span>
                    </button>
                  </div>
                </div>
              </div>
              <div class="checkout-login-actions">
                <button type="button" class="btn-login-inline" [disabled]="loggingInCheckout" (click)="signInAtCheckout()">
                  {{ loggingInCheckout ? 'Signing in...' : 'Sign In & Load Saved Addresses' }}
                </button>
                <span class="muted" style="font-size:12px;">Your cart stays intact and your saved addresses will load automatically.</span>
              </div>
            </div>
          </div>

          <!-- 2b. Choose Delivery Courier (only when third-party couriers are enabled & configured) -->
          <div class="box-card" *ngIf="form.fulfillmentType !== 'ClickAndCollect' && hasThirdPartyOptions">
            <h3><span class="material-symbols-outlined">local_shipping</span> Choose Delivery Courier</h3>
            <div class="pay-options">
              <label class="pay-opt" *ngFor="let opt of deliveryOptions" [class.selected]="form.selectedCourierProvider === opt.provider" (click)="selectCourierOption(opt)">
                <input type="radio" name="courierProv" [value]="opt.provider" [(ngModel)]="form.selectedCourierProvider" (change)="selectCourierOption(opt)" />
                <span class="brand-logo-wrap" [ngSwitch]="opt.provider">
                  <!-- Stuart Logo -->
                  <svg *ngSwitchCase="'Stuart'" width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                    <rect width="32" height="32" rx="8" fill="#18B497"/>
                    <path d="M20.8 10.6C19.6 9.5 18 9 16.1 9C12.8 9 10.6 10.8 10.6 13.4C10.6 16.1 12.9 17.1 15.8 17.7C18 18.2 19 18.7 19 19.8C19 20.9 17.9 21.6 16.1 21.6C14.3 21.6 12.8 20.9 11.7 19.8L10.1 22.1C11.5 23.4 13.6 24.1 16 24.1C19.6 24.1 21.9 22.2 21.9 19.5C21.9 16.7 19.6 15.7 16.6 15C14.5 14.5 13.5 14.1 13.5 13.1C13.5 12.1 14.5 11.4 16.1 11.4C17.5 11.4 18.7 11.9 19.6 12.7L20.8 10.6Z" fill="#FFFFFF"/>
                  </svg>
                  <!-- Gophr Logo -->
                  <svg *ngSwitchCase="'Gophr'" width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                    <rect width="32" height="32" rx="8" fill="#FF5A1F"/>
                    <path d="M16.2 8.5C11.8 8.5 8.5 11.8 8.5 16C8.5 20.3 11.8 23.5 16.3 23.5C19.9 23.5 22.7 21.3 23.3 17.8V15.3H15.8V17.9H20.3C19.8 19.8 18.3 20.8 16.3 20.8C13.5 20.8 11.5 18.8 11.5 16C11.5 13.2 13.5 11.2 16.3 11.2C18 11.2 19.3 11.9 20.2 13L22.4 11.1C20.9 9.4 18.8 8.5 16.2 8.5Z" fill="#FFFFFF"/>
                  </svg>
                  <!-- Store Direct Delivery Logo -->
                  <span *ngSwitchDefault class="brand-icon-pill courier-store">
                    <span class="material-symbols-outlined">two_wheeler</span>
                  </span>
                </span>
                <div style="display:flex; justify-content:space-between; align-items:center; width:100%; gap:10px;">
                  <div>
                    <strong>{{ opt.displayName }}</strong>
                    <div class="muted" style="font-size:12px;">ETA ~{{ opt.estimatedMinutes }} mins &bull; {{ opt.badge }}</div>
                  </div>
                  <strong style="color:#0050e5; white-space:nowrap;">{{ opt.isFree ? 'FREE' : (currencySymbol + (opt.fee | number:'1.2-2')) }}</strong>
                </div>
              </label>
            </div>
          </div>

          <!-- 3. Payment Method -->
          <div class="box-card">
            <h3><span class="material-symbols-outlined">credit_card</span> 3. Payment Method</h3>
            <div class="pay-options">
              <label class="pay-opt" *ngIf="bootstrap?.paymentMethods?.stripe?.enabled" [class.selected]="form.paymentProvider === 'Stripe'">
                <input type="radio" name="payProv" value="Stripe" [(ngModel)]="form.paymentProvider" />
                <span class="brand-logo-wrap">
                  <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                    <rect width="32" height="32" rx="8" fill="#635BFF"/>
                    <path d="M15.1 13.3C15.1 12.6 15.7 12.3 16.6 12.3C17.9 12.3 19.6 12.7 20.9 13.4V9.5C19.5 8.9 18.1 8.7 16.6 8.7C13.1 8.7 10.8 10.5 10.8 13.6C10.8 18.4 17.4 17.6 17.4 19.7C17.4 20.5 16.7 20.8 15.7 20.8C14.2 20.8 12.3 20.2 10.8 19.3V23.3C12.5 24 14.1 24.3 15.7 24.3C19.3 24.3 21.8 22.5 21.8 19.4C21.8 14.2 15.1 15.1 15.1 13.3Z" fill="#FFFFFF"/>
                  </svg>
                </span>
                <span><strong>Stripe</strong>&nbsp;<span class="muted">(Card, Apple Pay, Google Pay)</span></span>
              </label>
              <label class="pay-opt" *ngIf="bootstrap?.paymentMethods?.paypal?.enabled" [class.selected]="form.paymentProvider === 'PayPal'">
                <input type="radio" name="payProv" value="PayPal" [(ngModel)]="form.paymentProvider" />
                <span class="brand-logo-wrap">
                  <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                    <rect width="32" height="32" rx="8" fill="#003087"/>
                    <path d="M19.8 9.2H13.5C13 9.2 12.6 9.5 12.5 10L10 25.2C9.9 25.5 10.2 25.8 10.5 25.8H13.6C14 25.8 14.4 25.5 14.5 25L15.2 20.5C15.3 20 15.7 19.7 16.1 19.7H18.2C22.4 19.7 24.8 17.7 25.4 13.7C25.7 11.9 25.3 10.6 24.4 9.9C23.5 9.4 21.9 9.2 19.8 9.2ZM20.5 14.1C20.2 16.2 18.6 16.2 17 16.2H16.1L16.7 12.4C16.7 12.1 17 11.9 17.3 11.9H17.7C19 11.9 20.2 11.9 20.6 12.9C20.7 13.2 20.6 13.6 20.5 14.1Z" fill="#FFFFFF"/>
                    <path d="M21.4 12.8C20.9 16.2 18.4 17.8 14.9 17.8H13.7L12.7 24.2H15.3C15.7 24.2 16 23.9 16.1 23.5L16.7 19.7C16.8 19.3 17.1 19 17.5 19H19.1C22.3 19 24.3 17.4 24.8 14.3C25 13 24.8 12 24.2 11.4C23.6 12.1 22.6 12.6 21.4 12.8Z" fill="#00A8EA" opacity="0.9"/>
                  </svg>
                </span>
                <span><strong>PayPal</strong></span>
              </label>
              <label class="pay-opt" *ngIf="bootstrap?.paymentMethods?.paystack?.enabled" [class.selected]="form.paymentProvider === 'Paystack'">
                <input type="radio" name="payProv" value="Paystack" [(ngModel)]="form.paymentProvider" />
                <span class="brand-logo-wrap">
                  <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                    <rect width="32" height="32" rx="8" fill="#011B33"/>
                    <rect x="8" y="9" width="16" height="2.6" rx="1.3" fill="#00C3F7"/>
                    <rect x="8" y="13.4" width="16" height="2.6" rx="1.3" fill="#00C3F7"/>
                    <rect x="8" y="17.8" width="16" height="2.6" rx="1.3" fill="#00C3F7"/>
                    <rect x="8" y="22.2" width="10" height="2.6" rx="1.3" fill="#00C3F7"/>
                  </svg>
                </span>
                <span><strong>Paystack</strong></span>
              </label>
              <label class="pay-opt" *ngIf="bootstrap?.paymentMethods?.flutterwave?.enabled" [class.selected]="form.paymentProvider === 'Flutterwave'">
                <input type="radio" name="payProv" value="Flutterwave" [(ngModel)]="form.paymentProvider" />
                <span class="brand-logo-wrap">
                  <svg width="30" height="30" viewBox="0 0 32 32" fill="none" aria-hidden="true">
                    <rect width="32" height="32" rx="8" fill="#0A0E27"/>
                    <path d="M16 14.5C13.8 10.6 9.5 9.2 7.5 11.8C6 13.7 7.4 17 11.5 18.2C8.3 19 7.8 22.2 10.2 23.4C12.3 24.4 15.1 22.3 16 19.3C16.9 22.3 19.7 24.4 21.8 23.4C24.2 22.2 23.7 19 20.5 18.2C24.6 17 26 13.7 24.5 11.8C22.5 9.2 18.2 10.6 16 14.5Z" fill="#FB9129"/>
                    <path d="M16 14.5C17.6 11.6 20.6 10.2 22.8 11.2C20.5 13 18.1 15.3 16 18.1C13.9 15.3 11.5 13 9.2 11.2C11.4 10.2 14.4 11.6 16 14.5Z" fill="#F5A623"/>
                  </svg>
                </span>
                <span><strong>Flutterwave</strong></span>
              </label>
              <label class="pay-opt" *ngIf="form.fulfillmentType === 'ClickAndCollect' && bootstrap?.paymentMethods?.payAtCounter !== false" [class.selected]="form.paymentProvider === 'CashAtCounter'">
                <input type="radio" name="payProv" value="CashAtCounter" [(ngModel)]="form.paymentProvider" />
                <span class="brand-logo-wrap">
                  <span class="brand-icon-pill pay-counter">
                    <span class="material-symbols-outlined">point_of_sale</span>
                  </span>
                </span>
                <span><strong>Pay at Counter</strong>&nbsp;<span class="muted">(Cash or Card Machine on pickup)</span></span>
              </label>
              <label class="pay-opt" *ngIf="form.fulfillmentType !== 'ClickAndCollect' && bootstrap?.paymentMethods?.cashOnDelivery" [class.selected]="form.paymentProvider === 'CashOnDelivery'">
                <input type="radio" name="payProv" value="CashOnDelivery" [(ngModel)]="form.paymentProvider" />
                <span class="brand-logo-wrap">
                  <span class="brand-icon-pill pay-cash">
                    <span class="material-symbols-outlined">payments</span>
                  </span>
                </span>
                <span><strong>Cash on Delivery</strong>&nbsp;<span class="muted">(Pay in cash when your order is delivered)</span></span>
              </label>
              <label class="pay-opt" *ngIf="bootstrap?.paymentMethods?.bankTransfer?.enabled" [class.selected]="form.paymentProvider === 'BankTransfer'">
                <input type="radio" name="payProv" value="BankTransfer" [(ngModel)]="form.paymentProvider" />
                <span class="brand-logo-wrap">
                  <span class="brand-icon-pill pay-bank">
                    <span class="material-symbols-outlined">account_balance</span>
                  </span>
                </span>
                <span><strong>Bank Transfer</strong></span>
              </label>
            </div>
            <div class="bank-box" *ngIf="form.paymentProvider === 'BankTransfer' && bootstrap?.paymentMethods?.bankTransfer?.instructions">
              {{ bootstrap.paymentMethods.bankTransfer.instructions }}
            </div>
          </div>

          <button type="submit" class="btn-submit" [disabled]="isSubmitting || cartItems.length === 0 || (form.fulfillmentType !== 'ClickAndCollect' && !quoteEligible)">
            {{ isSubmitting ? 'Placing Order...' : ('Place Order • ' + currencySymbol + (grandTotal | number:'1.2-2')) }}
          </button>
        </form>

        <!-- Summary Sidebar -->
        <aside class="summary-card">
          <h3>Order Summary</h3>
          <div *ngIf="cartItems.length === 0" class="muted">Your cart is currently empty.</div>
          <div class="sum-line" *ngFor="let item of cartItems">
            <span>{{ item.quantity }}x {{ item.title }}</span>
            <strong>{{ currencySymbol }}{{ (item.price * item.quantity) | number:'1.2-2' }}</strong>
          </div>
          <hr />

          <!-- Coupon Code Input & Live Validation -->
          <div class="coupon-box">
            <label class="coupon-label">Have a coupon code?</label>
            <div class="coupon-input-row" *ngIf="!appliedCoupon">
              <input
                type="text"
                [(ngModel)]="couponInput"
                (keyup.enter)="applyCoupon()"
                placeholder="Enter code (e.g. SAVE10)"
                class="coupon-input"
              />
              <button
                type="button"
                class="btn-apply-coupon"
                [disabled]="isValidatingCoupon || !couponInput.trim() || cartItems.length === 0"
                (click)="applyCoupon()"
              >
                {{ isValidatingCoupon ? '...' : 'Apply' }}
              </button>
            </div>
            <div class="coupon-applied-pill" *ngIf="appliedCoupon">
              <div>
                <strong>{{ appliedCoupon.code }}</strong>
                <small>{{ appliedCoupon.message }}</small>
              </div>
              <button type="button" class="btn-remove-coupon" (click)="removeCoupon()" title="Remove coupon">Remove</button>
            </div>
            <div class="coupon-err" *ngIf="couponError">{{ couponError }}</div>
          </div>

          <div class="sum-line"><span>Subtotal</span><span>{{ currencySymbol }}{{ subtotal | number:'1.2-2' }}</span></div>
          <div class="sum-line" *ngIf="form.fulfillmentType !== 'ClickAndCollect'"><span>Delivery</span><span>{{ deliveryFee > 0 ? (currencySymbol + (deliveryFee | number:'1.2-2')) : (hasCheckedQuote && quoteEligible ? 'Free' : 'Enter postcode') }}</span></div>
          <div class="sum-line muted" *ngIf="bootstrap?.tax?.taxEnabled && estimatedTax > 0">
            <span>{{ bootstrap.tax.taxLabel || 'Tax' }} ({{ bootstrap.tax.defaultTaxRatePercent }}%{{ bootstrap.tax.pricesIncludeTax ? ' incl.' : '' }})</span>
            <span>{{ currencySymbol }}{{ estimatedTax | number:'1.2-2' }}</span>
          </div>
          <div class="sum-line discount-line" *ngIf="appliedCoupon && couponDiscount > 0">
            <span>Coupon ({{ appliedCoupon.code }})</span>
            <strong>-{{ currencySymbol }}{{ couponDiscount | number:'1.2-2' }}</strong>
          </div>
          <div class="sum-line total"><span>Total</span><strong>{{ currencySymbol }}{{ grandTotal | number:'1.2-2' }}</strong></div>
        </aside>
      </div>

      <!-- Inline Stripe Embedded Checkout Modal (Mobile & Desktop Responsive) -->
      <div class="pay-modal-backdrop" *ngIf="showStripeEmbeddedModal">
        <div class="pay-modal-card">
          <div class="pay-modal-head">
            <div>
              <strong>Complete Payment</strong>
              <div class="pay-modal-sub">Order {{ pendingOnlineOrder?.orderNumber }} &bull; {{ currencySymbol }}{{ (pendingOnlineOrder?.totalAmount || grandTotal) | number:'1.2-2' }}</div>
            </div>
            <button type="button" class="pay-modal-close" (click)="closeStripeEmbeddedModal()" title="Cancel & close">&times;</button>
          </div>
          <div id="stripe-embedded-container" class="stripe-embed-box"></div>
          <div class="pay-modal-foot">
            <button type="button" class="btn-outline" (click)="fallbackToStripeHostedRedirect()" [disabled]="isRedirectingFallback">
              {{ isRedirectingFallback ? 'Opening secure page...' : 'Having trouble? Open Stripe Hosted Page' }}
            </button>
          </div>
        </div>
      </div>

      <!-- Verifying Payment Overlay -->
      <div class="pay-modal-backdrop" *ngIf="isVerifyingPayment">
        <div class="pay-modal-card" style="max-width: 420px; text-align: center; padding: 32px 24px;">
          <span class="material-symbols-outlined" style="font-size: 40px; color: #0050e5; margin-bottom: 10px;">verified_user</span>
          <h3 style="margin: 0 0 6px;">Confirming Your Payment...</h3>
          <p class="muted" style="margin: 0;">Please wait while we verify your transaction with the payment provider.</p>
        </div>
      </div>
    </div>
    <div *ngIf="checkoutSuffixHtml" [innerHTML]="checkoutSuffixHtml" (click)="onHydratedClick($event)"></div>
  `,
  styles: [`
    .checkout-shell { width: 100%; padding: 24px; box-sizing: border-box; background: var(--oz-store-bg, #f8fafc); color: var(--oz-store-text, #0f172a); }
    .checkout-shell.in-custom-shell { max-width: 1080px; margin: 0 auto; padding: 0 20px 24px; background: transparent; }
    :host ::ng-deep .oz-schk { padding-bottom: 12px !important; }
    :host ::ng-deep .oz-schk-surface,
    :host ::ng-deep .oz-schk-tracker:empty { display: none !important; }
    .page-title { font-size: 24px; font-weight: 800; color: var(--oz-store-text, #0f172a); margin-bottom: 20px; }
    .checkout-grid { display: grid; grid-template-columns: 2fr 1fr; gap: 22px; align-items: start; }
    @media (max-width: 900px) { .checkout-grid { grid-template-columns: 1fr; } }
    .left-col { display: flex; flex-direction: column; gap: 16px; }
    .box-card, .summary-card, .success-card { background: var(--oz-store-surface, #fff); border: 1px solid var(--oz-store-border, #e2e8f0); border-radius: 14px; padding: 20px; }
    .box-card h3, .summary-card h3 { margin: 0 0 14px; font-size: 15px; display: flex; align-items: center; gap: 8px; color: #0f172a; }
    .box-card h3 .material-symbols-outlined { color: #0050e5; }
    .fulfill-tabs { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; margin-bottom: 14px; }
    .f-tab { text-align: left; border: 2px solid #e2e8f0; border-radius: 10px; padding: 12px; background: #f8fafc; color: #0f172a; cursor: pointer; display: flex; flex-direction: column; gap: 3px; }
    .f-tab strong { color: #0f172a; }
    .f-tab.active { border-color: #0050e5; background: rgba(0,80,229,0.05); color: #0f172a; }
    .f-tab .material-symbols-outlined { color: #0050e5; }
    .f-tab small { color: #64748b; }
    .pickup-info { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 10px 12px; font-size: 13px; }
    .row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    @media (max-width: 600px) { .row-2 { grid-template-columns: 1fr; } }
    .field { display: flex; flex-direction: column; gap: 5px; margin-bottom: 10px; }
    .field label { font-size: 12.5px; font-weight: 600; color: #334155; }
    .field input { padding: 9px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; }
    .quote-row { display: flex; gap: 8px; flex-wrap: wrap; }
    .quote-row input { flex: 1; min-width: 140px; }
    .quote-banner { padding: 9px 12px; border-radius: 8px; font-size: 12.5px; font-weight: 600; background: #dcfce7; color: #166534; }
    .quote-banner.err { background: #fee2e2; color: #dc2626; }
    .saved-addr-picker { margin-bottom: 14px; padding: 12px; border-radius: 10px; background: #f8fafc; border: 1px solid #e2e8f0; }
    .saved-addr-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .saved-addr-head label { font-size: 12.5px; font-weight: 700; color: #334155; }
    .manage-addr-link { font-size: 12px; font-weight: 600; color: #0050e5; text-decoration: none; }
    .manage-addr-link:hover { text-decoration: underline; }
    .saved-addr-chips { display: flex; gap: 8px; flex-wrap: wrap; }
    .saved-addr-chip { text-align: left; padding: 8px 12px; border-radius: 9px; border: 1.5px solid #cbd5e1; background: #fff; color: #0f172a; cursor: pointer; display: flex; flex-direction: column; gap: 2px; min-width: 140px; }
    .saved-addr-chip.active { border-color: #0050e5; background: #eff6ff; color: #0f172a; }
    .saved-addr-chip strong { font-size: 12.5px; color: #0f172a; }
    .saved-addr-chip small { font-size: 11px; color: #64748b; }
    .def-dot { color: #0050e5; font-weight: 700; }
    .saved-addr-empty { font-size: 12.5px; color: #64748b; background: #fff; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 10px 12px; }
    .save-addr-box { margin: 8px 0 12px; padding: 10px 12px; border-radius: 8px; background: #f8fafc; border: 1px solid #e2e8f0; display: flex; flex-direction: column; gap: 8px; }
    .save-addr-check { display: flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 600; color: #334155; cursor: pointer; }
    .save-addr-row { display: flex; gap: 8px; flex-wrap: wrap; }
    .save-addr-row input { flex: 1; min-width: 180px; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; }
    .pwd-input-wrap { position: relative; display: flex; align-items: center; }
    .pwd-input-wrap input { width: 100%; padding-right: 40px; }
    .pwd-eye-btn { position: absolute; right: 8px; background: transparent; border: none; color: #64748b; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; padding: 4px; }
    .pwd-eye-btn:hover { color: #0f172a; }
    .pwd-eye-btn .material-symbols-outlined { font-size: 19px; }
    .contact-card-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 12px; }
    .contact-card-head h3 { margin: 0; }
    .signed-in-pill { display: inline-flex; align-items: center; gap: 10px; padding: 5px 10px; border-radius: 999px; background: #eff6ff; border: 1px solid #bfdbfe; font-size: 12px; color: #1e40af; }
    .btn-link-sm { background: transparent; border: none; color: #0050e5; font-size: 12px; font-weight: 700; cursor: pointer; padding: 0; text-decoration: underline; }
    .contact-auth-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 14px; padding: 4px; background: #f1f5f9; border-radius: 10px; }
    .contact-auth-tab { border: none; background: transparent; padding: 8px 12px; border-radius: 8px; font-size: 13px; font-weight: 600; color: #475569; cursor: pointer; transition: all 0.15s; }
    .contact-auth-tab.active { background: #ffffff; color: #0050e5; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08); }
    .checkout-login-box { display: flex; flex-direction: column; gap: 8px; }
    .checkout-login-actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
    .btn-login-inline { background: #0050e5; color: #fff; border: none; border-radius: 8px; padding: 9px 16px; font-size: 13px; font-weight: 700; cursor: pointer; }
    .btn-login-inline:disabled { opacity: 0.6; cursor: not-allowed; }
    .pay-options { display: flex; flex-direction: column; gap: 10px; }
    .pay-opt { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border: 1.5px solid #e2e8f0; border-radius: 10px; font-size: 13px; cursor: pointer; transition: border-color 0.15s, background 0.15s; }
    .pay-opt.selected { border-color: #0050e5; background: rgba(0, 80, 229, 0.05); }
    .brand-logo-wrap { display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; width: 30px; height: 30px; }
    .brand-icon-pill { width: 30px; height: 30px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; }
    .brand-icon-pill .material-symbols-outlined { font-size: 18px; }
    .brand-icon-pill.courier-store { background: #eff6ff; color: #0050e5; border: 1px solid #bfdbfe; }
    .brand-icon-pill.pay-counter { background: #ecfdf5; color: #059669; border: 1px solid #a7f3d0; }
    .brand-icon-pill.pay-cash { background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; }
    .brand-icon-pill.pay-bank { background: #f1f5f9; color: #0f172a; border: 1px solid #cbd5e1; }
    .bank-box { margin-top: 10px; padding: 10px 12px; background: #f8fafc; border-radius: 8px; font-size: 12.5px; white-space: pre-wrap; }
    .btn-submit { background: #0050e5; color: #fff; border: none; border-radius: 10px; padding: 14px; font-size: 15px; font-weight: 700; cursor: pointer; }
    .btn-submit:disabled { opacity: 0.5; cursor: not-allowed; }
    .sum-line { display: flex; justify-content: space-between; padding: 6px 0; font-size: 13.5px; }
    .sum-line.discount-line { color: #059669; font-weight: 600; }
    .sum-line.total { font-size: 17px; border-top: 1px solid #e2e8f0; padding-top: 10px; margin-top: 6px; }
    .coupon-box { margin: 10px 0 12px; padding: 10px 12px; border-radius: 10px; background: #f8fafc; border: 1px solid #e2e8f0; }
    .coupon-label { display: block; font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 6px; }
    .coupon-input-row { display: flex; gap: 6px; }
    .coupon-input { flex: 1; min-width: 0; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 13px; font-family: monospace; text-transform: uppercase; font-weight: 700; }
    .btn-apply-coupon { padding: 0 14px; border: none; border-radius: 8px; background: #0050e5; color: #ffffff; font-size: 12.5px; font-weight: 700; cursor: pointer; }
    .btn-apply-coupon:disabled { opacity: 0.5; cursor: not-allowed; }
    .coupon-applied-pill { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 10px; border-radius: 8px; background: #ecfdf5; border: 1px solid #bbf7d0; color: #047857; font-size: 12px; }
    .coupon-applied-pill strong { display: block; font-family: monospace; font-size: 13px; }
    .coupon-applied-pill small { display: block; font-size: 11.5px; color: #065f46; }
    .btn-remove-coupon { border: none; background: transparent; color: #dc2626; font-size: 12px; font-weight: 700; cursor: pointer; }
    .coupon-err { margin-top: 6px; font-size: 12px; color: #dc2626; font-weight: 600; }
    .muted { color: #64748b; font-size: 13px; }
    .success-card { max-width: 560px; margin: 0 auto; text-align: center; }
    .ok-icon { font-size: 52px; color: #16a34a; }
    .pickup-banner { display: inline-block; background: #0050e5; color: #fff; border-radius: 12px; padding: 10px 24px; margin: 12px 0; }
    .pickup-banner span { display: block; font-size: 10px; font-weight: 700; opacity: 0.85; }
    .pickup-banner strong { font-size: 26px; }
    .success-btns { display: flex; justify-content: center; gap: 10px; margin-top: 18px; }
    .btn-blue { background: #0050e5; color: #fff; padding: 10px 18px; border-radius: 8px; text-decoration: none; font-weight: 700; font-size: 13px; }
    .btn-outline { background: #fff; color: #0f172a; border: 1px solid #cbd5e1; padding: 9px 14px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 13px; cursor: pointer; }
    .pay-modal-backdrop { position: fixed; inset: 0; background: rgba(15, 23, 42, 0.68); z-index: 9999; display: flex; align-items: center; justify-content: center; padding: 14px; }
    .pay-modal-card { background: #fff; border-radius: 16px; width: 100%; max-width: 560px; max-height: 92dvh; overflow-y: auto; padding: 18px; box-shadow: 0 24px 60px rgba(15, 23, 42, 0.28); box-sizing: border-box; }
    .pay-modal-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-bottom: 12px; border-bottom: 1px solid #e2e8f0; margin-bottom: 14px; }
    .pay-modal-sub { font-size: 12px; color: #64748b; margin-top: 2px; }
    .pay-modal-close { border: 1px solid #e2e8f0; background: #f8fafc; width: 32px; height: 32px; border-radius: 8px; font-size: 20px; line-height: 1; cursor: pointer; color: #334155; flex-shrink: 0; }
    .stripe-embed-box { min-height: 320px; }
    .pay-modal-foot { margin-top: 12px; padding-top: 12px; border-top: 1px solid #e2e8f0; text-align: center; }
    @media (max-width: 600px) {
      .checkout-shell { padding: 12px; }
      .checkout-shell.in-custom-shell { padding: 0 10px 18px; }
      .page-title { font-size: 20px; margin-bottom: 14px; }
      .box-card, .summary-card, .success-card { padding: 14px; border-radius: 12px; }
      .fulfill-tabs { grid-template-columns: 1fr; }
      .pay-modal-backdrop { padding: 8px; }
      .pay-modal-card { padding: 14px; border-radius: 12px; max-height: 94dvh; }
      .success-btns { flex-wrap: wrap; }
    }
  `]
})
export class StoreCheckoutComponent implements OnInit, OnDestroy {
  cartItems: CartItem[] = [];
  bootstrap: any = null;
  currencySymbol = '';
  isLandingMode = false;

  // Active DB Template Hydration State (store_checkout)
  activeCheckoutTemplate: any = null;
  checkoutPrefixHtml: SafeHtml | null = null;
  checkoutSuffixHtml: SafeHtml | null = null;
  private readonly styleElementId = 'oz-store-checkout-tpl-css';
  deliveryFee = 0;
  quoteEligible = true;
  hasCheckedQuote = false;
  quoteMessage = '';
  estimatedMinutes = 0;
  deliveryOptions: any[] = [];
  detectingGps = false;
  isSubmitting = false;
  completedOrder: any = null;
  couponInput = '';
  isValidatingCoupon = false;
  appliedCoupon: { code: string; title: string; couponScope: string; discountAmount: number; message: string } | null = null;
  couponError = '';
  savedAddresses: any[] = [];
  selectedAddressId = '';
  loggedInProfile: any = null;
  savingAddress = false;
  showCheckoutPassword = false;
  contactAuthTab: 'register' | 'login' = 'register';
  showLoginPassword = false;
  loggingInCheckout = false;
  loginForm = { email: '', password: '' };
  showStripeEmbeddedModal = false;
  isVerifyingPayment = false;
  isRedirectingFallback = false;
  pendingOnlineOrder: any = null;
  private stripeEmbeddedInstance: any = null;

  form: any = {
    fulfillmentType: 'ClickAndCollect',
    customerName: '',
    customerEmail: '',
    customerPhone: '',
    customerOrderNotes: '',
    accountPassword: '',
    saveDeliveryAddress: false,
    deliveryAddressTitle: '',
    shippingAddressLine1: '',
    shippingCity: '',
    shippingPostalCode: '',
    customerLatitude: null,
    customerLongitude: null,
    paymentProvider: 'CashAtCounter',
    selectedCourierProvider: ''
  };

  constructor(
    private cartService: CartService,
    private api: ApiService,
    private toast: ToastService,
    private presence: StorePresenceService,
    private router: Router,
    private sanitizer: DomSanitizer,
    private contentHydrator: ContentHydrationService
  ) {}

  ngOnInit(): void {
    this.presence.trackPage('Checkout');
    this.cartService.items$.subscribe((items: CartItem[]) => { this.cartItems = items; });
    this.handleGatewayReturnParams();
    this.api.get<any>('StorePublicApi/bootstrap').subscribe({
      next: (res) => {
        const body = res?.value ?? res;
        if (body?.isSuccess && body.data) {
          this.bootstrap = body.data;
          this.currencySymbol = body.data.currencySymbol || '';
          this.isLandingMode = body.data.storeOperatingMode === 'landing';
          const f = body.data.fulfillment;
          if (f && f.enableClickAndCollect === false && (f.enableInHouseDelivery || f.enableThirdPartyDelivery)) {
            this.form.fulfillmentType = 'LocalDelivery';
          }
          this.selectDefaultPaymentProvider();
          if (this.activeCheckoutTemplate) this.rebuildHydratedCheckout();
        }
      }
    });
    this.prefillLoggedInCustomer();
    this.api.get<any>('WebsiteContentApi/theme/active-templates').subscribe({
      next: (res) => {
        const list: any[] = res?.data || [];
        const tpl = list.find(t => (t.categoryKey || '').toLowerCase() === 'store_checkout' && t.htmlTemplate);
        if (tpl) {
          this.activeCheckoutTemplate = tpl;
          this.injectTemplateCss(tpl.cssStyles || '');
          this.rebuildHydratedCheckout();
        }
      },
      error: () => { /* gracefully stay on built-in checkout */ }
    });
  }

  ngOnDestroy(): void {
    this.destroyStripeEmbedded();
    const el = document.getElementById(this.styleElementId);
    if (el) el.remove();
  }

  private prefillLoggedInCustomer(): void {
    const token = localStorage.getItem('token') || localStorage.getItem('access_token') || localStorage.getItem('oz_token');
    if (!token || token.length <= 10) return;

    this.api.get<any>('StorePublicApi/my-profile').subscribe({
      next: (res) => {
        const d = res?.data;
        if (!d) return;
        this.loggedInProfile = d;
        const fullName = (d.fullName || `${d.firstName || ''} ${d.lastName || ''}`.trim()).trim();
        if (!this.form.customerName && fullName) {
          this.form.customerName = fullName;
        }
        if (!this.form.customerEmail && d.email) {
          this.form.customerEmail = d.email;
        }
        if (!this.form.customerPhone && d.phoneNumber) {
          this.form.customerPhone = d.phoneNumber;
        }
        this.savedAddresses = Array.isArray(d.savedAddresses) ? d.savedAddresses : [];
        if (this.savedAddresses.length > 0 && !this.form.shippingAddressLine1) {
          const def = this.savedAddresses.find((a: any) => a.isDefault) || this.savedAddresses[0];
          this.selectSavedAddress(def, false);
        }
      },
      error: () => { /* guest or expired session — leave editable */ }
    });
  }

  signInAtCheckout(): void {
    const email = (this.loginForm.email || '').trim();
    const password = this.loginForm.password || '';
    if (!email || !password) {
      this.toast.error('Please enter your email address and password.');
      return;
    }
    this.loggingInCheckout = true;
    this.api.post<any>('auth/login', { email, password }).subscribe({
      next: (res) => {
        this.loggingInCheckout = false;
        const data = res?.data;
        if (!res?.isSuccess || !data) {
          this.toast.error(res?.message || 'Sign in failed.');
          return;
        }
        if (data.requiresTwoFactor) {
          this.toast.info('Two-factor verification is enabled on this account. Please sign in from the main Login button.');
          return;
        }
        const token = data.token || data.accessToken;
        if (!token) {
          this.toast.error('Unable to obtain session token.');
          return;
        }
        localStorage.setItem('access_token', token);
        if (data.userId) localStorage.setItem('user_id', data.userId);
        if (data.tenantKey) localStorage.setItem('tenant_key', data.tenantKey);
        if (data.fullName) localStorage.setItem('user_name', data.fullName);
        if (data.email) localStorage.setItem('user_email', data.email);
        if (Array.isArray(data.roles)) localStorage.setItem('user_roles', JSON.stringify(data.roles));
        this.loginForm.password = '';
        this.form.accountPassword = '';
        this.prefillLoggedInCustomer();
        this.toast.success('Signed in! Loading your saved details & addresses.');
      },
      error: (err) => {
        this.loggingInCheckout = false;
        this.toast.error(err?.error?.message || 'Invalid email or password.');
      }
    });
  }

  signOutAtCheckout(): void {
    localStorage.removeItem('access_token');
    localStorage.removeItem('token');
    localStorage.removeItem('oz_token');
    localStorage.removeItem('user_id');
    localStorage.removeItem('user_name');
    localStorage.removeItem('user_email');
    localStorage.removeItem('user_roles');
    this.loggedInProfile = null;
    this.savedAddresses = [];
    this.selectedAddressId = '';
    this.contactAuthTab = 'register';
    this.toast.info('Signed out. You can continue as a guest or sign in with another account.');
  }

  selectSavedAddress(addr: any, triggerQuote = true): void {
    if (!addr) return;
    this.selectedAddressId = addr.id;
    this.form.shippingAddressLine1 = [addr.addressLine1, addr.addressLine2].filter(Boolean).join(', ');
    this.form.shippingCity = addr.city || '';
    this.form.shippingPostalCode = addr.postalCode || '';
    if (addr.recipientName) {
      this.form.customerName = addr.recipientName;
    } else if (this.loggedInProfile) {
      this.form.customerName = (this.loggedInProfile.fullName || `${this.loggedInProfile.firstName || ''} ${this.loggedInProfile.lastName || ''}`.trim()).trim();
    }
    if (addr.recipientPhone) {
      this.form.customerPhone = addr.recipientPhone;
    } else if (this.loggedInProfile?.phoneNumber) {
      this.form.customerPhone = this.loggedInProfile.phoneNumber;
    }
    if (addr.deliveryInstructions) {
      this.form.customerOrderNotes = addr.deliveryInstructions;
    }
    if (triggerQuote && this.form.fulfillmentType !== 'ClickAndCollect') {
      this.checkDeliveryQuote();
    }
  }

  useCustomAddress(): void {
    this.selectedAddressId = 'custom';
    this.form.shippingAddressLine1 = '';
    this.form.shippingCity = '';
    this.form.shippingPostalCode = '';
    this.form.deliveryAddressTitle = '';
    if (this.loggedInProfile) {
      this.form.customerName = (this.loggedInProfile.fullName || `${this.loggedInProfile.firstName || ''} ${this.loggedInProfile.lastName || ''}`.trim()).trim();
      this.form.customerPhone = this.loggedInProfile.phoneNumber || '';
    }
  }

  saveNewAddressNow(): void {
    if (!this.loggedInProfile) return;
    const line1 = (this.form.shippingAddressLine1 || '').trim();
    const city = (this.form.shippingCity || '').trim();
    const postalCode = (this.form.shippingPostalCode || '').trim();
    const title = (this.form.deliveryAddressTitle || '').trim() || (this.savedAddresses.length === 0 ? 'Home' : 'Other Address');
    if (!line1 || !city || !postalCode) {
      this.toast.error('Please enter Postal Code, City, and Street Address before saving.');
      return;
    }
    this.savingAddress = true;
    this.api.post<any>('StorePublicApi/my-addresses', {
      title,
      recipientName: (this.form.customerName || '').trim(),
      recipientPhone: (this.form.customerPhone || '').trim(),
      addressLine1: line1,
      city,
      postalCode,
      deliveryInstructions: (this.form.customerOrderNotes || '').trim(),
      isDefault: this.savedAddresses.length === 0
    }).subscribe({
      next: (res) => {
        this.savingAddress = false;
        if (res?.isSuccess && Array.isArray(res.data)) {
          this.savedAddresses = res.data;
          const newest = this.savedAddresses[this.savedAddresses.length - 1];
          if (newest) {
            this.selectedAddressId = newest.id;
            this.form.saveDeliveryAddress = false;
            this.form.deliveryAddressTitle = '';
          }
          this.toast.success('Delivery address saved to your address book.');
        }
      },
      error: (err) => {
        this.savingAddress = false;
        this.toast.error(err?.error?.message || 'Unable to save delivery address.');
      }
    });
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

  private rebuildHydratedCheckout(): void {
    if (!this.activeCheckoutTemplate?.htmlTemplate) {
      this.checkoutPrefixHtml = null;
      this.checkoutSuffixHtml = null;
      return;
    }

    const html = this.contentHydrator.hydrate(
      this.activeCheckoutTemplate.htmlTemplate,
      {
        companyName: localStorage.getItem('tenant_name') || 'Store',
        store: { isDefaultLanding: this.isLandingMode }
      } as any,
      'store_checkout'
    );

    const slotMarker = '<div class="oz-slot-checkout" data-oz-slot="store-checkout"></div>';
    const idx = html.indexOf(slotMarker);
    if (idx >= 0) {
      this.checkoutPrefixHtml = this.sanitizer.bypassSecurityTrustHtml(html.slice(0, idx));
      this.checkoutSuffixHtml = this.sanitizer.bypassSecurityTrustHtml(html.slice(idx + slotMarker.length));
    } else {
      this.checkoutPrefixHtml = this.sanitizer.bypassSecurityTrustHtml(html);
      this.checkoutSuffixHtml = null;
    }
  }

  onHydratedClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    const link = target?.closest('a[href]') as HTMLAnchorElement | null;
    if (link) {
      const href = link.getAttribute('href') || '';
      if (href.startsWith('/')) {
        event.preventDefault();
        this.router.navigateByUrl(href);
      }
    }
  }

  get hasThirdPartyOptions(): boolean {
    return !!this.bootstrap?.fulfillment?.enableThirdPartyDelivery
      && this.deliveryOptions.some(o => o?.provider && o.provider !== 'InHouse');
  }

  get subtotal(): number {
    return this.cartItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
  }

  get estimatedTax(): number {
    if (!this.bootstrap?.tax?.taxEnabled || !this.bootstrap.tax.defaultTaxRatePercent) return 0;
    const rate = Number(this.bootstrap.tax.defaultTaxRatePercent) / 100;
    return this.bootstrap.tax.pricesIncludeTax
      ? this.subtotal - (this.subtotal / (1 + rate))
      : this.subtotal * rate;
  }

  get couponDiscount(): number {
    return this.appliedCoupon ? Number(this.appliedCoupon.discountAmount) || 0 : 0;
  }

  get grandTotal(): number {
    const fee = this.form.fulfillmentType === 'ClickAndCollect' ? 0 : this.deliveryFee;
    const addTax = this.bootstrap?.tax?.taxEnabled && !this.bootstrap.tax.pricesIncludeTax ? this.estimatedTax : 0;
    return Math.max(0, this.subtotal + fee + addTax - this.couponDiscount);
  }

  private selectDefaultPaymentProvider(): void {
    const pm = this.bootstrap?.paymentMethods;
    if (!pm) return;
    if (pm.stripe?.enabled) this.form.paymentProvider = 'Stripe';
    else if (pm.paystack?.enabled) this.form.paymentProvider = 'Paystack';
    else if (pm.paypal?.enabled) this.form.paymentProvider = 'PayPal';
    else if (pm.flutterwave?.enabled) this.form.paymentProvider = 'Flutterwave';
    else if (this.form.fulfillmentType === 'ClickAndCollect' && pm.payAtCounter !== false) this.form.paymentProvider = 'CashAtCounter';
    else if (this.form.fulfillmentType !== 'ClickAndCollect' && pm.cashOnDelivery) this.form.paymentProvider = 'CashOnDelivery';
    else if (pm.bankTransfer?.enabled) this.form.paymentProvider = 'BankTransfer';
    else this.form.paymentProvider = this.form.fulfillmentType === 'ClickAndCollect' ? 'CashAtCounter' : 'CashOnDelivery';
  }

  setFulfillment(mode: 'ClickAndCollect' | 'LocalDelivery'): void {
    this.form.fulfillmentType = mode;
    if (mode === 'ClickAndCollect' && this.form.paymentProvider === 'CashOnDelivery') {
      this.selectDefaultPaymentProvider();
    } else if (mode !== 'ClickAndCollect' && this.form.paymentProvider === 'CashAtCounter') {
      this.selectDefaultPaymentProvider();
    }
    if (mode === 'ClickAndCollect') {
      this.deliveryFee = 0;
      this.quoteEligible = true;
      this.hasCheckedQuote = false;
      this.quoteMessage = '';
      if (this.appliedCoupon) this.revalidateAppliedCoupon();
    } else if (this.form.shippingPostalCode) {
      this.checkDeliveryQuote();
    } else if (this.appliedCoupon) {
      this.revalidateAppliedCoupon();
    }
  }

  applyCoupon(): void {
    const code = this.couponInput.trim().toUpperCase();
    if (!code) return;
    this.couponError = '';
    this.isValidatingCoupon = true;
    const fee = this.form.fulfillmentType === 'ClickAndCollect' ? 0 : this.deliveryFee;
    const addTax = this.bootstrap?.tax?.taxEnabled && !this.bootstrap.tax.pricesIncludeTax ? this.estimatedTax : 0;

    this.api.post<any>('StorePublicApi/validate-coupon', {
      couponCode: code,
      subtotal: this.subtotal,
      deliveryFee: fee,
      taxAmount: addTax,
      fulfillmentType: this.form.fulfillmentType,
      customerEmail: this.form.customerEmail || null
    }).subscribe({
      next: (res) => {
        this.isValidatingCoupon = false;
        if (res?.isSuccess && res.data) {
          this.appliedCoupon = {
            code: res.data.code,
            title: res.data.title,
            couponScope: res.data.couponScope,
            discountAmount: Number(res.data.discountAmount) || 0,
            message: res.data.message || `Coupon ${res.data.code} applied.`
          };
          this.couponError = '';
          this.toast.success(this.appliedCoupon.message);
        }
      },
      error: (err) => {
        this.isValidatingCoupon = false;
        this.appliedCoupon = null;
        this.couponError = err?.error?.message || 'Invalid or expired coupon code.';
      }
    });
  }

  private revalidateAppliedCoupon(): void {
    if (!this.appliedCoupon) return;
    this.couponInput = this.appliedCoupon.code;
    this.applyCoupon();
  }

  removeCoupon(): void {
    this.appliedCoupon = null;
    this.couponInput = '';
    this.couponError = '';
  }

  useMyGpsLocation(): void {
    if (!navigator.geolocation) {
      this.toast.error('Geolocation is not supported by your browser.');
      return;
    }
    this.detectingGps = true;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        this.detectingGps = false;
        this.form.customerLatitude = Number(pos.coords.latitude.toFixed(6));
        this.form.customerLongitude = Number(pos.coords.longitude.toFixed(6));
        this.checkDeliveryQuote();
      },
      () => {
        this.detectingGps = false;
        this.toast.error('Unable to read your GPS location. Enter your postal code or address instead.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  checkDeliveryQuote(): void {
    if (!this.form.shippingPostalCode && !this.form.shippingAddressLine1 && !this.form.customerLatitude) return;
    this.api.post<any>('StorePublicApi/delivery-quote', {
      addressLine1: this.form.shippingAddressLine1,
      city: this.form.shippingCity,
      postalCode: this.form.shippingPostalCode,
      customerLatitude: this.form.customerLatitude,
      customerLongitude: this.form.customerLongitude,
      subtotal: this.subtotal
    }).subscribe({
      next: (res) => {
        if (res?.isSuccess && res.data) {
          this.hasCheckedQuote = true;
          this.quoteEligible = !!res.data.eligible;
          this.deliveryOptions = Array.isArray(res.data.deliveryOptions) ? res.data.deliveryOptions : [];
          if (this.deliveryOptions.length > 0) {
            const matched = this.deliveryOptions.find(o => o.provider === this.form.selectedCourierProvider) || this.deliveryOptions[0];
            this.selectCourierOption(matched);
          } else {
            this.deliveryFee = Number(res.data.fee) || 0;
            this.estimatedMinutes = Number(res.data.estimatedMinutes) || 0;
            this.quoteMessage = res.data.message || '';
            if (this.appliedCoupon) this.revalidateAppliedCoupon();
          }
        }
      }
    });
  }

  selectCourierOption(opt: any): void {
    if (!opt) return;
    this.form.selectedCourierProvider = opt.provider;
    this.deliveryFee = Number(opt.fee) || 0;
    this.estimatedMinutes = Number(opt.estimatedMinutes) || 0;
    this.quoteMessage = opt.isFree
      ? `Free delivery via ${opt.displayName}!`
      : `${opt.displayName} — ${this.currencySymbol}${this.deliveryFee.toFixed(2)} (~${this.estimatedMinutes} mins).`;
    if (this.appliedCoupon) this.revalidateAppliedCoupon();
  }

  onPlaceOrder(): void {
    if (this.cartItems.length === 0) return;
    this.isSubmitting = true;
    const baseCheckoutUrl = typeof window !== 'undefined' ? `${window.location.origin}/store/checkout` : '';
    this.api.post<any>('StorePublicApi/checkout', {
      ...this.form,
      sessionId: this.presence.getSessionId(),
      couponCode: this.appliedCoupon?.code || null,
      callbackUrl: baseCheckoutUrl,
      cancelUrl: baseCheckoutUrl ? `${baseCheckoutUrl}?cancelled=1` : '',
      preferInline: true,
      items: this.cartItems.map(i => ({ productId: i.productId, quantity: i.quantity }))
    }).subscribe({
      next: (res) => {
        this.isSubmitting = false;
        if (res?.isSuccess && res.data) {
          if (res.data.requiresOnlinePayment && res.data.payment) {
            this.pendingOnlineOrder = res.data;
            this.launchInlineOrRedirectGateway(res.data, res.data.payment);
            return;
          }
          this.completedOrder = res.data;
          this.cartService.clearCart();
          this.toast.success('Order placed successfully.');
        }
      },
      error: (err) => {
        this.isSubmitting = false;
        this.toast.error(err?.error?.message || 'Unable to place order.');
      }
    });
  }

  private handleGatewayReturnParams(): void {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('cancelled') === '1') {
      this.toast.info('Payment was cancelled. You can try again anytime.');
      this.router.navigate([], { replaceUrl: true, queryParams: {} });
      return;
    }

    const isVerify = params.get('verify') === '1';
    const provider = params.get('provider') || '';
    const orderId = params.get('orderId') || undefined;
    const reference = params.get('reference') || params.get('trxref') || params.get('tx_ref') || '';
    const sessionId = params.get('session_id') || undefined;
    const transactionId = params.get('transaction_id') || undefined;
    const status = (params.get('status') || '').toLowerCase();

    if (status === 'cancelled' || status === 'failed') {
      this.toast.error('Payment was not completed.');
      this.router.navigate([], { replaceUrl: true, queryParams: {} });
      return;
    }

    if ((isVerify || sessionId || transactionId) && provider) {
      this.verifyOnlineOrderPayment({ orderId, provider, reference, sessionId, transactionId });
      this.router.navigate([], { replaceUrl: true, queryParams: {} });
    }
  }

  private async launchInlineOrRedirectGateway(order: any, payment: any): Promise<void> {
    const provider = (payment.provider || this.form.paymentProvider || '').toLowerCase();

    if (provider === 'paystack') {
      try {
        await this.loadExternalScript('https://js.paystack.co/v2/inline.js', 'oz-paystack-inline-js');
        const PaystackPop = (window as any).PaystackPop;
        if (PaystackPop && payment.accessCode) {
          const popup = new PaystackPop();
          popup.resumeTransaction(payment.accessCode, {
            onSuccess: (trx: any) => {
              this.verifyOnlineOrderPayment({
                orderId: order.id,
                provider: 'Paystack',
                reference: trx?.reference || payment.reference || order.orderNumber
              });
            },
            onCancel: () => {
              this.toast.info('Paystack checkout closed. You can retry payment.');
            }
          });
          return;
        }
      } catch {
        // Fallback to redirect below
      }
      if (payment.checkoutUrl) {
        window.location.href = payment.checkoutUrl;
        return;
      }
      this.toast.error('Unable to open Paystack checkout.');
      return;
    }

    if (provider === 'flutterwave') {
      try {
        await this.loadExternalScript('https://checkout.flutterwave.com/v3.js', 'oz-flutterwave-inline-js');
        const flwFn = (window as any).FlutterwaveCheckout;
        if (flwFn && payment.publicKey) {
          flwFn({
            public_key: payment.publicKey,
            tx_ref: payment.reference || order.orderNumber,
            amount: payment.amount || order.totalAmount,
            currency: payment.currency || order.currencyCode || 'NGN',
            customer: {
              email: this.form.customerEmail,
              phone_number: this.form.customerPhone || '',
              name: this.form.customerName
            },
            customizations: {
              title: `Order ${order.orderNumber}`
            },
            callback: (resp: any) => {
              this.verifyOnlineOrderPayment({
                orderId: order.id,
                provider: 'Flutterwave',
                reference: resp?.tx_ref || payment.reference || order.orderNumber,
                transactionId: resp?.transaction_id ? String(resp.transaction_id) : undefined
              });
            },
            onclose: () => {
              if (!this.completedOrder && !this.isVerifyingPayment) {
                this.toast.info('Flutterwave checkout closed.');
              }
            }
          });
          return;
        }
      } catch {
        // Fallback to redirect below
      }
      if (payment.checkoutUrl) {
        window.location.href = payment.checkoutUrl;
        return;
      }
      this.toast.error('Unable to open Flutterwave checkout.');
      return;
    }

    if (provider === 'stripe') {
      if (payment.clientSecret && payment.publicKey) {
        try {
          await this.loadExternalScript('https://js.stripe.com/v3/', 'oz-stripe-v3-js');
          const StripeFn = (window as any).Stripe;
          if (StripeFn) {
            this.showStripeEmbeddedModal = true;
            setTimeout(async () => {
              try {
                this.destroyStripeEmbedded();
                const stripe = StripeFn(payment.publicKey);
                this.stripeEmbeddedInstance = await stripe.initEmbeddedCheckout({
                  clientSecret: payment.clientSecret
                });
                this.stripeEmbeddedInstance.mount('#stripe-embedded-container');
              } catch {
                this.closeStripeEmbeddedModal();
                this.fallbackToStripeHostedRedirect();
              }
            }, 50);
            return;
          }
        } catch {
          // Fallback to redirect below
        }
      }
      if (payment.checkoutUrl) {
        window.location.href = payment.checkoutUrl;
      } else {
        this.fallbackToStripeHostedRedirect();
      }
    }
  }

  closeStripeEmbeddedModal(): void {
    this.destroyStripeEmbedded();
    this.showStripeEmbeddedModal = false;
  }

  private destroyStripeEmbedded(): void {
    if (this.stripeEmbeddedInstance && typeof this.stripeEmbeddedInstance.destroy === 'function') {
      try {
        this.stripeEmbeddedInstance.destroy();
      } catch {}
    }
    this.stripeEmbeddedInstance = null;
  }

  fallbackToStripeHostedRedirect(): void {
    if (!this.pendingOnlineOrder?.id) return;
    this.isRedirectingFallback = true;
    const baseCheckoutUrl = typeof window !== 'undefined' ? `${window.location.origin}/store/checkout` : '';
    this.api.post<any>('StorePublicApi/checkout/redirect-url', {
      orderId: this.pendingOnlineOrder.id,
      callbackUrl: baseCheckoutUrl
    }).subscribe({
      next: (res) => {
        this.isRedirectingFallback = false;
        if (res?.isSuccess && res.data?.checkoutUrl) {
          window.location.href = res.data.checkoutUrl;
        } else {
          this.toast.error('Unable to open hosted payment page.');
        }
      },
      error: (err) => {
        this.isRedirectingFallback = false;
        this.toast.error(err?.error?.message || 'Unable to open hosted payment page.');
      }
    });
  }

  private verifyOnlineOrderPayment(payload: {
    orderId?: string;
    provider: string;
    reference?: string;
    sessionId?: string;
    transactionId?: string;
  }): void {
    this.isVerifyingPayment = true;
    this.closeStripeEmbeddedModal();
    this.api.post<any>('StorePublicApi/checkout/verify', payload).subscribe({
      next: (res) => {
        this.isVerifyingPayment = false;
        if (res?.isSuccess && res.data) {
          this.completedOrder = res.data;
          this.pendingOnlineOrder = null;
          this.cartService.clearCart();
          this.toast.success('Payment verified and order confirmed!');
        } else {
          this.toast.error(res?.message || 'Payment verification failed.');
        }
      },
      error: (err) => {
        this.isVerifyingPayment = false;
        this.toast.error(err?.error?.message || 'Payment verification failed.');
      }
    });
  }

  private loadExternalScript(src: string, id: string): Promise<void> {
    if (typeof document === 'undefined') return Promise.reject();
    if (document.getElementById(id)) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.id = id;
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(s);
    });
  }
}
