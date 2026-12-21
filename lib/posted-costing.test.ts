import assert from 'node:assert/strict';
import test from 'node:test';
import { appendJournal } from './accounting-controls';
import { adjustProductionRate, adjustReceiptCost, batchLaborCost } from './cost-adjustments';
import { postCustomerPayment, postCustomerRefund } from './customer-payments';
import { createBlankLedger, createInitialSeedData, type ErpSeedData } from './erp-seed';
import type { ProductionRun } from './erp-types';
import { inventoryValue, paise, valueMovement } from './inventory-cost';
import { agedBalances, postSupplierPayment, partyActivity, partyReconciliation, partyStatement } from './party-ledger';
import { controlBalanceAt, journalProfit, postedProfitAndLoss, stockReconciliation } from './posted-reports';
import { applyPurchaseAction } from './procurement';
import { postProduction } from './production-ledger';
import { reversePosting } from './posting-reversals';
import { applySale, customerDispatches, invoiceBalance } from './sales';
import { applyStockAdjustment } from './stock-adjustments';
import { applyCashbookEntry, cashbookDay } from './finance-registers';
import { applyThekaAction, weeklyThekaLines } from './theka-payroll';
import { REPORTS, runReport } from './reports';

const date = '2026-12-05';
const actor = { role: 'owner_admin' as const, at: date + 'T12:00:00Z' };

/** Owner capital paid into a cash or bank account, so later payments have money to come from. */
const withCapital = (data: ErpSeedData, cashCode: string, amount: number, on = '2026-12-01') =>
  applyCashbookEntry(data, { kind: 'receipt', date: on, amount, cashCode, offsetCode: '3010', memo: 'Owner capital' }, 'capital-' + cashCode + '-' + data.journalEntries.length, on);

function inventoryFixture(): ErpSeedData {
  const seed = createInitialSeedData();
  return { ...createBlankLedger(), items: seed.items.map(item => ({ ...item, onHand: 0, weightedAvgCost: 0 })),
    suppliers: seed.suppliers.map(supplier => ({ ...supplier, payableBalance: 0 })),
    dealers: seed.dealers.map(dealer => ({ ...dealer, outstandingBalance: 0, overdueAmount: 0 })) };
}

function scenario(data = inventoryFixture(), mixedOpening = false) {
  data = applyPurchaseAction(data, { kind: 'direct_invoice', date, supplierId: 'sup-makkah', supplierReference: 'FACTORY-COPPER-1',
    notes: '', labor: 0, additional: 0, lines: [{ itemId: 'item-cu-26', quantity: 100, rate: mixedOpening ? 3100 : 3000 }] }, 'purchase').data;
  function produce(batch: string, stage: ProductionRun['stage'], input: string, output: string, quantity: number, rate: number) {
    const component = data.items.find(item => item.id === input)!;
    const crewId = mixedOpening ? (stage === 'winding' ? 'crew-imran' : 'crew-asif') : 'qa';
    const run: ProductionRun = { id: batch, batchNumber: batch, stage, date, outputItemId: output, bomId: batch + '-bom', crewId, crewName: 'QA',
      plannedQty: quantity, goodQty: quantity, rejectQty: 0, pieceRate: rate, directLaborCost: quantity * rate, materialCost: quantity * component.weightedAvgCost,
      consumptionLines: [{ itemId: input, proposedQty: quantity, actualQty: quantity, extraRejectedQty: 0, unit: component.baseUnit, unitCost: component.weightedAvgCost }],
      unitOutputCost: component.weightedAvgCost + rate, scrapCredit: 0, status: 'posted',
      workerOutput: [{ employeeId: crewId + '-worker', employeeName: 'QA worker', goodQty: quantity }] };
    data = postProduction({ ...data, productionRuns: [run, ...data.productionRuns] }, run);
  }
  produce('MOTOR-QA', 'winding', 'item-cu-26', 'item-mtr-56', 60, 20);
  produce('FAN-QA', 'assembly', 'item-mtr-56', 'item-fan-56d', mixedOpening ? 32 : 30, 10);
  data = applySale(data, { kind: 'invoice', date, dealerId: 'dlr-lahore', itemId: 'item-fan-56d', quantity: mixedOpening ? 19 : 15, unitPrice: 5000, discount: 0 }, 'sale', actor).data;
  return data;
}

