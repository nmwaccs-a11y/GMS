import { requireOpenDate } from './accounting-controls';
import { productionValue } from './erp-engine';
import type { ErpSeedData } from './erp-seed';
import type { CatalogItem, JournalLine, ProductionRun, StockMovement } from './erp-types';
import { availableStock, roundQuantity } from './item-master';
import { addCost, checkStockDate, costIn, costTotal, paise, valueMovement, zeroCost } from './inventory-cost';
import { applyJournalDelta } from './journal-balances';
import { batchScrapLines, productionCorrectionBase, productionPostingIssue, productionScrapValue } from './production-records';
import { documentNumber } from './procurement';

const inventoryAccounts = {
  materials: { accountCode: '1210', accountName: 'Raw Material Inventory' },
  motors: { accountCode: '1220', accountName: 'WIP & Sub-assemblies' },
  fans: { accountCode: '1230', accountName: 'Finished Goods Inventory' },
  scrap: { accountCode: '1240', accountName: 'Recoverable Scrap Inventory' },
  wages: { accountCode: '2110', accountName: 'Thursday Theka Payroll Payable' },
};

export function postProduction(data: ErpSeedData, run: ProductionRun): ErpSeedData {
  requireOpenDate(data, run.date);
  const issue = productionPostingIssue(data.items, run);
  if (issue) throw new Error(issue);
  if (run.status !== 'posted' || paise(run.directLaborCost) !== paise(run.goodQty * run.pieceRate)) {
    throw new Error('Approve the batch and confirm its piece-rate cost before posting.');
  }
  if (data.stockMovements.some(move => move.productionRunId === run.id || move.sourceRef === run.batchNumber)) {
    throw new Error('This batch already has stock movements.');
  }
  const scrap = batchScrapLines(run, data.items);
  if (productionScrapValue(scrap) !== run.scrapCredit) throw new Error('The recovery credit does not match the posted scrap lines.');
  checkStockDate(data, run.date, [run.outputItemId, ...run.consumptionLines.map(line => line.itemId), ...scrap.map(line => line.itemId)]);
  const items = new Map(data.items.map(item => [item.id, item]));
  const movements: StockMovement[] = [];
  const sourceType = run.stage === 'winding' ? 'motor_winding' : 'fan_assembly';
  const move = (item: CatalogItem, direction: StockMovement['direction'], quantity: number, valuation: ReturnType<typeof valueMovement>, notes: string, lot?: string) => {
    items.set(item.id, valuation.next);
    movements.push({
      id: 'mv-prod-' + run.id + '-' + item.id + '-' + direction,
      sourceType, date: run.date, sourceRef: run.batchNumber, productionRunId: run.id, bomId: run.bomId,
      itemId: item.id, direction, quantity, unit: item.baseUnit, ...valuation.fields, notes, lot,
    });
  };

  let materials = 0;
  let motors = 0;
  let batchCost = zeroCost();
  for (const line of run.consumptionLines) {
    const item = items.get(line.itemId);
    if (!item) throw new Error('A batch component is missing from the catalog.');
    const quantity = roundQuantity(line.actualQty + line.extraRejectedQty, line.unit);
    if (!quantity) continue;
    if (quantity > availableStock(item) + 1e-9) throw new Error('Insufficient available stock of ' + item.name + '.');
    const valuation = valueMovement(item, 'out', quantity);
    const value = valuation.fields.totalValue;
    batchCost = addCost(batchCost, valuation.fields.cost);
    if (item.role === 'subassembly') motors += value;
    else materials += value;
    const receipt = data.stockMovements.find(move => move.itemId === item.id && move.sourceRef === line.receiptRef);
    move(item, 'out', quantity, valuation, 'Issued to ' + run.crewName,
      receipt?.lot ? receipt.sourceRef + ' · ' + receipt.lot : line.receiptRef);
  }
  if (paise(materials + motors) !== paise(run.materialCost)) throw new Error('Batch material costs changed. Review and reprice the batch before posting.');
  const output = items.get(run.outputItemId);
  if (!output) throw new Error('The production output is missing from the catalog.');
  for (const line of scrap) {
    const item = items.get(line.itemId);
    if (!item) throw new Error('A scrap item is missing from the catalog.');
    const value = productionValue(line.quantity * line.unitCost);
    move(item, 'in', line.quantity, valueMovement(item, 'in', line.quantity, costIn('unclassified', paise(value))), 'Recoverable scrap');
  }
  batchCost = addCost(batchCost, costIn(run.stage, paise(run.directLaborCost)));
  batchCost = addCost(batchCost, costIn('scrap', -paise(run.scrapCredit)));
  const outputValue = costTotal(batchCost) / 100;
  if (outputValue < 0) throw new Error('The batch has a negative output value.');
  move(output, 'in', run.goodQty, valueMovement(output, 'in', run.goodQty, batchCost), 'Accepted production from ' + run.crewName);

  const debit = (account: keyof typeof inventoryAccounts, amount: number): JournalLine =>
    ({ ...inventoryAccounts[account], debit: productionValue(amount), credit: 0 });
  const credit = (account: keyof typeof inventoryAccounts, amount: number): JournalLine =>
    ({ ...inventoryAccounts[account], debit: 0, credit: productionValue(amount) });
  const lines = [
    debit(run.stage === 'winding' ? 'motors' : 'fans', outputValue),
    debit('scrap', run.scrapCredit), credit('materials', materials), credit('motors', motors), credit('wages', run.directLaborCost),
  ].filter(line => line.debit || line.credit);
  return withProductionJournal(data, run, items, movements.reverse(), lines, run.date, false);
}

