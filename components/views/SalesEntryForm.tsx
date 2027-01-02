'use client';

import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Package, Pencil, Plus, Trash2 } from '@/components/ui/icons';
import { Modal } from '@/components/ui/Primitives';
import { GlassAccordion, GlassAccordionContent, GlassAccordionItem, GlassAccordionTrigger } from '@/components/liquid-glass/glass-accordion';
import { PrimaryButton, SecondaryButton, dangerIconButtonClass } from '@/components/ui/Glass';
import { IconAction } from '@/components/ui/IconAction';
import { DocumentLineEditor, type DocumentLineValues } from './DocumentLineEditor';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { documentEntryLayout, ProcurementDate, procurementInputClass as inputClass } from './ProcurementControls';
import { useErp } from '@/lib/erp-store';
import { formatQty, getRolePermissions } from '@/lib/erp-engine';
import { factoryDate, shiftDate } from '@/lib/procurement';
import { billShortLinesWithoutStock, saleLineKey, saleLineProduct, saleProductKey, invoiceDiscountJournal, invoicePriceTerms, dispatchDate, orderInvoiced, returnAmounts, salesAmount, salesInvoiceDetails, salesInvoiceTotals, collectionDays, salesOrderLines, type SalesReturnInput } from '@/lib/sales';
import { cn } from '@/lib/utils';
import { purchaseMoney as money } from '@/lib/print-purchase';
import { EntryUpdateReason, useEntryUpdate } from './EntryUpdate';
import type { PreviousBalance, SalesInvoice, SalesOrder, SalesOrderLine, SalesReturn } from '@/lib/erp-types';
import { customerBalanceBefore } from '@/lib/party-ledger';
import { ReturnNoteLines, type ReturnNoteLine } from './ReturnNoteLines';
import { Select } from '@/components/ui/Select';
import { availableStock } from '@/lib/item-master';
import { itemCategory, productCategories } from '@/lib/product-categories';

type InvoiceForm = { kind: 'invoice'; order?: SalesOrder; draft?: SalesInvoice; posted?: SalesInvoice };
type ReturnForm = { kind: 'return'; invoiceId?: string; edit?: SalesReturn[] };
type OrderForm = { kind: 'order'; editOrder?: SalesOrder };
export type SalesFormState = OrderForm | InvoiceForm | ReturnForm;

function Field({ name, label, children }: { name: string; label: string; children: ReactNode }) {
  return <div className="min-w-0 space-y-1"><label htmlFor={name} className={documentEntryLayout.label}>{label}</label>{children}</div>;
}

const panel = 'min-w-0 rounded-xl border border-line bg-surface-2 p-3 dark:bg-surface sm:p-4';
const muted = 'text-sm text-fg-3 ';

function TotalsRow({ label, value }: { label: string; value: ReactNode }) {
  return <div className="flex items-center justify-between gap-3"><span>{label}</span><strong className="tabular-nums">{value}</strong></div>;
}

/** One line of the invoice totals: label, an optional control, and the amount, so every amount lines up on the right. */
function AmountRow({ label, labelFor, control, value, note, strong }: { label: string; labelFor?: string; control?: ReactNode; value: ReactNode; note?: ReactNode; strong?: boolean }) {
  return <div>
    <div className="grid grid-cols-[minmax(min-content,1fr)_auto_minmax(5rem,auto)] items-center gap-x-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(6.5rem,auto)] sm:gap-x-3">
      {labelFor ? <label htmlFor={labelFor}>{label}</label> : <span>{label}</span>}
      <div className="flex items-center justify-end gap-1.5">{control}</div>
      <span className={cn('text-right tabular-nums', strong ? 'text-base font-semibold' : 'font-medium')}>{value}</span>
    </div>
    {note}
  </div>;
}

/** A number box joined to its unit, or to a PKR/% switch, inside one field border. */
function AmountInput({ id, unit, units, unitsLabel = 'Discount type', onUnit, value, onChange, invalid, readOnly, max, label, className = 'w-32 sm:w-44' }: {
  id: string; value: string; onChange: (value: string) => void; label?: string;
  unit?: string; units?: { value: string; text: string; label: string }[]; unitsLabel?: string; onUnit?: (value: string) => void; className?: string;
  invalid?: boolean; readOnly?: boolean; max?: number;
}) {
  return <div className={cn('erp-input-group', className)}>
    <input id={id} type="number" inputMode="decimal" min="0" max={max} step="0.01" placeholder="0" value={value} readOnly={readOnly}
      aria-label={label} aria-invalid={invalid ? true : undefined} onChange={event => onChange(event.target.value)} />
    {units && onUnit ? <div role="radiogroup" aria-label={unitsLabel} className="erp-input-addon">
      {units.map(option => <button key={option.value} type="button" role="radio" aria-label={option.label}
        aria-checked={unit === option.value} onClick={() => onUnit(option.value)}>{option.text}</button>)}
    </div> : <span className="erp-input-addon" aria-hidden="true">{unit}</span>}
  </div>;
}

export function SalesEntryForm({ form, onClose }: { form: SalesFormState; onClose: () => void }) {
  return form.kind === 'return' ? <SalesReturnForm form={form} onClose={onClose} /> : <SalesDocumentForm form={form} onClose={onClose} />;
}

