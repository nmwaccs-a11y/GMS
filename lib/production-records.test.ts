import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSeedData } from './erp-seed';
import { calculateProductionCosting } from './erp-engine';
import { batchScrapLines, nextProductionNumber, priceProductionScrap, productionScrapValue } from './production-records';

test('production allocates separate stage sequences and starts a new sequence each year', () => {
  const { productionRuns } = createInitialSeedData();
  const runs = [
    { ...productionRuns[0], batchNumber: 'WDG-2026-204' },
    { ...productionRuns[0], batchNumber: 'ASM-2026-035' },
  ];
  assert.equal(nextProductionNumber(runs, 'winding', '2026-12-06'), 'WDG-2026-205');
  assert.equal(nextProductionNumber(runs, 'assembly', '2026-12-06'), 'ASM-2026-036');
  assert.equal(nextProductionNumber(runs, 'winding', '2027-01-01'), 'WDG-2027-001');
});

test('production scrap uses each item unit and valuation while preserving legacy copper batches', () => {
  const { items, productionRuns } = createInitialSeedData();
  const copper = items.find(item => item.id === 'item-scrap-cu')!;
  const silver = { ...copper, id: 'silver', name: 'Silver Scrap', baseUnit: 'pcs' as const, weightedAvgCost: 250 };
  const catalog = [...items, silver];
  const lines = priceProductionScrap(catalog, [
    { itemId: copper.id, quantity: 1.25 },
    { itemId: silver.id, quantity: 2 },
  ]);
  assert.deepEqual(lines.map(line => line.unit), ['kg', 'pcs']);
  const value = Math.round(copper.weightedAvgCost * 1.25) + 500;
  assert.equal(productionScrapValue(lines), value);
  assert.equal(calculateProductionCosting({
    goodQty: 1, pieceRate: value + 200, consumptionLines: [], scrapValue: value,
  }).unitOutputCost, 200);
  assert.throws(() => priceProductionScrap(catalog, [{ itemId: silver.id, quantity: 0.5 }]), /valid quantity/);
  const legacy = productionRuns.find(run => run.recoverableScrapKg)!;
  assert.equal(productionScrapValue(batchScrapLines(legacy, catalog)), legacy.scrapCredit);
});
