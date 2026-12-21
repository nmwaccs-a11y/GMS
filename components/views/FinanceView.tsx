'use client';

import { ParchiRegister, ParchiReport } from './ParchiView';
import { AccountsView } from './FinanceRegisters';
import { MoneyEntriesView, SupplierPaymentDialog } from './MoneyEntriesView';
import { EditRecordDialog, EditRegisterButton } from './EditRegisterButton';


import React, { useMemo, useState } from 'react';
import { ArrowRight, ChevronDown, ChevronRight, Lock, Pencil, Plus } from '@/components/ui/icons';
import { useErp } from '@/lib/erp-store';
import { REPAIR_INCOME_CODE, financialAccountType, journalProfit, postedProfitAndLoss, stockReconciliation } from '@/lib/posted-reports';
import { agedBalances, partyActivity, partyReconciliation, partyStatement } from '@/lib/party-ledger';
import { ReversePostingButton } from './ReversePostingButton';
import { IconAction } from '@/components/ui/IconAction';
import { canAccessEntryCollection } from '@/lib/entry-edits';
import { PeriodButton, PeriodNote, filterByPeriod, inPeriod, periodLabel, useListPeriod } from '@/components/ui/PeriodFilter';
import { factoryDate } from '@/lib/procurement';
import {
  formatPKR,
  formatQty,
  getRolePermissions,
} from '@/lib/erp-engine';
import {
  Card,
  PageHeader,
  PageTabs,
  StatusLabel,
  inputClass,
  secondaryBtnClass,
} from '@/components/ui/Primitives';
import { PrimaryButton } from '@/components/ui/Glass';
import { cn } from '@/lib/utils';

