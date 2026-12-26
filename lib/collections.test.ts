import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialSeedData } from './erp-seed';
import { collectionReminder, collectionStatus, collectionStatusLabel, collectionSummary, collectionsByCustomer, pendingCollections, whatsappLink, whatsappNumber } from './collections';
import { reminderInvoiceDocument, paymentReminderDocument } from './print-reminder';
import { salesInvoiceDocument } from './print-sales';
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

test('WhatsApp numbers and reminder messages', () => {
  assert.equal(whatsappNumber('0300-1234567'), '923001234567');
  assert.equal(whatsappNumber('+92 300 1234567'), '923001234567');
  assert.equal(whatsappNumber('0092 300 1234567'), '923001234567');
  assert.equal(whatsappNumber('300 1234567'), '923001234567');
  assert.equal(whatsappNumber('042-37221199'), '924237221199');
  assert.equal(whatsappNumber(''), '');
  assert.equal(whatsappNumber('12345'), '');
  assert.equal(whatsappLink('0300-1234567', 'Pay 5 & 6'), 'https://wa.me/923001234567?text=Pay%205%20%26%206');
  const row = { id: 'a', kind: 'invoice' as const, reference: 'INV-1', customerId: 'c', date: '2026-11-01', dueDate: '2026-12-01', termDays: 30,
    total: 300000, collected: 100000, balance: 200000, daysPastDue: 9, status: 'overdue' as const };
  const message = collectionReminder(row, 'Lahore Mart', 'GMS Fans', [row, { ...row, id: 'b', reference: 'INV-2', balance: 50000 }]);
  assert.match(message, /Assalam-o-Alaikum Lahore Mart/);
  assert.match(message, /invoice INV-1 dated 1 Nov 2026/);
  assert.match(message, /Amount due: PKR 200,000/);
  assert.match(message, /was due on 1 Dec 2026 and is now 9 days overdue/);
  assert.match(message, /INV-2 \(PKR 50,000\)\. Total overdue with us: PKR 250,000/);
});

test('a reminder can ask for a typed amount, another due date, or no date at all', () => {
  const row = { id: 'a', kind: 'invoice' as const, reference: 'INV-1', customerId: 'c', date: '2026-11-01', dueDate: '2026-12-01', termDays: 30,
    total: 300000, collected: 100000, balance: 200000, daysPastDue: 9, status: 'overdue' as const };
  const late = { ...row, id: 'b', reference: 'INV-2', balance: 50000 };
  const say = (amount: number, dueDate: string | null, others = [row]) => collectionReminder(row, 'Lahore Mart', 'GMS Fans', others, { amount, dueDate });
  assert.equal(say(200000, '2026-12-01'), collectionReminder(row, 'Lahore Mart', 'GMS Fans', [row]));
  assert.match(say(75000, '2026-12-15'), /Amount due: PKR 75,000\n• Full balance: PKR 200,000\n• The payment is due on 15 Dec 2026\./);
  assert.match(say(200000, '2026-12-10'), /is due today/);
  assert.match(say(200000, '2026-12-09'), /was due on 9 Dec 2026 and is now 1 day overdue/);
  const open = say(200000, null, [row, late]);
  assert.match(open, /• This amount is due from your side\./);
  assert.match(open, /Other amounts due: INV-2 \(PKR 50,000\)\. Total due with us: PKR 250,000/);
  assert.doesNotMatch(open, /due on|overdue|1 Dec/);
  // Asking for more than the books hold does not quote a smaller balance next to it.
  assert.doesNotMatch(say(260000, null), /balance|total/i);
});

test('papers sent with a reminder follow its date and amount without touching the invoice figures', () => {
  const data = createInitialSeedData();
  const today = '2026-12-20';
  const row = pendingCollections(data, today).find(entry => entry.kind === 'invoice')!;
  const invoice = data.salesInvoices.find(entry => entry.id === row.id)!;
  const before = JSON.stringify(data);
  const plain = salesInvoiceDocument(data, invoice);
  assert.deepEqual(reminderInvoiceDocument(data, invoice, row.balance, { amount: row.balance, dueDate: invoice.dueDate }), plain);
  const undated = reminderInvoiceDocument(data, invoice, row.balance, { amount: 500, dueDate: null });
  assert.equal(undated.details.some(detail => detail.label === 'Due date'), false);
  assert.equal(undated.details.at(-1)?.value, 'PKR 500');
  assert.deepEqual(undated.total, plain.total);

  const opening = { ...row, id: 'o', kind: 'opening' as const, reference: 'OB-1', total: 1000, collected: 200, balance: 800 };
  const paper = paymentReminderDocument(data, opening, { amount: 300, dueDate: null }, today);
  assert.deepEqual(paper.details, []);
  assert.deepEqual(paper.breakdown?.map(entry => entry.value), ['PKR -200', 'PKR 800']);
  assert.equal(paper.total.value, 'PKR 300');
  assert.deepEqual(paymentReminderDocument(data, opening, { amount: 900, dueDate: '2027-01-05' }, today).breakdown, []);
  assert.equal(JSON.stringify(data), before);
});