test('temporary cutover stock, party open items, bank, and cash roll forward exactly across the factory workflow', () => {
  const cutover = '2026-12-01';
  const close = '2026-12-10';
  let book = inventoryFixture();
  book.employees = createInitialSeedData().employees.filter(row => row.crewId === 'crew-imran' || row.crewId === 'crew-asif');
  const amounts = new Map<string, [number, number]>([
    ['item-cu-26', [20, 2500]], ['item-mtr-56', [4, 2600]], ['item-fan-56d', [6, 2710]], ['item-scrap-cu', [10, 40]],
  ]);
  for (const item of book.items) {
    const [quantity, openingRate] = amounts.get(item.id) ?? [1, 100];
    book = applyStockAdjustment(book, { itemId: item.id, direction: 'in', quantity, openingRate, opening: true,
      reason: 'Temporary verified count' }, cutover, 'opening-' + item.id).next;
  }
  const untouched = (book.items.length - amounts.size) * 100;
  const openingCustomer = { id: 'ar-opening', invoiceNumber: 'OPEN-AR', dealerId: 'dlr-lahore', date: cutover,
    dueDate: '2026-11-10', lines: [], subtotal: 12000, discount: 0, totalAmount: 12000, paidAmount: 0, totalCogs: 0,
    stockIssueRef: '', dispatchStatus: 'delivered' as const, status: 'posted' as const };
  const openingSupplier = { id: 'ap-opening', invoiceNumber: 'OPEN-AP', supplierId: 'sup-makkah', date: cutover,
    dueDate: '2026-10-01', poNumber: '', grnNumber: '', subtotal: 8000, landedCost: 0, totalAmount: 8000, paidAmount: 0,
    matchStatus: 'pending' as const, status: 'unpaid' as const };
  book = appendJournal({ ...book, salesInvoices: [openingCustomer], purchaseInvoices: [openingSupplier],
    dealers: book.dealers.map(row => row.id === openingCustomer.dealerId ? { ...row, outstandingBalance: 12000 } : row),
    suppliers: book.suppliers.map(row => row.id === openingSupplier.supplierId ? { ...row, payableBalance: 8000 } : row),
  }, { id: 'temporary-open', entryNo: 'TEMP-OPEN', sourceRef: 'TEMP-OPEN', date: cutover, category: 'adjustment', description: 'Temporary cutover',
    lines: [['1010', 20000, 0], ['1020', 100000, 0], ['1100', 12000, 0], ['2010', 0, 8000], ['3010', 0, 124000]]
      .map(([code, debit, credit]) => ({ accountCode: String(code), accountName: String(code), debit: Number(debit), credit: Number(credit) })),
  });
  assert.equal(postedProfitAndLoss(book, cutover, cutover).netProfit, 0);
  assert.equal(agedBalances(book.salesInvoices, partyActivity(book, 'ar').get(openingCustomer.dealerId)!, cutover).upTo30, 12000);
  assert.equal(agedBalances(book.purchaseInvoices, partyActivity(book, 'ap').get(openingSupplier.supplierId)!, cutover).over30, 8000);
  book = scenario(book, true);
  assert.equal(book.salesInvoices[0].totalCogs, 56190);
  book = { ...book, dispatches: book.dispatches.map(row => ({ ...row, status: 'delivered' as const })) };
  book = applySale(book, { kind: 'return', date: '2026-12-06', invoiceId: book.salesInvoices[0].id, lineIndex: 0,
    quantity: 2, reason: 'Verified return' }, 'temporary-sales-return', actor).data;
  book = adjustReceiptCost(book, { receiptId: book.goodsReceipts[0].id, rate: 3220, landedCost: 0,
    date: '2026-12-07', reason: 'Verified purchase rate', role: actor.role }, 'temporary-recost').data;
  book = postCustomerPayment(book, { dealerId: openingCustomer.dealerId, invoiceNumber: openingCustomer.invoiceNumber, amount: 7000,
    method: 'Bank Transfer', reference: 'TEMP' }, 'temporary-customer', close).next;
  book = postSupplierPayment(book, { invoiceId: openingSupplier.id, amount: 5000, method: 'Cash', date: close }, 'temporary-supplier', actor.role).data;
  book = applyCashbookEntry(book, { kind: 'payment', date: close, amount: 125.35, memo: 'Temporary expense', cashCode: '1010',
    offsetCode: '6010' }, 'temporary-exp', close);
  const payroll = weeklyThekaLines(book, close);
  assert.equal(payroll.reduce((total, line) => total + line.netPay, 0), 1520);
  const payrollActor = { ...actor, today: close, id: 'temporary-payroll' };
  book = applyThekaAction(book, { type: 'approve', payDate: close, lineIds: payroll.map(line => line.id) }, payrollActor);
  for (const [index, line] of payroll.entries()) {
    book = applyThekaAction(book, { type: 'pay', payDate: close, lineId: line.id, method: 'Cash', date: close },
      { ...payrollActor, id: 'temporary-payroll-' + index });
  }
  assert.equal(book.accounts.find(account => account.code === '2110')?.balance, 0);

  for (const cutoff of [cutover, date, '2026-12-06', '2026-12-07', close]) {
    assert.ok(stockReconciliation(book, cutoff).accounts.every(row => row.difference === 0), cutoff);
    assert.equal(partyReconciliation(book, 'ar', cutoff).difference, 0, cutoff);
    assert.equal(partyReconciliation(book, 'ap', cutoff).difference, 0, cutoff);
    assert.equal(book.accounts.reduce((sum, account) => {
      const credit = ['Liability', 'Revenue', 'Equity'].includes(account.type);
      return sum + controlBalanceAt(book, account.code, cutoff, credit ? 'credit' : 'debit') * (credit ? -1 : 1);
    }, 0), 0, cutoff);
  }
  const closing = stockReconciliation(book, close);
  assert.equal(closing.accounts.reduce((total, row) => total + paise(row.stock), 0) / 100, 348962.63 + untouched);
  assert.equal(partyReconciliation(book, 'ar', close).subtotal, 90000);
  assert.equal(partyReconciliation(book, 'ap', close).subtotal, 325000);
  assert.equal(cashbookDay(book, close, ['1010']).closing, 13354.65);
  assert.equal(cashbookDay(book, close, ['1020']).closing, 107000);
  const pnl = postedProfitAndLoss(book, cutover, close);
  assert.equal(pnl.netSales, 85000);
  assert.equal(pnl.totalCogs, 51617.37);
  assert.equal(pnl.netProfit, 33257.28);
  for (const entry of book.journalEntries) assert.equal(entry.lines.reduce((sum, line) => sum + paise(line.debit) - paise(line.credit), 0), 0, entry.sourceRef);
});

