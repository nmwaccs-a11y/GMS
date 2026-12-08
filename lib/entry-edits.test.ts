import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSeedData } from './erp-seed';
import { applyEntryEdit, entryEditor, type EditableCollection } from './entry-edits';
import { applyPurchaseAction } from './procurement';
import { applySale } from './sales';

const actor = { id: 'editor-1', at: '2026-12-06T12:00:00.000Z', role: 'owner_admin' as const };

function change(data: ReturnType<typeof createInitialSeedData>, collection: EditableCollection, id: string, changes: Record<string, string>) {
  const fields = entryEditor(data, collection, id, actor.role);
  assert.ok(fields);
  return applyEntryEdit(data, { collection, id, reason: 'Checked the original record',
    values: { ...Object.fromEntries(Object.entries(fields.values).map(([key, value]) => [key, String(value)])), ...changes } }, actor);
}

test('correcting a customer receipt updates its invoice, balances, journal and audit history once', () => {
  const start = createInitialSeedData();
  const receipt = start.customerReceipts[0];
  const invoice = start.salesInvoices.find(entry => entry.invoiceNumber === receipt.invoiceNumber)!;
  const after = change(start, 'customerReceipts', receipt.id, { amount: String(receipt.amount + 1000), method: 'Cash' });
  assert.equal(after.customerReceipts.length, start.customerReceipts.length);
  assert.equal(after.salesInvoices.find(entry => entry.id === invoice.id)?.paidAmount, invoice.paidAmount + 1000);
  const journal = after.journalEntries.find(entry => entry.sourceRef === receipt.receiptNumber)!;
  assert.equal(journal.lines.find(line => line.accountCode === '1010')?.debit, receipt.amount + 1000);
  assert.equal(journal.lines.find(line => line.accountCode === '1100')?.credit, receipt.amount + 1000);
  assert.equal(after.entryCorrections?.[0].before.amount, receipt.amount);
  assert.equal(after.entryCorrections?.[0].after.amount, receipt.amount + 1000);
  assert.throws(() => change(start, 'customerReceipts', receipt.id, { amount: String(invoice.totalAmount + 1) }), /balance/);
});

test('correcting an eligible receipt replaces the inventory and accounting effects and stops at a linked bill', () => {
  const start = createInitialSeedData();
  const supplierId = start.suppliers[0].id;
  const item = start.items.find(item => item.baseUnit === 'kg' && item.role === 'raw_material')!;
  const delivery = applyPurchaseAction(start, { kind: 'direct_receipt', date: '2026-12-06', supplierId, notes: '',
    labor: 0, additional: 0, lines: [{ itemId: item.id, quantity: 10, rate: 500 }] }, 'delivery');
  const receipt = delivery.data.goodsReceipts[0];
  const result = change(delivery.data, 'goodsReceipts', receipt.id, { receivedQty: '12', landedCost: '100' });
  assert.equal(result.goodsReceipts[0].receivedQty, 12);
  assert.equal(result.items.find(entry => entry.id === item.id)?.onHand, item.onHand + 12);
  assert.equal(result.stockMovements[0].totalValue, 6100);
  assert.equal(result.journalEntries[0].lines[0].debit, 6100);
  assert.equal(result.journalEntries.length, delivery.data.journalEntries.length);
  const billed = applyPurchaseAction(result, { kind: 'invoice', date: '2026-12-06', receiptId: receipt.id, supplierReference: 'Supplier bill' }, 'bill');
  assert.ok(!entryEditor(billed.data, 'goodsReceipts', receipt.id, actor.role)?.fields.some(field => field.key === 'receivedQty'));
});

test('editing a sales order preserves its number and protects quantities already invoiced', () => {
  const start = createInitialSeedData();
  const fields = { date: '2026-12-05', dealerId: 'dlr-lahore', itemId: 'item-fan-56d', unitPrice: 7000, quantity: 5 };
  const created = applySale(start, { ...fields, kind: 'order' }, 'order');
  const shipped = applySale(created.data, { ...fields, kind: 'invoice', orderId: 'order', discount: 0 }, 'invoice');
  assert.throws(() => applySale(shipped.data, { ...fields, kind: 'order', quantity: 4, editOrderId: 'order' }, 'edit'), /linked invoices/);
  const edited = applySale(shipped.data, { ...fields, kind: 'order', quantity: 7, editOrderId: 'order' }, 'edit');
  assert.equal(edited.reference, created.reference);
  assert.equal(edited.data.salesOrders?.length, 1);
  assert.equal(edited.data.salesOrders?.[0].id, 'order');
  assert.deepEqual(edited.data.journalEntries, shipped.data.journalEntries);
});

test('correcting a posted return adjusts stock and credit while preserving its reference', () => {
  const start = createInitialSeedData();
  const invoice = start.salesInvoices.find(row => row.invoiceNumber === 'INV-2026-305')!;
  const posted = applySale(start, { kind: 'return', date: '2026-12-06', invoiceId: invoice.id, lineIndex: 0,
    quantity: 2, reason: 'Incorrect quantity' }, 'return-test');
  const record = posted.data.salesReturns![0];
  const result = change(posted.data, 'salesReturns', record.id, { quantity: '3', reason: 'Counted three fans' });
  const corrected = result.salesReturns![0];
  assert.deepEqual([corrected.id, corrected.number, corrected.quantity], [record.id, record.number, 3]);
  const itemId = invoice.lines[0].itemId;
  assert.equal(result.items.find(item => item.id === itemId)?.onHand, start.items.find(item => item.id === itemId)!.onHand + 3);
  assert.equal(result.journalEntries.find(entry => entry.sourceRef === record.number)?.lines.find(line => line.accountCode === '1100')?.credit, corrected.credit);
  const newerStock = { ...result, stockMovements: [{ ...result.stockMovements[0], id: 'later', sourceRef: 'OTHER' }, ...result.stockMovements] };
  assert.ok(!entryEditor(newerStock, 'salesReturns', record.id, actor.role)?.fields.some(field => field.key === 'quantity'));
});

