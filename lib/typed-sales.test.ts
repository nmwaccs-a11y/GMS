import assert from 'node:assert/strict';
import test from 'node:test';
import { assertBooksIntegrity } from './books-integrity';
import { createBlankLedger, type ErpSeedData } from './erp-seed';
import type { SalesOrderLine } from './erp-types';
import { buildCatalogItem } from './item-master';
import { postedProfitAndLoss } from './posted-reports';
import type { PurchaseDocument } from './print-purchase';
import { reversePosting } from './posting-reversals';
import { salesInvoiceDocument, salesOrderDocument, salesReturnDocument } from './print-sales';
import { REPORTS, reportById, runReport } from './reports';
import { applySale, billShortLinesWithoutStock, customerDispatches, invoiceBalance, orderInvoiced, salesOrderLines, type SaleAction } from './sales';
import { applyStockAdjustment } from './stock-adjustments';

const today = '2026-12-19';
const date = '2026-12-10';
const actor = { at: date + 'T09:00:00Z', role: 'owner_admin' as const };
const fan = (data: ErpSeedData) => data.items.find(row => row.id === 'fan')!;
const typed = { itemId: '', description: '  Pedestal  Fan ', specification: '24 inch, copper', unit: 'pcs', quantity: 2, unitPrice: 9000 };

function ledger(stock = 5) {
  let data: ErpSeedData = createBlankLedger();
  data = { ...data, items: [buildCatalogItem([], { name: 'Ceiling fan', baseUnit: 'pcs', status: 'active', reorderLevel: 0, profile: { kind: 'fan', subtype: 'finished_fan',
    location: 'FG', tracking: 'none', fanFamily: 'ceiling', specs: { model: 'D56', size: '56 in', finish: 'White', power: 'AC', technology: 'AC induction' } } }, 'fan')],
    dealers: [{ id: 'dlr', code: 'CUS-1', name: 'Indus Fans', city: 'Multan', phone: '', status: 'active', territory: '', creditLimit: 1e9,
      paymentTermsDays: 30, customerType: 'dealer', outstandingBalance: 0, overdueAmount: 0 }] } as ErpSeedData;
  return stock ? applyStockAdjustment(data, { itemId: 'fan', direction: 'in', quantity: stock, openingRate: 6000, opening: true, reason: 'Opening', date: '2026-12-01' }, today, 'open').next : data;
}
const bill = (data: ErpSeedData, lines: Extract<SaleAction, { kind: 'invoice'; lines: unknown }>['lines'], id: string, more = {}) =>
  applySale(data, { kind: 'invoice', date, dealerId: 'dlr', lines, discount: 0, ...more }, id, actor).data;
const ship = (data: ErpSeedData): ErpSeedData => ({ ...data, dispatches: data.dispatches.map(row => ({ ...row, status: 'dispatched', dispatchedDate: date })) });
const printedLines = (document: PurchaseDocument) => 'lines' in document ? document.lines : [];
const report = (data: ErpSeedData, id: string) => runReport(reportById(id)!, { data, start: '2026-12-01', end: today, today })!;

test('a product that is not in the items list can be billed and printed with nothing in stock', () => {
  const before = ledger(0);
  const data = bill({ ...before, items: [] }, [typed], 'a', { taxRate: 18 });
  const invoice = data.salesInvoices[0];
  assert.equal(invoice.status, 'posted');
  assert.deepEqual([invoice.lines[0].description, invoice.lines[0].unit, invoice.totalCogs, invoice.stockIssueRef], ['Pedestal Fan', 'pcs', 0, '']);
  assert.equal(data.stockMovements.length, 0);
  assert.equal(invoiceBalance(data, invoice), 21240);
  assert.equal(data.dealers[0].outstandingBalance, 21240);
  const printed = printedLines(salesInvoiceDocument(data, invoice))[0];
  assert.deepEqual([printed.material, printed.sku, printed.quantity], ['Pedestal Fan', '24 inch, copper', '2 pcs']);
  assertBooksIntegrity(data, 'typed', today);
});

