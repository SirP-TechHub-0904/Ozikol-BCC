# Central Dual-Terminology Standards (Ozikol-BCC)

---

## 28. Central Dual-Terminology Standard (Internal Users vs. Store Customers — Mandatory)

To eliminate terminology conflicts across multi-industry tenant organizations (e.g., Shift & Workforce agencies using **Staff**, Churches/Associations using **Members**, and Retail/Café Stores using **Customers** — including tenants that run **both** Store and Shifts simultaneously), all user-facing terminology is governed centrally from **Ozikol Central** (`MasterTenantCatalog`).

### 1. Dual-Term Source of Truth (`MasterTenantCatalog`)
Every tenant organization in `Ozikol.MasterDomain.Models.MasterTenantCatalog` carries two pairs of singular/plural terminology labels managed in **Ozikol Central** (`/centralwks/tenants/create`, `/centralwks/tenants/edit`, `/centralwks/tenants/details`):

1. **Internal People Terminology** (`InternalUserTermSingular` / `InternalUserTermPlural`, neutral fallback: `"User"` / `"Users"`):
   * Governs internal organization users (`BcpUserType.Internal = 0`), such as employees, shift workers, volunteers, admins, or association members.
   * Examples: `Staff` / `Staff` (Shift/Workforce & Café internal teams), `Member` / `Members` (Associations/Churches), `Employee` / `Employees`, `Student` / `Students`.
   * **Strict Fallback Rule**: NEVER fall back to `"Member"` / `"Members"` when terminology is unset or unresolved. The ONLY permitted fallback is `"User"` / `"Users"`.
   * **NEVER auto-pluralize in code** (e.g., `"Staff"` plural is `"Staff"`, never `"Staffs"`). Always use the explicit singular and plural fields.
2. **External Store Buyer Terminology** (`CustomerTermSingular` / `CustomerTermPlural`, defaults: `"Customer"` / `"Customers"`):
   * Governs external storefront buyers (`BcpUserType.Customer = 2` and guest orders) when the Store feature (`bcp-store-ecommerce`) is active.
   * Examples: `Customer` / `Customers`, `Client` / `Clients`, `Guest` / `Guests`.

### 2. Single `UserManager` Isolation Without Breaking URLs
* **Zero URL / Route Renaming**: Never rename existing canonical routes (`/users/console`, `/users/workspace`, `/dashboard/workspace`, `/workforce/*`) when adapting terminology. Only display labels change dynamically.
* **Zero Backend Role / Schema Renaming**: Keep internal ASP.NET Identity role keys (`SystemRoles.Member`) and existing database columns intact.
* **User Type Separation (`BcpUserType`)**:
  * `Internal = 0`: Internal organization users (Staff / Members / Admins) — governed by `InternalUserTerm*`.
  * `Guest = 1`: External invited guests.
  * `Customer = 2`: Storefront buyer accounts — governed by `CustomerTerm*`, strictly excluded from default internal User Directory queries and Workforce/Shift pickers, and restricted to Store account routes.

### 3. API Distribution & Zero-Crash Pending Migration Fallback
* `SetupApi/client-config` (`GetClientAppConfigQuery`) resolves the active tenant's terminology from `MasterTenantCatalog` and returns:
  * `internalUserTermSingular`
  * `internalUserTermPlural`
  * `customerTermSingular`
  * `customerTermPlural`
* **Defensive Schema Fallback (Rule 5)**: Reads and writes of these Central columns MUST be wrapped in defensive `try-catch` fallbacks so environments where the Master SQL migration has not yet been applied continue serving the neutral fallback (`User` / `Users`, `Customer` / `Customers`) without throwing SQL Error `207`.

### 4. Client Binding Rules (Angular Web, Flutter Desktop & Mobile)
* **Zero Hardcoded `"Member"` / `"Members"` in Core Shell UI**:
  * Core navigation sidebars (Admin Console & Personal Workspace), User Directory headings/buttons (`All <Plural>`, `Add <Singular>`, `<Singular> Directory`, `<Singular> Workspace`, `<Singular> Invitations`), and notifications MUST bind dynamically to Central terminology via `SettingsService` / `term` pipe (Angular) and `WorkspaceState` / `clientConfig` (Flutter).
* **Cross-Feature Cleanliness**:
  * Shift-only tenants configured with `Staff / Staff` MUST see **Staff** consistently across core directory and personal workspace without seeing `"Member"` or `"Customer"`.
  * Dual-feature tenants (e.g., Café running Store + Shifts) see **Staff** for internal directory/shifts and **Customers** inside Store, with zero data cross-contamination.
