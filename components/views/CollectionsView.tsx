'use client';

import { useState } from 'react';
import { Banknote, ChevronRight, Users, WhatsApp } from '@/components/ui/icons';
import { Card, EmptyState, PageHeader, PageTabs, RegisterSearch, RegisterToolbar, secondaryBtnClass } from '@/components/ui/Primitives';
import { PrimaryButton } from '@/components/ui/Glass';
import { ListTools, PeriodNote, filterByPeriod, useListPeriod } from '@/components/ui/PeriodFilter';
import { CustomerPaymentForm } from './CustomerPaymentsView';
import { CollectionDetail } from './CollectionDetail';
import { useErp } from '@/lib/erp-store';
import { collectionStatusLabel, collectionSummary, collectionsByCustomer, pendingCollections, DUE_SOON_DAYS, type CollectionRow } from '@/lib/collections';
import { collectionDays } from '@/lib/sales';
import { purchaseMoney as money } from '@/lib/print-purchase';
import { factoryDate } from '@/lib/procurement';
import { cn } from '@/lib/utils';

type Filter = 'all' | 'overdue' | 'due_soon' | 'upcoming';
const filterIds: Filter[] = ['all', 'overdue', 'due_soon', 'upcoming'];

const collectionStatusClass: Record<CollectionRow['status'], string> = {
  overdue: 'bg-danger-soft text-danger',
  due_today: 'bg-warning-soft text-warning',
  due_soon: 'bg-warning-soft text-warning',
  upcoming: 'bg-surface-3 text-fg-2',
};

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const showDate = (date: string) => dateFormat.format(new Date(date + 'T00:00:00Z'));
const plural = (count: number, one: string, many = one + 's') => count + ' ' + (count === 1 ? one : many);

function matchesFilter(row: CollectionRow, filter: Filter) {
  if (filter === 'all') return true;
  if (filter === 'due_soon') return row.status === 'due_soon' || row.status === 'due_today';
  return row.status === filter;
}

function initials(name: string) {
  return name.split(/\s+/).filter(word => /^[A-Za-z]/.test(word)).slice(0, 2).map(word => word[0].toUpperCase()).join('') || '?';
}

