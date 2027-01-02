import assert from 'node:assert/strict';
import test from 'node:test';
import { assertBooksIntegrity } from './books-integrity';
import { postCustomerPayment } from './customer-payments';
import { createBlankLedger, type ErpSeedData } from './erp-seed';
import type { PreviousBalance } from './erp-types';
import { customerBalanceBefore } from './party-ledger';
import { postPartyOpening } from './party-master';
import { reminderInvoiceDocument } from './print-reminder';
import { salesInvoiceDocument } from './print-sales';
import { applySale } from './sales';

const today = '2026-12-19';
const actor = { at: today + 'T09:00:00Z', role: 'owner_admin' as const };
const records: PreviousBalance = { source: 'records' };
const start = () => ({ ...createBlankLedger(), dealers: [{ id: 'dlr', code: 'CUS-1', name: 'Indus Fans', city: 'Multan', phone: '', status: 'active', territory: '',
  creditLimit: 1e9, paymentTermsDays: 30, customerType: 'dealer', outstandingBalance: 0, overdueAmount: 0 }] }) as ErpSeedData;
const bill = (data: ErpSeedData, id: string, date: string, unitPrice: number, previousBalance?: PreviousBalance, more = {}) => applySale(data, { kind: 'invoice', date, dealerId: 'dlr', discount: 0,
  lines: [{ itemId: '', description: 'Fan ' + id, quantity: 1, unitPrice }], previousBalance, ...more }, id, actor).data;
const find = (data: ErpSeedData, id: string) => data.salesInvoices.find(row => row.id === id)!;
const box = (data: ErpSeedData, id: string) => salesInvoiceDocument(data, find(data, id)).account?.map(row => row.label + ' ' + row.value);
const fix = (data: ErpSeedData, invoiceId: string, more: object) => applySale(data, { kind: 'correct_invoice_details', date: today, invoiceId, reason: 'Fix',
  details: { notes: '', vehicleNumber: '', driverName: '' }, ...more }, 'fix-' + invoiceId + JSON.stringify(more).length, actor).data;

test('an invoice prints what the customer owed before it, and keeps to that as the account moves on', () => {
  let data = postPartyOpening(start(), { side: 'ar', partyId: 'dlr', amount: 50000, date: '2026-12-01' } as never, 'open', 'owner_admin', today).data;
  assert.equal(customerBalanceBefore(data, 'dlr', '2026-11-30'), 0);
  data = bill(data, 'a', '2026-12-05', 10000, records);
  assert.deepEqual(box(data, 'a'), ['Previous balance PKR 50,000', 'This invoice PKR 10,000', 'Total balance PKR 60,000']);
  data = bill(data, 'b', '2026-12-05', 7000, records);
  data = bill(data, 'c', '2026-12-10', 3000, records);
  assert.equal(box(data, 'b')![0], 'Previous balance PKR 60,000');
  assert.equal(box(data, 'c')![2], 'Total balance PKR 70,000');
  assert.equal(data.dealers[0].outstandingBalance, 70000);
  assert.deepEqual(box(data, 'a'), ['Previous balance PKR 50,000', 'This invoice PKR 10,000', 'Total balance PKR 60,000'], 'later invoices change nothing');
  // Correcting an older invoice's price carries into the invoices after it, on the same day too.
  const cheaper = fix(data, 'a', { lines: [{ quantity: 1, unitPrice: 8000 }] });
  assert.equal(box(cheaper, 'a')![0], 'Previous balance PKR 50,000');
  assert.equal(box(cheaper, 'b')![0], 'Previous balance PKR 58,000');
  assert.equal(box(cheaper, 'c')![0], 'Previous balance PKR 65,000');
  assertBooksIntegrity(cheaper, 'corrected', today);
  // The reminder and the dispatch note leave it out.
  assert.equal(reminderInvoiceDocument(data, find(data, 'c'), 3000, { amount: 3000, dueDate: null }).account, undefined);
  assert.equal(salesInvoiceDocument(data, find(data, 'c'), true).account, undefined);
});

test('a payment on the invoice lowers the total balance, and money paid in advance is taken off', () => {
  let data = bill(start(), 'a', '2026-12-05', 10000, records);
  assert.equal(box(data, 'a')![0], 'Previous balance PKR 0');
  data = postCustomerPayment(data, { dealerId: 'dlr', invoiceNumber: find(data, 'a').invoiceNumber, amount: 4000, method: 'Cash', reference: '' }, 'pay', today).next;
  assert.deepEqual(box(data, 'a')!.slice(1), ['This invoice, balance due PKR 6,000', 'Total balance PKR 6,000']);
  const advance = bill(postPartyOpening(start(), { side: 'ar', partyId: 'dlr', amount: -20000, date: '2026-12-01' } as never, 'open', 'owner_admin', today).data, 'a', '2026-12-05', 5000, records);
  assert.deepEqual(box(advance, 'a'), ['Paid in advance PKR -20,000', 'This invoice PKR 5,000', 'Customer credit PKR 15,000']);
});

test('a typed previous balance is printed without touching the account, and can be changed later', () => {
  const plain = bill(start(), 'a', '2026-12-05', 10000);
  const data = bill(start(), 'a', '2026-12-05', 10000, { source: 'typed', amount: 25000.5 });
  assert.deepEqual(box(data, 'a'), ['Previous balance PKR 25,000.5', 'This invoice PKR 10,000', 'Total balance PKR 35,000.5']);
  assert.deepEqual([data.dealers, data.journalEntries, data.accounts], [plain.dealers, plain.journalEntries, plain.accounts]);
  assert.equal(box(plain, 'a'), undefined);
  assert.equal(find(bill(start(), 'z', '2026-12-05', 1, { source: 'typed', amount: 0 }), 'z').previousBalance, undefined);
  assert.throws(() => bill(start(), 'a', '2026-12-05', 1, { source: 'typed', amount: -1 }), /previous balance/);
  assert.throws(() => bill(start(), 'a', '2026-12-05', 1, { source: 'typed', amount: NaN }), /previous balance/);

  const shown = fix(plain, 'a', { previousBalance: { source: 'typed', amount: 900 } });
  assert.equal(box(shown, 'a')![2], 'Total balance PKR 10,900');
  assert.deepEqual(shown.journalEntries, plain.journalEntries);
  assert.equal(find(shown, 'a').detailCorrections![0].after.previousBalance, 'PKR 900 (typed)');
  assert.equal(box(fix(shown, 'a', { previousBalance: null }), 'a'), undefined);
  assert.throws(() => fix(shown, 'a', { previousBalance: { source: 'typed', amount: 900 } }), /Change at least one/);
  assert.equal(box(fix(shown, 'a', { details: { notes: 'Call first', vehicleNumber: '', driverName: '' } }), 'a')![0], 'Previous balance PKR 900', 'other edits keep it');

  const draft = bill(start(), 'd', '2026-12-05', 100, { source: 'typed', amount: 50 }, { draft: true });
  assert.equal(box(draft, 'd')![2], 'Total balance PKR 150');
  const voided = applySale(data, { kind: 'void_invoice', date: today, invoiceId: 'a', reason: 'Wrong' }, 'void', actor).data;
  assert.equal(box(voided, 'a'), undefined);
});