test('stock found after depletion is a count gain and cannot create a second opening balance', () => {
  const input = { itemId: 'item-cu-26', direction: 'in' as const, quantity: 2, openingRate: 15, reason: 'Test count' };
  const opened = applyStockAdjustment(inventoryFixture(), { ...input, opening: true }, date, 'first-open').next;
  const exhausted = applyStockAdjustment(opened, { ...input, direction: 'out' }, date, 'used-opening').next;
  assert.throws(() => applyStockAdjustment(exhausted, { ...input, opening: true }, date, 'second-opening'), /movement history/);
  const gain = applyStockAdjustment(exhausted, input, date, 'found-stock').next;
  assert.equal(gain.accounts.find(account => account.code === '3090')?.balance, 30);
  assert.equal(postedProfitAndLoss(gain, date, date).totalCogs, 0);
  assert.ok(stockReconciliation(gain, date).accounts.every(row => row.difference === 0));
  assert.throws(() => applyCashbookEntry(gain, { kind: 'receipt', date, amount: 10, memo: 'Bypass receipt control', cashCode: '1010',
    offsetCode: '3090' }, 'invalid-cash', date), /matching offset account/);
});

test('a later payment reversal cannot make an earlier duplicate settlement eligible', () => {
  const original = scenario();
  const later = '2026-12-08';
  const earlier = '2026-12-07';
  const invoice = original.salesInvoices[0];
  const input = { dealerId: invoice.dealerId, invoiceNumber: invoice.invoiceNumber, amount: invoice.totalAmount,
    method: 'Cash' as const, reference: '' };
  const paid = postCustomerPayment(original, input, 'first-settlement', date);
  const reversed = reversePosting(paid.next, { kind: 'customer_payment', reference: paid.reference, date: later,
    reason: 'Returned cash' }, 'cancelled-settlement', actor.role).data;
  assert.throws(() => postCustomerPayment(reversed, input, 'duplicate-historic', earlier), /settlement date precedes/);
  const settled = postCustomerPayment(reversed, input, 'valid-replacement', later).next;
  const activity = partyActivity(settled, 'ar').get(invoice.dealerId)!;
  assert.deepEqual(partyStatement(activity, later, later).lines.map(line => line.balance), [invoice.totalAmount, 0]);
  assert.equal(partyReconciliation(settled, 'ar', later).difference, 0);

  const supplierBill = original.purchaseInvoices[0];
  const supplierPayment = { invoiceId: supplierBill.id, amount: supplierBill.totalAmount, method: 'Cash' as const };
  const supplierPaid = postSupplierPayment(withCapital(original, '1010', supplierBill.totalAmount), { ...supplierPayment, date }, 'supplier-first-settlement', actor.role);
  const supplierReversed = reversePosting(supplierPaid.data, { kind: 'supplier_payment', reference: supplierPaid.reference, date: later,
    reason: 'Returned supplier transfer' }, 'supplier-payment-reversed', actor.role).data;
  assert.throws(() => postSupplierPayment(supplierReversed, { ...supplierPayment, date: earlier }, 'supplier-duplicate-historic', actor.role), /settlement date precedes/);
  assert.equal(partyReconciliation(supplierReversed, 'ap', earlier).subtotal, 0);
  assert.equal(partyReconciliation(supplierReversed, 'ap', later).subtotal, supplierBill.totalAmount);
});

