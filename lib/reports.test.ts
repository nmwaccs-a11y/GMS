import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankLedger, createInitialSeedData } from './erp-seed';
import { postedProfitAndLoss } from './posted-reports';
import { applySale } from './sales';
import { applyCashbookEntry } from './finance-registers';
import { balanceSheet, balanceSide, partyLedger, monthsBetween, REPORT_CATEGORIES, REPORTS, reportById, reportCsv, runReport, type ReportContext } from './reports';

const today = '2026-12-13';
const fy = (data = createInitialSeedData()): ReportContext => ({ data, start: '2026-07-01', end: today, today });
const total = (ctx: ReportContext, id: string, key: string) => Number(runReport(reportById(id)!, ctx)!.totals?.[key] ?? NaN);
const close = (a: number, b: number, message?: string) => assert.ok(Math.abs(a - b) < 0.02, `${message ?? ''} ${a} != ${b}`);

test('every report has a category, and every built report runs on seed data and on a blank ledger', () => {
  const ids = new Set<string>();
  for (const report of REPORTS) {
    assert.ok(!ids.has(report.id), 'duplicate report id ' + report.id);
    ids.add(report.id);
    assert.ok(REPORT_CATEGORIES.some(category => category.id === report.category), report.id);
    assert.ok(report.page || report.build, report.id + ' has neither a page nor a builder');
    for (const ctx of [fy(), fy(createBlankLedger())]) {
      const result = runReport(report, ctx);
      if (!report.build) continue;
      assert.ok(result, report.id);
      const keys = new Set(result.columns.map(column => column.key));
      for (const key of Object.keys(result.totals ?? {})) assert.ok(keys.has(key), `${report.id} total ${key} has no column`);
      for (const row of result.rows) assert.ok(row.id, report.id + ' row without id');
      assert.equal(new Set(result.rows.map(row => row.id)).size, result.rows.length, report.id + ' repeats a row id');
    }
  }
  for (const category of REPORT_CATEGORIES) assert.ok(REPORTS.some(report => report.category === category.id), category.id + ' is empty');
});

test('sales reports agree with each other and with the posted profit and loss', () => {
  const ctx = fy();
  const net = total(ctx, 'sales_by_customer', 'net');
  assert.ok(net > 0);
  close(total(ctx, 'sales_by_item', 'net'), net, 'by item');
  close(total(ctx, 'sales_by_city', 'net'), net, 'by city');
  close(total(ctx, 'sales_by_category', 'net'), net, 'by category');
  close(total(ctx, 'sales_by_category', 'cost'), total(ctx, 'sales_margin', 'cost'), 'category cost ties to margin cost');
  close(total(ctx, 'sales_trend', 'net'), net, 'trend');
  close(total(ctx, 'sales_margin', 'sales'), net, 'margin');
  close(total(ctx, 'sales_register', 'amount'), total(ctx, 'sales_by_customer', 'gross'), 'register');

  // Freshly posted sales (with a discount) agree with the ledger for the same period.
  const lines = [{ itemId: 'item-fan-56d', quantity: 6, unitPrice: 7450 }, { itemId: 'item-fan-56e', quantity: 3, unitPrice: 7300 }];
  const posted = applySale(createInitialSeedData(), { kind: 'invoice', date: '2026-12-05', dealerId: 'dlr-lahore', lines, discount: 750 }, 'dec-sale').data;
  const december = { data: posted, start: '2026-12-01', end: today, today };
  close(total(december, 'sales_by_customer', 'net'), 6 * 7450 + 3 * 7300 - 750, 'december');
  close(total(december, 'sales_by_item', 'net'), postedProfitAndLoss(posted, december.start, december.end).netSales, 'ledger');
  close(total(december, 'sales_margin', 'cost'), postedProfitAndLoss(posted, december.start, december.end).totalCogs, 'cogs');
});

test('expense reports match the ledger', () => {
  let data = createInitialSeedData();
  data = applyCashbookEntry(data, { kind: 'payment', cashCode: '1010', offsetCode: '6010', memo: 'WAPDA bill', date: '2026-12-02', amount: 18450.5 }, 'exp-1', today);
  data = applyCashbookEntry(data, { kind: 'payment', cashCode: '1020', offsetCode: '6020', memo: 'Rent', date: '2026-12-03', amount: 60000 }, 'exp-2', today);
  const ctx = fy(data);
  assert.ok(postedProfitAndLoss(ctx.data, ctx.start, ctx.end).operatingExpenses >= 78450.5);
  const register = runReport(reportById('expense_register')!, ctx)!;
  assert.ok(register.rows.some(row => row.values.description === 'WAPDA bill' && row.values.via === 'Cash'));
  assert.ok(register.rows.some(row => row.values.description === 'Rent' && row.values.via === 'Bank'));
  const ledger = postedProfitAndLoss(ctx.data, ctx.start, ctx.end).operatingExpenses;
  close(total(ctx, 'expenses_by_head', 'amount'), ledger, 'by head');
  close(total(ctx, 'expense_trend', 'amount'), ledger, 'trend');
  close(total(ctx, 'expense_register', 'amount'), ledger, 'register');
});

