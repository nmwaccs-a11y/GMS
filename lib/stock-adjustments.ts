import { requireOpenDate } from './accounting-controls';
import { productionValue } from './erp-engine';
import { checkStockDate, costIn, itemCost, paise, scaleCost, valueMovement } from './inventory-cost';
import type { ErpSeedData } from './erp-seed';
import type { AccountHead, JournalLine, StockMovement } from './erp-types';
import { availableStock, quantityStep, roundQuantity, stockAsset, validQuantity } from './item-master';
import { applyJournalDelta } from './journal-balances';
import { checkDate, documentNumber } from './procurement';

export type StockAdjustment = {
  itemId: string; direction: 'in' | 'out' | 'hold' | 'release'; quantity: number; reason: string; date?: string;
  opening?: boolean; openingRate?: number;
};

export function applyStockAdjustment(data: ErpSeedData, input: StockAdjustment, today: string, id: string) {
  const date = input.date ?? today;
  checkDate(date);
  requireOpenDate(data, date);
  if (date > today) throw new Error('The adjustment date cannot be in the future.');
  const item = data.items.find(entry => entry.id === input.itemId);
  if (!item) throw new Error('Choose an inventory item.');
  if (!input.reason.trim()) throw new Error('Enter a reason for the adjustment.');
  if (input.quantity <= 0 || !validQuantity(input.quantity, item.baseUnit)) {
    throw new Error('Enter a positive quantity in increments of ' + quantityStep(item.baseUnit) + ' ' + item.baseUnit + '.');
  }
  checkStockDate(data, date, [item.id]);
  const { direction, quantity } = input;
  const held = item.heldQty ?? 0;
  if ((direction === 'out' || direction === 'hold') && quantity > availableStock(item)) {
    throw new Error('The quantity exceeds available stock.');
  }
  if (direction === 'release' && quantity > held) throw new Error('The quantity exceeds stock on quality hold.');
  const quality = direction === 'hold' || direction === 'release';
  const incoming = direction === 'in' || direction === 'release';
  const needsRate = direction === 'in' && item.onHand === 0;
  const opening = input.opening === true;
  if (opening && (!needsRate || data.stockMovements.some(move => move.itemId === item.id))) {
    throw new Error('Opening stock can only be posted before the item has a movement history.');
  }
  const rate = needsRate ? input.openingRate ?? 0 : item.weightedAvgCost;
  if (needsRate && (!Number.isFinite(rate) || rate <= 0 || productionValue(rate) !== rate)) {
    throw new Error('Enter an approved unit cost before adding stock to this item.');
  }
  const reference = documentNumber(quality ? 'QH' : 'ADJ', date, data.stockMovements.map(movement => movement.sourceRef));
  const sourceType = direction === 'hold' ? 'quality_hold' : direction === 'release' ? 'quality_release' : 'scrap_adjustment';
  // A gain on stock in hand comes in at the running average and keeps the stock's split of materials and labour.
  const fixedCost = incoming && !quality
    ? needsRate ? costIn(item.role === 'raw_material' ? 'materials' : 'unclassified', paise(quantity * rate)) : scaleCost(itemCost(item), paise(quantity * rate))
    : undefined;
  const valuation = quality ? undefined : valueMovement(item, incoming ? 'in' : 'out', quantity, fixedCost);
  const value = valuation?.fields.totalValue ?? 0;
  const movement: StockMovement = {
    id: 'mv-' + id, date, itemId: item.id, direction: incoming ? 'in' : 'out',
    quantity, unit: item.baseUnit, unitCost: quality ? 0 : rate, totalValue: value,
    sourceType, sourceRef: reference, notes: input.reason.trim(), averageCostBefore: item.weightedAvgCost, ...valuation?.fields,
  };
  const items = data.items.map(entry => entry.id !== item.id ? entry : valuation?.next ?? {
    ...entry, heldQty: roundQuantity(held + (incoming ? -quantity : quantity), item.baseUnit),
  });
  const next = { ...data, items, stockMovements: [movement, ...data.stockMovements] };
  if (quality || !value) return { next, reference };
  const offset: AccountHead = opening
    ? { code: '3090', name: 'Opening Inventory Balance', type: 'Equity', balance: 0 }
    : { code: '5140', name: 'Inventory Count Variance', type: 'COGS', balance: 0 };
  const asset = stockAsset(item);
  if (!data.accounts.some(account => account.code === asset.accountCode)) throw new Error('Set up the inventory asset account before posting.');
  const lines: JournalLine[] = [
    { ...asset, debit: incoming ? value : 0, credit: incoming ? 0 : value },
    { accountCode: offset.code, accountName: offset.name, debit: incoming ? 0 : value, credit: incoming ? value : 0 },
  ];
  const accounts = data.accounts.some(account => account.code === offset.code) ? data.accounts : [...data.accounts, offset];
  return { reference, next: {
    ...next, accounts: applyJournalDelta(accounts, [], lines),
    journalEntries: [{
      id: 'je-' + id, entryNo: documentNumber('JV', date, data.journalEntries.map(entry => entry.entryNo)), date,
      sourceRef: reference, description: 'Stock adjustment · ' + item.name, category: 'adjustment' as const, lines,
    }, ...data.journalEntries],
  } };
}
