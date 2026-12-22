'use client';

import { useId, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from '@/components/ui/icons';
import { Modal } from '@/components/ui/Primitives';
import { PrimaryButton, SecondaryButton, dangerIconButtonClass } from '@/components/ui/Glass';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { isPurchasable, itemKind, quantityStep, validQuantity } from '@/lib/item-master';
import { useErp } from '@/lib/erp-store';
import { formatQty } from '@/lib/erp-engine';
import { factoryDate, nextSupplierReference, orderLineKey, orderProgress, receiptInvoice, receiptAmount, receiptReturns, type PurchaseInvoiceInputLine } from '@/lib/procurement';
import { purchaseMoney as money } from '@/lib/print-purchase';
import { supplierBillTotal } from '@/lib/party-ledger';
import type { GoodsReceipt, PurchaseInvoice } from '@/lib/erp-types';
import { PurchaseLinePencil, PurchaseReceiptLineEditor, receiptLine, receiptLineChanged } from './PurchaseLineEditor';
import type { ReceiptLineChange } from '@/lib/entry-edits';
import { EntryUpdateReason, useEntryUpdate } from './EntryUpdate';
import { documentEntryLayout, ProcurementDate, procurementInputClass as inputClass } from './ProcurementControls';

const round = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

type EntryProps = { onClose: () => void } & ({ mode: 'receipt'; edit?: GoodsReceipt } | { mode: 'invoice'; edit?: PurchaseInvoice; onUseReceipt?: (receipt: GoodsReceipt) => void });

export function PurchaseDeliveryEntry(props: EntryProps) {
  const { onClose } = props;
  const invoicing = props.mode === 'invoice';
  const { data, savePurchase } = useErp();
  const update = useEntryUpdate();
  const receiptEdit = props.mode === 'receipt' ? props.edit : undefined;
  const invoiceEdit = props.mode === 'invoice' ? props.edit : undefined;
  const edit = receiptEdit ?? invoiceEdit;
  const editor = edit && update.editor(receiptEdit ? 'goodsReceipts' : 'purchaseInvoices', edit.id);
  const canEditQuantity = Boolean(editor && 'receivedQty' in editor.values);
  const linkedReceipts = invoiceEdit ? (invoiceEdit.receiptNumbers ?? [invoiceEdit.grnNumber])
    .flatMap(number => data.goodsReceipts.filter(receipt => receipt.grnNumber === number)) : [];
  const editReceipts = receiptEdit ? data.goodsReceipts.filter(receipt => receipt.id === receiptEdit.id ||
    (receiptEdit.deliveryId && receipt.deliveryId === receiptEdit.deliveryId)) : linkedReceipts;
  const toLine = (receipt: GoodsReceipt): PurchaseInvoiceInputLine => ({
    itemId: receipt.itemId, quantity: receipt.receivedQty, rate: receipt.unitPrice,
    externalOrderReference: receipt.poNumber === 'Direct purchase' ? undefined : receipt.poNumber,
  });
  const id = useId();
  const [supplierId, setSupplierId] = useState(edit?.supplierId ?? '');
  const [orderId, setOrderId] = useState('');
  const [external, setExternal] = useState(receiptEdit && receiptEdit.poNumber !== 'Direct purchase' ? receiptEdit.poNumber : '');
  const [itemId, setItemId] = useState(receiptEdit?.itemId ?? '');
  const [supplierLot, setSupplierLot] = useState('');
  const [spoolCount, setSpoolCount] = useState('');
  const [quantity, setQuantity] = useState(receiptEdit ? String(receiptEdit.receivedQty) : '');
  const [rate, setRate] = useState(receiptEdit ? String(receiptEdit.unitPrice) : '');
  const [newLines, setLines] = useState<PurchaseInvoiceInputLine[]>([]);
  const [labor, setLabor] = useState('');
  const [additional, setAdditional] = useState(edit ? String(edit.landedCost) : '');
  const [lineEdits, setLineEdits] = useState<Record<string, ReceiptLineChange>>({});
  const [editLineId, setEditLineId] = useState('');
  const editLine = editReceipts.find(receipt => receipt.id === editLineId);
  const getLine = (receipt: GoodsReceipt) => receipt.id === receiptEdit?.id
    ? { ...receiptLine(data, receipt), quantity: Number(quantity), rate: Number(rate), costs: Number(additional) }
    : lineEdits[receipt.id] ?? receiptLine(data, receipt);
  const otherReceivingCosts = receiptEdit
    ? editReceipts.filter(receipt => receipt.id !== receiptEdit.id).reduce((total, receipt) => total + getLine(receipt).costs, 0) : 0;
  const invoiceChanges = invoiceEdit ? editReceipts.map(getLine).filter((line, index) => receiptLineChanged(data, editReceipts[index], line)) : [];
  const invoiceCosts = invoiceEdit ? round(editReceipts.reduce((sum, receipt) => sum + getLine(receipt).costs, 0)) : undefined;
  const lines = edit ? editReceipts.map(receipt => ({ ...toLine(receipt), quantity: getLine(receipt).quantity, rate: getLine(receipt).rate })) : newLines;
  const [error, setError] = useState('');
  const materials = data.items.filter(item => editReceipts.some(receipt => receipt.itemId === item.id) || (isPurchasable(item) && item.status === 'active'));
  const item = materials.find(entry => entry.id === itemId);
  const orders = data.purchaseOrders.filter(order => order.supplierId === supplierId && orderProgress(data, order).remaining > 0);
  const order = orders.find(entry => entry.id === orderId);
  const minDate = orders.reduce((latest, entry) =>
    (entry.id === orderId || lines.some(line => line.orderId === entry.id)) && entry.date > latest ? entry.date : latest, '');
  const showOrderPicker = !edit && (invoicing || Boolean(supplierId && orders.length));
  const receipts = data.goodsReceipts.filter(receipt => receipt.supplierId === supplierId && receipt.status === 'posted' &&
    !receiptInvoice(data, receipt) && receiptAmount(receipt) > receiptReturns(data, receipt).credit);
  const subtotal = round(lines.reduce((sum, line) => sum + round(line.quantity * line.rate), 0));
  const quantities = new Map<string, number>();
  for (const line of lines) {
    const unit = materials.find(entry => entry.id === line.itemId)?.baseUnit;
    if (unit) quantities.set(unit, (quantities.get(unit) ?? 0) + line.quantity);
  }
  const trackedUnits = [...quantities].filter(([unit]) => unit !== 'kg').map(([unit, count]) => formatQty(count, unit)).join(' · ');
  const count = Number(quantity);
  const unitRate = Number(rate);
  const weight = item?.baseUnit === 'kg';
  const validLine = supplierId && item && Number.isFinite(count) && count > 0 && validQuantity(count, item.baseUnit) && (!spoolCount || (Number.isSafeInteger(Number(spoolCount)) && Number(spoolCount) > 0)) &&
    Number.isFinite(unitRate) && unitRate > 0 && round(unitRate) === unitRate && (!order || count <= orderProgress(data, order).remaining);

  function pullOrder(value: string) {
    const selected = orders.find(entry => entry.id === value);
    setOrderId(value);
    setItemId(selected?.itemId ?? '');
    setQuantity(selected ? String(orderProgress(data, selected).remaining) : '');
    setRate(selected ? String(selected.unitPrice) : '');
    setError('');
  }

  function addLine() {
    if (!validLine) { setError('Choose a material and enter a valid quantity and rate.'); return; }
    const line = { itemId, quantity: count, rate: unitRate, supplierLot: supplierLot.trim() || undefined,
      spoolCount: item && itemKind(item) === 'wire' && spoolCount ? Number(spoolCount) : undefined, orderId: order?.id, externalOrderReference: order ? undefined : external.trim() };
    setLines(current => [...current.filter(entry => orderLineKey(entry) !== orderLineKey(line)), line]);
    setItemId('');
    setRate('');
    setOrderId('');
    setSupplierLot('');
    setSpoolCount('');
    setQuantity('');
    setError('');
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const value = (name: string) => String(fields.get(name) ?? '');
    if (edit) {
      const details = { notes: value('notes'), vehicleNumber: value('vehicle'), driverName: value('driver') };
      const result = invoiceEdit ? update.update([{ collection: 'purchaseInvoices', id: invoiceEdit.id,
        values: { ...details, supplierReference: value('reference'), dueDate: value('dueDate') }, receiptLines: invoiceChanges,
      }]) : update.update(editReceipts.filter(receipt => receipt.id === receiptEdit?.id || receiptLineChanged(data, receipt, getLine(receipt)))
        .map(receipt => {
          const change = getLine(receipt);
          return { collection: 'goodsReceipts', id: receipt.id, values: { ...details, receivedQty: String(change.quantity),
            unitPrice: String(change.rate), landedCost: String(change.costs) } };
        }));
      if (result) setError(result.error);
      else onClose();
      return;
    }
    if (quantity || (!order && (itemId || rate))) { setError('Add or clear the current item before posting.'); return; }
    const delivery = { supplierId,
      date: value('date'), vehicleNumber: value('vehicle'), driverName: value('driver'),
      notes: value('notes'), labor: Number(labor), additional: Number(additional), lines };
    const result = savePurchase(invoicing
      ? { ...delivery, kind: 'direct_invoice', supplierReference: value('reference') }
      : { ...delivery, kind: 'direct_receipt' });
    if ('error' in result) setError(result.error);
    else onClose();
  }

  return <><Modal open expandable compact splitBody title={invoiceEdit ? 'Edit purchase invoice' : receiptEdit ? 'Edit receipt' : invoicing ? 'New purchase invoice' : 'Receive materials'}
    subtitle={invoiceEdit?.invoiceNumber ?? receiptEdit?.grnNumber ?? (invoicing
      ? 'Enter a supplier bill and receive the materials, or invoice a delivery already received.'
      : 'Pull an open purchase order or enter the supplier’s delivery details manually.')}
    maxWidth={documentEntryLayout.width} bodyClassName={documentEntryLayout.body} onClose={onClose} footer={<>
      {error && <p role="alert" className="mb-2 text-sm text-[var(--erp-danger)]">{error}</p>}
      <div className="flex justify-end gap-2"><SecondaryButton type="button" onClick={onClose}>Cancel</SecondaryButton>
        <PrimaryButton type="submit" form={id} disabled={edit ? !update.reason.trim() : !supplierId || !lines.length}>
          {edit ? invoicing ? 'Update invoice' : 'Update receipt' : invoicing ? 'Post purchase invoice' : 'Post receipt'}</PrimaryButton></div>
    </>}>
    <form id={id} onSubmit={submit} className={documentEntryLayout.form}>
      <section aria-label="Delivery details" className={documentEntryLayout.fields}>
        <h3 className={documentEntryLayout.heading}>{invoicing ? 'Invoice details' : 'Delivery details'}</h3>
        <div className="space-y-1"><label htmlFor={id + '-supplier'} className={documentEntryLayout.label}>Supplier</label><SearchableDropdown id={id + '-supplier'} aria-label="Supplier" placeholder="Search suppliers" disabled={!!edit || lines.length > 0}
          value={supplierId} onChange={value => { if (value !== supplierId) { pullOrder(''); setExternal(''); setSupplierId(value); } }}
          options={data.suppliers.map(entry => ({ value: entry.id, label: entry.name, detail: entry.code }))} /></div>
        <div className={invoicing ? documentEntryLayout.pairedFields : undefined}>
          {invoicing && <label className="block min-w-0 space-y-1">Supplier invoice number<input className={inputClass} name="reference" defaultValue={invoiceEdit ? invoiceEdit.supplierReference : nextSupplierReference(data, factoryDate())} />
              {!invoiceEdit && <span className="block text-xs font-normal text-fg-3">Numbered for you. Type over it if the supplier’s bill has its own number.</span>}</label>}
          <label className="block min-w-0 space-y-1" htmlFor={id + '-date'}>{invoicing ? 'Invoice date' : 'Delivery date'}<ProcurementDate id={id + '-date'} name="date" defaultValue={edit?.date ?? factoryDate()} readOnly={!!edit} min={!edit && minDate ? minDate : undefined} max={edit ? undefined : factoryDate()} required /></label>
        </div>
        {invoiceEdit && <label className="block space-y-1">Payment due date
          <ProcurementDate name="dueDate" defaultValue={invoiceEdit.dueDate} min={invoiceEdit.date} required />
        </label>}
        {showOrderPicker && <div className="space-y-1"><label htmlFor={id + '-order'} className={documentEntryLayout.label}>Recorded purchase order</label><SearchableDropdown id={id + '-order'} aria-label="Recorded purchase order"
          disabled={!supplierId} value={orderId} onChange={pullOrder} placeholder="Pull an open purchase order"
          options={[...(order || invoicing ? [{ value: '', label: 'Enter materials manually' }] : []), ...orders.map(entry => ({ value: entry.id, label: entry.poNumber,
            detail: materials.find(item => item.id === entry.itemId)?.name }))]} /></div>}
        {(!invoicing || !order) && <label className="block space-y-1">{receiptEdit ? 'Purchase order reference' : 'Older purchase order reference'}
          <input className={inputClass} name="external" value={order ? '' : external} onChange={event => setExternal(event.target.value)}
            readOnly={!!edit || Boolean(order)} placeholder={order ? 'Switch to manual entry to use an older reference' : 'Optional'} />
        </label>}
        {!edit && props.mode === 'invoice' && receipts.length > 0 && !lines.length && <div className="space-y-1"><label htmlFor={id + '-receipt'} className={documentEntryLayout.label}>Posted receipt</label>
          <SearchableDropdown id={id + '-receipt'} aria-label="Invoice a posted receipt" placeholder="Invoice a posted receipt" value="" onChange={value => {
            const receipt = receipts.find(entry => entry.id === value);
            if (receipt) props.onUseReceipt?.(receipt);
          }} options={receipts.map(entry => ({ value: entry.id, label: entry.grnNumber, detail: entry.poNumber + ' · ' + (materials.find(item => item.id === entry.itemId)?.name ?? '') }))} />
        </div>}
        <div className={documentEntryLayout.pairedFields}>
          <label className="block space-y-1">Vehicle<input className={inputClass} name="vehicle" defaultValue={edit?.vehicleNumber} placeholder="Optional" /></label>
          <label className="block space-y-1">Driver<input className={inputClass} name="driver" defaultValue={edit?.driverName} placeholder="Optional" /></label>
        </div>
        {!invoiceEdit && <section aria-labelledby={id + '-line-heading'} className="space-y-2 border-t border-[var(--erp-card-border)] pt-2">
          <h3 id={id + '-line-heading'} className={documentEntryLayout.heading}>{receiptEdit ? 'Material' : 'Add material'}</h3>
          <div className="space-y-1">
            <label htmlFor={id + '-material'} className={documentEntryLayout.label}>Material</label>
            <SearchableDropdown id={id + '-material'} aria-label="Material" placeholder="Search raw materials" disabled={!!edit || Boolean(order)} value={itemId} onChange={value => { setItemId(value); setSupplierLot(''); setSpoolCount(''); }}
              options={materials.map(entry => ({ value: entry.id, label: entry.name, detail: entry.sku + ' · ' + entry.baseUnit }))} />
          </div>
          <div className={documentEntryLayout.pairedFields}>
            <label className="block space-y-1">{weight ? 'Net weight (kg)' : item ? 'Quantity (' + item.baseUnit + ')' : 'Quantity'}
              <input className={inputClass} type="number" min={quantityStep(item?.baseUnit ?? 'pcs')} step={quantityStep(item?.baseUnit ?? 'pcs')} required={!!receiptEdit} readOnly={!!edit && !canEditQuantity} value={quantity} onChange={event => setQuantity(event.target.value)} /></label>
            <label className="block space-y-1">Rate per {item?.baseUnit ?? 'unit'}<input className={inputClass} type="number" min="0.01" step="0.01" readOnly={!!edit || Boolean(order)} value={rate} onChange={event => setRate(event.target.value)} /></label>
          </div>
          {!edit && item && <div className={documentEntryLayout.pairedFields}>
            <label className="block space-y-1">Supplier lot / spool reference<input className={inputClass} value={supplierLot} onChange={event => setSupplierLot(event.target.value)} /></label>
            {itemKind(item) === 'wire' && <label className="block space-y-1">Spool count<input className={inputClass} min="1" step="1" type="number" value={spoolCount} onChange={event => setSpoolCount(event.target.value)} /></label>}
          </div>}
          {!edit && <PrimaryButton type="button" onClick={addLine} disabled={!validLine}><Plus className="size-4" aria-hidden="true" /> Add item</PrimaryButton>}
        </section>}
        <label className="block space-y-1">Notes<textarea className={inputClass} name="notes" rows={2} defaultValue={edit?.notes} /></label>
        {edit && <EntryUpdateReason value={update.reason} onChange={update.setReason} limitation={editor?.limitation} />}
      </section>
      <section aria-label={invoicing ? 'Invoice lines' : 'Receipt lines'} className={documentEntryLayout.review}>
        <h3 className={documentEntryLayout.heading + ' shrink-0'}>{invoicing ? 'Invoice lines' : 'Receipt lines'}</h3>
        {lines.length === 0 && <p className="erp-split-lines grid place-items-center rounded-lg border border-dashed border-[var(--erp-card-border)] px-3 py-3 text-center text-sm text-[var(--erp-chart-caption)]">Added materials will appear here.</p>}
        {lines.length > 0 && <ul className="erp-split-lines divide-y divide-[var(--erp-card-border)]">
          {lines.map((line, index) => {
            const material = materials.find(entry => entry.id === line.itemId);
            const key = orderLineKey(line);
            const reference = data.purchaseOrders.find(entry => entry.id === line.orderId)?.poNumber ?? line.externalOrderReference;
            return <li key={edit ? editReceipts[index].id : key} className="flex items-start justify-between gap-3 py-2 text-sm">
              <span><strong>{material?.name}</strong>{reference && <span className="block text-xs text-[var(--erp-chart-caption)]">{reference}</span>}
                {receiptEdit && editReceipts.length > 1 && <span className="block text-xs text-[var(--erp-chart-caption)]">{editReceipts[index].grnNumber}</span>}
                {line.supplierLot && <span className="block text-xs">Lot {line.supplierLot}</span>}<span className="block">{formatQty(line.quantity, material?.baseUnit)} × {money(line.rate)}</span></span>
              <span className="flex items-center gap-2"><strong>{money(round(line.quantity * line.rate))}</strong>
                {edit && <PurchaseLinePencil label={'Edit ' + (material?.name ?? line.itemId) + ' line ' + (index + 1)}
                  onClick={() => setEditLineId(editReceipts[index].id)} />}
                {!edit && <button type="button" className={dangerIconButtonClass} aria-label={'Remove ' + material?.name} onClick={() => setLines(current => current.filter(entry => orderLineKey(entry) !== key))}><Trash2 className="size-4" aria-hidden="true" /></button>}</span>
            </li>;
          })}
        </ul>}
        <div className={documentEntryLayout.totals}>
          <p className="flex justify-between gap-2"><span>Net weight</span><span>{formatQty(quantities.get('kg') ?? 0, 'kg')}</span></p>
          <p className="flex justify-between gap-2"><span>Tracked units</span><span>{trackedUnits || '—'}</span></p>
          <p className="flex justify-between gap-2"><span>Subtotal</span><strong>{money(invoiceEdit && !invoiceChanges.length && !data.costAdjustments?.some(note => note.invoiceId === invoiceEdit.id) ? invoiceEdit.subtotal : subtotal)}</strong></p>
          {!edit && <label className="flex items-center justify-between gap-2">Receiving labor<input type="number" min="0" step="0.01" className={inputClass + ' max-w-32'} value={labor} onChange={event => setLabor(event.target.value)} /></label>}
          <label className="flex items-center justify-between gap-2">{receiptEdit && editReceipts.length > 1 ? 'Receiving costs for this receipt' : edit ? 'Receiving costs' : 'Additional landed cost'}<input type="number" min="0" step="0.01" className={inputClass + ' max-w-32'} readOnly={!!edit && !canEditQuantity} value={invoiceCosts ?? additional} onChange={event => setAdditional(event.target.value)} /></label>
          {receiptEdit && editReceipts.length > 1 && <p className="flex justify-between gap-2">
            <span>Receiving costs for other lines</span><span>{money(otherReceivingCosts)}</span>
          </p>}
          <p className="flex justify-between gap-2 border-t border-[var(--erp-card-border)] pt-3 text-base font-semibold"><span>{invoicing ? 'Net payable' : 'Total receipt value'}</span><span>{money(invoiceEdit ? invoiceChanges.length ? round(subtotal + Number(invoiceCosts ?? 0)) : supplierBillTotal(data, invoiceEdit) : round(subtotal + Number(labor) + Number(additional) + otherReceivingCosts))}</span></p>
          {!invoicing && <p className="text-xs text-[var(--erp-chart-caption)]">Post the receipt to add stock. Record the supplier bill separately when it arrives.</p>}
        </div>
      </section>
    </form>
  </Modal>
  {editLine && <PurchaseReceiptLineEditor key={editLine.id} receipt={editLine} invoice={invoiceEdit} initial={getLine(editLine)}
    onClose={() => setEditLineId('')} onSave={change => {
      if (editLine.id === receiptEdit?.id) {
        setQuantity(String(change.quantity)); setRate(String(change.rate)); setAdditional(String(change.costs));
      } else setLineEdits(previous => ({ ...previous, [change.receiptId]: change }));
      setEditLineId('');
      setError('');
    }} />}
  </>;
}
