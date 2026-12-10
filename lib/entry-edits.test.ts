import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSeedData } from './erp-seed';
import { applyEntryEdit, entryEditor, type EditableCollection } from './entry-edits';
import { applyPurchaseAction } from './procurement';
import { applySale } from './sales';
import { reversePosting } from './posting-reversals';

const actor = { id: 'editor-1', at: '2026-12-06T12:00:00.000Z', role: 'owner_admin' as const };

function change(data: ReturnType<typeof createInitialSeedData>, collection: EditableCollection, id: string, changes: Record<string, string>) {
  const fields = entryEditor(data, collection, id, actor.role);
  assert.ok(fields);
  return applyEntryEdit(data, { collection, id, reason: 'Checked the original record',
    values: { ...Object.fromEntries(Object.entries(fields.values).map(([key, value]) => [key, String(value)])), ...changes } }, actor);
}

test('customer receipt metadata can be corrected while amount and journal are protected', () => {
  const start = createInitialSeedData();
  const receipt = start.customerReceipts[0];
  assert.throws(() => change(start, 'customerReceipts', receipt.id, { amount: String(receipt.amount + 1000) }), /linked reversal/);
  const after = change(start, 'customerReceipts', receipt.id, { reference: 'Bank-001' });
  assert.equal(after.customerReceipts[0].amount, receipt.amount);
  assert.equal(after.entryCorrections?.[0].after.reference, 'Bank-001');
  assert.deepEqual(after.journalEntries, start.journalEntries);
});

