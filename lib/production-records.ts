import { lockedThekaBatch } from './theka-payroll';
import type { CatalogItem, ProductionRun, ProductionScrapLine, ProductionStatus, StockMovement, WorkerOutput } from './erp-types';
import type { EntryCorrection } from './entry-edits';
import type { ErpSeedData } from './erp-seed';
import { documentNumber } from './procurement';
import { bomReleaseIssue, effectiveBom, standardComponentQty } from './manufacturing-boms';
import { availableStock, itemKind, roundQuantity, validQuantity } from './item-master';
import { calculateProductionCosting, productionValue } from './erp-engine';
import { lastKnownCost, valueMovement } from './inventory-cost';
import { productCategories } from './product-categories';
import { batchWorkerOutput, normalizeWorkerOutput, workerOutputIssue } from './worker-output';

export type ProductionInput = Pick<ProductionRun, 'stage' | 'outputItemId' | 'bomId' | 'crewId' | 'crewName' |
  'plannedQty' | 'goodQty' | 'rejectQty' | 'plannedCopperKg' | 'actualCopperKg' | 'consumptionLines' | 'pieceRate' | 'notes' | 'varianceReason' | 'workerOutput'> & {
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
    if (!item || item.status !== 'active') return 'A material used by this batch is missing or inactive.';
    if (quantity - availableStock(item) > 0.000001) return `There is insufficient available stock of ${item.name} to post this batch.`;
  }
}

/**
 * The batch with the accepted units each person made. A one-person crew gets every unit;
 * a larger crew must have its units entered, and they must add up to the accepted count,
 * because each person is paid for their own units.
 */
export function withWorkerOutput(data: Pick<ErpSeedData, 'employees'>, batch: ProductionRun, required: boolean): ProductionRun {
  const entered = normalizeWorkerOutput(batch.workerOutput, data.employees);
  const rows = batchWorkerOutput({ ...batch, workerOutput: entered }, data.employees);
  if (!required) return { ...batch, workerOutput: entered };
  const issue = workerOutputIssue(rows ?? [], batch.goodQty, data.employees, batch.crewId);
  if (issue) throw new Error(issue);
  return { ...batch, workerOutput: rows };
}