export function reverseProduction(data: ErpSeedData, run: ProductionRun, date: string, reason?: string): ErpSeedData {
  requireOpenDate(data, date);
  const sourceMoves = data.stockMovements
    .filter(move => move.sourceRef === run.batchNumber && move.sourceType === (run.stage === 'winding' ? 'motor_winding' : 'fan_assembly'));
  if (data.costAdjustments?.some(note => note.productionRunId === run.id ||
    note.movementChanges.some(change => sourceMoves.some(move => move.id === change.movementId) && Object.values(change.cost).some(Boolean)))) {
    throw new Error('This batch has linked cost adjustments. Finance must review the adjustment chain before reversing it.');
  }
  const original = productionCorrectionBase(data, run);
  const items = new Map(data.items.map(item => [item.id, item]));
  const traced = sourceMoves.every(move => move.cost);
  checkStockDate(data, date, sourceMoves.map(move => move.itemId));
  const movements = sourceMoves.map(move => {
    const direction = move.direction === 'in' ? 'out' as const : 'in' as const;
    if (move.cost && data.costAdjustments?.some(note => note.movementChanges.some(change => change.movementId === move.id && Object.values(change.cost).some(Boolean)))) {
      throw new Error("This batch has linked cost adjustments. Finance must review the adjustment chain before reversing it.");
    }
    const valuation = traced ? valueMovement(items.get(move.itemId)!, direction, move.quantity, move.cost) : undefined;
    if (valuation) items.set(move.itemId, valuation.next);
    return { ...move, ...valuation?.fields, id: move.id + '-rev', reversesMovementId: move.id,
      direction, date, sourceRef: run.batchNumber + ' (REV)', notes: reason?.trim() || 'Reversal of ' + run.batchNumber };
  }).reverse();
  const lines = original.journal.lines.map(line => ({ ...line, debit: line.credit, credit: line.debit }));
  return withProductionJournal(data, run, traced ? items : new Map(original.data.items.map(item => [item.id, item])), movements, lines, date, true, original.journal.id, reason);
}

function withProductionJournal(
  data: ErpSeedData, run: ProductionRun, items: Map<string, CatalogItem>, movements: StockMovement[],
  lines: JournalLine[], date: string, reversed: boolean, reversesEntryId?: string, reason?: string,
): ErpSeedData {
  const balance = productionValue(lines.reduce((sum, line) => sum + line.debit - line.credit, 0));
  if (balance !== 0) throw new Error('The production journal does not balance.');
  const entry = {
    id: 'je-prod-' + run.id + (reversed ? '-rev' : ''),
    entryNo: documentNumber('JV', date, data.journalEntries.map(journal => journal.entryNo)),
    date, sourceRef: run.batchNumber + (reversed ? ' (REV)' : ''),
    description: (reversed ? 'Reversal of ' : '') + run.batchNumber + ' · ' + (reason?.trim() || run.crewName),
    reversesEntryId, relatedRef: reversed ? run.batchNumber : undefined,
    category: 'production' as const, lines,
  };
  return {
    ...data, items: [...items.values()], accounts: applyJournalDelta(data.accounts, [], lines),
    stockMovements: [...movements, ...data.stockMovements], journalEntries: [entry, ...data.journalEntries],
    thekaExceptions: reversed ? data.thekaExceptions : data.thekaExceptions.map(exception =>
      exception.affectedBatch === run.batchNumber && exception.type === 'unapproved_output' ? { ...exception, resolved: true } : exception),
  };
}
