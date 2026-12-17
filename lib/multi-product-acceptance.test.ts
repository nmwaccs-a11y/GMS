/**
 * Multi-product acceptance test.
 *
 * The factory makes washing machines, room heaters and madhanis next to its fans. Starting from an empty
 * ledger, one month runs through the engine functions the screens call: product categories, departments
 * and operations, items, recipes, opening stock, purchasing, sub-assembly and final assembly, Thursday
 * theka, sales, a return, a receipt and the reports. Books-integrity checks run after every posting, and
 * the costs are checked against hand calculations.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { withCurrentAccountNames } from './account-names';
import { assertBooksIntegrity, balance, sum } from './books-integrity';
import { postCustomerPayment } from './customer-payments';
import { buildEmployee, productionCrews } from './employee-records';
import { createBlankLedger, type ErpSeedData } from './erp-seed';
import type { BomRevision, ProductionRun } from './erp-types';
import { paise } from './inventory-cost';
import { applyCashbookEntry } from './finance-registers';
import { buildCatalogItem, type NewItemInput } from './item-master';
import { bomReleaseIssue, buildConsumption, effectiveBom } from './manufacturing-boms';
import { applyPieceRate, batchPieceRate } from './piece-rates';
import { postedProfitAndLoss } from './posted-reports';
import { applyPurchaseAction } from './procurement';
import { productCategories, saveProductCategory } from './product-categories';
import { postProduction } from './production-ledger';
import { nextProductionNumber, prepareProduction } from './production-records';
import { REPORTS, runReport } from './reports';
import { applySale } from './sales';
import { applyStockAdjustment } from './stock-adjustments';
import { applyThekaAction, weeklyThekaLines } from './theka-payroll';
import { departmentList, saveDepartment, saveWorkOperation } from './work-lists';

const today = '2026-11-30';
const owner = 'owner_admin' as const;
const at = (date: string) => ({ at: date + 'T09:00:00Z', role: owner });
const item = (id: string, name: string) => (data: ErpSeedData) => {
  const row = data.items.find(entry => entry.id === id);
  assert.ok(row, 'missing ' + name);
  return row;
};

function input(name: string, kind: NewItemInput['profile']['kind'], subtype: string, baseUnit: NewItemInput['baseUnit'],
  specs: Record<string, string>, categoryId?: string): NewItemInput {
  return { name, baseUnit, status: 'active', reorderLevel: 0,
    profile: { kind, subtype, categoryId, location: 'Main store', tracking: kind === 'wire' ? 'spool' : 'none', specs } };
}

const line = (id: string, componentItemId: string, qtyPerParent: number, unit: 'pcs' | 'kg' = 'pcs') => ({
  id, componentItemId, qtyPerParent, unit, allowancePct: 0, consumptionMode: unit === 'kg' ? 'measured_weight' as const : 'auto_backflush' as const,
});
const recipe = (id: string, parentItemId: string, level: 1 | 2, lines: BomRevision['lines']): BomRevision => ({
  id, code: 'BOM-' + id, parentItemId, level, revision: 'R1', status: 'active', effectiveDate: '2026-11-02', notes: '', lines,
});

function run(data: ErpSeedData, batch: { id: string; stage: ProductionRun['stage']; output: string; good: number; crew: string;
  issued?: Record<string, { issuedQty: number; returnedQty: number }> }) {
  const date = '2026-11-04';
  const level = batch.stage === 'winding' ? 1 : 2;
  const bom = effectiveBom(data.boms, batch.output, level, date);
  assert.ok(bom, 'no recipe for ' + batch.output);
  const index = Object.fromEntries(data.items.map(row => [row.id, row]));
  const entries = Object.fromEntries(bom.lines.map(entry => [entry.componentItemId,
    { issuedQty: undefined, returnedQty: 0, extraRejectedQty: 0, ...batch.issued?.[entry.componentItemId] }]));
  const crews = productionCrews(data.employees, batch.stage, departmentList(data));
  const crew = crews.find(entry => entry.name === batch.crew);
  assert.ok(crew, batch.crew + ' is not a ' + batch.stage + ' crew');
  const run: ProductionRun = {
    id: batch.id, batchNumber: nextProductionNumber(data.productionRuns, batch.stage, date), stage: batch.stage, date,
    outputItemId: batch.output, bomId: bom.id, crewId: crew.id, crewName: crew.name, plannedQty: batch.good, goodQty: batch.good, rejectQty: 0,
    pieceRate: batchPieceRate(data, batch.stage, batch.output, date), materialCost: 0, directLaborCost: 0, scrapCredit: 0,
    unitOutputCost: 0, status: 'posted', consumptionLines: buildConsumption(bom, batch.good, index, entries), scrapLines: [],
  };
  const prepared = prepareProduction(data, run, true);
  return { data: postProduction({ ...data, productionRuns: [prepared, ...data.productionRuns] }, prepared), batch: prepared };
}

test('multi-product month: washing machines, heaters and madhanis from setup to reports', () => {
  let data: ErpSeedData = createBlankLedger();

  // ── 1. Categories, departments and operations ────────────────────────────
  data = { ...data, productCategories: saveProductCategory(data, { name: 'Washing machine', prefix: 'WM', unit: 'pcs', location: 'Finished goods',
    needsMotor: true, status: 'active', fields: [{ label: 'Capacity (kg)', type: 'number', required: true }] }, 'cat-wm') };
  data = { ...data, productCategories: saveProductCategory(data, { name: 'Room heater', prefix: 'HTR', unit: 'pcs', location: 'Finished goods',
    needsMotor: false, status: 'active', fields: [{ label: 'Fuel', type: 'choice', required: true, choices: ['Gas', 'Electric'] }] }, 'cat-htr') };
  data = { ...data, productCategories: saveProductCategory(data, { name: 'Madhani', prefix: 'MDN', unit: 'pcs', location: 'Finished goods',
    needsMotor: true, status: 'active', fields: [{ label: 'Jar size (litres)', type: 'number', required: true }] }, 'cat-mdn') };
  assert.equal(productCategories(data).length, 11, '8 fan categories and 3 new ones');
  data = { ...data, departments: saveDepartment(data, { name: 'Drum shop', stage: 'winding', status: 'active' }, 'dept-drum') };
  data = { ...data, departments: saveDepartment(data, { name: 'Appliance line', stage: 'assembly', status: 'active' }, 'dept-app') };
  data = { ...data, workOperations: saveWorkOperation(data, { name: 'Drum fitting', stage: 'assembly', status: 'active' }, 'op-drum') };

  // ── 2. Items ─────────────────────────────────────────────────────────────
  const add = (id: string, value: NewItemInput) => { data = { ...data, items: [...data.items, buildCatalogItem(data.items, value, id, productCategories(data))] }; };
  add('wire', input('Copper wire 33 SWG', 'wire', 'enamelled_wire', 'kg', { gaugeSystem: 'SWG', gauge: '33', diameter: '0.25', enamel: 'Grade 2' }));
  add('core', input('Madhani stator core', 'component', 'core', 'pcs', { specification: '60 mm 12 slot' }));
  add('sheet', input('Drum sheet SS', 'component', 'housing', 'pcs', { grade: 'SS 304' }));
  add('wmbody', input('Washer body 10 kg', 'component', 'housing', 'pcs', { grade: 'ABS' }));
  add('wmmotor', input('Washer motor 180 W (bought)', 'motor', 'complete_motor', 'pcs', { model: 'WMM180', technology: 'AC induction', supply: 'Buy' }));
  add('burner', input('Burner plate', 'component', 'other', 'pcs', { grade: 'Cast iron' }));
  add('htrbody', input('Heater body 3 plate', 'component', 'housing', 'pcs', { grade: 'Mild steel' }));
  add('jar', input('Madhani jar 5 L', 'component', 'housing', 'pcs', { grade: 'Steel' }));
  add('carton', input('Appliance carton', 'packaging', 'carton', 'pcs', { dimensions: '70x60x90' }));
  add('drum', input('Drum unit 10 kg', 'motor', 'sub_assembly', 'pcs', { model: 'DR10', supply: 'Make' }));
  add('mdnmotor', input('Madhani motor', 'motor', 'wound_stator', 'pcs', { model: 'MM1', technology: 'AC induction', supply: 'Make' }));
  add('washer', input('Twin tub washer 10 kg', 'fan', 'finished_fan', 'pcs', { capacityKg: '10' }, 'cat-wm'));
  add('heater', input('Gas heater 3 plate', 'fan', 'finished_fan', 'pcs', { fuel: 'Gas' }, 'cat-htr'));
  add('madhani', input('Madhani 5 litre', 'fan', 'finished_fan', 'pcs', { jarSizeLitres: '5' }, 'cat-mdn'));
  const sku = (id: string) => item(id, id)(data).sku;
  assert.deepEqual(['washer', 'heater', 'madhani', 'drum', 'mdnmotor'].map(sku), ['WM-000001', 'HTR-000001', 'MDN-000001', 'MTR-000002', 'MTR-000003']);
  assert.equal(item('heater', 'heater')(data).category, 'Room heater');

  // ── 3. Recipes, with the category rules ─────────────────────────────────
  const boms = [
    recipe('drum', 'drum', 1, [line('d1', 'sheet', 2)]),
    recipe('mdnmotor', 'mdnmotor', 1, [line('m1', 'wire', 0.2, 'kg'), line('m2', 'core', 1)]),
    recipe('washer', 'washer', 2, [line('w1', 'wmbody', 1), line('w2', 'drum', 1), line('w3', 'wmmotor', 1), line('w4', 'carton', 1)]),
    recipe('heater', 'heater', 2, [line('h1', 'burner', 3), line('h2', 'htrbody', 1), line('h3', 'carton', 1)]),
    recipe('madhani', 'madhani', 2, [line('k1', 'jar', 1), line('k2', 'mdnmotor', 1), line('k3', 'carton', 1)]),
  ];
  const categories = productCategories(data);
  for (const bom of boms) assert.equal(bomReleaseIssue(bom, data.items, boms, bom.effectiveDate, categories), undefined, bom.id);
  assert.match(bomReleaseIssue({ ...boms[1], lines: boms[1].lines.slice(1) }, data.items, [], undefined, categories) ?? '', /winding wire/);
  assert.match(bomReleaseIssue({ ...boms[4], lines: [boms[4].lines[0], boms[4].lines[2]] }, data.items, [], undefined, categories) ?? '', /used by this madhani/);
  data = { ...data, boms };

  // ── 4. Opening stock, purchases ─────────────────────────────────────────
  const opening = (itemId: string, quantity: number, openingRate: number) => {
    data = applyStockAdjustment(data, { itemId, direction: 'in', quantity, openingRate, opening: true, reason: 'Opening count', date: '2026-11-02' },
      today, 'open-' + itemId).next;
  };
  opening('wire', 10, 3500);
  opening('core', 40, 150);
  opening('carton', 100, 120);
  assert.equal(balance(data, '1210'), 35000 + 6000 + 12000);
  data = { ...data,
    suppliers: [{ id: 'sup', code: 'SUP-0001', name: 'Appliance Parts Co', city: 'Gujranwala', phone: '', status: 'active', specialty: '', paymentTermsDays: 30, payableBalance: 0 }],
    dealers: [{ id: 'dlr', code: 'CUS-0001', name: 'Home Appliances Multan', city: 'Multan', phone: '', status: 'active', territory: '', creditLimit: 5000000,
      paymentTermsDays: 30, customerType: 'dealer', outstandingBalance: 0, overdueAmount: 0 }] };
  data = applyPurchaseAction(data, { kind: 'direct_invoice', date: '2026-11-03', supplierId: 'sup', supplierReference: 'APC-1', notes: '', labor: 0, additional: 0,
    lines: [{ itemId: 'sheet', quantity: 60, rate: 800 }, { itemId: 'wmbody', quantity: 30, rate: 1500 }, { itemId: 'burner', quantity: 60, rate: 200 },
      { itemId: 'htrbody', quantity: 20, rate: 900 }, { itemId: 'jar', quantity: 40, rate: 700 }] }, 'bill-parts').data;
  assertBooksIntegrity(data, 'parts bill', today);
  data = applyPurchaseAction(data, { kind: 'order', date: '2026-11-03', expectedDate: '2026-11-03', supplierId: 'sup', itemId: 'wmmotor', quantity: 20, rate: 2400 }, 'po-motor').data;
  data = applyPurchaseAction(data, { kind: 'receive', date: '2026-11-03', orderId: data.purchaseOrders[0].id, quantity: 20, freight: 1000, notes: '' }, 'grn-motor').data;
  assert.equal(item('wmmotor', 'washer motor')(data).weightedAvgCost, 2450, 'bought motor: (20 × 2,400 + 1,000 freight) / 20');
  assert.equal(balance(data, '1220'), 49000, 'a bought sub-assembly is held in WIP & Sub-assemblies');
  data = applyPurchaseAction(data, { kind: 'invoice', date: '2026-11-03', receiptId: data.goodsReceipts[0].id, supplierReference: 'APC-2' }, 'bill-motor').data;
  assert.equal(balance(data, '2010'), 48000 + 45000 + 12000 + 18000 + 28000 + 49000);
  assertBooksIntegrity(data, 'purchases', today);

  // ── 5. Crews and piece rates ─────────────────────────────────────────────
  const hire = (id: string, name: string, department: string, crewName: string) => {
    const row = buildEmployee(data.employees, { name, designation: 'Karigar', department, shift: 'Unassigned', status: 'active', crewName,
      earningMethod: 'theka_piece_rate', paymentSchedule: 'weekly_thursday', baseRate: 1, phone: '', cnic: '', bankName: '', bankAccount: '',
      startDate: '2026-11-02' } as Parameters<typeof buildEmployee>[1], id, undefined, undefined, departmentList(data));
    data = { ...data, employees: [...data.employees, row] };
  };
  hire('e1', 'Bilal', 'Drum shop', 'Drum crew');
  hire('e2', 'Rasheed', 'Motor Winding', 'Winding crew');
  hire('e3', 'Zahid', 'Appliance line', 'Appliance line');
  assert.deepEqual(productionCrews(data.employees, 'winding', departmentList(data)).map(crew => crew.name), ['Drum crew', 'Winding crew']);
  assert.deepEqual(productionCrews(data.employees, 'assembly', departmentList(data)).map(crew => crew.name), ['Appliance line']);
  const rate = (operation: string, id: string, value: number) => {
    data = applyPieceRate(data, { operation, modelCode: sku(id), ratePerGoodUnit: value, effectiveFrom: '2026-11-01' }, 'rate-' + operation + id);
  };
  rate('Motor Winding', 'drum', 40);
  rate('Motor Winding', 'mdnmotor', 30);
  rate('Fan Assembly', 'washer', 200);
  rate('Drum fitting', 'washer', 50);
  rate('Fan Assembly', 'heater', 90);
  rate('Fan Assembly', 'madhani', 60);
  assert.equal(batchPieceRate(data, 'assembly', 'washer', '2026-11-04'), 250, 'washer pays assembly and drum fitting');
  assert.equal(batchPieceRate(data, 'assembly', 'heater', '2026-11-04'), 90);

  // ── 6. Sub-assembly and final assembly ──────────────────────────────────
  let produced = run(data, { id: 'b-drum', stage: 'winding', output: 'drum', good: 20, crew: 'Drum crew' });
  data = produced.data;
  assert.equal(item('drum', 'drum')(data).weightedAvgCost, 1640, '2 sheets × 800 + 40');
  produced = run(data, { id: 'b-mm', stage: 'winding', output: 'mdnmotor', good: 30, crew: 'Winding crew', issued: { wire: { issuedQty: 6.2, returnedQty: 0.2 } } });
  data = produced.data;
  assert.equal(item('mdnmotor', 'madhani motor')(data).weightedAvgCost, 880, '0.2 kg × 3,500 + 150 core + 30');
  assertBooksIntegrity(data, 'sub-assembly', today);
  produced = run(data, { id: 'b-wm', stage: 'assembly', output: 'washer', good: 15, crew: 'Appliance line' });
  data = produced.data;
  assert.equal(item('washer', 'washer')(data).weightedAvgCost, 5960, 'body 1,500 + drum 1,640 + motor 2,450 + carton 120 + 200 + 50');
  produced = run(data, { id: 'b-htr', stage: 'assembly', output: 'heater', good: 20, crew: 'Appliance line' });
  data = produced.data;
  assert.equal(item('heater', 'heater')(data).weightedAvgCost, 1710, '3 burners × 200 + body 900 + carton 120 + 90');
  produced = run(data, { id: 'b-mdn', stage: 'assembly', output: 'madhani', good: 25, crew: 'Appliance line' });
  data = produced.data;
  assert.equal(item('madhani', 'madhani')(data).weightedAvgCost, 1760, 'jar 700 + motor 880 + carton 120 + 60');
  assert.equal(balance(data, '1220'), 5 * 1640 + 5 * 880 + 5 * 2450, 'left in WIP: 5 drums, 5 madhani motors, 5 bought motors');
  assert.equal(balance(data, '1230'), 15 * 5960 + 20 * 1710 + 25 * 1760);
  assert.equal(balance(data, '2110'), 20 * 40 + 30 * 30 + 15 * 250 + 20 * 90 + 25 * 60);
  assertBooksIntegrity(data, 'final assembly', today);

  // ── 7. Thursday theka ───────────────────────────────────────────────────
  const payroll = weeklyThekaLines(data, '2026-11-05');
  assert.equal(sum(payroll.map(entry => entry.grossEarnings)), 8750);
  const payActor = { at: '2026-11-05T12:00:00Z', role: owner, today, id: 'theka' };
  data = applyThekaAction(data, { type: 'approve', payDate: '2026-11-05', lineIds: payroll.map(entry => entry.id) }, payActor);
  // No cash has come in yet, so the payout is refused until the owner puts money in.
  assert.throws(() => applyThekaAction(data, { type: 'pay', payDate: '2026-11-05', lineId: payroll[0].id, method: 'Cash', date: '2026-11-05' }, { ...payActor, id: 'theka-early' }),
    /Cash in Hand.*PKR 0 left to spend on 2026-11-05/);
  data = applyCashbookEntry(data, { kind: 'receipt', date: '2026-11-05', amount: 10000, cashCode: '1010', offsetCode: '3010', memo: 'Owner capital for payroll' }, 'capital', today);
  for (const [index, entry] of payroll.entries()) {
    data = applyThekaAction(data, { type: 'pay', payDate: '2026-11-05', lineId: entry.id, method: 'Cash', date: '2026-11-05' }, { ...payActor, id: 'theka-' + index });
  }
  assert.equal(balance(data, '2110'), 0);
  assert.equal(balance(data, '1010'), 10000 - 8750);
  assertBooksIntegrity(data, 'theka paid', today);

  // ── 8. Sales, a return and a receipt ────────────────────────────────────
  data = applySale(data, { kind: 'invoice', date: '2026-11-09', dealerId: 'dlr', itemId: 'washer', quantity: 10, unitPrice: 9000, discount: 0 }, 'inv-wm', at('2026-11-09')).data;
  data = applySale(data, { kind: 'invoice', date: '2026-11-09', dealerId: 'dlr', itemId: 'heater', quantity: 12, unitPrice: 2500, discount: 0 }, 'inv-htr', at('2026-11-09')).data;
  data = applySale(data, { kind: 'invoice', date: '2026-11-09', dealerId: 'dlr', itemId: 'madhani', quantity: 20, unitPrice: 2800, discount: 2000 }, 'inv-mdn', at('2026-11-09')).data;
  assert.throws(() => applySale(data, { kind: 'invoice', date: '2026-11-09', dealerId: 'dlr', itemId: 'washer', quantity: 6, unitPrice: 9000, discount: 0 }, 'too-many', at('2026-11-09')),
    /units in stock/);
  assert.equal(balance(data, '4010'), 90000 + 30000 + 54000);
  assert.equal(balance(data, '5010'), 10 * 5960 + 12 * 1710 + 20 * 1760);
  assertBooksIntegrity(data, 'sales', today);
  data = { ...data, dispatches: data.dispatches.map(row => ({ ...row, status: 'delivered' as const })) };
  const madhaniInvoice = data.salesInvoices.find(row => row.lines.some(entry => entry.itemId === 'madhani'))!;
  data = applySale(data, { kind: 'return', date: '2026-11-10', invoiceId: madhaniInvoice.id, lineIndex: 0, quantity: 2, reason: 'Jar leaking' }, 'sr-mdn', at('2026-11-10')).data;
  assert.equal(item('madhani', 'madhani')(data).onHand, 7);
  assert.equal(balance(data, '1100'), 174000 - 5400, 'credit at the discounted price 2 × 2,700');
  assertBooksIntegrity(data, 'sales return', today);
  data = postCustomerPayment(data, { dealerId: 'dlr', invoiceNumber: data.salesInvoices.find(row => row.id === 'inv-wm' || row.totalAmount === 90000)!.invoiceNumber,
    amount: 90000, method: 'Bank Transfer', reference: 'TT-9' }, 'rcpt-1', '2026-11-12').next;
  assert.equal(balance(data, '1100'), 168600 - 90000);
  assertBooksIntegrity(data, 'receipt', today);

  // ── 9. Reports ──────────────────────────────────────────────────────────
  const pnl = postedProfitAndLoss(data, '2026-11-01', today);
  const soldCost = 10 * 5960 + 12 * 1710 + 18 * 1760;
  assert.equal(pnl.netSales, 174000 - 5400);
  assert.equal(paise(pnl.totalCogs), paise(soldCost));
  const results = new Map(REPORTS.filter(report => report.build).map(report => [report.id,
    runReport(report, { data, start: '2026-11-01', end: today, today, party: { kind: 'customer', id: 'dlr' } })!]));
  const byCategory = results.get('sales_by_category')!;
  const row = (name: string) => byCategory.rows.find(entry => entry.values.category === name)?.values;
  assert.deepEqual([row('Washing machine')?.net, row('Washing machine')?.profit], [90000, 90000 - 59600]);
  assert.deepEqual([row('Room heater')?.net, row('Room heater')?.profit], [30000, 30000 - 20520]);
  assert.deepEqual([row('Madhani')?.qty, row('Madhani')?.net, row('Madhani')?.cost], [18, 54000 - 5400, 18 * 1760]);
  assert.equal(byCategory.totals?.net, pnl.netSales, 'sales by category ties to the profit and loss');
  assert.equal(paise(Number(byCategory.totals?.cost)), paise(soldCost));
  const stock = results.get('stock_summary');
  assert.ok(stock, 'stock summary report ran');
  assert.equal(paise(Number(stock.totals?.value)), paise(balance(data, '1210') + balance(data, '1220') + balance(data, '1230') + balance(data, '1240')),
    'stock summary ties to the inventory accounts');
  assert.equal(paise(balance(data, '1230')), paise(5 * 5960 + 8 * 1710 + 7 * 1760), 'finished goods left: 5 washers, 8 heaters, 7 madhanis');

  // New books use the products-neutral account names.
  const names = Object.fromEntries(withCurrentAccountNames(data).accounts.map(account => [account.code, account.name]));
  assert.deepEqual([names['1220'], names['1230'], names['4010'], names['5010']],
    ['WIP & Sub-assemblies', 'Finished Goods Inventory', 'Wholesale Sales Revenue', 'Cost of Goods Sold']);
});