test('a receipt with incorrect quantity can reverse and repost before billing', () => {
  const start = createInitialSeedData();
  const supplierId = start.suppliers[0].id;
  const item = start.items.find(item => item.baseUnit === 'kg' && item.role === 'raw_material')!;
  const action = { kind: 'direct_receipt' as const, date: '2026-12-06', supplierId, notes: '',
    labor: 0, additional: 0, lines: [{ itemId: item.id, quantity: 10, rate: 500 }] };
  const delivery = applyPurchaseAction(start, action, 'delivery');
  const receipt = delivery.data.goodsReceipts[0];
  assert.throws(() => change(delivery.data, 'goodsReceipts', receipt.id, { receivedQty: '12' }), /linked reversal/);
  const reversed = reversePosting(delivery.data, { kind: 'goods_receipt', reference: receipt.grnNumber, date: action.date,
    reason: 'Reweighed delivery' }, 'receipt-reversal', actor.role).data;
  assert.equal(reversed.goodsReceipts[0].receivedQty, 10);
  assert.ok(reversed.goodsReceipts[0].reversedDate);
  assert.equal(reversed.items.find(entry => entry.id === item.id)?.onHand, item.onHand);
  const replacement = applyPurchaseAction(reversed, { ...action, additional: 100, lines: [{ ...action.lines[0], quantity: 12 }] }, 'replacement').data;
  assert.equal(replacement.stockMovements[0].totalValue, 6100);
  assert.equal(replacement.items.find(entry => entry.id === item.id)?.onHand, item.onHand + 12);
  const billed = applyPurchaseAction(replacement, { kind: 'invoice', date: action.date, receiptId: replacement.goodsReceipts[0].id, supplierReference: 'Supplier bill' }, 'bill');
  assert.equal(billed.data.purchaseInvoices[0].totalAmount, 6100);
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

test('sales return reversal preserves the original note and opens quantity for a replacement', () => {
  const start = createInitialSeedData();
  const invoice = start.salesInvoices.find(row => row.invoiceNumber === 'INV-2026-305')!;
  const action = { kind: 'return' as const, date: '2026-12-06', invoiceId: invoice.id, lineIndex: 0, quantity: 2, reason: 'Incorrect quantity' };
  const posted = applySale(start, action, 'return-test').data;
  const record = posted.salesReturns![0];
  assert.throws(() => change(posted, 'salesReturns', record.id, { quantity: '3' }), /linked reversal/);
  const reversed = reversePosting(posted, { kind: 'sales_return', reference: record.number, date: action.date,
    reason: 'Counted three fans' }, 'return-reversal', actor.role).data;
  assert.equal(reversed.salesReturns![0].quantity, 2);
  assert.ok(reversed.salesReturns![0].reversal);
  const replacement = applySale(reversed, { ...action, quantity: 3 }, 'return-replacement').data;
  const itemId = invoice.lines[0].itemId;
  assert.equal(replacement.items.find(item => item.id === itemId)?.onHand, start.items.find(item => item.id === itemId)!.onHand + 3);
  assert.throws(() => reversePosting(replacement, { kind: 'sales_return', reference: record.number, date: action.date,
    reason: 'Repeat' }, 'repeat', actor.role), /only once/);
});

test('multi-item sales return notes keep their original credits when a reason is updated', () => {
  const data = createInitialSeedData();
  const items = data.items.filter(row => row.role === 'finished_good').slice(0, 2);
  const posted = applySale(data, { kind: 'return', date: '2026-12-06', lines: items.map(item => ({
    manual: { partyId: data.dealers[0].id, itemId: item.id, reference: 'OLD-RETURN', rate: 80 }, quantity: 1, reason: 'Original',
  })) }, 'multi-edit').data;
  const [first, second] = posted.salesReturns!;
  const corrected = change(posted, 'salesReturns', first.id, { reason: 'Recounted' });
  assert.equal(corrected.salesReturns?.[0].credit, 80);
  assert.deepEqual(corrected.salesReturns?.[1], second);
  assert.deepEqual(corrected.journalEntries, posted.journalEntries);
});

test('correcting two supplier invoice rates appends adjustments and preserves original receipts', () => {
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
    receiptLines: receipts.map(row => ({ receiptId: row.id, quantity: row.receivedQty, rate: 150, costs: 10 })),
  };
  const revised = applyEntryEdit(posted, edit, actor);
  assert.equal(revised.purchaseInvoices[0].invoiceNumber, invoice.invoiceNumber);
  assert.equal(revised.purchaseInvoices[0].totalAmount, 400);
  assert.equal(revised.suppliers[0].payableBalance, start.suppliers[0].payableBalance + 620);
  assert.equal(revised.journalEntries.length, posted.journalEntries.length + 2);
  assert.equal(revised.journalEntries.find(journal => journal.sourceRef === invoice.invoiceNumber)?.lines[1].credit, 400);
  for (const item of items) assert.equal(revised.items.find(row => row.id === item.id)?.onHand, item.onHand + 2);
  const returnLinked = { ...posted, purchaseReturns: [{ id: 'return-x', number: 'DN-1', date: '2026-12-06',
    quantity: 1, credit: 100, reason: 'Returned', receiptId: receipts[0].id, invoiceId: invoice.id }] };
  assert.throws(() => applyEntryEdit(returnLinked, edit, actor), /cannot be revalued/);
});

test('reversing a multi-line purchase return restores its stock and supplier balance', () => {
  const start = createInitialSeedData();
  const items = start.items.filter(item => item.role === 'raw_material' && item.onHand > 3).slice(0, 2);
  const supplierId = start.suppliers[0].id;
  const posted = applyPurchaseAction(start, { kind: 'return', date: '2026-12-06', lines: items.map(item => ({
    manual: { partyId: supplierId, itemId: item.id, reference: 'OLD-PO-12', rate: 150 }, quantity: 1, reason: 'Original',
  })) }, 'return-multi').data;
  const [line] = posted.purchaseReturns!;
  const reversed = reversePosting(posted, { kind: 'purchase_return', reference: line.number, date: '2026-12-07', reason: 'Wrong return' }, 'return-reversal', actor.role).data;
  assert.equal(reversed.purchaseReturns?.[0].credit, 150);
  assert.equal(reversed.suppliers[0].payableBalance, start.suppliers[0].payableBalance);
  assert.equal(reversed.items.find(row => row.id === items[1].id)?.onHand, items[1].onHand);
  assert.equal(reversed.journalEntries[0].lines.reduce((sum, entry) => sum + entry.debit - entry.credit, 0), 0);
});
