import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSeedData } from './erp-seed';
import { computeProfitAndLoss } from './erp-engine';
import { applySale, customerDispatches, invoiceBalance, orderInvoiced, returnAmounts } from './sales';

test('one invoice fulfils multiple sales orders and issues the combined stock for a repeated fan model', () => {
  const seed = createInitialSeedData();
  const date = '2026-12-03';
  const itemId = 'item-fan-56d';
  const unitPrice = 7450;
  const dealerId = 'dlr-lahore';
  const first = { id: 'so-a', number: 'SO-A', dealerId, date, itemId, quantity: 10, unitPrice };
  const second = { ...first, id: 'so-b', number: 'SO-B' };
  const initial = { ...seed, salesOrders: [first, second] };
  const lines = [{ itemId, orderId: first.id, quantity: 4, unitPrice },
    { itemId, orderId: second.id, quantity: 6, unitPrice }, { itemId, externalOrderReference: 'OLD-SO', quantity: 3, unitPrice }];
  const { data } = applySale(initial, { kind: 'invoice', date, dealerId, lines, discount: 0 }, 'multi');
  assert.equal(orderInvoiced(data, first), 4);
  assert.equal(orderInvoiced(data, second), 6);
  assert.equal(data.items.find(item => item.id === itemId)?.onHand, 129);
  assert.equal(new Set(data.stockMovements.slice(0, 3).map(move => move.id)).size, 3);
  assert.equal(data.salesInvoices[0].lines[2].externalOrderReference, 'OLD-SO');
  const short = { ...initial, items: initial.items.map(item => item.id === itemId ? { ...item, onHand: 12 } : item) };
  assert.throws(() => applySale(short, { kind: 'invoice', date, dealerId, lines, discount: 0 }, 'short'), /fans in stock/);
});

test('a multi-item sales return posts one balanced credit note or leaves all lines unposted', () => {
  const initial = createInitialSeedData();
  const invoice = initial.salesInvoices.find(entry => entry.invoiceNumber === 'INV-2026-306')!;
  const date = '2026-12-05';
  const lines = [
    { invoiceId: invoice.id, lineIndex: 0, quantity: 2, reason: 'Dealer overstock' },
    { invoiceId: invoice.id, lineIndex: 1, quantity: 1, reason: 'Duplicate delivery' },
  ];
  assert.throws(() => applySale(initial, { kind: 'return', date, lines: [lines[0], { ...lines[1], quantity: 999 }] }, 'invalid'), /eligible/);
  assert.equal(initial.salesReturns?.length ?? 0, 0);
  const { data, reference } = applySale(initial, { kind: 'return', date, lines }, 'credit');
  assert.equal(data.salesReturns?.filter(entry => entry.number === reference).length, 2);
  assert.equal(data.stockMovements.filter(move => move.sourceRef === reference && move.direction === 'in').length, 2);
  assert.equal(Math.round((invoiceBalance(initial, invoice) - invoiceBalance(data, invoice)) * 100), 2_118_635);
  const journals = data.journalEntries.filter(entry => entry.sourceRef === reference);
  assert.equal(journals.length, 1);
  const totals = journals[0].lines.reduce(([debit, credit], line) => [debit + line.debit, credit + line.credit], [0, 0]);
  assert.equal(Math.round(totals[0] * 100), Math.round(totals[1] * 100));
});

