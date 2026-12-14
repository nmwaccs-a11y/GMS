import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createBlankLedger, createInitialSeedData, type ErpSeedData } from './erp-seed';
import { applyRows, buildLedger, diffLedger, SETTINGS, type Change, type RowIndex, type SnapshotRow } from './erp-sync';

/** What the server would hold after applying the changes, as snapshot rows. */
function serverRows(changes: Change[], server = new Map<string, SnapshotRow>()) {
  for (const change of changes) server.set(change.c + '/' + change.k, [change.c, change.k, change.d, change.p ?? 0]);
  return server;
}
const live = (server: Map<string, SnapshotRow>) => [...server.values()].filter(row => row[2] !== null);
const json = (value: unknown) => JSON.parse(JSON.stringify(value));

describe('ledger sync', () => {
  test('a ledger saved as rows loads back identical', () => {
    const seed = createInitialSeedData();
    const changes = diffLedger({} as ErpSeedData, seed, new Map());
    const index: RowIndex = new Map();
    applyRows(index, live(serverRows(changes)));
    assert.deepEqual(json(buildLedger(index)), json(seed));
  });

  test('accounts are keyed by code and attendance by employee', () => {
    const seed = createInitialSeedData();
    const changes = diffLedger({} as ErpSeedData, seed, new Map());
    assert.ok((changes.filter(change => change.c === 'accounts').map(change => change.k)).includes('1010'));
    assert.equal(changes.some(change => change.c === 'attendance' && change.k === seed.attendance[0].employeeId), true);
  });

  test('only changed records are sent, and prepends keep the order', () => {
    const seed = createBlankLedger();
    const index: RowIndex = new Map();
    const server = serverRows(diffLedger({} as ErpSeedData, seed, index));
    const supplier = { id: 's1', code: 'SUP-1', name: 'Wire house' } as ErpSeedData['suppliers'][number];
    const second = { ...supplier, id: 's2', code: 'SUP-2' };
    const one = { ...seed, suppliers: [supplier] };
    const two = { ...one, suppliers: [second, supplier] };
    assert.deepEqual(diffLedger(seed, one, index), [{ c: 'suppliers', k: 's1', d: supplier, p: 1 }]);
    const added = diffLedger(one, two, index);
    assert.deepEqual(added, [{ c: 'suppliers', k: 's2', d: second, p: 0 }]);
    serverRows([...diffLedger(seed, one, new Map()), ...added], server);

    const loaded: RowIndex = new Map();
    applyRows(loaded, live(server));
    assert.deepEqual(buildLedger(loaded).suppliers.map(row => row.id), ['s2', 's1']);
  });

  test('edits and deletes become update and delete rows', () => {
    const seed = createInitialSeedData();
    const index: RowIndex = new Map();
    diffLedger({} as ErpSeedData, seed, index);
    const edited = { ...seed, items: seed.items.slice(1).map((item, at) => at === 0 ? { ...item, name: 'Renamed' } : item) };
    const changes = diffLedger(seed, edited, index);
    assert.ok((changes).some(change => JSON.stringify(change) === JSON.stringify({ c: 'items', k: seed.items[0].id, d: null })));
    assert.deepEqual(changes.filter(change => change.d !== null).map(change => change.k), [seed.items[1].id]);
  });

  test('plain values are stored as settings rows', () => {
    const seed = createBlankLedger();
    const index: RowIndex = new Map();
    diffLedger({} as ErpSeedData, seed, index);
    const closed = { ...seed, accountingClosedThrough: '2026-10-31', deletedSalesDraftNumbers: ['SO-1'] };
    assert.deepEqual(diffLedger(seed, closed, index), [
      { c: SETTINGS, k: 'accountingClosedThrough', d: '2026-10-31', p: 0 },
      { c: SETTINGS, k: 'deletedSalesDraftNumbers', d: ['SO-1'], p: 0 },
    ]);
    assert.deepEqual(diffLedger(closed, { ...closed, accountingClosedThrough: undefined }, index),
      [{ c: SETTINGS, k: 'accountingClosedThrough', d: null }]);
  });

  test('a re-sorted list is renumbered so it loads in the new order', () => {
    const seed = createInitialSeedData();
    const index: RowIndex = new Map();
    const server = serverRows(diffLedger({} as ErpSeedData, seed, index));
    const sorted = { ...seed, items: [...seed.items].reverse() };
    serverRows(diffLedger(seed, sorted, index), server);
    const loaded: RowIndex = new Map();
    applyRows(loaded, live(server));
    assert.deepEqual(buildLedger(loaded).items.map(item => item.id), sorted.items.map(item => item.id));
  });

  test('a partial rebuild keeps untouched collections as they were', () => {
    const seed = createInitialSeedData();
    const index: RowIndex = new Map();
    applyRows(index, live(serverRows(diffLedger({} as ErpSeedData, seed, new Map()))));
    const base = buildLedger(index);
    const touched = applyRows(index, [['items', seed.items[0].id, null, 0]]);
    const next = buildLedger(index, base, touched);
    assert.equal((next.items).length, seed.items.length - 1);
    assert.equal(next.suppliers, base.suppliers);
  });
});