test('stocked, short and typed lines on one invoice take only the stock that is there', () => {
  const lines = billShortLinesWithoutStock<SalesOrderLine>(ledger(), [
    { itemId: 'fan', quantity: 4, unitPrice: 8000, externalOrderReference: 'A' }, { itemId: 'fan', quantity: 3, unitPrice: 8000, externalOrderReference: 'B' },
    { itemId: 'fan', quantity: 1, unitPrice: 8000, externalOrderReference: 'C' }, typed]);
  assert.deepEqual(lines.map(line => Boolean(line.noStock)), [false, true, false, true]);
  const data = bill(ledger(), lines, 'mix');
  assert.equal(fan(data).onHand, 0);
  assert.equal(data.salesInvoices[0].totalCogs, 30000);
  assert.equal(data.stockMovements.filter(move => move.sourceType === 'sales_invoice').length, 2);
  assertBooksIntegrity(data, 'mixed', today);
  const pnl = postedProfitAndLoss(data, '2026-12-01', today);
  assert.deepEqual([pnl.netSales, pnl.totalCogs], [82000, 30000]);
  for (const id of ['sales_by_item', 'sales_by_category']) assert.equal(report(data, id).totals!.net, 82000, id);
  const margin = report(data, 'sales_margin');
  assert.deepEqual([margin.totals!.sales, margin.totals!.cost], [82000, 30000]);
  assert.ok(margin.rows.some(row => row.values.item === 'Pedestal Fan'));
  assert.match(margin.note!, /without stock/);
  for (const entry of REPORTS.filter(entry => entry.build)) assert.ok(runReport(entry, { data, start: '2026-12-01', end: today, today }), entry.id);
  // Without the no-stock mark the stock check still holds.
  assert.throws(() => bill(ledger(), [{ itemId: 'fan', quantity: 6, unitPrice: 8000 }], 'over'), /only 5 units/);
});

test('a return of a line billed without stock credits the customer and leaves stock alone', () => {
  const sold = ship(bill(ledger(1), [{ itemId: 'fan', quantity: 3, unitPrice: 8000, noStock: true }, typed], 'r', { discount: 420, taxRate: 10 }));
  const back = { kind: 'return' as const, date, lines: [{ invoiceId: 'r', lineIndex: 0, quantity: 3, reason: 'Unsold' }, { invoiceId: 'r', lineIndex: 1, quantity: 2, reason: 'Unsold' }] };
  assert.throws(() => applySale(sold, { ...back, lines: [{ ...back.lines[1], condition: 'quarantine' }] }, 'held', actor), /without stock/);
  assert.throws(() => applySale(sold, { ...back, lines: [{ ...back.lines[1], quantity: 3 }] }, 'more', actor), /eligible/);
  const { data, reference } = applySale(sold, back, 'ret', actor);
  assert.equal(data.stockMovements.length, sold.stockMovements.length);
  assert.equal(fan(data).onHand, 1);
  assert.equal(invoiceBalance(data, data.salesInvoices[0]), 0);
  assert.equal(data.dealers[0].outstandingBalance, 0);
  assertBooksIntegrity(data, 'returned', today);
  assert.deepEqual(customerDispatches(data, date, date).map(row => [row.sent, row.returned]), [[5, 5]]);
  const rows = data.salesReturns!.map(entry => ({ entry, invoice: data.salesInvoices[0] }));
  assert.deepEqual(printedLines(salesReturnDocument(data, rows)).map(line => line.material).sort(), ['Ceiling fan', 'Pedestal Fan']);
  assert.equal(report(data, 'sales_returns').rows.every(row => row.values.condition === 'Credit only'), true);
  const undone = reversePosting(data, { kind: 'sales_return', reference, date, reason: 'Entered twice' }, 'undo', 'owner_admin').data;
  assert.equal(undone.dealers[0].outstandingBalance, sold.dealers[0].outstandingBalance);
  assertBooksIntegrity(undone, 'return reversed', today);
});

test('an unshipped invoice with typed lines can be corrected and cancelled', () => {
  const posted = bill(ledger(), [{ itemId: 'fan', quantity: 2, unitPrice: 8000 }, typed], 'v');
  const details = { notes: '', vehicleNumber: '', driverName: '' };
  const cheaper = applySale(posted, { kind: 'correct_invoice_details', date, invoiceId: 'v', details, reason: 'Agreed rate',
    lines: [{ quantity: 2, unitPrice: 8000 }, { quantity: 2, unitPrice: 8500 }] }, 'fix', actor).data;
  assert.equal(cheaper.dealers[0].outstandingBalance, 33000);
  assertBooksIntegrity(cheaper, 'corrected', today);
  const cancelled = applySale(cheaper, { kind: 'void_invoice', date, invoiceId: 'v', reason: 'Wrong customer' }, 'void', actor).data;
  assert.equal(fan(cancelled).onHand, 5);
  assert.equal(cancelled.dealers[0].outstandingBalance, 0);
  assertBooksIntegrity(cancelled, 'cancelled', today);
  const totals = report(cancelled, 'sales_margin').totals!;
  assert.deepEqual([totals.sales, totals.cost, totals.qty], [0, 0, 0]);
});

