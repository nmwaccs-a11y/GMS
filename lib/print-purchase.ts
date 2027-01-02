import { formatQty } from '@/lib/erp-engine';
import type { CatalogItem, GoodsReceipt, PurchaseInvoice, PurchaseOrder, PurchaseReturn, Supplier } from '@/lib/erp-types';
import { receiptAmount } from '@/lib/procurement';

type DocumentField = { label: string; value: string };
export type PrintLine = { material: string; sku?: string; detail?: string; quantity: string; rate: string; amount: string };

export type PurchaseDocument = {
  title: string;
  reference: string;
  date: string;
  supplier?: Pick<Supplier, 'name' | 'code' | 'city'>;
  partyLabel?: string;
  itemLabel?: string;
  /** Table headings, for papers that do not list goods by quantity and price. */
  columns?: [string, string, string, string];
  details: DocumentField[];
  breakdown?: DocumentField[];
  total: DocumentField;
  /** What the customer owed before, what this document adds, and the new total, in one box under the totals. */
  account?: DocumentField[];
  note?: DocumentField;
  signature?: string;
} & ({ line: PrintLine } | { lines: PrintLine[] });

export const purchaseMoney = (amount: number) => 'PKR ' + amount.toLocaleString('en-PK', { maximumFractionDigits: 2 });
const field = (label: string, value: string): DocumentField => ({ label, value });
const amountField = (label: string, amount: number) => field(label, purchaseMoney(amount));

function materialLine(item: CatalogItem | undefined, quantity: number | undefined, rate: number | undefined, amount: number) {
  return {
    material: item?.name ?? 'Materials',
    sku: item?.sku,
    quantity: quantity === undefined ? '—' : formatQty(quantity, item?.baseUnit),
    rate: rate === undefined ? '—' : purchaseMoney(rate),
    amount: purchaseMoney(amount),
  };
}

export function purchaseOrderDocument(order: PurchaseOrder, supplier?: Supplier, item?: CatalogItem): PurchaseDocument {
  const total = order.orderedQty * order.unitPrice;
  return {
    title: 'Purchase order', reference: order.poNumber, date: order.date, supplier,
    details: [
      field('Expected delivery', order.expectedDate),
      field('Fulfillment', { open: 'Open', partially_received: 'Partially fulfilled', received: 'Fulfilled' }[order.status]),
    ],
    line: materialLine(item, order.orderedQty, order.unitPrice, total),
    total: amountField('Order total', total),
    note: field('Supplier instructions', 'Please quote this purchase order number on the delivery note and supplier invoice.'),
    signature: 'Authorized signature',
  };
}

export function goodsReceiptDocument(receipt: GoodsReceipt, supplier?: Supplier, item?: CatalogItem): PurchaseDocument {
  const details = [field('Purchase order', receipt.poNumber), field('Receipt status', receipt.status === 'posted' ? 'Posted' : 'Draft')];
  if (receipt.vehicleNumber) details.push(field('Vehicle', receipt.vehicleNumber));
  if (receipt.driverName) details.push(field('Driver', receipt.driverName));
  if (receipt.grossWeightKg !== undefined && receipt.tareWeightKg !== undefined) {
    details.push(field('Gross weight', formatQty(receipt.grossWeightKg, 'kg')), field('Container weight', formatQty(receipt.tareWeightKg, 'kg')));
  }
  return {
    title: 'Goods receipt', reference: receipt.grnNumber, date: receipt.date, supplier, details,
    line: materialLine(item, receipt.receivedQty, receipt.unitPrice, receipt.receivedQty * receipt.unitPrice),
    breakdown: receipt.landedCost ? [amountField('Delivery costs', receipt.landedCost)] : undefined,
    total: amountField('Total received value', receiptAmount(receipt)),
    note: receipt.notes ? field('Delivery notes', receipt.notes) : undefined,
    signature: 'Received by',
  };
}

export function purchaseInvoiceDocument(invoice: PurchaseInvoice, returnCredits: number,
  receipts: { receipt: GoodsReceipt; item?: CatalogItem }[], supplier?: Supplier,
  corrections: { number: string; amount: number; reason: string }[] = []): PurchaseDocument {
  const corrected = Math.round((invoice.totalAmount + corrections.reduce((sum, note) => sum + note.amount, 0)) * 100) / 100;
  const receiptMaterial = receipts.length ? receipts.reduce((sum, { receipt }) => sum + receiptAmount(receipt) - receipt.landedCost, 0) : invoice.subtotal;
  const materialAdjustment = Math.round((invoice.subtotal - receiptMaterial) * 100) / 100;
  const balance = Math.round((corrected - invoice.paidAmount - returnCredits) * 100) / 100;
  const details = [field('Purchase order', invoice.poNumber), field('Goods receipts', (invoice.receiptNumbers ?? [invoice.grnNumber]).join(', ')), field('Due date', invoice.dueDate)];
  if (invoice.supplierReference) details.push(field('Supplier invoice number', invoice.supplierReference));
  if (invoice.vehicleNumber) details.push(field('Vehicle', invoice.vehicleNumber));
  if (invoice.driverName) details.push(field('Driver', invoice.driverName));
  const breakdown = [];
  if (materialAdjustment) breakdown.push(amountField('Material adjustment on invoice', materialAdjustment));
  if (invoice.landedCost) breakdown.push(amountField('Delivery costs', invoice.landedCost));
  breakdown.push(amountField('Invoice total', invoice.totalAmount));
  for (const note of corrections) breakdown.push(amountField('Rate correction ' + note.number + ' · ' + note.reason, note.amount));
  if (corrections.length) breakdown.push(amountField('Corrected invoice total', corrected));
  if (invoice.paidAmount) breakdown.push(amountField('Payments received by supplier', -invoice.paidAmount));
  if (returnCredits) breakdown.push(amountField('Credits after invoicing', -returnCredits));
  return {
    title: 'Purchase invoice', reference: invoice.invoiceNumber, date: invoice.date, supplier, details,
    lines: receipts.length ? receipts.map(({ receipt, item }) => ({ ...materialLine(item, receipt.receivedQty, receipt.unitPrice, receiptAmount(receipt) - receipt.landedCost),
      detail: receipts.length > 1 ? receipt.poNumber + ' · ' + receipt.grnNumber : undefined }))
      : [materialLine(undefined, undefined, undefined, receiptMaterial)],
    note: invoice.notes ? field('Notes', invoice.notes) : undefined,
    breakdown, total: amountField(balance < 0 ? 'Supplier credit' : 'Balance payable', Math.abs(balance)),
  };
}

export function purchaseReturnDocument(rows: {
  entry: PurchaseReturn; receipt?: GoodsReceipt; invoice?: PurchaseInvoice; item?: CatalogItem;
}[], supplier?: Supplier): PurchaseDocument {
  const { entry } = rows[0];
  return {
    title: 'Purchase return', reference: entry.number, date: entry.date, supplier, details: [],
    lines: rows.map(({ entry, receipt, invoice, item }) => ({
      ...materialLine(item, entry.quantity, entry.manual?.rate ?? receipt?.unitPrice, entry.credit),
      detail: [entry.manual?.reference, receipt?.poNumber, receipt?.grnNumber, invoice?.invoiceNumber, entry.reason].filter(Boolean).join(' · '),
    })),
    total: amountField('Total debit', rows.reduce((sum, row) => sum + row.entry.credit, 0)),
    signature: 'Authorized signature',
  };
}
