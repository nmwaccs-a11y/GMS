import { lockedThekaBatch } from './theka-payroll';
import type { CatalogItem, ProductionRun, ProductionScrapLine, ProductionStatus } from './erp-types';
import type { ErpSeedData } from './erp-seed';
import { documentNumber } from './procurement';

export type ProductionInput = Pick<ProductionRun, 'stage' | 'outputItemId' | 'bomId' | 'crewId' | 'crewName' |
  'plannedQty' | 'goodQty' | 'rejectQty' | 'plannedCopperKg' | 'actualCopperKg' | 'consumptionLines' | 'pieceRate' | 'notes'> & {
  editId?: string;
  correctionReason?: string;
  targetStatus: Exclude<ProductionStatus, 'reversed'>;
  scrap?: Pick<ProductionScrapLine, 'itemId' | 'quantity'>[];
};

export function nextProductionNumber(runs: ProductionRun[], stage: ProductionRun['stage'], date: string) {
  return documentNumber(stage === 'winding' ? 'WDG' : 'ASM', date, runs.map(run => run.batchNumber));
}

export function canEditProduction(run: ProductionRun) {
  return run.status === 'draft' || run.status === 'pending_approval';
}

export function productionPostingIssue(items: CatalogItem[], batch: ProductionRun): string | undefined {
  if (!(batch.pieceRate > 0)) return 'Set an effective piece rate for this model, then edit and save the batch before posting.';
  if (!Number.isSafeInteger(batch.goodQty) || batch.goodQty <= 0 ||
      !Number.isSafeInteger(batch.rejectQty) || batch.rejectQty < 0 ||
      !Number.isSafeInteger(batch.plannedQty) || batch.plannedQty <= 0) {
    return 'Enter valid whole counts and at least one accepted unit before posting.';
  }
  if (!items.some(item => item.id === batch.outputItemId) || !batch.consumptionLines.length) {
    return 'Choose an output item and check the batch materials before posting.';
  }
  const required = new Map<string, number>();
  for (const line of batch.consumptionLines) {
    if (![line.actualQty, line.extraRejectedQty].every(quantity => Number.isFinite(quantity) && quantity >= 0)) {
      return 'Check the quantities of the materials used by this batch.';
    }
    required.set(line.itemId, (required.get(line.itemId) ?? 0) + line.actualQty + line.extraRejectedQty);
  }
  for (const [id, quantity] of required) {
    const item = items.find(candidate => candidate.id === id);
    if (!item) return 'A material used by this batch is missing from the catalog.';
    if (quantity - item.onHand > 0.000001) return `There is insufficient stock of ${item.name} to post this batch.`;
  }
}

export function batchScrapLines(run: ProductionRun, items: CatalogItem[]): ProductionScrapLine[] {
  if (run.scrapLines) return run.scrapLines;
  const copper = items.find(item => item.id === 'item-scrap-cu');
  return copper && (run.recoverableScrapKg ?? 0) > 0
    ? [{ itemId: copper.id, quantity: run.recoverableScrapKg!, unit: 'kg', unitCost: run.scrapCredit / run.recoverableScrapKg! }] : [];
}

export function priceProductionScrap(items: CatalogItem[], entries: NonNullable<ProductionInput['scrap']>): ProductionScrapLine[] {
  if (new Set(entries.map(entry => entry.itemId)).size !== entries.length) throw new Error('Add each scrap item once.');
  return entries.map(({ itemId, quantity }) => {
    const item = items.find(entry => entry.id === itemId && entry.role === 'recoverable_scrap' && entry.status === 'active');
    if (!item) throw new Error('Select an active recoverable scrap item from the catalog.');
    const validQuantity = item.baseUnit === 'kg' ? Math.round(quantity * 100) / 100 === quantity : Number.isSafeInteger(quantity);
    if (!Number.isFinite(quantity) || quantity <= 0 || !validQuantity) throw new Error('Enter a valid quantity for ' + item.name + '.');
    return { itemId, quantity, unit: item.baseUnit, unitCost: item.weightedAvgCost };
  });
}

export function productionScrapValue(lines: ProductionScrapLine[]) {
  return lines.reduce((sum, line) => sum + Math.round(line.quantity * line.unitCost), 0);
}

export function productionCorrectionBase(data: ErpSeedData, run: ProductionRun, newCrewId = run.crewId) {
  if (run.status !== 'posted') throw new Error('Choose a posted batch.');
  if (lockedThekaBatch(data, run) || lockedThekaBatch(data, run, newCrewId)) {
    throw new Error('The crew has approved or paid piecework. Review payroll before changing posted output.');
  }
  const source = run.stage === 'winding' ? 'motor_winding' : 'fan_assembly';
  const moves = data.stockMovements.filter(move => move.sourceType === source && move.sourceRef === run.batchNumber);
  const journal = data.journalEntries.filter(entry => entry.category === 'production' && entry.sourceRef === run.batchNumber);
  const expected = [
    ...run.consumptionLines.map(line => ({ itemId: line.itemId, quantity: line.actualQty + line.extraRejectedQty, direction: 'out' })),
    { itemId: run.outputItemId, quantity: run.goodQty, direction: 'in' },
    ...batchScrapLines(run, data.items).map(line => ({ ...line, direction: 'in' })),
  ].filter(line => line.quantity > 0);
  const key = (line: { itemId: string; direction: string }) => line.itemId + ':' + line.direction;
  const movesByKey = new Map(moves.map(move => [key(move), move]));
  if (journal.length !== 1 || movesByKey.size !== moves.length || expected.length !== moves.filter(move => move.quantity > 0).length ||
    expected.some(line => movesByKey.get(key(line))?.quantity !== line.quantity)) {
    throw new Error('The original batch has incomplete stock or accounting history. Its posted figures cannot be corrected here.');
  }
  const items = data.items.map(item => {
    const movements = moves.filter(move => move.itemId === item.id);
    if (!movements.length) return item;
    const latest = data.stockMovements.findIndex(move => movements.includes(move));
    if (data.stockMovements.some((move, index) => move.itemId === item.id && !movements.includes(move) &&
      (index < latest || move.date > run.date))) {
      throw new Error(item.name + ' has later stock movements. Correct the downstream stock records before editing this batch.');
    }
    let onHand = item.onHand;
    let weightedAvgCost = item.weightedAvgCost;
    for (const movement of movements) {
      if (movement.direction === 'out') {
        onHand += movement.quantity;
        continue;
      }
      const remaining = Math.round((onHand - movement.quantity) * 100) / 100;
      if (remaining < 0) throw new Error('The original batch output is no longer available in stock.');
      weightedAvgCost = movement.averageCostBefore ?? (remaining > 0
        ? Math.max(0, Math.round((onHand * weightedAvgCost - movement.quantity * movement.unitCost) / remaining * 100) / 100)
        : movement.unitCost);
      onHand = remaining;
    }
    return { ...item, onHand: Math.round(onHand * 100) / 100, weightedAvgCost };
  });
  return { journal: journal[0], data: {
    ...data, items, stockMovements: data.stockMovements.filter(move => !moves.includes(move)),
    journalEntries: data.journalEntries.filter(entry => entry !== journal[0]),
  } };
}
