/**
 * A-to-Z acceptance test.
 *
 * Starts from an empty ledger and runs one factory month through the same engine
 * functions the screens call: item setup, recipes, opening balances, purchasing,
 * winding and assembly, stock counts, sales, returns, receipts, payments, expenses,
 * attendance, Thursday theka payroll, reversals, period close and every report.
 *
 * After every step `assertBooksIntegrity` checks the accounting invariants
 * (double entry, sub-ledgers tie to control accounts, perpetual stock ties to the
 * movement log and to the inventory accounts). Hand-calculated figures are checked
 * at the points where a costing rule applies.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { requireOpenDate } from './accounting-controls';
import { postCustomerPayment } from './customer-payments';
import { buildEmployee } from './employee-records';
import { createBlankLedger, type ErpSeedData } from './erp-seed';
import type { BomRevision, CatalogItem, ProductionRun } from './erp-types';
import { applyAttendance } from './attendance';
import { applyCashbookEntry } from './finance-registers';
import { paise } from './inventory-cost';
import { buildCatalogItem, type NewItemInput } from './item-master';
import { bomReleaseIssue, buildConsumption, effectiveBom } from './manufacturing-boms';
import { partyReconciliation, postSupplierPayment } from './party-ledger';
import { postPartyOpening } from './party-master';
import { controlBalanceAt, postedProfitAndLoss, stockReconciliation } from './posted-reports';
import { reversePosting } from './posting-reversals';
import { applyPurchaseAction } from './procurement';
import { postProduction, reverseProduction } from './production-ledger';
import { nextProductionNumber, prepareProduction } from './production-records';
import { balanceSheet, REPORTS, runReport } from './reports';
import { applySale } from './sales';
import { applyStockAdjustment } from './stock-adjustments';
import { applyThekaAction, weeklyThekaLines } from './theka-payroll';

const today = '2026-11-30';
const owner = 'owner_admin' as const;
const at = (date: string) => ({ at: date + 'T09:00:00Z', role: owner });
const byId = <T extends { id: string }>(rows: T[], id: string) => {
  const row = rows.find(entry => entry.id === id);
  assert.ok(row, 'missing ' + id);
  return row;
};
const balance = (data: ErpSeedData, code: string) => data.accounts.find(account => account.code === code)?.balance ?? 0;
const sum = (values: number[]) => values.reduce((total, value) => total + paise(value), 0) / 100;
const QUALITY: string[] = ['quality_hold', 'quality_release'];
const creditNormal = (type: string) => ['Liability', 'Revenue', 'Equity'].includes(type);

/** Accounting and stock invariants that must hold after every posting. */
function assertBooksIntegrity(data: ErpSeedData, step: string, date = today) {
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
    const held = data.stockMovements.filter(move => move.itemId === item.id && QUALITY.includes(move.sourceType))
      .reduce((total, move) => total + (move.sourceType === 'quality_hold' ? move.quantity : -move.quantity), 0);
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

function item(name: string, kind: NewItemInput['profile']['kind'], subtype: string, baseUnit: NewItemInput['baseUnit'],
  specs: Record<string, string>, extra: Partial<NewItemInput['profile']> = {}): NewItemInput {
  return { name, baseUnit, status: 'active', reorderLevel: 0,
    profile: { kind, subtype, location: 'Main store', tracking: kind === 'wire' ? 'spool' : 'none', specs, ...extra } };
}

function run(data: ErpSeedData, input: { id: string; stage: ProductionRun['stage']; date: string; output: string; good: number; reject?: number;
  rate: number; crewId: string; issued?: Record<string, { issuedQty: number; returnedQty: number }>; scrapKg?: number; reason?: string }) {
  const level = input.stage === 'winding' ? 1 : 2;
  const bom = effectiveBom(data.boms, input.output, level, input.date);
  assert.ok(bom, 'no recipe for ' + input.output);
  const index = Object.fromEntries(data.items.map(row => [row.id, row]));
  const entries = Object.fromEntries(bom.lines.map(line => [line.componentItemId,
    { issuedQty: undefined, returnedQty: 0, extraRejectedQty: 0, ...input.issued?.[line.componentItemId] }]));
  const batch: ProductionRun = {
    id: input.id, batchNumber: nextProductionNumber(data.productionRuns, input.stage, input.date), stage: input.stage, date: input.date,
    outputItemId: input.output, bomId: bom.id, crewId: input.crewId, crewName: input.crewId, plannedQty: input.good + (input.reject ?? 0),
    goodQty: input.good, rejectQty: input.reject ?? 0, pieceRate: input.rate, materialCost: 0, directLaborCost: 0, scrapCredit: 0,
    unitOutputCost: 0, status: 'posted', varianceReason: input.reason,
    consumptionLines: buildConsumption(bom, input.good, index, entries),
    scrapLines: input.scrapKg ? [{ itemId: 'scrap', quantity: input.scrapKg, unit: 'kg', unitCost: 0 }] : [],
  };
  const prepared = prepareProduction(data, batch, true);
  return { next: postProduction({ ...data, productionRuns: [prepared, ...data.productionRuns] }, prepared), batch: prepared };
}

test('A to Z: one factory month from item setup to closed books and reports', () => {
  let data: ErpSeedData = createBlankLedger();
  assertBooksIntegrity(data, 'blank ledger');

  // ── 1. Item master ────────────────────────────────────────────────────────
  const add = (id: string, input: NewItemInput) => { data = { ...data, items: [...data.items, buildCatalogItem(data.items, input, id)] }; };
  add('wire', item('Copper wire 29 SWG', 'wire', 'enamelled_wire', 'kg', { gaugeSystem: 'SWG', gauge: '29', diameter: '0.345', enamel: 'Grade 2' }));
  add('core', item('Stator core 108', 'component', 'core', 'pcs', { specification: '108 mm 24 slot' }));
  add('cap', item('Capacitor 2.5 uF', 'component', 'capacitor', 'pcs', { capacitance: '2.5', voltage: '450 V' }));
  add('blades', item('Blade set 56 in', 'component', 'matched_set', 'set', { contents: '3 blades + screws' }));
  add('carton', item('Carton 56 in', 'packaging', 'carton', 'pcs', { dimensions: '60x20x20' }));
  add('scrap', item('Copper scrap', 'scrap', 'recyclable', 'kg', { material: 'Copper', grade: 'Mixed' }));
  add('motor', item('Motor 56 in', 'motor', 'wound_stator', 'pcs', { model: 'M56', technology: 'AC induction', supply: 'Make' }));
  add('fan', item('Ceiling fan 56 in Deluxe', 'fan', 'finished_fan', 'pcs',
    { model: 'D56', size: '56 in', finish: 'White', power: 'AC', technology: 'AC induction' }, { fanFamily: 'ceiling' }));
  assert.deepEqual(data.items.map(row => row.sku), ['CU-000001', 'PRT-000001', 'PRT-000002', 'PRT-000003', 'PKG-000001', 'SCR-000001', 'MTR-000001', 'FAN-000001']);
  assert.deepEqual(data.items.map(row => row.role), ['raw_material', 'raw_material', 'raw_material', 'raw_material', 'raw_material', 'recoverable_scrap', 'subassembly', 'finished_good']);
  assert.throws(() => buildCatalogItem(data.items, item('Copper wire 29 SWG', 'wire', 'enamelled_wire', 'kg',
    { gaugeSystem: 'SWG', gauge: '29', diameter: '0.345', enamel: 'Grade 2' }), 'dup'), /already exists/);
  assert.throws(() => buildCatalogItem(data.items, item('Bad unit', 'wire', 'enamelled_wire', 'pcs',
    { gaugeSystem: 'SWG', gauge: '30', diameter: '0.3', enamel: 'Grade 2' }), 'bad'), /unit permitted/);

  // ── 2. Recipes (BOM level 1: motor; level 2: fan) ─────────────────────────
  const motorBom: BomRevision = { id: 'bom-motor', code: 'BOM-MTR', parentItemId: 'motor', level: 1, revision: 'R1', status: 'active',
    effectiveDate: '2026-11-02', notes: '', lines: [
      { id: 'l1', componentItemId: 'wire', qtyPerParent: 0.5, unit: 'kg', consumptionMode: 'measured_weight', allowancePct: 2 },
      { id: 'l2', componentItemId: 'core', qtyPerParent: 1, unit: 'pcs', consumptionMode: 'auto_backflush', allowancePct: 0 },
    ] };
  const fanBom: BomRevision = { id: 'bom-fan', code: 'BOM-FAN', parentItemId: 'fan', level: 2, revision: 'R1', status: 'active',
    effectiveDate: '2026-11-02', notes: '', lines: [
      { id: 'f1', componentItemId: 'motor', qtyPerParent: 1, unit: 'pcs', consumptionMode: 'auto_backflush', allowancePct: 0 },
      { id: 'f2', componentItemId: 'cap', qtyPerParent: 1, unit: 'pcs', consumptionMode: 'auto_backflush', allowancePct: 0 },
      { id: 'f3', componentItemId: 'blades', qtyPerParent: 1, unit: 'set', consumptionMode: 'auto_backflush', allowancePct: 0 },
      { id: 'f4', componentItemId: 'carton', qtyPerParent: 1, unit: 'pcs', consumptionMode: 'auto_backflush', allowancePct: 0 },
    ] };
  assert.equal(bomReleaseIssue(motorBom, data.items), undefined);
  assert.equal(bomReleaseIssue(fanBom, data.items, [motorBom]), undefined);
  assert.match(bomReleaseIssue({ ...motorBom, lines: motorBom.lines.slice(1) }, data.items) ?? '', /winding wire/);
  assert.match(bomReleaseIssue({ ...fanBom, lines: fanBom.lines.slice(1) }, data.items) ?? '', /motor/);
  data = { ...data, boms: [motorBom, fanBom] };

  // ── 3. Opening balances (2 Nov): stock, cash/bank, customers, suppliers ──
  const opening = (itemId: string, quantity: number, openingRate: number) => {
    data = applyStockAdjustment(data, { itemId, direction: 'in', quantity, openingRate, opening: true, reason: 'Opening count', date: '2026-11-02' },
      today, 'open-' + itemId).next;
  };
  opening('wire', 50, 3000);
  opening('core', 100, 400);
  opening('carton', 200, 50);
  assert.equal(balance(data, '1210'), 200000);
  data = { ...data,
    suppliers: [{ id: 'sup', code: 'SUP-0001', name: 'Copper House', city: 'Lahore', phone: '', status: 'active', specialty: '', paymentTermsDays: 30, payableBalance: 0 }],
    dealers: [{ id: 'dlr', code: 'CUS-0001', name: 'City Fans', city: 'Multan', phone: '', status: 'active', territory: '', creditLimit: 2000000,
      paymentTermsDays: 30, customerType: 'dealer', outstandingBalance: 0, overdueAmount: 0 }] };
  data = postPartyOpening(data, { side: 'ap', partyId: 'sup', date: '2026-11-02', amount: 20000 }, 'open-ap', owner, today).data;
  data = postPartyOpening(data, { side: 'ar', partyId: 'dlr', date: '2026-11-02', amount: 30000 }, 'open-ar', owner, today).data;
  data = applyCashbookEntry(data, { kind: 'receipt', date: '2026-11-02', amount: 550000, memo: 'Owner capital', cashCode: '1020', offsetCode: '3010' }, 'capital', today);
  data = applyCashbookEntry(data, { kind: 'receipt', date: '2026-11-02', amount: 50000, memo: 'Owner capital in cash', cashCode: '1010', offsetCode: '3010' }, 'float', today);
  assert.equal(balance(data, '1010'), 50000);
  assert.equal(balance(data, '1020'), 550000);
  assert.equal(balance(data, '1100'), 30000);
  assert.equal(balance(data, '2010'), 20000);
  assertBooksIntegrity(data, 'opening balances');

  // ── 4. Purchasing: PO → GRN → bill, direct bill, return, payment ─────────
  let result = applyPurchaseAction(data, { kind: 'order', date: '2026-11-03', expectedDate: '2026-11-03', supplierId: 'sup', itemId: 'cap', quantity: 200, rate: 120 }, 'po-cap');
  data = result.data;
  assert.equal(balance(data, '1210'), 200000, 'a purchase order posts nothing');
  const order = data.purchaseOrders[0];
  data = applyPurchaseAction(data, { kind: 'receive', date: '2026-11-03', orderId: order.id, quantity: 200, freight: 400, notes: '' }, 'grn-cap').data;
  const capReceipt = data.goodsReceipts.find(row => row.itemId === 'cap')!;
  assert.equal(byId(data.items, 'cap').onHand, 200);
  assert.equal(byId(data.items, 'cap').weightedAvgCost, 122, 'freight is capitalised into unit cost (24,400 / 200)');
  assert.equal(balance(data, '1210'), 224400);
  assertBooksIntegrity(data, 'goods receipt');
  data = applyPurchaseAction(data, { kind: 'invoice', date: '2026-11-03', receiptId: capReceipt.id, supplierReference: 'CH-77' }, 'bill-cap').data;
  assert.equal(balance(data, '2010'), 20000 + 24400);
  assertBooksIntegrity(data, 'supplier bill from receipt');

  data = applyPurchaseAction(data, { kind: 'direct_invoice', date: '2026-11-03', supplierId: 'sup', supplierReference: 'CH-78', notes: '', labor: 0, additional: 0,
    lines: [{ itemId: 'wire', quantity: 100, rate: 3300 }, { itemId: 'blades', quantity: 150, rate: 300 }] }, 'bill-direct').data;
  assert.equal(byId(data.items, 'wire').onHand, 150);
  assert.equal(byId(data.items, 'wire').weightedAvgCost, 3200, '(50×3000 + 100×3300) / 150');
  assert.equal(balance(data, '2010'), 44400 + 375000);
  assertBooksIntegrity(data, 'direct supplier bill');

  data = applyPurchaseAction(data, { kind: 'return', date: '2026-11-03', receiptId: capReceipt.id, quantity: 20, reason: 'Leaking' }, 'ret-cap').data;
  assert.equal(byId(data.items, 'cap').onHand, 180);
  assert.equal(byId(data.items, 'cap').weightedAvgCost, 122);
  assert.equal(balance(data, '2010'), 419400 - 2400, 'supplier credits the bill rate 20 × 120');
  assert.equal(balance(data, '1210'), 224400 + 375000 - 2440, 'stock leaves at landed cost 20 × 122; the 40 freight is a variance');
  assertBooksIntegrity(data, 'purchase return');
  assert.throws(() => applyPurchaseAction(data, { kind: 'return', date: '2026-11-03', receiptId: capReceipt.id, quantity: 181, reason: 'Too many' }, 'ret-over'),
    'cannot return more than was received and not yet returned');
  assert.throws(() => applyPurchaseAction(data, { kind: 'invoice', date: '2026-11-03', receiptId: capReceipt.id, supplierReference: 'CH-77B' }, 'bill-twice'),
    'a receipt is billed once');
  assert.throws(() => applyPurchaseAction(data, { kind: 'direct_invoice', date: '2026-11-03', supplierId: 'sup', supplierReference: 'CH-79', notes: '', labor: 0, additional: 0,
    lines: [{ itemId: 'wire', quantity: 1, rate: 3300 }] }, 'bill-direct'), /already been posted/, 'the same action cannot post twice');

  const capBill = data.purchaseInvoices.find(row => row.supplierReference === 'CH-77' || row.invoiceNumber.includes('CH-77')) ?? data.purchaseInvoices.find(row => row.totalAmount === 24400)!;
  data = postSupplierPayment(data, { invoiceId: capBill.id, amount: 10000, method: 'Bank Transfer', date: '2026-11-03' }, 'pay-sup', owner).data;
  assert.equal(balance(data, '1020'), 540000);
  assertBooksIntegrity(data, 'supplier payment');
  assert.throws(() => postSupplierPayment(data, { invoiceId: capBill.id, amount: 12000.01, method: 'Cash', date: '2026-11-03' }, 'pay-over', owner).data,
    'cannot pay more than the bill balance (24,400 − 2,400 returned − 10,000 paid)');

  // ── 5. Production: winding then assembly, with scrap ─────────────────────
  let produced = run(data, { id: 'wdg-1', stage: 'winding', date: '2026-11-04', output: 'motor', good: 100, rate: 150, crewId: 'crew-w',
    issued: { wire: { issuedQty: 51, returnedQty: 0.5 } }, scrapKg: 0.3 });
  data = produced.next;
  const winding = produced.batch;
  assert.equal(winding.materialCost, 50.5 * 3200 + 100 * 400);
  assert.equal(winding.directLaborCost, 15000);
  assert.equal(byId(data.items, 'wire').onHand, 99.5);
  assert.equal(byId(data.items, 'core').onHand, 0);
  assert.equal(byId(data.items, 'motor').onHand, 100);
  assert.equal(byId(data.items, 'scrap').onHand, 0.3);
  const motorCost = byId(data.items, 'motor').weightedAvgCost;
  assert.equal(paise(motorCost * 100 + winding.scrapCredit), paise(winding.materialCost + winding.directLaborCost), 'motor value = material + labour − scrap credit');
  assert.equal(balance(data, '2110'), 15000, 'theka payable accrued at posting');
  assertBooksIntegrity(data, 'winding batch');

  produced = run(data, { id: 'asm-1', stage: 'assembly', date: '2026-11-04', output: 'fan', good: 80, rate: 100, crewId: 'crew-a' });
  data = produced.next;
  const assembly = produced.batch;
  const fanCost = byId(data.items, 'fan').weightedAvgCost;
  assert.equal(paise(assembly.materialCost), paise(80 * (motorCost + 122 + 300 + 50)));
  assert.equal(paise(fanCost * 80), paise(assembly.materialCost + 8000));
  assert.equal(byId(data.items, 'motor').onHand, 20);
  assert.equal(byId(data.items, 'carton').onHand, 120);
  assert.equal(balance(data, '2110'), 23000);
  assertBooksIntegrity(data, 'assembly batch');

  // A wrong batch is posted and reversed: stock and books return exactly.
  const beforeWrong = data;
  produced = run(data, { id: 'asm-wrong', stage: 'assembly', date: '2026-11-04', output: 'fan', good: 5, rate: 100, crewId: 'crew-a' });
  data = reverseProduction(produced.next, produced.batch, '2026-11-04', 'Entered twice');
  data = { ...data, productionRuns: data.productionRuns.map(row => row.id === 'asm-wrong' ? { ...row, status: 'reversed' as const } : row) };
  for (const row of beforeWrong.items) assert.equal(byId(data.items, row.id).onHand, row.onHand, 'reversal restores ' + row.sku);
  for (const account of beforeWrong.accounts) assert.equal(balance(data, account.code), account.balance, 'reversal restores ' + account.code);
  assertBooksIntegrity(data, 'production reversal');
  assert.throws(() => prepareProduction(data, { ...assembly, id: 'too-many', goodQty: 30, plannedQty: 30,
    consumptionLines: assembly.consumptionLines.map(line => ({ ...line, issuedQty: undefined })) }, true), /stock|available|enough/i,
  'cannot assemble more fans than motors in stock');

  // ── 6. Stock count and quality hold ──────────────────────────────────────
  data = applyStockAdjustment(data, { itemId: 'blades', direction: 'out', quantity: 2, reason: 'Broken in store', date: '2026-11-05' }, today, 'count-out').next;
  assert.equal(byId(data.items, 'blades').onHand, 68);
  data = applyStockAdjustment(data, { itemId: 'fan', direction: 'hold', quantity: 3, reason: 'Noise check', date: '2026-11-05' }, today, 'hold').next;
  assertBooksIntegrity(data, 'stock count and hold');

  // ── 7. Attendance and Thursday theka payroll (pay date Thu 5 Nov) ───────
  const employee = (id: string, name: string, crewId: string) => {
    const row = buildEmployee(data.employees, { name, designation: 'Karigar', department: crewId === 'crew-w' ? 'Motor Winding' : 'Fan Assembly', shift: 'Unassigned', status: 'active',
      earningMethod: 'theka_piece_rate', paymentSchedule: 'weekly_thursday', baseRate: 1, phone: '', cnic: '', bankName: '', bankAccount: '',
      startDate: '2026-11-02' } as Parameters<typeof buildEmployee>[1], id);
    data = { ...data, employees: [...data.employees, { ...row, crewId, crewName: crewId, crewSplitPct: 100 }] };
  };
  employee('emp-w', 'Winding lead', 'crew-w');
  employee('emp-a', 'Assembly lead', 'crew-a');
  data = applyAttendance(data, { employeeId: 'emp-w', date: '2026-11-04', status: 'P', checkIn: '09:00', checkOut: '17:00', checkOutNextDay: false }, today);
  data = applyAttendance(data, { employeeId: 'emp-a', date: '2026-11-04', status: 'A', checkIn: '', checkOut: '', checkOutNextDay: false }, today);
  assert.throws(() => applyAttendance(data, { employeeId: 'emp-w', date: '2026-12-31', status: 'P', checkIn: '', checkOut: '', checkOutNextDay: false }, today), /today or an earlier/);
  const payroll = weeklyThekaLines(data, '2026-11-05');
  assert.equal(sum(payroll.map(line => line.grossEarnings)), 23000, 'theka = 100 motors × 150 + 80 fans × 100');
  const payActor = { at: '2026-11-05T12:00:00Z', role: owner, today, id: 'theka' };
  data = applyThekaAction(data, { type: 'approve', payDate: '2026-11-05', lineIds: payroll.map(line => line.id) }, payActor);
  for (const [i, line] of payroll.entries()) {
    data = applyThekaAction(data, { type: 'pay', payDate: '2026-11-05', lineId: line.id, method: 'Cash', date: '2026-11-05' }, { ...payActor, id: 'theka-' + i });
  }
  assert.equal(balance(data, '2110'), 0);
  assert.equal(balance(data, '1010'), 50000 - 23000);
  assertBooksIntegrity(data, 'theka paid');
  assert.throws(() => applyThekaAction(data, { type: 'pay', payDate: '2026-11-05', lineId: payroll[0].id, method: 'Cash', date: '2026-11-05' }, { ...payActor, id: 'theka-again' }),
    'a theka line is paid once');
  assert.throws(() => applyAttendance(data, { employeeId: 'emp-w', date: '2026-11-01', status: 'P', checkIn: '', checkOut: '', checkOutNextDay: false }, today),
    /start date/);

  // ── 8. Sales: invoice with discount, dispatch, return, receipt, void ────
  const fanValue = byId(data.items, 'fan').weightedAvgCost;
  data = applySale(data, { kind: 'invoice', date: '2026-11-09', dealerId: 'dlr', itemId: 'fan', quantity: 50, unitPrice: 6000, discount: 5000 }, 'inv-1', at('2026-11-09')).data;
  const invoice = data.salesInvoices.find(row => row.id === 'inv-1') ?? data.salesInvoices[0];
  assert.equal(invoice.totalAmount, 295000);
  assert.equal(paise(invoice.totalCogs), paise(50 * fanValue));
  assert.equal(byId(data.items, 'fan').onHand, 30);
  assert.equal(balance(data, '1100'), 30000 + 295000);
  assertBooksIntegrity(data, 'sales invoice');
  assert.throws(() => applySale(data, { kind: 'invoice', date: '2026-11-09', dealerId: 'dlr', itemId: 'fan', quantity: 28, unitPrice: 6000, discount: 0 }, 'too-many', at('2026-11-09')),
    /stock|available|hold/i, 'held fans cannot be sold');

  data = { ...data, dispatches: data.dispatches.map(row => ({ ...row, status: 'delivered' as const })) };
  data = applySale(data, { kind: 'return', date: '2026-11-10', invoiceId: invoice.id, lineIndex: 0, quantity: 5, reason: 'Wrong colour' }, 'sr-1', at('2026-11-10')).data;
  assert.equal(byId(data.items, 'fan').onHand, 35);
  assert.equal(balance(data, '1100'), 325000 - 29500, 'credit is the discounted price 5 × 5,900');
  assertBooksIntegrity(data, 'sales return');
  assert.throws(() => applySale(data, { kind: 'return', date: '2026-11-10', invoiceId: invoice.id, lineIndex: 0, quantity: 46, reason: 'Too many' }, 'sr-over', at('2026-11-10')),
    'cannot return more fans than were sold and not yet returned');

  data = postCustomerPayment(data, { dealerId: 'dlr', invoiceNumber: invoice.invoiceNumber, amount: 200000, method: 'Bank Transfer', reference: 'TT-1' }, 'rcpt-1', '2026-11-12').next;
  assert.equal(balance(data, '1020'), 740000);
  assertBooksIntegrity(data, 'customer receipt');
  assert.throws(() => postCustomerPayment(data, { dealerId: 'dlr', invoiceNumber: invoice.invoiceNumber, amount: 100000, method: 'Cash', reference: '' }, 'over', '2026-11-12'),
    /more than|exceed|balance|outstanding/i, 'cannot receive more than the invoice balance');

  data = applySale(data, { kind: 'invoice', date: '2026-11-12', dealerId: 'dlr', itemId: 'fan', quantity: 10, unitPrice: 6000, discount: 0 }, 'inv-2', at('2026-11-12')).data;
  const second = data.salesInvoices.find(row => row.id === 'inv-2') ?? data.salesInvoices.find(row => row.totalAmount === 60000)!;
  data = applySale(data, { kind: 'void_invoice', date: '2026-11-12', invoiceId: second.id, reason: 'Customer cancelled' }, 'void-2', at('2026-11-12')).data;
  assert.equal(byId(data.items, 'fan').onHand, 35);
  assert.equal(balance(data, '1100'), 95500);
  assertBooksIntegrity(data, 'void invoice');

  // ── 9. Expenses ──────────────────────────────────────────────────────────
  data = applyCashbookEntry(data, { kind: 'payment', date: '2026-11-15', amount: 18000, memo: 'Electricity bill', cashCode: '1020', offsetCode: '6010' }, 'exp-1', today);
  data = applyCashbookEntry(data, { kind: 'payment', date: '2026-11-15', amount: 25000, memo: 'Rent', cashCode: '1010', offsetCode: '6020' }, 'exp-2', today);
  assertBooksIntegrity(data, 'expenses');

  // ── 10. Reversal of a customer receipt and a supplier payment ───────────
  const reverseRef = data.customerReceipts[0];
  data = reversePosting(data, { kind: 'customer_payment', reference: reverseRef.receiptNumber ?? reverseRef.id, reason: 'Cheque bounced', date: '2026-11-16' }, 'rev-rcpt', owner).data;
  assert.equal(balance(data, '1020'), 740000 - 18000 - 200000);
  assert.equal(balance(data, '1100'), 295500);
  assertBooksIntegrity(data, 'receipt reversal');
  data = postCustomerPayment(data, { dealerId: 'dlr', invoiceNumber: invoice.invoiceNumber, amount: 200000, method: 'Bank Transfer', reference: 'TT-2' }, 'rcpt-2', '2026-11-17').next;
  assertBooksIntegrity(data, 'receipt re-entered');

  // ── 11. Profit and loss, COGS, hand-calculated ──────────────────────────
  const pnl = postedProfitAndLoss(data, '2026-11-01', today);
  const soldCost = 45 * fanValue;
  assert.equal(pnl.netSales, 295000 - 29500);
  // Cost of sales = fans sold + count loss (2 blade sets × 300, account 5140) + return freight difference (40, account 5130).
  assert.equal(paise(pnl.totalCogs), paise(soldCost + 600 + 40));
  assert.equal(paise(pnl.netProfit), paise(265500 - soldCost - 640 - 18000 - 25000), 'net profit = net sales − cost of sales − expenses');

  // ── 12. Period close ─────────────────────────────────────────────────────
  data = { ...data, accountingClosedThrough: '2026-11-20' };
  assert.throws(() => requireOpenDate(data, '2026-11-20'));
  assert.throws(() => applyCashbookEntry(data, { kind: 'payment', date: '2026-11-18', amount: 100, memo: 'Late bill', cashCode: '1010', offsetCode: '6010' }, 'late', today), /clos/i);
  assert.throws(() => applySale(data, { kind: 'invoice', date: '2026-11-19', dealerId: 'dlr', itemId: 'fan', quantity: 1, unitPrice: 6000, discount: 0 }, 'late-sale', at('2026-11-19')), /clos/i);
  data = applyCashbookEntry(data, { kind: 'payment', date: '2026-11-21', amount: 100, memo: 'After close', cashCode: '1010', offsetCode: '6010' }, 'after', today);
  assertBooksIntegrity(data, 'after close');

  // ── 13. Every report runs, and statements tie out ───────────────────────
  const results = new Map(REPORTS.map(report => [report.id,
    runReport(report, { data, start: '2026-11-01', end: today, today, party: { kind: 'customer', id: 'dlr' } })]));
  for (const report of REPORTS) if (report.build) assert.ok(results.get(report.id), report.id + ' returned nothing');
  const stat = (id: string, label: string) => results.get(id)!.stats.find(entry => entry.label === label)?.value;
  const totals = (id: string) => results.get(id)!.totals ?? {};
  const accountSum = (prefix: string) => sum(data.accounts.filter(account => account.code.startsWith(prefix)).map(account => account.balance));
  const stockValue = accountSum('12');
  assert.equal(stat('trial_balance', 'Difference'), 0);
  assert.equal(totals('trial_balance').debit, totals('trial_balance').credit);
  assert.equal(stat('balance_sheet', 'Books balance'), 'Yes');
  assert.equal(stat('balance_sheet', 'Total assets'), sum([balance(data, '1010'), balance(data, '1020'), balance(data, '1100'), stockValue]));
  assert.equal(stat('balance_sheet', 'Total liabilities'), balance(data, '2010') + balance(data, '2110'));
  assert.equal(stat('cash_flow', 'Closing cash and bank'), sum([balance(data, '1010'), balance(data, '1020')]));
  for (const id of ['sales_by_customer', 'sales_by_item', 'sales_by_category', 'sales_by_city', 'sales_trend', 'sales_margin']) {
    assert.equal(stat(id, 'Net sales'), pnl.netSales, id + ' ties to the P&L');
  }
  assert.equal(paise(Number(stat('sales_margin', 'Cost of goods sold'))), paise(soldCost));
  assert.equal(totals('sales_register').balance, 65500, '295,000 − 29,500 returned − 200,000 received');
  assert.equal(stat('customer_balances', 'Owed by customers'), balance(data, '1100'));
  assert.equal(stat('party_ledger', 'Closing balance'), balance(data, '1100'));
  assert.equal(stat('supplier_balances', 'Owed to suppliers'), balance(data, '2010'));
  assert.equal(stat('collections', 'Collected'), 200000, 'the bounced receipt is not a collection');
  assert.equal(stat('stock_summary', 'Closing stock value'), stockValue);
  assert.equal(sum([Number(stat('stock_ledger', 'Value in')), -Number(stat('stock_ledger', 'Value out'))]), stockValue);
  assert.equal(stat('expense_register', 'Total expenses'), sum([balance(data, '6010'), balance(data, '6020')]));
  assert.equal(stat('purchases_by_supplier', 'Net purchases'), 330000 + 45000 + 24400 - 2400);
  assert.equal(stat('production_summary', 'Posted batches'), 2, 'the reversed batch is excluded');
  assert.equal(paise(Number(stat('production_cost', 'Production cost'))), paise(winding.materialCost + winding.directLaborCost + assembly.materialCost + 8000));
  assert.equal(stat('theka_summary', 'Piecework earned'), 23000);
  assert.equal(stat('theka_summary', 'Unpaid'), 0);
  assert.deepEqual([totals('attendance_summary').present, totals('attendance_summary').absent], [1, 1]);
  assert.equal(stat('dispatch_status', 'Ready to ship'), 0, 'a voided invoice is not waiting to ship');
  assert.equal(stat('dispatch_status', 'Delivered'), 1);
  for (const date of ['2026-11-02', '2026-11-04', '2026-11-10', '2026-11-16', today]) {
    for (const row of stockReconciliation(data, date).accounts) assert.equal(row.difference, 0, 'stock at ' + date);
    assert.equal(partyReconciliation(data, 'ar', date).difference, 0, 'AR at ' + date);
    assert.equal(partyReconciliation(data, 'ap', date).difference, 0, 'AP at ' + date);
    assert.equal(data.accounts.reduce((total, account) => total + paise(controlBalanceAt(data, account.code, date,
      creditNormal(account.type) ? 'credit' : 'debit')) * (creditNormal(account.type) ? -1 : 1), 0), 0, 'trial balance at ' + date);
  }
});