test('full depletion allocates the final paise regardless of the displayed average', () => {
  const item = inventoryFixture().items.find(row => row.id === 'item-cu-26')!;
  let state = valueMovement(item, 'in', 3, { materials: 352000100, winding: 0, assembly: 0, overhead: 0, scrap: 0, unclassified: 0 }).next;
  let total = 0;
  for (let i = 0; i < 3; i++) {
    const result = valueMovement(state, 'out', 1);
    total += costTotalInPaise(result.fields.totalValue);
    state = result.next;
  }
  assert.equal(total, 352000100);
  assert.equal(state.onHand, 0);
  assert.equal(inventoryValue(state), 0);
});

test('a blank ledger starts at zero and reconciles after purchase, both production stages, sale, rate change and settlement', () => {
  const blank = createBlankLedger();
  assert.equal(blank.items.length + blank.boms.length + blank.dealers.length + blank.suppliers.length + blank.journalEntries.length, 0);
  assert.ok(stockReconciliation(blank, date).accounts.every(row => row.stock === 0 && row.ledger === 0));
  for (const side of ['ar', 'ap'] as const) {
    assert.deepEqual(partyReconciliation(blank, side, date), { subtotal: 0, control: 0, difference: 0, undatedSettlements: 0 });
  }
  const sold = scenario();
  const nextDay = '2026-12-06';
  const recosted = adjustReceiptCost(sold, { receiptId: sold.goodsReceipts[0].id, rate: 3100, landedCost: 0, date: nextDay,
    reason: 'Verified new copper rate', role: actor.role }, 'blank-copper').data;
  const received = postCustomerPayment(recosted, { dealerId: recosted.salesInvoices[0].dealerId,
    invoiceNumber: recosted.salesInvoices[0].invoiceNumber, amount: 25000, method: 'Cash', reference: '' }, 'blank-customer', nextDay).next;
  const settled = postSupplierPayment(received, { invoiceId: received.purchaseInvoices[0].id, amount: 10000, method: 'Cash', date: nextDay }, 'blank-supplier', actor.role).data;
  const inventory = stockReconciliation(settled, nextDay).accounts;
  assert.ok(inventory.every(row => row.difference === 0));
  assert.equal(inventory.reduce((sum, row) => sum + row.stock, 0), 264550);
  assert.equal(partyReconciliation(settled, 'ar', nextDay).subtotal, 50000);
  assert.equal(partyReconciliation(settled, 'ar', nextDay).difference, 0);
  assert.equal(partyReconciliation(settled, 'ap', nextDay).subtotal, 300000);
  assert.equal(partyReconciliation(settled, 'ap', nextDay).difference, 0);
  const pnl = postedProfitAndLoss(settled, date, nextDay);
  assert.equal(pnl.totalCogs, 46950);
  assert.equal(pnl.netProfit, 28050);
});

/** Corrections restate the original dates: the change in COGS over the whole history, and nothing on the day entered. */
function restatedCogs(after: ErpSeedData, before: ErpSeedData, entered: string) {
  assert.equal(postedProfitAndLoss(after, entered, entered).totalCogs, postedProfitAndLoss(before, entered, entered).totalCogs);
  return Math.round((postedProfitAndLoss(after, '2026-01-01', entered).totalCogs - postedProfitAndLoss(before, '2026-01-01', entered).totalCogs) * 100) / 100;
}

function costTotalInPaise(amount: number) {
  return Math.round(amount * 100);
}

