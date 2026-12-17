import assert from 'node:assert/strict';
import test from 'node:test';
import type { BomRevision, CatalogItem } from './erp-types';
import { buildCatalogItem, isWoundItem, type NewItemInput } from './item-master';
import { bomReleaseIssue } from './manufacturing-boms';
import { saveProductCategory } from './product-categories';

const categories = [
  ...saveProductCategory({}, { name: 'Washing machine', prefix: 'WM', unit: 'pcs', location: 'Finished goods', needsMotor: true, status: 'active',
    fields: [{ label: 'Capacity (kg)', type: 'number', required: true }] }, 'cat-wm'),
].concat(saveProductCategory({}, { name: 'Room heater', prefix: 'HTR', unit: 'pcs', location: 'Finished goods', needsMotor: false, status: 'active',
  fields: [{ label: 'Fuel', type: 'choice', required: true, choices: ['Gas', 'Electric'] }] }, 'cat-htr').filter(entry => entry.id === 'cat-htr'));

const input = (kind: NewItemInput['profile']['kind'], subtype: string, name: string, unit: NewItemInput['baseUnit'], specs: Record<string, string>, categoryId?: string): NewItemInput => ({
  name, baseUnit: unit, status: 'active', reorderLevel: 0,
  profile: { kind, subtype, categoryId, location: 'Store', tracking: 'none', specs },
});

function catalog() {
  const items: CatalogItem[] = [];
  const add = (id: string, value: NewItemInput) => { const item = buildCatalogItem(items, value, id, categories); items.push(item); return item; };
  return {
    items,
    washer: add('wm', input('fan', 'finished_fan', 'Twin tub 10 kg', 'pcs', { capacityKg: '10' }, 'cat-wm')),
    heater: add('htr', input('fan', 'finished_fan', 'Gas heater', 'pcs', { fuel: 'Gas' }, 'cat-htr')),
    motor: add('mtr', input('motor', 'complete_motor', 'Washer motor', 'pcs', { model: 'WM1', technology: 'AC induction', supply: 'Make' })),
    drum: add('drum', input('motor', 'sub_assembly', 'Drum unit', 'pcs', { model: 'DR1', supply: 'Make' })),
    wire: add('wire', input('wire', 'enamelled_wire', 'Copper 29', 'kg', { gaugeSystem: 'SWG', gauge: '29', diameter: '0.35', enamel: 'G2' })),
    sheet: add('sheet', input('component', 'housing', 'Drum sheet', 'pcs', { grade: 'SS 304' })),
    burner: add('burner', input('component', 'other', 'Burner plate', 'pcs', { grade: 'Cast iron' })),
  };
}

const bom = (parentItemId: string, level: 1 | 2, components: [string, number, BomRevision['lines'][number]['unit']?][]): BomRevision => ({
  id: 'b-' + parentItemId, code: 'BOM', parentItemId, level, revision: 'R1', status: 'draft', effectiveDate: '2026-12-01', notes: '',
  lines: components.map(([componentItemId, qtyPerParent, unit = 'pcs'], index) => ({
    id: 'l' + index, componentItemId, qtyPerParent, unit, allowancePct: 0,
    consumptionMode: unit === 'kg' ? 'measured_weight' : 'auto_backflush',
  })),
});

test('only wound motors and stators must use winding wire', () => {
  const { items, motor, drum } = catalog();
  assert.equal(isWoundItem(motor), true);
  assert.equal(isWoundItem(drum), false);
  assert.match(bomReleaseIssue(bom(motor.id, 1, [['sheet', 1]]), items, [], undefined, categories) ?? '', /winding wire/);
  assert.equal(bomReleaseIssue(bom(motor.id, 1, [['sheet', 1], ['wire', 0.5, 'kg']]), items, [], undefined, categories), undefined);
  assert.equal(bomReleaseIssue(bom(drum.id, 1, [['sheet', 2]]), items, [], undefined, categories), undefined, 'a drum unit needs no wire');
});

test('only products in a category with a motor must use a sub-assembly', () => {
  const { items, washer, heater } = catalog();
  assert.match(bomReleaseIssue(bom(washer.id, 2, [['sheet', 1]]), items, [], undefined, categories) ?? '', /motor or sub-assembly used by this washing machine/);
  assert.equal(bomReleaseIssue(bom(washer.id, 2, [['sheet', 1], ['drum', 1]]), items, [], undefined, categories), undefined, 'any sub-assembly counts');
  assert.equal(bomReleaseIssue(bom(heater.id, 2, [['burner', 1]]), items, [], undefined, categories), undefined, 'a gas heater needs no motor');
  assert.match(bomReleaseIssue(bom(heater.id, 2, [['wire', 1, 'kg']]), items, [], undefined, categories) ?? '', /compatible component/,
    'wire still cannot go straight into a finished product');
});
