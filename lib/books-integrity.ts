/** Accounting and stock invariants shared by the end-to-end tests. Not a test file itself. */
import assert from 'node:assert/strict';
import type { ErpSeedData } from './erp-seed';
import { paise } from './inventory-cost';
import { partyReconciliation } from './party-ledger';
import { stockReconciliation } from './posted-reports';
import { balanceSheet } from './reports';

export const balance = (data: ErpSeedData, code: string) => data.accounts.find(account => account.code === code)?.balance ?? 0;
export const sum = (values: number[]) => values.reduce((total, value) => total + paise(value), 0) / 100;
const QUALITY: string[] = ['quality_hold', 'quality_release'];
export const creditNormal = (type: string) => ['Liability', 'Revenue', 'Equity'].includes(type);

/** Accounting and stock invariants that must hold after every posting. */
export function assertBooksIntegrity(data: ErpSeedData, step: string, date: string) {
  // 1. Every journal balances, to the paisa, and uses known accounts.
  const codes = new Set(data.accounts.map(account => account.code));
  for (const entry of data.journalEntries) {
    assert.equal(entry.lines.reduce((total, line) => total + paise(line.debit) - paise(line.credit), 0), 0, step + ': unbalanced ' + entry.sourceRef);
    for (const line of entry.lines) assert.ok(codes.has(line.accountCode), step + ': unknown account ' + line.accountCode + ' in ' + entry.sourceRef);
  }
  // 2. Each account's stored balance equals the sum of its journal lines.
  for (const account of data.accounts) {
    const net = data.journalEntries.flatMap(entry => entry.lines).filter(line => line.accountCode === account.code)
      .reduce((total, line) => total + paise(line.debit) - paise(line.credit), 0) / 100;
    assert.equal(balance(data, account.code), creditNormal(account.type) ? -net || 0 : net, step + ': account ' + account.code + ' does not match its journals');
  }
  // 3. Trial balance is zero.
  assert.equal(data.accounts.reduce((total, account) =>
    total + paise(account.balance) * (creditNormal(account.type) ? -1 : 1), 0), 0, step + ': trial balance');
  // 4. Perpetual stock: on hand equals net movements, never negative; holds within on hand.
  for (const item of data.items) {
    const moved = data.stockMovements.filter(move => move.itemId === item.id && !QUALITY.includes(move.sourceType))
      .reduce((total, move) => total + (move.direction === 'in' ? move.quantity : -move.quantity), 0);
    // Holds come from quality movements and from sales returns held for inspection, until a damage claim settles them.
    const held = data.stockMovements.filter(move => move.itemId === item.id && QUALITY.includes(move.sourceType))
      .reduce((total, move) => total + (move.sourceType === 'quality_hold' ? move.quantity : -move.quantity), 0)
      + data.stockMovements.filter(move => move.itemId === item.id && move.sourceType === 'sales_return' && !move.reversesMovementId
        && data.salesReturns?.some(row => 'mv-' + row.id === move.id && row.condition === 'quarantine' && !row.reversal)).reduce((total, move) => total + move.quantity, 0)
      - (data.damageClaims ?? []).filter(claim => claim.itemId === item.id && claim.source && claim.resolution).reduce((total, claim) => total + claim.quantity, 0);
    assert.ok(Math.abs(held - (item.heldQty ?? 0)) < 1e-6, step + ': ' + item.sku + ' hold ' + item.heldQty + ' vs hold log ' + held);
    assert.ok(Math.abs(moved - item.onHand) < 1e-6, step + ': ' + item.sku + ' on hand ' + item.onHand + ' vs movements ' + moved);
    assert.ok(item.onHand >= -1e-9, step + ': negative stock ' + item.sku);
    assert.ok((item.heldQty ?? 0) <= item.onHand + 1e-9, step + ': hold exceeds stock ' + item.sku);
    assert.ok(item.weightedAvgCost >= 0, step + ': negative cost ' + item.sku);
  }
  // 5. Stock value ties to the inventory control accounts; AR/AP sub-ledgers tie to 1100/2010.
  for (const row of stockReconciliation(data, date).accounts) assert.equal(row.difference, 0, step + ': stock vs ' + row.code);
  assert.equal(partyReconciliation(data, 'ar', date).difference, 0, step + ': receivables vs 1100');
  assert.equal(partyReconciliation(data, 'ap', date).difference, 0, step + ': payables vs 2010');
  // 6. Balance sheet balances.
  const sheet = balanceSheet(data, date) as unknown as Record<string, number>;
  if ('difference' in sheet) assert.equal(sheet.difference, 0, step + ': balance sheet difference');
  // 7. Documents: unique numbers, paid never above total.
  for (const [name, numbers] of Object.entries({
    sales: data.salesInvoices.map(row => row.invoiceNumber), purchase: data.purchaseInvoices.map(row => row.invoiceNumber),
    receipts: data.goodsReceipts.map(row => row.grnNumber), orders: data.purchaseOrders.map(row => row.poNumber),
    batches: data.productionRuns.map(row => row.batchNumber), journals: data.journalEntries.map(row => row.entryNo),
  })) assert.equal(new Set(numbers).size, numbers.length, step + ': duplicate ' + name + ' number');
  for (const invoice of [...data.salesInvoices, ...data.purchaseInvoices]) {
    assert.ok(invoice.paidAmount <= invoice.totalAmount + 0.001 && invoice.paidAmount >= 0, step + ': paid out of range ' + invoice.invoiceNumber);
  }
}

