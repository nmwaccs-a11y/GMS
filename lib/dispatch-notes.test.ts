import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankLedger } from './erp-seed';
import { buildLedger, diffLedger, type RowIndex } from './erp-sync';
import type { SalesInvoice } from './erp-types';
import { addDuplicateDispatchNote, deleteDuplicateDispatchNote, duplicateTotals, duplicateUnitPrices, invoiceDuplicates } from './dispatch-notes';
import { duplicateDispatchDocument, salesInvoiceDocument } from './print-sales';

const NOW = '2026-12-17T10:00:00.000Z';
const line = (itemId: string, qty: number, unitPrice: number) => ({ itemId, qty, unitPrice, unitCogs: 1000, lineTotal: qty * unitPrice, lineCogs: qty * 1000 });
const invoice: SalesInvoice = {
  id: 'inv-1', invoiceNumber: 'SI-0001', dealerId: 'd1', date: '2026-12-10', dueDate: '2027-01-10',
  lines: [line('fan-a', 10, 5000), line('fan-b', 4, 7333)], subtotal: 79332, discount: 1000, totalAmount: 78332,
  paidAmount: 0, totalCogs: 14000, stockIssueRef: 'GI-1', dispatchStatus: 'ready_to_ship', status: 'posted',
};
const ledger = () => ({ ...createBlankLedger(), salesInvoices: [invoice] });

test('a percentage lowers every unit price to whole rupees', () => {
  assert.deepEqual(duplicateUnitPrices(invoice, { invoiceId: 'inv-1', method: 'percent', percent: 10 }), [4500, 6600]);
  for (const percent of [0, 100, -5, NaN]) assert.throws(() => duplicateUnitPrices(invoice, { invoiceId: 'inv-1', method: 'percent', percent }), /above 0%/);
});

test('exact prices may not go above the original or below zero', () => {
  assert.deepEqual(duplicateUnitPrices(invoice, { invoiceId: 'inv-1', method: 'price', unitPrices: [4200, 7333] }), [4200, 7333]);
  assert.throws(() => duplicateUnitPrices(invoice, { invoiceId: 'inv-1', method: 'price', unitPrices: [5001, 7000] }), /cannot be higher/);
  assert.throws(() => duplicateUnitPrices(invoice, { invoiceId: 'inv-1', method: 'price', unitPrices: [-1, 7000] }), /0 or more/);
  assert.throws(() => duplicateUnitPrices(invoice, { invoiceId: 'inv-1', method: 'price', unitPrices: [4000] }), /every product/);
});

test('the discount shrinks with the prices', () => {
  const totals = duplicateTotals(invoice, [2500, 3666.5]);
  assert.equal(totals.subtotal, 39666);
  assert.equal(totals.discount, 500);
  assert.equal(totals.total, 39166);
});

test('duplicates are numbered, kept apart from the invoice, and synced like any record', () => {
  const data = ledger();
  const first = addDuplicateDispatchNote(data, { invoiceId: 'inv-1', method: 'percent', percent: 10 }, 'a', 'dispatch_clerk', NOW);
  const both = addDuplicateDispatchNote({ ...data, duplicateDispatchNotes: first }, { invoiceId: 'inv-1', method: 'price', unitPrices: [4000, 7000] }, 'b', 'owner_admin', NOW);
  assert.deepEqual(both.map(note => note.number), ['DDN-0001', 'DDN-0002']);
  const after = { ...data, duplicateDispatchNotes: both };
  assert.deepEqual(invoiceDuplicates(after, 'inv-1').map(note => note.id), ['a', 'b']);
  assert.deepEqual(after.salesInvoices, [invoice]);
  assert.throws(() => addDuplicateDispatchNote(data, { invoiceId: 'inv-1', method: 'percent', percent: 10 }, 'c', 'production_supervisor', NOW), /Only the owner/);
  assert.throws(() => addDuplicateDispatchNote({ ...data, salesInvoices: [{ ...invoice, voidedDate: '2026-12-11' }] }, { invoiceId: 'inv-1', method: 'percent', percent: 10 }, 'c', 'owner_admin', NOW), /reversed/);
  assert.throws(() => deleteDuplicateDispatchNote(after, 'a', 'dispatch_clerk'), /Only the owner/);
  assert.deepEqual(deleteDuplicateDispatchNote(after, 'a', 'accounts_officer').map(note => note.id), ['b']);

  const index: RowIndex = new Map();
  diffLedger(createBlankLedger(), data, index);
  const changes = diffLedger(data, after, index);
  assert.deepEqual(changes.map(c => [c.c, c.k]), [['duplicateDispatchNotes', 'a'], ['duplicateDispatchNotes', 'b']]);
  assert.deepEqual(buildLedger(index).duplicateDispatchNotes, both);
});

test('on paper the duplicate is the original dispatch note with the lower prices', () => {
  const data = { ...ledger(), dispatches: [{ id: 'dsp', dispatchNumber: 'DN-0001', invoiceNumber: 'SI-0001', dealerId: 'd1', date: '2026-12-10', vehicleNumber: 'LES-1', biltyNumber: 'B-9', cartons: 14, status: 'dispatched' as const }] };
  const [note] = addDuplicateDispatchNote(data, { invoiceId: 'inv-1', method: 'percent', percent: 50 }, 'a', 'owner_admin', NOW);
  const original = salesInvoiceDocument(data, invoice, true);
  const copy = duplicateDispatchDocument(data, invoice, note);
  assert.equal(copy.title, 'Dispatch note');
  assert.equal(copy.reference, 'DN-0001');
  assert.deepEqual(copy.details, original.details);
  assert.deepEqual(copy.note, original.note);
  assert.doesNotMatch(JSON.stringify(copy), /uplicate|DDN/);
  assert.ok('lines' in copy && 'lines' in original);
  assert.equal(copy.lines[0].rate, 'PKR 2,500');
  assert.equal(copy.lines[1].rate, 'PKR 3,667');
  assert.equal(original.lines[0].rate, 'PKR 5,000');
  assert.equal(copy.total.value, 'PKR 39,168');
  assert.equal(original.total.value, 'PKR 78,332');
});
