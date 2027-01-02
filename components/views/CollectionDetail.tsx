'use client';

import { useEffect, useMemo, useState } from 'react';
import { Banknote, Check, Copy, FileText, Phone, Send, TriangleAlert, WhatsApp } from '@/components/ui/icons';
import { Modal, inputClass } from '@/components/ui/Primitives';
import { DateField } from '@/components/ui/DateField';
import { GlassCheckbox, PrimaryButton, PrimaryLink, SecondaryButton } from '@/components/ui/Glass';
import { Spinner } from '@/components/ui/Loading';
import { CustomerPaymentForm } from './CustomerPaymentsView';
import { PurchasePrintPreview } from './PurchasePrintPreview';
import { useErp } from '@/lib/erp-store';
import { DEFAULT_FACTORY_DETAILS } from '@/lib/erp-seed';
import { collectionReminder, collectionStatusLabel, pendingCollections, whatsappLink, whatsappNumber, type CollectionRow, type ReminderTerms } from '@/lib/collections';
import { partyActivity } from '@/lib/party-ledger';
import { purchaseMoney as money, type PurchaseDocument } from '@/lib/print-purchase';
import { paymentReminderDocument, reminderInvoiceDocument } from '@/lib/print-reminder';
import { factoryDate } from '@/lib/procurement';
import { purchasePdfFile } from '@/lib/purchase-paper';
import { saleLineProduct } from '@/lib/sales';
import { cn } from '@/lib/utils';

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const showDate = (date: string) => dateFormat.format(new Date(date + 'T00:00:00Z'));

const statusTone: Record<CollectionRow['status'], string> = {
  overdue: 'border-danger/30 bg-danger-soft text-danger',
  due_today: 'border-warning/30 bg-warning-soft text-warning',
  due_soon: 'border-warning/30 bg-warning-soft text-warning',
  upcoming: 'border-line bg-surface-2 text-fg-2',
};

/** What the user typed for this reminder. `null` follows the books. None of it changes them. */
interface ReminderDraft {
  number: string | null;
  amount: string | null;
  dueDate: string | null;
  noDueDate: boolean;
  message: string | null;
  /** Papers to send with the message, by id. */
  attached: string[];
}

interface ReminderPaper { id: string; name: string; hint: string; record: PurchaseDocument }

const REMINDER_PAPER = 'payment-reminder';

