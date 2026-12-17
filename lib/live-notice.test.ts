import assert from 'node:assert/strict';
import test from 'node:test';
import { collectionLabel, remoteChangeNotice } from './live-notice';

test('notices name who saved and what changed, leaving out follow-on lists', () => {
  assert.deepEqual(remoteChangeNotice({ name: 'Ahmed', collections: ['attendance', 'journalEntries'] }),
    { title: 'Ahmed saved changes', detail: 'Updated here: Attendance' });
  assert.deepEqual(remoteChangeNotice({ name: null, collections: ['journalEntries'] }),
    { title: 'Another user saved changes', detail: 'Updated here: Journal entry' });
  assert.equal(remoteChangeNotice({ name: 'A', collections: ['items', 'boms', 'dealers', 'suppliers', 'employees'] }).detail,
    'Updated here: Item, Recipe, Customer and 2 more');
  assert.equal(collectionLabel('someNewList'), 'Some New List');
});