export function prepareProduction(data: ErpSeedData, batch: ProductionRun, posting: boolean): ProductionRun {
  batch = withWorkerOutput(data, batch, posting || batch.status === 'pending_approval');
  const { items } = data;
  const level = batch.stage === 'winding' ? 1 : 2;
  const bom = effectiveBom(data.boms, batch.outputItemId, level, batch.date);
  if (!bom || bom.id !== batch.bomId) throw new Error('Select the approved recipe effective on the batch date.');
  const issue = bomReleaseIssue(bom, items, data.boms, batch.date, productCategories(data));
  if (issue) throw new Error(issue);
  if (!Number.isSafeInteger(batch.goodQty) || batch.goodQty <= 0 || !Number.isSafeInteger(batch.rejectQty) ||
    batch.rejectQty < 0 || !Number.isSafeInteger(batch.plannedQty) || batch.plannedQty < batch.goodQty + batch.rejectQty) {
    throw new Error('Enter whole quantities and a planned count covering accepted and rejected output.');
  }
  const inputs = new Map(batch.consumptionLines.map(line => [line.itemId, line]));
  if (inputs.size !== bom.lines.length || inputs.size !== batch.consumptionLines.length) {
    throw new Error('The batch must use exactly the items on the approved recipe.');
  }
  const enteredVariance = batch.varianceReason?.trim();
  const consumptionLines = bom.lines.map(line => {
    const item = items.find(candidate => candidate.id === line.componentItemId)!;
    const entry = inputs.get(item.id);
    if (!entry || entry.unit !== item.baseUnit) throw new Error('Check the recipe item and unit for ' + item.name + '.');
    const proposedQty = standardComponentQty(line, batch.goodQty);
    const auto = line.consumptionMode === 'auto_backflush';
    const extraRejectedQty = auto ? entry.extraRejectedQty : 0;
    const issuedQty = auto ? proposedQty : entry.issuedQty;
    const returnedQty = auto ? 0 : entry.returnedQty ?? 0;
    if (!validQuantity(extraRejectedQty, item.baseUnit) || !validQuantity(returnedQty, item.baseUnit) ||
      (issuedQty !== undefined && (!validQuantity(issuedQty, item.baseUnit) || issuedQty < returnedQty)) ||
      (issuedQty === undefined && (posting || returnedQty > 0))) {
      throw new Error('Enter valid issued and returned quantities for ' + item.name + '.');
    }
    const actualQty = roundQuantity((issuedQty ?? 0) - returnedQty, item.baseUnit);
    if (posting && actualQty <= 0) throw new Error('Record a positive net quantity for ' + item.name + '.');
    if (entry.receiptRef && !data.stockMovements.some(move => move.itemId === item.id && move.direction === 'in' &&
      move.date <= batch.date && move.sourceRef === entry.receiptRef &&
      (move.sourceType === 'goods_receipt' || move.sourceType === 'motor_winding') && !move.sourceRef.endsWith(' (REV)') &&
      !data.productionRuns.some(run => run.batchNumber === move.sourceRef && run.status === 'reversed'))) {
      throw new Error('Choose a valid receipt or motor batch for ' + item.name + '.');
    }
    const allowedQty = proposedQty * (1 + line.allowancePct / 100);
    if (posting && !enteredVariance && (extraRejectedQty > 0 || (actualQty > allowedQty + 1e-9) ||
      (actualQty + 1e-9 < proposedQty && line.consumptionMode === 'actual_issue'))) {
      throw new Error('Enter a reason for the material variance on ' + item.name + '.');
    }
    const quantity = roundQuantity(actualQty + extraRejectedQty, item.baseUnit);
    const valuation = posting && quantity > 0 && quantity <= availableStock(item) ? valueMovement(item, 'out', quantity).fields : undefined;
    return { itemId: item.id, unit: item.baseUnit, proposedQty, actualQty, extraRejectedQty, issuedQty, returnedQty, receiptRef: entry.receiptRef,
      unitCost: valuation?.unitCost ?? item.weightedAvgCost, postedValue: valuation?.totalValue };
  });
  const copper = consumptionLines.filter(line => items.some(item => item.id === line.itemId && itemKind(item) === 'wire'));
  const plannedCopperKg = roundQuantity(copper.reduce((sum, line) => sum + line.proposedQty, 0), 'kg');
  const actualCopperKg = roundQuantity(copper.reduce((sum, line) => sum + line.actualQty, 0), 'kg');
  const scrapLines = priceProductionScrap(items, batchScrapLines(batch, items), data.stockMovements);
  const isCopper = (item: CatalogItem) => (item.profile?.specs.material ?? item.name).toLowerCase().includes('copper');
  const recovered = scrapLines.filter(line => line.unit === 'kg' && items.some(item => item.id === line.itemId && isCopper(item)))
    .reduce((sum, line) => sum + line.quantity, 0);
  if (posting && batch.stage === 'winding' && recovered > actualCopperKg + 1e-9) {
    throw new Error('Recovered copper cannot exceed the net weight of wire used.');
  }
  const costing = calculateProductionCosting({
    goodQty: batch.goodQty, pieceRate: batch.pieceRate, consumptionLines, scrapValue: productionScrapValue(scrapLines),
  });
  if (posting && costing.scrapCredit > costing.materialCost + costing.directLaborCost) throw new Error('Scrap value cannot exceed the batch cost.');
  const priced = { ...batch, ...costing, consumptionLines, scrapLines, varianceReason: enteredVariance,
    plannedCopperKg: level === 1 ? plannedCopperKg : undefined, actualCopperKg: level === 1 ? actualCopperKg : undefined };
  const postingIssue = posting && productionPostingIssue(items, priced);
  if (postingIssue) throw new Error(postingIssue);
  return priced;
}

export function batchScrapLines(run: ProductionRun, items: CatalogItem[]): ProductionScrapLine[] {
  if (run.scrapLines) return run.scrapLines;
  const copper = items.find(item => item.id === 'item-scrap-cu');
  return copper && (run.recoverableScrapKg ?? 0) > 0
    ? [{ itemId: copper.id, quantity: run.recoverableScrapKg!, unit: 'kg', unitCost: run.scrapCredit / run.recoverableScrapKg! }] : [];
}

