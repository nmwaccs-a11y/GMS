import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSeedData } from './erp-seed';
import type { BomRevision, CatalogItem, ProductionRun } from './erp-types';
import { buildCatalogItem } from './item-master';
import { buildConsumption, effectiveBom } from './manufacturing-boms';
import { postProduction, reverseProduction } from './production-ledger';
import { prepareProduction } from './production-records';
import { applyStockAdjustment } from './stock-adjustments';

const date = '2026-12-09';
const index = (items: CatalogItem[]) => Object.fromEntries(items.map(item => [item.id, item]));

test('a new wire SKU gets a permanent code and rejects duplicate specifications or case-weight conversions', () => {
  const initial = createInitialSeedData().items;
  const input = {
    name: 'Pilot copper 29 SWG', baseUnit: 'kg' as const, reorderLevel: 0.125, status: 'active' as const,
    profile: { kind: 'wire' as const, subtype: 'enamelled_wire', location: 'Raw store', tracking: 'spool' as const,
      specs: { gaugeSystem: 'SWG', gauge: '29', diameter: '0.345', enamel: 'Grade 2' } },
  };
  const first = buildCatalogItem(initial, input, 'pilot-wire');
  assert.equal(first.sku, 'CU-000001');
  assert.throws(() => buildCatalogItem([...initial, first], { ...input, name: 'Same wire, another vendor' }, 'duplicate'), /already exists/);
  assert.throws(() => buildCatalogItem(initial, { ...input, baseUnit: 'pcs' }, 'wrong-unit'), /unit permitted/);
  assert.throws(() => buildCatalogItem(initial, {
    ...input, profile: { ...input.profile, purchasePack: { name: 'Spool', quantity: 15 } },
  }, 'fixed-spool'), /measured spool weights/);
});

