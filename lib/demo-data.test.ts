import assert from 'node:assert/strict';
import test from 'node:test';
import { assertBooksIntegrity } from './books-integrity';
import { addDemoData, demoDataBlocker, entriesAddedSinceDemo, removeDemoData } from './demo-data';
import { diffLedger, type RowIndex } from './erp-sync';
import { createBlankLedger, createInitialSeedData, type ErpSeedData } from './erp-seed';
import { REPORTS, runReport } from './reports';
import { applySale } from './sales';

const owner: ErpSeedData = { ...createBlankLedger(), dealers: [{ id: 'own-dealer', code: 'DLR-001', name: 'My own dealer', city: 'Gujranwala', territory: '', phone: '0322-7424012',
  status: 'active', creditLimit: 0, paymentTermsDays: 30, customerType: 'dealer', outstandingBalance: 0, overdueAmount: 0 }] };

// The dummy month moves with the calendar: today, a week day later, a month later and across a year end.
for (const today of ['2026-12-22', '2026-12-27', '2027-01-04', '2027-03-18']) {
  test('dummy data loads with balanced books and is removed completely, loaded on ' + today, () => {
    const loaded = addDemoData(owner, today);
    assertBooksIntegrity(loaded, 'demo', today);
    assert.ok(loaded.salesInvoices.length > 3 && loaded.productionRuns.length > 3 && loaded.costAdjustments!.length === 2);
    const dates = [...loaded.journalEntries.map(row => row.date), ...loaded.stockMovements.map(row => row.date)].sort();
    assert.ok(dates.at(-1)! <= today, 'nothing is posted in the future: ' + dates.at(-1));
    for (const report of REPORTS) {
      const result = runReport(report, { data: loaded, start: '2026-01-01', end: today, today });
      assert.ok(!JSON.stringify(result ?? {}).includes('NaN'), report.id);
    }
    assert.equal(demoDataBlocker(loaded), 'Dummy data is already loaded.');
    assert.deepEqual(entriesAddedSinceDemo(loaded), []);

    const removed = removeDemoData(loaded);
    assert.equal(demoDataBlocker(removed), undefined, 'it can be loaded again');
    assert.deepEqual(removed.dealers, owner.dealers);
    for (const [field, value] of Object.entries(removed)) {
      if (field === 'accounts') assert.ok(removed.accounts.every(account => account.balance === 0));
      else if (field !== 'dealers') assert.deepEqual(value, (owner as unknown as Record<string, unknown>)[field] ?? [], field);
    }
  });
}

test('entries made on top of the dummy data are reported and go with it; the user\'s own records stay', () => {
  const today = '2026-12-22';
  let data = addDemoData(owner, today);
  const fan = data.items.find(item => item.name.startsWith('Demo Deluxe'))!;
  data = applySale(data, { kind: 'invoice', date: today, dealerId: 'own-dealer', discount: 0, lines: [{ itemId: fan.id, quantity: 1, unitPrice: 8000 }] }, 'own-invoice',
    { at: today + 'T12:00:00+05:00', role: 'owner_admin' }).data;
  const own = Object.fromEntries(entriesAddedSinceDemo(data).map(row => [row.label, row.count]));
  assert.equal(own['sales invoices'], 1);
  const removed = removeDemoData(data);
  assert.equal(removed.salesInvoices.length, 0);
  assert.deepEqual(removed.dealers, owner.dealers);
});

test('dummy data is refused once the ledger has entries of its own', () => {
  assert.match(demoDataBlocker(createInitialSeedData())!, /your own entries/);
  assert.throws(() => addDemoData(createInitialSeedData(), '2026-12-22'), /your own entries/);
  assert.throws(() => removeDemoData(createBlankLedger()), /No dummy data/);
});

test('loading and removing dummy data travel through the shared ledger as ordinary row changes', () => {
  const index: RowIndex = new Map();
  diffLedger({} as ErpSeedData, owner, index);
  const loaded = addDemoData(owner, '2026-12-22');
  const added = diffLedger(owner, loaded, index);
  assert.ok(added.some(change => change.c === '_settings' && change.k === 'demoData'));
  const gone = diffLedger(loaded, removeDemoData(loaded), index);
  assert.ok(gone.some(change => change.c === '_settings' && change.k === 'demoData' && change.d === null));
  assert.ok(!gone.some(change => change.k === 'own-dealer' && change.d === null));
});
