import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable } from 'rxjs';
import { ApiService } from './api.service';

export interface BrandSettings {
  siteTitle: string;
  companyName?: string;
  logoUrl?: string;
  whiteLogoUrl?: string;
  primaryColor: string;
}

export interface TerminologyAliases {
  groupAlias: string;
  categoryAlias: string;
  subCategoryAlias: string;
  alumniAlias: string;
}

export interface FeatureExpirationNotice {
  featureCode: string;
  featureName: string;
  expiresAt: string;
  daysRemaining: number;
  isExpired: boolean;
  isExpiringSoon: boolean;
}

export interface FeatureFlags {
  enableChat: boolean;
  enableEVoting: boolean;
  enableGrants: boolean;
  enableAts: boolean;
  activeFeatures?: string[];
}

export interface ClientAppConfig {
  platformName: string;
  oneSignalAppId?: string;
  sentryDsn?: string;
  cloudflareTurnstileSiteKey?: string;
  isMaintenanceMode: boolean;
  maintenanceMessage?: string;
  minimumAppVersion: string;
  internalUserTermSingular: string;
  internalUserTermPlural: string;
  customerTermSingular: string;
  customerTermPlural: string;
}

export interface WorkspaceRegionalSettings {
  currencyCode: string;
  currencySymbol: string;
  operatingCountry: string;
}

@Injectable({
  providedIn: 'root'
})
export class SettingsService {
  private brandSubject = new BehaviorSubject<BrandSettings>({
    siteTitle: '',
    companyName: '',
    primaryColor: '#0050e5'
  });
  public brand$ = this.brandSubject.asObservable();

  private aliasesSubject = new BehaviorSubject<TerminologyAliases>({
    groupAlias: 'Group',
    categoryAlias: 'Category',
    subCategoryAlias: 'Sub-Category',
    alumniAlias: 'Member'
  });
  public aliases$ = this.aliasesSubject.asObservable();

  private featuresSubject = new BehaviorSubject<FeatureFlags>({
    enableChat: true,
    enableEVoting: true,
    enableGrants: true,
    enableAts: true,
    activeFeatures: []
  });
  public features$ = this.featuresSubject.asObservable();

  private expirationsSubject = new BehaviorSubject<FeatureExpirationNotice[]>([]);
  public expirations$ = this.expirationsSubject.asObservable();

  private clientConfigSubject = new BehaviorSubject<ClientAppConfig>({
    platformName: 'Business Command Center',
    isMaintenanceMode: false,
    minimumAppVersion: '1.0.0',
    internalUserTermSingular: localStorage.getItem('central_term_user_singular') || 'User',
    internalUserTermPlural: localStorage.getItem('central_term_user_plural') || 'Users',
    customerTermSingular: localStorage.getItem('central_term_customer_singular') || 'Customer',
    customerTermPlural: localStorage.getItem('central_term_customer_plural') || 'Customers'
  });
  public clientConfig$ = this.clientConfigSubject.asObservable();

  private regionalSubject = new BehaviorSubject<WorkspaceRegionalSettings>({
    currencyCode: 'NGN',
    currencySymbol: '₦',
    operatingCountry: 'NG'
  });
  public regional$ = this.regionalSubject.asObservable();

  constructor(private api: ApiService) {}

