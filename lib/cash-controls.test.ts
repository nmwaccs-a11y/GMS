import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankLedger, createInitialSeedData, type ErpSeedData } from './erp-seed';
import { applyCashbookEntry } from './finance-registers';
import { postSupplierPayment } from './party-ledger';
import { postPartyOpening } from './party-master';

const today = '2026-12-07';
const cash = (data: ErpSeedData) => data.accounts.find(row => row.code === '1010')!.balance;

function book(): ErpSeedData {
  const seed = createInitialSeedData();
  return { ...createBlankLedger(), items: seed.items,
    suppliers: seed.suppliers.map(supplier => ({ ...supplier, payableBalance: 0 })),
    dealers: seed.dealers.map(dealer => ({ ...dealer, outstandingBalance: 0, overdueAmount: 0 })) };
}

const receive = (data: ErpSeedData, amount: number, date: string, id = 'in-' + date) =>
  applyCashbookEntry(data, { kind: 'receipt', date, amount, cashCode: '1010', offsetCode: '3010', memo: 'Owner capital' }, id, today);
const spend = (data: ErpSeedData, amount: number, date: string, id = 'out-' + date, editId?: string) =>
  applyCashbookEntry(data, { kind: 'payment', date, amount, cashCode: '1010', offsetCode: '6010', memo: 'Factory expense', editId }, id, today);

test('a payment larger than the cash in hand is refused and names what is available', () => {
  let data = receive(book(), 5000, '2026-12-01');
  assert.throws(() => spend(data, 5000.01, '2026-12-02'), /Cash in Hand — Factory Counter has PKR 5,000 left to spend on 2026-12-02\. This would take it PKR 0\.01 below zero/);
  data = spend(data, 5000, '2026-12-02');
  assert.equal(cash(data), 0, 'paying out exactly what is there is allowed');
  assert.throws(() => spend(data, 1, '2026-12-03'), /PKR 0 left to spend/);
});

test('a backdated payment cannot spend money that only arrives later, or that a later payment already used', () => {
  let data = receive(book(), 1000, '2026-12-05');
  assert.throws(() => spend(data, 100, '2026-12-03'), /PKR 0 left to spend on 2026-12-03/, 'the money had not come in yet');
  data = spend(data, 800, '2026-12-06');
  assert.throws(() => spend(data, 500, '2026-12-05'), /PKR 200 left to spend from 2026-12-05 through 2026-12-06\. This would take it PKR 300 below zero/);
  data = spend(data, 200, '2026-12-05');
  assert.equal(cash(data), 0);
});

test('a correction that raises a payment can use the money the old amount freed, and no more', () => {
  let data = receive(book(), 1000, '2026-12-01');
  data = spend(data, 600, '2026-12-02', 'rent');
  assert.throws(() => spend(data, 1200, '2026-12-02', 'rent-fix', 'rent'), /PKR 400 left to spend on 2026-12-02\. This would take it PKR 200 below zero/, 'the old 600 counts toward the new amount');
  data = spend(data, 1000, '2026-12-02', 'rent-fix', 'rent');
  assert.equal(cash(data), 0);
});

test('money coming in is never refused, even into an overdrawn account', () => {
  const overdrawn = { ...book(), accounts: book().accounts.map(row => row.code === '1010' ? { ...row, balance: -400 } : row) };
  const data = receive(overdrawn, 100, '2026-12-02');
  assert.equal(cash(data), -300);
  assert.throws(() => spend(data, 1, '2026-12-03'), /Cash in Hand — Factory Counter is already PKR 300 below zero on 2026-12-03/, 'but it still cannot be overdrawn further');
});

test('supplier payments check the account the method draws from', () => {
  let data = book();
  const supplier = data.suppliers[0];
  data = postPartyOpening(data, { side: 'ap', partyId: supplier.id, date: '2026-11-01', amount: 3000 }, 'ob', 'accounts_officer', today).data;
  const opening = data.partyOpenings![0];
  data = receive(data, 3000, '2026-12-01');
  assert.throws(() => postSupplierPayment(data, { invoiceId: opening.id, amount: 3000, method: 'Bank Transfer', date: today }, 'p1', 'owner_admin'),
    /Meezan Bank .* has PKR 0 left to spend/);
  data = postSupplierPayment(data, { invoiceId: opening.id, amount: 3000, method: 'Cash', date: today }, 'p1', 'owner_admin').data;
  assert.equal(cash(data), 0);
});
