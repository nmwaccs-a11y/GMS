import assert from 'node:assert/strict';
import test from 'node:test';
import { withCurrentAccountNames } from './account-names';
import { createInitialSeedData } from './erp-seed';

test('books with the old fan account names show the new names without rewriting stored records', () => {
  const data = createInitialSeedData();
  assert.equal(data.accounts.find(account => account.code === '4010')?.name, 'Wholesale Sales Revenue', 'new books use the new names');
  assert.equal(withCurrentAccountNames(data), data, 'nothing to change returns the same object');

  const old = {
    ...data,
    accounts: data.accounts.map(account => account.code === '1230' ? { ...account, name: 'Finished Goods Inventory (Fans)' }
      : account.code === '5010' ? { ...account, name: 'COGS — our own name' } : account),
    journalEntries: data.journalEntries.map((entry, index) => index ? entry : {
      ...entry, lines: entry.lines.map(line => ({ ...line, accountName: 'Fan Wholesale Sales Revenue' })) }),
  };
  const shown = withCurrentAccountNames(old);
  assert.equal(shown.accounts.find(account => account.code === '1230')?.name, 'Finished Goods Inventory');
  assert.equal(shown.accounts.find(account => account.code === '5010')?.name, 'COGS — our own name', 'an owner-chosen name stays');
  assert.ok(shown.journalEntries[0].lines.every(line => line.accountName === 'Wholesale Sales Revenue'));
  assert.equal(old.accounts.find(account => account.code === '1230')?.name, 'Finished Goods Inventory (Fans)', 'stored data is not changed');
  assert.equal(shown.journalEntries[1], old.journalEntries[1]);
});