const correctionFields = [
  ['vehicleNumber', 'Vehicle number'],
  ['driverName', 'Driver name'],
  ['notes', 'Invoice notes'],
  ['discount', 'Invoice discount'],
  ['items', 'Invoice lines'],
  ['previousBalance', 'Previous balance'],
] as const;
const correctionDate = new Intl.DateTimeFormat('en-PK', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Karachi' });

function InvoiceCorrectionHistory({ invoice }: { invoice: SalesInvoice }) {
  const history = invoice.detailCorrections ?? [];
  return history.length > 0 && <GlassAccordion variant="tiles" tint={1} bounce={false} className="w-full text-sm"><GlassAccordionItem value="history">
        <GlassAccordionTrigger>Correction history ({history.length})</GlassAccordionTrigger>
        <GlassAccordionContent>
        <ol className="mt-2 divide-y divide-line dark:divide-line">{history.map(entry => <li key={entry.id} className="space-y-1 py-2">
          <p className="font-medium">{entry.reason}</p>
          <p className="text-xs text-fg-3">{correctionDate.format(new Date(entry.at))} · <span className="capitalize">{entry.role.replaceAll('_', ' ')}</span></p>
          <dl>
            {correctionFields.filter(([field]) => entry.before[field] !== entry.after[field]).map(([field, label]) => <div key={field} className="my-1">
              <dt className="font-medium">{label}</dt>
              <dd className={muted + ' wrap-break-word'}>Before {entry.before[field] ?? '—'}<br />After {entry.after[field] ?? '—'}</dd>
            </div>)}
          </dl>
        </li>)}</ol>
      </GlassAccordionContent></GlassAccordionItem></GlassAccordion>;
}

function SalesDocumentForm({ form, onClose }: { form: OrderForm | InvoiceForm; onClose: () => void }) {
  const { data, role, saveSale } = useErp();
  const id = useId();
  const today = factoryDate();
  const invoice = form.kind === 'invoice';
  const [orderId, setOrderId] = useState(invoice ? form.order?.id ?? '' : '');
  const fixedOrder = invoice ? form.order : undefined;
  const editOrder = form.kind === 'order' ? form.editOrder : undefined;
  const order = data.salesOrders?.find(entry => entry.id === orderId);
  const draft = invoice ? form.draft : undefined;
  const posted = invoice ? form.posted : undefined;
  const savedInvoice = posted ?? draft;
  const postedTerms = posted && invoicePriceTerms(data, posted);
  const postedDetails = posted && salesInvoiceDetails(data, posted);
  const canEditDiscount = !!posted && Boolean(invoiceDiscountJournal(data, posted, role));
  const [correctionReason, setCorrectionReason] = useState('');
  const fans = data.items.filter(item => item.role === 'finished_good' && item.status === 'active');
  const categories = productCategories(data);
  const itemById = new Map(data.items.map(item => [item.id, item]));
  const ordered = order ? salesOrderLines(order) : [];
  const [dealerId, setDealerId] = useState(savedInvoice?.dealerId ?? order?.dealerId ?? editOrder?.dealerId ?? '');
  const [lines, setLines] = useState<SalesOrderLine[]>(() => {
    if (editOrder) return salesOrderLines(editOrder);
    if (savedInvoice) return savedInvoice.lines.map((line, index) => ({ itemId: line.itemId, quantity: line.qty, unitPrice: postedTerms ? postedTerms.unitPrices[index] : line.unitPrice,
      description: line.description, specification: line.specification, unit: line.unit, noStock: line.noStock,
      orderId: line.orderId ?? (line.itemId ? savedInvoice.salesOrderId : undefined), externalOrderReference: line.externalOrderReference ?? savedInvoice.externalOrderReference }));
    if (order) return ordered.map(line => ({ ...line, orderId: order.id, quantity: line.quantity - orderInvoiced(data, order, line) })).filter(line => line.quantity > 0);
    return [];
  });
  const [lineEditor, setLineEditor] = useState<number | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const selectedLine = lines[selectedIndex] ?? lines[0];
  const editingLine = lineEditor === null ? undefined : lines[lineEditor];
  const lineModels = data.items.filter(item => item.id === editingLine?.itemId || (item.role === 'finished_good' && item.status === 'active'))
    .map(item => ({ value: item.id, label: item.name, detail: item.sku }));
  /** The product key of the chosen product: an item, or a typed product on the sales order. */
  const [model, setModel] = useState('');
  /** The name of a product that is not in the items list, typed for this document only. */
  const [typedName, setTypedName] = useState('');
  const [specification, setSpecification] = useState('');
  const [unit, setUnit] = useState('units');
  const [external, setExternal] = useState(draft?.externalOrderReference ?? '');
  const [quantity, setQuantity] = useState('');
  const [price, setPrice] = useState('');
  const [discount, setDiscount] = useState(savedInvoice && !(draft?.discountPercent) ? String(postedTerms ? postedTerms.discount : savedInvoice.discount) : '');
  const [discountMode, setDiscountMode] = useState<'amount' | 'percent'>(draft?.discountPercent ? 'percent' : 'amount');
  const [discountPercent, setDiscountPercent] = useState(draft?.discountPercent ? String(draft.discountPercent) : '');
  const [taxRate, setTaxRate] = useState(savedInvoice?.taxRate ? String(savedInvoice.taxRate) : '');
  const savedBalance = savedInvoice?.previousBalance;
  /** Where the previous balance comes from. Until the user picks, a customer who owes something gets it from their account. */
  const [balanceChoice, setBalanceChoice] = useState<PreviousBalance['source'] | undefined>(savedInvoice ? savedBalance?.source ?? 'typed' : undefined);
  const [typedBalance, setTypedBalance] = useState(savedBalance?.source === 'typed' ? String(savedBalance.amount) : '');
  const [error, setError] = useState('');
  const [date, setDate] = useState(editOrder?.date ?? savedInvoice?.date ?? (order && order.date > today ? order.date : today));
  const orderLineLeft = (key: string) => order ? ordered.find(line => saleProductKey(line) === key && line.quantity > orderInvoiced(data, order, line)) : undefined;
  const chosenOrderLine = orderLineLeft(model);
  const orderedTyped = chosenOrderLine && !chosenOrderLine.itemId ? chosenOrderLine : undefined;
  const rate = chosenOrderLine?.unitPrice ?? Number(price);
  const lineAmount = salesAmount(Number(quantity) * rate);
  const linesChanged = posted?.lines.some((line, index) => lines[index].quantity !== line.qty || lines[index].unitPrice !== line.unitPrice);
  const accountBalance = invoice && dealerId ? customerBalanceBefore(data, dealerId, date || today, posted?.id) : 0;
  const balanceSource = balanceChoice ?? (accountBalance ? 'records' : 'typed');
  const previousBalance: PreviousBalance | undefined = balanceSource === 'records' ? { source: 'records' }
    : Number(typedBalance) ? { source: 'typed', amount: Number(typedBalance) } : undefined;
  const previousAmount = previousBalance?.source === 'typed' ? previousBalance.amount : accountBalance;
  const subtotal = posted && !linesChanged ? posted.subtotal : salesAmount(lines.reduce((sum, line) => sum + salesAmount(line.quantity * line.unitPrice), 0));
  const percentMode = !posted && discountMode === 'percent';
  const customerTerms = collectionDays(data.dealers.find(entry => entry.id === dealerId));
  const dueDate = posted?.dueDate ?? shiftDate(date || today, customerTerms);
  const dueLabel = new Date(dueDate + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    + (posted ? '' : customerTerms ? ' · ' + customerTerms + '-day collection period' : ' · cash on invoice');
  const totals = salesInvoiceTotals(subtotal, percentMode
    ? { discountPercent: Number(discountPercent) || 0, taxRate: Number(taxRate) || 0 }
    : { discount: Number(discount) || 0, taxRate: posted ? posted.taxRate : Number(taxRate) || 0 });
  const total = posted && !linesChanged && Number(discount) === posted.discount ? posted.totalAmount : totals.total;
  const discountProblem = percentMode
    ? (Number(discountPercent) < 0 || Number(discountPercent) > 100 ? 'Enter a discount between 0% and 100%.' : '')
    : (Number(discount) < 0 || Number(discount) > subtotal ? 'The discount cannot be more than the subtotal.' : '');
  const taxProblem = Number(taxRate) < 0 || Number(taxRate) > 100 ? 'Enter a tax rate between 0% and 100%.' : '';
  /** Units still to invoice on a sales order line; drafts are not counted, posted invoices are. */
  const leftOnOrder = (lineOrderId: string | undefined, key: string) => {
    const source = lineOrderId ? data.salesOrders?.find(entry => entry.id === lineOrderId) : undefined;
    const orderedLine = source && salesOrderLines(source).find(line => saleProductKey(line) === key);
    return source && orderedLine ? { left: orderedLine.quantity - orderInvoiced(data, source, orderedLine), number: source.number } : undefined;
  };
  const overOrder = (lineOrderId: string | undefined, key: string, count: number) => {
    const limit = invoice && !posted ? leftOnOrder(lineOrderId, key) : undefined;
    return limit && count > limit.left
      ? 'Only ' + formatQty(Math.max(0, limit.left)) + ' units are left to invoice on ' + limit.number + '.' : undefined;
  };
  const entryOver = chosenOrderLine && quantity ? overOrder(order?.id, model, Number(quantity)) : undefined;
  // Lines the stock cannot cover are billed without taking stock, so an invoice is never held up by the items list.
  const billed = invoice && !posted ? billShortLinesWithoutStock(data, lines) : lines;
  const chosenItem = itemById.get(model);
  const freeStock = (itemId: string) => Math.max(0, availableStock(itemById.get(itemId)!)) - billed.reduce((sum, line) => line.itemId === itemId && !line.noStock &&
    // Adding the same product to the same order again replaces its line.
    line.orderId !== (chosenOrderLine && order?.id) ? sum + line.quantity : sum, 0);
  const linesOver = lines.some(line => overOrder(line.orderId, saleProductKey(line), line.quantity));
  const title = invoice ? posted ? 'Edit sales invoice' : draft ? 'Edit draft invoice' : fixedOrder ? 'Invoice sales order' : 'New direct invoice' : editOrder ? 'Edit sales order' : 'New sales order';
  const titleNote = savedInvoice?.invoiceNumber ?? fixedOrder?.number ?? editOrder?.number;
  const hasEntry = Boolean(model || typedName || specification || quantity || price);
  const openOrders = (data.salesOrders ?? []).filter(entry => entry.dealerId === dealerId &&
    salesOrderLines(entry).some(line => line.quantity > orderInvoiced(data, entry, line)));
  const keyFor = (line: SalesOrderLine) => invoice ? saleLineKey(line) : saleProductKey(line);
  const minDate = (data.salesOrders ?? []).reduce((latest, entry) =>
    (entry.id === orderId || lines.some(line => line.orderId === entry.id)) && entry.date > latest ? entry.date : latest, '');

  function pullOrder(value: string) {
    const selected = openOrders.find(entry => entry.id === value);
    setOrderId(value);
    if (selected) {
      const additions = salesOrderLines(selected).map(line => ({
        ...line, orderId: selected.id, quantity: line.quantity - orderInvoiced(data, selected, line),
      })).filter(line => line.quantity > 0);
      setLines(current => [...current, ...additions.filter(line => !current.some(entry => saleLineKey(entry) === saleLineKey(line)))]);
    }
    clearEntry();
    setError('');
  }

  function openLine(index: number) {
    setSelectedIndex(index);
    setLineEditor(index);
  }

  function saveLine(values: DocumentLineValues) {
    if (!editingLine || lineEditor === null) return;
    const edited = { ...editingLine, itemId: values.itemId, quantity: Number(values.quantity), unitPrice: Number(values.rate),
      description: values.description?.trim(), specification: values.specification?.trim() || undefined, unit: values.unit?.trim() };
    if (lines.some((line, index) => index !== lineEditor && keyFor(line) === keyFor(edited))) {
      setError(invoice ? 'That product is already on this order reference.' : 'That product is already on this order.');
      setLineEditor(null);
      return;
    }
    setLines(current => current.map((line, index) => index === lineEditor ? edited : line));
    setLineEditor(null);
    setError('');
  }

  function clearEntry() {
    setModel('');
    setTypedName('');
    setSpecification('');
    setUnit('units');
    setQuantity('');
    setPrice('');
  }

  function addLine() {
    if (invoice && !dealerId) {
      setError('Choose a customer before adding a line.');
      return;
    }
    const count = Number(quantity);
    if ((!model && !typedName) || !Number.isSafeInteger(count) || count <= 0 || !Number.isFinite(rate) || rate <= 0 || salesAmount(rate) !== rate) {
      setError('Choose or type a product, then enter a whole quantity and a unit price.');
      return;
    }
    if (entryOver) return;
    const added: SalesOrderLine = { itemId: chosenOrderLine?.itemId ?? model, quantity: count, unitPrice: rate,
      specification: (orderedTyped ? '' : specification.trim()) || chosenOrderLine?.specification,
      ...(orderedTyped ? { description: orderedTyped.description, unit: orderedTyped.unit } : typedName ? { description: typedName, unit: unit.trim() || 'units' } : {}),
      ...(invoice ? { orderId: chosenOrderLine && order?.id, externalOrderReference: order ? undefined : external.trim() } : {}) };
    const key = keyFor(added);
    setLines(previous => previous.some(line => keyFor(line) === key)
      ? previous.map(line => keyFor(line) === key ? added : line)
      : [...previous, added]);
    clearEntry();
    setError('');
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (hasEntry) { setError('Add or clear the current line before saving.'); return; }
    if (linesOver) { setError('Lower the quantities marked in red to what is left on the sales order.'); return; }
    if (discountProblem || taxProblem) { setError(discountProblem || taxProblem); return; }
    const values = new FormData(event.currentTarget);
    const text = (name: string) => String(values.get(name) ?? '');
    if (posted) {
      const result = saveSale({ kind: 'correct_invoice_details', date: today, invoiceId: posted.id, reason: correctionReason,
        discount: canEditDiscount ? Number(discount) : undefined,
        lines: linesChanged ? lines.map(line => ({ quantity: line.quantity, unitPrice: line.unitPrice })) : undefined,
        previousBalance: previousBalance ?? null,
        details: { notes: text('notes'), vehicleNumber: text('vehicle'), driverName: text('driver') } });
      if ('error' in result) setError(result.error);
      else onClose();
      return;
    }
    const saveDraft = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'draft';
    const result = saveSale(invoice
      ? { kind: 'invoice', date, dealerId, lines: billed, orderId: fixedOrder?.id, draftId: draft?.id, draft: saveDraft, previousBalance,
          discount: totals.discount, discountPercent: percentMode ? Number(discountPercent) || 0 : undefined,
          taxRate: Number(taxRate) || undefined, vehicleNumber: text('vehicle'), driverName: text('driver'), notes: text('notes') }
      : { kind: 'order', date, deliveryDate: text('delivery') || undefined, dealerId, lines, editOrderId: editOrder?.id });
    if ('error' in result) setError(result.error);
    else onClose();
  }

  return <><Modal open compact expandable splitBody={invoice} title={title} subtitle={titleNote} maxWidth={invoice ? documentEntryLayout.width : 'max-w-5xl'} onClose={onClose}
    bodyClassName={invoice ? documentEntryLayout.body : undefined}
    footer={<>
      {error && <p role="alert" className="mb-2 text-sm text-[var(--erp-danger)]">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2">
        <SecondaryButton type="button" onClick={onClose}>Cancel</SecondaryButton>
        {/* First in the document so that Enter presses it; last on screen like every dialog's main button. */}
        <PrimaryButton type="submit" className="order-last" form={id} value={draft ? 'draft' : undefined}
          disabled={!dealerId || !lines.length || (!!posted && !correctionReason.trim()) || linesOver}>
          {savedInvoice ? 'Update invoice' : invoice ? 'Post invoice' : editOrder ? 'Update order' : 'Save sales order'}
        </PrimaryButton>
        {invoice && !posted && <SecondaryButton type="submit" value={draft ? 'post' : 'draft'} form={id}
          disabled={!dealerId || !lines.length || linesOver}>{draft ? 'Post invoice' : 'Save draft'}</SecondaryButton>}
      </div>
    </>}>
    <form id={id} onSubmit={submit} className={invoice
      ? documentEntryLayout.form
      : 'mx-auto grid max-w-6xl gap-4 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]'}>
      <section aria-label={invoice ? 'Invoice details' : 'Order details'} className={invoice ? documentEntryLayout.fields : panel + ' space-y-4'}>
        <h3 className={documentEntryLayout.heading}>{invoice ? 'Invoice details' : 'Order details'}</h3>
        <Field name={id + '-customer'} label="Customer"><SearchableDropdown id={id + '-customer'} aria-label="Customer" placeholder="Search customers" value={dealerId}
            disabled={!!posted || Boolean(fixedOrder) || (invoice && lines.length > 0)} onChange={value => { setDealerId(value); setOrderId(''); setExternal(''); setBalanceChoice(undefined); setTypedBalance(''); clearEntry(); }}
            options={data.dealers.map(dealer => ({ value: dealer.id, label: dealer.name, detail: dealer.code + ' · ' + dealer.city }))} /></Field>
        {invoice && !posted && !fixedOrder && <Field name={id + '-order'} label="Recorded sales order">
          <SearchableDropdown id={id + '-order'} aria-label="Recorded sales order" disabled={!dealerId}
            placeholder="Pull an open sales order" value={orderId} onChange={pullOrder}
            options={[{ value: '', label: 'Enter items manually' }, ...openOrders.map(entry => ({ value: entry.id, label: entry.number, detail: entry.date }))]} />
        </Field>}
        <div className={invoice && order ? 'grid gap-2.5' : 'grid gap-2.5 sm:grid-cols-2'}>
          <Field name={id + '-date'} label={invoice ? 'Invoice date' : 'Order date'}><ProcurementDate id={id + '-date'} value={date} readOnly={!!posted}
            onChange={event => setDate(event.target.value)} min={minDate || undefined} max={invoice ? factoryDate() : undefined} required />
            {invoice && dealerId && <p className="text-xs text-fg-3 tabular-nums">Payment due {dueLabel}</p>}</Field>
          {invoice && !posted && !order && <Field name={id + '-external'} label="Older sales order reference"><input id={id + '-external'} name="externalOrder"
            value={external} onChange={event => setExternal(event.target.value)} className={inputClass} placeholder="Optional" /></Field>}
          {!invoice && <Field name={id + '-delivery'} label="Expected delivery"><ProcurementDate id={id + '-delivery'} name="delivery" min={date} defaultValue={editOrder?.deliveryDate} /></Field>}
        </div>
        {invoice && dealerId && <Field name={id + '-previous'} label="Previous balance">
          <AmountInput id={id + '-previous'} className="w-full" value={balanceSource === 'records' ? String(accountBalance) : typedBalance} onChange={setTypedBalance}
            readOnly={balanceSource === 'records' || (!!posted && !canEditDiscount)} unit={balanceSource} unitsLabel="Previous balance from"
            units={[{ value: 'records', text: 'From account', label: 'Use the balance on the customer’s account' }, { value: 'typed', text: 'Type', label: 'Type the previous balance' }]}
            onUnit={posted && !canEditDiscount ? undefined : source => setBalanceChoice(source as PreviousBalance['source'])} />
          <p className="text-xs text-fg-3">{balanceSource === 'records'
            ? accountBalance > 0 ? 'What this customer owed before this invoice, with any opening balance.' : accountBalance < 0 ? 'This customer has paid this much in advance.' : 'This customer owed nothing before this invoice.'
            : 'Printed on this invoice only; the customer’s account does not change. Leave it empty to print none.'}</p></Field>}
        {invoice && <div className="grid gap-2.5 sm:grid-cols-2">
          <Field name={id + '-vehicle'} label="Vehicle number"><input id={id + '-vehicle'} name="vehicle" defaultValue={postedDetails?.vehicleNumber ?? draft?.vehicleNumber} className={inputClass} placeholder="Optional" /></Field>
          <Field name={id + '-driver'} label="Driver name"><input id={id + '-driver'} name="driver" defaultValue={postedDetails?.driverName ?? draft?.driverName} className={inputClass} placeholder="Optional" /></Field>
        </div>}
        {(editOrder || savedInvoice) && selectedLine && <div className="space-y-2 rounded-lg border border-[var(--erp-card-border)] p-3 text-sm">
          <h3 className={documentEntryLayout.heading}>Selected line</h3>
          <p className="font-medium">{saleLineProduct(selectedLine, itemById.get(selectedLine.itemId)).name}</p>
          <p className={muted}>{formatQty(selectedLine.quantity, saleLineProduct(selectedLine, itemById.get(selectedLine.itemId)).unit)} · {money(selectedLine.unitPrice)} per unit · {money(selectedLine.quantity * selectedLine.unitPrice)}</p>
        </div>}
        {!posted && <div className={(invoice ? 'space-y-2 pt-2' : 'space-y-3 pt-3') + ' border-t border-line'} onKeyDown={event => {
          if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type === 'number') {
            event.preventDefault();
            addLine();
          }
        }}>
          <h3 className={documentEntryLayout.heading}>Add or edit a line</h3>
          <Field name={id + '-model'} label="Product"><SearchableDropdown id={id + '-model'} aria-label="Product"
            placeholder="Choose or type a product" value={model} onChange={value => { setModel(value); setTypedName(''); }}
            searchPlaceholder="Search, or type a new product name" emptyMessage={'Type the product name to add it to this ' + (invoice ? 'invoice.' : 'order.')}
            customText={typedName} customDetail={'Not in your items list. Add it to this ' + (invoice ? 'invoice' : 'order') + ' only.'}
            onCustom={text => { setTypedName(text.slice(0, 120)); setModel(''); }}
            options={[...ordered.filter(line => !line.itemId && orderLineLeft(saleProductKey(line))).map(line => ({ value: saleProductKey(line), label: line.description ?? '',
              detail: [line.specification, 'on ' + order?.number].filter(Boolean).join(' · ') })), ...fans.filter(fan => !fixedOrder || orderLineLeft(fan.id)).sort((a, b) => Number(Boolean(orderLineLeft(b.id))) - Number(Boolean(orderLineLeft(a.id))))
              .map(fan => ({ value: fan.id, label: fan.name, detail: [itemCategory(fan, categories)?.name, fan.sku, formatQty(fan.onHand) + ' in stock'].filter(Boolean).join(' · ') }))]} /></Field>
          {!orderedTyped && <Field name={id + '-specification'} label="Model or specification"><input id={id + '-specification'} value={specification} maxLength={200}
            onChange={event => setSpecification(event.target.value)} className={inputClass} placeholder="Optional, printed under the product" /></Field>}
          <div className={typedName ? 'grid grid-cols-3 gap-2.5' : documentEntryLayout.pairedFields}>
            <Field name={id + '-quantity'} label={typedName ? 'Quantity' : 'Quantity (' + (orderedTyped?.unit ?? 'units') + ')'}><input id={id + '-quantity'} type="number" value={quantity} onChange={event => setQuantity(event.target.value)}
              className={inputClass} placeholder="0" aria-invalid={entryOver ? true : undefined} aria-describedby={entryOver ? id + '-quantity-error' : undefined} />
              {entryOver ? <p id={id + '-quantity-error'} className="text-xs text-[var(--erp-danger)]">{entryOver}</p>
                : chosenOrderLine && order && <p className="text-xs text-fg-3">{formatQty(Math.max(0, chosenOrderLine.quantity - orderInvoiced(data, order, chosenOrderLine)))} units left on {order.number}</p>}</Field>
            {typedName && <Field name={id + '-unit'} label="Unit"><input id={id + '-unit'} value={unit} maxLength={20} onChange={event => setUnit(event.target.value)}
              className={inputClass} placeholder="units" /></Field>}
            <Field name={id + '-price'} label="Unit price"><input id={id + '-price'} type="number" value={chosenOrderLine?.unitPrice ?? price}
              onChange={event => setPrice(event.target.value)} className={inputClass} placeholder="0.00" readOnly={!!chosenOrderLine} /></Field>
          </div>
          {typedName || orderedTyped ? <p className="text-xs text-fg-3">{invoice ? 'This product is not in your items list. It will be billed and printed, and your stock will not change.'
            : 'This product is not in your items list. It will show on this order and on the invoices made from it.'}</p>
            : invoice && chosenItem && Number(quantity) > freeStock(model) && <p className="text-xs text-warning">Only {formatQty(Math.max(0, freeStock(model)))} free in stock. You can still add it: it will be billed without taking stock.</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className={muted}>Line amount {money(lineAmount)}</span>
            <div className="flex gap-2">
              {hasEntry && <SecondaryButton type="button" onClick={clearEntry}>Clear</SecondaryButton>}
              <PrimaryButton type="button" onClick={addLine} disabled={Boolean(entryOver)}><Plus className="size-4" aria-hidden="true" />Add line</PrimaryButton>
            </div>
          </div>
        </div>}
        {invoice && <Field name={id + '-notes'} label="Notes"><textarea id={id + '-notes'} name="notes" rows={2} defaultValue={postedDetails?.notes ?? draft?.notes} className={inputClass} placeholder="Optional" /></Field>}
        {posted && <>
          <EntryUpdateReason value={correctionReason} onChange={setCorrectionReason}
            limitation="Posted line changes depend on dispatch, stock activity, and accounting history."  />
          <InvoiceCorrectionHistory invoice={posted} />
        </>}
      </section>
      <section aria-label={invoice ? 'Invoice lines' : 'Order lines'} className={invoice ? documentEntryLayout.review : panel + ' flex flex-col gap-3'}>
        <h3 className={documentEntryLayout.heading + ' shrink-0'}>{invoice ? 'Invoice lines' : 'Order lines'}</h3>
        {lines.length ? <div className={invoice ? 'erp-split-lines min-w-0' : 'min-w-0'}>
          <table className="block w-full text-left lg:table">
            <thead className="sr-only border-b border-line lg:not-sr-only lg:table-header-group"><tr>{['Product', 'Quantity', 'Unit price', 'Amount', ''].map((column, index) =>
              <th key={column} scope="col" className={'whitespace-nowrap px-3 py-2 font-medium ' + (index ? 'text-right' : '')}>{column || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
            <tbody className="block divide-y divide-line dark:divide-line lg:table-row-group">{billed.map((line, index) => {
              const item = itemById.get(line.itemId);
              const product = saleLineProduct(line, item);
              const key = keyFor(line);
              const reference = data.salesOrders?.find(entry => entry.id === line.orderId)?.number ?? line.externalOrderReference;
              return <tr key={posted ? key + '-' + index : key} className="grid grid-cols-[repeat(3,minmax(0,1fr))_auto] items-start py-2 lg:table-row lg:py-0">
                <td className="col-span-4 min-w-0 py-1 lg:px-3 lg:py-2"><span className="font-medium">{product.name}</span>
                  {product.specification && <small className="block text-fg-3">{product.specification}</small>}
                  {reference && <small className="block text-[var(--erp-chart-caption)]">{reference}</small>}
                  {!invoice && !line.itemId && <small className="block text-fg-3">Not in items list</small>}
                  {invoice && line.noStock && <small className="block text-fg-3">{item ? posted ? 'Billed without stock' : 'Only ' + formatQty(Math.max(0, availableStock(item))) + ' in stock, so billed without taking stock' : 'Not in items list, no stock change'}</small>}
                  {overOrder(line.orderId, saleProductKey(line), line.quantity) && <small className="block text-[var(--erp-danger)]">{overOrder(line.orderId, saleProductKey(line), line.quantity)}</small>}</td>
                <td className="wrap-break-word py-1 tabular-nums lg:px-3 lg:py-2 lg:text-right"><span className="block text-xs text-[var(--erp-chart-caption)] lg:hidden">Quantity</span>{formatQty(line.quantity, line.itemId ? undefined : product.unit)}</td>
                <td className="wrap-break-word py-1 tabular-nums lg:px-3 lg:py-2 lg:text-right"><span className="block text-xs text-[var(--erp-chart-caption)] lg:hidden">Unit price</span>{money(line.unitPrice)}</td>
                <td className="wrap-break-word py-1 tabular-nums lg:px-3 lg:py-2 lg:text-right"><span className="block text-xs text-[var(--erp-chart-caption)] lg:hidden">Amount</span>{money(line.unitPrice * line.quantity)}</td>
                <td className="py-1 lg:px-2 lg:py-2"><div className="flex justify-end gap-1">
                  <IconAction icon={Pencil} label={'Edit ' + product.name + ' line ' + (index + 1)} hint="Edit line"
                    onClick={() => openLine(index)} />
                  {!posted && <button type="button" aria-label={'Remove ' + product.name}
                  onClick={() => setLines(previous => previous.filter(entry => keyFor(entry) !== key))}
                  className={dangerIconButtonClass}><Trash2 className="size-4" aria-hidden="true" /></button>}</div></td>
              </tr>;
            })}</tbody>
          </table>
        </div> : <div className={'grid place-content-center gap-1.5 rounded-lg border border-dashed border-line-strong p-3 text-center-strong ' + (invoice ? 'erp-split-lines' : 'min-h-36')}>
          <Package className="mx-auto size-5 text-fg-3" aria-hidden="true" /><p className={muted}>Add a product to review it here.</p>
        </div>}
        <div className={invoice ? documentEntryLayout.totals : 'mt-auto space-y-2 text-sm'}>
          <TotalsRow label="Total units" value={formatQty(lines.reduce((sum, line) => sum + line.quantity, 0))} />
          {invoice ? <>
            <AmountRow label="Subtotal" value={money(subtotal)} />
            <AmountRow label="Discount" labelFor={id + '-discount'} value={totals.discount ? '− ' + money(totals.discount) : money(0)}
              control={<AmountInput id={id + '-discount'} invalid={Boolean(discountProblem)}
                value={percentMode ? discountPercent : discount} max={percentMode ? 100 : subtotal} readOnly={!!posted && !canEditDiscount}
                onChange={value => percentMode ? setDiscountPercent(value) : setDiscount(value)}
                unit={percentMode ? 'percent' : posted ? 'PKR' : 'amount'}
                units={posted ? undefined : [{ value: 'amount', text: 'PKR', label: 'Discount as an amount' }, { value: 'percent', text: '%', label: 'Discount as a percentage' }]}
                onUnit={posted ? undefined : mode => { setDiscountMode(mode as 'amount' | 'percent'); setError(''); }} />}
              note={discountProblem && <p className="mt-1 text-right text-xs text-[var(--erp-danger)]">{discountProblem}</p>} />
            <AmountRow label="Sales tax" labelFor={id + '-tax'} value={totals.tax ? '+ ' + money(totals.tax) : money(0)}
              control={<AmountInput id={id + '-tax'} unit="%" max={100} value={taxRate} readOnly={!!posted} invalid={Boolean(taxProblem)} onChange={setTaxRate} />}
              note={taxProblem ? <p className="mt-1 text-right text-xs text-[var(--erp-danger)]">{taxProblem}</p>
                : posted ? <p className="mt-0.5 text-right text-xs text-fg-3">The tax rate is fixed once the invoice is posted.</p>
                : totals.tax > 0 && <p className="mt-0.5 text-right text-xs text-fg-3">{taxRate}% on {money(totals.taxable)} after discount</p>} />
            {getRolePermissions(role).canViewAccountsCogs && <AmountRow label={posted ? 'Cost of goods sold' : 'Estimated cost of goods sold'}
              value={money(posted?.totalCogs ?? billed.reduce((sum, line) => line.noStock ? sum : sum + line.quantity * (itemById.get(line.itemId)?.weightedAvgCost ?? 0), 0))} />}
            <div className="space-y-1.5 border-t border-line pt-2"><AmountRow label="Total payable" strong value={money(Math.max(0, total))} />
              {previousBalance && !posted && <>
                <AmountRow label={previousAmount < 0 ? 'Paid in advance' : 'Previous balance'} value={money(previousAmount)} />
                <AmountRow label={previousAmount + total < 0 ? 'Customer credit' : 'Total balance'} strong value={money(Math.abs(previousAmount + Math.max(0, total)))} />
              </>}</div>
          </> : <>
            <TotalsRow label="Subtotal" value={money(subtotal)} />
            <div className="border-t border-line pt-2"><TotalsRow label="Order total" value={money(Math.max(0, total))} /></div>
          </>}
        </div>
      </section>
    </form>
  </Modal>
  {editingLine && lineEditor !== null && <DocumentLineEditor key={lineEditor} title={invoice ? 'Edit invoice line' : 'Edit order line'}
    reference={titleNote} initial={{ itemId: editingLine.itemId, quantity: String(editingLine.quantity), rate: String(editingLine.unitPrice),
      ...(!posted || editingLine.specification ? { specification: editingLine.specification ?? '' } : {}),
      ...(editingLine.itemId ? {} : { description: editingLine.description ?? '', unit: editingLine.unit ?? 'units' }) }}
    models={lineModels} modelEditable={!posted && !editingLine.orderId}
    quantityEditable={!posted}
    textEditable={!posted && Boolean(editingLine.itemId || !editingLine.orderId)}
    rateEditable={posted ? canEditDiscount : !editingLine.orderId}
    quantityError={values => overOrder(editingLine.orderId, values.itemId || saleProductKey(editingLine), Number(values.quantity))}
    limitation={posted
      ? 'The quantity is locked by dispatch, later stock activity, or missing posting history.' : undefined}
    onSave={saveLine} onClose={() => setLineEditor(null)} />}
  </>;
}

function SalesReturnForm({ form, onClose }: { form: ReturnForm; onClose: () => void }) {
  const { data, saveSale } = useErp();
  const update = useEntryUpdate();
  const edit = form.edit;
  const [editingLine, setEditingLine] = useState(false);
  const [activeId, setActiveId] = useState(edit?.[0]?.id ?? '');
  const active = edit?.find(line => line.id === activeId);
  const activeInvoice = active && data.salesInvoices.find(invoice => invoice.id === active.invoiceId);
  const activeLine = activeInvoice?.lines[active?.lineIndex ?? -1];
  const activeProduct = active && saleLineProduct(activeLine, data.items.find(item => item.id === (active.manual?.itemId ?? activeLine?.itemId)));
  const activeFields = active && update.editor('salesReturns', active.id);
  const [changes, setChanges] = useState<Record<string, { quantity: string; reason: string; returnRate: string }>>(() =>
    Object.fromEntries((edit ?? []).map(line => [line.id, { quantity: String(line.quantity), reason: line.reason, returnRate: String(line.manual?.rate ?? salesAmount(line.credit / line.quantity)) }])));
  const activeChange = active && changes[active.id];
  function change(key: 'quantity' | 'reason' | 'returnRate', value: string) {
    setChanges(previous => ({ ...previous, [activeId]: { ...previous[activeId], [key]: value } }));
  }
  const id = useId();
  const today = factoryDate();
  const originalInvoice = data.salesInvoices.find(invoice => invoice.id === form.invoiceId);
  const [customerId, setCustomerId] = useState(edit?.[0]?.manual?.partyId ?? activeInvoice?.dealerId ?? originalInvoice?.dealerId ?? '');
  const [invoiceId, setInvoiceId] = useState(originalInvoice?.id ?? '');
  const [lineId, setLineId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [condition, setCondition] = useState<'saleable' | 'quarantine'>('saleable');
  const [queued, setQueued] = useState<(ReturnNoteLine & { input: SalesReturnInput; earliest: string })[]>([]);
  const [manual, setManual] = useState(false);
  const [legacyReference, setLegacyReference] = useState('');
  const [manualItem, setManualItem] = useState('');
  const [rate, setRate] = useState('');
  const [error, setError] = useState('');
  const eligible = data.salesInvoices.flatMap(invoice => {
    if (invoice.dealerId !== customerId) return [];
    const dispatched = dispatchDate(data, invoice);
    if (!dispatched) return [];
    const lines = invoice.lines.flatMap((line, index) => {
      const item = data.items.find(entry => entry.id === line.itemId && entry.role === 'finished_good');
      const product = saleLineProduct(line, item);
      const model = item || line.noStock ? { id: line.itemId, name: [product.name, item ? '' : product.specification].filter(Boolean).join(' · '),
        baseUnit: item?.baseUnit ?? product.unit, noStock: line.noStock } : undefined;
      const remaining = returnAmounts(data, invoice, index, 0).remaining;
      const key = invoice.id + ':' + index;
      return model && remaining > 0 && !queued.some(entry => entry.key === key) ? [{ value: key, index, model, remaining }] : [];
    });
    return lines.length ? [{ invoice, dispatched, lines }] : [];
  });
  const document = eligible.find(entry => entry.invoice.id === invoiceId);
  const lines = document?.lines ?? [];
  const selected = lines.find(entry => entry.value === lineId) ?? (lines.length === 1 ? lines[0] : undefined);
  const customer = data.dealers.find(entry => entry.id === customerId);
  const count = Number(quantity);
  const catalog = data.items.filter(item => item.role === 'finished_good');
  const item = manual ? catalog.find(item => item.id === manualItem) : selected?.model;
  /** The line was billed without stock, so the return only credits the customer. */
  const creditOnly = !manual && Boolean(selected?.model.noStock);
  const heldCondition = creditOnly ? 'saleable' : condition;
  const reference = manual ? legacyReference.trim() : document?.invoice.invoiceNumber ?? '';
  const key = manual ? JSON.stringify([reference.toLowerCase(), manualItem]) : selected?.value ?? '';
  const match = manual && data.salesInvoices.some(invoice => invoice.invoiceNumber.toLowerCase() === reference.toLowerCase());
  const alreadyAdded = queued.some(line => line.key === key);
  const validQuantity = Number.isSafeInteger(count) && count >= 1 && (manual || Boolean(selected && count <= selected.remaining));
  const unitRate = Number(rate);
  const validRate = Number.isFinite(unitRate) && unitRate > 0 && salesAmount(unitRate) === unitRate;
  const canAdd = customer && item && reference && validQuantity && reason.trim() && !match
    && (!manual || validRate) && !alreadyAdded;
  const amount = manual ? salesAmount(count * unitRate) : document && selected && validQuantity ? returnAmounts(data, document.invoice, selected.index, count).credit : 0;
  const earliest = queued.reduce((latest, entry) => entry.earliest > latest ? entry.earliest : latest, '');
  const pendingItem = Boolean(quantity || reason.trim());

  function selectInvoice(value: string) {
    setInvoiceId(value);
    setLineId('');
    setError('');
  }

  function addItem() {
    if (!canAdd || !item || !Number.isFinite(amount)) return;
    const input: SalesReturnInput | undefined = manual
      ? { manual: { partyId: customerId, itemId: item.id, reference, rate: unitRate }, quantity: count, reason: reason.trim(), condition }
      : document && selected ? { invoiceId: document.invoice.id, lineIndex: selected.index, quantity: count, reason: reason.trim(), condition: heldCondition } : undefined;
    if (!input) return;
    setQueued(previous => [...previous, {
      key, name: item.name, reference, input, quantityLabel: formatQty(count, creditOnly ? item.baseUnit : 'units'),
      reason: input.reason + (heldCondition === 'quarantine' ? ' · Quality hold' : ''), amount, earliest: !manual && document ? [document.invoice.date, document.dispatched].sort().at(-1)! : '',
    }]);
    setLineId('');
    setQuantity('');
    setReason('');
    setRate('');
    setManualItem('');
    setError('');
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (edit) {
      const result = update.update(edit.filter(line => changes[line.id].reason !== line.reason || changes[line.id].quantity !== String(line.quantity) || (line.manual && changes[line.id].returnRate !== String(line.manual.rate)))
        .map(line => ({ collection: 'salesReturns', id: line.id, values: changes[line.id] })));
      if (result) setError(result.error);
      else onClose();
      return;
    }
    if (!queued.length || pendingItem) return;
    const fields = new FormData(event.currentTarget);
    const result = saveSale({ kind: 'return', date: String(fields.get('date')),
      lines: queued.map(line => line.input) });
    if ('error' in result) setError(result.error);
    else onClose();
  }

  return <><Modal open compact expandable title={edit ? 'Edit sales return' : 'New sales return'}
    subtitle={edit?.[0]?.number ?? 'Restock returned products and issue one credit note.'} maxWidth="max-w-5xl" onClose={onClose}
    footer={<>
      {error && <p role="alert" className="mb-2 text-sm text-[var(--erp-danger)]">{error}</p>}
      {!edit && queued.length > 0 && pendingItem && <p className="mb-2 text-sm text-[var(--erp-chart-caption)]">Add the current item or clear its quantity and reason to post the credit note.</p>}
      <div className="flex justify-end gap-2"><SecondaryButton type="button" onClick={onClose}>Cancel</SecondaryButton>
        <PrimaryButton type="submit" form={id} disabled={edit ? !update.reason.trim() : !queued.length || pendingItem}>{edit ? 'Update sales return' : 'Post credit note'}</PrimaryButton></div>
    </>}>
    <form id={id} onSubmit={submit} className="mx-auto grid max-w-5xl gap-4 md:grid-cols-2">
      <section className="min-w-0 space-y-3">
        {edit || queued.length ? <p className="text-sm"><span className="mr-2 font-medium">Customer</span>{customer?.name}</p> :
        <Field name={id + '-customer'} label="Customer"><SearchableDropdown id={id + '-customer'} aria-label="Customer" placeholder="Search customers"
          searchPlaceholder="Search by name or customer code" value={customerId}
          onChange={value => { setCustomerId(value); selectInvoice(''); }}
          options={data.dealers.map(entry => ({ value: entry.id, label: entry.name, detail: entry.code + ' · ' + entry.city }))} /></Field>}
        <Field name={id + '-date'} label="Return date"><ProcurementDate id={id + '-date'} name="date" min={!edit && earliest ? earliest : undefined} max={edit ? undefined : today} defaultValue={active?.date ?? today} readOnly={!!edit} required /></Field>
        <Field name={id + '-invoice'} label="Reference invoice">
          {active ? <input id={id + '-invoice'} className={inputClass} readOnly value={active.manual?.reference ?? activeInvoice?.invoiceNumber ?? ''} /> :
          manual ? <input id={id + '-invoice'} className={inputClass} placeholder="Type the older invoice number" value={legacyReference}
            onChange={event => setLegacyReference(event.target.value)} /> :
          <SearchableDropdown id={id + '-invoice'} aria-label="Reference invoice" placeholder="Find a recorded invoice"
            searchPlaceholder="Type the invoice number" emptyMessage="No eligible invoice matches this number."
            value={invoiceId} onChange={selectInvoice} disabled={!customerId}
            options={eligible.map(({ invoice }) => ({ value: invoice.id, label: invoice.invoiceNumber, detail: invoice.date }))} />}
          {!edit && <button type="button" className="rounded text-xs font-medium underline underline-offset-2" onClick={() => { setManual(!manual); selectInvoice(''); setRate(''); setManualItem(''); }}>
            {manual ? 'Find a recorded invoice instead' : 'Enter an older invoice number'}
          </button>}
        </Field>
        {match && <p className="text-sm text-[var(--erp-danger)]">This invoice is already recorded. Select it from the list.</p>}
        {alreadyAdded && <p className="text-sm text-[var(--erp-danger)]">This item is already on the note. Remove the line to replace it.</p>}
        <Field name={id + '-line'} label="Product">{edit ? <input id={id + '-line'} className={inputClass} value={activeProduct?.name ?? ''} readOnly /> : <SearchableDropdown id={id + '-line'} aria-label="Product" placeholder="Choose a product"
          disabled={!manual && !document} value={manual ? manualItem : selected?.value ?? ''} onChange={value => {
            if (manual) setManualItem(value);
            else setLineId(value);
            setError('');
          }}
          options={manual ? catalog.map(entry => ({ value: entry.id, label: entry.name, detail: entry.sku })) :
            lines.map(entry => ({ value: entry.value, label: entry.model.name, detail: formatQty(entry.remaining, 'units available to return') }))} />}</Field>
        <div className="grid grid-cols-2 gap-3">
          <Field name={id + '-quantity'} label="Quantity (units)"><input id={id + '-quantity'} className={inputClass} type="number" min="1" max={!edit && !manual ? selected?.remaining : undefined}
            step="1" required={!!edit} readOnly={!!edit && !(activeFields && 'quantity' in activeFields.values)}
            value={activeChange?.quantity ?? quantity} onChange={event => { if (edit) change('quantity', event.target.value); else setQuantity(event.target.value); setError(''); }} /></Field>
          <Field name={id + '-unit'} label="Unit of measure"><input id={id + '-unit'} className={inputClass} value={(edit ? activeProduct?.unit : item?.baseUnit) ?? '—'} readOnly /></Field>
        </div>
        <Field name={id + '-rate'} label="Credit rate per unit"><input id={id + '-rate'} className={inputClass} type={manual ? 'number' : 'text'}
          min={manual ? '0.01' : undefined} step={manual ? '0.01' : undefined} readOnly={!!edit || !manual}
          value={activeChange ? money(Number(activeChange.returnRate)) : manual ? rate : validQuantity && count ? money(amount / count) : 'From the original invoice'}
          onChange={event => setRate(event.target.value)} /></Field>
        {!edit && creditOnly && <p className="text-xs text-fg-3">This product was billed without stock. The return credits the customer and your stock will not change.</p>}
        {!edit && !creditOnly && <Field name={id + '-condition'} label="Inspection result">
          <Select id={id + '-condition'} value={condition} onChange={next => setCondition(next === 'quarantine' ? 'quarantine' : 'saleable')}
            options={[{ value: 'saleable', label: 'Saleable' }, { value: 'quarantine', label: 'Hold for inspection' }]} />
          {condition === 'quarantine' && <span className="mt-1 block text-xs font-normal text-fg-3">The unit goes on quality hold and a damage claim opens in Sales › Damage claims for inspection.</span>}
        </Field>}
        <Field name={id + '-reason'} label="Reason for return"><textarea id={id + '-reason'} rows={2} className={inputClass}
          required={!!edit} value={activeChange?.reason ?? reason} onChange={event => edit ? change('reason', event.target.value) : setReason(event.target.value)} /></Field>
        {edit ? <EntryUpdateReason value={update.reason} onChange={update.setReason} limitation={activeFields?.limitation} /> :
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={muted}>{money(Number.isFinite(amount) && validQuantity && amount > 0 ? amount : 0)} credit</span>
          <SecondaryButton type="button" onClick={addItem} disabled={!canAdd}><Plus className="size-4" aria-hidden="true" /> Add item</SecondaryButton>
        </div>}
      </section>
      <ReturnNoteLines kind="credit" lines={edit ? edit.map(line => {
        const source = data.salesInvoices.find(invoice => invoice.id === line.invoiceId);
        const sold = source?.lines[line.lineIndex ?? -1];
        const model = saleLineProduct(sold, data.items.find(item => item.id === (line.manual?.itemId ?? sold?.itemId)));
        const draft = changes[line.id];
        const qty = Number(draft.quantity);
        const credit = qty === line.quantity && (!line.manual || Number(draft.returnRate) === line.manual.rate) ? line.credit : line.manual ? salesAmount(qty * Number(draft.returnRate)) :
          source && line.lineIndex !== undefined ? returnAmounts({ ...data, salesReturns: data.salesReturns?.filter(entry => entry.id !== line.id) }, source, line.lineIndex, qty).credit : line.credit;
        return { key: line.id, name: model.name, reference: line.manual?.reference ?? source?.invoiceNumber ?? '—',
          quantityLabel: formatQty(qty, model.unit), reason: draft.reason, amount: Math.max(0, credit) };
      }) : queued}
        selectedKey={edit ? activeId : undefined} onSelect={edit ? key => { setActiveId(key); setEditingLine(true); } : undefined}
        onRemove={edit ? undefined : key => { setQueued(previous => previous.filter(line => line.key !== key)); setError(''); }} />
    </form>
  </Modal>
  {editingLine && active && activeChange && <DocumentLineEditor key={activeId} title="Edit return line"
    reference={[active.number, active.manual?.reference ?? activeInvoice?.invoiceNumber].filter(Boolean).join(' · ')}
    initial={{ itemId: active.id, quantity: activeChange.quantity, rate: activeChange.returnRate, reason: activeChange.reason }}
    models={[{ value: active.id, label: activeProduct?.name ?? 'Product' }]}
    quantityEditable={!!activeFields && 'quantity' in activeFields.values}
    rateEditable={!!activeFields && 'returnRate' in activeFields.values}
    limitation={activeFields?.limitation}
    getAmount={values => {
      const qty = Number(values.quantity);
      if (active.manual) return salesAmount(qty * Number(values.rate));
      if (!activeInvoice || active.lineIndex === undefined || qty === active.quantity) return active.credit;
      return returnAmounts({ ...data, salesReturns: data.salesReturns?.filter(line => line.id !== active.id) }, activeInvoice, active.lineIndex, qty).credit;
    }}
    onClose={() => setEditingLine(false)}
    onSave={values => {
      setChanges(previous => ({ ...previous, [activeId]: { quantity: values.quantity, reason: values.reason ?? '', returnRate: values.rate } }));
      setEditingLine(false);
      setError('');
    }} />}
  </>;
}

