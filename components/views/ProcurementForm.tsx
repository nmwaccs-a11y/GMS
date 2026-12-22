'use client';

import { cloneElement, useId, useState, type FormEvent, type ReactElement, type ReactNode } from 'react';
import { Plus, Printer } from '@/components/ui/icons';
import { Modal } from '@/components/ui/Primitives';
import { PrimaryButton, SecondaryButton } from '@/components/ui/Glass';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { ProcurementDate, procurementInputClass as inputClass } from './ProcurementControls';
import { availableStock, isPurchasable, itemKind, quantityStep, roundQuantity, validQuantity } from '@/lib/item-master';
import { useErp } from '@/lib/erp-store';
import { formatQty } from '@/lib/erp-engine';
import { factoryDate, nextSupplierReference, orderProgress, purchaseReturnCredit, receiptAmount, receiptBillingDetails, receiptInvoice, receiptReturns, type PurchaseAction, type PurchaseReturnInput } from '@/lib/procurement';
import type { GoodsReceipt, PurchaseInvoice, PurchaseOrder, PurchaseReturn } from '@/lib/erp-types';
import { purchaseOrderDocument, purchaseMoney, type PurchaseDocument } from '@/lib/print-purchase';
import { DocumentLineEditor } from './DocumentLineEditor';
import { PurchaseLinePencil, PurchaseReceiptLineEditor, receiptLine, receiptLineChanged } from './PurchaseLineEditor';
import type { ReceiptLineChange } from '@/lib/entry-edits';
import { EntryUpdateReason, useEntryUpdate } from './EntryUpdate';
import { ReturnNoteLines, type ReturnNoteLine } from './ReturnNoteLines';

export type PurchaseFormState = { type: 'order'; edit?: PurchaseOrder } |
  { type: 'receive'; orderId?: string; sample?: boolean; edit?: GoodsReceipt } |
  { type: 'invoice'; receipt?: GoodsReceipt; edit?: PurchaseInvoice } |
  { type: 'return'; receipt?: GoodsReceipt; edit?: PurchaseReturn[] };

function Field({ label, children }: { label: string; children: ReactElement<{ id?: string }> }) {
  const id = useId();
  return <div className="space-y-1 text-sm"><label htmlFor={id} className="block font-medium">{label}</label>{cloneElement(children, { id })}</div>;
}

function DocumentReview({ title, rows, total, empty }: {
  title: string;
  rows: [string, ReactNode][];
  total?: [string, string];
  empty: string;
}) {
  return <aside className="min-w-0 self-start rounded-xl border border-line bg-surface-2 p-4 dark:bg-surface sm:p-5">
    <h3 className="text-sm font-semibold">{title}</h3>
    {rows.length === 0 ? <p className="mt-2 text-sm text-fg-3">{empty}</p> :
      <dl className="mt-3 divide-y divide-line dark:divide-line">
        {rows.map(([label, value], index) => <div key={label + '-' + index} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 py-2 text-sm">
          <dt className="text-fg-3">{label}</dt>
          <dd className="wrap-break-word text-right font-medium tabular-nums">{value}</dd>
        </div>)}
        {total && <div className="flex items-baseline justify-between gap-3 pt-3 text-sm font-semibold">
          <dt>{total[0]}</dt>
          <dd className="text-base tabular-nums">{total[1]}</dd>
        </div>}
      </dl>}
  </aside>;
}

