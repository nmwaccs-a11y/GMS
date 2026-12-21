'use client';

import { useState, type ReactNode } from 'react';
import { Copy, Trash2 } from '@/components/ui/icons';
import { Modal, PageTabs, inputClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider';
import { GlassCounter } from '@/components/liquid-glass/glass-counter';
import { PrimaryButton } from '@/components/ui/Glass';
import { PurchasePrintPreview } from './PurchasePrintPreview';
import { useErp } from '@/lib/erp-store';
import { DEFAULT_FACTORY_DETAILS } from '@/lib/erp-seed';
import { formatQty } from '@/lib/erp-engine';
import {
  canDeleteDuplicateDispatchNotes, canMakeDuplicateDispatchNotes, duplicateLabel, duplicateTotals, duplicateUnitPrices, invoiceDuplicates,
  type DuplicateDispatchInput,
} from '@/lib/dispatch-notes';
import { purchaseMoney as money } from '@/lib/print-purchase';
import { duplicateDispatchDocument, salesInvoiceDocument } from '@/lib/print-sales';
import type { SalesInvoice } from '@/lib/erp-types';
import { cn } from '@/lib/utils';

/**
 * The dispatch note of one invoice: the original copy and every duplicate made from it, each ready
 * to print, with a form to make a new duplicate at lower unit prices.
 */
export function DispatchNotesModal({ invoice, onClose, footer }: { invoice: SalesInvoice; onClose: () => void; footer?: ReactNode }) {
  const { data, role, deleteDuplicateDispatchNote } = useErp();
  const notes = invoiceDuplicates(data, invoice.id);
  const [selected, setSelected] = useState('original');
  const [making, setMaking] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState('');
  const note = notes.find(entry => entry.id === selected);
  const record = note ? duplicateDispatchDocument(data, invoice, note) : salesInvoiceDocument(data, invoice, true);
  const original = salesInvoiceDocument(data, invoice, true);
  const canMake = canMakeDuplicateDispatchNotes(role) && !invoice.voidedDate;

  if (making) return <DuplicateForm invoice={invoice} onCancel={() => setMaking(false)}
    onSaved={id => { setSelected(id); setMaking(false); }} />;

  return <PurchasePrintPreview record={record} company={data.factoryDetails ?? DEFAULT_FACTORY_DETAILS} onClose={onClose}
    title="Dispatch note" subtitle={original.reference + ' · ' + invoice.invoiceNumber} footer={footer}
    extraActions={canMake && <button type="button" className={secondaryBtnClass} onClick={() => setMaking(true)}>
      <Copy className="size-4" aria-hidden="true" /> Duplicate dispatch note
    </button>}
    before={<div className="mb-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageTabs label="Dispatch note copy" active={note ? note.id : 'original'} onChange={id => { setSelected(id); setConfirmDelete(false); setError(''); }}
          tabs={[{ id: 'original', label: 'Original' }, ...notes.map(entry => ({ id: entry.id, label: duplicateLabel(entry) }))]} />
        {note && canDeleteDuplicateDispatchNotes(role) && (confirmDelete
          ? <div className="flex items-center gap-2 text-sm">
              <span>Delete {note.number}?</span>
              <button type="button" className={secondaryBtnClass} onClick={() => setConfirmDelete(false)}>Keep</button>
              <PrimaryButton type="button" className="bg-red-700 text-white hover:bg-red-800 dark:bg-red-700 dark:text-white dark:hover:bg-red-600" onClick={() => {
                const failure = deleteDuplicateDispatchNote(note.id);
                if (failure) setError(failure);
                else { setSelected('original'); setConfirmDelete(false); }
              }}>Delete</PrimaryButton>
            </div>
          : <button type="button" className={cn(secondaryBtnClass, 'text-[var(--erp-danger)]')} onClick={() => setConfirmDelete(true)}>
              <Trash2 className="size-4" aria-hidden="true" /> Delete duplicate
            </button>)}
      </div>
      <p className="text-sm text-fg-3 dark:text-fg-3">
        {note ? 'Duplicate copy: prints like the original with ' + (note?.method === 'percent' ? note.percent + '% lower' : 'its own') + ' unit prices. The invoice, stock and customer balance are not changed.'
          : 'Original copy with the invoice unit prices.' + (notes.length ? '' : ' Use Duplicate dispatch note to make a copy with lower prices.')}
      </p>
      {error && <p role="alert" className="text-sm text-[var(--erp-danger)]">{error}</p>}
    </div>} />;
}

const QUICK_PERCENTS = [5, 10, 15, 20, 25];

function DuplicateForm({ invoice, onCancel, onSaved }: { invoice: SalesInvoice; onCancel: () => void; onSaved: (id: string) => void }) {
  const { data, saveDuplicateDispatchNote } = useErp();
  const [method, setMethod] = useState<'percent' | 'price'>('percent');
  const [percent, setPercent] = useState('');
  const [prices, setPrices] = useState(() => invoice.lines.map(line => String(line.unitPrice)));
  const [error, setError] = useState('');
  const [tried, setTried] = useState(false);
  const items = new Map(data.items.map(item => [item.id, item]));
  const dealer = data.dealers.find(entry => entry.id === invoice.dealerId);
  const reference = data.dispatches.find(entry => entry.invoiceNumber === invoice.invoiceNumber)?.dispatchNumber ?? invoice.invoiceNumber;
  const input: DuplicateDispatchInput = method === 'percent'
    ? { invoiceId: invoice.id, method, percent: percent.trim() === '' ? NaN : Number(percent) }
    : { invoiceId: invoice.id, method, unitPrices: prices.map(value => value.trim() === '' ? NaN : Number(value)) };
  let unitPrices: number[] | null = null;
  let problem = '';
  try { unitPrices = duplicateUnitPrices(invoice, input); } catch (failure) { problem = failure instanceof Error ? failure.message : String(failure); }
  const totals = duplicateTotals(invoice, unitPrices ?? invoice.lines.map(line => line.unitPrice));
  const saving = unitPrices ? invoice.totalAmount - totals.total : 0;
  const shownError = error || (tried || (method === 'price' && problem) ? problem : '');
  const choose = (next: 'percent' | 'price') => { setMethod(next); setError(''); setTried(false); };

  function generate() {
    setTried(true);
    if (problem) return;
    const result = saveDuplicateDispatchNote(input);
    if ('error' in result) setError(result.error);
    else onSaved(result.id);
  }

  const methodButton = (id: 'percent' | 'price', label: string, hint: string) =>
    <button type="button" role="radio" aria-checked={method === id} onClick={() => choose(id)}
      className={cn('flex-1 rounded-lg px-3 py-2 text-left transition-colors',
        method === id ? 'bg-white shadow-sm ring-1 ring-line dark:bg-surface dark:ring-line' : 'text-fg-2 hover:text-fg dark:text-fg-3')}>
      <span className="block text-sm font-medium">{label}</span>
      <span className="block text-xs text-fg-3 dark:text-fg-3">{hint}</span>
    </button>;

  return <Modal open maxWidth="max-w-2xl" title="Duplicate dispatch note" subtitle={reference + ' · ' + (dealer?.name ?? invoice.invoiceNumber)} onClose={onCancel}
    footer={<div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-fg-3 dark:text-fg-3">Prints exactly like the original note, with these prices.</p>
      <div className="flex gap-2">
        <button type="button" className={secondaryBtnClass} onClick={onCancel}>Back</button>
        <PrimaryButton type="button" onClick={generate} disabled={!unitPrices}>
          <Copy className="size-4" aria-hidden="true" /> Generate duplicate
        </PrimaryButton>
      </div>
    </div>}>
    <div className="space-y-5">
      <div role="radiogroup" aria-label="How to lower the prices" className="flex gap-1 rounded-xl bg-surface-2 p-1 dark:bg-surface-2">
        {methodButton('percent', 'By percentage', 'Lower every price by the same %')}
        {methodButton('price', 'Exact unit prices', 'Type the price for each product')}
      </div>

      {method === 'percent' && <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-sm">
          <span className="font-medium">Reduce prices by</span>
          <span className="relative block w-36">
            <input className={cn(inputClass, 'pr-8 text-base tabular-nums')} inputMode="decimal" type="number" min="0" max="100" step="any" value={percent} autoFocus
              placeholder="0" onChange={event => { setPercent(event.target.value); setError(''); }} />
            <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-fg-3">%</span>
          </span>
        </label>
        <div className="min-w-56 flex-1 basis-64 space-y-1 pb-1">
          <div className="flex justify-end text-xs text-fg-3">
            <span className="font-semibold text-fg"><GlassCounter follow value={Number(percent) || 0} locales="en-GB" />%</span></div>
          <RangeSlider label="Reduce prices by, percent" showValue={false} startIcon="none" endIcon="none" size="sm" color="#5b5bd6" min={0} max={50} step={1}
            value={Math.min(50, Math.max(0, Number(percent) || 0))} onChange={value => { setPercent(String(value)); setError(''); }} />
        </div>
        <div className="flex flex-wrap gap-1.5" aria-label="Quick percentages" role="group">
          {QUICK_PERCENTS.map(value => <button key={value} type="button" onClick={() => { setPercent(String(value)); setError(''); }}
            className={cn('rounded-full border px-3 py-1.5 text-sm tabular-nums transition-colors',
              Number(percent) === value ? 'border-[var(--accent-fill)] bg-[var(--accent-soft)] text-[var(--accent-ink)]' : 'border-line text-fg-2 hover:bg-surface-2 dark:border-line dark:text-fg-2')}>
            {value}%</button>)}
        </div>
      </div>}

      <ul className="divide-y divide-line rounded-xl border border-line dark:divide-line dark:border-line">
        {invoice.lines.map((line, index) => {
          const item = items.get(line.itemId);
          const name = item?.name ?? 'Finished product';
          const price = unitPrices?.[index];
          const lowered = price !== undefined && price < line.unitPrice;
          return <li key={index} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
              <p className="text-sm font-medium">{name}</p>
              <p className="text-xs text-fg-3 dark:text-fg-3">{[item?.sku, formatQty(line.qty) + ' units'].filter(Boolean).join(' · ')}</p>
            </div>
            <div className="ml-auto flex items-center gap-3 tabular-nums">
              <div className="text-right">
                <p className="text-xs text-fg-3 dark:text-fg-3">Original</p>
                <p className={cn('text-sm', lowered && 'text-fg-3 line-through dark:text-fg-3')}>{money(line.unitPrice)}</p>
              </div>
              <span aria-hidden="true" className="text-fg-4">→</span>
              <div className="w-36 text-right">
                <p className="text-xs text-fg-3 dark:text-fg-3">Duplicate</p>
                {method === 'price'
                  ? <input className={cn(inputClass, 'mt-0.5 h-8 text-right tabular-nums')} aria-label={'Duplicate unit price for ' + name} inputMode="decimal" type="number" min="0" step="any"
                      value={prices[index]} onChange={event => { setPrices(prices.map((value, at) => at === index ? event.target.value : value)); setError(''); }} />
                  : <p className="text-sm font-semibold">{price !== undefined ? money(price) : '—'}</p>}
              </div>
            </div>
            <p className="w-full text-right text-xs text-fg-3 tabular-nums dark:text-fg-3">
              Amount {price !== undefined ? money(totals.amounts[index]) : '—'}</p>
          </li>;
        })}
      </ul>

      <dl className="grid grid-cols-2 gap-3 rounded-xl sm:grid-cols-3 bg-surface-2 p-4 tabular-nums dark:bg-surface-2">
        <div><dt className="text-xs text-fg-3 dark:text-fg-3">Original value</dt><dd className="mt-1 text-sm font-medium">{money(invoice.totalAmount)}</dd></div>
        <div><dt className="text-xs text-fg-3 dark:text-fg-3">Duplicate value</dt><dd className="mt-1 text-base font-semibold">{unitPrices ? money(totals.total) : '—'}</dd></div>
        <div className="col-span-2 sm:col-span-1"><dt className="text-xs text-fg-3 dark:text-fg-3">Lower by</dt><dd className="mt-1 text-sm font-medium">
          {unitPrices && invoice.totalAmount > 0 ? money(saving) + ' (' + Math.round(saving / invoice.totalAmount * 1000) / 10 + '%)' : '—'}</dd></div>
      </dl>
      {totals.discount > 0 && unitPrices && <p className="text-xs text-fg-3 dark:text-fg-3">The invoice discount is lowered in step: {money(totals.discount)} on this copy.</p>}
      {shownError && <p role="alert" className="text-sm text-[var(--erp-danger)]">{shownError}</p>}
    </div>
  </Modal>;
}
