'use client';

import { useMemo, useState } from 'react';
import { Banknote, Check, Copy, Phone, Printer, Send, TriangleAlert, WhatsApp } from '@/components/ui/icons';
import { Modal, inputClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { CustomerPaymentForm } from './CustomerPaymentsView';
import { PurchasePrintPreview } from './PurchasePrintPreview';
import { useErp } from '@/lib/erp-store';
import { DEFAULT_FACTORY_DETAILS } from '@/lib/erp-seed';
import { collectionReminder, collectionStatusLabel, pendingCollections, whatsappLink, whatsappNumber, type CollectionRow } from '@/lib/collections';
import { partyActivity } from '@/lib/party-ledger';
import { purchaseMoney as money } from '@/lib/print-purchase';
import { salesInvoiceDocument } from '@/lib/print-sales';
import { factoryDate } from '@/lib/procurement';
import { cn } from '@/lib/utils';

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const showDate = (date: string) => dateFormat.format(new Date(date + 'T00:00:00Z'));

const statusTone: Record<CollectionRow['status'], string> = {
  overdue: 'border-danger/30 bg-danger-soft text-danger',
  due_today: 'border-amber-300/60 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300',
  due_soon: 'border-amber-300/60 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300',
  upcoming: 'border-line bg-surface-2 text-fg-2',
};

/** One amount still to collect: the sale behind it, what came in so far, and a WhatsApp reminder ready to send. */
export function CollectionDetail({ rowId, onClose }: { rowId: string; onClose: () => void }) {
  const { data } = useErp();
  const today = factoryDate();
  const rows = pendingCollections(data, today);
  const row = rows.find(entry => entry.id === rowId);
  const [child, setChild] = useState<'pay' | 'print' | null>(null);
  const [whatsapp, setWhatsapp] = useState(false);
  const company = data.factoryDetails ?? DEFAULT_FACTORY_DETAILS;

  if (!row) return <Modal open onClose={onClose} title="Payment collected" maxWidth="max-w-md">
    <p className="flex items-center gap-2 text-[13px] text-fg-2"><Check className="size-4 text-success" aria-hidden="true" />Nothing is left to collect on this invoice.</p>
  </Modal>;

  const dealer = data.dealers.find(entry => entry.id === row.customerId);
  const invoice = row.kind === 'invoice' ? data.salesInvoices.find(entry => entry.id === row.id) : undefined;
  const customerRows = rows.filter(entry => entry.customerId === row.customerId);

  if (child === 'pay') return <CustomerPaymentForm preset={{ customerId: row.customerId, invoiceNumber: invoice ? row.reference : '', amount: invoice ? row.balance : undefined }}
    onClose={() => setChild(null)} />;
  if (child === 'print' && invoice) return <PurchasePrintPreview record={salesInvoiceDocument(data, invoice)} company={company} onClose={() => setChild(null)} />;

  const history = (partyActivity(data, 'ar').get(row.customerId) ?? [])
    .filter(line => line.invoiceId === row.id && line.id !== row.id)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.sequence ?? 0) - (b.sequence ?? 0));
  const otherOpen = customerRows.filter(entry => entry.id !== row.id);
  const overdueTotal = customerRows.filter(entry => entry.status === 'overdue').reduce((sum, entry) => sum + entry.balance, 0);
  const share = row.total > 0 ? Math.min(100, Math.round(row.collected / row.total * 100)) : 0;
  const itemName = (id: string) => data.items.find(item => item.id === id)?.name ?? 'Product';

  return <Modal open onClose={onClose} maxWidth="max-w-3xl" title={row.reference + (dealer ? ' · ' + dealer.name : '')}
    subtitle={(row.kind === 'invoice' ? 'Sales invoice' : 'Opening balance') + ' · ' + collectionStatusLabel(row)}>
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => setWhatsapp(open => !open)} aria-expanded={whatsapp} aria-controls="collection-whatsapp"
          className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#1f8f4e] px-3.5 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-[#187a42] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1f8f4e]">
          <WhatsApp className="size-4" aria-hidden="true" /> WhatsApp reminder
        </button>
        <button type="button" className={secondaryBtnClass} onClick={() => setChild('pay')}><Banknote className="size-4" aria-hidden="true" /> Record payment</button>
        {invoice && <button type="button" className={secondaryBtnClass} onClick={() => setChild('print')}><Printer className="size-4" aria-hidden="true" /> View invoice</button>}
      </div>

      {whatsapp && <WhatsAppPanel key={row.id} phone={dealer?.phone ?? ''}
        initialMessage={collectionReminder(row, dealer?.name ?? 'Sir', company.name.replace(/\s*\(Pvt\.\) Ltd\.?$/i, ''), customerRows)} />}

      <section aria-label="Amount due" className={cn('flex flex-wrap items-center justify-between gap-4 rounded-xl border px-4 py-3.5 sm:px-5', statusTone[row.status])}>
        <div className="min-w-0">
          <p className="text-xs font-medium opacity-80">{row.status === 'overdue' ? 'Overdue amount' : 'Amount due'}</p>
          <p className="mt-0.5 text-[26px] font-semibold leading-8 tracking-[-0.02em] tabular-nums">{money(row.balance)}</p>
        </div>
        <div className="text-right text-[13px]">
          <p className="flex items-center justify-end gap-1.5 font-semibold">{row.status === 'overdue' && <TriangleAlert className="size-4" aria-hidden="true" />}{collectionStatusLabel(row)}</p>
          <p className="mt-0.5 opacity-80">Due {showDate(row.dueDate)}</p>
        </div>
      </section>

      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line text-[13px] sm:grid-cols-3">
        {[
          [row.kind === 'invoice' ? 'Invoice date' : 'Opening date', showDate(row.date)],
          ['Collection period', row.termDays === 0 ? 'Cash on invoice' : row.termDays + ' days'],
          ['Due date', showDate(row.dueDate)],
          [row.kind === 'invoice' ? 'Invoice total' : 'Opening amount', money(row.total)],
          ['Collected so far', money(row.collected) + ' · ' + share + '%'],
          ['Balance', money(row.balance)],
        ].map(([label, value]) => <div key={label} className="min-w-0 bg-surface px-4 py-2.5">
          <dt className="text-xs text-fg-3">{label}</dt>
          <dd className="mt-0.5 truncate font-medium tabular-nums">{value}</dd>
        </div>)}
      </dl>

      {invoice && <section aria-labelledby="collection-sale">
        <h3 id="collection-sale" className="text-[13px] font-semibold">The sale</h3>
        <div className="mt-2 overflow-x-auto rounded-xl border border-line">
          <table className="w-full text-left text-[13px] tabular-nums">
            <thead className="bg-surface-2 text-xs text-fg-3"><tr>
              <th scope="col" className="px-4 py-2 font-medium">Product</th>
              <th scope="col" className="px-4 py-2 text-right font-medium">Qty</th>
              <th scope="col" className="whitespace-nowrap px-4 py-2 text-right font-medium">Unit price</th>
              <th scope="col" className="px-4 py-2 text-right font-medium">Amount</th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {invoice.lines.map((line, index) => <tr key={index}>
                <td className="px-4 py-2">{itemName(line.itemId)}</td>
                <td className="px-4 py-2 text-right">{line.qty.toLocaleString('en-PK')}</td>
                <td className="whitespace-nowrap px-4 py-2 text-right">{money(line.unitPrice)}</td>
                <td className="whitespace-nowrap px-4 py-2 text-right">{money(line.lineTotal)}</td>
              </tr>)}
            </tbody>
            <tfoot className="border-t border-line text-fg-2">
              {(invoice.discount > 0 || (invoice.tax ?? 0) > 0) && <tr><td colSpan={3} className="px-4 pt-2 text-right">Subtotal</td><td className="px-4 pt-2 text-right">{money(invoice.subtotal)}</td></tr>}
              {invoice.discount > 0 && <tr><td colSpan={3} className="px-4 pt-1 text-right">Discount{invoice.discountPercent ? ' (' + invoice.discountPercent + '%)' : ''}</td><td className="px-4 pt-1 text-right">−{money(invoice.discount)}</td></tr>}
              {(invoice.tax ?? 0) > 0 && <tr><td colSpan={3} className="px-4 pt-1 text-right">Sales tax{invoice.taxRate ? ' (' + invoice.taxRate + '%)' : ''}</td><td className="px-4 pt-1 text-right">{money(invoice.tax ?? 0)}</td></tr>}
              <tr className="font-semibold text-fg"><td colSpan={3} className="px-4 py-2 text-right">Invoice total</td><td className="whitespace-nowrap px-4 py-2 text-right">{money(invoice.totalAmount)}</td></tr>
            </tfoot>
          </table>
        </div>
      </section>}

      <section aria-labelledby="collection-history">
        <h3 id="collection-history" className="text-[13px] font-semibold">Payments and credits</h3>
        {history.length ? <ul className="mt-2 divide-y divide-line rounded-xl border border-line text-[13px]">
          {history.map(line => <li key={line.id} className="flex items-center justify-between gap-3 px-4 py-2">
            <span className="min-w-0"><span className="font-medium">{line.description}</span>
              <span className="block truncate text-xs text-fg-3">{showDate(line.date)} · {line.reference}</span></span>
            <span className={cn('shrink-0 font-medium tabular-nums', line.amount < 0 ? 'text-success' : 'text-fg')}>{line.amount < 0 ? '−' : '+'}{money(Math.abs(line.amount))}</span>
          </li>)}
        </ul> : <p className="mt-2 rounded-xl border border-dashed border-line px-4 py-3 text-[13px] text-fg-3">No payment received yet.</p>}
      </section>

      <section aria-labelledby="collection-customer" className="rounded-xl border border-line px-4 py-3 text-[13px]">
        <h3 id="collection-customer" className="font-semibold">{dealer?.name ?? 'Unknown customer'}</h3>
        <p className="mt-0.5 text-xs text-fg-3">{[dealer?.code, dealer?.city, dealer?.phone || 'No phone saved'].filter(Boolean).join(' · ')}</p>
        <p className="mt-2 text-fg-2">
          {otherOpen.length ? <>{otherOpen.length} other {otherOpen.length === 1 ? 'invoice' : 'invoices'} open with this customer · </> : <>No other open invoices · </>}
          <span className={cn('font-medium', overdueTotal > 0 && 'text-danger')}>{money(overdueTotal)} overdue in total</span>
        </p>
      </section>
    </div>
  </Modal>;
}

