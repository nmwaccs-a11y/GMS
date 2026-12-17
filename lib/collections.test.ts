import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialSeedData } from './erp-seed';
import { collectionStatus, collectionStatusLabel, collectionSummary, collectionsByCustomer, pendingCollections } from './collections';
import { applySale, collectionDays, invoiceBalance } from './sales';

test('a new invoice is due after its customer collection period, or 30 days without one', () => {
  const data = createInitialSeedData();
  const dealer = data.dealers.find(entry => entry.id === 'dlr-lahore')!;
  const withTerms = { ...data, dealers: data.dealers.map(entry => entry.id === dealer.id ? { ...entry, paymentTermsDays: 45 } : entry) };
  const line = { dealerId: dealer.id, itemId: 'item-fan-56d', quantity: 2, unitPrice: 7450, discount: 0 };
  assert.equal(applySale(withTerms, { kind: 'invoice', date: '2026-12-06', ...line }, 'a').data.salesInvoices[0].dueDate, '2027-01-20');
  const cash = { ...data, dealers: data.dealers.map(entry => entry.id === dealer.id ? { ...entry, paymentTermsDays: 0 } : entry) };
  assert.equal(applySale(cash, { kind: 'invoice', date: '2026-12-06', ...line }, 'b').data.salesInvoices[0].dueDate, '2026-12-06');
  assert.equal(collectionDays({}), 30);
  assert.equal(collectionDays({ paymentTermsDays: 7 }), 7);
});

test('statuses read from the due date', () => {
  assert.equal(collectionStatus('2026-12-01', '2026-12-10'), 'overdue');
  assert.equal(collectionStatus('2026-12-10', '2026-12-10'), 'due_today');
  assert.equal(collectionStatus('2026-12-17', '2026-12-10'), 'due_soon');
  assert.equal(collectionStatus('2026-12-18', '2026-12-10'), 'upcoming');
  assert.equal(collectionStatusLabel({ status: 'overdue', daysPastDue: 1 }), '1 day overdue');
  assert.equal(collectionStatusLabel({ status: 'due_soon', daysPastDue: -3 }), 'Due in 3 days');
});

test('collections list every unpaid posted invoice once, by customer, and drop it when paid', () => {
  const data = createInitialSeedData();
  const today = '2026-12-20';
  const rows = pendingCollections(data, today);
  const open = data.salesInvoices.filter(invoice => invoice.status === 'posted' && !invoice.voidedDate && invoiceBalance(data, invoice) > 0);
  assert.deepEqual(rows.filter(row => row.kind === 'invoice').map(row => row.id).sort(), open.map(invoice => invoice.id).sort());
  for (const row of rows) assert.equal(Math.round((row.total - row.collected - row.balance) * 100), 0);
  assert.deepEqual(rows.map(row => row.dueDate), [...rows.map(row => row.dueDate)].sort());
  const summary = collectionSummary(rows);
  assert.equal(Math.round(summary.total * 100), Math.round((summary.overdue + summary.dueSoon + summary.upcoming) * 100));
  const groups = collectionsByCustomer(rows);
  assert.equal(groups.reduce((sum, group) => sum + group.rows.length, 0), rows.length);
  assert.ok(groups.every((group, index) => !index || groups[index - 1].overdue >= group.overdue));

  const paid = open[0];
  const settled = { ...data, salesInvoices: data.salesInvoices.map(invoice => invoice.id === paid.id ? { ...invoice, paidAmount: invoice.totalAmount } : invoice) };
  assert.ok(!pendingCollections(settled, today).some(row => row.id === paid.id));
});
