import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankLedger, type ErpSeedData } from './erp-seed';
import type { StockMovement } from './erp-types';
import { inventoryValue } from './inventory-cost';
import { buildCatalogItem, type NewItemInput } from './item-master';
import { applyPurchaseAction } from './procurement';
import { priceProductionScrap } from './production-records';
import { applySale } from './sales';
import { applyStockAdjustment } from './stock-adjustments';

const at = (date: string) => ({ at: date + 'T09:00:00Z', role: 'owner_admin' as const });
const balance = (data: ErpSeedData, code: string) => data.accounts.find(account => account.code === code)?.balance ?? 0;
const item = (data: ErpSeedData, id: string) => data.items.find(row => row.id === id)!;
const ITEMS: Record<string, NewItemInput> = {
  wire: { name: 'Copper wire', baseUnit: 'kg', status: 'active', reorderLevel: 0, profile: { kind: 'wire', subtype: 'enamelled_wire', location: 'Main store', tracking: 'spool', specs: { gaugeSystem: 'SWG', gauge: '29', diameter: '0.345', enamel: 'Grade 2' } } },
  fan: { name: 'Ceiling fan', baseUnit: 'pcs', status: 'active', reorderLevel: 0, profile: { kind: 'fan', subtype: 'finished_fan', location: 'FG', tracking: 'none', fanFamily: 'ceiling', specs: { model: 'D56', size: '56 in', finish: 'White', power: 'AC', technology: 'AC induction' } } },
  scrap: { name: 'Copper scrap', baseUnit: 'kg', status: 'active', reorderLevel: 0, profile: { kind: 'scrap', subtype: 'recyclable', location: 'Scrap yard', tracking: 'none', specs: { material: 'Copper', grade: 'Mixed' } } },
};

function ledger() {
  let data: ErpSeedData = createBlankLedger();
  for (const [id, input] of Object.entries(ITEMS)) data = { ...data, items: [...data.items, buildCatalogItem(data.items, input, id)] };
  return { ...data,
    suppliers: [{ id: 'sup', code: 'SUP-1', name: 'Copper House', city: '', phone: '', status: 'active', specialty: '', paymentTermsDays: 30, payableBalance: 0 }],
    dealers: [{ id: 'dlr', code: 'CUS-1', name: 'City Fans', city: 'Multan', phone: '', status: 'active', territory: '', creditLimit: 1e9, paymentTermsDays: 30, customerType: 'dealer', outstandingBalance: 0, overdueAmount: 0 }] } as ErpSeedData;
}
const opening = (data: ErpSeedData, itemId: string, quantity: number, rate: number) =>
  applyStockAdjustment(data, { itemId, direction: 'in', quantity, openingRate: rate, opening: true, reason: 'Opening', date: '2026-11-02' }, '2026-11-30', 'open-' + itemId).next;

test('a manual supplier return leaves stock at the rate credited, not the running average', () => {
  let data = opening(ledger(), 'wire', 50, 3000);
  data = applyPurchaseAction(data, { kind: 'direct_invoice', date: '2026-11-03', supplierId: 'sup', supplierReference: 'B1', notes: '', labor: 0, additional: 0,
    lines: [{ itemId: 'wire', quantity: 100, rate: 3300 }] }, 'bill').data;
  data = applyPurchaseAction(data, { kind: 'return', date: '2026-11-04', quantity: 50, reason: 'Wrong gauge',
    manual: { partyId: 'sup', itemId: 'wire', reference: 'OLD-BILL-1', rate: 3300 } }, 'ret').data;
  assert.equal(item(data, 'wire').weightedAvgCost, 3150);
  assert.equal(balance(data, '1210'), 315000);
  assert.equal(balance(data, '5130'), 0, 'no false gain');
});

test('a manual customer return into an empty store uses the last cost on record, not zero', () => {
  let data = opening(ledger(), 'fan', 10, 1000);
  data = applySale(data, { kind: 'invoice', date: '2026-11-03', dealerId: 'dlr', itemId: 'fan', quantity: 10, unitPrice: 5000, discount: 0 }, 'inv', at('2026-11-03')).data;
  assert.equal(item(data, 'fan').onHand, 0);
  data = applySale(data, { kind: 'return', date: '2026-11-04', quantity: 2, reason: 'Faulty',
    manual: { partyId: 'dlr', itemId: 'fan', reference: 'OLD-INV-9', rate: 5000 } }, 'sr', at('2026-11-04')).data;
  assert.equal(inventoryValue(item(data, 'fan')), 2000);
  assert.equal(balance(data, '5010'), 8000, 'cost of sales reduced by 2 × 1,000');
});

test('scrap from an empty scrap store is priced at its last cost on record', () => {
  const scrap = { ...item(ledger(), 'scrap'), onHand: 0, weightedAvgCost: 0 };
  const movements = [{ id: 'm', itemId: 'scrap', direction: 'out', quantity: 5, unitCost: 2500 } as StockMovement];
  assert.equal(priceProductionScrap([scrap], [{ itemId: 'scrap', quantity: 0.3 }], movements)[0].unitCost, 2500);
  assert.equal(priceProductionScrap([scrap], [{ itemId: 'scrap', quantity: 0.3 }])[0].unitCost, 0, 'never stocked: no credit');
});
