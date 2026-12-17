'use client';

import { useState } from 'react';
import { Banknote, CalendarClock, Clock, Printer, TriangleAlert, Users, Wallet, WhatsApp } from '@/components/ui/icons';
import { Card, EmptyState, PageHeader, PageTabs, RegisterSearch, RegisterToolbar, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { IconAction } from '@/components/ui/IconAction';
import { CustomerPaymentForm } from './CustomerPaymentsView';
import { CollectionDetail } from './CollectionDetail';
import { PurchasePrintPreview } from './PurchasePrintPreview';
import { useErp } from '@/lib/erp-store';
import { DEFAULT_FACTORY_DETAILS } from '@/lib/erp-seed';
import { collectionStatusLabel, collectionSummary, collectionsByCustomer, pendingCollections, DUE_SOON_DAYS, type CollectionRow } from '@/lib/collections';
import { collectionDays } from '@/lib/sales';
import { purchaseMoney as money, type PurchaseDocument } from '@/lib/print-purchase';
import { salesInvoiceDocument } from '@/lib/print-sales';
import { factoryDate } from '@/lib/procurement';
import { cn } from '@/lib/utils';

const filters = [
  { id: 'all', label: 'All' },
  { id: 'overdue', label: 'Overdue' },
  { id: 'due_soon', label: 'Due in ' + DUE_SOON_DAYS + ' days' },
  { id: 'upcoming', label: 'Later' },
] as const;
type Filter = (typeof filters)[number]['id'];

const statusClass: Record<CollectionRow['status'], string> = {
  overdue: 'bg-danger-soft text-danger',
  due_today: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  due_soon: 'bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  upcoming: 'bg-surface-3 text-fg-2',
};

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const showDate = (date: string) => dateFormat.format(new Date(date + 'T00:00:00Z'));

function matchesFilter(row: CollectionRow, filter: Filter) {
  if (filter === 'all') return true;
  if (filter === 'due_soon') return row.status === 'due_soon' || row.status === 'due_today';
  return row.status === filter;
}

/** Money customers still owe on posted sales invoices, grouped by customer, with what is overdue first. */
export function CollectionsView() {
  const { data, route, navigate } = useErp();
  const today = factoryDate();
  const initial = filters.some(entry => entry.id === route.filter) ? route.filter as Filter : 'all';
  const [filter, setFilter] = useState<Filter>(initial);
  const [search, setSearch] = useState('');
  const [preview, setPreview] = useState<PurchaseDocument | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [payment, setPayment] = useState<{ customerId: string; invoiceNumber: string; amount?: number } | 'new' | null>(null);
  const rows = pendingCollections(data, today);
  const summary = collectionSummary(rows);
  const dealers = new Map(data.dealers.map(dealer => [dealer.id, dealer]));
  const query = search.trim().toLowerCase();
  const visible = rows.filter(row => matchesFilter(row, filter) && (!query || [row.reference, dealers.get(row.customerId)?.name, dealers.get(row.customerId)?.city, dealers.get(row.customerId)?.code]
    .join(' ').toLowerCase().includes(query)));
  const groups = collectionsByCustomer(visible);
  const choose = (next: Filter) => { setFilter(next); navigate('sales', 'payment_collections', next === 'all' ? undefined : { filter: next }); };

  const tiles = [
    { id: 'all' as const, label: 'To collect', value: summary.total, note: summary.count + (summary.count === 1 ? ' invoice' : ' invoices') + ' · ' + summary.customers + (summary.customers === 1 ? ' customer' : ' customers'), icon: Wallet, tone: '' },
    { id: 'overdue' as const, label: 'Overdue', value: summary.overdue, note: summary.overdueCount ? summary.overdueCount + ' past their due date' : 'Nothing overdue', icon: TriangleAlert, tone: summary.overdue ? 'text-danger' : '' },
    { id: 'due_soon' as const, label: 'Due in ' + DUE_SOON_DAYS + ' days', value: summary.dueSoon, note: summary.dueSoonCount ? summary.dueSoonCount + ' to follow up this week' : 'Nothing due this week', icon: CalendarClock, tone: '' },
    { id: 'upcoming' as const, label: 'Not yet due', value: summary.upcoming, note: 'Due later than ' + DUE_SOON_DAYS + ' days', icon: Clock, tone: '' },
  ];

  return <div className="space-y-5">
    <PageHeader title="Payment collections" subtitle="Money customers still owe on sales invoices. Each invoice is due after the customer's collection period, set on the customer."
      actions={<button type="button" className={primaryBtnClass} onClick={() => setPayment('new')}><Banknote className="size-4" aria-hidden="true" /> Record payment</button>} />

    <section aria-label="Collection summary" className="grid grid-cols-2 overflow-hidden rounded-xl border border-edge bg-surface shadow-(--erp-card-shadow) xl:grid-cols-4">
      {tiles.map((tile, index) => <button key={tile.id} type="button" onClick={() => choose(tile.id)} aria-pressed={filter === tile.id}
        className={cn('flex min-w-0 flex-col p-4 text-left transition-colors hover:bg-surface-2 sm:p-5',
          filter === tile.id && 'bg-surface-2',
          index % 2 === 1 && 'border-l border-line', index > 1 && 'border-t border-line xl:border-t-0', index > 0 && 'xl:border-l')}>
        <span className="flex items-center gap-2 text-[13px] font-medium text-fg-2"><tile.icon className="size-4 shrink-0 text-fg-3" aria-hidden="true" />{tile.label}</span>
        <span className={cn('mt-3 text-[22px] font-semibold leading-7 tracking-[-0.02em] tabular-nums', tile.tone)}>{money(tile.value)}</span>
        <span className="mt-1 text-xs text-fg-3">{tile.note}</span>
      </button>)}
    </section>

    <RegisterToolbar label="Collection filters">
      <PageTabs label="Collection status" active={filter} onChange={value => choose(value as Filter)} tabs={[...filters]} />
      <RegisterSearch label="Search collections" placeholder="Search customer, city or invoice" value={search} onChange={setSearch} />
    </RegisterToolbar>

    {groups.length ? <div className="space-y-4">
      {groups.map(group => {
        const dealer = dealers.get(group.customerId);
        return <Card key={group.customerId} className="overflow-hidden">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold">{dealer?.name ?? 'Unknown customer'}</h2>
              <p className="mt-0.5 text-xs text-fg-3">{[dealer?.code, dealer?.city, dealer?.phone, collectionDays(dealer) === 0 ? 'Cash on invoice' : collectionDays(dealer) + '-day collection period'].filter(Boolean).join(' · ')}</p>
            </div>
            <dl className="flex gap-5 text-right tabular-nums">
              {group.overdue > 0 && <div><dt className="text-xs text-fg-3">Overdue</dt><dd className="font-semibold text-danger">{money(group.overdue)}</dd></div>}
              <div><dt className="text-xs text-fg-3">To collect</dt><dd className="font-semibold">{money(group.balance)}</dd></div>
            </dl>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] tabular-nums">
              <thead className="bg-surface-2 text-xs text-fg-3">
                <tr>{['Invoice', 'Invoice date', 'Due date', 'Status', 'Invoice total', 'Collected', 'Balance', 'Actions'].map((header, index) =>
                  <th key={header} scope="col" className={cn('whitespace-nowrap px-4 py-2 font-medium', index >= 4 && 'text-right')}>{header}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-line">
                {group.rows.map(row => {
                  const invoice = row.kind === 'invoice' ? data.salesInvoices.find(entry => entry.id === row.id) : undefined;
                  const share = row.total > 0 ? Math.min(100, Math.round(row.collected / row.total * 100)) : 0;
                  return <tr key={row.id} className={cn('transition-colors hover:bg-surface-2', row.status === 'overdue' && 'bg-danger-soft/40')}>
                    <td className="whitespace-nowrap px-4 py-2.5"><button type="button" onClick={() => setDetail(row.id)}
                      className="rounded font-mono text-xs font-semibold text-accent-ink underline decoration-accent-ink/30 underline-offset-2 hover:decoration-accent-ink">{row.reference}</button>
                      <div className="text-xs text-fg-3">{row.kind === 'opening' ? 'Opening balance' : row.termDays + '-day period'}</div></td>
                    <td className="whitespace-nowrap px-4 py-2.5">{showDate(row.date)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5">{showDate(row.dueDate)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5"><span className={cn('inline-flex h-[22px] items-center rounded-md px-2 text-xs font-medium', statusClass[row.status])}>{collectionStatusLabel(row)}</span></td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">{money(row.total)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      {money(row.collected)}
                      <div className="ml-auto mt-1 h-1 w-20 overflow-hidden rounded-full bg-surface-3" role="img" aria-label={share + '% collected'}>
                        <div className="h-full rounded-full bg-success" style={{ width: share + '%' }} />
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-semibold">{money(row.balance)}</td>
                    <td className="px-4 py-2.5"><div className="flex items-center justify-end gap-1">
                      <IconAction icon={WhatsApp} label={'Details and WhatsApp reminder for ' + row.reference} hint="Details and WhatsApp"
                        className="text-[#1f8f4e] hover:bg-[#1f8f4e]/10" onClick={() => setDetail(row.id)} />
                      {invoice && <IconAction icon={Printer} label={'View ' + row.reference} hint="View invoice" className="text-teal-800 hover:bg-teal-50 dark:text-teal-300 dark:hover:bg-teal-950"
                        onClick={() => setPreview(salesInvoiceDocument(data, invoice))} />}
                      <button type="button" className={cn(secondaryBtnClass, 'h-8 whitespace-nowrap')}
                        onClick={() => setPayment(row.kind === 'invoice' ? { customerId: row.customerId, invoiceNumber: row.reference, amount: row.balance } : { customerId: row.customerId, invoiceNumber: '' })}>
                        Record payment</button>
                    </div></td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        </Card>;
      })}
    </div> : <Card><EmptyState title={rows.length ? 'Nothing matches' : 'Nothing to collect'}
      description={rows.length ? 'Try another filter or search.' : 'Every posted sales invoice is fully paid.'} /></Card>}

    <p className="flex items-center gap-2 text-xs text-fg-3"><Users className="size-3.5" aria-hidden="true" />
      Change a customer&apos;s collection period on the Customers page. New invoices use it for their due date.</p>

    {detail && <CollectionDetail rowId={detail} onClose={() => setDetail(null)} />}
    {preview && <PurchasePrintPreview record={preview} company={data.factoryDetails ?? DEFAULT_FACTORY_DETAILS} onClose={() => setPreview(null)} />}
    {payment && <CustomerPaymentForm preset={payment === 'new' ? undefined : payment} onClose={() => setPayment(null)} />}
  </div>;
}
