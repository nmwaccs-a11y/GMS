'use client';

import { EditRegisterButton } from './EditRegisterButton';

import { useState, type FormEvent } from 'react';
import { ArrowDownRight, ArrowLeft, ArrowUpRight, ChevronDown, Scale, Search } from '@/components/ui/icons';
import { PeriodButton, PeriodNote, filterByPeriod, useListPeriod } from '@/components/ui/PeriodFilter';
import { Card, EmptyState, PageHeader, inputClass } from '@/components/ui/Primitives';
import { GlassAccordion, GlassAccordionContent, GlassAccordionItem, GlassAccordionTrigger } from '@/components/liquid-glass/glass-accordion';
import { GlassCheckbox, PrimaryButton, SecondaryButton } from '@/components/ui/Glass';
import { SearchableDropdown, fieldControlClass } from '@/components/ui/SearchableDropdown';
import { formatQty, getRolePermissions } from '@/lib/erp-engine';
import { availableStock, quantityStep, validQuantity as isValidQty } from '@/lib/item-master';
import type { StockAdjustment } from '@/lib/stock-adjustments';
import { useErp } from '@/lib/erp-store';
import { factoryDate } from '@/lib/procurement';
import { purchaseMoney } from '@/lib/print-purchase';
import { cn } from '@/lib/utils';
import { ProcurementDate } from './ProcurementControls';

const muted = 'text-sm text-fg-3 dark:text-fg-3';
const increase = 'text-[var(--erp-success)]';
const decrease = 'text-[var(--erp-danger)]';
const historyPageSize = 8;
const dateFormat = new Intl.DateTimeFormat('en-PK', { dateStyle: 'medium', timeZone: 'UTC' });

const adjustments = [
  { direction: 'in', label: 'Increase stock', hint: 'Found stock or count gain', icon: ArrowUpRight, tone: increase },
  { direction: 'out', label: 'Reduce stock', hint: 'Shortage, damage, or loss', icon: ArrowDownRight, tone: decrease },
  { direction: 'hold', label: 'Place on quality hold', hint: 'Exclude stock while it is inspected', icon: ArrowDownRight, tone: decrease },
  { direction: 'release', label: 'Release quality hold', hint: 'Make inspected stock available again', icon: ArrowUpRight, tone: increase },
] as const;