test('late acquisition correction follows the exact sales return reversal, including a replacement return', () => {
  const sold = scenario();
  const shipped = { ...sold, dispatches: sold.dispatches.map(row => ({ ...row, status: 'delivered' as const })) };
  const returnDay = '2026-12-06';
  const action = { kind: 'return' as const, date: returnDay, invoiceId: shipped.salesInvoices[0].id, lineIndex: 0,
    quantity: 3, reason: 'Wrong quantity' };
  const first = applySale(shipped, action, 'wrong-return', actor);
  const reversed = reversePosting(first.data, { kind: 'sales_return', reference: first.reference, date: returnDay,
    reason: 'Correct return quantity' }, 'reverse-return', actor.role).data;
  const replaced = applySale(reversed, { ...action, quantity: 2 }, 'replacement-return', actor).data;
  assert.equal(customerDispatches(replaced, date, returnDay)[0].returned, 2);
  const revised = adjustReceiptCost(replaced, { receiptId: replaced.goodsReceipts[0].id, rate: 3100, landedCost: 0,
    reason: 'Late supplier price', date: '2026-12-07', role: actor.role }, 'after-return-correction').data;
  assert.equal(restatedCogs(revised, replaced, '2026-12-07'), 1300);
  assert.equal(inventoryValue(revised.items.find(item => item.id === 'item-fan-56d')!), 53210);
  assert.ok(stockReconciliation(revised, '2026-12-07').accounts.every(row => row.difference === 0));
});

test('cost changes reject a posted issue that disagrees with its own stock trace', () => {
  const original = scenario();
  const issue = original.stockMovements.find(move => move.sourceType === 'sales_invoice')!;
  const broken = { ...original, stockMovements: original.stockMovements.map(move => move === issue
    ? { ...move, cost: { ...move.cost!, materials: move.cost!.materials + 1 } } : move) };
  assert.throws(() => adjustReceiptCost(broken, { receiptId: broken.goodsReceipts[0].id, rate: 3100, landedCost: 0,
    reason: 'Late price', date: '2026-12-06', role: actor.role }, 'bad-trace'), /differs from its moving-average cost trace/);
});

test('reversing a count issue also reverses its variance when a late receipt cost flows through it', () => {
  const original = scenario();
  const adjusted = applyStockAdjustment(original, { itemId: 'item-cu-26', direction: 'out', quantity: 2, reason: 'Bad count' },
    date, 'bad-count');
  const reversed = reversePosting(adjusted.next, { kind: 'scrap_adjustment', reference: adjusted.reference, date, reason: 'Count verified' },
    'reverse-count', actor.role).data;
  const revised = adjustReceiptCost(reversed, { receiptId: reversed.goodsReceipts[0].id, rate: 3100, landedCost: 0,
    reason: 'Late supplier price', date: '2026-12-06', role: actor.role }, 'after-count-reversal').data;
  assert.equal(revised.accounts.find(account => account.code === '5140')?.balance, 0);
  assert.equal(restatedCogs(revised, reversed, '2026-12-06'), 1500);
  assert.ok(stockReconciliation(revised, '2026-12-06').accounts.every(row => row.difference === 0));
});

test('profit detail and P&L use the same account classifications and integer amounts', () => {
  const data = inventoryFixture();
  data.accounts.push({ code: '4025', name: 'Other sales', type: 'Revenue', balance: 12.34 });
  const entry = { id: 'detail', entryNo: 'JV-D', sourceRef: 'D', date, category: 'adjustment' as const, description: 'Custom accounts', lines: [
    { accountCode: '4025', accountName: 'Other sales', debit: 0, credit: 12.34 },
    { accountCode: '5110', accountName: 'Winding', debit: 4.56, credit: 0 },
    { accountCode: '1100', accountName: 'AR', debit: 7.78, credit: 0 },
  ] };
  data.journalEntries.push(entry);
  const detail = journalProfit(entry, new Map(data.accounts.map(account => [account.code, account.type])));
  const pnl = postedProfitAndLoss(data, date, date);
  assert.equal(detail.sales / 100, pnl.netSales);
  assert.equal(detail.cogs / 100, pnl.totalCogs);
  assert.equal(pnl.grossProfit, 7.78);
});