test('editing a line on a multi-item sales return keeps the other line and adjusts the combined credit', () => {
  const data = createInitialSeedData();
  const items = data.items.filter(row => row.role === 'finished_good').slice(0, 2);
  const posted = applySale(data, { kind: 'return', date: '2026-12-06', lines: items.map(item => ({
    manual: { partyId: data.dealers[0].id, itemId: item.id, reference: 'OLD-RETURN', rate: 80 }, quantity: 1, reason: 'Original',
  })) }, 'multi-edit').data;
  const [first, second] = posted.salesReturns!;
  const corrected = change(posted, 'salesReturns', first.id, { quantity: '3', returnRate: '100', reason: 'Recounted' });
  assert.equal(corrected.salesReturns?.[0].credit, 300);
  assert.deepEqual(corrected.salesReturns?.[1], second);
  assert.equal(corrected.journalEntries[0].lines.find(line => line.accountCode === '1100')?.credit, 380);
  assert.equal(corrected.journalEntries.length, posted.journalEntries.length);
});

test('correcting two supplier invoice lines updates both receipts and replaces the linked postings', () => {
  const start = createInitialSeedData();
  const items = start.items.filter(item => item.role === 'raw_material').slice(0, 2);
  const supplierId = start.suppliers[0].id;
  const posted = applyPurchaseAction(start, { kind: 'direct_invoice', date: '2026-12-06', supplierId,
    supplierReference: 'BILL-1', labor: 0, additional: 0, notes: '',
    lines: items.map(item => ({ itemId: item.id, quantity: 2, rate: 100 })),
  }, 'bill-lines').data;
  const invoice = posted.purchaseInvoices[0];
  const receipts = posted.goodsReceipts.filter(row => invoice.receiptNumbers?.includes(row.grnNumber));
  const editor = entryEditor(posted, 'purchaseInvoices', invoice.id, actor.role)!;
  const edit = { collection: 'purchaseInvoices' as const, id: invoice.id, reason: 'Checked delivery',
    values: Object.fromEntries(Object.entries(editor.values).map(([name, value]) => [name, String(value)])),
    receiptLines: receipts.map(row => ({ receiptId: row.id, quantity: 3, rate: 150, costs: 10 })),
  };
  const revised = applyEntryEdit(posted, edit, actor);
  assert.equal(revised.purchaseInvoices[0].invoiceNumber, invoice.invoiceNumber);
  assert.equal(revised.purchaseInvoices[0].totalAmount, 920);
  assert.equal(revised.suppliers[0].payableBalance, start.suppliers[0].payableBalance + 920);
  assert.equal(revised.journalEntries.length, posted.journalEntries.length);
  assert.equal(revised.journalEntries.find(journal => journal.sourceRef === invoice.invoiceNumber)?.lines[1].credit, 920);
  for (const item of items) assert.equal(revised.items.find(row => row.id === item.id)?.onHand, item.onHand + 3);
  const returnLinked = { ...posted, purchaseReturns: [{ id: 'return-x', number: 'DN-1', date: '2026-12-06',
    quantity: 1, credit: 100, reason: 'Returned', receiptId: receipts[0].id, invoiceId: invoice.id }] };
  assert.throws(() => applyEntryEdit(returnLinked, edit, actor), /postings cannot be corrected/);
});

test('correcting a multi-line purchase return keeps its reference and balances inventory, supplier credit and variance', () => {
  const start = createInitialSeedData();
  const items = start.items.filter(item => item.role === 'raw_material' && item.onHand > 3).slice(0, 2);
  const supplierId = start.suppliers[0].id;
  const posted = applyPurchaseAction(start, { kind: 'return', date: '2026-12-06', lines: items.map(item => ({
    manual: { partyId: supplierId, itemId: item.id, reference: 'OLD-PO-12', rate: 150 }, quantity: 1, reason: 'Original',
  })) }, 'return-multi').data;
  const [line, sibling] = posted.purchaseReturns!;
  const revised = change(posted, 'purchaseReturns', line.id, { quantity: '2', returnRate: '200', reason: 'Corrected count and rate' });
  assert.equal(revised.purchaseReturns?.[0].number, line.number);
  assert.equal(revised.purchaseReturns?.[0].credit, 400);
  assert.deepEqual(revised.purchaseReturns?.[1], sibling);
  assert.equal(revised.suppliers[0].payableBalance, start.suppliers[0].payableBalance - 550);
  const journal = revised.journalEntries.find(entry => entry.sourceRef === line.number)!;
  assert.equal(journal.lines.reduce((sum, entry) => sum + entry.debit - entry.credit, 0), 0);
  assert.equal(revised.items.find(row => row.id === items[1].id)?.onHand, items[1].onHand - 2);
});
