import { Routes } from '@angular/router';
import { LandingComponent } from './pages/landing/landing.component';
import { LoginComponent } from './pages/auth/login/login.component';
import { RegisterComponent } from './pages/auth/register/register.component';
import { ResetPasswordComponent } from './pages/auth/reset-password/reset-password.component';
import { VerifyEmailComponent } from './pages/auth/verify-email/verify-email.component';
import { AccessDeniedComponent } from './pages/auth/access-denied/access-denied.component';
import { AdminLayoutComponent } from './layouts/admin-layout/admin-layout.component';

// Committees & Sub-Groups Suite (Feature #1: bcp-committees)
import { CommitteesAdminDashboardComponent } from './pages/admin/committees/committees-admin-dashboard.component';
import { CommitteesManageComponent } from './pages/admin/committees/committees-manage.component';
import { CommitteesFormsComponent } from './pages/admin/committees/committees-forms.component';
import { CommitteesRegistrationsComponent } from './pages/admin/committees/committees-registrations.component';
import { CommitteesReportsAdminComponent } from './pages/admin/committees/committees-reports-admin.component';
import { CommitteesSettingsComponent } from './pages/admin/committees/committees-settings.component';
import { CommitteesMemberHubComponent } from './pages/workspace/committees/committees-member-hub.component';
import { CommitteesDiscoverComponent } from './pages/workspace/committees/committees-discover.component';
import { CommitteesMemberDetailComponent } from './pages/workspace/committees/committees-member-detail.component';
import { CommitteesReportComposerComponent } from './pages/workspace/committees/committees-report-composer.component';
import { CommitteesCloudVaultComponent } from './pages/workspace/committees/committees-cloud-vault.component';

// Workforce Rota & Attendance Suite (bcp-staff-rota & bcp-attendance-tracking)
import { WorkforceAnalyticsComponent } from './pages/admin/workforce/workforce-analytics.component';
import { WorkforceStaffManagerComponent } from './pages/admin/workforce/workforce-staff-manager.component';
import { WorkforceStaffCreateComponent } from './pages/admin/workforce/workforce-staff-create.component';
import { WorkforceShiftManagerComponent } from './pages/admin/workforce/workforce-shift-manager.component';
import { WorkforceScheduleComponent } from './pages/admin/workforce/workforce-schedule.component';
import { WorkforceShiftEditComponent } from './pages/admin/workforce/workforce-shift-edit.component';
import { WorkforceSitesComponent } from './pages/admin/workforce/workforce-sites.component';
import { WorkforceSiteEditComponent } from './pages/admin/workforce/workforce-site-edit.component';
import { WorkforceSiteActivityComponent } from './pages/admin/workforce/workforce-site-activity.component';
import { WorkforceDutyDetailComponent } from './pages/admin/workforce/workforce-duty-detail.component';
import { WorkforceEnrollComponent } from './pages/admin/workforce/workforce-enroll.component';
import { WorkforceSettingsComponent } from './pages/admin/workforce/workforce-settings.component';
import { WorkforceMemberProfileComponent } from './pages/admin/workforce/workforce-member-profile.component';
import { WorkforceAttendanceLiveComponent } from './pages/admin/workforce/workforce-attendance-live.component';
import { WorkforceMessagePoolComponent } from './pages/admin/workforce/workforce-message-pool.component';
import { WorkforceMyShiftsComponent } from './pages/workspace/workforce/workforce-my-shifts.component';
import { WorkforceMyMessagesComponent } from './pages/workspace/workforce/workforce-my-messages.component';
import { WorkforceClockComponent } from './pages/workspace/workforce/workforce-clock.component';
import { WorkforceOnboardingComponent } from './pages/workspace/workforce/workforce-onboarding.component';
import { WorkforceShiftDetailComponent } from './pages/workspace/workforce/workforce-shift-detail.component';

// Dashboards
import { DashboardComponent } from './pages/admin/dashboard/dashboard.component';
import { WorkspaceDashboardComponent } from './pages/workspace/workspace-dashboard.component';
import { WorkspaceProfileComponent } from './pages/workspace/workspace-profile.component';
import { WorkspaceKpiComponent } from './pages/workspace/workspace-kpi.component';
import { WorkspaceSecurityComponent } from './pages/workspace/workspace-security.component';
import { WorkspacePurchasesComponent } from './pages/workspace/workspace-purchases.component';

// BCP Communities, Groups & Alumni Collaboration Components
import { GroupsChatComponent } from './pages/workspace/groups/groups-chat.component';
import { GroupsDirectoryComponent } from './pages/workspace/groups/groups-directory.component';
import { AlumniNetworkComponent } from './pages/workspace/alumni/alumni-network.component';
import { AlumniBioPageComponent } from './pages/workspace/alumni/alumni-bio-page.component';
import { AlumniCohortsComponent } from './pages/workspace/alumni/alumni-cohorts.component';
import { BiographyEditComponent } from './pages/workspace/profile/biography-edit.component';

// User Management Multi-Page Suite (Console)
import { UserDashboardComponent } from './pages/admin/users/user-dashboard.component';
import { UsersListComponent } from './pages/admin/users/users-list.component';
import { UserCreateComponent } from './pages/admin/users/user-create.component';
import { UserDetailsComponent } from './pages/admin/users/user-details.component';
import { UserEditComponent } from './pages/admin/users/user-edit.component';
import { UserCategoriesComponent } from './pages/admin/users/user-categories.component';
import { CategoryEditComponent } from './pages/admin/users/category-edit.component';
import { UserKpiComponent } from './pages/admin/users/user-kpi.component';
import { KpiMetricEditComponent } from './pages/admin/users/kpi-metric-edit.component';
import { KpiGradeComponent } from './pages/admin/users/kpi-grade.component';
import { UserActivityComponent } from './pages/admin/users/user-activity.component';
import { NotificationsManagementComponent } from './pages/admin/users/notifications-management.component';
import { RegistrationFormBuilderComponent } from './pages/admin/users/registration-form-builder.component';
import { AuthPageSetupComponent } from './pages/admin/users/auth-page-setup.component';
import { UserSettingsComponent } from './pages/admin/users/user-settings.component';
import { WorkspaceNotificationsComponent } from './pages/workspace/workspace-notifications.component';

import { IdentityDashboardComponent } from './pages/admin/identity/identity-dashboard.component';
import { IdentityRolesComponent } from './pages/admin/identity/identity-roles.component';
import { IdentityInvitationsComponent } from './pages/admin/identity/identity-invitations.component';
import { IdentityInvitationCreateComponent } from './pages/admin/identity/identity-invitation-create.component';
import { IdentityAuditLogsComponent } from './pages/admin/identity/identity-audit-logs.component';
import { IdentityPoliciesComponent } from './pages/admin/identity/identity-policies.component';
import { IdentityAccountComponent } from './pages/admin/identity/identity-account.component';
import { GroupsComponent } from './pages/admin/groups/groups.component';
import { SettingsComponent } from './pages/admin/settings/settings.component';
import { CustomDomainComponent } from './pages/admin/settings/custom-domain.component';
import { GeneralSettingsComponent } from './pages/admin/settings/general-settings.component';

