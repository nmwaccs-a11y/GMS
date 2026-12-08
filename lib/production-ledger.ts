import { productionValue } from './erp-engine';
import type { ErpSeedData } from './erp-seed';
import type { CatalogItem, JournalLine, ProductionRun, StockMovement } from './erp-types';
import { availableStock, roundQuantity } from './item-master';
import { applyJournalDelta } from './journal-balances';
import { batchScrapLines, productionCorrectionBase } from './production-records';
import { documentNumber } from './procurement';

const inventoryAccounts = {
  materials: { accountCode: '1210', accountName: 'Raw Material Inventory' },
  motors: { accountCode: '1220', accountName: 'WIP & Wound Motor Subassemblies' },
  fans: { accountCode: '1230', accountName: 'Finished Goods Inventory (Fans)' },
  scrap: { accountCode: '1240', accountName: 'Recoverable Scrap Inventory' },
  wages: { accountCode: '2110', accountName: 'Thursday Theka Payroll Payable' },
};

function receive(item: CatalogItem, quantity: number, value: number): CatalogItem {
  const onHand = roundQuantity(item.onHand + quantity, item.baseUnit);
  const newValue = item.onHand * item.weightedAvgCost + value;
  return { ...item, onHand, weightedAvgCost: Math.round(newValue / onHand * 1_000_000) / 1_000_000 };
}

export function postProduction(data: ErpSeedData, run: ProductionRun): ErpSeedData {
  if (data.stockMovements.some(move => move.productionRunId === run.id || move.sourceRef === run.batchNumber)) {
    throw new Error('This batch already has stock movements.');
  }
  const items = new Map(data.items.map(item => [item.id, item]));
  const movements: StockMovement[] = [];
  const sourceType = run.stage === 'winding' ? 'motor_winding' : 'fan_assembly';
  const move = (item: CatalogItem, direction: StockMovement['direction'], quantity: number, value: number, rate: number, notes: string, lot?: string) => {
    movements.push({
      id: 'mv-prod-' + run.id + '-' + item.id + '-' + direction,
      sourceType, date: run.date, sourceRef: run.batchNumber, productionRunId: run.id, bomId: run.bomId,
      itemId: item.id, direction, quantity, unit: item.baseUnit, unitCost: rate, totalValue: value,
      averageCostBefore: item.weightedAvgCost, notes, lot,
    });
  };

  let materials = 0;
  let motors = 0;
  for (const line of run.consumptionLines) {
    const item = items.get(line.itemId);
    if (!item) throw new Error('A batch component is missing from the catalog.');
    const quantity = roundQuantity(line.actualQty + line.extraRejectedQty, line.unit);
    if (!quantity) continue;
    if (quantity > availableStock(item) + 1e-9) throw new Error('Insufficient available stock of ' + item.name + '.');
    const value = productionValue(quantity * line.unitCost);
    if (item.role === 'subassembly') motors += value;
    else materials += value;
    items.set(item.id, { ...item, onHand: roundQuantity(item.onHand - quantity, item.baseUnit) });
    const receipt = data.stockMovements.find(move => move.itemId === item.id && move.sourceRef === line.receiptRef);
    move(item, 'out', quantity, value, line.unitCost, 'Issued to ' + run.crewName,
      receipt?.lot ? receipt.sourceRef + ' · ' + receipt.lot : line.receiptRef);
  }
  const output = items.get(run.outputItemId);
  if (!output) throw new Error('The production output is missing from the catalog.');
  const scrap = batchScrapLines(run, data.items);
  for (const line of scrap) {
    const item = items.get(line.itemId);
    if (!item) throw new Error('A scrap item is missing from the catalog.');
    const value = productionValue(line.quantity * line.unitCost);
    items.set(item.id, receive(item, line.quantity, value));
    move(item, 'in', line.quantity, value, line.unitCost, 'Recoverable scrap');
  }
  const outputValue = productionValue(materials + motors + run.directLaborCost - run.scrapCredit);
  if (outputValue < 0) throw new Error('The batch has a negative output value.');
  items.set(output.id, receive(output, run.goodQty, outputValue));
  move(output, 'in', run.goodQty, outputValue, outputValue / run.goodQty, 'Accepted production from ' + run.crewName);

  const debit = (account: keyof typeof inventoryAccounts, amount: number): JournalLine =>
    ({ ...inventoryAccounts[account], debit: productionValue(amount), credit: 0 });
  const credit = (account: keyof typeof inventoryAccounts, amount: number): JournalLine =>
    ({ ...inventoryAccounts[account], debit: 0, credit: productionValue(amount) });
  const lines = [
    debit(run.stage === 'winding' ? 'motors' : 'fans', outputValue),
    debit('scrap', run.scrapCredit), credit('materials', materials), credit('motors', motors), credit('wages', run.directLaborCost),
  ].filter(line => line.debit || line.credit);
  return withProductionJournal(data, run, items, movements, lines, run.date, false);
}

export function reverseProduction(data: ErpSeedData, run: ProductionRun, date: string): ErpSeedData {
  const original = productionCorrectionBase(data, run);
  const movements: StockMovement[] = data.stockMovements
    .filter(move => move.sourceRef === run.batchNumber && move.sourceType === (run.stage === 'winding' ? 'motor_winding' : 'fan_assembly'))
    .map(move => ({ ...move, id: move.id + '-rev', direction: move.direction === 'in' ? 'out' : 'in',
      date, sourceRef: run.batchNumber + ' (REV)', notes: 'Reversal of ' + run.batchNumber,
      productionRunId: run.id, bomId: run.bomId }));
  const lines = original.journal.lines.map(line => ({ ...line, debit: line.credit, credit: line.debit }));
  return withProductionJournal(data, run, new Map(original.data.items.map(item => [item.id, item])), movements, lines, date, true);
}

function withProductionJournal(
  data: ErpSeedData, run: ProductionRun, items: Map<string, CatalogItem>, movements: StockMovement[],
  lines: JournalLine[], date: string, reversed: boolean,
): ErpSeedData {
  const balance = productionValue(lines.reduce((sum, line) => sum + line.debit - line.credit, 0));
  if (balance !== 0) throw new Error('The production journal does not balance.');
  const entry = {
    id: 'je-prod-' + run.id + (reversed ? '-rev' : ''),
    entryNo: documentNumber('JV', date, data.journalEntries.map(journal => journal.entryNo)),
    date, sourceRef: run.batchNumber + (reversed ? ' (REV)' : ''),
    description: (reversed ? 'Reversal of ' : '') + run.batchNumber + ' · ' + run.crewName,
    category: 'production' as const, lines,
  };
  return {
    ...data, items: [...items.values()], accounts: applyJournalDelta(data.accounts, [], lines),
    stockMovements: [...movements, ...data.stockMovements], journalEntries: [entry, ...data.journalEntries],
    thekaExceptions: reversed ? data.thekaExceptions : data.thekaExceptions.map(exception =>
      exception.affectedBatch === run.batchNumber && exception.type === 'unapproved_output' ? { ...exception, resolved: true } : exception),
  };
}
