# Read-Only Access Control & Sensitive PII Redaction Standards (Ozikol-BCC)

---

## 29. Read-Only User Group Enforcement & Sensitive PII Redaction (Mandatory)

Whenever a user belongs to a **Read-Only** user group (global `ReadOnly` or feature-scoped `*:ReadOnly` without Global Admin, Global Editor, or feature `:Edit` authority — e.g., Area Manager, Auditor, Observer), both **Frontend UI** and **Backend API** MUST strictly enforce read-only behavior and redact sensitive financial/tax PII.

### 1. Canonical Permission Detection
* **Frontend (Angular):** Always evaluate edit capability via `canEditFeatureScope('<featureKey>') && !isReadOnlyUser()` from `src/Ozikol-BCC.Client/src/app/core/utils/user-role.utils.ts` (never rely solely on route guards or admin layout visibility).
* **Backend (ASP.NET Core):** Always verify caller role claims (`ClaimTypes.Role` / `"role"`) server-side on every read/write endpoint that touches staff profiles, payroll, banking, or approvals. Never trust client-side button hiding alone.

### 2. Zero Mutation Controls for Read-Only Users (UI + API)
* **Hide All Save / Edit / Create / Delete / Upload / Approve Actions:**
  * Buttons such as **Save Changes**, **Save Personal Details**, **Save Employment Settings**, **Save Onboarding Responses**, **Upload Document**, **Delete**, and **Approve / Adjust Hours** MUST be hidden (`*ngIf="canEdit..."`) — never left active or clickable.
  * Form inputs, selects, and textareas on viewed profiles MUST be disabled/read-only (`[disabled]="!canEdit..."`).
  * Component mutation handlers (`save*`, `submit*`, `delete*`, `openUploadModal`) MUST include an early guard (`if (!this.canEdit...) return;`).
* **Server-Side Write Rejection (`403 Forbidden`):**
  * All `POST`, `PUT`, `PATCH`, and `DELETE` endpoints for profiles, settings, documents, and shift approvals MUST return **`403 Forbidden`** with a clear message when invoked by a Read-Only caller.
* **Permitted Read-Only Actions:**
  * Viewing records, filtering/sorting/paginating, opening read-only **Details** modals, and exporting non-redacted operational reports (PDF/Excel/Word) remain permitted.

### 3. Mandatory Sensitive Tax & Banking PII Redaction (UI + API)
Sensitive personal tax and payroll remittance fields MUST NEVER be displayed or returned over the network to Read-Only user groups:
* **Hidden in UI (`*ngIf="canEdit..."`):**
  * `National Insurance / Tax ID` (`nationalInsuranceNumber`)
  * Entire **`Direct Payroll & Banking Remittance`** section:
    * `Bank Name` (`bankName`)
    * `Account Holder Name` (`accountHolderName`)
    * `Sort Code / Bank Code` (`sortCode`)
    * `Account Number` (`accountNumber`)
* **Redacted in Backend API Responses:**
  * Profile `GET` endpoints (e.g., `GET /api/workforce/members/{userId}`) MUST set `NationalInsuranceNumber`, `BankName`, `AccountHolderName`, `SortCode`, and `AccountNumber` to `null` before returning the DTO to Read-Only callers, ensuring zero PII leakage in browser DevTools / Network inspection.

### 4. Cross-Platform Parity
* Apply the same Read-Only mutation hiding and Tax/Banking PII redaction rules consistently across **Angular Web**, **Flutter Desktop**, and **Flutter Mobile** clients.