/** One amount still to collect: the sale behind it, what came in so far, and a WhatsApp reminder ready to send. */
export function CollectionDetail({ rowId, onClose, startWithWhatsApp = false }: { rowId: string; onClose: () => void; startWithWhatsApp?: boolean }) {
  const { data } = useErp();
  const today = factoryDate();
  const rows = pendingCollections(data, today);
  const row = rows.find(entry => entry.id === rowId);
  const [child, setChild] = useState<'pay' | { paper: string } | null>(null);
  const [whatsapp, setWhatsapp] = useState(startWithWhatsApp);
  const [draft, setDraft] = useState<ReminderDraft>({ number: null, amount: null, dueDate: null, noDueDate: false, message: null, attached: [] });
  const change = (part: Partial<ReminderDraft>) => setDraft(current => ({ ...current, ...part }));
  const company = data.factoryDetails ?? DEFAULT_FACTORY_DETAILS;

  if (!row) return <Modal open onClose={onClose} title="Payment collected" maxWidth="max-w-md">
    <p className="flex items-center gap-2 text-[13px] text-fg-2"><Check className="size-4 text-success" aria-hidden="true" />Nothing is left to collect on this invoice.</p>
  </Modal>;

  const dealer = data.dealers.find(entry => entry.id === row.customerId);
  const invoice = row.kind === 'invoice' ? data.salesInvoices.find(entry => entry.id === row.id) : undefined;
  const customerRows = rows.filter(entry => entry.customerId === row.customerId);

  if (child === 'pay') return <CustomerPaymentForm preset={{ customerId: row.customerId, invoiceNumber: invoice ? row.reference : '', amount: invoice ? row.balance : undefined }}
    onClose={() => setChild(null)} />;

  const amount = draft.amount === null ? row.balance : Math.round(Number(draft.amount) * 100) / 100;
  const amountOk = Number.isFinite(amount) && amount > 0;
  const dueDate = draft.dueDate ?? row.dueDate;
  const dateOk = draft.noDueDate || /^\d{4}-\d{2}-\d{2}$/.test(dueDate);
  const terms: ReminderTerms = { amount: amountOk ? amount : row.balance, dueDate: draft.noDueDate ? null : dateOk ? dueDate : row.dueDate };
  const papers: ReminderPaper[] = [
    ...(invoice ? [{ id: invoice.id, name: 'Invoice ' + row.reference, hint: money(row.balance) + ' unpaid', record: reminderInvoiceDocument(data, invoice, row.balance, terms) }] : []),
    { id: REMINDER_PAPER, name: 'Payment reminder', hint: 'Shows the amount due', record: paymentReminderDocument(data, row, terms, today) },
    ...customerRows.flatMap(entry => {
      const other = entry.kind === 'invoice' && entry.id !== row.id && data.salesInvoices.find(sale => sale.id === entry.id);
      return other ? [{ id: entry.id, name: 'Invoice ' + entry.reference, hint: money(entry.balance) + ' unpaid · ' + collectionStatusLabel(entry),
        record: reminderInvoiceDocument(data, other, entry.balance, { amount: entry.balance, dueDate: draft.noDueDate ? null : entry.dueDate }) }] : [];
    }),
  ];
  const openPaper = child ? papers.find(paper => paper.id === child.paper) : undefined;
  if (openPaper) {
    const added = draft.attached.includes(openPaper.id);
    return <PurchasePrintPreview record={openPaper.record} company={company} onClose={() => setChild(null)}
      extraActions={<SecondaryButton type="button" className="[&_svg]:text-[#25a35a]" onClick={() => {
        if (!added) change({ attached: [...draft.attached, openPaper.id] });
        setWhatsapp(true);
        setChild(null);
      }}><WhatsApp aria-hidden="true" /> {added ? 'Back to reminder' : 'Add to reminder'}</SecondaryButton>} />;
  }

  const history = (partyActivity(data, 'ar').get(row.customerId) ?? [])
    .filter(line => line.invoiceId === row.id && line.id !== row.id)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.sequence ?? 0) - (b.sequence ?? 0));
  const otherOpen = customerRows.filter(entry => entry.id !== row.id);
  const overdueTotal = customerRows.filter(entry => entry.status === 'overdue').reduce((sum, entry) => sum + entry.balance, 0);
  const share = row.total > 0 ? Math.min(100, Math.round(row.collected / row.total * 100)) : 0;

  return <Modal open onClose={onClose} maxWidth="max-w-3xl" title={row.reference + (dealer ? ' · ' + dealer.name : '')}
    subtitle={(row.kind === 'invoice' ? 'Sales invoice' : 'Opening balance') + ' · ' + collectionStatusLabel(row)}>
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <SecondaryButton type="button" onClick={() => setWhatsapp(open => !open)} aria-expanded={whatsapp} aria-controls="collection-whatsapp"
          className={cn('[&_svg]:text-[#25a35a]', whatsapp && 'border-line-strong bg-surface-2')}>
          <WhatsApp aria-hidden="true" /> WhatsApp reminder
        </SecondaryButton>
        <SecondaryButton type="button" onClick={() => setChild({ paper: papers[0].id })}><FileText aria-hidden="true" /> {invoice ? 'Invoice PDF' : 'Reminder PDF'}</SecondaryButton>
        <SecondaryButton type="button" onClick={() => setChild('pay')}><Banknote aria-hidden="true" /> Record payment</SecondaryButton>
      </div>

      {whatsapp && <WhatsAppPanel key={row.id} draft={draft} onChange={change} number={draft.number ?? dealer?.phone ?? ''} balance={row.balance}
        amount={draft.amount ?? String(row.balance)} amountOk={amountOk} dueDate={dueDate} dateOk={dateOk} papers={papers} company={company}
        customer={dealer?.name ?? 'Customer'} onView={id => setChild({ paper: id })}
        writtenMessage={collectionReminder(row, dealer?.name ?? 'Sir', company.name.replace(/\s*\(Pvt\.\) Ltd\.?$/i, ''), customerRows, terms)} />}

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
                <td className="px-4 py-2">{saleLineProduct(line, data.items.find(item => item.id === line.itemId)).name}{line.specification && <small className="block text-fg-3">{line.specification}</small>}</td>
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

/** The chosen papers as one PDF, made ahead so that sending can start the moment the button is pressed. */
function useReminderPdf(papers: ReminderPaper[], company: { name: string; address: string }, customer: string) {
  const [result, setResult] = useState<{ key: string; file: File | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = papers.length ? JSON.stringify([papers.map(paper => paper.record), company, customer, attempt]) : '';
  useEffect(() => {
    if (!key) return;
    let current = true;
    const [records, header, name] = JSON.parse(key) as [PurchaseDocument[], typeof company, string];
    // A short wait, so typing an amount does not make a PDF for every digit.
    const timer = window.setTimeout(async () => {
      const file = await purchasePdfFile(records, header, records.length > 1
        ? 'Payment-reminder-' + (name.replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '') || 'customer') + '.pdf' : undefined).catch(() => null);
      if (current) setResult({ key, file });
    }, 350);
    return () => { current = false; window.clearTimeout(timer); };
  }, [key]);
  const done = !!key && result?.key === key;
  return { file: done ? result.file : null, failed: done && !result.file, retry: () => setAttempt(count => count + 1) };
}

