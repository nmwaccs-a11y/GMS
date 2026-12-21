import type { ErpSeedData } from './erp-seed';
import type { AccountHead, JournalEntry } from './erp-types';
import type { ProfitLossSummary } from './erp-engine';
import { addCost, costChangeEntries, costTotal, inventoryValue, paise, zeroCost } from './inventory-cost';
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

/** Income from damage invoices: shown apart from product sales. */
export const REPAIR_INCOME_CODE = '4150';
/** Cost-of-sales accounts that are not the cost of products sold. */
const COGS_LINES = { '5130': 'productionVarianceCogs', '5140': 'countVarianceCogs', '5150': 'repairCogs' } as const;

export type PostedProfitAndLoss = ProfitLossSummary & {
  otherCogs: number;
  /** Cost of products sold (5010) that carries no material/labour split, e.g. returns of older sales. */
  unclassifiedCogs: number;
  /** Repair charges billed on damage invoices (4150). Not part of net sales. */
  repairIncome: number;
  /** Cost of products sold, net of returns (5010). */
  productCogs: number;
  productionVarianceCogs: number;
  countVarianceCogs: number;
  /** Spare parts, replacement units and write-offs on damage claims (5150). */
  repairCogs: number;
};

export function postedProfitAndLoss(data: ErpSeedData, start: string, end: string): PostedProfitAndLoss {
  const types = new Map(data.accounts.map(account => [account.code, account.type]));
  let sales = 0;
  let cogs = 0;
  let expense = 0;
  let repairIncome = 0;
  const cogsLines = { productionVarianceCogs: 0, countVarianceCogs: 0, repairCogs: 0 };
  for (const entry of data.journalEntries) {
    if (entry.date < start || entry.date > end) continue;
    const movement = journalProfit(entry, types);
    sales += movement.sales;
    cogs += movement.cogs;
    expense += movement.expense;
    for (const line of entry.lines) {
      const debit = paise(line.debit) - paise(line.credit);
      if (line.accountCode === REPAIR_INCOME_CODE) repairIncome -= debit;
      const key = COGS_LINES[line.accountCode as keyof typeof COGS_LINES];
      if (key) cogsLines[key] += debit;
    }
  }
  sales -= repairIncome;
  let split = zeroCost();
  for (const move of data.stockMovements) {
    if (move.date < start || move.date > end || !move.cost || (move.sourceType !== 'sales_invoice' && move.sourceType !== 'sales_return')) continue;
    split = addCost(split, move.cost, move.direction === 'out' ? 1 : -1);
  }
  for (const entry of costChangeEntries(data)) {
    if (entry.date < start || entry.date > end || (entry.move.sourceType !== 'sales_invoice' && entry.move.sourceType !== 'sales_return')) continue;
    split = addCost(split, entry.cost, entry.move.direction === 'out' ? 1 : -1);
  }
  // Revenue is product sales plus repair charges; margins are on that total.
  const revenue = sales + repairIncome;
  const gross = revenue - cogs;
  const net = gross - expense;
  const productCogs = cogs - cogsLines.productionVarianceCogs - cogsLines.countVarianceCogs - cogsLines.repairCogs;
  return { netSales: sales / 100, totalCogs: cogs / 100, grossProfit: gross / 100, operatingExpenses: expense / 100, netProfit: net / 100,
    repairIncome: repairIncome / 100, productCogs: productCogs / 100, productionVarianceCogs: cogsLines.productionVarianceCogs / 100,
    countVarianceCogs: cogsLines.countVarianceCogs / 100, repairCogs: cogsLines.repairCogs / 100,
    directMaterialCogs: split.materials / 100, directWindingLaborCogs: split.winding / 100, directAssemblyLaborCogs: split.assembly / 100,
    factoryWastageCogs: split.scrap / 100, otherCogs: split.overhead / 100, unclassifiedCogs: (productCogs - costTotal(split) + split.unclassified) / 100,
    grossMarginPct: revenue > 0 ? Math.round(gross / revenue * 1000) / 10 : 0, netMarginPct: revenue > 0 ? Math.round(net / revenue * 1000) / 10 : 0 };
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
  // Take back cost corrections booked after the date: restated ones by each stock entry's date, older ones by their own.
  for (const note of data.costAdjustments ?? []) {
    if (note.restated || note.date <= end) continue;
    for (const change of note.stockChanges) {
      const row = endItems.get(change.itemId);
      if (row) row.value -= costTotal(change.cost);
    }
  }
  for (const entry of costChangeEntries(data)) {
    if (!entry.note.restated || entry.date <= end || entry.move.sourceType === 'quality_hold' || entry.move.sourceType === 'quality_release') continue;
    const row = endItems.get(entry.move.itemId);
    if (row) row.value -= costTotal(entry.cost) * (entry.move.direction === 'in' ? 1 : -1);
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