export function StockAdjustmentsView({ onBack }: { onBack: () => void }) {
  const { data, logStockAdjustment, role } = useErp();
  const canViewCost = getRolePermissions(role).canViewUnitCosts;
  const [itemId, setItemId] = useState('');
  const [direction, setDirection] = useState<StockAdjustment['direction']>('in');
  const [openingRate, setOpeningRate] = useState('');
  const [postAsOpening, setPostAsOpening] = useState(false);
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [postedRef, setPostedRef] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [visibleCount, setVisibleCount] = useState(historyPageSize);

  const today = factoryDate();
  const items = new Map(data.items.map(item => [item.id, item]));
  const item = items.get(itemId);
  const amount = Number(quantity);
  const step = quantityStep(item?.baseUnit ?? 'pcs');
  const validQuantity = amount > 0 && isValidQty(amount, item?.baseUnit ?? 'pcs');
  const needsRate = !!item && direction === 'in' && item.onHand === 0;
  const eligibleOpening = needsRate && (role === 'owner_admin' || role === 'accounts_officer') &&
    !data.stockMovements.some(move => move.itemId === item?.id);
  let quantityError = '';
  if (item && quantity) {
    if (!validQuantity) quantityError = 'Enter a positive quantity in increments of ' + step + ' ' + item.baseUnit + '.';
    else if ((direction === 'out' || direction === 'hold') && amount > availableStock(item)) quantityError = 'The quantity exceeds available stock.';
    else if (direction === 'release' && amount > (item.heldQty ?? 0)) quantityError = 'The quantity exceeds stock on quality hold.';
  }
  const hasPreview = item && validQuantity && !quantityError;
  const query = search.trim().toLowerCase();
  const history = data.stockMovements.filter(move => ['scrap_adjustment', 'quality_hold', 'quality_release'].includes(move.sourceType));
  const [period, setPeriod] = useListPeriod('stock_adjustments');
  const { shown: datedHistory, hidden: hiddenHistory } = filterByPeriod(history, period, move => move.date);
  const matches = datedHistory.filter(move => {
    const adjustedItem = items.get(move.itemId);
    return (filter === 'all' || move.direction === filter) &&
      [move.sourceRef, move.date, adjustedItem?.name, adjustedItem?.sku, move.notes].join(' ').toLowerCase().includes(query);
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const result = logStockAdjustment({ itemId, direction, quantity: amount, reason, date: String(fields.get('date') ?? ''),
      opening: eligibleOpening && postAsOpening, openingRate: needsRate ? Number(openingRate) : undefined });
    if ('error' in result) {
      setError(result.error);
      return;
    }
    setError('');
    setPostedRef(result.reference);
    setQuantity('');
    setOpeningRate('');
    setPostAsOpening(false);
    setReason('');
    setSearch('');
    setFilter('all');
    setVisibleCount(historyPageSize);
  }

  return <div className="space-y-4">
    <button type="button" onClick={onBack} className="inline-flex items-center gap-2 rounded-md text-sm font-medium hover:underline">
      <ArrowLeft className="size-4" aria-hidden="true" /> Back to inventory
    </button>
    <PageHeader title="Stock adjustments" subtitle="Correct differences between counted stock and inventory balances." />
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(19rem,2fr)_minmax(0,3fr)]">
      <Card className="min-w-0 p-4 sm:p-5">
        <div className="mb-5">
          <h2 className="flex items-center gap-2 text-base font-semibold"><Scale className="size-4" aria-hidden="true" /> New adjustment</h2>
          <p className={cn(muted, 'mt-1')}>Choose an item and enter the quantity to add or remove.</p>
        </div>
        <form className="space-y-4" onSubmit={submit} onChange={() => setError('')}>
          <div className="space-y-1">
            <label htmlFor="adj-item" className="block font-medium">Inventory item</label>
            <SearchableDropdown id="adj-item" aria-label="Inventory item" placeholder="Search items by name or code"
              value={itemId} onChange={value => { setItemId(value); setQuantity(''); setOpeningRate(''); setPostAsOpening(false); setError(''); }}
              options={data.items.map(entry => ({ value: entry.id, label: entry.name, detail: entry.sku + ' · ' + formatQty(entry.onHand, entry.baseUnit) + ' on hand' }))} />
          </div>
          {item && <dl className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-3 rounded-lg bg-[var(--erp-workspace)] p-3 text-sm tabular-nums">
            <div><dt className={muted}>Available stock</dt><dd className="font-semibold">{formatQty(availableStock(item), item.baseUnit)}</dd></div>
            <div><dt className={muted}>On quality hold</dt><dd className="font-semibold">{formatQty(item.heldQty ?? 0, item.baseUnit)}</dd></div>
            {canViewCost && <div><dt className={muted}>Average cost</dt><dd className="font-semibold">{purchaseMoney(item.weightedAvgCost)} / {item.baseUnit}</dd></div>}
          </dl>}

          <fieldset>
            <legend className="mb-1.5 text-sm font-medium">Adjustment type</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {adjustments.map(({ direction: value, label, hint, icon: Icon, tone }) => (
                <label key={value} className={cn('flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--erp-card-border)] p-2.5 hover:bg-[var(--erp-workspace)]',
                  direction === value && (value === 'in' || value === 'release'
                    ? 'border-[var(--erp-success)] bg-[var(--erp-success-soft)]'
                    : 'border-[var(--erp-danger)] bg-[var(--erp-danger-soft)]'))}>
                  <input type="radio" name="direction" value={value} checked={direction === value} onChange={() => { setDirection(value); setPostAsOpening(false); }} className="mt-0.5 shrink-0 accent-[var(--accent-ink)]" />
                  <span className="min-w-0">
                    <span className={cn('flex items-center gap-1 font-semibold', tone)}><Icon className="size-4 shrink-0" aria-hidden="true" />{label}</span>
                    <span className="mt-0.5 block text-xs text-fg-3 dark:text-fg-3">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-1">
              <label htmlFor="adj-qty" className="block font-medium">Quantity{item ? ` (${item.baseUnit})` : ''}</label>
              <input id="adj-qty" name="quantity" type="number" min={step} step={step} required value={quantity}
                onChange={event => setQuantity(event.target.value)} disabled={!item} aria-invalid={Boolean(quantityError) || undefined}
                aria-describedby={quantityError ? 'adj-quantity-error' : undefined} className={fieldControlClass} placeholder="0" />
            </div>
            <div className="min-w-0 space-y-1">
              <label htmlFor="adj-date" className="block font-medium">Adjustment date</label>
              <ProcurementDate id="adj-date" name="date" defaultValue={today} max={today} required />
            </div>
          </div>
          {quantityError && <p id="adj-quantity-error" role="alert" className={cn('text-sm', decrease)}>{quantityError}</p>}
          {eligibleOpening && <label className="flex items-center gap-2"><GlassCheckbox checked={postAsOpening}
            onChange={setPostAsOpening} /> Post as opening inventory</label>}
          {needsRate && <label className="block space-y-1"><span>Approved unit cost per {item?.baseUnit} (PKR)</span>
            <input className={inputClass} type="number" min="0.01" step="0.01" required value={openingRate} onChange={event => setOpeningRate(event.target.value)} />
          </label>}
          <div className="space-y-1">
            <label htmlFor="adj-reason" className="block font-medium">Reason</label>
            <textarea id="adj-reason" name="reason" rows={2} required value={reason} onChange={event => setReason(event.target.value)}
              placeholder="For example, 3 damaged cartons found during the stock count" className={inputClass} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--erp-card-border)] pt-4">
            <div className="text-sm" aria-live="polite">
              <span className={muted}>Available after adjustment</span>
              <strong className="block tabular-nums">{hasPreview ? formatQty(availableStock(item) + (direction === 'in' || direction === 'release' ? amount : -amount), item.baseUnit) : '—'}</strong>
            </div>
            <PrimaryButton type="submit" disabled={!hasPreview || !reason.trim()}>Post adjustment</PrimaryButton>
          </div>
          {error && <p role="alert" className={cn('text-sm', decrease)}>{error}</p>}
          {postedRef && <p role="status" className={cn('text-sm font-medium', increase)}>Posted {postedRef}.</p>}
        </form>
      </Card>

      <Card className="min-w-0">
        <div className="space-y-3 border-b border-[var(--erp-card-border)] p-4 sm:p-5">
          <div>
            <h2 className="text-base font-semibold">Adjustment history</h2>
            <p className={cn(muted, 'mt-1')}>Open a posted entry to see its reason{canViewCost ? ' and average cost at posting' : ''}.</p>
          </div>
          {history.length > 0 && <div className="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)_10rem]">
            <PeriodButton period={period} onChange={value => { setPeriod(value); setVisibleCount(historyPageSize); }} label="Adjustment dates" className="[&>button]:h-auto [&>button]:min-h-full" />
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 z-[1] size-4 -translate-y-1/2 text-fg-3" aria-hidden="true" />
              <input type="search" aria-label="Search adjustments" placeholder="Search item, reference, or reason"
                value={search} onChange={event => { setSearch(event.target.value); setVisibleCount(historyPageSize); }} className={cn(fieldControlClass, 'pl-9')} />
            </div>
            <SearchableDropdown aria-label="Filter adjustments" value={filter} onChange={value => { setFilter(value); setVisibleCount(historyPageSize); }}
              options={[{ value: 'all', label: 'All adjustments' }, { value: 'in', label: 'Increases' }, { value: 'out', label: 'Reductions' }]} />
          </div>}
          <PeriodNote period={period} hidden={hiddenHistory} noun="adjustment" onShowAll={() => setPeriod(null)} />
        </div>
        <EditRegisterButton className="border-b border-[var(--erp-card-border)] px-4 py-2.5" label="Edit stock adjustment" choices={matches.map(move => ({ collection: 'stockMovements', id: move.id, label: move.sourceRef, detail: items.get(move.itemId)?.name }))} />
        {matches.length === 0 ? <EmptyState
          title={history.length ? 'No matching adjustments' : 'No adjustments posted yet'}
          description={history.length ? 'Try other dates, a different search or adjustment type.' : 'Posted stock corrections will appear here.'} /> :
          <GlassAccordion variant="tiles" multiple bounce={false} className="p-3 sm:p-4">
            {matches.slice(0, visibleCount).map(move => {
              const adjustedItem = items.get(move.itemId);
              const added = move.direction === 'in';
              const Icon = added ? ArrowUpRight : ArrowDownRight;
              return <GlassAccordionItem key={move.id} value={move.id}>
                  <GlassAccordionTrigger className="font-normal!"><span className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 text-left">
                    <span className="min-w-0">
                      <span className="block wrap-break-word text-sm font-semibold">{adjustedItem?.name ?? move.itemId}</span>
                      <span className="mt-1 flex flex-wrap gap-x-2 text-xs text-fg-3 dark:text-fg-3">
                        <span className="font-medium">{move.sourceRef}</span>
                        {adjustedItem && <span>{adjustedItem.sku}</span>}
                        <time dateTime={move.date}>{dateFormat.format(new Date(move.date))}</time>
                      </span>
                    </span>
                    <span className="flex items-center gap-2 sm:gap-3">
                      <span className="text-right text-xs tabular-nums">
                        <span className={cn('flex items-center justify-end gap-0.5 font-semibold', added ? increase : decrease)}>
                          <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                          <span className="sr-only">{added ? 'Increase' : 'Reduction'} </span>
                          {added ? '+' : '−'}{formatQty(move.quantity, move.unit)}
                        </span>
                        {canViewCost && <span className="mt-1 block text-fg-3 dark:text-fg-3">{purchaseMoney(move.totalValue)}</span>}
                      </span>
                    </span>
                  </span></GlassAccordionTrigger>
                  <GlassAccordionContent>
                  <dl className="grid gap-2 text-sm">
                    <div><dt className="font-semibold">Reason</dt><dd className="whitespace-pre-wrap wrap-break-word">{move.notes || '—'}</dd></div>
                    {canViewCost && <div><dt className="font-semibold">Average cost at posting</dt><dd>{purchaseMoney(move.unitCost)} / {move.unit}</dd></div>}
                  </dl>
                  </GlassAccordionContent>
              </GlassAccordionItem>;
            })}
          </GlassAccordion>}
        {matches.length > visibleCount && <div className="flex justify-center border-t border-[var(--erp-card-border)] p-4">
          <SecondaryButton type="button" onClick={() => setVisibleCount(count => count + historyPageSize)}>Show more adjustments</SecondaryButton>
        </div>}
      </Card>
    </div>
  </div>;
}