test('sales orders leave stock untouched and invoices and returns post balanced linked transactions', () => {
  const initial = createInitialSeedData();
  const date = '2026-12-03';
  const line = { dealerId: 'dlr-lahore', itemId: 'item-fan-56d', quantity: 10, unitPrice: 7450 };
  const item = initial.items.find(entry => entry.id === line.itemId)!;
  const order = applySale(initial, { kind: 'order', date, ...line }, 'order').data;
  assert.equal(order.items, initial.items);
  assert.equal(order.journalEntries, initial.journalEntries);
  const posted = applySale(order, { kind: 'invoice', date, ...line, quantity: 6, orderId: 'order', discount: 600 }, 'invoice').data;
  assert.equal(orderInvoiced(posted, posted.salesOrders![0]), 6);
  assert.equal(posted.items.find(entry => entry.id === item.id)!.onHand, item.onHand - 6);
  assert.equal(posted.dispatches[0].status, 'ready_to_ship');
  assert.deepEqual(customerDispatches(posted, date, date), []);
  assert.throws(() => applySale(posted, { kind: 'invoice', date, ...line, quantity: 5, orderId: 'order', discount: 0 }, 'over-invoice'));
  const action = { kind: 'return' as const, date, invoiceId: 'invoice', lineIndex: 0, quantity: 2, reason: 'Unopened cartons' };
  assert.throws(() => applySale(posted, action, 'not-dispatched'));
  posted.dispatches[0] = { ...posted.dispatches[0], status: 'dispatched', dispatchedDate: date };
  const returned = applySale(posted, action, 'return').data;
  assert.equal(returned.items.find(entry => entry.id === item.id)!.onHand, item.onHand - 4);
  assert.equal(invoiceBalance(returned, returned.salesInvoices[0]), 29400);
  assert.equal(returned.stockMovements[0].sourceType, 'sales_return');
  assert.equal(orderInvoiced(returned, returned.salesOrders![0]), 6);
  assert.throws(() => applySale(returned, { ...action, quantity: 5 }, 'over-return'));
  for (const journal of [posted.journalEntries[0], returned.journalEntries[0]]) {
    assert.equal(journal.lines.reduce((sum, line) => sum + line.debit, 0), journal.lines.reduce((sum, line) => sum + line.credit, 0));
  }
  assert.deepEqual(customerDispatches(returned, date, date), [{ customerId: line.dealerId, sent: 6, returned: 2, invoices: 1, lastDispatch: date }]);
  const pnl = computeProfitAndLoss({ invoices: [returned.salesInvoices[0]], salesReturns: returned.salesReturns, runs: [], expenses: [] });
  assert.equal(pnl.netSales, 29400);
  assert.equal(pnl.totalCogs, Math.round(4 * item.weightedAvgCost));
});

test('return credits across every line allocate the full discounted invoice total', () => {
  const data = createInitialSeedData();
  const invoice = data.salesInvoices.find(entry => entry.invoiceNumber === 'INV-2026-306')!;
  const credits = invoice.lines.reduce((sum, line, index) => sum + returnAmounts(data, invoice, index, line.qty).credit, 0);
  assert.equal(credits, invoice.totalAmount);
});

test('posting a multi-model draft checks each order line and issues stock exactly once', () => {
  const data = createInitialSeedData();
  const date = '2026-12-04';
  const dealerId = 'dlr-lahore';
  const lines = [{ itemId: 'item-fan-56d', quantity: 5, unitPrice: 7450 }, { itemId: 'item-fan-56e', quantity: 3, unitPrice: 6650 }];
  const order = applySale(data, { kind: 'order', date, dealerId, lines }, 'order-multi').data;
  const input = { kind: 'invoice' as const, date, dealerId, orderId: 'order-multi', lines, discount: 100, driverName: 'Driver' };
  const saved = applySale(order, { ...input, draft: true }, 'draft-multi');
  assert.equal(saved.data.items, order.items);
  assert.equal(saved.data.stockMovements, order.stockMovements);
  assert.equal(saved.data.journalEntries, order.journalEntries);
  assert.equal(saved.data.dispatches, order.dispatches);
  assert.equal(orderInvoiced(saved.data, order.salesOrders![0]), 0);
  assert.throws(() => applySale(saved.data, { ...input, lines: [{ ...lines[1], quantity: 4 }], draftId: 'draft-multi' }, 'over-line'));
  const posted = applySale(saved.data, { ...input, draftId: 'draft-multi' }, 'post-multi');
  assert.equal(posted.reference, saved.reference);
  assert.equal(posted.data.dispatches[0].driverName, 'Driver');
  assert.equal(posted.data.salesInvoices[0].lines.length, 2);
  assert.equal(posted.data.salesInvoices.length, saved.data.salesInvoices.length);
  assert.equal(posted.data.stockMovements.filter(movement => movement.sourceRef === posted.reference).length, 2);
  assert.throws(() => applySale(posted.data, { ...input, draftId: 'draft-multi' }, 'retry-post'));
});