test('two recipes use their own measured materials and stage postings never issue copper twice', () => {
  const initial = createInitialSeedData();
  const data = { ...initial, productionRuns: [], stockMovements: [], journalEntries: [] };
  const original = index(data.items);
  const secondWire: CatalogItem = { ...original['item-cu-26'], id: 'cu-aux', sku: 'CU-AUX', onHand: 10, weightedAvgCost: 3000 };
  data.items = [...data.items, secondWire];
  const motor = data.boms.find(bom => bom.parentItemId === 'item-mtr-56')!;
  const second: BomRevision = {
    ...motor, id: 'motor-r2', revision: 'R2', effectiveDate: date, lines: [
      ...motor.lines.map(line => line.unit === 'kg' ? { ...line, qtyPerParent: 0.145 } : line),
      { id: 'aux', componentItemId: 'cu-aux', unit: 'kg', qtyPerParent: 0.055, consumptionMode: 'measured_weight', allowancePct: 0 },
    ],
  };
  const bracketRecipe: BomRevision = {
    ...second, id: 'bracket-motor-r1', parentItemId: 'bracket-motor', revision: 'R1',
    lines: second.lines.map(line => line.componentItemId === 'cu-aux' ? { ...line, qtyPerParent: 0.075 } : line),
  };
  data.boms = [second, ...data.boms.map(bom => bom.id === motor.id ? { ...bom, status: 'archived' as const } : bom)];
  assert.equal(effectiveBom(data.boms, motor.parentItemId, 1, '2026-12-08')?.id, motor.id);
  assert.equal(effectiveBom(data.boms, motor.parentItemId, 1, date)?.id, second.id);
  const bracket = effectiveBom([...data.boms, bracketRecipe], 'bracket-motor', 1, date)!;
  const bracketInputs = buildConsumption(bracket, 10, index(data.items), {});
  assert.equal(bracketInputs.find(line => line.itemId === 'cu-aux')?.proposedQty, 0.75);
  const winding: ProductionRun = {
    id: 'pilot-winding', batchNumber: 'WDG-PILOT', stage: 'winding', date, outputItemId: motor.parentItemId, bomId: second.id,
    crewId: 'pilot', crewName: 'Pilot crew', plannedQty: 10, goodQty: 10, rejectQty: 0, pieceRate: 100,
    materialCost: 0, directLaborCost: 0, scrapCredit: 0, unitOutputCost: 0, status: 'posted', varianceReason: 'Scale variance',
    consumptionLines: buildConsumption(second, 10, index(data.items), {
      'item-cu-26': { issuedQty: 1.515, returnedQty: 0.05, extraRejectedQty: 0 },
      'cu-aux': { issuedQty: 0.58, returnedQty: 0.03, extraRejectedQty: 0 },
    }),
    scrapLines: [{ itemId: 'item-scrap-cu', quantity: 0.025, unit: 'kg', unitCost: 0 }],
  };
  data.employees = [...data.employees, { ...data.employees.find(row => row.earningMethod === 'theka_piece_rate')!, id: 'pilot-worker', crewId: 'pilot', crewName: 'Pilot crew' }];
  const prepared = prepareProduction(data, winding, true);
  assert.equal(prepared.plannedCopperKg, 2);
  assert.equal(prepared.actualCopperKg, 2.015);
  assert.throws(() => prepareProduction(data, { ...winding, bomId: motor.id }, true), /effective/);
  assert.throws(() => prepareProduction(data, { ...winding, varianceReason: '' }, true), /reason/);
  assert.throws(() => prepareProduction(data, { ...winding, consumptionLines: winding.consumptionLines.slice(1) }, true), /exactly/);
  const wound = postProduction(data, prepared);
  assert.equal(index(wound.items)['item-cu-26'].onHand, original['item-cu-26'].onHand - 1.465);
  assert.equal(index(wound.items)['cu-aux'].onHand, 9.45);
  assert.equal(index(wound.items)[motor.parentItemId].onHand, original[motor.parentItemId].onHand + 10);
  assert.throws(() => postProduction(wound, prepared), /already/);

  const fan = wound.boms.find(bom => bom.level === 2)!;
  const assembly: ProductionRun = {
    ...winding, id: 'pilot-assembly', batchNumber: 'ASM-PILOT', stage: 'assembly', outputItemId: fan.parentItemId,
    bomId: fan.id, goodQty: 3, plannedQty: 3, scrapLines: [],
    consumptionLines: buildConsumption(fan, 3, index(wound.items), {
      [motor.parentItemId]: { issuedQty: 3, returnedQty: 0, extraRejectedQty: 0 },
      'item-cap-25': { issuedQty: 3, returnedQty: 0, extraRejectedQty: 0 },
    }),
  };
  const readyAssembly = prepareProduction(wound, assembly, true);
  const assembled = postProduction(wound, readyAssembly);
  assert.equal(index(assembled.items)[motor.parentItemId].onHand, index(wound.items)[motor.parentItemId].onHand - 3);
  assert.equal(index(assembled.items)['item-cu-26'].onHand, index(wound.items)['item-cu-26'].onHand);
  assert.equal(index(assembled.items)[fan.parentItemId].onHand, index(wound.items)[fan.parentItemId].onHand + 3);
  const issues = assembled.stockMovements.filter(move => move.sourceRef === assembly.batchNumber && move.direction === 'out');
  assert.ok(issues.every(move => move.bomId === fan.id));
  const journal = assembled.journalEntries[0].lines;
  assert.equal(Math.round(journal.reduce((sum, line) => sum + line.debit - line.credit, 0) * 100), 0);
  assert.ok(journal.some(line => line.accountCode === '1220' && line.credit > 0));
  assert.ok(journal.some(line => line.accountCode === '1210' && line.credit > 0));
  assert.throws(() => reverseProduction(assembled, prepared, date), /later stock movements/);
  const reversed = reverseProduction(assembled, readyAssembly, date);
  assert.equal(index(reversed.items)[fan.parentItemId].onHand, index(wound.items)[fan.parentItemId].onHand);
  assert.equal(index(reversed.items)[fan.parentItemId].weightedAvgCost, index(wound.items)[fan.parentItemId].weightedAvgCost);
  assert.ok(reversed.stockMovements.some(move => move.sourceRef === assembly.batchNumber + ' (REV)'));
  assert.ok(reversed.stockMovements.some(move => move.sourceRef === assembly.batchNumber));
});

test('quality hold preserves carrying value and prevents winding from issuing unavailable stock', () => {
  const data = createInitialSeedData();
  const item = data.items.find(entry => entry.id === 'item-cu-26')!;
  const { next } = applyStockAdjustment(data, {
    itemId: item.id, direction: 'hold', quantity: item.onHand, reason: 'Pending insulation inspection',
  }, date, 'hold');
  assert.equal(index(next.items)[item.id].onHand, item.onHand);
  assert.equal(index(next.items)[item.id].heldQty, item.onHand);
  assert.equal(next.journalEntries.length, data.journalEntries.length);
  assert.throws(() => applyStockAdjustment(next, {
    itemId: item.id, direction: 'out', quantity: 0.001, reason: 'Count difference',
  }, date, 'adjust'), /available stock/);
});