test('party reconciliation exposes missing history and respects the payment cutoff', () => {
  const first = scenario();
  const invoice = first.purchaseInvoices[0];
  const paid = postSupplierPayment(withCapital(first, '1010', 25), { invoiceId: invoice.id, date: '2026-12-06', method: 'Cash', amount: 25 }, 'reconcile-vendor', actor.role).data;
  assert.deepEqual(partyReconciliation(paid, 'ap', date), { subtotal: 300000, control: 300000, difference: 0, undatedSettlements: 0 });
  assert.equal(partyReconciliation(paid, 'ap', '2026-12-06').subtotal, 299975);
  const missing = { ...paid, purchaseInvoices: [] };
  assert.equal(partyReconciliation(missing, 'ap', date).difference, 300000);
});

test('supplier rate deltas reach raw stock, motors, fans and COGS, restating the dates they affected', () => {
  const original = scenario();
  const receiptId = original.goodsReceipts[0].id;
  const revised = adjustReceiptCost(original, { receiptId, rate: 3100, landedCost: 0, reason: 'Supplier rate change', date: '2026-12-06', role: actor.role }, 'cost-1').data;
  assert.deepEqual(revised.stockMovements, original.stockMovements);
  for (const [id, net] of [['item-cu-26', 4000], ['item-mtr-56', 3000], ['item-fan-56d', 1500]] as const) {
    assert.equal(inventoryValue(revised.items.find(item => item.id === id)!) - inventoryValue(original.items.find(item => item.id === id)!), net);
  }
  assert.equal(postedProfitAndLoss(original, date, date).totalCogs, 45450);
  assert.equal(postedProfitAndLoss(revised, date, date).totalCogs, 46950);
  assert.equal(restatedCogs(revised, original, '2026-12-06'), 1500);
  assert.equal(postedProfitAndLoss(revised, date, '2026-12-06').directAssemblyLaborCogs, 150);
  assert.equal(postedProfitAndLoss(revised, date, '2026-12-06').directWindingLaborCogs, 300);
  assert.ok(stockReconciliation(revised, date).accounts.every(row => row.difference === 0));
  assert.ok(stockReconciliation(revised, '2026-12-06').accounts.every(row => row.difference === 0));
  const second = adjustReceiptCost(revised, { receiptId, rate: 3000, landedCost: 0, reason: 'Restore rate', date: '2026-12-07', role: actor.role }, 'cost-2').data;
  assert.equal(postedProfitAndLoss(second, date, '2026-12-07').totalCogs, 45450);
  assert.deepEqual(second.items.map(inventoryValue), original.items.map(inventoryValue));
  assert.throws(() => adjustReceiptCost({ ...second, accountingClosedThrough: '2026-12-07' },
    { receiptId, rate: 3200, landedCost: 0, reason: 'Closed period', date: '2026-12-07', role: actor.role }, 'closed'), /closed through/);
});

test('posted selling price corrections change AR and revenue, preserve the original, and unwind with cancellation', () => {
  const original = scenario();
  const invoice = original.salesInvoices[0];
  const revised = applySale(original, { kind: 'correct_invoice_details', date: '2026-12-06', invoiceId: invoice.id,
    lines: [{ quantity: 15, unitPrice: 4800 }], reason: 'Dealer agreement', details: { notes: '', vehicleNumber: '', driverName: '' } }, 'price', actor).data;
  assert.equal(revised.salesInvoices[0].totalAmount, 75000);
  assert.equal(invoiceBalance(revised, revised.salesInvoices[0]), 72000);
  assert.deepEqual(revised.items, original.items);
  assert.deepEqual(revised.stockMovements, original.stockMovements);
  assert.equal(postedProfitAndLoss(revised, date, '2026-12-06').totalCogs, 45450);
  const cancelled = applySale(revised, { kind: 'void_invoice', date: '2026-12-07', invoiceId: invoice.id, reason: 'Unshipped order cancelled' }, 'void', actor).data;
  assert.equal(invoiceBalance(cancelled, cancelled.salesInvoices[0]), 0);
  assert.equal(postedProfitAndLoss(cancelled, date, '2026-12-07').totalCogs, 0);
  assert.equal(postedProfitAndLoss(cancelled, date, '2026-12-07').netSales, 0);
  assert.ok(stockReconciliation(cancelled, '2026-12-07').accounts.every(row => row.difference === 0));
  assert.throws(() => applySale(cancelled, { kind: 'void_invoice', date: '2026-12-07', invoiceId: invoice.id, reason: 'Repeat' }, 'void-2', actor));
});

