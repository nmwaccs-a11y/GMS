import test from 'node:test';
import assert from 'node:assert/strict';
import { applyItemPlan, cleanItemPlan, removePart, retypePart } from './item-plan';
import { createBlankLedger } from './erp-seed';
import { bomReleaseIssue } from './manufacturing-boms';
import { productCategories } from './product-categories';
import type { ErpSeedData } from './erp-seed';

const spec = (key: string, value: string) => ({ key, value });
const empty = (): ErpSeedData => createBlankLedger();
const ids = () => { let n = 0; return () => 'id-' + ++n; };

/** What the assistant might answer for a madhani, with the slips it can make. */
const madhani = {
  product: { existingCode: '', name: 'GMS Madhani', categoryName: 'Madhani', categoryPrefix: 'MDN', specs: [spec('Voltage', 'AC 220v')] },
  parts: [
    { key: 'stator', usedIn: 'product', name: 'Madhani wound stator', type: 'motor.wound_stator', unit: 'pcs', quantity: 1,
      specs: [spec('model', 'MDN-ST'), spec('technology', 'ac induction'), spec('supply', 'make')] },
    { key: 'wire', usedIn: 'product', name: 'Copper wire 30 SWG', type: 'wire.enamelled_wire', unit: 'pcs', quantity: 0.40004,
      specs: [spec('gaugeSystem', 'SWG'), spec('gauge', '30'), spec('diameter', '0.315 mm'), spec('enamel', 'Grade 2')] },
    { key: 'core', usedIn: 'stator', name: 'Madhani stator core', type: 'component.core', unit: 'pcs', quantity: 1, specs: [spec('specification', '60 mm')] },
    { key: 'screw', usedIn: 'product', name: 'Screw M5 x 12', type: 'component.hardware', unit: 'pcs', quantity: 4, specs: [spec('dimensions', 'M5 x 12')] },
    { key: 'screw', usedIn: 'product', name: 'screw m5 x 12', type: 'component.hardware', unit: 'pcs', quantity: 2, specs: [] },
    { key: 'screw2', usedIn: 'stator', name: 'Screw M5 x 12', type: 'component.hardware', unit: 'pcs', quantity: 2, specs: [spec('dimensions', 'M5 x 12')] },
    { key: 'cap', usedIn: 'product', name: 'Capacitor 2.5 uF', type: 'component.capacitor', unit: 'pcs', quantity: 1, specs: [spec('capacitance', '2.5 µF'), spec('voltage', '440 V')] },
    { key: 'carton', usedIn: 'stator', name: 'Madhani carton', type: 'packaging.carton', unit: 'pcs', quantity: 1, specs: [spec('dimensions', '12 x 12 x 24 in')] },
  ],
  notes: ['Weigh the wire'],
};

test('a drafted product becomes a category, items and two draft recipes that can be activated', () => {
  const data = empty();
  const plan = cleanItemPlan(madhani, data);
  const part = (key: string) => plan.parts.find(row => row.key === key)!;
  assert.equal(part('wire').usedIn, 'stator', 'wire belongs to the wound part');
  assert.deepEqual([part('wire').unit, part('wire').quantity, part('wire').specs.diameter], ['kg', 0.4, '0.315']);
  assert.equal(part('carton').usedIn, 'product', 'packaging goes with the finished product');
  assert.equal(part('screw').quantity, 6, 'the same part twice is one line');
  assert.deepEqual([part('stator').specs.supply, part('stator').specs.technology], ['Make', 'AC induction']);

  const result = applyItemPlan(data, plan, '2026-12-23', ids());
  assert.equal(result.product.sku, 'MDN-000001');
  assert.deepEqual(result.product.profile!.specs, { model: 'GMS Madhani', voltage: 'AC 220v' }, 'a model is added when the assistant gives none');
  assert.equal(result.created.filter(item => item.name === 'Screw M5 x 12').length, 1, 'shared by both recipes, created once');
  assert.equal(result.created.length, 7);
  assert.equal(result.recipes.length, 2);
  assert.ok(result.recipes.every(bom => bom.status === 'draft'));
  for (const bom of result.recipes) assert.equal(bomReleaseIssue(bom, result.data.items, result.data.boms, undefined, productCategories(result.data)), undefined);
  assert.ok(result.created.every(item => item.onHand === 0 && item.weightedAvgCost === 0));
  for (const key of ['stockMovements', 'journalEntries', 'productionRuns'] as const) assert.equal(result.data[key], data[key], key + ' untouched');
  assert.equal(data.items.length, 0);
});