import { CmsDashboardComponent } from './pages/admin/content/cms-dashboard.component';
import { MarketplaceComponent } from './pages/admin/content/marketplace/marketplace.component';
import { MyTemplatesComponent } from './pages/admin/content/templates/my-templates.component';
import { TemplateVisualsComponent } from './pages/admin/content/templates/template-visuals.component';
import { ImportWebsiteTemplateComponent } from './pages/admin/content/templates/import-website-template.component';
import { TemplateMaintenanceComponent } from './pages/admin/content/templates/template-maintenance.component';
import { FormsListComponent } from './pages/admin/content/forms/forms-list.component';
import { FormBuilderComponent } from './pages/admin/content/forms/form-builder.component';
import { FormSubmissionsComponent } from './pages/admin/content/forms/form-submissions.component';
import { WebPagesComponent } from './pages/admin/content/web-pages.component';
import { FileManagerComponent } from './pages/admin/content/file-manager.component';
import { WebPageDetailsComponent } from './pages/admin/content/web-page-details.component';
import { WebPageEditComponent } from './pages/admin/content/web-page-edit.component';
import { WebCategoriesComponent } from './pages/admin/content/web-categories.component';
import { WebCategoryEditComponent } from './pages/admin/content/web-category-edit.component';
import { WebCategoryDeleteComponent } from './pages/admin/content/web-category-delete.component';
import { PageSectionsComponent } from './pages/admin/content/page-sections.component';
import { PageSectionDetailsComponent } from './pages/admin/content/page-section-details.component';
import { PageSectionEditComponent } from './pages/admin/content/page-section-edit.component';
import { PageSectionDeleteComponent } from './pages/admin/content/page-section-delete.component';
import { PageSectionListEditComponent } from './pages/admin/content/page-section-list-edit.component';
import { PageSectionListDeleteComponent } from './pages/admin/content/page-section-list-delete.component';
import { BlogsManagementComponent } from './pages/admin/cms/blogs-management.component';
import { BlogCategoriesManagementComponent } from './pages/admin/cms/blog-categories-management.component';
import { BlogCategoryDeleteComponent } from './pages/admin/cms/blog-category-delete.component';
import { BlogEditComponent } from './pages/admin/cms/blog-edit.component';
import { BlogDeleteComponent } from './pages/admin/cms/blog-delete.component';
import { UserDeleteComponent } from './pages/admin/users/user-delete.component';
import { UserCategoryDeleteComponent } from './pages/admin/users/user-category-delete.component';
import { KpiMetricDeleteComponent } from './pages/admin/users/kpi-metric-delete.component';
import { StoreDashboardComponent } from './pages/admin/store/store-dashboard.component';
import { StoreSettingsComponent } from './pages/admin/store/store-settings.component';
import { StoreOrdersPosComponent } from './pages/admin/store/store-orders-pos.component';
import { StoreCustomersComponent } from './pages/admin/store/store-customers.component';
import { StoreCouponsComponent } from './pages/admin/store/store-coupons.component';
import { StoreOrderTrackComponent } from './pages/store/store-order-track.component';
import { StoreCustomerAccountComponent } from './pages/store/store-customer-account.component';
import { WebPageDeleteComponent } from './pages/admin/content/web-page-delete.component';

// Commerce Studio & Storefront Components
import { ProductsListComponent } from './pages/admin/products/products-list.component';
import { ProductCreateComponent } from './pages/admin/products/product-create.component';
import { ProductDetailsComponent } from './pages/admin/products/product-details.component';
import { ProductEditComponent } from './pages/admin/products/product-edit.component';
import { ProductDeleteComponent } from './pages/admin/products/product-delete.component';
import { ProductCategoriesComponent } from './pages/admin/products/product-categories.component';
import { ProductCategoryEditComponent } from './pages/admin/products/product-category-edit.component';
import { ProductCategoryDeleteComponent } from './pages/admin/products/product-category-delete.component';
import { ProductQueuesComponent } from './pages/admin/products/product-queues.component';
import { ProductOrdersComponent } from './pages/admin/products/product-orders.component';
import { ProductTransactionsComponent } from './pages/admin/products/product-transactions.component';
import { ProductOrderDetailsComponent } from './pages/admin/products/product-order-details.component';

// Suite 13: Billing & Subscriptions Console
import { BillingConsoleComponent } from './pages/admin/billing/billing-console.component';
import { WorkstationsConsoleComponent } from './pages/admin/workstations/workstations-console.component';

// Public Storefront
import { StoreCatalogComponent } from './pages/store/store-catalog.component';
import { StoreMenuComponent } from './pages/store/store-menu.component';
import { StorefrontShellComponent, StorefrontWebsiteShellComponent } from './pages/store/storefront-shell.component';
import { StoreProductDetailsComponent } from './pages/store/store-product-details.component';
import { StoreCartComponent } from './pages/store/store-cart.component';
import { StoreCheckoutComponent } from './pages/store/store-checkout.component';

import { authGuard } from './core/guards/auth.guard';
import { featureGuard } from './core/guards/feature.guard';
import { FeatureUnavailableComponent } from './pages/auth/feature-unavailable/feature-unavailable.component';

import { AuthLayoutComponent } from './layouts/auth-layout/auth-layout.component';

