import { formatQty } from '@/lib/erp-engine';
import type { ErpSeedData } from '@/lib/erp-seed';
import type { SalesInvoice, SalesOrder, SalesOrderLine, SalesReturn } from '@/lib/erp-types';
import { purchaseMoney as money, type PrintLine, type PurchaseDocument } from '@/lib/print-purchase';
import { duplicateTotals, type DuplicateDispatchNote } from '@/lib/dispatch-notes';
import { customerBalanceBefore } from '@/lib/party-ledger';
import { dispatchDate, invoiceBalance, invoiceOrderReferences, saleLineProduct, salesAmount, salesOrderLines } from '@/lib/sales';

const field = (label: string, value: string) => ({ label, value });

function printedLine(data: ErpSeedData, line: Pick<SalesOrderLine, 'itemId' | 'description' | 'specification' | 'unit'> | undefined, quantity: number, rate: number, total: number): PrintLine {
  const product = saleLineProduct(line, data.items.find(entry => entry.id === line?.itemId));
  return { material: product.name, sku: [product.sku, product.specification].filter(Boolean).join(' · ') || undefined, quantity: formatQty(quantity, product.unit), rate: money(rate), amount: money(total) };
}

export function salesOrderDocument(data: ErpSeedData, order: SalesOrder): PurchaseDocument {
  const lines = salesOrderLines(order);
  return {
    title: 'Sales order', reference: order.number, date: order.date, partyLabel: 'Customer', itemLabel: 'Product',
    supplier: data.dealers.find(dealer => dealer.id === order.dealerId),
    details: order.deliveryDate ? [field('Expected delivery', order.deliveryDate)] : [],
    lines: lines.map(line => printedLine(data, line, line.quantity, line.unitPrice, line.quantity * line.unitPrice)),
    total: field('Order total', money(lines.reduce((sum, line) => sum + salesAmount(line.quantity * line.unitPrice), 0))),
    signature: 'Authorized signature',
  };
}

/** What the customer owed before this invoice, set when the invoice was made to show it. */
export function invoicePreviousBalance(data: ErpSeedData, invoice: SalesInvoice) {
  const choice = invoice.voidedDate ? undefined : invoice.previousBalance;
  if (!choice) return;
  return choice.source === 'typed' ? choice.amount
    : customerBalanceBefore(data, invoice.dealerId, invoice.date, invoice.status === 'posted' ? invoice.id : undefined);
}

function accountSummary(data: ErpSeedData, invoice: SalesInvoice, balance: number) {
  const previous = invoicePreviousBalance(data, invoice);
  if (previous === undefined) return;
  const total = salesAmount(previous + balance);
  return [
    field(previous < 0 ? 'Paid in advance' : 'Previous balance', money(previous)),
    field(balance === invoice.totalAmount ? 'This invoice' : 'This invoice, balance due', money(balance)),
    field(total < 0 ? 'Customer credit' : 'Total balance', money(Math.abs(total))),
  ];
}