test('correcting posted invoice details audits the delivery edit without changing postings', () => {
  const data = createInitialSeedData();
  const invoice = data.salesInvoices.find(entry => entry.invoiceNumber === 'INV-2026-305')!;
  const actor = { at: '2026-12-04T07:00:00Z', role: 'owner_admin' as const };
  const action = { kind: 'correct_invoice_details' as const, date: '2026-12-04', invoiceId: invoice.id,
    reason: 'Corrected vehicle registration', details: { vehicleNumber: 'GJT-4822', driverName: 'New driver', notes: 'Use side entrance' } };
  const { data: corrected } = applySale(data, action, 'correction-1', actor);
  const updated = corrected.salesInvoices.find(entry => entry.id === invoice.id)!;
  const dispatch = corrected.dispatches.find(entry => entry.invoiceNumber === invoice.invoiceNumber)!;
  assert.equal(updated.totalAmount, invoice.totalAmount);
  assert.equal(updated.lines, invoice.lines);
  assert.equal(updated.detailCorrections?.[0].before.vehicleNumber, 'GJT-4821 (Shehzore)');
  assert.equal(updated.detailCorrections?.[0].after.vehicleNumber, 'GJT-4822');
  assert.equal(updated.detailCorrections?.[0].role, 'owner_admin');
  assert.equal(dispatch.vehicleNumber, 'GJT-4822');
  assert.equal(dispatch.status, 'dispatched');
  assert.equal(corrected.items, data.items);
  assert.equal(corrected.stockMovements, data.stockMovements);
  assert.equal(corrected.dealers, data.dealers);
  assert.equal(corrected.journalEntries, data.journalEntries);
  assert.throws(() => applySale(corrected, action, 'correction-2', actor), /Change at least one/);
});

test('deleting an invoice draft preserves posted records and does not reuse its number', () => {
  const initial = createInitialSeedData();
  const date = '2026-12-05';
  const action = { kind: 'invoice' as const, draft: true, date, dealerId: 'dlr-lahore', itemId: 'item-fan-56d',
    quantity: 2, unitPrice: 7450, discount: 0 };
  const draft = applySale(initial, action, 'draft-to-delete');
  const deleted = applySale(draft.data, { kind: 'delete_invoice_draft', date, invoiceId: 'draft-to-delete' }, 'delete');
  assert.deepEqual(deleted.data.salesInvoices, initial.salesInvoices);
  assert.equal(deleted.data.stockMovements, initial.stockMovements);
  assert.equal(deleted.data.journalEntries, initial.journalEntries);
  assert.notEqual(applySale(deleted.data, action, 'next-draft').reference, draft.reference);
  assert.throws(() => applySale(deleted.data, { kind: 'delete_invoice_draft', date, invoiceId: initial.salesInvoices[0].id }, 'reject'), /Only draft/);
});

test('posted invoice lines can correct quantity before dispatch and update inventory and the journal once', () => {
  const data = createInitialSeedData();
  const dealerId = data.dealers[0].id;
  const item = data.items.find(row => row.role === 'finished_good' && row.onHand > 3)!;
  const date = '2026-12-06';
  const posted = applySale(data, { kind: 'invoice', date, dealerId, itemId: item.id, quantity: 2, unitPrice: 500, discount: 0 }, 'invoice-line').data;
  const invoice = posted.salesInvoices[0];
  const action = { kind: 'correct_invoice_details' as const, date, invoiceId: invoice.id, reason: 'Counted stock',
    details: { notes: '', vehicleNumber: '', driverName: '' }, lines: [{ quantity: 3, unitPrice: 700 }] };
  const actor = { at: date, role: 'owner_admin' as const };
  const corrected = applySale(posted, action, 'correction', actor).data;
  assert.equal(corrected.salesInvoices[0].invoiceNumber, invoice.invoiceNumber);
  assert.equal(corrected.salesInvoices[0].totalAmount, 2100);
  assert.equal(corrected.items.find(row => row.id === item.id)?.onHand, item.onHand - 3);
  assert.equal(corrected.stockMovements[0].quantity, 3);
  assert.equal(corrected.dispatches[0].cartons, 3);
  assert.equal(corrected.journalEntries[0].lines.find(line => line.accountCode === '5010')?.debit, item.weightedAvgCost * 3);
  assert.equal(corrected.journalEntries.length, posted.journalEntries.length);
  const shipped = { ...posted, dispatches: posted.dispatches.map(row => row.invoiceNumber === invoice.invoiceNumber
    ? { ...row, status: 'delivered' as const } : row) };
  assert.throws(() => applySale(shipped, action, 'correction', actor), /locked by dispatch/);
});