export const routes: Routes = [
  // Public Landing
  { path: '', component: LandingComponent, pathMatch: 'full' },

  // Unified Authentication Shell & Flows (Login, Password Reset, Access Denied) - Dedicated Split-Screen
  {
    path: 'auth',
    component: AuthLayoutComponent,
    children: [
      { path: '', redirectTo: 'login', pathMatch: 'full' },
      { path: 'login', title: 'Sign In', component: LoginComponent },
      { path: 'reset-password', title: 'Reset Password', component: ResetPasswordComponent },
      { path: 'forgot-password', title: 'Forgot Password', component: ResetPasswordComponent },
      { path: 'verify-email', title: 'Verify Email', component: VerifyEmailComponent },
      { path: 'access-denied', title: 'Access Denied', component: AccessDeniedComponent },
      { path: 'feature-unavailable', title: 'Not Available', component: FeatureUnavailableComponent },
      { path: 'feature-not-available', redirectTo: 'feature-unavailable', pathMatch: 'full' },
      { path: 'register', redirectTo: '/register', pathMatch: 'full' }
    ]
  },

  // Dedicated Standalone Member Onboarding & Registration Suite (Full-Width Viewport, Outside AuthLayout)
  { path: 'register', component: RegisterComponent },
  { path: 'join', component: RegisterComponent },
  { path: 'apply', component: RegisterComponent },
  { path: 'enroll', component: RegisterComponent },
  { path: 'get-started', component: RegisterComponent },
  { path: 'onboarding', component: RegisterComponent },
  { path: 'workforce/onboarding', component: WorkforceOnboardingComponent },
  { path: 'workforce/onboarding/:token', component: WorkforceOnboardingComponent },
  { path: 'invite/:token', redirectTo: 'workforce/onboarding/:token', pathMatch: 'full' },
  { path: 'invite', redirectTo: 'workforce/onboarding', pathMatch: 'full' },
  { path: 'survey/:slug', loadComponent: () => import('./pages/public/public-survey.component').then(m => m.PublicSurveyComponent) },
  { path: 'signup', component: RegisterComponent },
  { path: 'auth/:customSlug', component: RegisterComponent },
  { path: 'join-committee', component: LandingComponent },
  { path: 'join-committee/:tenantSlug', component: LandingComponent },
  { path: 'join-committee/:tenantSlug/:groupSlug', component: LandingComponent },
  { path: 'login', redirectTo: 'auth/login', pathMatch: 'full' },
  { path: 'auth-login', redirectTo: 'auth/login', pathMatch: 'full' },
  { path: 'auth-register', redirectTo: '/register', pathMatch: 'full' },
  { path: 'sign-in', redirectTo: 'auth/login', pathMatch: 'full' },
  { path: 'signin', redirectTo: 'auth/login', pathMatch: 'full' },
  { path: 'reset-password', redirectTo: 'auth/reset-password', pathMatch: 'full' },
  { path: 'forgot-password', redirectTo: 'auth/reset-password', pathMatch: 'full' },
  { path: 'verify-email', redirectTo: 'auth/verify-email', pathMatch: 'full' },
  { path: 'access-denied', redirectTo: 'auth/access-denied', pathMatch: 'full' },
  { path: 'feature-unavailable', redirectTo: 'auth/feature-unavailable', pathMatch: 'full' },
  { path: 'feature-not-available', redirectTo: 'auth/feature-unavailable', pathMatch: 'full' },

  // Public Storefront & Commerce Catalog wrapped in StorefrontShellComponent
  // (hydrates active store_nav header + active Store page template + active CMS footer; leaves / landing page untouched)
  {
    path: '',
    component: StorefrontWebsiteShellComponent,
    children: [
      { path: 'store/menu', title: 'Menu', component: StoreMenuComponent },
      { path: 'menu', title: 'Menu', component: StoreMenuComponent },
    ]
  },
  {
    path: '',
    component: StorefrontShellComponent,
    children: [
      { path: 'store', title: 'Store', component: StoreCatalogComponent },
      { path: 'store/product/:slug', title: 'Product Details', component: StoreProductDetailsComponent },
      { path: 'store/cart', title: 'Shopping Cart', component: StoreCartComponent },
      { path: 'store/checkout', title: 'Checkout', component: StoreCheckoutComponent },
      { path: 'store/track', title: 'Track Order', component: StoreOrderTrackComponent },
      { path: 'store/track/:orderNumber', title: 'Track Order', component: StoreOrderTrackComponent },
      { path: 'store/account', title: 'My Orders & Account', component: StoreCustomerAccountComponent },
      { path: 'product/:slug', title: 'Product Details', component: StoreProductDetailsComponent },
      { path: 'cart', title: 'Shopping Cart', component: StoreCartComponent },
      { path: 'checkout', title: 'Checkout', component: StoreCheckoutComponent },
      { path: 'track', title: 'Track Order', component: StoreOrderTrackComponent },
      { path: 'track/:orderNumber', title: 'Track Order', component: StoreOrderTrackComponent },
      { path: 'my-orders', title: 'My Orders & Account', component: StoreCustomerAccountComponent }
    ]
  },

  // Unified Application Shell (Console & Workspace)
  {
    path: '',
    component: AdminLayoutComponent,
    canActivate: [authGuard],
    canActivateChild: [authGuard],
    children: [
      // 1. Unified Dashboards
      { path: 'dashboard/console', component: DashboardComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'dashboard/workspace', component: WorkspaceDashboardComponent },
      { path: 'dashboard', redirectTo: 'dashboard/console', pathMatch: 'full' },

      // 2. User Management Suite: Console (Admin & User Manager)
      { path: 'users/console', component: UserDashboardComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/dashboard', component: UserDashboardComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/list', component: UsersListComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/create', component: UserCreateComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/details/:id', component: UserDetailsComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/details/:id/permissions', loadComponent: () => import('./pages/admin/users/user-permissions.component').then(m => m.UserPermissionsComponent), data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/permissions', loadComponent: () => import('./pages/admin/users/user-permissions.component').then(m => m.UserPermissionsComponent), data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/permissions/:id', loadComponent: () => import('./pages/admin/users/user-permissions.component').then(m => m.UserPermissionsComponent), data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/edit/:id', component: UserEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/delete/:id', component: UserDeleteComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/categories', component: UserCategoriesComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/categories/create', component: CategoryEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/categories/edit/:id', component: CategoryEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/categories/delete/:id', component: UserCategoryDeleteComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/kpi', component: UserKpiComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/kpi/metrics/create', component: KpiMetricEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/kpi/metrics/edit/:id', component: KpiMetricEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/kpi/metrics/delete/:id', component: KpiMetricDeleteComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/kpi/grade/:userId', component: KpiGradeComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/activity', component: UserActivityComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/registration-form', component: RegistrationFormBuilderComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/auth-setup', component: AuthPageSetupComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'users/console/settings', component: UserSettingsComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      // Broadcast & Communications Paid Feature Routes (bcp-mass-communication)
      { path: 'users/console/notifications', redirectTo: 'broadcast/email/dashboard', pathMatch: 'full' },
      { path: 'broadcast', redirectTo: 'broadcast/email/dashboard', pathMatch: 'full' },
      { path: 'broadcast/studio', redirectTo: 'broadcast/email/dashboard', pathMatch: 'full' },
      { path: 'broadcast/email/dashboard', title: 'Email Marketing Dashboard', loadComponent: () => import('./pages/admin/broadcast/broadcast-channel-dashboard.component').then(m => m.BroadcastChannelDashboardComponent), canActivate: [featureGuard], data: { channel: 'Email', roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'UserManager', 'Management'], feature: 'bcp-mass-communication', featureName: 'Broadcast & Communications' } },
      { path: 'broadcast/email', title: 'Compose & Send Email', loadComponent: () => import('./pages/admin/broadcast/broadcast-channel.component').then(m => m.BroadcastChannelComponent), canActivate: [featureGuard], data: { channel: 'Email', roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'UserManager', 'Management'], feature: 'bcp-mass-communication', featureName: 'Broadcast & Communications' } },
      { path: 'broadcast/email/templates', title: 'Email Templates', loadComponent: () => import('./pages/admin/broadcast/broadcast-email-templates.component').then(m => m.BroadcastEmailTemplatesComponent), canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'UserManager', 'Management'], feature: 'bcp-mass-communication', featureName: 'Broadcast & Communications' } },
      { path: 'broadcast/email/report', title: 'Email Delivery Report', loadComponent: () => import('./pages/admin/broadcast/broadcast-logs.component').then(m => m.BroadcastLogsComponent), canActivate: [featureGuard], data: { channel: 'Email', roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'UserManager', 'Management'], feature: 'bcp-mass-communication', featureName: 'Broadcast & Communications' } },
      { path: 'broadcast/email/settings', title: 'Email Settings', loadComponent: () => import('./pages/admin/broadcast/broadcast-settings.component').then(m => m.BroadcastSettingsComponent), canActivate: [featureGuard], data: { channel: 'email', roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'UserManager', 'Management'], feature: 'bcp-mass-communication', featureName: 'Broadcast & Communications' } },
      { path: 'broadcast/whatsapp/dashboard', title: 'WhatsApp Dashboard', loadComponent: () => import('./pages/admin/broadcast/broadcast-channel-dashboard.component').then(m => m.BroadcastChannelDashboardComponent), canActivate: [featureGuard], data: { channel: 'WhatsApp', roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'UserManager', 'Management'], feature: 'bcp-mass-communication', featureName: 'Broadcast & Communications' } },
      { path: 'broadcast/whatsapp', title: 'Send WhatsApp Template', loadComponent: () => import('./pages/admin/broadcast/broadcast-channel.component').then(m => m.BroadcastChannelComponent), canActivate: [featureGuard], data: { channel: 'WhatsApp', roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'UserManager', 'Management'], feature: 'bcp-mass-communication', featureName: 'Broadcast & Communications' } },
      { path: 'broadcast/whatsapp/report', title: 'WhatsApp Delivery Report', loadComponent: () => import('./pages/admin/broadcast/broadcast-logs.component').then(m => m.BroadcastLogsComponent), canActivate: [featureGuard], data: { channel: 'WhatsApp', roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'UserManager', 'Management'], feature: 'bcp-mass-communication', featureName: 'Broadcast & Communications' } },
      { path: 'broadcast/whatsapp/settings', title: 'WhatsApp Cloud API Settings', loadComponent: () => import('./pages/admin/broadcast/broadcast-settings.component').then(m => m.BroadcastSettingsComponent), canActivate: [featureGuard], data: { channel: 'whatsapp', roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'UserManager', 'Management'], feature: 'bcp-mass-communication', featureName: 'Broadcast & Communications' } },
      { path: 'broadcast/push-inapp/dashboard', title: 'Push & In-App Dashboard', loadComponent: () => import('./pages/admin/broadcast/broadcast-channel-dashboard.component').then(m => m.BroadcastChannelDashboardComponent), canActivate: [featureGuard], data: { channel: 'PushInApp', roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'UserManager', 'Management'], feature: 'bcp-mass-communication', featureName: 'Broadcast & Communications' } },
      { path: 'broadcast/push', title: 'Push Notifications', loadComponent: () => import('./pages/admin/broadcast/broadcast-channel.component').then(m => m.BroadcastChannelComponent), canActivate: [featureGuard], data: { channel: 'Push', roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'UserManager', 'Management'], feature: 'bcp-mass-communication', featureName: 'Broadcast & Communications' } },
      { path: 'broadcast/in-app', title: 'In-App Alerts', loadComponent: () => import('./pages/admin/broadcast/broadcast-channel.component').then(m => m.BroadcastChannelComponent), canActivate: [featureGuard], data: { channel: 'InApp', roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'UserManager', 'Management'], feature: 'bcp-mass-communication', featureName: 'Broadcast & Communications' } },
      { path: 'broadcast/push-inapp/report', title: 'Push & In-App Delivery Report', loadComponent: () => import('./pages/admin/broadcast/broadcast-logs.component').then(m => m.BroadcastLogsComponent), canActivate: [featureGuard], data: { channel: 'PushInApp', roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'UserManager', 'Management'], feature: 'bcp-mass-communication', featureName: 'Broadcast & Communications' } },
      { path: 'broadcast/push-inapp/settings', title: 'Push & In-App Settings', loadComponent: () => import('./pages/admin/broadcast/broadcast-settings.component').then(m => m.BroadcastSettingsComponent), canActivate: [featureGuard], data: { channel: 'push', roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'UserManager', 'Management'], feature: 'bcp-mass-communication', featureName: 'Broadcast & Communications' } },
      { path: 'broadcast/contacts', title: 'Contacts & Lists', loadComponent: () => import('./pages/admin/broadcast/broadcast-contacts.component').then(m => m.BroadcastContactsComponent), canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'UserManager', 'Management'], feature: 'bcp-mass-communication', featureName: 'Broadcast & Communications' } },
      { path: 'broadcast/logs', title: 'Delivery Report', loadComponent: () => import('./pages/admin/broadcast/broadcast-logs.component').then(m => m.BroadcastLogsComponent), canActivate: [featureGuard], data: { channel: 'Email', roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'UserManager', 'Management'], feature: 'bcp-mass-communication', featureName: 'Broadcast & Communications' } },
      { path: 'broadcast/settings', title: 'Email Settings', loadComponent: () => import('./pages/admin/broadcast/broadcast-settings.component').then(m => m.BroadcastSettingsComponent), canActivate: [featureGuard], data: { channel: 'email', roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'UserManager', 'Management'], feature: 'bcp-mass-communication', featureName: 'Broadcast & Communications' } },

      // Backward-Compatibility Aliases for Admin Users Suite
      { path: 'admin/users', redirectTo: 'users/console/list', pathMatch: 'full' },
      { path: 'admin/users/dashboard', redirectTo: 'users/console/dashboard', pathMatch: 'full' },
      { path: 'admin/users/list', redirectTo: 'users/console/list', pathMatch: 'full' },
      { path: 'admin/users/create', redirectTo: 'users/console/create', pathMatch: 'full' },
      { path: 'admin/users/details/:id', component: UserDetailsComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'admin/users/edit/:id', component: UserEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'admin/users/delete/:id', component: UserDeleteComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'admin/users/categories', redirectTo: 'users/console/categories', pathMatch: 'full' },
      { path: 'admin/users/categories/create', redirectTo: 'users/console/categories/create', pathMatch: 'full' },
      { path: 'admin/users/categories/edit/:id', component: CategoryEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'admin/users/categories/delete/:id', component: UserCategoryDeleteComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'admin/users/kpi', redirectTo: 'users/console/kpi', pathMatch: 'full' },
      { path: 'admin/users/kpi/metrics/create', redirectTo: 'users/console/kpi/metrics/create', pathMatch: 'full' },
      { path: 'admin/users/kpi/metrics/edit/:id', component: KpiMetricEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'admin/users/kpi/metrics/delete/:id', component: KpiMetricDeleteComponent, data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'] } },
      { path: 'admin/users/kpi/grade/:userId', redirectTo: 'users/console/kpi/grade/:userId' },
      { path: 'admin/users/activity', redirectTo: 'users/console/activity', pathMatch: 'full' },
      { path: 'admin/users/settings', redirectTo: 'users/console/settings', pathMatch: 'full' },
      { path: 'admin/users/notifications', redirectTo: 'users/console/notifications', pathMatch: 'full' },

      // 2. User Management Suite: Workspace (Member Self-Service)
      { path: 'users/workspace', component: WorkspaceDashboardComponent },
      { path: 'users/workspace/dashboard', component: WorkspaceDashboardComponent },
      { path: 'users/workspace/profile', component: WorkspaceProfileComponent },
      { path: 'users/workspace/kpi', component: WorkspaceKpiComponent },
      { path: 'users/workspace/security', component: WorkspaceSecurityComponent },
      { path: 'users/workspace/account', component: IdentityAccountComponent },
      { path: 'users/workspace/notifications', component: WorkspaceNotificationsComponent },
      { path: 'users/workspace/purchases', component: WorkspacePurchasesComponent },
      { path: 'users/workspace/activity', component: WorkspaceDashboardComponent },
      
      // BCP Communities, Groups & Alumni network routes
      { path: 'users/workspace/chat', component: GroupsChatComponent },
      { path: 'users/workspace/groups', component: GroupsDirectoryComponent },
      { path: 'users/workspace/alumni', component: AlumniNetworkComponent },
      { path: 'users/workspace/alumni/bio/:id', component: AlumniBioPageComponent },
      { path: 'users/workspace/alumni/cohorts', component: AlumniCohortsComponent },
      { path: 'users/workspace/profile/biography', component: BiographyEditComponent },

      { path: 'admin/messenger', component: GroupsChatComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager'], feature: 'bcp-community-messenger', featureName: 'Community Messenger & Team Chat' } },
      { path: 'admin/alumni', component: AlumniNetworkComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager'], feature: 'bcp-alumni-directory', featureName: 'Alumni Network & Directory' } },
      { path: 'admin/alumni/bio/:id', component: AlumniBioPageComponent, data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager'] } },
      { path: 'admin/alumni/cohorts', component: AlumniCohortsComponent, data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager'] } },

      { path: 'notifications', redirectTo: 'users/workspace/notifications', pathMatch: 'full' },

      // 3. Groups & Channels
      // 3. Committees & Sub-Groups Suite (bcp-committees)
      // Admin Console Routes
      { path: 'committees/console', redirectTo: 'committees/console/dashboard', pathMatch: 'full' },
      { path: 'committees/console/dashboard', component: CommitteesAdminDashboardComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-committees', featureName: 'Committees & Sub-Groups' } },
      { path: 'committees/console/manage', component: CommitteesManageComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-committees', featureName: 'Committees & Sub-Groups' } },
      { path: 'committees/console/manage/:id', component: CommitteesManageComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-committees', featureName: 'Committees & Sub-Groups' } },
      { path: 'committees/console/forms', component: CommitteesFormsComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-committees', featureName: 'Committees & Sub-Groups' } },
      { path: 'committees/console/registrations', component: CommitteesRegistrationsComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-committees', featureName: 'Committees & Sub-Groups' } },
      { path: 'committees/console/reports', component: CommitteesReportsAdminComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-committees', featureName: 'Committees & Sub-Groups' } },
      { path: 'committees/console/settings', component: CommitteesSettingsComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-committees', featureName: 'Committees & Sub-Groups' } },

      // Member Workspace Routes
      { path: 'committees/workspace', redirectTo: 'committees/workspace/my', pathMatch: 'full' },
      { path: 'committees/workspace/my', component: CommitteesMemberHubComponent, canActivate: [featureGuard], data: { feature: 'bcp-committees', featureName: 'Committees & Sub-Groups' } },
      { path: 'committees/workspace/discover', component: CommitteesDiscoverComponent, canActivate: [featureGuard], data: { feature: 'bcp-committees', featureName: 'Committees & Sub-Groups' } },
      { path: 'committees/workspace/view/:id', component: CommitteesMemberDetailComponent, canActivate: [featureGuard], data: { feature: 'bcp-committees', featureName: 'Committees & Sub-Groups' } },
      { path: 'committees/workspace/reports/compose', component: CommitteesReportComposerComponent, canActivate: [featureGuard], data: { feature: 'bcp-committees', featureName: 'Committees & Sub-Groups' } },
      { path: 'committees/workspace/cloud-links', component: CommitteesCloudVaultComponent, canActivate: [featureGuard], data: { feature: 'bcp-committees', featureName: 'Committees & Sub-Groups' } },

      // 4. Staff Rota & Shift Management (bcp-staff-rota) + Attendance (bcp-attendance-tracking)
      // Admin Console Routes
      { path: 'workforce/console', redirectTo: 'workforce/console/analytics', pathMatch: 'full' },
      { path: 'workforce/console/analytics', component: WorkforceAnalyticsComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/staff', component: WorkforceStaffManagerComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/staff/create', component: WorkforceStaffCreateComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/shifts', component: WorkforceShiftManagerComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/schedule', component: WorkforceScheduleComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/schedule/create', component: WorkforceShiftEditComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/schedule/edit/:id', component: WorkforceShiftEditComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/shifts/:id/report', component: WorkforceDutyDetailComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/shifts/:id', component: WorkforceDutyDetailComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/sites', component: WorkforceSitesComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/sites/create', component: WorkforceSiteEditComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/sites/edit/:id', component: WorkforceSiteEditComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/sites/:id/activity', component: WorkforceSiteActivityComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/enroll', component: WorkforceEnrollComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/members/:id', component: WorkforceMemberProfileComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/settings', component: WorkforceSettingsComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/messages', component: WorkforceMessagePoolComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/live', component: WorkforceAttendanceLiveComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/shift-history', loadComponent: () => import('./pages/admin/workforce/workforce-shift-history.component').then(m => m.WorkforceShiftHistoryComponent), canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-staff-rota', featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/console/attendance', redirectTo: 'workforce/console/live', pathMatch: 'full' },
      { path: 'attendance/console', redirectTo: 'attendance/console/live', pathMatch: 'full' },
      { path: 'attendance/console/live', component: WorkforceAttendanceLiveComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'UserManager', 'IdentityManager'], feature: 'bcp-attendance-tracking', featureName: 'Attendance & Check-In' } },

      // Member Workspace Routes
      { path: 'workforce/workspace', redirectTo: 'workforce/workspace/analytics', pathMatch: 'full' },
      { path: 'workforce/workspace/analytics', component: WorkforceMyShiftsComponent, canActivate: [featureGuard], data: { anyFeatures: ['bcp-staff-rota', 'bcp-attendance-tracking'], featureName: 'Staff Rota & Shift Management', tab: 'analytics' } },
      { path: 'workforce/workspace/my-shifts', component: WorkforceMyShiftsComponent, canActivate: [featureGuard], data: { anyFeatures: ['bcp-staff-rota', 'bcp-attendance-tracking'], featureName: 'Staff Rota & Shift Management', tab: 'shifts' } },
      { path: 'workforce/workspace/shifts/:id', component: WorkforceShiftDetailComponent, canActivate: [featureGuard], data: { anyFeatures: ['bcp-staff-rota', 'bcp-attendance-tracking'], featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/workspace/my-shifts/:id', component: WorkforceShiftDetailComponent, canActivate: [featureGuard], data: { anyFeatures: ['bcp-staff-rota', 'bcp-attendance-tracking'], featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/workspace/open-shifts', component: WorkforceMyShiftsComponent, canActivate: [featureGuard], data: { anyFeatures: ['bcp-staff-rota', 'bcp-attendance-tracking'], featureName: 'Staff Rota & Shift Management', tab: 'open-shifts' } },
      { path: 'workforce/workspace/timesheets', component: WorkforceMyShiftsComponent, canActivate: [featureGuard], data: { anyFeatures: ['bcp-staff-rota', 'bcp-attendance-tracking'], featureName: 'Staff Rota & Shift Management', tab: 'timesheets' } },
      { path: 'workforce/workspace/leave', component: WorkforceMyShiftsComponent, canActivate: [featureGuard], data: { anyFeatures: ['bcp-staff-rota', 'bcp-attendance-tracking'], featureName: 'Staff Rota & Shift Management', tab: 'leave' } },
      { path: 'workforce/workspace/documents', component: WorkforceMyShiftsComponent, canActivate: [featureGuard], data: { anyFeatures: ['bcp-staff-rota', 'bcp-attendance-tracking'], featureName: 'Staff Rota & Shift Management', tab: 'documents' } },
      { path: 'workforce/workspace/messages', component: WorkforceMyMessagesComponent, canActivate: [featureGuard], data: { anyFeatures: ['bcp-staff-rota', 'bcp-attendance-tracking'], featureName: 'Staff Rota & Shift Management' } },
      { path: 'workforce/workspace/availability', component: WorkforceMyShiftsComponent, canActivate: [featureGuard], data: { anyFeatures: ['bcp-staff-rota', 'bcp-attendance-tracking'], featureName: 'Staff Rota & Shift Management', tab: 'availability' } },
      { path: 'workforce/workspace/reminders', component: WorkforceMyShiftsComponent, canActivate: [featureGuard], data: { anyFeatures: ['bcp-staff-rota', 'bcp-attendance-tracking'], featureName: 'Staff Rota & Shift Management', tab: 'reminders' } },
      { path: 'workforce/workspace/clock', component: WorkforceClockComponent, canActivate: [featureGuard], data: { anyFeatures: ['bcp-staff-rota', 'bcp-attendance-tracking'], featureName: 'Staff Rota & Shift Management' } },
      { path: 'attendance/workspace', redirectTo: 'attendance/workspace/clock', pathMatch: 'full' },
      { path: 'attendance/workspace/clock', component: WorkforceClockComponent, canActivate: [featureGuard], data: { anyFeatures: ['bcp-attendance-tracking', 'bcp-staff-rota'], featureName: 'Attendance & Check-In' } },

      // Legacy Aliases
      { path: 'groups/console', redirectTo: 'committees/console/dashboard', pathMatch: 'full' },
      { path: 'groups/workspace', redirectTo: 'committees/workspace/my', pathMatch: 'full' },
      { path: 'groups', redirectTo: 'committees/console/dashboard', pathMatch: 'full' },
      { path: 'groups/workspace', component: GroupsDirectoryComponent },
      { path: 'groups', component: GroupsComponent },

      // 4. Configuration & Identity (Console Only)
      { path: 'settings/console', component: SettingsComponent, data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'CmsStudioManager'] } },
      { path: 'settings/console/general', component: GeneralSettingsComponent, data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager'] } },
      { path: 'settings/console/general/email', component: GeneralSettingsComponent, data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager'] } },
      { path: 'settings/console/general/currency', component: GeneralSettingsComponent, data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager'] } },
      { path: 'settings/console/custom-domain', component: CustomDomainComponent, data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'CmsStudioManager'] } },
      { path: 'settings/custom-domain', redirectTo: 'settings/console/custom-domain', pathMatch: 'full' },
      { path: 'admin/custom-domain', redirectTo: 'settings/console/custom-domain', pathMatch: 'full' },
      { path: 'settings', component: SettingsComponent, data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager', 'CmsStudioManager'] } },
      { path: 'identity/console', component: IdentityDashboardComponent, data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager'] } },
      { path: 'identity/console/dashboard', component: IdentityDashboardComponent, data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager'] } },
      { path: 'identity/console/roles', component: IdentityRolesComponent, data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager'] } },
      { path: 'identity/console/invitations', component: IdentityInvitationsComponent, data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager'] } },
      { path: 'identity/console/invitations/create', component: IdentityInvitationCreateComponent, data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager'] } },
      { path: 'identity/console/audit-logs', component: IdentityAuditLogsComponent, data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager'] } },
      { path: 'identity/console/error-codes', loadComponent: () => import('./pages/admin/identity/identity-error-codes.component').then(m => m.IdentityErrorCodesComponent), data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager'] } },
      { path: 'admin/identity/error-codes', redirectTo: 'identity/console/error-codes', pathMatch: 'full' },
      { path: 'identity/console/policies', component: IdentityPoliciesComponent, data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager'] } },
      { path: 'identity/console/account', component: IdentityAccountComponent, data: { roles: ['SuperAdmin', 'Admin', 'IdentityManager'] } },
      { path: 'identity', redirectTo: 'identity/console/dashboard', pathMatch: 'full' },

      // 5. CMS Studio Suite, Manage Forms, My Templates, & UI Marketplace (Console Only)
      { path: 'content/console/forms', component: FormsListComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/forms/create', component: FormBuilderComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/forms/edit/:id', component: FormBuilderComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/forms/:formKey/submissions', component: FormSubmissionsComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'surveys/console', loadComponent: () => import('./pages/admin/surveys/surveys-console.component').then(m => m.SurveysConsoleComponent), data: { roles: ['SuperAdmin', 'Admin', 'FormManager'] } },
      { path: 'admin/forms', redirectTo: 'content/console/forms', pathMatch: 'full' },
      { path: 'content/console/templates/import', component: ImportWebsiteTemplateComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/templates/create', redirectTo: 'content/console/templates/visuals', pathMatch: 'full' },
      { path: 'content/console/templates/visuals', component: TemplateVisualsComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/templates/visuals/:id', component: TemplateVisualsComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'templates/visuals', redirectTo: 'content/console/templates/visuals', pathMatch: 'full' },
      { path: 'templates/visuals/:id', redirectTo: 'content/console/templates/visuals/:id' },
      { path: 'content/console/templates/maintenance', component: TemplateMaintenanceComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/templates', component: MyTemplatesComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'admin/templates', redirectTo: 'content/console/templates', pathMatch: 'full' },
      { path: 'content/console/marketplace', component: MarketplaceComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'admin/marketplace', redirectTo: 'content/console/marketplace', pathMatch: 'full' },
      { path: 'content/console', component: CmsDashboardComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/pages', component: WebPagesComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/pages/create', component: WebPageEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/pages/details/:id', component: WebPageDetailsComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/pages/edit/:id', component: WebPageEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/pages/delete/:id', component: WebPageDeleteComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/categories', component: WebCategoriesComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/categories/create', component: WebCategoryEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/categories/edit/:id', component: WebCategoryEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/categories/delete/:id', component: WebCategoryDeleteComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/sections', component: PageSectionsComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/sections/create', component: PageSectionEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/sections/details/:id', component: PageSectionDetailsComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/sections/edit/:id', component: PageSectionEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/sections/delete/:id', component: PageSectionDeleteComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/sections/lists/create', component: PageSectionListEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/sections/lists/edit/:id', component: PageSectionListEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/sections/lists/delete/:id', component: PageSectionListDeleteComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/blogs', component: BlogsManagementComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/blogs/create', component: BlogEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/blogs/edit/:id', component: BlogEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/blogs/delete/:id', component: BlogDeleteComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/blog-categories', component: BlogCategoriesManagementComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/blog-categories/delete/:id', component: BlogCategoryDeleteComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/files', component: FileManagerComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'content/console/file-manager', redirectTo: 'content/console/files', pathMatch: 'full' },

      // 6. Store Studio Suite (Console Only, strictly feature-gated by bcp-store-ecommerce)
      { path: 'store/console', title: 'Live Overview', component: StoreDashboardComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/statistics', title: 'Statistical Analysis', loadComponent: () => import('./pages/admin/store/store-statistics.component').then(m => m.StoreStatisticsComponent), canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/product-analytics', title: 'Product Analytics', loadComponent: () => import('./pages/admin/store/store-product-analytics.component').then(m => m.StoreProductAnalyticsComponent), canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/customer-analytics', title: 'Customer Statistics', loadComponent: () => import('./pages/admin/store/store-customer-analytics.component').then(m => m.StoreCustomerAnalyticsComponent), canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/products', title: 'Products & Inventory', component: ProductsListComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/inventory', title: 'Inventory & Stock Movements', loadComponent: () => import('./pages/admin/store/store-inventory.component').then(m => m.StoreInventoryComponent), canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/inventory/create', title: 'Add Inventory Purchase', loadComponent: () => import('./pages/admin/store/store-inventory-form.component').then(m => m.StoreInventoryFormComponent), canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/inventory/edit/:id', title: 'Edit Inventory Purchase', loadComponent: () => import('./pages/admin/store/store-inventory-form.component').then(m => m.StoreInventoryFormComponent), canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/inventory/details/:id', title: 'Inventory Purchase Details', loadComponent: () => import('./pages/admin/store/store-inventory-details.component').then(m => m.StoreInventoryDetailsComponent), canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/account-balance', title: 'Account Balance (Cash & Bank)', loadComponent: () => import('./pages/admin/store/store-account-balance.component').then(m => m.StoreAccountBalanceComponent), canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/expenses', title: 'Expenses & Recurring Bills', loadComponent: () => import('./pages/admin/store/store-expenses.component').then(m => m.StoreExpensesComponent), canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/expenses/create', title: 'Add Expense', loadComponent: () => import('./pages/admin/store/store-expense-form.component').then(m => m.StoreExpenseFormComponent), canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/products/create', title: 'Create Product', component: ProductCreateComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/products/details/:id', title: 'Product Details', component: ProductDetailsComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/products/edit/:id', title: 'Edit Product', component: ProductEditComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/products/delete/:id', title: 'Delete Product', component: ProductDeleteComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/categories', title: 'Product Categories', component: ProductCategoriesComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/categories/create', title: 'Create Category', component: ProductCategoryEditComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/categories/edit/:id', title: 'Edit Category', component: ProductCategoryEditComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/categories/delete/:id', title: 'Delete Category', component: ProductCategoryDeleteComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/orders', title: 'Live Orders', component: StoreOrdersPosComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'StoreCashier', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store', mode: 'orders' } },
      { path: 'store/console/pos', title: 'Counter POS', loadComponent: () => import('./pages/admin/store/store-counter-pos.component').then(m => m.StoreCounterPosComponent), canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'StoreCashier', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/kitchen', title: 'Kitchen Display', loadComponent: () => import('./pages/admin/store/store-kitchen.component').then(m => m.StoreKitchenComponent), canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'StoreCashier', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/orders/details/:id', title: 'Order Details', component: ProductOrderDetailsComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'StoreCashier', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/customers', title: 'Store Customers', component: StoreCustomersComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/coupons', title: 'Coupons & Discounts', component: StoreCouponsComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/transactions', title: 'Store Transactions', component: ProductTransactionsComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'store/console/settings', title: 'Store Settings', component: StoreSettingsComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      // Legacy /products/console aliases (feature-gated for zero regression)
      { path: 'products/console', title: 'Products & Inventory', component: ProductsListComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'products/console/create', title: 'Create Product', component: ProductCreateComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'products/console/details/:id', title: 'Product Details', component: ProductDetailsComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'products/console/edit/:id', title: 'Edit Product', component: ProductEditComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'products/console/delete/:id', title: 'Delete Product', component: ProductDeleteComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'products/console/categories', title: 'Product Categories', component: ProductCategoriesComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'products/console/categories/create', title: 'Create Category', component: ProductCategoryEditComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'products/console/categories/edit/:id', title: 'Edit Category', component: ProductCategoryEditComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'products/console/categories/delete/:id', title: 'Delete Category', component: ProductCategoryDeleteComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'products/console/queues', title: 'Fulfillment Queues', component: ProductQueuesComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'products/console/orders', title: 'Store Orders & POS', component: ProductOrdersComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'StoreCashier', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'products/console/orders/details/:id', title: 'Order Details', component: ProductOrderDetailsComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'StoreCashier', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },
      { path: 'products/console/transactions', title: 'Store Transactions', component: ProductTransactionsComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin', 'StoreManager', 'CommerceManager', 'CmsManager'], feature: 'bcp-store-ecommerce', featureName: 'Store' } },

      // 7. Suite 13: Billing, Features & Subscriptions (Console Only)
      { path: 'billing/features', component: BillingConsoleComponent, data: { tab: 'features', roles: ['SuperAdmin', 'Admin'] } },
      { path: 'billing/subscriptions', component: BillingConsoleComponent, data: { tab: 'subscriptions', roles: ['SuperAdmin', 'Admin'] } },
      { path: 'billing/invoices/:id', component: BillingConsoleComponent, data: { tab: 'invoice-detail', roles: ['SuperAdmin', 'Admin'] } },
      { path: 'billing/paymentmethod', redirectTo: 'billing/subscriptions', pathMatch: 'full' },
      { path: 'billing/payment-methods', redirectTo: 'billing/subscriptions', pathMatch: 'full' },
      { path: 'billing/plans', redirectTo: 'billing/features', pathMatch: 'full' },
      { path: 'billing/console', redirectTo: 'billing/features', pathMatch: 'full' },
      { path: 'billing/invoices', redirectTo: 'billing/subscriptions', pathMatch: 'full' },
      { path: 'billing', redirectTo: 'billing/features', pathMatch: 'full' },

      // Feature Not Available / Subscription Required In-Shell Route
      { path: 'feature-unavailable', component: FeatureUnavailableComponent },
      { path: 'feature-not-available', redirectTo: 'feature-unavailable', pathMatch: 'full' },

      // Suite 11: Workstation Supervisor & Application Gatekeeper (bcp-workspace)
      { path: 'workspace/stations', component: WorkstationsConsoleComponent, canActivate: [featureGuard], data: { roles: ['SuperAdmin', 'Admin'], feature: 'bcp-workspace', featureName: 'Workspace (Desktop only)' } },
      { path: 'workspace/security', redirectTo: 'users/workspace/security', pathMatch: 'full' },
      { path: 'workspace/profile', redirectTo: 'users/workspace/profile', pathMatch: 'full' },
      { path: 'workspace/account', redirectTo: 'users/workspace/account', pathMatch: 'full' },
      // Legacy Notification & Deep Link aliases
      { path: 'dashboard/cms/forms', redirectTo: 'content/console/forms', pathMatch: 'full' },
      { path: 'dashboard/cms', redirectTo: 'content/console/forms', pathMatch: 'full' },
      { path: 'workforce/my-shifts', redirectTo: 'workforce/workspace/my-shifts', pathMatch: 'full' },
      { path: 'dashboard/commerce/orders', redirectTo: 'products/console/orders', pathMatch: 'full' },
      { path: 'dashboard/committees', redirectTo: 'committees/workspace/my', pathMatch: 'full' },
      { path: 'admin/workspace/stations', redirectTo: 'workspace/stations', pathMatch: 'full' },
      { path: 'admin/workspace', redirectTo: 'workspace/stations', pathMatch: 'full' },

      // 8. Backwards Compatibility Redirects for legacy /admin routes
      { path: 'admin/products', redirectTo: 'products/console', pathMatch: 'full' },
      { path: 'admin/dashboard', redirectTo: 'dashboard/console', pathMatch: 'full' },
      { path: 'admin/users/dashboard', redirectTo: 'users/console/dashboard', pathMatch: 'full' },
      { path: 'admin/users/list', redirectTo: 'users/console/list', pathMatch: 'full' },
      { path: 'admin/users/create', redirectTo: 'users/console/create', pathMatch: 'full' },
      { path: 'admin/users/details/:id', redirectTo: 'users/console/details/:id', pathMatch: 'full' },
      { path: 'admin/users/edit/:id', redirectTo: 'users/console/edit/:id', pathMatch: 'full' },
      { path: 'admin/users/categories', redirectTo: 'users/console/categories', pathMatch: 'full' },
      { path: 'admin/users/registration-form', redirectTo: 'users/console/registration-form', pathMatch: 'full' },
      { path: 'admin/users/settings', redirectTo: 'users/console/settings', pathMatch: 'full' },
      { path: 'admin/users/kpi', redirectTo: 'users/console/kpi', pathMatch: 'full' },
      { path: 'admin/users/activity', redirectTo: 'users/console/activity', pathMatch: 'full' },
      { path: 'admin/groups', redirectTo: 'groups/console', pathMatch: 'full' },
      { path: 'admin/settings', redirectTo: 'settings/console', pathMatch: 'full' },
      { path: 'admin/content/pages/create', redirectTo: 'content/console/pages/create', pathMatch: 'full' },
      { path: 'admin/content/pages/edit/:id', component: WebPageEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'admin/content/pages/details/:id', component: WebPageDetailsComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'admin/content/pages/delete/:id', component: WebPageDeleteComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'admin/content/pages', redirectTo: 'content/console/pages', pathMatch: 'full' },
      { path: 'admin/content/categories/create', redirectTo: 'content/console/categories/create', pathMatch: 'full' },
      { path: 'admin/content/categories/edit/:id', component: WebCategoryEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'admin/content/categories/delete/:id', component: WebCategoryDeleteComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'admin/content/categories', redirectTo: 'content/console/categories', pathMatch: 'full' },
      { path: 'admin/content/sections/create', redirectTo: 'content/console/sections/create', pathMatch: 'full' },
      { path: 'admin/content/sections/details/:id', component: PageSectionDetailsComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'admin/content/sections/edit/:id', component: PageSectionEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'admin/content/sections/delete/:id', component: PageSectionDeleteComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'admin/content/sections/lists/create', redirectTo: 'content/console/sections/lists/create', pathMatch: 'full' },
      { path: 'admin/content/sections/lists/edit/:id', component: PageSectionListEditComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'admin/content/sections/lists/delete/:id', component: PageSectionListDeleteComponent, data: { roles: ['SuperAdmin', 'Admin', 'CmsStudioManager', 'CmsManager'] } },
      { path: 'admin/content/sections', redirectTo: 'content/console/sections', pathMatch: 'full' },
      { path: 'admin/content', redirectTo: 'content/console', pathMatch: 'full' },
      { path: 'admin', redirectTo: 'dashboard/console', pathMatch: 'full' },
      { path: 'portal', redirectTo: 'dashboard/workspace', pathMatch: 'full' },
      { path: 'portal/dashboard', redirectTo: 'dashboard/workspace', pathMatch: 'full' }
    ]
  },
  // Dynamic Public Website Content Routes
  { path: 'form-success', title: 'Thank You! Submission Received', loadComponent: () => import('./pages/public/form-success.component').then(m => m.FormSuccessComponent) },
  { path: 'page/:slug', component: LandingComponent },
  { path: 'blog', component: LandingComponent },
  { path: 'blog/:id', component: LandingComponent },
  { path: ':slug', component: LandingComponent },
  {
    path: '**',
    redirectTo: ''
  }
];