export function salesInvoiceDocument(data: ErpSeedData, invoice: SalesInvoice, dispatchNote = false): PurchaseDocument {
  const dispatch = data.dispatches.find(entry => entry.invoiceNumber === invoice.invoiceNumber);
  const details = dispatchNote ? [field('Sales invoice', invoice.invoiceNumber)] : [field('Due date', invoice.dueDate)];
  const references = invoiceOrderReferences(data, invoice);
  if (references.length) details.push(field('Sales order references', references.join(', ')));
  if (dispatchNote) {
    const status = dispatch?.status ?? invoice.dispatchStatus;
    details.push(field('Dispatch status', { ready_to_ship: 'Ready to ship', dispatched: 'Dispatched', delivered: 'Delivered' }[status]));
    const vehicle = dispatch?.vehicleNumber === 'Pending Loading' ? '' : dispatch?.vehicleNumber;
    const driver = dispatch?.driverName ?? invoice.driverName;
    if (vehicle || invoice.vehicleNumber) details.push(field('Vehicle number', vehicle || invoice.vehicleNumber || ''));
    if (driver) details.push(field('Driver', driver));
    if (dispatch?.biltyNumber && dispatch.biltyNumber !== 'Pending Gate Pass') details.push(field('Transport receipt', dispatch.biltyNumber));
  }
  const balance = invoiceBalance(data, invoice);
  const returnCredits = salesAmount(invoice.totalAmount - invoice.paidAmount - balance);
  const breakdown = [field('Subtotal', money(invoice.subtotal))];
  if (invoice.discount) breakdown.push(field(invoice.discountPercent ? 'Discount (' + invoice.discountPercent + '%)' : 'Discount', money(-invoice.discount)));
  if (invoice.tax) breakdown.push(field('Sales tax (' + invoice.taxRate + '%)', money(invoice.tax)));
  if (!dispatchNote) {
    breakdown.push(field('Invoice total', money(invoice.totalAmount)));
    if (invoice.paidAmount) breakdown.push(field('Payments', money(-invoice.paidAmount)));
    if (returnCredits) breakdown.push(field('Return credits', money(-returnCredits)));
  }
  return {
    title: dispatchNote ? 'Dispatch note' : 'Sales invoice', reference: dispatchNote ? dispatch?.dispatchNumber ?? invoice.invoiceNumber : invoice.invoiceNumber,
    date: dispatchNote ? dispatchDate(data, invoice) ?? invoice.date : invoice.date,
    supplier: data.dealers.find(dealer => dealer.id === invoice.dealerId), partyLabel: dispatchNote ? 'Deliver to' : 'Customer', itemLabel: 'Product', details,
    lines: invoice.lines.map(line => ({ ...printedLine(data, line, line.qty, line.unitPrice, line.lineTotal),
      detail: line.orderId ? data.salesOrders?.find(order => order.id === line.orderId)?.number : line.externalOrderReference })),
    breakdown, total: dispatchNote ? field('Shipment value', money(invoice.totalAmount)) : field(balance < 0 ? 'Customer credit' : 'Balance due', money(Math.abs(balance))),
    account: dispatchNote ? undefined : accountSummary(data, invoice, balance),
    note: dispatchNote ? field('Delivery acknowledgment', [invoice.notes, 'Delivery copy only. Use the referenced sales invoice for billing.'].filter(Boolean).join('\n'))
      : invoice.notes ? field('Notes', invoice.notes) : undefined,
    signature: dispatchNote ? 'Received by customer' : undefined,
  };
}

export function salesReturnDocument(data: ErpSeedData, rows: { entry: SalesReturn; invoice?: SalesInvoice }[]): PurchaseDocument {
  const { entry, invoice } = rows[0];
  return {
    title: 'Sales return', reference: entry.number, date: entry.date, partyLabel: 'Customer', itemLabel: 'Product',
    supplier: data.dealers.find(dealer => dealer.id === (entry.manual?.partyId ?? invoice?.dealerId)),
    details: [],
    lines: rows.map(({ entry, invoice }) => ({
      ...printedLine(data, entry.manual ?? invoice?.lines[entry.lineIndex ?? -1], entry.quantity, entry.credit / entry.quantity, entry.credit),
      detail: (entry.manual?.reference ?? invoice?.invoiceNumber ?? '—') + ' · ' + entry.reason,
    })),
    total: field('Total credit', money(rows.reduce((sum, row) => sum + row.entry.credit, 0))),
  };
}

/** The dispatch note printed again with the duplicate's unit prices; on paper it is the same as the original. */
export function duplicateDispatchDocument(data: ErpSeedData, invoice: SalesInvoice, note: DuplicateDispatchNote): PurchaseDocument {
  const original = salesInvoiceDocument(data, invoice, true);
  const totals = duplicateTotals(invoice, note.unitPrices);
  const breakdown = [field('Subtotal', money(totals.subtotal))];
  if (totals.discount) breakdown.push(field(invoice.discountPercent ? 'Discount (' + invoice.discountPercent + '%)' : 'Discount', money(-totals.discount)));
  if (totals.tax) breakdown.push(field('Sales tax (' + invoice.taxRate + '%)', money(totals.tax)));
  return {
    ...original,
    lines: invoice.lines.map((line, index) => ({ ...printedLine(data, line, line.qty, note.unitPrices[index] ?? line.unitPrice, totals.amounts[index]),
      detail: line.orderId ? data.salesOrders?.find(order => order.id === line.orderId)?.number : line.externalOrderReference })),
    breakdown,
    total: field('Shipment value', money(totals.total)),
  };
}