  public loadSettings(): void {
    // 0. Load Central Master Dynamic Client Config & Dual-Terminology (Rule 28)
    this.api.get<any>('SetupApi/client-config').subscribe({
      next: (res) => {
        if (res && res.isSuccess && res.data) {
          const normalized: ClientAppConfig = {
            ...res.data,
            internalUserTermSingular: res.data.internalUserTermSingular?.trim() || 'User',
            internalUserTermPlural: res.data.internalUserTermPlural?.trim() || 'Users',
            customerTermSingular: res.data.customerTermSingular?.trim() || 'Customer',
            customerTermPlural: res.data.customerTermPlural?.trim() || 'Customers'
          };
          localStorage.setItem('central_term_user_singular', normalized.internalUserTermSingular);
          localStorage.setItem('central_term_user_plural', normalized.internalUserTermPlural);
          localStorage.setItem('central_term_customer_singular', normalized.customerTermSingular);
          localStorage.setItem('central_term_customer_plural', normalized.customerTermPlural);
          this.clientConfigSubject.next(normalized);
        }
      },
      error: (err) => console.warn('Using neutral fallback client config.', err)
    });

    // 1. Load Database Brand Settings
    this.api.get<any>('SettingsApi/brand').subscribe({
      next: (res) => {
        if (res && res.isSuccess && res.data) {
          this.brandSubject.next({
            siteTitle: res.data.siteTitle || res.data.organizationDisplayName || res.data.companyName || '',
            companyName: res.data.companyName || res.data.organizationDisplayName || '',
            logoUrl: res.data.companyLogoUrl || res.data.logoUrl,
            whiteLogoUrl: res.data.companyWhiteLogoUrl || res.data.whiteLogoUrl,
            primaryColor: res.data.primaryColor || '#0050e5'
          });
        }
      },
      error: (err) => console.warn('Using default neutral brand settings.', err)
    });

    // 2. Load Database Terminology Aliases
    this.api.get<any>('SettingsApi/aliases').subscribe({
      next: (res) => {
        if (res && res.isSuccess && res.data) {
          this.aliasesSubject.next({
            groupAlias: res.data.groupAlias || 'Group',
            categoryAlias: res.data.categoryAlias || 'Category',
            subCategoryAlias: res.data.subCategoryAlias || 'Sub-Category',
            alumniAlias: res.data.alumniAlias || 'Member'
          });
        }
      },
      error: (err) => console.warn('Using default terminology aliases.', err)
    });

    // 3. Load Database Feature Flags & Central Entitlements
    this.api.get<any>('SettingsApi/features').subscribe({
      next: (res) => {
        if (res && res.isSuccess && res.data) {
          this.featuresSubject.next({
            enableChat: res.data.enableChat ?? true,
            enableEVoting: res.data.enableEVoting ?? true,
            enableGrants: res.data.enableGrants ?? true,
            enableAts: res.data.enableAts ?? true,
            activeFeatures: res.data.activeFeatures || []
          });
        }
      },
      error: (err) => console.warn('Using default feature flags.', err)
    });

    // 4. Load Database Currency & Operating Country Defaults
    this.api.get<any>('SettingsApi/currency').subscribe({
      next: (res) => {
        if (res && res.isSuccess && res.data) {
          const code = res.data.currencyCode || 'NGN';
          const defaultCountry = code === 'NGN' ? 'NG' : (code === 'USD' ? 'US' : (code === 'GBP' ? 'GB' : 'NG'));
          this.regionalSubject.next({
            currencyCode: code,
            currencySymbol: res.data.currencySymbol || (code === 'NGN' ? '₦' : '$'),
            operatingCountry: (res.data.operatingCountry && (code !== 'NGN' || res.data.operatingCountry !== 'GB'))
              ? res.data.operatingCountry
              : defaultCountry
          });
        }
      },
      error: (err) => console.warn('Using default regional settings.', err)
    });
  }

  /**
   * Loads upcoming capability expiration notices.
   * Strictly intended for BCC Administrators.
   */
  public loadFeatureExpirations(): void {
    this.api.get<any>('SettingsApi/feature-expirations').subscribe({
      next: (res) => {
        if (res && res.isSuccess && Array.isArray(res.data)) {
          this.expirationsSubject.next(res.data);
        }
      },
      error: () => this.expirationsSubject.next([])
    });
  }

  /**
   * Checks whether a specific modular capability is currently active for the tenant.
   */
  public isFeatureActive(featureCode: string): boolean {
    const flags = this.featuresSubject.value;
    if (!flags.activeFeatures || flags.activeFeatures.length === 0) {
      return true; // Unrestricted default
    }
    return flags.activeFeatures.includes(featureCode);
  }

  public get currentAliases(): TerminologyAliases {
    return this.aliasesSubject.value;
  }

  public get currentBrand(): BrandSettings {
    return this.brandSubject.value;
  }

  public get currentFeatures(): FeatureFlags {
    return this.featuresSubject.value;
  }

  public get currentRegional(): WorkspaceRegionalSettings {
    return this.regionalSubject.value;
  }

  public get currentExpirations(): FeatureExpirationNotice[] {
    return this.expirationsSubject.value;
  }

  /**
   * Returns the centrally governed tenant configuration including Dual-Terminology labels.
   */
  public get currentClientConfig(): ClientAppConfig {
    return this.clientConfigSubject.value;
  }

  /**
   * Singular internal user terminology label from Ozikol Central (neutral fallback: "User").
   */
  public get userTermSingular(): string {
    return this.clientConfigSubject.value.internalUserTermSingular || 'User';
  }

  /**
   * Plural internal user terminology label from Ozikol Central (neutral fallback: "Users").
   */
  public get userTermPlural(): string {
    return this.clientConfigSubject.value.internalUserTermPlural || 'Users';
  }

  /**
   * Singular external Store buyer terminology label from Ozikol Central (fallback: "Customer").
   */
  public get customerTermSingular(): string {
    return this.clientConfigSubject.value.customerTermSingular || 'Customer';
  }

  /**
   * Plural external Store buyer terminology label from Ozikol Central (fallback: "Customers").
   */
  public get customerTermPlural(): string {
    return this.clientConfigSubject.value.customerTermPlural || 'Customers';
  }
}