export function FinanceView() {
  const {
    data,
    route,
    navigate,
    role,
    markPnlReviewed,
  } = useErp();

  const perms = getRolePermissions(role);
  const [drillRowId, setDrillRowId] = useState<string | null>(null);
  const [agingTab, setAgingTab] = useState<'ar' | 'ap'>('ar');

  const accountTypes = new Map(data.accounts.map(account => [account.code, account.type]));
  // Reports open on the current month; any year, month, day or range can be chosen, or all dates up to today.
  const [period, setPeriod] = useListPeriod('finance_reports');
  const today = factoryDate();
  const reportRange = useMemo(() => period ?? { start: '0001-01-01', end: today }, [period, today]);
  const [paying, setPaying] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState('');
  const canEditVouchers = canAccessEntryCollection('payments', role);
  const [voucherPeriod, setVoucherPeriod] = useListPeriod('finance:payments');
  const [ledgerPeriod, setLedgerPeriod] = useListPeriod('finance:general_ledger');
  const periodButton = <PeriodButton period={period} onChange={setPeriod} label="Report dates" className="[&>button]:h-9 [&>button]:min-h-9" />;
  const pnl = useMemo(() => postedProfitAndLoss(data, reportRange.start, reportRange.end), [data, reportRange]);
  const [statementId, setStatementId] = useState('');
  const [agingDate, setAgingDate] = useState('');

  if (route.subpage === 'accounts') return <AccountsView />;
  if (route.subpage === 'expenses') return <MoneyEntriesView />;
  if (route.subpage === 'parchi') return <ParchiRegister key={(route.selectedId ?? '') + (route.filter ?? '')} />;
  if (route.subpage === 'parchi_report') return <ParchiReport />;

  if (route.subpage === 'payments') {
    const unpaidTheka = data.accounts.find(account => account.code === '2110')?.balance ?? 0;
    const { shown: vouchers, hidden: hiddenVouchers } = filterByPeriod(data.payments, voucherPeriod, payment => payment.date);
    const thekaVouchers = vouchers.filter(payment => payment.payeeType === 'thursday_theka');
    const paidTheka = thekaVouchers.reduce((sum, payment) => sum + payment.amount, 0);
    const unreconciledCount = thekaVouchers.filter(payment => !payment.reconciled).length;

    return (
      <div className="space-y-5">
        <PageHeader
          title="Supplier & payroll payments"
          subtitle="Money paid to suppliers and Thursday piecework crews, and whether each payment is reconciled."
          actions={<>
            <button type="button" onClick={() => navigate('hr_payroll', 'thursday_theka')} className={secondaryBtnClass}>
              Open Thursday Theka Desk
            </button>
            {perms.canViewAccountsCogs && <PrimaryButton type="button" onClick={() => setPaying(true)}>
              <Plus className="size-4" aria-hidden="true" /> Record supplier payment
            </PrimaryButton>}
          </>}
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 tabular-nums">
          <Card className="p-4">
            <div className="text-xs text-fg-3">Thursday Theka Payable (Open Liability)</div>
            <div className="text-xl font-semibold text-warning mt-1 tabular-nums">
              {perms.canViewPayrollTotals ? formatPKR(unpaidTheka) : 'Restricted'}
            </div>
            <div className="text-[11px] text-fg-4 mt-0.5">Account 2110 · Pending Cash/Bank Payout</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-fg-3">Thursday Theka Payouts · {periodLabel(voucherPeriod)}</div>
            <div className="text-xl font-semibold text-[var(--erp-success)] mt-1 tabular-nums">
              {perms.canViewPayrollTotals ? formatPKR(paidTheka) : 'Restricted'}
            </div>
            <div className="text-[11px] text-fg-4 mt-0.5">{unreconciledCount ? unreconciledCount + ' awaiting reconciliation' : 'All recorded payouts reconciled'}</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-fg-3">Total Payment Vouchers</div>
            <div className="text-xl font-semibold text-fg dark:text-white mt-1 tabular-nums">
              {vouchers.length}
            </div>
            <div className="text-[11px] text-fg-4 mt-0.5">Suppliers + Thursday Theka crews</div>
          </Card>
        </div>

        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3.5">
            <div>
              <h2 className="text-[14px] font-semibold">Payment vouchers</h2>
              <p className="text-xs text-fg-3">{vouchers.length} {vouchers.length === 1 ? 'voucher' : 'vouchers'} · {periodLabel(voucherPeriod)}</p>
            </div>
            <PeriodButton period={voucherPeriod} onChange={setVoucherPeriod} label="Payment dates" />
          </div>
          <PeriodNote period={voucherPeriod} hidden={hiddenVouchers} noun="payment voucher" onShowAll={() => setVoucherPeriod(null)} className="border-b border-line px-5 py-2" />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[56rem] text-left text-[13px] tabular-nums">
              <thead className="bg-surface-2 text-[11.5px] text-fg-3 dark:bg-surface">
                <tr>
                  <th scope="col" className="px-5 py-2.5 font-medium">Voucher</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Paid to</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Paid for</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Method</th>
                  <th scope="col" className="px-4 py-2.5 font-medium">Status</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-medium">Amount</th>
                  <th scope="col" className="w-24 px-4 py-2.5 text-right font-medium"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {!vouchers.length && <tr><td colSpan={7} className="px-5 py-10 text-center text-fg-3">No payment vouchers in {periodLabel(voucherPeriod)}.</td></tr>}
                {vouchers.map((pv) => {
                  // Theka vouchers name the batches they pay in brackets; show them on their own line.
                  const [reference, batches] = pv.linkedRef.split(/ \((.*)\)$/);
                  const canReverse = pv.payeeType === 'supplier' && !pv.reconciled && !pv.reversal;
                  return (
                    <tr key={pv.id} className="align-middle transition-colors hover:bg-surface-2/60">
                      <td className="px-5 py-3">
                        <div className="font-mono text-xs font-semibold">{pv.voucherNo}</div>
                        <div className="text-[11px] text-fg-4">{pv.date}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-fg">{pv.payeeName}</div>
                        <div className="text-[11px] text-fg-4">{pv.payeeType === 'thursday_theka' ? 'Thursday piecework crew' : 'Supplier'}</div>
                      </td>
                      <td className="max-w-72 px-4 py-3">
                        <div className="font-mono text-xs text-[var(--accent-ink)]">{reference}</div>
                        {batches && <div className="mt-0.5 text-[11px] leading-4 text-fg-4">Batches {batches}</div>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-xs">{pv.method}</td>
                      <td className="whitespace-nowrap px-4 py-3">
                        {pv.reversal ? <StatusLabel status="reversed" label={'Reversed · ' + pv.reversal.number} />
                          : pv.reconciled ? <StatusLabel status="matched" label="Reconciled" />
                            : <StatusLabel status="pending" label="Not reconciled" />}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right font-semibold">
                        {pv.payeeType === 'thursday_theka' && !perms.canViewPayrollTotals ? 'Restricted' : formatPKR(pv.amount)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-0.5">
                          {canEditVouchers && <IconAction icon={Pencil} label={'Edit ' + pv.voucherNo} hint="Edit voucher"
                            className="text-fg-3 hover:bg-surface-3 hover:text-fg" iconClassName="motion-safe:transition-transform motion-safe:group-hover:-rotate-12"
                            onClick={() => setEditingVoucher(pv.id)} />}
                          {canReverse && <ReversePostingButton kind="supplier_payment" reference={pv.voucherNo} iconOnly />}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        {paying && <SupplierPaymentDialog close={() => setPaying(false)} />}
        {editingVoucher && <EditRecordDialog collection="payments" recordId={editingVoucher}
          reference={data.payments.find(payment => payment.id === editingVoucher)?.voucherNo ?? ''} onClose={() => setEditingVoucher('')} />}
      </div>
    );
  }

  // =========================================================================
  // SUBPAGE: GENERAL LEDGER
  // =========================================================================
  if (route.subpage === 'general_ledger') {
    const ledgerEntries = data.journalEntries.filter(entry => inPeriod(entry.date, ledgerPeriod));
    return (
      <div className="space-y-5">
        <PageHeader
          title="General ledger"
          subtitle="See accounting entries created by purchases, production, payroll, and sales."
          actions={<PeriodButton period={ledgerPeriod} onChange={setLedgerPeriod} label="Entry dates" className="[&>button]:h-9 [&>button]:min-h-9" />}
        />
        <PeriodNote period={ledgerPeriod} hidden={data.journalEntries.length - ledgerEntries.length} noun="journal entry" onShowAll={() => setLedgerPeriod(null)} className="-mt-3" />
        <div className="space-y-3">
          {!ledgerEntries.length && <Card className="p-8 text-center text-[13px] text-fg-3">No journal entries in {periodLabel(ledgerPeriod)}.</Card>}
          {ledgerEntries.map((je) => (
            <Card key={je.id} className="overflow-hidden">
              <div className="px-5 py-3 bg-surface-2 dark:bg-surface border-b border-line dark:border-line flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono font-semibold text-fg dark:text-white">
                    {je.entryNo}
                  </span>
                  <span className="font-mono text-[var(--accent-ink)]">{je.sourceRef}</span>
                  <span className="text-fg-2 dark:text-fg-3">{je.description}</span>
                </div>
                <span className="font-mono text-fg-4">{je.date}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <tbody className="divide-y divide-[#F4F4F8] dark:divide-line">
                    {je.lines.map((l, idx) => (
                      <tr key={idx}>
                        <td className="py-2 px-5 font-mono text-fg-4 w-24">{l.accountCode}</td>
                        <td className="py-2 px-3 font-medium text-fg dark:text-white">
                          {l.accountName}
                        </td>
                        <td className="py-2 px-4 text-right w-36 whitespace-nowrap tabular-nums">
                          {l.debit > 0 ? formatPKR(l.debit) : '—'}
                        </td>
                        <td className="py-2 px-5 text-right w-36 text-fg-2 dark:text-fg-3 whitespace-nowrap tabular-nums">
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
      { id: 'raw_material', label: 'Raw Materials & Parts' },
      { id: 'subassembly', label: 'WIP / Sub-assemblies' },
      { id: 'finished_good', label: 'Finished Products' },
      { id: 'recoverable_scrap', label: 'Recoverable Scrap' },
    ];
    const reconciliation = stockReconciliation(data, reportRange.end);
    const value = (id: string) => (reconciliation.rows.get(id)?.value ?? 0) / 100;
    const grandTotal = [...reconciliation.rows.values()].reduce((sum, row) => sum + row.value, 0) / 100;

    return (
      <div className="space-y-5">
        <PageHeader
          title="Stock value"
          subtitle={'Inventory as of ' + reportRange.end}
          actions={periodButton}
        />
        <Card className="overflow-hidden">
          <h2 className="px-4 py-3 font-semibold">Stock and general ledger as of {reportRange.end}</h2>
          <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Stock reconciliation table">
            <table className="w-full min-w-[560px] text-sm">
              <thead><tr>
                <th scope="col" className="px-4 py-3 text-left font-medium">Account</th>
                {['Stock value', 'Ledger balance', 'Difference'].map(label =>
                  <th key={label} scope="col" className="px-4 py-3 text-right font-medium">{label}</th>)}
              </tr></thead>
              <tbody>{reconciliation.accounts.map(row => <tr key={row.code}>
                <th scope="row" className="px-4 py-3 text-left font-medium">{row.name}</th>
                <td className="whitespace-nowrap px-4 py-3 text-right">{formatPKR(row.stock)}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right">{formatPKR(row.ledger)}</td>
                <td className={cn('whitespace-nowrap px-4 py-3 text-right font-semibold', row.difference !== 0 && 'text-[var(--erp-danger)]')}>
                  {formatPKR(row.difference)}
                </td>
              </tr>)}</tbody>
            </table>
          </div>
        </Card>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 tabular-nums">
          {buckets.map((b) => {
            const list = data.items.filter((i) => i.role === b.id);
            const sum = list.reduce((s, i) => s + value(i.id), 0);
            const pct = grandTotal > 0 ? Math.round((sum / grandTotal) * 100) : 0;
            return (
              <Card key={b.id} className="p-5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-fg dark:text-white">{b.label}</div>
                  <span className="text-xs font-semibold tabular-nums text-accent-ink">{pct}%</span>
                </div>
                <div className="text-2xl font-semibold text-fg dark:text-white mt-2 tabular-nums">
                  {formatPKR(sum)}
                </div>
                <div className="mt-3 space-y-1.5 border-t border-line dark:border-line pt-3 text-xs">
                  {list.map((it) => (
                    <div key={it.id} className="flex justify-between">
                      <span className="text-fg-2 dark:text-fg-3 truncate pr-3">
                        {it.sku} · {formatQty(reconciliation.rows.get(it.id)?.quantity ?? 0, it.baseUnit)}
                      </span>
                      <span className="font-medium tabular-nums">
                        {formatPKR(value(it.id))}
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
    return (
      <div className="space-y-5">
        <PageHeader
          title="Cost of goods sold"
          subtitle={`Posted invoice costs and production cost entries from ${reportRange.start} to ${reportRange.end}.`}
          actions={
            <>
            {periodButton}
            <button
              type="button"
              onClick={() => navigate('reports', 'profit_loss')}
              className={secondaryBtnClass}
            >
              View profit &amp; loss
            </button>
            </>
          }
        />

        <Card className="p-4">
          <h2 className="font-semibold">COGS composition as posted</h2>
          <dl className="mt-2 grid gap-2 sm:grid-cols-3 tabular-nums">
            {([
              ['Materials and freight', pnl.directMaterialCogs], ['Sub-assembly labour', pnl.directWindingLaborCogs],
              ['Final assembly labour', pnl.directAssemblyLaborCogs], ['Overhead', pnl.otherCogs],
              ['Scrap credit', pnl.factoryWastageCogs], ['Product cost not split', pnl.unclassifiedCogs],
              ['Production variances', pnl.productionVarianceCogs], ['Stock count differences', pnl.countVarianceCogs],
              ['Warranty & repair cost', pnl.repairCogs], ['Total COGS', pnl.totalCogs],
            ] as const).filter(([label, amount]) => amount || label === 'Total COGS')
              .map(([label, amount]) => <div key={label}><dt className="text-sm">{label}</dt><dd className="font-semibold">{formatPKR(amount)}</dd></div>)}
          </dl>
        </Card>

        {/* Per-Invoice COGS Table */}
        <Card className="overflow-hidden">
          <div className="px-5 py-4 border-b border-line dark:border-line">
            <h2 className="text-sm font-semibold">Posted sales and cost entries</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] tabular-nums">
              <thead className="bg-surface-2 dark:bg-surface text-[11.5px] text-fg-3 border-b border-line dark:border-line">
                <tr>
                  <th className="py-3 px-5 font-medium">Posting reference</th>
                  <th className="py-3 px-4 font-medium text-right">Net Sales</th>
                  <th className="py-3 px-4 font-medium text-right">Recognized COGS</th>
                  <th className="py-3 px-4 font-medium text-right">Gross Profit</th>
                  <th className="py-3 px-5 font-medium text-right">Margin %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line dark:divide-line">
                {data.journalEntries.filter(entry => inPeriod(entry.date, period)).flatMap(entry => {
                  const amounts = journalProfit(entry, accountTypes);
                  const net = amounts.sales / 100;
                  const cogs = amounts.cogs / 100;
                  if (!net && !cogs) return [];
                  return [<tr key={entry.id}>
                    <td className="py-3 px-5"><strong>{entry.sourceRef}</strong> · {entry.date}{entry.relatedRef && <div>{entry.relatedRef}</div>}</td>
                    <td className="py-3 px-4 text-right">{formatPKR(net)}</td>
                    <td className="py-3 px-4 text-right">{formatPKR(cogs)}</td>
                    <td className="py-3 px-4 text-right">{formatPKR((amounts.sales - amounts.cogs) / 100)}</td>
                    <td className="py-3 px-5 text-right">{net > 0 ? ((net - cogs) / net * 100).toFixed(1) + '%' : '—'}</td>
                  </tr>];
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
    if (!perms.canViewAccountsCogs) return <Card className="p-6">Party balances are available to accounts users.</Card>;
    const asOf = agingDate || reportRange.end;
    const parties = agingTab === 'ar' ? data.dealers : data.suppliers;
    const activity = partyActivity(data, agingTab);
    const reconciliation = partyReconciliation(data, agingTab, asOf, activity);
    const statement = statementId ? partyStatement(activity.get(statementId) ?? [], reportRange.start <= asOf ? reportRange.start : asOf, asOf) : undefined;
    return <div className="space-y-5">
      <PageHeader title="Customer & supplier aging" subtitle={'Balances as of ' + asOf} actions={<>
        <label className="flex items-center gap-2"><span className="shrink-0">As of</span><input type="date" className={inputClass}
          value={asOf} onChange={event => setAgingDate(event.target.value)} /></label>
        <PeriodButton period={period} onChange={value => { setPeriod(value); setAgingDate(''); }} label="Report dates" className="[&>button]:h-9 [&>button]:min-h-9" />
      </>} />
      <PageTabs label="Party ledger type" active={agingTab} onChange={id => { setAgingTab(id as 'ar' | 'ap'); setStatementId(''); }}
        tabs={[{ id: 'ar', label: 'Customers' }, { id: 'ap', label: 'Suppliers' }]} />
      <Card className="p-4 text-sm tabular-nums">
        <h2 className="font-semibold">Party balances compared with the general ledger</h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-3">
          {[
            { label: 'Party statements', amount: reconciliation.subtotal },
            { label: 'Control account', amount: reconciliation.control },
            { label: 'Unreconciled', amount: reconciliation.difference },
          ].map(({ label, amount }) => <div key={label} className="rounded-lg bg-[var(--erp-register-hover)] px-3 py-2.5">
            <dt className="text-[var(--erp-chart-caption)]">{label}</dt>
            <dd className={cn('font-semibold tabular-nums', label === 'Unreconciled' && amount !== 0 && 'text-[var(--erp-danger)]')}>{formatPKR(amount)}</dd>
          </div>)}
        </dl>
        {reconciliation.undatedSettlements > 0 && <p>Imported settlements with unverified dates {formatPKR(reconciliation.undatedSettlements)}. Historical aging is provisional for these amounts.</p>}
      </Card>
      <Card>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={agingTab === 'ar' ? 'Customer aging table' : 'Supplier aging table'}>
        <table className="w-full min-w-[640px] text-sm tabular-nums">
          <thead><tr>{['Party', 'Current', '1–30 overdue', '31+ overdue', 'Credits / unapplied', 'Balance'].map(label => <th key={label} className="px-4 py-3 text-right first:text-left">{label}</th>)}</tr></thead>
          <tbody>{parties.map(party => {
            const invoices = agingTab === 'ar' ? data.salesInvoices.filter(invoice => invoice.dealerId === party.id && invoice.status === 'posted')
              : data.purchaseInvoices.filter(invoice => invoice.supplierId === party.id);
            const balances = agedBalances(invoices, activity.get(party.id) ?? [], asOf);
            return <tr key={party.id}>
              <td className="px-4 py-3"><button type="button" className="min-h-9 text-left font-medium text-[var(--accent-ink)] underline underline-offset-4"
                aria-pressed={statementId === party.id} onClick={() => setStatementId(party.id)}>{party.name}</button></td>
              {[balances.current, balances.upTo30, balances.over30, balances.credits, balances.total].map((amount, index) => <td key={index} className="px-4 py-3 text-right">{formatPKR(amount)}</td>)}
            </tr>;
          })}</tbody>
        </table>
        </div>
      </Card>
      {statement && <Card className="space-y-3 p-4">
        <h2 className="font-semibold">{parties.find(party => party.id === statementId)?.name} statement</h2>
        <p className="text-sm">Opening {formatPKR(statement.opening)} · Closing {formatPKR(statement.closing)}</p>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Statement entries">
        <table className="w-full min-w-[640px] text-sm tabular-nums">
          <thead><tr>{['Date', 'Reference', 'Entry', 'Charge', 'Settlement / credit', 'Running balance'].map(label => <th key={label} className="text-left px-2 py-2">{label}</th>)}</tr></thead>
          <tbody>{statement.lines.map(line => <tr key={line.id}>
            <td className="p-2">{line.date}</td><td className="p-2">{line.reference}</td><td className="p-2">{line.description}</td>
            <td className="p-2">{line.amount > 0 ? formatPKR(line.amount) : '—'}</td><td className="p-2">{line.amount < 0 ? formatPKR(-line.amount) : '—'}</td><td className="p-2">{formatPKR(line.balance)}</td>
          </tr>)}</tbody>
        </table>
        </div>
      </Card>}
    </div>;
  }

  // =========================================================================
  // DEFAULT & PRIORITY SUBPAGE: PROFIT & LOSS STATEMENT WITH DRILL-DOWN
  // =========================================================================
  if (!perms.canViewAccountsCogs) {
    return (
      <Card className="p-10 text-center space-y-2">
        <Lock className="w-6 h-6 mx-auto text-[var(--accent-ink)]" />
        <h2 className="text-base font-semibold">Financial Statements Restricted</h2>
        <p className="text-xs text-fg-3 max-w-md mx-auto">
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
      note: 'Product sales on posted invoices, less returns',
    },
    ...(pnl.repairIncome ? [{
      id: 'repair',
      label: 'Repair charges',
      amount: pnl.repairIncome,
      type: 'subtotal',
      drill: 'repair',
      note: 'Damage invoices billed to customers for damage they caused',
    }] : []),
    {
      id: 'cogs',
      label: 'Cost of goods sold (COGS)',
      amount: -pnl.totalCogs || 0,
      type: 'subtotal',
      drill: 'cogs',
      note: [
        'Products sold ' + formatPKR(pnl.productCogs),
        pnl.repairCogs ? 'warranty & repairs ' + formatPKR(pnl.repairCogs) : '',
        pnl.productionVarianceCogs || pnl.countVarianceCogs ? 'variances ' + formatPKR(pnl.productionVarianceCogs + pnl.countVarianceCogs) : '',
      ].filter(Boolean).join(' · '),
    },
    {
      id: 'gp',
      label: 'Gross profit',
      amount: pnl.grossProfit,
      type: 'highlight',
      drill: null,
      note: `${pnl.repairIncome ? 'Sales and repair charges' : 'Sales'} minus the cost of goods sold · ${pnl.grossMarginPct}% margin`,
    },
    {
      id: 'opex',
      label: 'Operating expenses',
      amount: -pnl.operatingExpenses || 0,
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
    ? data.journalEntries.filter(entry => inPeriod(entry.date, period)).filter(entry => entry.lines.some(line => {
      const type = financialAccountType(accountTypes, line.accountCode);
      return drillCategory === 'sales' ? type === 'Revenue' && line.accountCode !== REPAIR_INCOME_CODE : drillCategory === 'repair' ? line.accountCode === REPAIR_INCOME_CODE
        : drillCategory === 'cogs' ? type === 'COGS' : type === 'Expense';
    }))
    : [];

  return (
    <div className="space-y-5">
      <PageHeader
        title="Profit & loss"
        subtitle="See what the factory earned after the cost of the goods it sold and other expenses."
        actions={
          <>
            {periodButton}
            <button
              type="button"
              onClick={() => {
                markPnlReviewed();
                navigate('reports', 'cogs');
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
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-4 dark:border-line sm:px-5">
            <h2 className="text-[15px] font-semibold text-fg dark:text-white">
              Profit breakdown (PKR)
            </h2>
            <span className="text-xs text-fg-4">Select a line with an arrow to see related entries.</span>
          </div>

          <div className="divide-y divide-line dark:divide-line tabular-nums">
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
                    clickable ? 'cursor-pointer hover:bg-surface-2 dark:hover:bg-surface' : 'cursor-default',
                    row.type === 'highlight' && 'bg-surface-2 dark:bg-surface',
                    row.type === 'total' && 'border-t border-line bg-accent-soft text-fg [&_.erp-pnl-amount]:text-accent-ink',
                    isSelected && 'bg-[var(--accent-soft)]'
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-semibold">
                      {clickable &&
                        (isSelected ? (
                          <ChevronDown className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-fg-4" />
                        ))}
                      <span>{row.label}</span>
                    </div>
                    <div
                      className={cn(
                        'text-[11px] mt-0.5',
                        'text-fg-3'
                      )}
                    >
                      {row.note}
                    </div>
                  </div>
                  <div
                    className={cn(
                      'erp-pnl-amount text-sm font-semibold tabular-nums whitespace-nowrap',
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
          <h2 className="text-[15px] font-semibold text-fg dark:text-white">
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
                  className="p-3 rounded-xl border border-line dark:border-line bg-surface-2 dark:bg-surface text-xs space-y-1.5"
                >
                  <div className="flex justify-between font-mono font-semibold">
                    <span>{je.entryNo}</span>
                    <span className="text-[var(--accent-ink)]">{je.sourceRef}</span>
                  </div>
                  <div className="text-fg-2 dark:text-fg-3">{je.description}</div>
                  <div className="pt-1 border-t border-line dark:border-line space-y-0.5 tabular-nums">
                    {je.lines.map((l, idx) => (
                      <div key={idx} className="flex justify-between items-center gap-2 text-[11px]">
                        <span className="truncate text-fg-3">{l.accountName}</span>
                        <span className="whitespace-nowrap shrink-0 tabular-nums">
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