function savePdf(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

function WhatsAppPanel({ draft, onChange, number, balance, amount, amountOk, dueDate, dateOk, papers, company, customer, onView, writtenMessage }: {
  draft: ReminderDraft;
  onChange: (part: Partial<ReminderDraft>) => void;
  number: string;
  balance: number;
  amount: string;
  amountOk: boolean;
  dueDate: string;
  dateOk: boolean;
  papers: ReminderPaper[];
  company: { name: string; address: string };
  customer: string;
  onView: (id: string) => void;
  writtenMessage: string;
}) {
  const [copied, setCopied] = useState<'number' | 'message' | null>(null);
  const [feedback, setFeedback] = useState('');
  const message = draft.message ?? writtenMessage;
  const digits = whatsappNumber(number);
  const landline = digits.startsWith('92') && !digits.startsWith('923');
  const link = useMemo(() => digits ? whatsappLink(number, message) : 'https://wa.me/?text=' + encodeURIComponent(message), [digits, number, message]);
  const chosen = papers.filter(paper => draft.attached.includes(paper.id));
  const pdf = useReminderPdf(amountOk && dateOk ? chosen : [], company, customer);
  // Phones hand the PDF straight to WhatsApp. A WhatsApp link can only carry text, so elsewhere the PDF is saved for attaching.
  const sharesFiles = !!pdf.file && window.matchMedia('(pointer: coarse)').matches && !!navigator.share && !!navigator.canShare?.({ files: [pdf.file] });
  const changedTerms = draft.amount !== null || draft.dueDate !== null || draft.noDueDate;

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

  async function shareWithPdf(file: File) {
    setFeedback('');
    // Some phones drop the text when a file is shared, so it is also ready to paste.
    void navigator.clipboard?.writeText(message).catch(() => undefined);
    try {
      await navigator.share({ files: [file], text: message });
      setFeedback('If the message did not come along with the PDF, paste it in the chat. It is copied.');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      savePdf(file);
      setFeedback('Sharing did not open, so ' + file.name + ' was downloaded. Attach it in the WhatsApp chat.');
    }
  }

  const copyButton = (what: 'number' | 'message', label: string) => <SecondaryButton type="button" onClick={() => copy(what)} className="h-9 shrink-0">
    {copied === what ? <Check className="size-4 text-success" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
    <span aria-live="polite">{copied === what ? 'Copied' : label}</span>
  </SecondaryButton>;

  return <section id="collection-whatsapp" aria-label="WhatsApp reminder" className="space-y-4 rounded-xl border border-line bg-surface-2/60 p-4">
    <div>
      <label htmlFor="whatsapp-number" className="text-xs font-medium text-fg-2">Customer WhatsApp number</label>
      <div className="mt-1 flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Phone className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-3" aria-hidden="true" />
          <input id="whatsapp-number" type="tel" inputMode="tel" value={number} onChange={event => onChange({ number: event.target.value })} placeholder="0300-1234567"
            className={cn(inputClass, 'pl-9 font-mono tabular-nums')} aria-describedby="whatsapp-number-hint" />
        </div>
        {copyButton('number', 'Copy number')}
      </div>
      <p id="whatsapp-number-hint" className={cn('mt-1 text-xs', landline || !digits ? 'text-warning' : 'text-fg-3')}>
        {!number.trim() ? 'No number saved for this customer. Type one, or send and choose the contact in WhatsApp.'
          : !digits ? 'This does not look like a phone number. Check it, or send and choose the contact in WhatsApp.'
          : landline ? 'This looks like a landline. WhatsApp needs the customer’s mobile number.'
          : 'WhatsApp opens a chat with +' + digits + '.'}
      </p>
    </div>
    <div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="reminder-amount" className="text-xs font-medium text-fg-2">Amount due (PKR)</label>
          <input id="reminder-amount" type="number" inputMode="decimal" min="0.01" step="0.01" value={amount} onChange={event => onChange({ amount: event.target.value })}
            className={cn(inputClass, 'mt-1 tabular-nums')} aria-invalid={!amountOk} aria-describedby="reminder-amount-hint" />
          <p id="reminder-amount-hint" className={cn('mt-1 text-xs', !amountOk || Number(amount) > balance ? 'text-warning' : 'text-fg-3')}>
            {!amountOk ? 'Type an amount above 0.' : Number(amount) > balance ? 'More than the balance in your books, ' + money(balance) + '.' : 'Balance in your books: ' + money(balance)}
          </p>
        </div>
        <div>
          <label htmlFor="reminder-due" className="text-xs font-medium text-fg-2">Due date</label>
          <DateField id="reminder-due" value={draft.noDueDate ? '' : dueDate} disabled={draft.noDueDate} onChange={event => onChange({ dueDate: event.target.value })}
            className={cn(inputClass, 'mt-1')} aria-invalid={!dateOk} />
          <label className="mt-1.5 flex w-fit items-center gap-2 text-[13px]">
            <GlassCheckbox checked={draft.noDueDate} onChange={noDueDate => onChange({ noDueDate })} /> No due date
          </label>
          {!dateOk && <p className="mt-1 text-xs text-warning">Pick a date, or tick No due date.</p>}
        </div>
      </div>
      {changedTerms && <p className="mt-2 flex flex-wrap items-center gap-x-2 text-xs text-fg-3">
        Only this reminder and its PDF use these. Your books stay the same.
        <button type="button" onClick={() => onChange({ amount: null, dueDate: null, noDueDate: false })} className="font-medium text-accent-ink">Use the books again</button>
      </p>}
    </div>
    <fieldset className="min-w-0">
      <legend className="text-xs font-medium text-fg-2">Send a PDF with it (optional)</legend>
      <ul className="mt-1 max-h-56 divide-y divide-line overflow-y-auto rounded-lg border border-line bg-surface">
        {papers.map(paper => <li key={paper.id} className="flex items-center justify-between gap-3 px-3 py-1.5">
          <label className="flex min-w-0 flex-1 items-center gap-2.5 py-0.5 text-[13px]">
            <GlassCheckbox checked={draft.attached.includes(paper.id)} onChange={checked => {
              setFeedback('');
              onChange({ attached: checked ? [...draft.attached, paper.id] : draft.attached.filter(id => id !== paper.id) });
            }} />
            <span className="min-w-0"><span className="block truncate font-medium">{paper.name}</span><span className="block truncate text-xs text-fg-3">{paper.hint}</span></span>
          </label>
          <SecondaryButton type="button" onClick={() => onView(paper.id)} aria-label={'View ' + paper.name + ' PDF'} className="h-8 shrink-0 px-2.5"><FileText aria-hidden="true" /> View</SecondaryButton>
        </li>)}
      </ul>
    </fieldset>
    <div>
      <div className="flex items-end justify-between gap-2">
        <label htmlFor="whatsapp-message" className="text-xs font-medium text-fg-2">Message</label>
        <button type="button" onClick={() => onChange({ message: null })} disabled={message === writtenMessage}
          className="text-xs font-medium text-accent-ink disabled:text-fg-4">Reset message</button>
      </div>
      <textarea id="whatsapp-message" value={message} onChange={event => onChange({ message: event.target.value })} rows={11}
        className={cn(inputClass, 'mt-1 h-auto resize-y py-2 leading-5')} />
      {draft.message !== null && message !== writtenMessage && <p className="mt-1 text-xs text-fg-3">You edited this message, so a new amount or date will not change it. Reset message writes it again.</p>}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      {copyButton('message', 'Copy message')}
      {!amountOk || !dateOk || (chosen.length > 0 && !pdf.file && !pdf.failed) ? <PrimaryButton type="button" disabled>
        {amountOk && dateOk ? <Spinner label="Preparing PDF" /> : <Send aria-hidden="true" />} {amountOk && dateOk ? 'Preparing PDF' : 'Send on WhatsApp'}
      </PrimaryButton>
        : pdf.failed ? <SecondaryButton type="button" onClick={pdf.retry}>Try the PDF again</SecondaryButton>
        : pdf.file && sharesFiles ? <PrimaryButton type="button" onClick={() => shareWithPdf(pdf.file!)}><Send aria-hidden="true" /> Send with PDF</PrimaryButton>
        : <PrimaryLink href={link} target="_blank" rel="noopener noreferrer" onClick={() => {
          if (!pdf.file) return;
          savePdf(pdf.file);
          setFeedback('Downloaded ' + pdf.file.name + '. In the WhatsApp chat, press + and choose it from Downloads, or drag it in.');
        }}><Send aria-hidden="true" /> {pdf.file ? 'Download PDF and open WhatsApp' : 'Send on WhatsApp'}</PrimaryLink>}
    </div>
    <p role="status" className={cn('text-xs', feedback ? 'font-medium text-fg-2' : pdf.failed ? 'text-warning' : 'text-fg-3')}>
      {feedback || (pdf.failed ? 'The PDF could not be made. Try again, or untick it to send the message alone.'
        : sharesFiles ? 'Your phone asks where to send it. Choose WhatsApp, then the customer.'
        : chosen.length ? 'WhatsApp does not let a website attach files. The PDF is saved to your computer and the chat opens with the message typed in. Add the PDF there and press send.'
        : 'Opens WhatsApp Desktop or WhatsApp Web with this message typed in. Press send there.')}
    </p>
  </section>;
}
