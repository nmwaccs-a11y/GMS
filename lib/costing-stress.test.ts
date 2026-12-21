/**
 * Defects found by the randomised costing stress run, each pinned by a test.
 *
 * The strongest check: a purchase entered at the wrong rate and corrected later (PCA) must leave the books exactly
 * where they would be had the right rate been entered first time.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { adjustReceiptCost } from './cost-adjustments';
import { createBlankLedger, createInitialSeedData, type ErpSeedData } from './erp-seed';
import type { ProductionRun } from './erp-types';
import { costTotal, itemCost, paise } from './inventory-cost';
import { postedProfitAndLoss } from './posted-reports';
import { applyPurchaseAction } from './procurement';
import { postProduction, reverseProduction } from './production-ledger';
import { reversePosting } from './posting-reversals';
import { REPORTS, runReport } from './reports';
import { applySale } from './sales';
import { applyStockAdjustment } from './stock-adjustments';

const actor = (date: string) => ({ role: 'owner_admin' as const, at: date + 'T12:00:00Z' });
const today = '2026-12-31';

function fixture(): ErpSeedData {
  const seed = createInitialSeedData();
  return { ...createBlankLedger(), items: seed.items.map(item => ({ ...item, onHand: 0, weightedAvgCost: 0, inventoryCost: undefined })),
    suppliers: seed.suppliers.map(supplier => ({ ...supplier, payableBalance: 0 })),
    dealers: seed.dealers.map(dealer => ({ ...dealer, outstandingBalance: 0, overdueAmount: 0, creditLimit: 1e9 })) };
}

function buyCopper(data: ErpSeedData, date: string, rate: number, quantity = 100, id = 'copper-' + date) {
  return applyPurchaseAction(data, { kind: 'direct_invoice', date, supplierId: 'sup-makkah', supplierReference: 'BILL-' + id,
    notes: '', labor: 0, additional: 0, lines: [{ itemId: 'item-cu-26', quantity, rate }] }, id).data;
}

function produce(data: ErpSeedData, batch: string, stage: ProductionRun['stage'], input: string, output: string, quantity: number, rate: number, date: string) {
  const component = data.items.find(item => item.id === input)!;
  const run: ProductionRun = { id: batch, batchNumber: batch, stage, date, outputItemId: output, bomId: batch + '-bom', crewId: 'qa', crewName: 'QA',
    plannedQty: quantity, goodQty: quantity, rejectQty: 0, pieceRate: rate, directLaborCost: quantity * rate, materialCost: quantity * component.weightedAvgCost,
    consumptionLines: [{ itemId: input, proposedQty: quantity, actualQty: quantity, extraRejectedQty: 0, unit: component.baseUnit, unitCost: component.weightedAvgCost }],
    unitOutputCost: component.weightedAvgCost + rate, scrapCredit: 0, status: 'posted',
    workerOutput: [{ employeeId: 'qa-worker', employeeName: 'QA worker', goodQty: quantity }] };
  return postProduction({ ...data, productionRuns: [run, ...data.productionRuns] }, run);
}

function sell(data: ErpSeedData, id: string, date: string, quantity: number, unitPrice = 5000, taxRate?: number) {
  const result = applySale(data, { kind: 'invoice', date, dealerId: 'dlr-lahore', discount: 0, taxRate,
    lines: [{ itemId: 'item-fan-56d', quantity, unitPrice }] }, id, actor(date));
  return { reference: result.reference, data: { ...result.data, dispatches: result.data.dispatches.map(row => row.invoiceNumber === result.reference ? { ...row, status: 'delivered' as const } : row),
    salesInvoices: result.data.salesInvoices.map(row => row.invoiceNumber === result.reference ? { ...row, dispatchStatus: 'delivered' as const } : row) } };
}

const books = (data: ErpSeedData) => ({
  items: Object.fromEntries(data.items.filter(item => item.onHand || item.inventoryCost).map(item => [item.id, [item.onHand, costTotal(itemCost(item))]])),
  accounts: Object.fromEntries(data.accounts.filter(account => account.balance).map(account => [account.code, paise(account.balance)])),
});

test('a count gain and an untraced customer return follow a later purchase cost correction exactly', () => {
  // Wire bought, wound into motors, assembled and sold; then stock found on a count and two fans taken back without an invoice.
  function month(rate: number) {
    let data = buyCopper(fixture(), '2026-12-01', rate);
    data = applyStockAdjustment(data, { itemId: 'item-cu-26', direction: 'in', quantity: 7, reason: 'Found on count', date: '2026-12-02' }, today, 'gain-copper').next;
    data = produce(data, 'MOTOR-1', 'winding', 'item-cu-26', 'item-mtr-56', 60, 20, '2026-12-03');
    data = applyStockAdjustment(data, { itemId: 'item-mtr-56', direction: 'in', quantity: 3, reason: 'Found on count', date: '2026-12-03' }, today, 'gain-motor').next;
    data = produce(data, 'FAN-1', 'assembly', 'item-mtr-56', 'item-fan-56d', 40, 10, '2026-12-04');
    data = sell(data, 'sale-1', '2026-12-05', 25).data;
    data = applySale(data, { kind: 'return', date: '2026-12-06', manual: { partyId: 'dlr-lahore', itemId: 'item-fan-56d', reference: 'OLD-77', rate: 4800 },
      quantity: 2, reason: 'Old sale' }, 'manual-return', actor('2026-12-06')).data;
    return data;
  }
  const right = month(3100);
  const wrong = month(3000);
  const corrected = adjustReceiptCost(wrong, { receiptId: wrong.goodsReceipts[0].id, rate: 3100, landedCost: 0, reason: 'Agreed rate', date: '2026-12-07', role: 'owner_admin' }, 'pca').data;
  assert.deepEqual(books(corrected).items, books(right).items);
  const { 2010: payableRight, ...restRight } = books(right).accounts;
  const { 2010: payableCorrected, ...restCorrected } = books(corrected).accounts;
  assert.deepEqual(restCorrected, restRight);
  assert.equal(payableCorrected, payableRight);
  // Gains on stock in hand keep the stock's own split, so no cost of sales is left unclassified.
  const motorGain = right.stockMovements.find(move => move.sourceRef && move.itemId === 'item-mtr-56' && move.sourceType === 'scrap_adjustment')!;
  assert.equal(motorGain.cost!.unclassified, 0);
  assert.ok(motorGain.cost!.materials > 0 && motorGain.cost!.winding > 0);
  assert.equal(postedProfitAndLoss(right, '2026-12-01', today).unclassifiedCogs, 0);
});

test('a purchase cost correction passes a reversed customer return on a sale it does not reach', () => {
  let data = fixture();
  data = applyStockAdjustment(data, { itemId: 'item-fan-56d', direction: 'in', quantity: 5, openingRate: 2500, opening: true, reason: 'Opening', date: '2026-12-01' }, today, 'open-fan').next;
  const sale = sell(data, 'early-sale', '2026-12-01', 2);
  data = sale.data;
  const invoice = data.salesInvoices.find(row => row.invoiceNumber === sale.reference)!;
  // The fans made after the sale carry the copper that will be repriced; the return and its reversal come after them.
  data = buyCopper(data, '2026-12-02', 3000);
  data = produce(data, 'MOTOR-2', 'winding', 'item-cu-26', 'item-mtr-56', 10, 20, '2026-12-02');
  data = produce(data, 'FAN-2', 'assembly', 'item-mtr-56', 'item-fan-56d', 10, 10, '2026-12-03');
  const back = applySale(data, { kind: 'return', date: '2026-12-04', invoiceId: invoice.id, lineIndex: 0, quantity: 1, reason: 'Wrong model' }, 'ret', actor('2026-12-04'));
  data = back.data;
  data = reversePosting(data, { kind: 'sales_return', reference: back.reference, reason: 'Entered twice', date: '2026-12-05' }, 'rev', 'owner_admin').data;
  const corrected = adjustReceiptCost(data, { receiptId: data.goodsReceipts[0].id, rate: 3050, landedCost: 0, reason: 'Agreed rate', date: '2026-12-06', role: 'owner_admin' }, 'pca').data;
  const fans = corrected.items.find(item => item.id === 'item-fan-56d')!;
  assert.equal(costTotal(itemCost(fans)) - costTotal(itemCost(data.items.find(item => item.id === 'item-fan-56d')!)), 10 * 50 * 100);
});

test('a batch touched by a cost correction is refused for reversal with a clear message', () => {
  let data = buyCopper(fixture(), '2026-12-01', 3000);
  data = produce(data, 'MOTOR-3', 'winding', 'item-cu-26', 'item-mtr-56', 10, 20, '2026-12-02');
  data = adjustReceiptCost(data, { receiptId: data.goodsReceipts[0].id, rate: 3050, landedCost: 0, reason: 'Agreed rate', date: '2026-12-03', role: 'owner_admin' }, 'pca').data;
  const run = data.productionRuns.find(row => row.id === 'MOTOR-3')!;
  assert.throws(() => reverseProduction(data, run, '2026-12-04', 'Wrong batch'), /linked cost adjustments/);
});

test('sales reports agree with the profit and loss after price corrections on returned lines, late voids and reversed returns', () => {
  let data = buyCopper(fixture(), '2026-11-01', 3000);
  data = produce(data, 'MOTOR-4', 'winding', 'item-cu-26', 'item-mtr-56', 60, 20, '2026-11-02');
  data = produce(data, 'FAN-4', 'assembly', 'item-mtr-56', 'item-fan-56d', 60, 10, '2026-11-03');
  const first = sell(data, 'inv-1', '2026-11-10', 3, 5000, 18);
  data = first.data;
  const invoice = () => data.salesInvoices.find(row => row.invoiceNumber === first.reference)!;
  data = applySale(data, { kind: 'return', date: '2026-11-12', invoiceId: invoice().id, lineIndex: 0, quantity: 1, reason: 'Damaged box' }, 'ret-1', actor('2026-11-12')).data;
  // The price is cut after one of the three fans came back: only the two kept are re-priced.
  data = applySale(data, { kind: 'correct_invoice_details', date: '2026-12-02', invoiceId: invoice().id,
    details: { notes: '', vehicleNumber: 'LEA-1', driverName: '' }, lines: [{ quantity: 3, unitPrice: 4500 }], reason: 'Agreed rate' }, 'price-1', actor('2026-12-02')).data;
  // An unshipped invoice from November, voided in December.
  const second = applySale(data, { kind: 'invoice', date: '2026-11-20', dealerId: 'dlr-lahore', discount: 100, lines: [{ itemId: 'item-fan-56d', quantity: 4, unitPrice: 5200 }] }, 'inv-2', actor('2026-11-20'));
  data = second.data;
  // A return in November, reversed in December.
  const third = sell(data, 'inv-3', '2026-11-21', 5);
  data = third.data;
  const back = applySale(data, { kind: 'return', date: '2026-11-25', invoiceId: data.salesInvoices.find(row => row.invoiceNumber === third.reference)!.id, lineIndex: 0, quantity: 2, reason: 'Late' }, 'ret-3', actor('2026-11-25'));
  data = back.data;
  data = reversePosting(data, { kind: 'sales_return', reference: back.reference, reason: 'Not received', date: '2026-12-02' }, 'rev-3', 'owner_admin').data;
  data = applySale(data, { kind: 'void_invoice', date: '2026-12-03', invoiceId: data.salesInvoices.find(row => row.invoiceNumber === second.reference)!.id, reason: 'Wrong customer' }, 'void-2', actor('2026-12-03')).data;
  data = adjustReceiptCost(data, { receiptId: data.goodsReceipts[0].id, rate: 3040, landedCost: 0, reason: 'Agreed rate', date: '2026-12-05', role: 'owner_admin' }, 'pca').data;

  for (const [start, end] of [['2026-11-01', '2026-11-30'], ['2026-12-01', '2026-12-31'], ['2026-11-01', '2026-12-31'], ['2026-11-15', '2026-12-03']]) {
    const pnl = postedProfitAndLoss(data, start, end);
    const run = (id: string) => runReport(REPORTS.find(report => report.id === id)!, { data, start, end, today })!;
    const stat = (id: string, label: string) => Number(run(id).stats.find(entry => entry.label === label)!.value);
    for (const id of ['sales_margin', 'sales_by_category', 'sales_by_customer', 'sales_by_item']) assert.equal(stat(id, 'Net sales'), pnl.netSales, id + ' ' + start + '..' + end);
    assert.equal(stat('sales_margin', 'Cost of goods sold'), pnl.productCogs, start + '..' + end);
  }
});

test('a supplier bill rate correction updates the bill register and keeps stock value in and out as if the rate was right', () => {
  function history(rate: number) {
    let data = buyCopper(fixture(), '2026-11-02', rate);
    data = produce(data, 'WB-1', 'winding', 'item-cu-26', 'item-mtr-56', 40, 50, '2026-11-05');
    return data;
  }
  const right = history(1100);
  let wrong = history(1000);
  const receipt = wrong.goodsReceipts[0];
  wrong = adjustReceiptCost(wrong, { receiptId: receipt.id, rate: 1100, landedCost: 0, reason: 'supplier rate', date: '2026-12-10', role: 'owner_admin' }, 'pca-1').data;
  const run = (data: ErpSeedData, id: string) => runReport(REPORTS.find(report => report.id === id)!, { data, start: '2026-11-01', end: today, today })!;
  for (const id of ['purchase_register', 'stock_ledger']) {
    assert.deepEqual(run(wrong, id).stats.filter(stat => stat.label !== 'Movements'), run(right, id).stats.filter(stat => stat.label !== 'Movements'), id);
  }
  const bill = run(wrong, 'purchase_register').rows[0].values;
  assert.equal(bill.amount, 110000);
  assert.equal(bill.balance, 110000);
  assert.equal(bill.paid, 0);
});

test('a late supplier rate or selling price correction restates the month it belongs to', () => {
  // November: copper bought, wound, assembled and sold. December: other activity. The corrections are entered on 20 December.
  function history(rate: number, price: number) {
    let data = buyCopper(fixture(), '2026-11-02', rate);
    data = produce(data, 'MOTOR-N', 'winding', 'item-cu-26', 'item-mtr-56', 60, 20, '2026-11-03');
    data = produce(data, 'FAN-N', 'assembly', 'item-mtr-56', 'item-fan-56d', 40, 10, '2026-11-04');
    const sale = sell(data, 'sale-nov', '2026-11-10', 10, price);
    data = sell(sale.data, 'sale-dec', '2026-12-05', 5).data;
    return data;
  }
  const right = history(1100, 5200);
  let late = history(1000, 5000);
  late = adjustReceiptCost(late, { receiptId: late.goodsReceipts[0].id, rate: 1100, landedCost: 0, reason: 'supplier rate', date: '2026-12-20', role: 'owner_admin' }, 'pca-late').data;
  const invoice = late.salesInvoices.find(row => row.date === '2026-11-10')!;
  const fix = { kind: 'correct_invoice_details' as const, date: '2026-12-20', invoiceId: invoice.id, details: { notes: '', vehicleNumber: 'LEA-1', driverName: '' },
    lines: [{ quantity: 10, unitPrice: 5200 }], reason: 'agreed price' };
  assert.throws(() => applySale({ ...late, accountingClosedThrough: '2026-11-30' }, fix, 'closed', actor('2026-12-20')), /restates 2026-11-10.*closed through/);
  late = applySale(late, fix, 'price-late', actor('2026-12-20')).data;
  for (const [start, end] of [['2026-11-01', '2026-11-30'], ['2026-12-01', today]]) {
    assert.deepEqual(postedProfitAndLoss(late, start, end), postedProfitAndLoss(right, start, end), start);
    for (const id of ['sales_margin', 'sales_by_customer', 'sales_trend', 'stock_summary', 'trial_balance', 'balance_sheet', 'purchase_register']) {
      const report = REPORTS.find(row => row.id === id)!;
      const a = runReport(report, { data: late, start, end, today })!, b = runReport(report, { data: right, start, end, today })!;
      assert.deepEqual([a.stats, a.totals], [b.stats, b.totals], id + ' ' + start);
    }
  }
});
