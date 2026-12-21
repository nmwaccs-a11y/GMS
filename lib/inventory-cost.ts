import type { ErpSeedData } from './erp-seed';
import type { CatalogItem, InventoryCost, StockMovement } from './erp-types';
import { roundQuantity } from './item-master';

export const zeroCost = (): InventoryCost => ({ materials: 0, winding: 0, assembly: 0, overhead: 0, scrap: 0, unclassified: 0 });
const components = Object.keys(zeroCost()) as (keyof InventoryCost)[];

export function paise(amount: number) {
  const scaled = Math.abs(amount) * 100;
  const value = Math.sign(amount) * Math.round(scaled + Math.min(1e-7, scaled * Number.EPSILON));
  if (!Number.isSafeInteger(value)) throw new Error('The amount exceeds the supported accounting precision.');
  return value || 0;
}

export function costIn(component: keyof InventoryCost, value: number): InventoryCost {
  return { ...zeroCost(), [component]: value };
}

export function addCost(left: InventoryCost, right: InventoryCost, sign = 1): InventoryCost {
  const result = zeroCost();
  for (const key of components) {
    result[key] = left[key] + sign * right[key];
    if (!Number.isSafeInteger(result[key])) throw new Error('The inventory value exceeds the supported accounting precision.');
  }
  return result;
}

export function costTotal(cost: InventoryCost) {
  const total = components.reduce((sum, component) => sum + cost[component], 0);
  if (!Number.isSafeInteger(total)) throw new Error('The inventory value exceeds the supported accounting precision.');
  return total;
}

export function itemCost(item: CatalogItem) {
  return item.inventoryCost ?? costIn(item.role === 'raw_material' ? 'materials' : 'unclassified', paise(item.onHand * item.weightedAvgCost));
}

/** The running average, or with none in stock the last unit cost on record, so an empty store does not price at 0. */
export function lastKnownCost(item: CatalogItem, movements: StockMovement[]) {
  if (item.onHand > 0) return item.weightedAvgCost;
  return movements.find(move => move.itemId === item.id && move.unitCost > 0)?.unitCost ?? 0;
}

export function inventoryValue(item: CatalogItem) {
  return costTotal(itemCost(item)) / 100;
}

/** Proportional integer allocation. Taking the entire quantity always clears the entire value. */
export function allocatePaise(value: number, quantity: number, available: number, quantityScale = 1000) {
  if (!Number.isSafeInteger(value)) throw new Error('Inventory allocations require integer paise.');
  const part = Math.round(quantity * quantityScale);
  const whole = Math.round(available * quantityScale);
  if (!Number.isSafeInteger(part) || !Number.isSafeInteger(whole) || part < 0 || part > whole || whole <= 0) {
    throw new Error('The requested inventory allocation exceeds the available quantity.');
  }
  const numerator = BigInt(Math.abs(value)) * BigInt(part);
  const divisor = BigInt(whole);
  return (Math.sign(value) * Number((BigInt(2) * numerator + divisor) / (BigInt(2) * divisor))) || 0;
}

/** A cost of exactly `total` paise, split across components in the same proportions as `shape`. */
export function scaleCost(shape: InventoryCost, total: number): InventoryCost {
  const whole = costTotal(shape);
  if (whole <= 0) return costIn('unclassified', total);
  const result = zeroCost();
  let cumulative = 0;
  let allocated = 0;
  for (const component of components) {
    cumulative += shape[component];
    const share = Math.round(cumulative * total / whole);
    result[component] = share - allocated;
    allocated = share;
  }
  return result;
}

export function allocateCost(cost: InventoryCost, quantity: number, available: number): InventoryCost {
  const result = zeroCost();
  let cumulative = 0;
  let allocated = 0;
  for (const component of components) {
    cumulative += cost[component];
    const total = allocatePaise(cumulative, quantity, available);
    result[component] = total - allocated;
    allocated = total;
  }
  return result;
}

export function withInventoryCost(item: CatalogItem, quantity: number, cost: InventoryCost): CatalogItem {
  const onHand = roundQuantity(quantity, item.baseUnit);
  const total = costTotal(cost);
  if (onHand < (item.heldQty ?? 0) || total < 0 || (!onHand && components.some(key => cost[key] !== 0))) {
    throw new Error('The posting would leave an invalid quantity or inventory value for ' + item.name + '.');
  }
  return { ...item, onHand, inventoryCost: cost, weightedAvgCost: onHand ? total / 100 / onHand : 0 };
}

export function valueMovement(item: CatalogItem, direction: StockMovement['direction'], quantity: number, fixedCost?: InventoryCost) {
  const before = itemCost(item);
  const cost = fixedCost ?? allocateCost(before, quantity, item.onHand);
  const sign = direction === 'in' ? 1 : -1;
  const next = withInventoryCost(item, item.onHand + sign * quantity, addCost(before, cost, sign));
  const totalValue = costTotal(cost) / 100;
  return { next, fields: {
    unitCost: quantity ? totalValue / quantity : 0, totalValue, cost, averageCostBefore: item.weightedAvgCost,
    stockBefore: { quantity: item.onHand, cost: before }, stockAfter: { quantity: next.onHand, cost: itemCost(next) },
  } };
}

/**
 * Every stock entry a cost correction changed, with the date the change is booked: a restated correction on the
 * entry's own date, an older one on the day it was entered.
 */
export function costChangeEntries(data: Pick<ErpSeedData, 'stockMovements' | 'costAdjustments'>) {
  const moves = new Map(data.stockMovements.map(move => [move.id, move]));
  return (data.costAdjustments ?? []).flatMap(note => note.movementChanges.flatMap(change => {
    const move = moves.get(change.movementId);
    return move ? [{ note, move, cost: change.cost, date: note.restated ? move.date : note.date }] : [];
  }));
}

export function checkStockDate(data: Pick<ErpSeedData, 'stockMovements' | 'costAdjustments'>, date: string, itemIds: Iterable<string>) {
  const affected = new Set(itemIds);
  const later = data.stockMovements.find(move => affected.has(move.itemId) && move.date > date);
  if (later) throw new Error('The stock date precedes ' + later.sourceRef + ' on ' + later.date + '. Use an approved correction.');
  const laterCost = data.costAdjustments?.find(note => !note.restated && note.date > date && note.stockChanges.some(line => affected.has(line.itemId)));
  if (laterCost) throw new Error('The stock date precedes valuation adjustment ' + laterCost.number + ' on ' + laterCost.date + '.');
}