test('a typed product sits beside a sales order without using it up, and drafts keep it', () => {
  const ordered = applySale(ledger(), { kind: 'order', date, dealerId: 'dlr', lines: [{ itemId: 'fan', quantity: 2, unitPrice: 8000 }] }, 'so').data;
  const lines = [{ itemId: 'fan', quantity: 2, unitPrice: 8000, orderId: 'so' }, typed, { ...typed, specification: '18 inch' }];
  const draft = bill(ordered, lines, 'd', { orderId: 'so', draft: true });
  assert.equal(draft.salesInvoices[0].lines[1].description, 'Pedestal Fan');
  assert.equal(draft.salesInvoices[0].lines[1].noStock, undefined);
  const data = bill(draft, lines, 'd2', { orderId: 'so', draftId: 'd' });
  assert.deepEqual(data.salesInvoices[0].lines.map(line => line.orderId), ['so', undefined, undefined]);
  assertBooksIntegrity(data, 'order and typed', today);
  assert.doesNotThrow(() => applySale(data, { kind: 'order', date, dealerId: 'dlr', editOrderId: 'so', lines: [{ itemId: 'fan', quantity: 3, unitPrice: 8000 }] }, 'so-edit'));
  assert.throws(() => bill(ledger(), [typed, { ...typed, description: 'pedestal fan' }], 'twice'), /once/);
  assert.throws(() => bill(ledger(), [{ ...typed, description: ' ' }], 'blank'), /Choose/);
});

test('a typed product on a sales order is invoiced against that order until nothing is left', () => {
  const small = { ...typed, specification: '18 inch', quantity: 1, unitPrice: 7000 };
  const order = (data: ErpSeedData, lines: SalesOrderLine[], id: string, more = {}) => applySale(data, { kind: 'order', date, dealerId: 'dlr', lines, ...more }, id).data;
  const start = order(ledger(), [{ ...typed, quantity: 5 }, small, { itemId: 'fan', specification: 'With remote', quantity: 2, unitPrice: 8000 }], 'so');
  const saved = salesOrderLines(start.salesOrders![0]);
  assert.deepEqual([saved[0].description, saved[0].unit, saved[2].specification], ['Pedestal Fan', 'pcs', 'With remote']);
  assert.equal(start.journalEntries.length, ledger().journalEntries.length);
  const printed = printedLines(salesOrderDocument(start, start.salesOrders![0]));
  assert.deepEqual([printed[0].material, printed[0].sku, printed[0].quantity], ['Pedestal Fan', '24 inch, copper', '5 pcs']);

  const onOrder = { ...typed, orderId: 'so', quantity: 3 };
  const first = bill(start, [onOrder, { ...typed, description: 'Extra fan' }], 'i1', { orderId: 'so' });
  const left = (data: ErpSeedData) => salesOrderLines(data.salesOrders![0]).map(line => line.quantity - orderInvoiced(data, data.salesOrders![0], line));
  assert.deepEqual(left(first), [2, 1, 2]);
  assert.equal(orderInvoiced(first, first.salesOrders![0]), 3, 'the extra product does not use up the order');
  assertBooksIntegrity(first, 'part invoiced', today);
  assert.deepEqual(report(first, 'open_sales_orders').rows.map(row => [row.values.item, row.values.pending]).sort(), [['Ceiling fan', 2], ['Pedestal Fan', 1], ['Pedestal Fan', 2]]);

  assert.throws(() => bill(first, [onOrder], 'over', { orderId: 'so' }), /still to invoice for Pedestal Fan/);
  assert.throws(() => bill(first, [{ ...onOrder, quantity: 1, unitPrice: 1 }], 'price', { orderId: 'so' }), /still to invoice/);
  assert.throws(() => bill(first, [{ ...onOrder, quantity: 1, specification: 'Other' }], 'spec', { orderId: 'so' }), /still to invoice/);
  // What has been invoiced stays on the order; the rest can change.
  assert.throws(() => order(first, [small], 'cut', { editOrderId: 'so' }), /already used/);
  assert.throws(() => order(first, [{ ...typed, quantity: 2 }], 'low', { editOrderId: 'so' }), /already used/);
  assert.deepEqual(left(order(first, [{ ...typed, quantity: 4 }], 'edit', { editOrderId: 'so' })), [1]);

  const done = bill(first, [{ ...onOrder, quantity: 2 }, { ...small, orderId: 'so' }, { itemId: 'fan', quantity: 2, unitPrice: 8000 }], 'i2', { orderId: 'so' });
  assert.deepEqual(left(done), [0, 0, 0]);
  assert.equal(fan(done).onHand, 3);
  assertBooksIntegrity(done, 'fully invoiced', today);
  const cancelled = applySale(done, { kind: 'void_invoice', date, invoiceId: 'i2', reason: 'Wrong order' }, 'void', actor).data;
  assert.deepEqual(left(cancelled), [2, 1, 2]);
  assertBooksIntegrity(cancelled, 'second cancelled', today);

  assert.throws(() => order(ledger(), [typed, { ...typed, description: 'PEDESTAL fan' }], 'twice'), /once/);
  assert.throws(() => order(ledger(), [{ ...typed, description: '' }], 'blank'), /type its name/);
});