test('stock summary rolls opening + in − out to closing and ends at stock on hand', () => {
  const ctx = fy();
  const result = runReport(reportById('stock_summary')!, { ...ctx, end: '2099-12-31' })!;
  assert.ok(result.rows.length > 0);
  for (const row of result.rows) {
    const { opening, in: moved, out, closing } = row.values as Record<string, number>;
    close(opening + moved - out, closing, String(row.values.item));
    const item = ctx.data.items.find(entry => entry.id === row.id)!;
    close(closing, item.onHand, String(row.values.item) + ' on hand');
  }
});

test('trial balance and balance sheet show the same difference, and a balanced ledger has none', () => {
  const ctx = fy();
  const sheet = balanceSheet(ctx.data, today);
  close(total(ctx, 'trial_balance', 'debit') - total(ctx, 'trial_balance', 'credit'), sheet.difference, 'seed difference');

  const data = createBlankLedger();
  data.accounts = createInitialSeedData().accounts.map(account => ({ ...account, balance: 0 }));
  data.accounts.find(account => account.code === '1010')!.balance = 1000;
  data.accounts.find(account => account.code === '4010')!.balance = 1000;
  const blank = fy(data);
  assert.equal(balanceSheet(data, today).difference, 0);
  assert.equal(balanceSheet(data, today).profit, 1000);
  close(total(blank, 'trial_balance', 'debit'), 1000);
  close(total(blank, 'trial_balance', 'credit'), 1000);
  const cash = runReport(reportById('cash_flow')!, blank)!;
  assert.equal(cash.stats[0].value, 1000);
  assert.equal(cash.stats[3].value, 1000);
});

test('cash flow rolls opening cash and bank to closing', () => {
  const ctx = fy();
  const result = runReport(reportById('cash_flow')!, ctx)!;
  const [opening, moneyIn, moneyOut, closing] = result.stats.map(stat => Number(stat.value));
  close(opening + moneyIn - moneyOut, closing);
});

test('months and CSV helpers', () => {
  assert.deepEqual(monthsBetween('2026-11-15', '2027-02-01'), ['2026-11', '2026-12', '2027-01', '2027-02']);
  const csv = reportCsv({ stats: [], columns: [{ key: 'a', label: 'Name' }, { key: 'b', label: 'Amount', format: 'money' }],
    rows: [{ id: '1', values: { a: 'Lahore, "Main"', b: 1200.5 } }], totals: { b: 1200.5 } });
  assert.equal(csv, 'Name,Amount\n"Lahore, ""Main""",1200.5\nTotal,1200.5');
});

test('party ledger shows customer sales as debits, supplier bills as credits, with a running balance', () => {
  const data = applySale(createInitialSeedData(), { kind: 'invoice', date: '2026-12-05', dealerId: 'dlr-lahore',
    lines: [{ itemId: 'item-fan-56d', quantity: 2, unitPrice: 7450 }], discount: 0 }, 'ledger-sale').data;
  const all = partyLedger(data, { kind: 'customer', id: 'dlr-lahore' }, '2026-07-01', today);
  assert.ok(all.lines.length >= 2);
  let running = all.opening;
  for (const line of all.lines) {
    running = Math.round((running + line.debit - line.credit) * 100) / 100;
    close(line.balance, running, line.reference);
    assert.ok(!(line.debit && line.credit), 'a line is either a debit or a credit');
  }
  close(all.closing, all.opening + all.debit - all.credit);
  const sale = all.lines.find(line => line.date === '2026-12-05')!;
  assert.equal(sale.debit, 14900);
  assert.match(sale.details, /Sales invoice · 2 units/);
  assert.equal(balanceSide('customer', all.closing), all.closing > 0 ? 'Dr' : all.closing < 0 ? 'Cr' : '');

  // A later period starts from the earlier closing balance.
  const december = partyLedger(data, { kind: 'customer', id: 'dlr-lahore' }, '2026-12-01', today);
  close(december.opening, partyLedger(data, { kind: 'customer', id: 'dlr-lahore' }, '2026-07-01', '2026-11-30').closing);
  close(december.closing, all.closing);

  const supplierId = data.purchaseInvoices[0].supplierId;
  const supplier = partyLedger(data, { kind: 'supplier', id: supplierId }, '2026-07-01', today);
  const bill = supplier.lines.find(line => line.id === data.purchaseInvoices[0].id)!;
  assert.ok(bill.credit > 0 && bill.debit === 0);
  close(supplier.closing, supplier.opening + supplier.credit - supplier.debit);
  assert.equal(balanceSide('supplier', 100), 'Cr');
  assert.equal(balanceSide('supplier', -100), 'Dr');
});

test('a return without an invoice takes the stock cost split, even for more units than are in stock', async () => {
  const { scaleCost, costTotal } = await import('./inventory-cost');
  const shape = { materials: 600, winding: 300, assembly: 100, overhead: 0, scrap: 0, unclassified: 0 };
  const cost = scaleCost(shape, 2501);
  assert.equal(costTotal(cost), 2501);
  assert.deepEqual([cost.materials, cost.winding, cost.assembly], [1501, 750, 250]);
});