test('supplier payment changes the party statement starting on its own posting date', () => {
  const original = scenario();
  const invoice = original.purchaseInvoices[0];
  const paid = postSupplierPayment(withCapital(original, '1020', 300.35), { invoiceId: invoice.id, date: '2026-12-06', method: 'Bank Transfer', amount: 300.35 }, 'supplier-payment', actor.role).data;
  const activity = partyActivity(paid, 'ap').get(invoice.supplierId)!;
  assert.equal(partyStatement(activity, date, date).closing, 300000);
  assert.equal(partyStatement(activity, date, '2026-12-06').closing, 299699.65);
  assert.equal(paid.accounts.find(row => row.code === '2010')!.balance, 299699.65);
});

test('Theka changes follow the original motor batch into inventory and sold fans', () => {
  const original = scenario();
  const motorRun = original.productionRuns.find(run => run.stage === 'winding')!;
  const revised = adjustProductionRate(original, { runId: motorRun.id, rate: 21.25,
    date: '2026-12-06', reason: 'Approved piece rate', role: actor.role }, 'theka-delta').data;
  assert.equal(original.productionRuns.find(run => run.id === motorRun.id)?.pieceRate, 20);
  assert.equal(batchLaborCost(revised, motorRun).total, 1275);
  assert.equal(restatedCogs(revised, original, '2026-12-06'), 18.75);
  assert.equal(postedProfitAndLoss(revised, date, '2026-12-06').directWindingLaborCogs - postedProfitAndLoss(original, date, '2026-12-06').directWindingLaborCogs, 18.75);
  assert.equal(revised.accounts.find(account => account.code === '2110')!.balance, 1575);
  assert.ok(stockReconciliation(revised, '2026-12-06').accounts.every(row => row.difference === 0));
});

test('a sale cannot use stock that was produced on a later date', () => {
  const data = scenario();
  assert.throws(() => applySale(data, { kind: 'invoice', date: '2026-12-04', dealerId: 'dlr-lahore', itemId: 'item-fan-56d',
    quantity: 1, unitPrice: 5000, discount: 0 }, 'too-early'), /stock date precedes/);
});

test('acquisition changes flow back into a linked saleable return before reaching ending stock', () => {
  const original = scenario();
  const invoice = original.salesInvoices[0];
  const dispatched = { ...original, dispatches: original.dispatches.map(row => ({ ...row, status: 'delivered' as const })) };
  const returned = applySale(dispatched, { kind: 'return', date: '2026-12-06', invoiceId: invoice.id, lineIndex: 0,
    quantity: 3, reason: 'Saleable returns' }, 'returned', actor).data;
  const adjusted = adjustReceiptCost(returned, { receiptId: returned.goodsReceipts[0].id, rate: 3100, landedCost: 0,
    date: '2026-12-07', reason: 'Updated copper price', role: actor.role }, 'cost-after-return').data;
  const restocked = adjusted.items.find(item => item.id === 'item-fan-56d')!;
  assert.equal(restocked.onHand, 18);
  assert.equal(inventoryValue(restocked), 56340);
  assert.equal(restatedCogs(adjusted, returned, '2026-12-07'), 1200);
  assert.ok(stockReconciliation(adjusted, '2026-12-07').accounts.every(row => row.difference === 0));
});

test('posted P&L includes paise and purchase return variances in the posting period', () => {
  const data = inventoryFixture();
  const journal = (id: string, debit: string, credit: string, amount: number) => ({
    id, entryNo: id, sourceRef: id, category: 'adjustment' as const, description: id, date,
    lines: [{ accountCode: debit, accountName: debit, debit: amount, credit: 0 },
      { accountCode: credit, accountName: credit, debit: 0, credit: amount }],
  });
  data.journalEntries = [journal('sale', '1100', '4010', 3600), journal('cogs', '5010', '1230', 2400), journal('expense', '6010', '1010', 125.35)];
  assert.equal(postedProfitAndLoss(data, date, date).netProfit, 1074.65);
  data.journalEntries.push(journal('return-variance', '5130', '1210', 110));
  assert.equal(postedProfitAndLoss(data, date, date).netProfit, 964.65);
});

