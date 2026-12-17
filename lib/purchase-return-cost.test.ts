import assert from 'node:assert/strict';
import test from 'node:test';
import { adjustReceiptCost } from './cost-adjustments';
import { createBlankLedger, type ErpSeedData } from './erp-seed';
import { buildCatalogItem } from './item-master';
import { applyPurchaseAction } from './procurement';
import { applyStockAdjustment } from './stock-adjustments';

const balance = (data: ErpSeedData, code: string) => data.accounts.find(account => account.code === code)?.balance ?? 0;
const wire = (data: ErpSeedData) => data.items.find(item => item.id === 'wire')!;

/** 50 kg opening stock at 3,000, then a bill for 100 kg at 3,300 plus the given freight. */
function book(freight = 0) {
  let data: ErpSeedData = createBlankLedger();
  data = { ...data,
    items: [buildCatalogItem(data.items, { name: 'Copper wire 29 SWG', baseUnit: 'kg', status: 'active', reorderLevel: 0, profile: {
      kind: 'wire', subtype: 'enamelled_wire', location: 'Main store', tracking: 'spool',
      specs: { gaugeSystem: 'SWG', gauge: '29', diameter: '0.345', enamel: 'Grade 2' } } }, 'wire')],
    suppliers: [{ id: 'sup', code: 'SUP-0001', name: 'Copper House', city: 'Lahore', phone: '', status: 'active', specialty: '', paymentTermsDays: 30, payableBalance: 0 }] };
  data = applyStockAdjustment(data, { itemId: 'wire', direction: 'in', quantity: 50, openingRate: 3000, opening: true, reason: 'Opening', date: '2026-11-02' },
    '2026-11-30', 'open').next;
  data = applyPurchaseAction(data, { kind: 'direct_invoice', date: '2026-11-03', supplierId: 'sup', supplierReference: 'CH-1', notes: '',
    labor: 0, additional: freight, lines: [{ itemId: 'wire', quantity: 100, rate: 3300 }] }, 'bill').data;
  const receipt = data.goodsReceipts.find(entry => entry.itemId === 'wire')!;
  const ret = (current: ErpSeedData, quantity: number, id: string) =>
    applyPurchaseAction(current, { kind: 'return', date: '2026-11-04', receiptId: receipt.id, quantity, reason: 'Wrong gauge' }, id).data;
  return { data, receipt, ret };
}

test('returning half a purchase leaves the rest of stock at the cost of what was kept', () => {
  const { data, ret } = book();
  assert.equal(wire(data).weightedAvgCost, 3200, '(50 × 3,000 + 100 × 3,300) / 150');
  const after = ret(data, 50, 'ret');
  assert.equal(wire(after).onHand, 100);
  assert.equal(wire(after).weightedAvgCost, 3150, '(50 × 3,000 + 50 × 3,300) / 100');
  assert.equal(balance(after, '1210'), 315000);
  assert.equal(balance(after, '2010'), 165000, 'supplier credits 50 × 3,300');
  assert.equal(balance(after, '5130'), 0, 'no false gain on the return');
  assert.equal(after.stockMovements[0].totalValue, 165000);
});

test('the returned units’ freight share is written off, the rest stays in stock', () => {
  const { data, ret } = book(2000);
  const after = ret(data, 50, 'ret');
  assert.equal(wire(after).weightedAvgCost, 3160, '(150,000 + 50 × 3,300 + 1,000 freight kept) / 100');
  assert.equal(balance(after, '1210'), 316000);
  assert.equal(balance(after, '2010'), 332000 - 165000);
  assert.equal(balance(after, '5130'), 1000, 'half the freight went with the returned half');
});

test('partial returns add up exactly to returning the whole purchase', () => {
  const { data, ret } = book(1000);
  let stepwise = data;
  for (const [index, quantity] of [33, 33, 34].entries()) stepwise = ret(stepwise, quantity, 'ret-' + index);
  const once = ret(data, 100, 'ret-all');
  for (const current of [stepwise, once]) {
    assert.equal(wire(current).onHand, 50);
    assert.equal(wire(current).weightedAvgCost, 3000, 'only the opening stock is left');
    assert.equal(balance(current, '1210'), 150000);
    assert.equal(balance(current, '5130'), 1000);
  }
});

test('the last units on hand take the whole remaining value', () => {
  const { data, ret } = book();
  const drained = applyStockAdjustment(data, { itemId: 'wire', direction: 'out', quantity: 100, reason: 'Issued', date: '2026-11-04' }, '2026-11-30', 'use').next;
  const after = ret(drained, 50, 'ret');
  assert.equal(wire(after).onHand, 0);
  assert.equal(balance(after, '1210'), 0);
  assert.equal(after.stockMovements[0].receiptCosted, undefined);
});

test('a cost correction on an earlier purchase still posts after a return, and the return keeps its receipt cost', () => {
  const { data, receipt: first } = book();
  let after = applyPurchaseAction(data, { kind: 'direct_invoice', date: '2026-11-04', supplierId: 'sup', supplierReference: 'CH-2', notes: '',
    labor: 0, additional: 0, lines: [{ itemId: 'wire', quantity: 100, rate: 3400 }] }, 'bill-2').data;
  const second = after.goodsReceipts.find(entry => entry.itemId === 'wire' && entry.id !== first.id)!;
  after = applyPurchaseAction(after, { kind: 'return', date: '2026-11-05', receiptId: second.id, quantity: 50, reason: 'Wrong gauge' }, 'ret').data;
  assert.equal(balance(after, '1210'), 150000 + 330000 + 170000, 'the return left at 50 × 3,400');
  const corrected = adjustReceiptCost(after, { receiptId: first.id, rate: 3200, landedCost: 0, reason: 'Price revised', date: '2026-11-06', role: 'owner_admin' }, 'adj').data;
  assert.equal(wire(corrected).onHand, 200);
  assert.equal(balance(corrected, '1210'), 150000 + 320000 + 170000, 'the first purchase repriced by 100 × −100; the return unchanged');
  assert.equal(wire(corrected).weightedAvgCost, 3200);
});
