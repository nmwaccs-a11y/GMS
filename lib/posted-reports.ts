import type { ErpSeedData } from './erp-seed';
import type { AccountHead, JournalEntry } from './erp-types';
import type { ProfitLossSummary } from './erp-engine';
import { addCost, costTotal, inventoryValue, paise, zeroCost } from './inventory-cost';
import { roundQuantity, stockAsset } from './item-master';

export function financialAccountType(types: ReadonlyMap<string, AccountHead['type']>, code: string) {
  return ['5010', '5130', '5140'].includes(code) ? 'COGS' : types.get(code);
}

export function journalProfit(entry: JournalEntry, types: ReadonlyMap<string, AccountHead['type']>) {
  let sales = 0;
  let cogs = 0;
  let expense = 0;
  for (const line of entry.lines) {
    const type = financialAccountType(types, line.accountCode);
    const debit = paise(line.debit) - paise(line.credit);
    if (type === 'Revenue') sales -= debit;
    if (type === 'COGS') cogs += debit;
    if (type === 'Expense') expense += debit;
  }
  return { sales, cogs, expense };
}

export function controlBalanceAt(data: ErpSeedData, code: string, end: string, normal: 'debit' | 'credit') {
  const account = data.accounts.find(entry => entry.code === code);
  const futureDebit = data.journalEntries.filter(entry => entry.date > end).flatMap(entry => entry.lines)
    .filter(line => line.accountCode === code).reduce((sum, line) => sum + paise(line.debit) - paise(line.credit), 0);
  return paise(account?.balance ?? 0) - (normal === 'debit' ? futureDebit : -futureDebit);
}

export function postedProfitAndLoss(data: ErpSeedData, start: string, end: string): ProfitLossSummary & { otherCogs: number; unclassifiedCogs: number } {
  const types = new Map(data.accounts.map(account => [account.code, account.type]));
  let sales = 0;
  let cogs = 0;
  let expense = 0;
  for (const entry of data.journalEntries) {
    if (entry.date < start || entry.date > end) continue;
    const movement = journalProfit(entry, types);
    sales += movement.sales;
    cogs += movement.cogs;
    expense += movement.expense;
  }
  let split = zeroCost();
  for (const move of data.stockMovements) {
    if (move.date < start || move.date > end || !move.cost || (move.sourceType !== 'sales_invoice' && move.sourceType !== 'sales_return')) continue;
    split = addCost(split, move.cost, move.direction === 'out' ? 1 : -1);
  }
  const saleMoves = new Map(data.stockMovements.filter(move => move.sourceType === 'sales_invoice' || move.sourceType === 'sales_return').map(move => [move.id, move]));
  for (const note of data.costAdjustments ?? []) {
    if (note.date < start || note.date > end) continue;
    for (const change of note.movementChanges) {
      const move = saleMoves.get(change.movementId);
      if (move) split = addCost(split, change.cost, move.direction === 'out' ? 1 : -1);
    }
  }
  const gross = sales - cogs;
  const net = gross - expense;
  return { netSales: sales / 100, totalCogs: cogs / 100, grossProfit: gross / 100, operatingExpenses: expense / 100, netProfit: net / 100,
    directMaterialCogs: split.materials / 100, directWindingLaborCogs: split.winding / 100, directAssemblyLaborCogs: split.assembly / 100,
    factoryWastageCogs: split.scrap / 100, otherCogs: split.overhead / 100, unclassifiedCogs: (cogs - costTotal(split) + split.unclassified) / 100,
    grossMarginPct: sales > 0 ? Math.round(gross / sales * 1000) / 10 : 0, netMarginPct: sales > 0 ? Math.round(net / sales * 1000) / 10 : 0 };
}

export function stockReconciliation(data: ErpSeedData, end: string) {
  const endItems = new Map(data.items.map(item => [item.id, { item, quantity: item.onHand, value: paise(inventoryValue(item)) }]));
  const future = data.stockMovements.filter(move => move.date > end && move.sourceType !== 'quality_hold' && move.sourceType !== 'quality_release');
  for (const move of future) {
    const row = endItems.get(move.itemId);
    if (!row) continue;
    const sign = move.direction === 'in' ? -1 : 1;
    row.quantity = roundQuantity(row.quantity + sign * move.quantity, row.item.baseUnit);
    row.value += sign * paise(move.totalValue);
  }
  for (const note of data.costAdjustments ?? []) {
    if (note.date <= end) continue;
    for (const change of note.stockChanges) {
      const row = endItems.get(change.itemId);
      if (row) row.value -= costTotal(change.cost);
    }
  }
  const codes = ['1210', '1220', '1230', '1240'];
  const byAccount = codes.map(code => {
    const account = data.accounts.find(entry => entry.code === code);
    const ledger = controlBalanceAt(data, code, end, 'debit');
    const stock = [...endItems.values()].filter(row => stockAsset(row.item).accountCode === code).reduce((sum, row) => sum + row.value, 0);
    return { code, name: account?.name ?? code, ledger: ledger / 100, stock: stock / 100, difference: (stock - ledger) / 100 };
  });
  return { rows: endItems, accounts: byAccount };
}
