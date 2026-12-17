import assert from 'node:assert/strict';
import test from 'node:test';
import type { CatalogItem } from './erp-types';
import { buildCatalogItem, type NewItemInput } from './item-master';
import { DEFAULT_PRODUCT_CATEGORIES, itemCategory, productCategories, saveProductCategory, type ProductCategoryInput } from './product-categories';

const washer: ProductCategoryInput = {
  name: 'Washing machine', prefix: 'wm', unit: 'pcs', location: 'Finished goods', needsMotor: true, status: 'active',
  fields: [
    { label: 'Capacity (kg)', type: 'number', required: true },
    { label: 'Type', type: 'choice', required: true, choices: ['Single tub', 'Twin tub', 'Automatic'] },
    { label: 'Colour', type: 'text', required: false },
  ],
};
const product = (categoryId: string, name: string, specs: Record<string, string>): NewItemInput => ({
  name, baseUnit: 'pcs', status: 'active', reorderLevel: 0,
  profile: { kind: 'fan', subtype: 'finished_fan', categoryId, location: 'Finished goods', tracking: 'lot', specs },
});

test('the owner adds a category; its products get its own fields and codes', () => {
  const categories = saveProductCategory({}, washer, 'cat-wm');
  assert.equal(categories.length, DEFAULT_PRODUCT_CATEGORIES.length + 1, 'the built-in fan categories are kept');
  const category = categories.find(row => row.id === 'cat-wm')!;
  assert.equal(category.prefix, 'WM');
  assert.deepEqual(category.fields.map(field => field.key), ['capacityKg', 'type', 'colour']);

  let items: CatalogItem[] = [];
  const first = buildCatalogItem(items, product('cat-wm', 'Twin tub 10 kg', { capacityKg: '10', type: 'Twin tub' }), 'w1', categories);
  items = [first];
  const second = buildCatalogItem(items, product('cat-wm', 'Automatic 8 kg', { capacityKg: '8', type: 'Automatic', colour: 'White' }), 'w2', categories);
  assert.deepEqual([first.sku, second.sku], ['WM-000001', 'WM-000002']);
  assert.equal(first.category, 'Washing machine');
  assert.equal(first.role, 'finished_good');
  assert.equal(first.profile?.fanFamily, undefined);

  assert.throws(() => buildCatalogItem(items, product('cat-wm', 'No capacity', { type: 'Twin tub' }), 'w3', categories), /capacity/i);
  assert.throws(() => buildCatalogItem(items, product('cat-wm', 'Bad capacity', { capacityKg: 'ten', type: 'Twin tub' }), 'w3', categories), /number/i);
  assert.throws(() => buildCatalogItem(items, product('cat-wm', 'Bad type', { capacityKg: '9', type: 'Top load' }), 'w3', categories), /listed option/i);
  assert.throws(() => buildCatalogItem(items, product('cat-none', 'Orphan', {}), 'w3', categories), /product category/i);
  assert.throws(() => buildCatalogItem(items, product('cat-wm', 'twin TUB 10 kg', { capacityKg: '11', type: 'Twin tub' }), 'w3', categories), /already exists/);
});

test('fans keep working: built-in categories use the fan fields and FAN codes, and older fans resolve by family', () => {
  const ceiling = DEFAULT_PRODUCT_CATEGORIES.find(row => row.fanFamily === 'ceiling')!;
  const fan = buildCatalogItem([], product(ceiling.id, 'Deluxe 56', { model: 'D56', size: '56 in', finish: 'White', power: 'AC', technology: 'AC induction' }), 'f1');
  assert.equal(fan.sku, 'FAN-000001');
  assert.equal(fan.profile?.fanFamily, 'ceiling', 'fan family still set for screens that filter by it');
  const legacy = { ...fan, profile: { ...fan.profile!, categoryId: undefined } } as CatalogItem;
  assert.equal(itemCategory(legacy, productCategories({}))?.id, ceiling.id);
  const byFamily = buildCatalogItem([], { ...product('', 'Old way', { model: 'X', size: '48', finish: 'Brown', power: 'AC', technology: 'AC induction' }),
    profile: { kind: 'fan', subtype: 'finished_fan', fanFamily: 'pedestal', location: 'FG', tracking: 'lot', specs: { model: 'X', size: '48', finish: 'Brown', power: 'AC', technology: 'AC induction' } } }, 'f2');
  assert.equal(byFamily.profile?.categoryId, 'cat-fan-pedestal');
});

test('category rules', () => {
  assert.throws(() => saveProductCategory({}, { ...washer, prefix: 'MTR' }, 'x'), /another item type/);
  assert.throws(() => saveProductCategory({}, { ...washer, prefix: 'W' }, 'x'), /2 to 5 letters/);
  assert.throws(() => saveProductCategory({}, { ...washer, name: 'ceiling FAN' }, 'x'), /already exists/);
  assert.throws(() => saveProductCategory({}, { ...washer, fields: [{ label: 'Type', type: 'choice', required: true, choices: ['One'] }] }, 'x'), /two choices/);
  assert.throws(() => saveProductCategory({}, { ...washer, fields: [{ label: 'Size', type: 'text', required: true }, { label: 'size', type: 'text', required: false }] }, 'x'), /different label/);
  const list = saveProductCategory({}, washer, 'cat-wm');
  const renamed = saveProductCategory({ productCategories: list }, { ...washer, fields: [{ key: 'capacityKg', label: 'Drum capacity (kg)', type: 'number', required: true }] }, 'cat-wm');
  assert.equal(renamed.find(row => row.id === 'cat-wm')!.fields[0].key, 'capacityKg', 'renaming a field keeps its stored key');
  const fanEdit = saveProductCategory({ productCategories: list }, { ...DEFAULT_PRODUCT_CATEGORIES[0], name: 'Ceiling fans' }, DEFAULT_PRODUCT_CATEGORIES[0].id);
  assert.equal(fanEdit[0].fanFamily, 'ceiling', 'editing a fan category keeps its fan family link');
});
