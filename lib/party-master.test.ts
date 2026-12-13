import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankLedger, createInitialSeedData, type ErpSeedData } from './erp-seed';
import { postCustomerPayment } from './customer-payments';
import { agedBalances, openingBalanceDue, partyActivity, partyReconciliation, postSupplierPayment } from './party-ledger';
import { cleanPartyInput, duplicatePartyError, nextPartyCode, partyFieldError, postPartyOpening } from './party-master';
import { nextItemSku } from './item-master';

const today = '2026-12-07';

function book(): ErpSeedData {
  const seed = createInitialSeedData();
  return { ...createBlankLedger(), items: seed.items,
    suppliers: seed.suppliers.map(supplier => ({ ...supplier, payableBalance: 0 })),
    dealers: seed.dealers.map(dealer => ({ ...dealer, outstandingBalance: 0, overdueAmount: 0 })) };
}

function balanced(data: ErpSeedData) {
  for (const entry of data.journalEntries) {
    const debit = entry.lines.reduce((sum, line) => sum + Math.round(line.debit * 100), 0);
    const credit = entry.lines.reduce((sum, line) => sum + Math.round(line.credit * 100), 0);
    assert.equal(debit, credit, entry.entryNo + ' is unbalanced');
  }
}

test('party codes continue the existing series and never reuse a number', () => {
  assert.equal(nextPartyCode('customer', ['DLR-001', 'DLR-004', 'DLR-002']), 'DLR-005');
  assert.equal(nextPartyCode('supplier', []), 'SUP-001');
  assert.equal(nextPartyCode('supplier', ['SUP-009', 'odd']), 'SUP-010');
  assert.equal(nextItemSku([{ sku: 'FAN-000003' }, { sku: 'MTR-000009' }] as never, 'fan'), 'FAN-000004');
});

test('party details require name, phone and city and validate optional tax and bank formats', () => {
  assert.throws(() => cleanPartyInput('customer', { name: 'A', city: '', phone: '0300-1234567' }), /city/i);
  assert.equal(partyFieldError('cnic', '35202-1234567-1'), undefined);
  assert.ok(partyFieldError('cnic', '12345'));
  assert.equal(partyFieldError('ntn', '1234567-8'), undefined);
  assert.ok(partyFieldError('ntn', '12'));
  assert.ok(partyFieldError('email', 'not-an-email'));
  assert.equal(partyFieldError('iban', 'PK36SCBL0000001123456702'), undefined);
  assert.ok(partyFieldError('iban', 'GB00XXXX'));
  const data = book();
  assert.ok(duplicatePartyError(data.dealers, 'customer', { name: data.dealers[0].name.toUpperCase() }));
});

test('customer opening balances post to receivables both ways, age, take receipts and reconcile', () => {
  let data = book();
  const [owes, advance] = data.dealers;
  const first = postPartyOpening(data, { side: 'ar', partyId: owes.id, date: '2026-10-01', amount: 50000 }, 'ob-1', 'owner_admin', today);
  data = first.data;
  assert.match(first.reference, /^OB-2026-\d{3}$/);
  assert.ok(data.accounts.some(account => account.code === '3091'));
  data = postPartyOpening(data, { side: 'ar', partyId: advance.id, date: '2026-10-01', amount: -8000 }, 'ob-2', 'owner_admin', today).data;
  balanced(data);
  assert.equal(data.dealers.find(row => row.id === owes.id)!.outstandingBalance, 50000);
  assert.equal(data.dealers.find(row => row.id === advance.id)!.outstandingBalance, -8000);
  assert.throws(() => postPartyOpening(data, { side: 'ar', partyId: owes.id, date: '2026-10-01', amount: 1 }, 'ob-3', 'owner_admin', today), /already has/);
  assert.throws(() => postPartyOpening(data, { side: 'ar', partyId: owes.id, date: '2026-10-01', amount: 1 }, 'ob-4', 'dispatch_clerk', today), /accounts/);

  const aging = agedBalances([], partyActivity(data, 'ar').get(owes.id) ?? [], today);
  assert.equal(aging.total, 50000);
  assert.ok(aging.upTo30 + aging.over30 > 0, 'an old opening balance is overdue');

  const opening = data.partyOpenings!.find(row => row.partyId === owes.id)!;
  assert.throws(() => postCustomerPayment(data, { dealerId: owes.id, invoiceNumber: opening.number, manualInvoice: true, amount: 60000, method: 'Cash', reference: '' }, 'r0', today));
  data = postCustomerPayment(data, { dealerId: owes.id, invoiceNumber: opening.number, manualInvoice: true, amount: 20000, method: 'Cash', reference: '' }, 'r1', today).next;
  assert.equal(openingBalanceDue(data, opening), 30000);
  assert.throws(() => postCustomerPayment(data, { dealerId: advance.id, invoiceNumber: opening.number, manualInvoice: true, amount: 10, method: 'Cash', reference: '' }, 'r2', today), /another customer/);
  balanced(data);
  assert.equal(partyReconciliation(data, 'ar', today).difference, 0);
});

test('supplier opening balances post to payables both ways and can be paid like an invoice', () => {
  let data = book();
  const [owed, prepaid] = data.suppliers;
  data = postPartyOpening(data, { side: 'ap', partyId: owed.id, date: '2026-11-01', amount: 120000 }, 'ob-s1', 'accounts_officer', today).data;
  data = postPartyOpening(data, { side: 'ap', partyId: prepaid.id, date: '2026-11-01', amount: -15000 }, 'ob-s2', 'accounts_officer', today).data;
  assert.equal(data.suppliers.find(row => row.id === owed.id)!.payableBalance, 120000);
  assert.equal(data.suppliers.find(row => row.id === prepaid.id)!.payableBalance, -15000);
  assert.equal(partyReconciliation(data, 'ap', today).difference, 0);

  const opening = data.partyOpenings!.find(row => row.partyId === owed.id)!;
  assert.throws(() => postSupplierPayment(data, { invoiceId: opening.id, amount: 130000, method: 'Bank Transfer', date: today }, 'p0', 'owner_admin'));
  data = postSupplierPayment(data, { invoiceId: opening.id, amount: 100000, method: 'Bank Transfer', date: today }, 'p1', 'owner_admin').data;
  assert.equal(openingBalanceDue(data, opening), 20000);
  assert.equal(data.suppliers.find(row => row.id === owed.id)!.payableBalance, 20000);
  assert.equal(data.payments[0].linkedRef, opening.number);
  balanced(data);
  assert.equal(partyReconciliation(data, 'ap', today).difference, 0);
});