test('items already in the catalog are reused, by code or by name', () => {
  const first = applyItemPlan(empty(), cleanItemPlan(madhani, empty()), '2026-12-23', ids()).data;
  const capacitor = first.items.find(item => item.name.startsWith('Capacitor'))!;
  const again = cleanItemPlan({ ...madhani, product: { ...madhani.product, name: 'GMS Madhani Large', specs: [spec('Model', 'GMS Madhani Large')] },
    parts: madhani.parts.map(row => row.key === 'cap' ? { ...row, name: 'Run capacitor', existingCode: capacitor.sku } : row) }, first);
  assert.ok(again.parts.every(row => row.itemId), 'every part is known');
  assert.ok(!again.parts.some(row => row.usedIn === 'stator'), 'the stator already has a recipe');
  assert.equal(again.product.specs.model, 'GMS Madhani Large');
  assert.equal(again.product.categoryId, first.productCategories!.at(-1)!.id);
  const result = applyItemPlan(first, again, '2026-12-23', (() => { let n = 100; return () => 'id-' + ++n; })());
  assert.deepEqual(result.created.map(item => item.sku), ['MDN-000002']);
  assert.equal(result.recipes.length, 1);
});

test('a plan with a wrong line names it and saves nothing', () => {
  const data = empty();
  const plan = cleanItemPlan(madhani, data);
  const edit = (key: string, change: object) => ({ ...plan, parts: plan.parts.map(row => row.key === key ? { ...row, ...change } : row) });
  assert.throws(() => applyItemPlan(data, edit('cap', { specs: { capacitance: '', voltage: '440 V' } }), '2026-12-23', ids()), /Capacitor 2.5 uF: .*capacitance/);
  assert.throws(() => applyItemPlan(data, edit('core', { quantity: 0 }), '2026-12-23', ids()), /Madhani stator core in the recipe of Madhani wound stator/);
  assert.throws(() => applyItemPlan(data, { ...plan, product: { ...plan.product, categoryPrefix: 'MTR' } }, '2026-12-23', ids()), /Product category: The prefix MTR/);
  assert.throws(() => applyItemPlan(data, edit('stator', { specs: { model: 'X', technology: 'Other', supply: 'Buy' } }), '2026-12-23', ids()), /set as bought/);
  assert.equal(data.items.length, 0);
});

test('an existing category keeps its own fields, and unusable answers are refused', () => {
  const plan = cleanItemPlan({ ...madhani, product: { name: 'Breeze 56', categoryName: 'ceiling fan',
    specs: [spec('Sweep / size', '56"'), spec('power', 'ac'), spec('technology', 'steam'), spec('Weight', '4 kg')] } }, empty());
  assert.equal(plan.product.categoryId, 'cat-fan-ceiling');
  assert.deepEqual(plan.product.specs, { model: '', size: '56"', finish: '', power: 'AC', technology: '', mount: '', features: '' });
  assert.throws(() => cleanItemPlan('sorry', empty()), /did not name a product/);
  assert.throws(() => cleanItemPlan({ product: { name: 'Thing' }, parts: [] }, empty()), /did not suggest any parts/);
});

test('removing a sub-assembly takes its parts, and a new type keeps only what fits', () => {
  const plan = cleanItemPlan(madhani, empty());
  assert.deepEqual(removePart(plan, 'stator').parts.map(row => row.key).sort(), ['cap', 'carton', 'screw']);
  const varnish = retypePart(plan.parts.find(row => row.key === 'screw')!, 'consumable.liquid');
  assert.deepEqual([varnish.unit, varnish.specs], ['L', { grade: '' }]);
});
