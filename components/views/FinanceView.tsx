'use client';

import { AccountsView, CashbookView } from './FinanceRegisters';
import { EditRegisterButton } from './EditRegisterButton';

import { SearchableDropdown } from '@/components/ui/SearchableDropdown';

import React, { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronRight, Lock } from 'lucide-react';
import { useErp } from '@/lib/erp-store';
import { recordsInPeriod, REPORT_PERIODS } from '@/lib/erp-periods';
import type { PeriodId } from '@/lib/erp-types';
import {
  computeProfitAndLoss,
  formatPKR,
  formatQty,
  getRolePermissions,
} from '@/lib/erp-engine';
import {
  Card,
  PageHeader,
  PageTabs,
  StatusLabel,
  primaryBtnClass,
  secondaryBtnClass,
} from '@/components/ui/Primitives';
import { cn } from '@/lib/utils';

export function FinanceView() {
  const {
    data,
    route,
    navigate,
    role,
    period,
    setPeriod,
    markPnlReviewed,
  } = useErp();

  const perms = getRolePermissions(role);
  const [drillRowId, setDrillRowId] = useState<string | null>(null);
  const [agingTab, setAgingTab] = useState<'ar' | 'ap'>('ar');

  const pnl = useMemo(
    () =>
      computeProfitAndLoss({
        invoices: recordsInPeriod(data.salesInvoices, period),
        salesReturns: recordsInPeriod(data.salesReturns ?? [], period),
        runs: recordsInPeriod(data.productionRuns, period),
        expenses: recordsInPeriod(data.expenses, period),
      }),
    [data.expenses, data.productionRuns, data.salesInvoices, data.salesReturns, period]
  );

  if (route.subpage === 'accounts') return <AccountsView />;
  if (route.subpage === 'expenses') return <CashbookView />;

  if (route.subpage === 'payments') {
    const unpaidTheka = data.accounts.find(account => account.code === '2110')?.balance ?? 0;
    const thekaVouchers = data.payments.filter(payment => payment.payeeType === 'thursday_theka');
    const paidTheka = thekaVouchers.reduce((sum, payment) => sum + payment.amount, 0);
    const unreconciledCount = thekaVouchers.filter(payment => !payment.reconciled).length;

    return (
      <div className="space-y-5">
        <PageHeader
          title="Payments"
          subtitle="Check which supplier and payroll payments have been recorded."
          actions={
            <button
              type="button"
              onClick={() => navigate('hr_payroll', 'thursday_theka')}
              className={secondaryBtnClass}
            >
              Open Thursday Theka Desk
            </button>
          }
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 tabular-nums">
          <Card className="p-4">
            <div className="text-xs text-[#71717A]">Thursday Theka Payable (Open Liability)</div>
            <div className="text-xl font-mono font-semibold text-[#B45309] mt-1">
              {perms.canViewPayrollTotals ? formatPKR(unpaidTheka) : 'Restricted'}
            </div>
            <div className="text-[11px] text-[#8A8A96] mt-0.5">Account 2110 · Pending Cash/Bank Payout</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-[#71717A]">Thursday Theka Payouts Recorded</div>
            <div className="text-xl font-mono font-semibold text-[var(--erp-success)] mt-1">
              {perms.canViewPayrollTotals ? formatPKR(paidTheka) : 'Restricted'}
            </div>
            <div className="text-[11px] text-[#8A8A96] mt-0.5">{unreconciledCount ? unreconciledCount + ' awaiting reconciliation' : 'All recorded payouts reconciled'}</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-[#71717A]">Total Payment Vouchers</div>
            <div className="text-xl font-mono font-semibold text-[#111114] dark:text-white mt-1">
              {data.payments.length}
            </div>
            <div className="text-[11px] text-[#8A8A96] mt-0.5">Suppliers + Thursday Theka crews</div>
          </Card>
        </div>

        <Card className="overflow-hidden">
          <EditRegisterButton className="border-b border-[var(--erp-card-border)] px-4 py-2.5" label="Edit payment voucher" choices={data.payments.map(payment => ({ collection: 'payments', id: payment.id, label: payment.voucherNo, detail: payment.payeeName + " · " + payment.linkedRef }))} />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] tabular-nums">
              <thead className="bg-[#FAFAFC] dark:bg-[#181A22] text-[11.5px] text-[#71717A] border-b border-[#EBEBF0] dark:border-[#242630]">
                <tr>
                  <th className="py-3 px-5 font-medium">Voucher #</th>
                  <th className="py-3 px-4 font-medium">Payee</th>
                  <th className="py-3 px-4 font-medium">Linked Reference</th>
                  <th className="py-3 px-4 font-medium">Method</th>
                  <th className="py-3 px-4 font-medium">Reconciliation</th>
                  <th className="py-3 px-5 font-medium text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F4] dark:divide-[#20222C]">
                {data.payments.map((pv) => (
                  <tr key={pv.id}>
                    <td className="py-3 px-5">
                      <div className="font-mono text-xs font-semibold">{pv.voucherNo}</div>
                      <div className="text-[11px] text-[#8A8A96]">{pv.date}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-[#111114] dark:text-white text-xs">
                        {pv.payeeName}
                      </div>
                      <div className="text-[11px] text-[#8A8A96]">
                        {pv.payeeType === 'thursday_theka' ? 'Thursday Theka Payroll' : 'Supplier AP'}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-[var(--accent-ink)]">{pv.linkedRef}</td>
                    <td className="py-3 px-4 text-xs">{pv.method}</td>
                    <td className="py-3 px-4">
                      <StatusLabel status="matched" label={pv.reconciled ? 'Reconciled' : 'Pending'} />
                    </td>
                    <td className="py-3 px-5 text-right font-mono text-xs font-semibold whitespace-nowrap">
                      {pv.payeeType === 'thursday_theka' && !perms.canViewPayrollTotals
                        ? 'Restricted'
                        : formatPKR(pv.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  }

  // =========================================================================
  // SUBPAGE: GENERAL LEDGER
  // =========================================================================
  if (route.subpage === 'general_ledger') {
    return (
      <div className="space-y-5">
        <PageHeader
          title="General ledger"
          subtitle="See accounting entries created by purchases, production, payroll, and sales."
        />
        <div className="space-y-3">
          {data.journalEntries.map((je) => (
            <Card key={je.id} className="overflow-hidden">
              <div className="px-5 py-3 bg-[#FAFAFC] dark:bg-[#181A22] border-b border-[#EBEBF0] dark:border-[#242630] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono font-semibold text-[#111114] dark:text-white">
                    {je.entryNo}
                  </span>
                  <span className="font-mono text-[var(--accent-ink)]">{je.sourceRef}</span>
                  <span className="text-[#52525B] dark:text-[#A1A1AA]">{je.description}</span>
                </div>
                <span className="font-mono text-[#8A8A96]">{je.date}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <tbody className="divide-y divide-[#F4F4F8] dark:divide-[#20222C]">
                    {je.lines.map((l, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-5 font-mono text-[#8A8A96] w-24">{l.accountCode}</td>
                        <td className="py-2 px-3 font-medium text-[#111114] dark:text-white">
                          {l.accountName}
                        </td>
                        <td className="py-2 px-4 text-right font-mono w-36 whitespace-nowrap">
                          {l.debit > 0 ? formatPKR(l.debit) : '—'}
                        </td>
                        <td className="py-2 px-5 text-right font-mono w-36 text-[#52525B] dark:text-[#A1A1AA] whitespace-nowrap">
                          {l.credit > 0 ? formatPKR(l.credit) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUBPAGE: INVENTORY VALUATION
  // =========================================================================
  if (route.subpage === 'inventory_valuation') {
    const buckets = [
      { id: 'raw_material', label: 'Raw Materials (Copper, Steel, Blades, Parts)' },
      { id: 'subassembly', label: 'WIP / Wound Motor Subassemblies' },
      { id: 'finished_good', label: 'Finished Ceiling Fans' },
      { id: 'recoverable_scrap', label: 'Recoverable Copper Scrap' },
    ];
    const grandTotal = data.items.reduce((s, i) => s + i.onHand * i.weightedAvgCost, 0);

    return (
      <div className="space-y-5">
        <PageHeader
          title="Stock value"
          subtitle="See how much the materials, motors, fans, and scrap currently in stock are worth."
        />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 tabular-nums">
          {buckets.map((b) => {
            const list = data.items.filter((i) => i.role === b.id);
            const sum = list.reduce((s, i) => s + i.onHand * i.weightedAvgCost, 0);
            const pct = grandTotal > 0 ? Math.round((sum / grandTotal) * 100) : 0;
            return (
              <Card key={b.id} className="p-5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-[#111114] dark:text-white">{b.label}</div>
                  <span className="font-mono text-xs text-[var(--accent-ink)] font-semibold">{pct}%</span>
                </div>
                <div className="text-2xl font-mono font-semibold text-[#111114] dark:text-white mt-2">
                  {formatPKR(sum)}
                </div>
                <div className="mt-3 space-y-1.5 border-t border-[#F0F0F4] dark:border-[#222531] pt-3 text-xs">
                  {list.map((it) => (
                    <div key={it.id} className="flex justify-between">
                      <span className="text-[#52525B] dark:text-[#A1A1AA] truncate pr-3">
                        {it.sku} · {formatQty(it.onHand, it.baseUnit)}
                      </span>
                      <span className="font-mono font-medium">
                        {formatPKR(it.onHand * it.weightedAvgCost)}
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
            );
          })}
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUBPAGE: COGS TRACEABILITY (Direct Winding + Assembly Labor -> Product Cost -> COGS)
  // =========================================================================
  if (route.subpage === 'cogs') {
    const windingLabor = data.productionRuns
      .filter((r) => r.stage === 'winding' && r.status === 'posted')
      .reduce((s, r) => s + r.directLaborCost, 0);
    const assemblyLabor = data.productionRuns
      .filter((r) => r.stage === 'assembly' && r.status === 'posted')
      .reduce((s, r) => s + r.directLaborCost, 0);

    return (
      <div className="space-y-5">
        <PageHeader
          title="Cost of fans sold"
          subtitle="Review posted costs by sales invoice and see material and labor costs recorded on production batches."
          actions={
            <button
              type="button"
              onClick={() => navigate('finance', 'profit_loss')}
              className={primaryBtnClass}
            >
              Open Profit &amp; Loss
            </button>
          }
        />

        {/* Visual Traceability Chain */}
        <Card className="p-5 bg-[#FAFAFC] dark:bg-[#171922]">
          <div className="text-xs font-semibold text-[var(--accent-ink)] mb-3">
            End-to-End Manufacturing Cost Flow (PKR)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-center tabular-nums">
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#14151A] border border-[#EBEBF0] dark:border-[#262833]">
              <div className="text-[11px] text-[#8A8A96]">1. Copper &amp; Parts GRN</div>
              <div className="text-sm font-mono font-semibold mt-1">
                {formatPKR(pnl.directMaterialCogs)}
              </div>
              <div className="text-xs text-[#71717A] mt-0.5">Average stock cost including freight</div>
            </div>
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#14151A] border border-[#EBEBF0] dark:border-[#262833]">
              <div className="text-[11px] text-[#8A8A96]">2. Motor Winding Theka</div>
              <div className="text-sm font-mono font-semibold mt-1 text-[var(--accent-ink)]">
                +{formatPKR(windingLabor)}
              </div>
              <div className="text-[11px] text-[#71717A] mt-0.5">PKR 165/good motor absorbed</div>
            </div>
            <div className="p-3.5 rounded-xl bg-white dark:bg-[#14151A] border border-[#EBEBF0] dark:border-[#262833]">
              <div className="text-[11px] text-[#8A8A96]">3. Fan Assembly Theka</div>
              <div className="text-sm font-mono font-semibold mt-1 text-[var(--accent-ink)]">
                +{formatPKR(assemblyLabor)}
              </div>
              <div className="text-[11px] text-[#71717A] mt-0.5">PKR 120/good fan absorbed</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#111114] dark:bg-white text-white dark:text-[#111114]">
              <div className="text-[11px] opacity-75">4. Recognized Invoice COGS</div>
              <div className="text-sm font-mono font-semibold mt-1">
                {formatPKR(pnl.totalCogs)}
              </div>
              <div className="text-[11px] opacity-75 mt-0.5">Matched to dealer sales</div>
            </div>
          </div>
        </Card>

        {/* Per-Invoice COGS Table */}
        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EBEBF0] dark:border-[#242630]">
            <h2 className="text-sm font-semibold">Cost and margin by invoice</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] tabular-nums">
              <thead className="bg-[#FAFAFC] dark:bg-[#181A22] text-[11.5px] text-[#71717A] border-b border-[#EBEBF0] dark:border-[#242630]">
                <tr>
                  <th className="py-3 px-5 font-medium">Invoice / Stock Issue</th>
                  <th className="py-3 px-4 font-medium text-right">Net Sales</th>
                  <th className="py-3 px-4 font-medium text-right">Recognized COGS</th>
                  <th className="py-3 px-4 font-medium text-right">Gross Profit</th>
                  <th className="py-3 px-5 font-medium text-right">Margin %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F4] dark:divide-[#20222C]">
                {data.salesInvoices.filter(inv => inv.status === 'posted').map((inv) => {
                  const gp = inv.totalAmount - inv.totalCogs;
                  const pct = inv.totalAmount > 0 ? Math.round((gp / inv.totalAmount) * 1000) / 10 : 0;
                  return (
                    <tr key={inv.id}>
                      <td className="py-3 px-5">
                        <span className="font-mono text-xs font-semibold">{inv.invoiceNumber}</span>
                        <span className="text-xs text-[#8A8A96]"> · {inv.stockIssueRef}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs whitespace-nowrap">{formatPKR(inv.totalAmount)}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs whitespace-nowrap">{formatPKR(inv.totalCogs)}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-[var(--erp-success)] whitespace-nowrap">
                        {formatPKR(gp)}
                      </td>
                      <td className="py-3 px-5 text-right font-mono text-xs font-semibold whitespace-nowrap">{pct}%</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  }

  // =========================================================================
  // SUBPAGE: RECEIVABLES & PAYABLES AGING
  // =========================================================================
  if (route.subpage === 'receivables_payables') {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Money owed"
          subtitle="Check what dealers owe the factory, what the factory owes suppliers, and how long balances have been due."
        />

        <PageTabs
          active={agingTab}
          onChange={(id) => setAgingTab(id as 'ar' | 'ap')}
          tabs={[
            { id: 'ar', label: 'What dealers owe', count: data.dealers.length },
            { id: 'ap', label: 'What we owe suppliers', count: data.suppliers.length },
          ]}
        />

        <Card className="overflow-hidden">
          {agingTab === 'ar' ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] tabular-nums">
                <thead className="bg-[#FAFAFC] dark:bg-[#181A22] text-[11.5px] text-[#71717A] border-b border-[#EBEBF0] dark:border-[#242630]">
                  <tr>
                    <th className="py-3 px-5 font-medium">Dealer</th>
                    <th className="py-3 px-4 font-medium text-right">Current</th>
                    <th className="py-3 px-4 font-medium text-right">1–30 Days</th>
                    <th className="py-3 px-4 font-medium text-right">31+ Overdue</th>
                    <th className="py-3 px-5 font-medium text-right">Total due from dealers</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F4] dark:divide-[#20222C]">
                  {data.dealers.map((d) => {
                    const current = Math.max(0, d.outstandingBalance - d.overdueAmount);
                    const d30 = Math.round(d.overdueAmount * 0.65);
                    const d60 = d.overdueAmount - d30;
                    return (
                      <tr key={d.id}>
                        <td className="py-3 px-5 font-medium">{d.name}</td>
                        <td className="py-3 px-4 text-right font-mono text-xs whitespace-nowrap">{formatPKR(current)}</td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-[#B45309] whitespace-nowrap">{formatPKR(d30)}</td>
                        <td className="py-3 px-4 text-right font-mono text-xs text-[var(--erp-danger)] font-semibold whitespace-nowrap">
                          {formatPKR(d60)}
                        </td>
                        <td className="py-3 px-5 text-right font-mono text-xs font-semibold whitespace-nowrap">
                          {formatPKR(d.outstandingBalance)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px] tabular-nums">
                <thead className="bg-[#FAFAFC] dark:bg-[#181A22] text-[11.5px] text-[#71717A] border-b border-[#EBEBF0] dark:border-[#242630]">
                  <tr>
                    <th className="py-3 px-5 font-medium">Supplier</th>
                    <th className="py-3 px-4 font-medium text-right">Terms</th>
                    <th className="py-3 px-4 font-medium text-right">Current</th>
                    <th className="py-3 px-5 font-medium text-right">Total due to suppliers</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F4] dark:divide-[#20222C]">
                  {data.suppliers.map((s) => (
                    <tr key={s.id}>
                      <td className="py-3 px-5 font-medium">{s.name}</td>
                      <td className="py-3 px-4 text-right font-mono text-xs">{s.paymentTermsDays} days</td>
                      <td className="py-3 px-4 text-right font-mono text-xs">{formatPKR(s.payableBalance)}</td>
                      <td className="py-3 px-5 text-right font-mono text-xs font-semibold">
                        {formatPKR(s.payableBalance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    );
  }

  // =========================================================================
  // DEFAULT & PRIORITY SUBPAGE: PROFIT & LOSS STATEMENT WITH DRILL-DOWN
  // =========================================================================
  if (!perms.canViewAccountsCogs) {
    return (
      <Card className="p-10 text-center space-y-2">
        <Lock className="w-6 h-6 mx-auto text-[var(--accent-ink)]" />
        <h2 className="text-base font-semibold">Financial Statements Restricted</h2>
        <p className="text-xs text-[#71717A] max-w-md mx-auto">
          Profit &amp; Loss and gross margin visibility require Owner / Admin or Accounts Officer permissions. Switch role from the profile menu in the top bar.
        </p>
      </Card>
    );
  }

  const pnlRows = [
    {
      id: 'sales',
      label: 'Net sales',
      amount: pnl.netSales,
      type: 'header',
      drill: 'sales',
      note: 'Revenue from posted dealer invoices',
    },
    {
      id: 'cogs',
      label: 'Cost of fans sold (COGS)',
      amount: -pnl.totalCogs,
      type: 'subtotal',
      drill: 'sales',
      note: 'Stock cost recorded when the fans were sold',
    },
    {
      id: 'gp',
      label: 'Gross profit',
      amount: pnl.grossProfit,
      type: 'highlight',
      drill: null,
      note: `Sales minus the cost of fans sold · ${pnl.grossMarginPct}% of sales`,
    },
    {
      id: 'opex',
      label: 'Operating expenses',
      amount: -pnl.operatingExpenses,
      type: 'subtotal',
      drill: 'expense',
      note: 'Recorded factory and office expenses',
    },
    {
      id: 'net',
      label: pnl.netProfit < 0 ? 'Net loss' : 'Net profit',
      amount: pnl.netProfit,
      type: 'total',
      drill: null,
      note: 'Gross profit minus operating expenses',
    },
  ];

  const drillCategory = pnlRows.find((row) => row.id === drillRowId)?.drill;
  const drilledJournals = drillCategory
    ? recordsInPeriod(data.journalEntries, period).filter((entry) => entry.category === drillCategory)
    : [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Profit & loss"
        subtitle="See what the factory earned after the cost of the fans it sold and other expenses."
        actions={
          <>
            <SearchableDropdown aria-label="Reporting period" className="w-fit max-w-full" placeholder="Choose a reporting period" value={period}
              onChange={value => setPeriod(value as PeriodId)}
              options={Object.entries(REPORT_PERIODS).map(([value, option]) => ({ value, label: option.label }))} />
            <button
              type="button"
              onClick={() => {
                markPnlReviewed();
                navigate('finance', 'cogs');
              }}
              className={secondaryBtnClass}
            >
              <span>View costs by invoice</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </>
        }
      />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <Card className={cn('overflow-hidden', drillCategory ? 'xl:col-span-8' : 'xl:col-span-12')}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EBEBF0] px-4 py-4 dark:border-[#242630] sm:px-5">
            <h2 className="text-[15px] font-semibold text-[#111114] dark:text-white">
              Profit breakdown (PKR)
            </h2>
            <span className="text-xs text-[#8A8A96]">Select a line with an arrow to see related entries.</span>
          </div>

          <div className="divide-y divide-[#F0F0F4] dark:divide-[#20222C] tabular-nums">
            {pnlRows.map((row) => {
              const clickable = Boolean(row.drill);
              const isSelected = row.id === drillRowId;
              return (
                <button
                  key={row.id}
                  type="button"
                  disabled={!clickable}
                  aria-expanded={clickable ? isSelected : undefined}
                  onClick={() => {
                    if (row.drill) {
                      setDrillRowId(isSelected ? null : row.id);
                      markPnlReviewed();
                    }
                  }}
                  className={cn(
                    'w-full text-left px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2 transition-colors',
                    clickable ? 'cursor-pointer hover:bg-[#FAFAFC] dark:hover:bg-[#181A22]' : 'cursor-default',
                    row.type === 'highlight' && 'bg-[#FAFAFC] dark:bg-[#181A22]',
                    row.type === 'total' && 'bg-[#111114] dark:bg-white text-white dark:text-[#111114]',
                    isSelected && 'bg-[var(--accent-soft)]'
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-semibold">
                      {clickable &&
                        (isSelected ? (
                          <ChevronDown className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-[#8A8A96]" />
                        ))}
                      <span>{row.label}</span>
                    </div>
                    <div
                      className={cn(
                        'text-[11px] mt-0.5',
                        row.type === 'total' ? 'opacity-75' : 'text-[#8A8A96]'
                      )}
                    >
                      {row.note}
                    </div>
                  </div>
                  <div
                    className={cn(
                      'font-mono text-sm font-semibold whitespace-nowrap',
                      row.type === 'highlight' && 'text-[var(--erp-success)]',
                    )}
                  >
                    {row.amount < 0 ? `(${formatPKR(Math.abs(row.amount))})` : formatPKR(row.amount)}
                  </div>
                </button>
              );
            })}
          </div>
        </Card>

        {/* Right: Drill-down Posted GL Entries */}
        {drillCategory && <Card className="xl:col-span-4 p-5 space-y-3">
          <h2 className="text-[15px] font-semibold text-[#111114] dark:text-white">
            Related accounting entries
          </h2>
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-[var(--accent-ink)]">
                {drilledJournals.length
                  ? `${drilledJournals.length} ${drilledJournals.length === 1 ? 'entry' : 'entries'} in this period`
                  : 'No related entries in this period.'}
              </div>
              {drilledJournals.map((je) => (
                <div
                  key={je.id}
                  className="p-3 rounded-xl border border-[#EBEBF0] dark:border-[#262833] bg-[#FAFAFC] dark:bg-[#181A22] text-xs space-y-1.5"
                >
                  <div className="flex justify-between font-mono font-semibold">
                    <span>{je.entryNo}</span>
                    <span className="text-[var(--accent-ink)]">{je.sourceRef}</span>
                  </div>
                  <div className="text-[#52525B] dark:text-[#A1A1AA]">{je.description}</div>
                  <div className="pt-1 border-t border-[#E8E8EE] dark:border-[#262833] space-y-0.5 tabular-nums">
                    {je.lines.map((l, idx) => (
                      <div key={idx} className="flex justify-between items-center gap-2 text-[11px]">
                        <span className="truncate text-[#71717A]">{l.accountName}</span>
                        <span className="font-mono whitespace-nowrap shrink-0">
                          {l.debit > 0 ? `Debit ${formatPKR(l.debit)}` : `Credit ${formatPKR(l.credit)}`}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => navigate('finance', 'general_ledger')}
                className={cn(secondaryBtnClass, 'w-full')}
              >
                Open Full General Ledger
              </button>
            </div>
        </Card>}
      </div>
    </div>
  );
}