export function ProcurementForm({ form, onClose, onPreview }: {
  form: PurchaseFormState;
  onClose: () => void;
  onPreview: (record: PurchaseDocument) => void;
}) {
  const { data, savePurchase } = useErp();
  const update = useEntryUpdate();
  const orderEdit = form.type === 'order' ? form.edit : undefined;
  const receiptEdit = form.type === 'receive' ? form.edit : undefined;
  const invoiceEdit = form.type === 'invoice' ? form.edit : undefined;
  const returnEdit = form.type === 'return' ? form.edit : undefined;
  const editing = Boolean(form.edit);
  const [lineEditor, setLineEditor] = useState('');
  const [invoiceLineEdits, setInvoiceLineEdits] = useState<Record<string, ReceiptLineChange>>({});
  const invoiceReceipts = invoiceEdit ? (invoiceEdit.receiptNumbers ?? [invoiceEdit.grnNumber]).flatMap(number =>
    data.goodsReceipts.filter(source => source.grnNumber === number)) : [];
  const invoiceChanges = invoiceReceipts.flatMap(source => {
    const change = invoiceLineEdits[source.id];
    return change && receiptLineChanged(data, source, change) ? [change] : [];
  });
  const editedInvoiceReceipt = invoiceReceipts.find(source => source.id === lineEditor);
  const invoiceTotal = invoiceChanges.length ? invoiceReceipts.reduce((sum, source) => {
    const change = invoiceLineEdits[source.id] ?? receiptLine(data, source);
    return sum + receiptAmount({ receivedQty: change.quantity, unitPrice: change.rate, landedCost: change.costs });
  }, 0) : invoiceEdit?.totalAmount;
  const invoiceCosts = invoiceChanges.length ? invoiceReceipts.reduce((sum, source) => sum + (invoiceLineEdits[source.id]?.costs ?? source.landedCost), 0) : invoiceEdit?.landedCost;
  const [activeReturnId, setActiveReturnId] = useState(returnEdit?.[0]?.id ?? '');
  const [returnChanges, setReturnChanges] = useState<Record<string, { quantity: string; reason: string; returnRate: string }>>(() =>
    Object.fromEntries((returnEdit ?? []).map(line => [line.id, { quantity: String(line.quantity), reason: line.reason, returnRate: String(line.manual?.rate ?? Math.round(line.credit / line.quantity * 100) / 100) }])));
  const activeReturn = returnEdit?.find(line => line.id === activeReturnId);
  const activeReturnFields = activeReturn && update.editor('purchaseReturns', activeReturn.id);
  const editableReturnQty = !!activeReturnFields && 'quantity' in activeReturnFields.values;
  const isManualReturn = activeReturn ? Boolean(activeReturn.manual) : false;
  function changeReturn(key: 'reason' | 'quantity', value: string) {
    setReturnChanges(previous => ({ ...previous, [activeReturnId]: { ...previous[activeReturnId], [key]: value } }));
  }
  const orderFields = orderEdit && update.editor('purchaseOrders', orderEdit.id);
  const receiptFields = receiptEdit && update.editor('goodsReceipts', receiptEdit.id);
  const invoiceFields = invoiceEdit && update.editor('purchaseInvoices', invoiceEdit.id);
  const canChangeReceiptQty = !!receiptFields && ('receivedQty' in receiptFields.values || 'grossWeightKg' in receiptFields.values);
  const linkedOrder = receiptEdit && data.purchaseOrders.find(order => order.poNumber === receiptEdit.poNumber && order.itemId === receiptEdit.itemId && order.supplierId === receiptEdit.supplierId);
  const today = factoryDate();
  const formId = useId();
  const [error, setError] = useState('');
  const [orderId, setOrderId] = useState(form.type === 'receive' ? linkedOrder?.id ?? form.orderId ?? '' : '');
  const [selectedReceiptId, setSelectedReceiptId] = useState(form.type === 'invoice' || form.type === 'return' ? form.receipt?.id ?? '' : '');
  const [orderedItemId, setOrderedItemId] = useState(orderEdit?.itemId ?? '');
  const [supplierId, setSupplierId] = useState(orderEdit?.supplierId ?? (form.type === 'return' ? returnEdit?.[0]?.manual?.partyId ?? data.goodsReceipts.find(receipt => receipt.id === returnEdit?.[0]?.receiptId)?.supplierId ?? form.receipt?.supplierId ?? '' : ''));
  const [orderDate, setOrderDate] = useState(orderEdit?.date ?? today);
  const [orderQty, setOrderQty] = useState(orderEdit ? String(orderEdit.orderedQty) : '');
  const [orderRate, setOrderRate] = useState(orderEdit ? String(orderEdit.unitPrice) : '');
  const sample = form.type === 'receive' && form.sample;
  const [gross, setGross] = useState(receiptEdit?.grossWeightKg !== undefined ? String(receiptEdit.grossWeightKg) : sample ? '206.5' : '');
  const [tare, setTare] = useState(receiptEdit?.tareWeightKg !== undefined ? String(receiptEdit.tareWeightKg) : sample ? '8' : '0');
  const [quantity, setQuantity] = useState(receiptEdit ? String(receiptEdit.receivedQty) : '');
  const [returnReason, setReturnReason] = useState('');
  const [queued, setQueued] = useState<(ReturnNoteLine & { input: PurchaseReturnInput; itemId: string; earliest: string })[]>([]);
  const [manual, setManual] = useState(false);
  const [legacyReference, setLegacyReference] = useState('');
  const [manualItem, setManualItem] = useState('');
  const [returnRate, setReturnRate] = useState('');
  const [receiptRate, setReceiptRate] = useState(receiptEdit?.unitPrice ?? 0);
  const [freight, setFreight] = useState(receiptEdit ? String(receiptEdit.landedCost) : sample ? '4962.50' : '');
  const orderOptions = data.purchaseOrders.filter((order) => orderProgress(data, order).remaining > 0);
  const order = linkedOrder ?? orderOptions.find((entry) => entry.id === orderId);
  const receipt = data.goodsReceipts.find((entry) => entry.id === (activeReturn ? activeReturn.receiptId : selectedReceiptId));
  const billing = form.type === 'invoice' && receipt ? receiptBillingDetails(data, receipt) : undefined;
  const item = data.items.find(entry => entry.id === (receiptEdit?.itemId ?? activeReturn?.manual?.itemId ??
    (manual ? manualItem : order?.itemId ?? receipt?.itemId ?? orderedItemId)));
  const remaining = order ? orderProgress(data, order).remaining : 0;
  const weighed = form.type === 'receive' && (receiptEdit ? receiptEdit.grossWeightKg !== undefined && receiptEdit.tareWeightKg !== undefined : item?.baseUnit === 'kg');
  const net = roundQuantity(Number(gross) - Number(tare), 'kg');
  const returns = receipt ? receiptReturns(data, receipt) : { quantity: 0, credit: 0 };
  const linkedInvoice = receipt && receiptInvoice(data, receipt);
  const minDate = (form.type === 'return' ? queued.map(line => line.earliest) : [order?.date, receipt?.date])
    .reduce<string>((latest, date) => date && date > latest ? date : latest, '');
  const queuedForItem = (itemId: string) => queued.reduce((sum, line) => sum + (line.itemId === itemId ? line.input.quantity : 0), 0);
  const maxReturn = item ? Math.max(0, Math.round(Math.min(availableStock(item) - queuedForItem(item.id),
    manual ? Infinity : (receipt?.receivedQty ?? 0) - returns.quantity) * 100) / 100) : 0;
  const returnReferences = form.type === 'return' && supplierId ? data.goodsReceipts.flatMap(entry => {
    if (entry.supplierId !== supplierId || entry.status !== 'posted' || queued.some(line => line.key === entry.id)
      || entry.receivedQty <= receiptReturns(data, entry).quantity) return [];
    const material = data.items.find(record => record.id === entry.itemId);
    if (!material || (material.onHand <= queuedForItem(material.id) && entry.id !== selectedReceiptId)) return [];
    const invoice = receiptInvoice(data, entry);
    return [{
      value: entry.id,
      label: invoice?.invoiceNumber ?? entry.grnNumber,
      detail: [invoice && entry.grnNumber, invoice?.supplierReference, material.name].filter(Boolean).join(' · '),
    }];
  }) : [];
  const returnQuantity = Number(quantity);
  const validReturnQuantity = returnQuantity > 0 && returnQuantity <= maxReturn
    && validQuantity(returnQuantity, item?.baseUnit ?? 'pcs');
  const typedReference = legacyReference.trim();
  const normalizedReference = typedReference.toLowerCase();
  const match = manual && Boolean(typedReference) && (
    data.goodsReceipts.some(entry => entry.grnNumber.toLowerCase() === normalizedReference) ||
    data.purchaseInvoices.some(invoice => invoice.invoiceNumber.toLowerCase() === normalizedReference ||
      (invoice.supplierId === supplierId && invoice.supplierReference?.trim().toLowerCase() === normalizedReference)));
  const rate = Number(returnRate);
  const validRate = Number.isFinite(rate) && rate > 0 && Math.round(rate * 100) / 100 === rate;
  const returnKey = manual ? JSON.stringify([normalizedReference, manualItem]) : selectedReceiptId;
  const alreadyAdded = queued.some(line => line.key === returnKey);
  const canAddReturn = supplierId && item && validReturnQuantity && returnReason.trim() && !match &&
    (manual ? typedReference && validRate && !alreadyAdded : returnReferences.some(entry => entry.value === selectedReceiptId));
  const returnAmount = validReturnQuantity ? manual ? Math.round(returnQuantity * rate * 100) / 100
    : receipt ? purchaseReturnCredit(receipt, returns, returnQuantity) : 0 : 0;
  const pendingReturnItem = Boolean(quantity || returnReason.trim());
  const incomingQty = Math.max(0, weighed ? net : Number(quantity));
  const reference = orderEdit?.poNumber ?? receiptEdit?.grnNumber ?? invoiceEdit?.invoiceNumber ?? activeReturn?.number;
  const title = editing ? { order: 'Edit purchase order', receive: 'Edit receipt', invoice: 'Edit purchase invoice', return: 'Edit purchase return' }[form.type] : { order: 'New purchase order', receive: 'Receive materials', invoice: 'Purchase invoice', return: 'Purchase return' }[form.type];
  const subtitle = {
    order: 'Choose a supplier and enter what you’re ordering.',
    receive: 'Record what arrived against a purchase order.',
    invoice: 'Match the supplier’s bill to a posted receipt.',
    return: 'Send materials back to one supplier and review the debit note.',
  }[form.type];
  const supplierName = (id: string) => data.suppliers.find(supplier => supplier.id === id)?.name ?? '—';
  const dateField = <Field label={{ receive: 'Delivery date', invoice: 'Invoice date', return: 'Return date', order: 'Order date' }[form.type]}>
    <ProcurementDate name="date" min={!editing && minDate ? minDate : undefined} max={editing || form.type === 'order' ? undefined : today} defaultValue={receiptEdit?.date ?? invoiceEdit?.date ?? activeReturn?.date ?? (today < minDate ? minDate : today)} readOnly={editing} required />
  </Field>;

  function selectReturnReference(value: string) {
    setSelectedReceiptId(value);
    setError('');
  }

  function addReturnItem() {
    if (!item || !canAddReturn || !Number.isFinite(returnAmount)) return;
    const input: PurchaseReturnInput = manual
      ? { manual: { partyId: supplierId, itemId: item.id, reference: typedReference, rate }, quantity: returnQuantity, reason: returnReason.trim() }
      : { receiptId: selectedReceiptId, quantity: returnQuantity, reason: returnReason.trim() };
    setQueued(previous => [...previous, {
      key: returnKey, input, itemId: item.id, name: item.name,
      reference: manual ? typedReference : [linkedInvoice?.invoiceNumber, receipt?.grnNumber].filter(Boolean).join(' · '),
      quantityLabel: formatQty(returnQuantity, item.baseUnit),
      reason: input.reason, amount: returnAmount,
      earliest: manual ? '' : [linkedInvoice?.date ?? '', receipt?.date ?? ''].sort().at(-1)!,
    }]);
    selectReturnReference('');
    setQuantity('');
    setReturnReason('');
    setManualItem('');
    setReturnRate('');
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const text = (name: string) => String(values.get(name) ?? '');
    const number = (name: string) => Number(text(name));
    const date = text('date');
    if (editing) {
      const result = orderEdit ? update.update([{ collection: 'purchaseOrders', id: orderEdit.id, values: {
        supplierId, itemId: orderedItemId, date, expectedDate: text('delivery'), orderedQty: orderQty, unitPrice: orderRate,
      } }]) : receiptEdit ? update.update([{ collection: 'goodsReceipts', id: receiptEdit.id, values: {
        receivedQty: quantity, grossWeightKg: gross, tareWeightKg: tare, landedCost: freight || '0', unitPrice: String(receiptRate),
        notes: text('notes'), vehicleNumber: text('vehicle'), driverName: text('driver'),
      } }]) : invoiceEdit ? update.update([{ collection: 'purchaseInvoices', id: invoiceEdit.id, values: {
        supplierReference: text('reference'), dueDate: text('dueDate'), vehicleNumber: text('vehicle'),
        driverName: text('driver'), notes: text('notes'),
      }, receiptLines: invoiceChanges }]) : update.update((returnEdit ?? []).filter(line => returnChanges[line.id].reason !== line.reason || returnChanges[line.id].quantity !== String(line.quantity) || (line.manual && returnChanges[line.id].returnRate !== String(line.manual.rate)))
        .map(line => ({ collection: 'purchaseReturns', id: line.id, values: returnChanges[line.id] })));
      if (result) setError(result.error);
      else onClose();
      return;
    }
    let action: PurchaseAction;
    switch (form.type) {
      case 'order':
        action = { kind: 'order', date, expectedDate: text('delivery'), supplierId,
          itemId: orderedItemId, quantity: number('quantity'), rate: number('rate') };
        break;
      case 'receive':
        action = { kind: 'receive', date, orderId, quantity: weighed ? net : number('quantity'),
          gross: weighed ? Number(gross) : undefined, tare: weighed ? Number(tare) : undefined,
          freight: number('freight'), notes: text('notes'), supplierLot: text('supplierLot'),
          spoolCount: text('spoolCount') ? number('spoolCount') : undefined };
        break;
      case 'invoice':
        action = { kind: 'invoice', date, receiptId: selectedReceiptId, supplierReference: text('reference') };
        break;
      case 'return':
        if (!queued.length || pendingReturnItem) return;
        action = { kind: 'return', date, lines: queued.map(line => line.input) };
        break;
    }
    const result = savePurchase(action);
    if ('error' in result) {
      setError(result.error);
      return;
    }
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    if (action.kind === 'order' && submitter?.getAttribute('value') === 'print') {
      onPreview(purchaseOrderDocument({
        id: result.id, poNumber: result.reference, supplierId: action.supplierId,
        itemId: action.itemId, date: action.date, expectedDate: action.expectedDate,
        orderedQty: action.quantity, unitPrice: action.rate, status: 'open',
      }, data.suppliers.find(supplier => supplier.id === action.supplierId), item));
    }
    onClose();
  }

  return (
    <><Modal open compact expandable onClose={onClose} title={title} subtitle={reference ?? subtitle}
      maxWidth={form.type === 'order' ? 'max-w-2xl' : form.type === 'return' ? 'max-w-5xl' : 'max-w-4xl'}
      footer={<>
        {error && <p role="alert" className="mb-2 text-sm text-[var(--erp-danger)]">{error}</p>}
        {!editing && form.type === 'return' && queued.length > 0 && pendingReturnItem && <p className="mb-2 text-sm text-[var(--erp-chart-caption)]">Add the current item or clear its quantity and reason to post the debit note.</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <SecondaryButton type="button" onClick={onClose}>Cancel</SecondaryButton>
          {/* First in the document so that Enter presses it; last on screen like every dialog's main button. */}
          <PrimaryButton type="submit" className="order-last" form={formId} disabled={editing ? !update.reason.trim() :
            (form.type === 'receive' && (!order || !item)) || (form.type === 'return' && (!queued.length || pendingReturnItem)) || (form.type === 'invoice' && !receipt)
          }>
            {editing ? { order: 'Update order', receive: 'Update receipt', invoice: 'Update invoice', return: 'Update purchase return' }[form.type] : { order: 'Create order', receive: 'Post receipt', invoice: 'Save invoice', return: 'Post debit note' }[form.type]}
          </PrimaryButton>
          {form.type === 'order' && !editing && <SecondaryButton type="submit" form={formId} value="print">
            <Printer aria-hidden="true" className="size-4" /> Save &amp; Print PDF
          </SecondaryButton>}
        </div>
      </>}>
      <form id={formId} onSubmit={handleSubmit} className={form.type === 'order' ? 'mx-auto max-w-3xl space-y-4' : 'mx-auto grid max-w-6xl gap-5 md:grid-cols-2 lg:gap-8'}>
        {form.type === 'order' && (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-[1.5fr_1fr_1fr]">
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <Field label="Supplier"><SearchableDropdown placeholder="Choose a supplier" value={supplierId} disabled={!!orderFields && !('supplierId' in orderFields.values)} onChange={setSupplierId}
                  options={data.suppliers.map(supplier => ({ value: supplier.id, label: supplier.name, detail: supplier.code }))} /></Field>
              </div>
              <Field label="Order date"><ProcurementDate name="date" value={orderDate} readOnly={!!orderFields && !('date' in orderFields.values)} onChange={event => setOrderDate(event.target.value)} required /></Field>
              <Field label="Expected delivery"><ProcurementDate name="delivery" defaultValue={orderEdit?.expectedDate ?? today} min={orderDate} required /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-line bg-surface-2 p-3 dark:bg-surface sm:grid-cols-[2fr_1fr_1fr]">
              <div className="col-span-2 min-w-0 sm:col-span-1">
                <Field label="Raw material"><SearchableDropdown placeholder="Choose a material" value={orderedItemId} disabled={!!orderFields && !('itemId' in orderFields.values)} onChange={setOrderedItemId}
                  options={data.items.filter(entry => entry.id === orderEdit?.itemId || (isPurchasable(entry) && entry.status === 'active')).map(entry => ({
                    value: entry.id, label: entry.name, detail: entry.sku + ' · ' + entry.baseUnit,
                  }))} /></Field>
              </div>
              <Field label={item ? 'Quantity (' + item.baseUnit + ')' : 'Quantity'}><input name="quantity" type="number" min={quantityStep(item?.baseUnit ?? 'pcs')} step={quantityStep(item?.baseUnit ?? 'pcs')} required className={inputClass}
                value={orderQty} onChange={event => setOrderQty(event.target.value)} placeholder="0" /></Field>
              <Field label="Unit price (PKR)"><input name="rate" type="number" min="0.01" step="0.01" required className={inputClass}
                value={orderRate} readOnly={!!orderFields && !('unitPrice' in orderFields.values)} onChange={event => setOrderRate(event.target.value)} placeholder="0.00" /></Field>
            </div>
            <div className="flex items-center justify-end gap-3 text-sm">
              {orderEdit && <PurchaseLinePencil label="Edit purchase order line" onClick={() => setLineEditor('order')} />}
              <span className="text-fg-3">Order total</span>
              <output aria-label="Order total" className="text-base font-semibold tabular-nums">{purchaseMoney(Number(orderQty) * Number(orderRate))}</output>
            </div>
          </>
        )}
        {form.type === 'receive' && (
          <>
          <div className="min-w-0 space-y-3">
            <Field label="Purchase order"><SearchableDropdown placeholder="Choose a purchase order" value={orderId} disabled={editing}
              options={(linkedOrder ? [linkedOrder] : orderOptions).map(entry => ({ value: entry.id, label: entry.poNumber, detail: supplierName(entry.supplierId) }))}
              onChange={value => { setOrderId(value); setGross(''); setTare('0'); setQuantity(''); }} /></Field>
            {!editing && !orderOptions.length && <p className="text-sm text-fg-3">Create an order before recording a delivery.</p>}
            {dateField}
            {(order || receiptEdit) && item && <>
              {weighed ?
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Gross weight (kg)"><input type="number" required min="0.001" step="0.001" value={gross} readOnly={editing && !canChangeReceiptQty} onChange={event => setGross(event.target.value)} className={inputClass} /></Field>
                  <Field label="Empty container (kg)"><input type="number" required min="0" step="0.001" value={tare} readOnly={editing && !canChangeReceiptQty} onChange={event => setTare(event.target.value)} className={inputClass} /></Field>
                </div>
               : <Field label={'Received quantity (' + item.baseUnit + ')'}><input type="number" required name="quantity" min={quantityStep(item.baseUnit)} max={editing ? undefined : remaining} step={quantityStep(item.baseUnit)} readOnly={editing && !canChangeReceiptQty} value={quantity} onChange={event => setQuantity(event.target.value)} className={inputClass} /></Field>}
              {!editing && <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Supplier lot / spool reference"><input className={inputClass} name="supplierLot" /></Field>
                {itemKind(item) === 'wire' && <Field label="Spool count"><input className={inputClass} min="1" step="1" type="number" name="spoolCount" /></Field>}
              </div>}
              {receiptEdit?.supplierLot && <p className="text-sm">Supplier lot: {receiptEdit.supplierLot}{receiptEdit.spoolCount ? ' · ' + receiptEdit.spoolCount + ' spools' : ''}</p>}
              <Field label="Freight and delivery costs (PKR)"><input type="number" name="freight" min="0" step="0.01" value={freight} readOnly={editing && !canChangeReceiptQty} onChange={event => setFreight(event.target.value)} placeholder="0.00" className={inputClass} /></Field>
              {receiptEdit && <div className="grid grid-cols-2 gap-3">
                <Field label="Vehicle"><input name="vehicle" className={inputClass} defaultValue={receiptEdit.vehicleNumber} /></Field>
                <Field label="Driver"><input name="driver" className={inputClass} defaultValue={receiptEdit.driverName} /></Field>
              </div>}
              <Field label="Delivery notes"><textarea name="notes" rows={2} className={inputClass} defaultValue={receiptEdit?.notes} /></Field>
            </>}
          </div>
          <DocumentReview title="Receipt summary" empty="Choose a purchase order to see its supplier, material and rate."
            rows={order && item ? [
              ['Supplier', supplierName(order.supplierId)], ['Material', receiptEdit ? <span className="flex items-center justify-end gap-2">
                {item.name}<PurchaseLinePencil label="Edit receipt line" onClick={() => setLineEditor('receipt')} />
              </span> : item.name],
              ['Still due on order', formatQty(remaining, item.baseUnit)], ['Unit price', purchaseMoney(receiptEdit ? receiptRate : order.unitPrice)],
              [weighed ? 'Net material weight' : 'Receiving now', formatQty(incomingQty, item.baseUnit)],
            ] : []}
            total={order && item ? ['Receipt value', purchaseMoney(receiptAmount({ receivedQty: incomingQty, unitPrice: receiptEdit ? receiptRate : order.unitPrice, landedCost: Number(freight) }))] : undefined} />
          </>
        )}
        {form.type === 'return' && (
          <>
          <div className="min-w-0 space-y-3">
            {returnEdit || queued.length ? <p className="text-sm"><span className="mr-2 font-medium">Supplier</span>{supplierName(supplierId)}</p> :
            <Field label="Supplier"><SearchableDropdown aria-label="Supplier" placeholder="Search suppliers" searchPlaceholder="Search by name or supplier code"
              value={supplierId} onChange={value => { setSupplierId(value); selectReturnReference(''); }}
              options={data.suppliers.map(entry => ({ value: entry.id, label: entry.name, detail: entry.code + ' · ' + entry.city }))} /></Field>}
            {dateField}
            <Field label="Reference invoice or receipt">
              {activeReturn ? <input className={inputClass} readOnly value={activeReturn.manual?.reference ??
                [linkedInvoice?.invoiceNumber, receipt?.grnNumber].filter(Boolean).join(' · ')} /> : manual ? <input className={inputClass} placeholder="Type the older invoice number" value={legacyReference}
                onChange={event => setLegacyReference(event.target.value)} /> :
              <SearchableDropdown aria-label="Reference invoice or receipt" placeholder="Find a recorded invoice or receipt"
                searchPlaceholder="Type an invoice or receipt number" emptyMessage="No eligible invoice or receipt matches this number."
                value={selectedReceiptId} onChange={selectReturnReference} disabled={!supplierId} options={returnReferences} />}
            </Field>
            {!editing && <button type="button" className="rounded text-xs font-medium underline underline-offset-2" onClick={() => {
              setManual(!manual); selectReturnReference(''); setManualItem(''); setReturnRate('');
            }}>{manual ? 'Find a recorded invoice instead' : 'Enter an older invoice number'}</button>}
            {match && <p className="text-sm text-[var(--erp-danger)]">This reference is already recorded. Select it from the list.</p>}
            {alreadyAdded && <p className="text-sm text-[var(--erp-danger)]">This item is already on the note. Remove the line to replace it.</p>}
            <Field label="Material">{manual ? <SearchableDropdown aria-label="Material" placeholder="Search the item catalog" value={manualItem} onChange={setManualItem}
              options={data.items.filter(entry => isPurchasable(entry)).map(entry => ({ value: entry.id, label: entry.name, detail: entry.sku }))} /> :
              <input className={inputClass} value={item?.name ?? ''} placeholder="From the original receipt" readOnly />}</Field>
            {!editing && item && <p className="text-xs text-[var(--erp-chart-caption)]">{formatQty(maxReturn, item.baseUnit)} available to return</p>}
            <div className="grid grid-cols-2 gap-3">
              <Field label={item?.baseUnit === 'kg' ? 'Return weight (kg)' : item ? 'Return quantity (' + item.baseUnit + ')' : 'Return quantity'}>
                <input type="number" min={quantityStep(item?.baseUnit ?? 'pcs')} step={quantityStep(item?.baseUnit ?? 'pcs')}
                  max={!editing && item ? maxReturn : undefined} required={editing}
                  readOnly={editing && !editableReturnQty} value={activeReturn ? returnChanges[activeReturn.id].quantity : quantity}
                  onChange={event => { if (editing) changeReturn('quantity', event.target.value); else setQuantity(event.target.value); setError(''); }} className={inputClass} />
              </Field>
              <Field label="Unit of measure"><input className={inputClass} value={item?.baseUnit ?? '—'} readOnly /></Field>
            </div>
            <Field label="Debit rate per unit"><input className={inputClass} type={manual ? 'number' : 'text'} min={manual ? '0.01' : undefined}
              step={manual ? '0.01' : undefined} readOnly={editing || !manual} onChange={event => setReturnRate(event.target.value)}
              value={activeReturn && isManualReturn ? purchaseMoney(Number(returnChanges[activeReturn.id].returnRate)) : manual ? returnRate : receipt ? purchaseMoney(receipt.unitPrice) : 'From the original receipt'} /></Field>
            <Field label="Reason for return"><textarea rows={2} className={inputClass} required={editing}
              value={activeReturn ? returnChanges[activeReturn.id].reason : returnReason}
              onChange={event => editing ? changeReturn('reason', event.target.value) : setReturnReason(event.target.value)} /></Field>
            {!editing && <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-[var(--erp-chart-caption)]">{purchaseMoney(Number.isFinite(returnAmount) && returnAmount > 0 ? returnAmount : 0)} debit</span>
              <SecondaryButton type="button" onClick={addReturnItem} disabled={!canAddReturn}><Plus className="size-4" aria-hidden="true" /> Add item</SecondaryButton>
            </div>}
          </div>
          <ReturnNoteLines kind="debit" lines={returnEdit ? returnEdit.map(line => {
            const source = data.goodsReceipts.find(entry => entry.id === line.receiptId);
            const material = data.items.find(entry => entry.id === (line.manual?.itemId ?? source?.itemId));
            const draft = returnChanges[line.id];
            const qty = Number(draft.quantity);
            const prior = source ? receiptReturns(data, source) : undefined;
            const credit = qty === line.quantity && (!line.manual || Number(draft.returnRate) === line.manual.rate) ? line.credit : line.manual ? qty * Number(draft.returnRate) : source && prior
              ? purchaseReturnCredit(source, { quantity: prior.quantity - line.quantity, credit: prior.credit - line.credit }, qty) : line.credit;
            return { key: line.id, name: material?.name ?? 'Material', reference: line.manual?.reference ?? source?.grnNumber ?? '—',
              quantityLabel: formatQty(qty, material?.baseUnit), reason: draft.reason, amount: Math.max(0, credit) };
          }) : queued} selectedKey={returnEdit ? activeReturnId : undefined} onSelect={returnEdit ? key => { setActiveReturnId(key); setLineEditor('return'); } : undefined}
            onRemove={editing ? undefined : key => { setQueued(previous => previous.filter(line => line.key !== key)); setError(''); }} />
          </>
        )}
        {form.type === 'invoice' && ((receipt && billing) || invoiceEdit) && (
          <>
            <div className="min-w-0 space-y-3">
              <Field label="Supplier invoice number"><input name="reference" className={inputClass} defaultValue={invoiceEdit ? invoiceEdit.supplierReference : nextSupplierReference(data, factoryDate())} /></Field>
              {!invoiceEdit && <p className="text-xs text-fg-3">Numbered for you. Type over it if the supplier’s bill has its own number.</p>}
              {dateField}
              {invoiceEdit && <>
                <Field label="Payment due date"><ProcurementDate name="dueDate" defaultValue={invoiceEdit.dueDate} min={invoiceEdit.date} required /></Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Vehicle"><input name="vehicle" className={inputClass} defaultValue={invoiceEdit.vehicleNumber} /></Field>
                  <Field label="Driver"><input name="driver" className={inputClass} defaultValue={invoiceEdit.driverName} /></Field>
                </div>
                <Field label="Invoice notes"><textarea name="notes" rows={2} className={inputClass} defaultValue={invoiceEdit.notes} /></Field>
              </>}
            </div>
            <DocumentReview title="Invoice summary" empty=""
              rows={invoiceEdit ? [
                ['Supplier', supplierName(invoiceEdit.supplierId)], ['Goods receipts', (invoiceEdit.receiptNumbers ?? [invoiceEdit.grnNumber]).join(', ')],
                ['Purchase order', invoiceEdit.poNumber],
                ...invoiceReceipts.map((source): [string, ReactNode] => {
                  const material = data.items.find(entry => entry.id === source.itemId);
                  const line = invoiceLineEdits[source.id] ?? receiptLine(data, source);
                  return [material?.name ?? source.itemId, <span key={source.id} className="flex items-center justify-end gap-2">
                    <span><span className="block">{formatQty(line.quantity, material?.baseUnit)} × {purchaseMoney(line.rate)}</span>
                      <span className="text-xs text-[var(--erp-chart-caption)]">{source.grnNumber}</span></span>
                    <PurchaseLinePencil label={'Edit invoice line ' + source.grnNumber} onClick={() => setLineEditor(source.id)} />
                  </span>];
                }),
                ['Material value', purchaseMoney((invoiceTotal ?? 0) - (invoiceCosts ?? 0))], ['Delivery costs', purchaseMoney(invoiceCosts ?? 0)],
              ] : receipt && billing ? [
                ['Supplier', supplierName(receipt.supplierId)], ['Goods receipts', billing.receipts.map(entry => entry.grnNumber).join(', ')], ['Purchase order', receipt.poNumber],
                ...billing.receipts.map((entry): [string, string] => {
                  const material = data.items.find(record => record.id === entry.itemId);
                  return [material?.name ?? entry.itemId, formatQty(entry.receivedQty, material?.baseUnit)];
                }),
                ['Material value', purchaseMoney(billing.value - billing.landedCost)], ['Delivery costs', purchaseMoney(billing.landedCost)],
                ...(billing.credits ? [['Return credits', purchaseMoney(-billing.credits)] as [string, string]] : []),
              ] : []}
              total={[invoiceEdit ? 'Invoice total' : 'Net payable', purchaseMoney(invoiceTotal ?? billing?.total ?? 0)]} />
          </>
        )}
        {editing && <div className="md:col-span-full">
          <EntryUpdateReason value={update.reason} onChange={update.setReason}
            limitation={(orderFields ?? receiptFields ?? invoiceFields ?? activeReturnFields)?.limitation} />
        </div>}
      </form>
    </Modal>
    {lineEditor === 'order' && orderEdit && <DocumentLineEditor title="Edit purchase order line" reference={orderEdit.poNumber}
      itemLabel="Material" unit={itemId => data.items.find(entry => entry.id === itemId)?.baseUnit ?? 'unit'}
      models={data.items.filter(entry => entry.id === orderedItemId || (isPurchasable(entry) && entry.status === 'active'))
        .map(entry => ({ value: entry.id, label: entry.name, detail: entry.sku }))}
      initial={{ itemId: orderedItemId, quantity: orderQty, rate: orderRate }} quantityEditable
      modelEditable={!!orderFields && 'itemId' in orderFields.values} rateEditable={!!orderFields && 'unitPrice' in orderFields.values}
      limitation={orderFields?.limitation} onClose={() => setLineEditor('')} onSave={line => {
        setOrderedItemId(line.itemId); setOrderQty(line.quantity); setOrderRate(line.rate); setLineEditor(''); setError('');
      }} />}
    {lineEditor === 'receipt' && receiptEdit && <PurchaseReceiptLineEditor receipt={receiptEdit}
      initial={{ receiptId: receiptEdit.id, quantity: incomingQty, rate: receiptRate, costs: Number(freight),
        gross: weighed ? Number(gross) : undefined, tare: weighed ? Number(tare) : undefined }}
      onClose={() => setLineEditor('')} onSave={line => {
        setQuantity(String(line.quantity)); setReceiptRate(line.rate); setFreight(String(line.costs));
        if (line.gross !== undefined) setGross(String(line.gross));
        if (line.tare !== undefined) setTare(String(line.tare));
        setLineEditor(''); setError('');
      }} />}
    {editedInvoiceReceipt && <PurchaseReceiptLineEditor key={editedInvoiceReceipt.id} receipt={editedInvoiceReceipt} invoice={invoiceEdit}
      initial={invoiceLineEdits[editedInvoiceReceipt.id] ?? receiptLine(data, editedInvoiceReceipt)} onClose={() => setLineEditor('')}
      onSave={line => { setInvoiceLineEdits(current => ({ ...current, [line.receiptId]: line })); setLineEditor(''); setError(''); }} />}
    {lineEditor === 'return' && activeReturn && item && <DocumentLineEditor key={activeReturn.id} title="Edit purchase return line"
      reference={[activeReturn.number, activeReturn.manual?.reference ?? receipt?.grnNumber].filter(Boolean).join(' · ')}
      itemLabel="Material" unit={item.baseUnit} rateLabel="Debit rate per unit (PKR)" amountLabel="Line debit"
      models={[{ value: item.id, label: item.name }]} initial={{ itemId: item.id, quantity: returnChanges[activeReturn.id].quantity,
        rate: returnChanges[activeReturn.id].returnRate, reason: returnChanges[activeReturn.id].reason }}
      quantityEditable={editableReturnQty} rateEditable={!!activeReturnFields && 'returnRate' in activeReturnFields.values}
      limitation={activeReturnFields?.limitation} onClose={() => setLineEditor('')}
      getAmount={line => {
        const qty = Number(line.quantity);
        if (activeReturn.manual) return qty * Number(line.rate);
        if (!receipt || qty === activeReturn.quantity) return activeReturn.credit;
        return purchaseReturnCredit(receipt, { quantity: returns.quantity - activeReturn.quantity, credit: returns.credit - activeReturn.credit }, qty);
      }}
      onSave={line => {
        setReturnChanges(current => ({ ...current, [activeReturn.id]: { quantity: line.quantity, reason: line.reason ?? '', returnRate: line.rate } }));
        setLineEditor(''); setError('');
      }} />}
    </>
  );
}