export function priceProductionScrap(items: CatalogItem[], entries: NonNullable<ProductionInput['scrap']>, movements: StockMovement[] = []): ProductionScrapLine[] {
  if (new Set(entries.map(entry => entry.itemId)).size !== entries.length) throw new Error('Add each scrap item once.');
  return entries.map(({ itemId, quantity }) => {
    const item = items.find(entry => entry.id === itemId && entry.role === 'recoverable_scrap' && entry.status === 'active');
    if (!item) throw new Error('Select an active recoverable scrap item from the catalog.');
    if (quantity <= 0 || !validQuantity(quantity, item.baseUnit)) throw new Error('Enter a valid quantity for ' + item.name + '.');
    return { itemId, quantity, unit: item.baseUnit, unitCost: lastKnownCost(item, movements) };
  });
}

export function productionScrapValue(lines: ProductionScrapLine[]) {
  return productionValue(lines.reduce((sum, line) => sum + productionValue(line.quantity * line.unitCost), 0));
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
    expected.some(line => Math.abs((movesByKey.get(key(line))?.quantity ?? -1) - line.quantity) > 1e-9)) {
    throw new Error('The original batch has incomplete stock or accounting history. Its posted figures cannot be corrected here.');
  }
  const reversedPairs = new Set(data.stockMovements.flatMap(move => move.reversesMovementId ? [move.id, move.reversesMovementId] : []));
  const items = data.items.map(item => {
    const movements = moves.filter(move => move.itemId === item.id);
    if (!movements.length) return item;
    const latest = data.stockMovements.findIndex(move => movements.includes(move));
    if (data.stockMovements.some((move, index) => move.itemId === item.id && !movements.includes(move) && !reversedPairs.has(move.id) &&
      (index < latest || move.date > run.date))) {
      throw new Error(item.name + ' has later stock movements. Correct the downstream stock records before editing this batch.');
    }
    if (movements.every(move => move.cost)) {
      return movements.reduce((current, move) => valueMovement(current, move.direction === 'in' ? 'out' : 'in', move.quantity, move.cost).next, item);
    }
    let onHand = item.onHand;
    let weightedAvgCost = item.weightedAvgCost;
    for (const movement of movements) {
      if (movement.direction === 'out') {
        onHand += movement.quantity;
        continue;
      }
      const remaining = roundQuantity(onHand - movement.quantity, item.baseUnit);
      if (remaining < 0) throw new Error('The original batch output is no longer available in stock.');
      weightedAvgCost = movement.averageCostBefore ?? (remaining > 0
        ? Math.max(0, Math.round((onHand * weightedAvgCost - movement.quantity * movement.unitCost) / remaining * 100) / 100)
        : movement.unitCost);
      onHand = remaining;
    }
    return { ...item, inventoryCost: undefined, onHand: roundQuantity(onHand, item.baseUnit), weightedAvgCost };
  });
  return { journal: journal[0], data: {
    ...data, items, stockMovements: data.stockMovements.filter(move => !moves.includes(move)),
    journalEntries: data.journalEntries.filter(entry => entry !== journal[0]),
  } };
}

/**
 * Records how many accepted units each person made in a batch that is already saved or posted,
 * so the crew's Thursday pay can be handed out by units. Stock and costs do not change.
 */
export function assignWorkerOutput(data: ErpSeedData, runId: string, rows: Pick<WorkerOutput, 'employeeId' | 'goodQty'>[],
  actor: Pick<EntryCorrection, 'id' | 'at' | 'role'>): ErpSeedData {
  const run = data.productionRuns.find(entry => entry.id === runId);
  if (!run) throw new Error('This batch could not be found.');
  if (run.status === 'reversed') throw new Error('This batch was reversed, so it has no pay to hand out.');
  if (lockedThekaBatch(data, run)) throw new Error('This crew’s pay for the batch week is already approved. Reopen it on the Thursday pay page to change the units.');
  const workerOutput = normalizeWorkerOutput(rows, data.employees) ?? [];
  const issue = workerOutputIssue(workerOutput, run.goodQty, data.employees, run.crewId);
  if (issue) throw new Error(issue);
  const describe = (list?: WorkerOutput[]) => (list ?? []).map(row => `${row.employeeName} ${row.goodQty}`).join(', ') || 'Not entered';
  const correction: EntryCorrection = {
    ...actor, collection: 'productionRuns', recordId: run.id, reason: 'Units made by each person',
    before: { workerOutput: describe(run.workerOutput) }, after: { workerOutput: describe(workerOutput) },
  };
  return {
    ...data,
    productionRuns: data.productionRuns.map(entry => entry.id === run.id ? { ...entry, workerOutput } : entry),
    entryCorrections: [correction, ...(data.entryCorrections ?? [])],
  };
}