test('a paid sales invoice can generate a separate refund without changing stock or COGS', () => {
  const original = scenario();
  const invoice = original.salesInvoices[0];
  const paid = postCustomerPayment(original, { dealerId: invoice.dealerId, invoiceNumber: invoice.invoiceNumber, amount: 75000,
    method: 'Bank Transfer', reference: 'Receipt' }, 'customer-paid', date).next;
  const credited = applySale(paid, { kind: 'correct_invoice_details', date, invoiceId: invoice.id, discount: 200,
    reason: 'Approved discount', details: { notes: '', vehicleNumber: '', driverName: '' } }, 'price-credit', actor).data;
  const refunded = postCustomerRefund(credited, { invoiceId: invoice.id, amount: 200, method: 'Bank Transfer', reason: 'Actual bank refund' },
    'refund', date, actor.role).data;
  assert.equal(invoiceBalance(refunded, refunded.salesInvoices[0]), 0);
  assert.equal(refunded.salesInvoices[0].paidAmount, 75000);
  assert.equal(refunded.accounts.find(row => row.code === '1020')?.balance, 74800);
  assert.deepEqual(refunded.items, original.items);
  assert.equal(postedProfitAndLoss(refunded, date, date).totalCogs, 45450);
  assert.throws(() => postCustomerRefund(refunded, { invoiceId: invoice.id, amount: 0.01, method: 'Bank Transfer', reason: 'Repeat' },
    'refund-2', date, actor.role), /available invoice credit/);
});

test('supplier invoice reversal reopens the receipt without moving physical stock', () => {
  const original = scenario();
  const invoice = original.purchaseInvoices[0];
  const reversed = reversePosting(original, { kind: 'purchase_invoice', reference: invoice.invoiceNumber, date,
    reason: 'Replace incorrectly issued supplier invoice' }, 'reverse-bill', actor.role).data;
  assert.equal(reversed.accounts.find(account => account.code === '2010')?.balance, 0);
  assert.equal(reversed.accounts.find(account => account.code === '2025')?.balance, 300000);
  assert.deepEqual(reversed.stockMovements, original.stockMovements);
  const replacement = applyPurchaseAction(reversed, { kind: 'invoice', date, receiptId: reversed.goodsReceipts[0].id,
    supplierReference: 'REPLACEMENT' }, 'replacement-bill').data;
  assert.equal(replacement.accounts.find(account => account.code === '2025')?.balance, 0);
  assert.equal(replacement.accounts.find(account => account.code === '2010')?.balance, 300000);
});

test('cost corrections reach the margin, production cost, purchase and stock ledger reports the same way they reach the books', () => {
  const original = scenario();
  const receiptId = original.goodsReceipts[0].id;
  const motorRun = original.productionRuns.find(run => run.stage === 'winding')!;
  let revised = adjustReceiptCost(original, { receiptId, rate: 3100, landedCost: 0, reason: 'Supplier rate change', date: '2026-12-06', role: actor.role }, 'cost-1').data;
  revised = adjustProductionRate(revised, { runId: motorRun.id, rate: 21.25, date: '2026-12-06', reason: 'Approved piece rate', role: actor.role }, 'theka-delta').data;
  const run = (id: string, start: string, end: string) => runReport(REPORTS.find(report => report.id === id)!, { data: revised, start, end, today: '2026-12-06' })!;
  const stat = (result: ReturnType<typeof run>, label: string) => Number(result.stats.find(entry => entry.label === label)!.value);
  for (const [start, end] of [[date, date], ['2026-12-06', '2026-12-06'], [date, '2026-12-06']]) {
    const pnl = postedProfitAndLoss(revised, start, end);
    assert.equal(stat(run('sales_margin', start, end), 'Cost of goods sold'), pnl.productCogs);
    assert.equal(stat(run('sales_by_category', start, end), 'Gross profit'), Math.round((pnl.netSales - pnl.productCogs) * 100) / 100);
  }
  // Production cost shows each batch at its corrected cost: 60 motors of copper at 3,100 and 21.25 a unit.
  const production = run('production_cost', date, '2026-12-06');
  const motors = production.rows.find(row => row.id === 'item-mtr-56')!;
  assert.equal(motors.values.labour, 1275);
  assert.equal(motors.values.total, 60 * 3100 + 1275);
  // Purchases are reported at the corrected rate, and rate history compares corrected rates.
  assert.equal(stat(run('purchases_by_item', date, '2026-12-06'), 'Net purchases'), 100 * 3100);
  assert.equal(run('purchase_rates', date, '2026-12-06').rows[0].values.rate, 3100);
  // The stock ledger still adds up to the stock value after the corrections.
  const ledger = run('stock_ledger', date, '2026-12-06');
  const value = revised.items.reduce((sum, item) => sum + paise(inventoryValue(item)), 0) / 100;
  assert.equal(Math.round((stat(ledger, 'Value in') - stat(ledger, 'Value out')) * 100) / 100, value);
  assert.ok(ledger.rows.some(row => row.values.source === 'Cost correction'));
});
