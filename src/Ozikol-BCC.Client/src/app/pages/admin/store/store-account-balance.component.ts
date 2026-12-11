import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { ApiService } from '../../../core/services/api.service';
import { ToastService } from '../../../core/services/toast.service';
import { canEditSubRole } from '../../../core/utils/user-role.utils';
import { PageHeaderComponent, PageHeaderButton } from '../../../shared/components/page-header/page-header.component';

@Component({
  selector: 'app-store-account-balance',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  template: `
    <div class="store-page">
      <app-page-header
        eyebrow="STORE"
        icon="account_balance"
        title="Accounting & Account Balance"
        subtitle="Measure business earnings (Online Orders + POS Sales), Inventory Purchases, Expenses, Profit/Loss, and Cash vs. Bank balances."
        [buttons]="headerButtons"
      ></app-page-header>

      <!-- Date / Period Filter Bar -->
      <div class="date-bar">
        <div class="preset-pills">
          <button type="button" class="preset-btn" [class.active]="period === 'today'" (click)="setPeriod('today')">Today (Day)</button>
          <button type="button" class="preset-btn" [class.active]="period === 'week'" (click)="setPeriod('week')">This Week</button>
          <button type="button" class="preset-btn" [class.active]="period === 'month'" (click)="setPeriod('month')">This Month</button>
          <button type="button" class="preset-btn" [class.active]="period === 'year'" (click)="setPeriod('year')">This Year</button>
          <button type="button" class="preset-btn" [class.active]="period === 'custom'" (click)="setPeriod('custom')">Custom Range</button>
        </div>
        <div class="custom-dates" *ngIf="period === 'custom'">
          <input type="date" [(ngModel)]="customStart" (change)="loadSummary()" />
          <span>to</span>
          <input type="date" [(ngModel)]="customEnd" (change)="loadSummary()" />
        </div>
        <span class="readonly-pill" *ngIf="!canEdit">Read-Only Access</span>
      </div>

      <!-- SECTION 1: BUSINESS EARNINGS & PROFIT/LOSS (CLICKABLE CARDS) -->
      <div class="section-label">Business Profit &amp; Loss Summary</div>
      <div class="pnl-grid" *ngIf="businessPnl">
        <div class="kpi-card online clickable" (click)="navigateTo('/store/console/orders')" title="Open Live Orders">
          <span class="kpi-label">Sales from Online Orders</span>
          <strong class="kpi-val">{{ currencySymbol }}{{ businessPnl.onlineSalesRevenue | number:'1.2-2' }}</strong>
          <small>{{ businessPnl.onlineSalesCount }} order(s) &middot; Click to view</small>
        </div>
        <div class="kpi-card pos clickable" (click)="navigateTo('/store/console/pos')" title="Open Counter POS">
          <span class="kpi-label">Sales from Counter POS</span>
          <strong class="kpi-val">{{ currencySymbol }}{{ businessPnl.posSalesRevenue | number:'1.2-2' }}</strong>
          <small>{{ businessPnl.posSalesCount }} sale(s) &middot; Cash {{ currencySymbol }}{{ businessPnl.posCashTotal | number:'1.2-2' }} &middot; Card {{ currencySymbol }}{{ businessPnl.posCardTotal | number:'1.2-2' }}</small>
        </div>
        <div class="kpi-card inv clickable" (click)="navigateTo('/store/console/inventory')" title="Open Inventory Purchases">
          <span class="kpi-label">Inventory Purchases</span>
          <strong class="kpi-val">-{{ currencySymbol }}{{ businessPnl.inventoryPurchasesTotal | number:'1.2-2' }}</strong>
          <small>{{ businessPnl.inventoryPurchasesCount }} purchase(s) &middot; Drawer {{ currencySymbol }}{{ businessPnl.inventoryCashTotal | number:'1.2-2' }} &middot; Bank {{ currencySymbol }}{{ businessPnl.inventoryBankTotal | number:'1.2-2' }}</small>
        </div>
        <div class="kpi-card exp clickable" (click)="navigateTo('/store/console/expenses')" title="Open Operating Expenses">
          <span class="kpi-label">Operating Expenses</span>
          <strong class="kpi-val">-{{ currencySymbol }}{{ businessPnl.operatingExpenses | number:'1.2-2' }}</strong>
          <small>{{ businessPnl.operatingExpensesCount }} expense entry(s) &middot; Click to view</small>
        </div>
        <div class="kpi-card net clickable" [class.profit]="businessPnl.isProfit" [class.loss]="!businessPnl.isProfit" (click)="scrollToSection('pnl-breakdown-card')" title="View Period Breakdown">
          <div class="net-top">
            <span class="kpi-label">Net Profit / Loss</span>
            <span class="status-pill" [class.profit]="businessPnl.isProfit" [class.loss]="!businessPnl.isProfit">
              {{ businessPnl.isProfit ? 'PROFIT' : 'LOSS' }} ({{ businessPnl.profitMarginPercent | number:'1.1-1' }}%)
            </span>
          </div>
          <strong class="kpi-val">
            {{ businessPnl.netProfitLoss >= 0 ? '+' : '-' }}{{ currencySymbol }}{{ absVal(businessPnl.netProfitLoss) | number:'1.2-2' }}
          </strong>
          <small>Earned {{ currencySymbol }}{{ businessPnl.totalEarned | number:'1.2-2' }} &minus; Costs {{ currencySymbol }}{{ businessPnl.totalCosts | number:'1.2-2' }}</small>
        </div>
      </div>

      <!-- SECTION 2: CASH & BANK LIQUID BALANCES (CLICKABLE TO FILTER LEDGER) -->
      <div class="section-label">Cash Drawer &amp; Business Bank Balances</div>
      <div class="kpi-grid" *ngIf="cashAndBank">
        <div class="kpi-card cash clickable" [class.selected-card]="ledgerAccountFilter === 'CashDrawer'" (click)="filterLedgerByAccount('CashDrawer')" title="Filter Ledger: Cash Drawer">
          <span class="kpi-label">Cash Drawer Closing Balance</span>
          <strong class="kpi-val">{{ currencySymbol }}{{ cashAndBank.closingCash | number:'1.2-2' }}</strong>
          <small>Opening {{ currencySymbol }}{{ cashAndBank.openingCash | number:'1.2-2' }} &middot; In +{{ cashAndBank.periodCashIn | number:'1.2-2' }} / Out -{{ cashAndBank.periodCashOut | number:'1.2-2' }}</small>
        </div>
        <div class="kpi-card bank clickable" [class.selected-card]="ledgerAccountFilter === 'Bank'" (click)="filterLedgerByAccount('Bank')" title="Filter Ledger: Business Bank">
          <span class="kpi-label">Business Bank Closing Balance</span>
          <strong class="kpi-val">{{ currencySymbol }}{{ cashAndBank.closingBank | number:'1.2-2' }}</strong>
          <small>Opening {{ currencySymbol }}{{ cashAndBank.openingBank | number:'1.2-2' }} &middot; In +{{ cashAndBank.periodBankIn | number:'1.2-2' }} / Out -{{ cashAndBank.periodBankOut | number:'1.2-2' }}</small>
        </div>
        <div class="kpi-card total clickable" [class.selected-card]="ledgerAccountFilter === 'All'" (click)="filterLedgerByAccount('All')" title="Show All Ledger Movements">
          <span class="kpi-label">Total Business Liquid Cash</span>
          <strong class="kpi-val">{{ currencySymbol }}{{ cashAndBank.totalBusinessCash | number:'1.2-2' }}</strong>
          <small>Combined Cash Drawer + Bank &middot; Click for all</small>
        </div>
      </div>

      <!-- SECTION 3: DAY / WEEK / MONTH BREAKDOWN -->
      <div class="card" id="pnl-breakdown-card">
        <div class="card-head-row">
          <h3>Profit &amp; Loss Breakdown</h3>
          <div class="head-controls">
            <div class="group-pills">
              <button type="button" class="gpill" [class.active]="groupBy === 'day'" (click)="setGroupBy('day')">By Day</button>
              <button type="button" class="gpill" [class.active]="groupBy === 'week'" (click)="setGroupBy('week')">By Week</button>
              <button type="button" class="gpill" [class.active]="groupBy === 'month'" (click)="setGroupBy('month')">By Month</button>
            </div>
            <button type="button" class="btn-export" (click)="exportBreakdownCsv()" [disabled]="periodBreakdown.length === 0">
              <span class="material-symbols-outlined">download</span> Export CSV
            </button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>S/N</th>
                <th>Period</th>
                <th class="num">Online Sales</th>
                <th class="num">POS Sales</th>
                <th class="num">Total Earned</th>
                <th class="num">Inventory</th>
                <th class="num">Expenses</th>
                <th class="num">Net Profit / Loss</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let row of pagedBreakdown; let idx = index">
                <td>{{ (pnlPage - 1) * pnlPageSize + idx + 1 }}</td>
                <td><strong>{{ row.label }}</strong></td>
                <td class="num">{{ currencySymbol }}{{ row.onlineSales | number:'1.2-2' }}</td>
                <td class="num">{{ currencySymbol }}{{ row.posSales | number:'1.2-2' }}</td>
                <td class="num"><strong>{{ currencySymbol }}{{ row.totalEarned | number:'1.2-2' }}</strong></td>
                <td class="num">{{ currencySymbol }}{{ row.inventoryPurchases | number:'1.2-2' }}</td>
                <td class="num">{{ currencySymbol }}{{ row.expenses | number:'1.2-2' }}</td>
                <td class="num">
                  <span class="net-pill" [class.profit]="row.netProfitLoss >= 0" [class.loss]="row.netProfitLoss < 0">
                    {{ row.netProfitLoss >= 0 ? '+' : '-' }}{{ currencySymbol }}{{ absVal(row.netProfitLoss) | number:'1.2-2' }}
                  </span>
                </td>
              </tr>
              <tr *ngIf="periodBreakdown.length === 0">
                <td colspan="8" class="empty-cell">No sales, purchases, or expenses recorded in this period.</td>
              </tr>
            </tbody>
            <tfoot *ngIf="periodBreakdown.length > 0 && businessPnl">
              <tr>
                <td></td>
                <td><strong>Total</strong></td>
                <td class="num"><strong>{{ currencySymbol }}{{ businessPnl.onlineSalesRevenue | number:'1.2-2' }}</strong></td>
                <td class="num"><strong>{{ currencySymbol }}{{ businessPnl.posSalesRevenue | number:'1.2-2' }}</strong></td>
                <td class="num"><strong>{{ currencySymbol }}{{ businessPnl.totalEarned | number:'1.2-2' }}</strong></td>
                <td class="num"><strong>{{ currencySymbol }}{{ businessPnl.inventoryPurchasesTotal | number:'1.2-2' }}</strong></td>
                <td class="num"><strong>{{ currencySymbol }}{{ businessPnl.operatingExpenses | number:'1.2-2' }}</strong></td>
                <td class="num">
                  <span class="net-pill" [class.profit]="businessPnl.isProfit" [class.loss]="!businessPnl.isProfit">
                    {{ businessPnl.netProfitLoss >= 0 ? '+' : '-' }}{{ currencySymbol }}{{ absVal(businessPnl.netProfitLoss) | number:'1.2-2' }}
                  </span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div class="pagination-bar" *ngIf="periodBreakdown.length > 0">
          <div class="page-info">
            Showing {{ (pnlPage - 1) * pnlPageSize + 1 }}–{{ minVal(pnlPage * pnlPageSize, periodBreakdown.length) }} of {{ periodBreakdown.length }}
            <label class="per-page-lbl">
              Per page:
              <select [(ngModel)]="pnlPageSize" (change)="pnlPage = 1">
                <option [ngValue]="10">10</option>
                <option [ngValue]="20">20</option>
                <option [ngValue]="50">50</option>
              </select>
            </label>
          </div>
          <div class="page-btns">
            <button type="button" [disabled]="pnlPage <= 1" (click)="pnlPage = 1">&laquo;</button>
            <button type="button" [disabled]="pnlPage <= 1" (click)="pnlPage = pnlPage - 1">&lsaquo;</button>
            <button type="button" *ngFor="let p of getPageNumbers(pnlPage, pnlTotalPages)" [class.active]="p === pnlPage" [disabled]="p === -1" (click)="p > 0 && (pnlPage = p)">
              {{ p === -1 ? '...' : p }}
            </button>
            <button type="button" [disabled]="pnlPage >= pnlTotalPages" (click)="pnlPage = pnlPage + 1">&rsaquo;</button>
            <button type="button" [disabled]="pnlPage >= pnlTotalPages" (click)="pnlPage = pnlTotalPages">&raquo;</button>
          </div>
        </div>
      </div>

      <!-- SECTION 4: RECORD CASH / BANK MOVEMENT -->
      <div class="card form-card" *ngIf="canEdit">
        <h3>Record Cash / Bank Movement</h3>
        <div class="form-grid">
          <label>Movement Type
            <select [(ngModel)]="form.transactionType">
              <option value="CashToBankDeposit">Cash-to-Bank Deposit (Drawer &rarr; Bank)</option>
              <option value="OpeningFloat">Opening Float (+)</option>
              <option value="OwnerCapital">Owner Capital Injection (+)</option>
              <option value="CustomerDeposit">Customer Deposit (+)</option>
              <option value="Withdrawal">Withdrawal / Payout (-)</option>
            </select>
          </label>
          <label *ngIf="form.transactionType !== 'CashToBankDeposit'">Account
            <select [(ngModel)]="form.account">
              <option value="CashDrawer">Cash Drawer</option>
              <option value="Bank">Business Bank</option>
            </select>
          </label>
          <label>Amount ({{ currencySymbol }})
            <input type="number" min="0.01" step="0.01" [(ngModel)]="form.amount" />
          </label>
          <label>Party / Reference
            <input type="text" [(ngModel)]="form.partyName" placeholder="Cashier, Bank Teller, Owner" />
          </label>
          <label class="full">Notes
            <input type="text" [(ngModel)]="form.notes" placeholder="Deposit slip #, float note, or adjustment reason" />
          </label>
        </div>
        <button type="button" class="btn-primary" (click)="submitTx()" [disabled]="saving">
          {{ saving ? 'Recording...' : 'Record Transaction' }}
        </button>
      </div>

      <!-- SECTION 5: CASH & BANK LEDGER -->
      <div class="card" id="cash-ledger-card">
        <div class="card-head-row">
          <h3>Cash &amp; Bank Ledger</h3>
          <div class="head-controls">
            <select [(ngModel)]="ledgerAccountFilter" (change)="ledgerPage = 1" class="filter-select">
              <option value="All">All Accounts</option>
              <option value="CashDrawer">Cash Drawer Only</option>
              <option value="Bank">Business Bank Only</option>
            </select>
            <button type="button" class="btn-export" (click)="exportLedgerCsv()" [disabled]="filteredTransactions.length === 0">
              <span class="material-symbols-outlined">download</span> Export CSV
            </button>
          </div>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>S/N</th>
                <th>Date</th>
                <th>Type</th>
                <th>Account</th>
                <th>Direction</th>
                <th class="num">Amount</th>
                <th>Party</th>
                <th>Notes</th>
                <th>By</th>
              </tr>
            </thead>
            <tbody>
              <tr *ngFor="let t of pagedTransactions; let idx = index">
                <td>{{ (ledgerPage - 1) * ledgerPageSize + idx + 1 }}</td>
                <td>{{ t.transactionDateUtc | date:'short' }}</td>
                <td><strong>{{ t.transactionType }}</strong></td>
                <td>{{ t.account }}</td>
                <td><span class="dir-pill" [class.in]="t.direction === 'In'" [class.out]="t.direction === 'Out'">{{ t.direction }}</span></td>
                <td class="num"><strong>{{ currencySymbol }}{{ t.amount | number:'1.2-2' }}</strong></td>
                <td>{{ t.partyName || '-' }}</td>
                <td>{{ t.notes || '-' }}</td>
                <td>{{ t.recordedBy || '-' }}</td>
              </tr>
              <tr *ngIf="filteredTransactions.length === 0">
                <td colspan="9" class="empty-cell">No cash/bank movements in this period.</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="pagination-bar" *ngIf="filteredTransactions.length > 0">
          <div class="page-info">
            Showing {{ (ledgerPage - 1) * ledgerPageSize + 1 }}–{{ minVal(ledgerPage * ledgerPageSize, filteredTransactions.length) }} of {{ filteredTransactions.length }}
            <label class="per-page-lbl">
              Per page:
              <select [(ngModel)]="ledgerPageSize" (change)="ledgerPage = 1">
                <option [ngValue]="10">10</option>
                <option [ngValue]="20">20</option>
                <option [ngValue]="50">50</option>
              </select>
            </label>
          </div>
          <div class="page-btns">
            <button type="button" [disabled]="ledgerPage <= 1" (click)="ledgerPage = 1">&laquo;</button>
            <button type="button" [disabled]="ledgerPage <= 1" (click)="ledgerPage = ledgerPage - 1">&lsaquo;</button>
            <button type="button" *ngFor="let p of getPageNumbers(ledgerPage, ledgerTotalPages)" [class.active]="p === ledgerPage" [disabled]="p === -1" (click)="p > 0 && (ledgerPage = p)">
              {{ p === -1 ? '...' : p }}
            </button>
            <button type="button" [disabled]="ledgerPage >= ledgerTotalPages" (click)="ledgerPage = ledgerPage + 1">&rsaquo;</button>
            <button type="button" [disabled]="ledgerPage >= ledgerTotalPages" (click)="ledgerPage = ledgerTotalPages">&raquo;</button>
          </div>
        </div>
      </div>
    </div>
  `,
  styles: [`
    .store-page { padding: 0; width: 100%; box-sizing: border-box; }
    .date-bar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 0.75rem; background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 0.75rem 1rem; margin-bottom: 1.15rem; }
    .preset-pills { display: flex; flex-wrap: wrap; gap: 0.45rem; }
    .preset-btn { padding: 0.42rem 0.85rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #f8fafc; color: #334155; font-weight: 600; font-size: 0.84rem; cursor: pointer; }
    .preset-btn.active { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
    .custom-dates { display: flex; align-items: center; gap: 0.45rem; font-size: 0.85rem; }
    .custom-dates input { padding: 0.35rem 0.55rem; border: 1px solid #cbd5e1; border-radius: 6px; }
    .readonly-pill { background: #fef3c7; color: #92400e; padding: 0.35rem 0.75rem; border-radius: 999px; font-size: 0.78rem; font-weight: 600; }

    .section-label { font-size: 0.78rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #64748b; margin: 0 0 0.55rem; }
    .pnl-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(210px, 100%), 1fr)); gap: 0.9rem; margin-bottom: 1.25rem; }
    .kpi-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr)); gap: 0.9rem; margin-bottom: 1.25rem; }
    .kpi-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 1rem; min-width: 0; transition: transform 0.12s ease, box-shadow 0.12s ease; }
    .kpi-card.clickable { cursor: pointer; }
    .kpi-card.clickable:hover { transform: translateY(-2px); box-shadow: 0 6px 16px rgba(15, 23, 42, 0.08); }
    .kpi-card.selected-card { outline: 2px solid #1d4ed8; }
    .kpi-card.online { border-left: 4px solid #0284c7; }
    .kpi-card.pos { border-left: 4px solid #7c3aed; }
    .kpi-card.inv { border-left: 4px solid #ea580c; }
    .kpi-card.exp { border-left: 4px solid #dc2626; }
    .kpi-card.net.profit { border-left: 4px solid #16a34a; background: #f0fdf4; }
    .kpi-card.net.loss { border-left: 4px solid #dc2626; background: #fef2f2; }
    .kpi-card.cash { border-left: 4px solid #16a34a; }
    .kpi-card.bank { border-left: 4px solid #2563eb; }
    .kpi-card.total { border-left: 4px solid #0f172a; }
    .net-top { display: flex; justify-content: space-between; align-items: center; gap: 0.4rem; flex-wrap: wrap; }
    .status-pill { padding: 0.18rem 0.55rem; border-radius: 999px; font-size: 0.7rem; font-weight: 800; }
    .status-pill.profit { background: #dcfce7; color: #166534; }
    .status-pill.loss { background: #fee2e2; color: #991b1b; }
    .kpi-label { display: block; font-size: 0.8rem; color: #475569; font-weight: 600; }
    .kpi-val { display: block; font-size: 1.45rem; margin: 0.25rem 0; color: #0f172a; }
    .kpi-card small { color: #64748b; font-size: 0.76rem; display: block; line-height: 1.35; }

    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 1.15rem; margin-bottom: 1.25rem; }
    .card h3 { margin: 0 0 0.85rem; font-size: 1.05rem; }
    .card-head-row { display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 0.85rem; }
    .card-head-row h3 { margin: 0; }
    .head-controls { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
    .group-pills { display: flex; gap: 0.35rem; }
    .gpill { padding: 0.35rem 0.75rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #f8fafc; color: #334155; font-weight: 600; font-size: 0.8rem; cursor: pointer; }
    .gpill.active { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
    .filter-select { padding: 0.38rem 0.65rem; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 0.82rem; background: #fff; }
    .btn-export { display: inline-flex; align-items: center; gap: 0.3rem; padding: 0.38rem 0.75rem; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; color: #0f172a; font-weight: 600; font-size: 0.8rem; cursor: pointer; }
    .btn-export:disabled { opacity: 0.45; cursor: not-allowed; }
    .btn-export .material-symbols-outlined { font-size: 17px; }

    .form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(210px, 100%), 1fr)); gap: 0.85rem; margin-bottom: 1rem; }
    .form-grid label { display: flex; flex-direction: column; gap: 0.3rem; font-size: 0.84rem; font-weight: 600; }
    .form-grid label.full { grid-column: 1 / -1; }
    .form-grid input, .form-grid select { padding: 0.5rem 0.7rem; border: 1px solid #cbd5e1; border-radius: 8px; }
    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
    th, td { text-align: left; padding: 0.65rem 0.75rem; border-bottom: 1px solid #e2e8f0; white-space: nowrap; }
    th { background: #f8fafc; color: #475569; font-weight: 600; }
    th.num, td.num { text-align: right; }
    tfoot td { background: #f8fafc; border-top: 2px solid #cbd5e1; }
    .net-pill { padding: 0.22rem 0.6rem; border-radius: 999px; font-weight: 700; font-size: 0.82rem; }
    .net-pill.profit { background: #dcfce7; color: #166534; }
    .net-pill.loss { background: #fee2e2; color: #991b1b; }
    .dir-pill { padding: 0.2rem 0.55rem; border-radius: 999px; font-size: 0.76rem; font-weight: 700; }
    .dir-pill.in { background: #dcfce7; color: #166534; }
    .dir-pill.out { background: #fee2e2; color: #991b1b; }
    .empty-cell { text-align: center; padding: 2rem; color: #64748b; }
    .btn-primary { background: #1d4ed8; color: #fff; border: none; padding: 0.55rem 1.1rem; border-radius: 8px; cursor: pointer; font-weight: 600; }

    .pagination-bar { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem; margin-top: 0.9rem; padding-top: 0.75rem; border-top: 1px solid #e2e8f0; font-size: 0.84rem; color: #475569; }
    .per-page-lbl { margin-left: 0.75rem; }
    .per-page-lbl select { border: 1px solid #cbd5e1; border-radius: 6px; padding: 0.2rem 0.45rem; }
    .page-btns { display: flex; gap: 0.3rem; flex-wrap: wrap; }
    .page-btns button { min-width: 30px; height: 30px; border: 1px solid #cbd5e1; background: #fff; border-radius: 6px; font-weight: 600; cursor: pointer; }
    .page-btns button.active { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
    .page-btns button:disabled { opacity: 0.45; cursor: not-allowed; }
  `]
})
export class StoreAccountBalanceComponent implements OnInit {
  period: 'today' | 'week' | 'month' | 'year' | 'custom' = 'month';
  groupBy: 'day' | 'week' | 'month' = 'day';
  customStart = this.formatDateInput(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  customEnd = this.formatDateInput(new Date());

  loading = false;
  saving = false;
  currencySymbol = '$';
  businessPnl: any = null;
  cashAndBank: any = null;
  periodBreakdown: any[] = [];
  transactions: any[] = [];

  // Pagination & Filter State
  pnlPage = 1;
  pnlPageSize = 20;
  ledgerPage = 1;
  ledgerPageSize = 20;
  ledgerAccountFilter: 'All' | 'CashDrawer' | 'Bank' = 'All';

  headerButtons: PageHeaderButton[] = [
    {
      text: 'Export Report',
      icon: 'download',
      action: () => this.exportBreakdownCsv()
    },
    {
      text: 'Refresh',
      icon: 'refresh',
      action: () => this.loadSummary()
    }
  ];

  form: any = {
    transactionType: 'CashToBankDeposit',
    account: 'CashDrawer',
    direction: 'In',
    amount: null,
    partyName: '',
    notes: ''
  };

  constructor(
    private api: ApiService,
    private toast: ToastService,
    private router: Router
  ) {}

  get canEdit(): boolean {
    return canEditSubRole('Store.AccountBalance');
  }

  get pnlTotalPages(): number {
    return Math.max(1, Math.ceil(this.periodBreakdown.length / this.pnlPageSize));
  }

  get pagedBreakdown(): any[] {
    const start = (this.pnlPage - 1) * this.pnlPageSize;
    return this.periodBreakdown.slice(start, start + this.pnlPageSize);
  }

  get filteredTransactions(): any[] {
    if (this.ledgerAccountFilter === 'All') return this.transactions;
    return this.transactions.filter(t => t.account === this.ledgerAccountFilter);
  }

  get ledgerTotalPages(): number {
    return Math.max(1, Math.ceil(this.filteredTransactions.length / this.ledgerPageSize));
  }

  get pagedTransactions(): any[] {
    const start = (this.ledgerPage - 1) * this.ledgerPageSize;
    return this.filteredTransactions.slice(start, start + this.ledgerPageSize);
  }

  ngOnInit(): void {
    this.loadSummary();
  }

  absVal(n: number): number {
    return Math.abs(Number(n) || 0);
  }

  minVal(a: number, b: number): number {
    return Math.min(a, b);
  }

  private formatDateInput(d: Date): string {
    const y = d.getFullYear();
    const m = `${d.getMonth() + 1}`.padStart(2, '0');
    const day = `${d.getDate()}`.padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  setPeriod(p: 'today' | 'week' | 'month' | 'year' | 'custom'): void {
    this.period = p;
    this.pnlPage = 1;
    this.ledgerPage = 1;
    this.loadSummary();
  }

  setGroupBy(g: 'day' | 'week' | 'month'): void {
    this.groupBy = g;
    this.pnlPage = 1;
    this.loadSummary();
  }

  navigateTo(path: string): void {
    this.router.navigate([path]);
  }

  scrollToSection(elementId: string): void {
    if (typeof document === 'undefined') return;
    document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  filterLedgerByAccount(account: 'All' | 'CashDrawer' | 'Bank'): void {
    this.ledgerAccountFilter = account;
    this.ledgerPage = 1;
    this.scrollToSection('cash-ledger-card');
  }

  getPageNumbers(current: number, total: number): number[] {
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const pages: number[] = [1];
    if (current > 3) pages.push(-1);
    const start = Math.max(2, current - 1);
    const end = Math.min(total - 1, current + 1);
    for (let i = start; i <= end; i++) pages.push(i);
    if (current < total - 2) pages.push(-1);
    pages.push(total);
    return pages;
  }

  loadSummary(): void {
    this.loading = true;
    const params = new URLSearchParams();
    params.set('period', this.period);
    params.set('groupBy', this.groupBy);
    if (this.period === 'custom') {
      if (this.customStart) params.set('startDate', this.customStart);
      if (this.customEnd) params.set('endDate', this.customEnd);
    }

    this.api.get<any>(`StoreAnalyticsApi/accounting/summary?${params.toString()}`).subscribe({
      next: (res) => {
        this.loading = false;
        const d = res?.data ?? res;
        this.currencySymbol = d?.currencySymbol || '$';
        this.businessPnl = d?.businessPnl || null;
        this.cashAndBank = d?.cashAndBank || null;
        this.periodBreakdown = d?.periodBreakdown || [];
        this.transactions = d?.cashBankTransactions || [];
        this.pnlPage = 1;
        this.ledgerPage = 1;
      },
      error: (err) => {
        this.loading = false;
        this.toast.error(err?.error?.message || 'Unable to load accounting summary.');
      }
    });
  }

  exportBreakdownCsv(): void {
    if (!this.periodBreakdown.length) return;
    const headers = ['S/N', 'Period', 'Online Sales', 'POS Sales', 'Total Earned', 'Inventory Purchases', 'Expenses', 'Net Profit / Loss'];
    const rows = this.periodBreakdown.map((r, i) => [
      i + 1,
      r.label,
      Number(r.onlineSales || 0).toFixed(2),
      Number(r.posSales || 0).toFixed(2),
      Number(r.totalEarned || 0).toFixed(2),
      Number(r.inventoryPurchases || 0).toFixed(2),
      Number(r.expenses || 0).toFixed(2),
      Number(r.netProfitLoss || 0).toFixed(2)
    ]);
    if (this.businessPnl) {
      rows.push([
        '',
        'TOTAL',
        Number(this.businessPnl.onlineSalesRevenue || 0).toFixed(2),
        Number(this.businessPnl.posSalesRevenue || 0).toFixed(2),
        Number(this.businessPnl.totalEarned || 0).toFixed(2),
        Number(this.businessPnl.inventoryPurchasesTotal || 0).toFixed(2),
        Number(this.businessPnl.operatingExpenses || 0).toFixed(2),
        Number(this.businessPnl.netProfitLoss || 0).toFixed(2)
      ]);
    }
    this.downloadCsv(`accounting-pnl-${this.period}-${this.groupBy}.csv`, headers, rows);
  }

  exportLedgerCsv(): void {
    const list = this.filteredTransactions;
    if (!list.length) return;
    const headers = ['S/N', 'Date', 'Type', 'Account', 'Direction', 'Amount', 'Party', 'Notes', 'By'];
    const rows = list.map((t, i) => [
      i + 1,
      t.transactionDateUtc || '',
      t.transactionType || '',
      t.account || '',
      t.direction || '',
      Number(t.amount || 0).toFixed(2),
      t.partyName || '',
      t.notes || '',
      t.recordedBy || ''
    ]);
    this.downloadCsv(`cash-bank-ledger-${this.period}.csv`, headers, rows);
  }

  private downloadCsv(filename: string, headers: string[], rows: any[][]): void {
    const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [headers.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  submitTx(): void {
    if (!this.form.amount || Number(this.form.amount) <= 0) {
      this.toast.warning('Enter a positive amount.');
      return;
    }
    this.saving = true;
    const isWithdrawal = this.form.transactionType === 'Withdrawal';
    this.api.post<any>('StoreAnalyticsApi/accounting/cash-bank', {
      transactionType: this.form.transactionType,
      account: this.form.account,
      direction: isWithdrawal ? 'Out' : 'In',
      amount: Number(this.form.amount),
      partyName: this.form.partyName,
      notes: this.form.notes
    }).subscribe({
      next: () => {
        this.saving = false;
        this.form.amount = null;
        this.form.partyName = '';
        this.form.notes = '';
        this.toast.success('Cash/Bank movement recorded.');
        this.loadSummary();
      },
      error: (err) => {
        this.saving = false;
        this.toast.error(err?.error?.message || 'Unable to record cash/bank movement.');
      }
    });
  }
}
