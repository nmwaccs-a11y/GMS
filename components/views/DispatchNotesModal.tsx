'use client';

import { useState, type ReactNode } from 'react';
import { Copy, Trash2 } from '@/components/ui/icons';
import { Modal, PageTabs, inputClass, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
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
              <button type="button" className={cn(primaryBtnClass, 'bg-red-700 text-white hover:bg-red-800 dark:bg-red-700 dark:text-white dark:hover:bg-red-600')} onClick={() => {
                const failure = deleteDuplicateDispatchNote(note.id);
                if (failure) setError(failure);
                else { setSelected('original'); setConfirmDelete(false); }
              }}>Delete</button>
            </div>
          : <button type="button" className={cn(secondaryBtnClass, 'text-[var(--erp-danger)]')} onClick={() => setConfirmDelete(true)}>
              <Trash2 className="size-4" aria-hidden="true" /> Delete duplicate
            </button>)}
      </div>
      <p className="text-sm text-fg-3 dark:text-fg-3">
        {note ? 'Duplicate copy with lower unit prices. The invoice, stock and customer balance are not changed.'
          : 'Original copy with the invoice unit prices.' + (notes.length ? '' : ' Use Duplicate dispatch note to make a copy with lower prices.')}
      </p>
      {error && <p role="alert" className="text-sm text-[var(--erp-danger)]">{error}</p>}
    </div>} />;
}

function DuplicateForm({ invoice, onCancel, onSaved }: { invoice: SalesInvoice; onCancel: () => void; onSaved: (id: string) => void }) {
  const { data, saveDuplicateDispatchNote } = useErp();
  const [method, setMethod] = useState<'percent' | 'price'>('percent');
  const [percent, setPercent] = useState('');
  const [prices, setPrices] = useState(() => invoice.lines.map(line => String(line.unitPrice)));
  const [error, setError] = useState('');
  const items = new Map(data.items.map(item => [item.id, item]));
  const input: DuplicateDispatchInput = method === 'percent'
    ? { invoiceId: invoice.id, method, percent: percent.trim() === '' ? NaN : Number(percent) }
    : { invoiceId: invoice.id, method, unitPrices: prices.map(value => value.trim() === '' ? NaN : Number(value)) };
  let unitPrices: number[] | null = null;
  let problem = '';
  try { unitPrices = duplicateUnitPrices(invoice, input); } catch (failure) { problem = failure instanceof Error ? failure.message : String(failure); }
  const totals = duplicateTotals(invoice, unitPrices ?? invoice.lines.map(line => line.unitPrice));

  function generate() {
    if (problem) { setError(problem); return; }
    const result = saveDuplicateDispatchNote(input);
    if ('error' in result) setError(result.error);
    else onSaved(result.id);
  }

  return <Modal open maxWidth="max-w-3xl" title="Duplicate dispatch note" subtitle={invoice.invoiceNumber} onClose={onCancel}
    footer={<div className="flex flex-wrap justify-end gap-2">
      <button type="button" className={secondaryBtnClass} onClick={onCancel}>Back</button>
      <button type="button" className={primaryBtnClass} onClick={generate}>Generate</button>
    </div>}>
    <div className="space-y-4">
      <p className="text-sm text-fg-2 dark:text-fg-2">Print the dispatch note again with lower unit prices. It is saved as a duplicate; the original note, the invoice and the customer balance stay as they are.</p>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Lower the unit prices</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2"><input type="radio" name="duplicate-method" checked={method === 'percent'} onChange={() => { setMethod('percent'); setError(''); }} /> By percentage</label>
          <label className="flex items-center gap-2"><input type="radio" name="duplicate-method" checked={method === 'price'} onChange={() => { setMethod('price'); setError(''); }} /> Enter exact unit prices</label>
        </div>
      </fieldset>
      {method === 'percent' && <label className="block max-w-48 space-y-1 text-sm">
        <span>Reduce prices by (%)</span>
        <input className={inputClass} inputMode="decimal" type="number" min="0" max="100" step="any" value={percent} autoFocus
          onChange={event => { setPercent(event.target.value); setError(''); }} />
      </label>}
      <div className="overflow-x-auto rounded-lg border border-line dark:border-line">
        <table className="w-full text-left text-sm tabular-nums">
          <thead className="border-b border-line bg-surface-2 text-fg-3 dark:border-line dark:bg-surface dark:text-fg-3">
            <tr>{['Product', 'Units', 'Original unit price', 'Duplicate unit price', 'Amount'].map(header =>
              <th key={header} scope="col" className="whitespace-nowrap px-3 py-2 font-medium">{header}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line dark:divide-line">
            {invoice.lines.map((line, index) => {
              const name = items.get(line.itemId)?.name ?? 'Finished product';
              return <tr key={index}>
                <td className="px-3 py-2">{name}</td>
                <td className="px-3 py-2">{formatQty(line.qty)}</td>
                <td className="px-3 py-2">{money(line.unitPrice)}</td>
                <td className="px-3 py-2">{method === 'price'
                  ? <input className={cn(inputClass, 'w-32')} aria-label={'Duplicate unit price for ' + name} inputMode="decimal" type="number" min="0" step="any"
                      value={prices[index]} onChange={event => { setPrices(prices.map((value, at) => at === index ? event.target.value : value)); setError(''); }} />
                  : unitPrices ? money(unitPrices[index]) : '—'}</td>
                <td className="px-3 py-2">{unitPrices ? money(totals.amounts[index]) : '—'}</td>
              </tr>;
            })}
          </tbody>
        </table>
      </div>
      <dl className="ml-auto grid max-w-xs grid-cols-2 gap-x-4 gap-y-1 text-sm tabular-nums">
        <dt className="text-fg-3 dark:text-fg-3">Original shipment value</dt><dd className="text-right">{money(invoice.totalAmount)}</dd>
        {totals.discount > 0 && <><dt className="text-fg-3 dark:text-fg-3">Discount</dt><dd className="text-right">{unitPrices ? money(-totals.discount) : '—'}</dd></>}
        <dt className="font-semibold">Duplicate shipment value</dt><dd className="text-right font-semibold">{unitPrices ? money(totals.total) : '—'}</dd>
      </dl>
      {error && <p role="alert" className="text-sm text-[var(--erp-danger)]">{error}</p>}
    </div>
  </Modal>;
}
