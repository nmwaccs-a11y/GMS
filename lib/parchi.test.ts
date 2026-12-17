import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankLedger, createInitialSeedData, type ErpSeedData } from './erp-seed';
import { partyReconciliation } from './party-ledger';
import { applyCashbookEntry } from './finance-registers';
import { cancelParchi, createParchi, parchiOutstanding, parchiReminders, parchiReport, parchiStatus, reverseParchiSettlement, settleParchi } from './parchi';

const today = '2026-12-07';

/** Owner capital paid into a cash or bank account, so later payments have money to come from. */
const withCapital = (data: ErpSeedData, cashCode: string, amount: number, on = '2026-12-01') =>
  applyCashbookEntry(data, { kind: 'receipt', date: on, amount, cashCode, offsetCode: '3010', memo: 'Owner capital' }, 'capital-' + cashCode + '-' + data.journalEntries.length, on);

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

const cash = (data: ErpSeedData) => data.accounts.find(row => row.code === '1010')!.balance;

test('recording a parchi posts nothing; settlements clear it in parts and move real money', () => {
  let data = book();
  const dealer = data.dealers[0];
  const before = cash(data);
  const created = createParchi(data, { direction: 'received', partyType: 'customer', partyId: dealer.id, amount: 100000,
    issueDate: '2026-12-01', dueDate: '2026-12-10', slipNumber: '4471' }, 'p1', 'accounts_officer', today);
  data = created.data;
  assert.match(created.reference, /^PCH-2026-\d{3}$/);
  assert.equal(data.journalEntries.length, 0, 'a parchi is a commitment, not cash');
  const parchi = () => data.parchis!.find(row => row.id === 'p1')!;
  assert.equal(parchiStatus(parchi()), 'open');

  const first = settleParchi(data, { parchiId: 'p1', amount: 40000, date: today, method: 'Cash' }, 's1', 'accounts_officer', today);
  data = first.data;
  assert.equal(first.remaining, 60000);
  assert.equal(parchiStatus(parchi()), 'partially_cleared');
  assert.equal(parchiOutstanding(parchi()), 60000);
  assert.equal(cash(data) - before, 40000, 'money received goes into cash');
  assert.equal(data.dealers.find(row => row.id === dealer.id)!.outstandingBalance, -40000);
  assert.throws(() => settleParchi(data, { parchiId: 'p1', amount: 60001, date: today, method: 'Cash' }, 's2', 'accounts_officer', today), /or less/);

  data = settleParchi(data, { parchiId: 'p1', amount: 60000, date: today, method: 'Bank Transfer' }, 's3', 'accounts_officer', today).data;
  assert.equal(parchiStatus(parchi()), 'cleared');
  assert.equal(parchiOutstanding(parchi()), 0);
  balanced(data);
  assert.equal(partyReconciliation(data, 'ar', today).difference, 0);
});

test('an issued parchi to a supplier pays money out and lowers what we owe', () => {
  let data = book();
  const supplier = data.suppliers[0];
  data = createParchi(data, { direction: 'issued', partyType: 'supplier', partyId: supplier.id, amount: 25000,
    issueDate: '2026-12-02', dueDate: '2026-12-05' }, 'p2', 'owner_admin', today).data;
  assert.throws(() => settleParchi(data, { parchiId: 'p2', amount: 10000, date: today, method: 'Cash' }, 's4', 'owner_admin', today), /Cash in Hand .* has PKR 0 left to spend/);
  data = withCapital(data, '1010', 10000);
  data = settleParchi(data, { parchiId: 'p2', amount: 10000, date: today, method: 'Cash' }, 's4', 'owner_admin', today).data;
  assert.equal(data.suppliers.find(row => row.id === supplier.id)!.payableBalance, -10000);
  assert.equal(cash(data), 0);
  assert.equal(partyReconciliation(data, 'ap', today).difference, 0);

  data = reverseParchiSettlement(data, { parchiId: 'p2', settlementId: 's4', reason: 'Cheque bounced' }, 'r1', 'owner_admin', today).data;
  assert.equal(parchiOutstanding(data.parchis![0]), 25000);
  assert.equal(data.suppliers.find(row => row.id === supplier.id)!.payableBalance, 0);
  assert.equal(cash(data), 10000);
  balanced(data);
  assert.equal(partyReconciliation(data, 'ap', today).difference, 0);
  data = cancelParchi(data, { parchiId: 'p2', reason: 'Replaced' }, 'owner_admin', today);
  assert.equal(parchiStatus(data.parchis![0]), 'cancelled');
});

test('reminders and the report pick out overdue and due-soon parchis', () => {
  let data = book();
  const [a, b] = data.dealers;
  data = createParchi(data, { direction: 'received', partyType: 'customer', partyId: a.id, amount: 5000, issueDate: '2026-10-01', dueDate: '2026-10-20' }, 'o1', 'owner_admin', today).data;
  data = createParchi(data, { direction: 'received', partyType: 'customer', partyId: b.id, amount: 7000, issueDate: '2026-12-01', dueDate: '2026-12-09' }, 'o2', 'owner_admin', today).data;
  data = createParchi(data, { direction: 'issued', partyType: 'supplier', partyId: data.suppliers[0].id, amount: 3000, issueDate: '2026-12-01', dueDate: '2026-12-30' }, 'o3', 'owner_admin', today).data;
  const reminders = parchiReminders(data, today);
  assert.deepEqual(reminders.overdue.map(row => row.id), ['o1']);
  assert.deepEqual(reminders.dueSoon.map(row => row.id), ['o2']);
  const report = parchiReport(data, today);
  assert.equal(report.received.outstanding, 12000);
  assert.equal(report.received.overdueAmount, 5000);
  assert.equal(report.received.aging.d31_60, 5000);
  assert.equal(report.issued.outstanding, 3000);
  assert.equal(report.overdue[0].id, 'o1');
  assert.throws(() => createParchi(data, { direction: 'received', partyType: 'customer', partyId: a.id, amount: 1, issueDate: '2026-12-08', dueDate: '2026-12-09' }, 'x', 'owner_admin', today), /future/);
  assert.throws(() => createParchi(data, { direction: 'received', partyType: 'customer', partyId: a.id, amount: 1, issueDate: today, dueDate: today }, 'y', 'dispatch_clerk', today), /accounts/);
});