function WhatsAppPanel({ phone, initialMessage }: { phone: string; initialMessage: string }) {
  const [number, setNumber] = useState(phone);
  const [message, setMessage] = useState(initialMessage);
  const [copied, setCopied] = useState<'number' | 'message' | null>(null);
  const digits = whatsappNumber(number);
  const landline = digits.startsWith('92') && !digits.startsWith('923');
  const link = useMemo(() => digits ? whatsappLink(number, message) : 'https://wa.me/?text=' + encodeURIComponent(message), [digits, number, message]);

  async function copy(what: 'number' | 'message') {
    const text = what === 'number' ? (digits ? '+' + digits : number) : message;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      window.setTimeout(() => setCopied(current => current === what ? null : current), 1800);
    } catch {
      setCopied(null);
    }
  }

  const copyButton = (what: 'number' | 'message', label: string) => <button type="button" onClick={() => copy(what)} className={cn(secondaryBtnClass, 'h-9 shrink-0')}>
    {copied === what ? <Check className="size-4 text-success" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
    <span aria-live="polite">{copied === what ? 'Copied' : label}</span>
  </button>;

  return <section id="collection-whatsapp" aria-label="WhatsApp reminder" className="space-y-3 rounded-xl border border-[#1f8f4e]/30 bg-[#1f8f4e]/[0.05] p-4">
    <div>
      <label htmlFor="whatsapp-number" className="text-xs font-medium text-fg-2">Customer WhatsApp number</label>
      <div className="mt-1 flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Phone className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-3" aria-hidden="true" />
          <input id="whatsapp-number" type="tel" inputMode="tel" value={number} onChange={event => setNumber(event.target.value)} placeholder="0300-1234567"
            className={cn(inputClass, 'pl-9 font-mono tabular-nums')} aria-describedby="whatsapp-number-hint" />
        </div>
        {copyButton('number', 'Copy number')}
      </div>
      <p id="whatsapp-number-hint" className={cn('mt-1 text-xs', landline || !digits ? 'text-amber-700 dark:text-amber-300' : 'text-fg-3')}>
        {!number.trim() ? 'No number saved for this customer. Type one, or send and choose the contact in WhatsApp.'
          : !digits ? 'This does not look like a phone number. Check it, or send and choose the contact in WhatsApp.'
          : landline ? 'This looks like a landline. WhatsApp needs the customer’s mobile number.'
          : 'WhatsApp opens a chat with +' + digits + '.'}
      </p>
    </div>
    <div>
      <div className="flex items-end justify-between gap-2">
        <label htmlFor="whatsapp-message" className="text-xs font-medium text-fg-2">Message</label>
        <button type="button" onClick={() => setMessage(initialMessage)} disabled={message === initialMessage}
          className="text-xs font-medium text-accent-ink disabled:text-fg-4">Reset message</button>
      </div>
      <textarea id="whatsapp-message" value={message} onChange={event => setMessage(event.target.value)} rows={11}
        className={cn(inputClass, 'mt-1 h-auto resize-y py-2 leading-5')} />
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      {copyButton('message', 'Copy message')}
      <a href={link} target="_blank" rel="noopener noreferrer"
        className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#1f8f4e] px-4 text-[13px] font-semibold text-white shadow-sm transition-colors hover:bg-[#187a42] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1f8f4e]">
        <Send className="size-4" aria-hidden="true" /> Send on WhatsApp
      </a>
    </div>
    <p className="text-xs text-fg-3">Opens WhatsApp Desktop or WhatsApp Web with this message typed in. Press send there.</p>
  </section>;
}