/** Money customers still owe on posted sales invoices, grouped by customer, with what is overdue first. */
export function CollectionsView() {
  const { data, route, navigate } = useErp();
  const today = factoryDate();
  const initial = filterIds.includes(route.filter as Filter) ? route.filter as Filter : 'all';
  const [filter, setFilter] = useState<Filter>(initial);
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState<{ id: string; whatsapp: boolean } | null>(null);
  const [payment, setPayment] = useState<{ customerId: string; invoiceNumber: string; amount?: number } | 'new' | null>(null);
  // Collections open on all dates, so money owed from earlier months is never hidden; dates narrow it to invoices of a period.
  const [period, setPeriod] = useListPeriod('collections', 'all');
  const { shown: rows, hidden } = filterByPeriod(pendingCollections(data, today), period, row => row.date);
  const summary = collectionSummary(rows);
  const dealers = new Map(data.dealers.map(dealer => [dealer.id, dealer]));
  const query = search.trim().toLowerCase();
  const visible = rows.filter(row => matchesFilter(row, filter) && (!query || [row.reference, dealers.get(row.customerId)?.name, dealers.get(row.customerId)?.city, dealers.get(row.customerId)?.code]
    .join(' ').toLowerCase().includes(query)));
  const groups = collectionsByCustomer(visible);
  const choose = (next: Filter) => { setFilter(next); navigate('sales', 'payment_collections', next === 'all' ? undefined : { filter: next }); };
  const count = (id: Filter) => rows.filter(row => matchesFilter(row, id)).length;

  const buckets = [
    { id: 'overdue' as const, label: 'Overdue', value: summary.overdue, count: summary.overdueCount, bar: 'bg-danger', dot: 'bg-danger', tone: 'text-danger' },
    { id: 'due_soon' as const, label: 'Due in ' + DUE_SOON_DAYS + ' days', value: summary.dueSoon, count: summary.dueSoonCount, bar: 'bg-warning', dot: 'bg-warning', tone: '' },
    { id: 'upcoming' as const, label: 'Due later', value: summary.upcoming, count: summary.count - summary.overdueCount - summary.dueSoonCount, bar: 'bg-fg-4/40', dot: 'bg-fg-4', tone: '' },
  ];

  return <div className="space-y-5">
    <PageHeader title="Payment collections" subtitle="What customers still owe on sales invoices, by due date. Each invoice is due after the customer's collection period."
      actions={<PrimaryButton type="button" onClick={() => setPayment('new')}><Banknote aria-hidden="true" /> Record payment</PrimaryButton>} />

    <Card className="grid overflow-hidden lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <div className="border-b border-line p-5 lg:border-b-0 lg:border-r">
        <p className="text-[13px] font-medium text-fg-2">Total to collect</p>
        <p className="mt-2 text-[30px] font-semibold leading-9 tracking-[-0.03em] tabular-nums">{money(summary.total)}</p>
        <p className="mt-1 text-xs text-fg-3">{plural(summary.count, 'invoice')} from {plural(summary.customers, 'customer')}</p>
      </div>
      <div className="flex flex-col justify-center gap-4 p-5">
        <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-surface-3" role="img"
          aria-label={buckets.map(bucket => bucket.label + ' ' + money(bucket.value)).join(', ')}>
          {summary.total > 0 && buckets.filter(bucket => bucket.value > 0).map(bucket =>
            <span key={bucket.id} className={cn('h-full first:rounded-l-full last:rounded-r-full', bucket.bar)} style={{ width: (bucket.value / summary.total * 100) + '%' }} />)}
        </div>
        <div className="grid gap-1 sm:grid-cols-3 sm:gap-2">
          {buckets.map(bucket => <button key={bucket.id} type="button" onClick={() => choose(filter === bucket.id ? 'all' : bucket.id)} aria-pressed={filter === bucket.id}
            className={cn('flex min-w-0 items-center justify-between gap-3 rounded-lg border px-3 py-2 text-left transition-colors hover:bg-surface-2 sm:block',
              filter === bucket.id ? 'border-line-strong bg-surface-2' : 'border-transparent')}>
            <span className="flex items-center gap-1.5 text-xs text-fg-3"><span className={cn('size-2 shrink-0 rounded-full', bucket.dot)} aria-hidden="true" />
              <span className="truncate">{bucket.label}</span></span>
            <span className="min-w-0 text-right sm:text-left">
              <span className={cn('block truncate text-[15px] font-semibold tabular-nums sm:mt-1 sm:text-[17px]', bucket.value > 0 && bucket.tone)}>{money(bucket.value)}</span>
              <span className="block truncate text-xs text-fg-3">{plural(bucket.count, 'invoice')}</span>
            </span>
          </button>)}
        </div>
      </div>
    </Card>

    <RegisterToolbar label="Collection filters">
      <PageTabs label="Collection status" active={filter} onChange={value => choose(value as Filter)} tabs={[
        { id: 'all', label: 'All', count: count('all') },
        { id: 'overdue', label: 'Overdue', count: count('overdue') },
        { id: 'due_soon', label: 'Due in ' + DUE_SOON_DAYS + ' days', count: count('due_soon') },
        { id: 'upcoming', label: 'Later', count: count('upcoming') },
      ]} />
      <ListTools period={period} onPeriod={setPeriod} label="Invoice dates">
        <RegisterSearch label="Search collections" placeholder="Search customer, city or invoice" value={search} onChange={setSearch} />
      </ListTools>
    </RegisterToolbar>
    <PeriodNote period={period} hidden={hidden} noun="unpaid invoice" onShowAll={() => setPeriod(null)} className="-mt-2" />

    {groups.length ? <div className="space-y-4">
      {groups.map(group => {
        const dealer = dealers.get(group.customerId);
        const days = collectionDays(dealer);
        return <Card key={group.customerId} className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 px-4 py-3.5 sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className={cn('grid size-9 shrink-0 place-items-center rounded-full text-[13px] font-semibold',
                group.overdue > 0 ? 'bg-danger-soft text-danger' : 'bg-surface-3 text-fg-2')} aria-hidden="true">{initials(dealer?.name ?? '')}</span>
              <div className="min-w-0">
                <h2 className="truncate text-[15px] font-semibold">{dealer?.name ?? 'Unknown customer'}</h2>
                <p className="mt-0.5 truncate text-xs text-fg-3">{[dealer?.city, dealer?.phone, days === 0 ? 'Cash on invoice' : days + '-day collection period'].filter(Boolean).join(' · ')}</p>
              </div>
            </div>
            <dl className="flex gap-6 text-right tabular-nums">
              {group.overdue > 0 && <div><dt className="text-xs text-fg-3">Overdue</dt><dd className="text-[15px] font-semibold text-danger">{money(group.overdue)}</dd></div>}
              <div><dt className="text-xs text-fg-3">To collect</dt><dd className="text-[15px] font-semibold">{money(group.balance)}</dd></div>
            </dl>
          </div>
          <ul className="divide-y divide-line border-t border-line">
            {group.rows.map(row => {
              const share = row.total > 0 ? Math.min(100, Math.round(row.collected / row.total * 100)) : 0;
              return <li key={row.id} className={cn('relative grid items-center gap-x-5 gap-y-2.5 px-4 py-3 sm:px-5',
                'grid-cols-[minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(7rem,auto)_auto]',
                row.status === 'overdue' && 'bg-danger-soft/25')}>
                {row.status === 'overdue' && <span className="absolute inset-y-0 left-0 w-0.5 bg-danger" aria-hidden="true" />}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => setDetail({ id: row.id, whatsapp: false })}
                      className="group inline-flex items-center gap-0.5 rounded font-mono text-[13px] font-semibold text-fg hover:text-accent-ink">
                      {row.reference}<ChevronRight className="size-3.5 text-fg-4 transition-transform group-hover:translate-x-0.5 group-hover:text-accent-ink" aria-hidden="true" />
                    </button>
                    <span className={cn('inline-flex h-5 items-center rounded-md px-1.5 text-[11px] font-semibold', collectionStatusClass[row.status])}>{collectionStatusLabel(row)}</span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-fg-3">{row.kind === 'opening' ? 'Opening balance · ' + showDate(row.date) : 'Invoiced ' + showDate(row.date)} · due {showDate(row.dueDate)}</p>
                </div>
                <div className="col-span-2 min-w-0 xl:col-span-1">
                  <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
                    <span className="truncate text-fg-2">{money(row.collected)} <span className="text-fg-3">of {money(row.total)}</span></span>
                    <span className="shrink-0 text-fg-3">{share}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-3" role="img" aria-label={share + '% collected'}>
                    <div className="h-full rounded-full bg-success" style={{ width: share + '%' }} />
                  </div>
                </div>
                <div className="row-start-1 col-start-2 text-right tabular-nums xl:row-auto xl:col-auto">
                  <p className="text-xs text-fg-3">Balance</p>
                  <p className={cn('text-[15px] font-semibold', row.status === 'overdue' && 'text-danger')}>{money(row.balance)}</p>
                </div>
                <div className="col-span-2 flex items-center justify-end gap-2 xl:col-span-1">
                  <button type="button" onClick={() => setDetail({ id: row.id, whatsapp: true })} aria-label={'Send a WhatsApp reminder for ' + row.reference}
                    className={cn(secondaryBtnClass, 'h-8 px-2.5 [&_svg]:text-[#25a35a]')}><WhatsApp aria-hidden="true" /> Remind</button>
                  <button type="button" className={cn(secondaryBtnClass, 'h-8 px-2.5')}
                    onClick={() => setPayment(row.kind === 'invoice' ? { customerId: row.customerId, invoiceNumber: row.reference, amount: row.balance } : { customerId: row.customerId, invoiceNumber: '' })}>
                    <Banknote aria-hidden="true" /> Record payment</button>
                </div>
              </li>;
            })}
          </ul>
        </Card>;
      })}
    </div> : <Card><EmptyState title={rows.length ? 'Nothing matches' : 'Nothing to collect'}
      description={rows.length ? 'Try another filter or search.' : 'Every posted sales invoice is fully paid.'} /></Card>}

    <p className="flex items-center gap-2 text-xs text-fg-3"><Users className="size-3.5" aria-hidden="true" />
      Change a customer&apos;s collection period on the Customers page. New invoices use it for their due date.</p>

    {detail && <CollectionDetail key={detail.id} rowId={detail.id} startWithWhatsApp={detail.whatsapp} onClose={() => setDetail(null)} />}
    {payment && <CustomerPaymentForm preset={payment === 'new' ? undefined : payment} onClose={() => setPayment(null)} />}
  </div>;
}
