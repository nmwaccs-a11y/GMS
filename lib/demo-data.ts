/**
 * Dummy data for trying out the ERP: one month at a small fan factory, posted through the same engine
 * functions the screens call, so stock, costing, ledgers and reports all agree. Every record it creates is
 * listed in `demoData`, which is how it can be removed again without touching the user's own records.
 */
import { applyAttendance } from './attendance';
import { adjustProductionRate, adjustReceiptCost } from './cost-adjustments';
import { postCustomerPayment } from './customer-payments';
import { inspectDamageClaim, receiveDamageClaim, settleDamageClaim } from './damage-claims';
import { buildEmployee, type NewEmployee } from './employee-records';
import type { ErpSeedData } from './erp-seed';
import type { BomRevision, ProductionRun } from './erp-types';
import { applyCashbookEntry } from './finance-registers';
import { buildCatalogItem, type NewItemInput } from './item-master';
import { bomReleaseIssue, buildConsumption, effectiveBom } from './manufacturing-boms';
import { createParchi, settleParchi } from './parchi';
import { postSupplierPayment, supplierInvoiceBalance } from './party-ledger';
import { cleanPartyInput, nextPartyCode, postPartyOpening, type PartyInput } from './party-master';
import { applyPieceRate, batchPieceRate } from './piece-rates';
import { reversePosting } from './posting-reversals';
import { applyPurchaseAction } from './procurement';
import { productCategories } from './product-categories';
import { postProduction } from './production-ledger';
import { nextProductionNumber, prepareProduction } from './production-records';
import { applySale } from './sales';
import { applyStockAdjustment } from './stock-adjustments';
import { applyThekaAction, weeklyThekaLines } from './theka-payroll';
import { departmentList } from './work-lists';

/**
 * What removing the dummy data does with each part of the ledger:
 * `entry`  – posted work. All of it goes, because anything entered while dummy data was loaded was built on it.
 * `master` – the dummy records go; records the user added stay.
 * `keep`   – settings, left alone.
 * The type makes a new part of the ledger fail to compile until it is classified here.
 */
const PARTS: Record<keyof ErpSeedData, 'entry' | 'master' | 'keep'> = {
  items: 'master', boms: 'master', suppliers: 'master', dealers: 'master', employees: 'master', pieceRates: 'master',
  accounts: 'master', accountCategories: 'master', productCategories: 'master', departments: 'master',
  workOperations: 'master', workShifts: 'master', priceLists: 'master',
  factoryDetails: 'keep', demoData: 'keep',
  partyOpenings: 'entry', parchis: 'entry', customerRefunds: 'entry', salesPriceNotes: 'entry', costAdjustments: 'entry',
  accountingClosedThrough: 'entry', accountingCloses: 'entry', entryCorrections: 'entry', salesOrders: 'entry',
  damageClaims: 'entry', duplicateDispatchNotes: 'entry', deletedSalesDraftNumbers: 'entry', salesReturns: 'entry',
  purchaseReturns: 'entry', purchaseOrders: 'entry', goodsReceipts: 'entry', purchaseInvoices: 'entry',
  stockMovements: 'entry', productionRuns: 'entry', attendance: 'entry', leaveRequests: 'entry', thekaLines: 'entry',
  thekaExceptions: 'entry', salesInvoices: 'entry', dispatches: 'entry', customerReceipts: 'entry', expenses: 'entry',
  payments: 'entry', journalEntries: 'entry',
};
const FIELDS = Object.keys(PARTS) as (keyof ErpSeedData)[];

/** Records are named by the same field the database stores them under. */
function keyOf(field: string, record: unknown) {
  if (typeof record === 'string') return record;
  const row = record as { id?: string; code?: string; employeeId?: string };
  return (field === 'accounts' ? row.code : field === 'attendance' ? row.employeeId : row.id) ?? '';
}
const listOf = (data: ErpSeedData, field: keyof ErpSeedData) => {
  const value = data[field];
  return Array.isArray(value) ? value as unknown[] : [];
};

/** Why dummy data cannot be loaded into this ledger; undefined when it can. */
export function demoDataBlocker(data: ErpSeedData): string | undefined {
  if (data.demoData) return 'Dummy data is already loaded.';
  const posted = FIELDS.some(field => PARTS[field] === 'entry' && field !== 'deletedSalesDraftNumbers' && listOf(data, field).length > 0)
    || data.items.some(item => item.onHand !== 0) || data.accounts.some(account => account.balance !== 0);
  if (posted || data.accountingClosedThrough) {
    return 'This ledger already has your own entries. Dummy data can only be loaded before anything is posted, so it never mixes with real records.';
  }
}

const OWN_ENTRY_LABELS: [keyof ErpSeedData, string][] = [
  ['purchaseOrders', 'purchase orders'], ['goodsReceipts', 'goods receipts'], ['purchaseInvoices', 'supplier bills'],
  ['purchaseReturns', 'purchase returns'], ['productionRuns', 'production batches'], ['salesOrders', 'sales orders'],
  ['salesInvoices', 'sales invoices'], ['salesReturns', 'sales returns'], ['customerReceipts', 'customer payments'],
  ['payments', 'payments'], ['expenses', 'expenses'], ['parchis', 'parchis'], ['damageClaims', 'damage claims'],
  ['partyOpenings', 'opening balances'], ['attendance', 'attendance sheets'], ['leaveRequests', 'leave requests'],
  ['journalEntries', 'ledger journals'], ['stockMovements', 'stock movements'],
];

/** What the user posted after loading the dummy data. Removing the dummy data removes these too. */
export function entriesAddedSinceDemo(data: ErpSeedData): { label: string; count: number }[] {
  if (!data.demoData) return [];
  return OWN_ENTRY_LABELS.flatMap(([field, label]) => {
    const loaded = new Set(data.demoData!.records[field] ?? []);
    const count = listOf(data, field).filter(record => !loaded.has(keyOf(field, record))).length;
    return count ? [{ label, count }] : [];
  });
}

/** The ledger without the dummy data: posted entries cleared, balances at zero, the user's own records kept. */
export function removeDemoData(data: ErpSeedData): ErpSeedData {
  if (!data.demoData) throw new Error('No dummy data is loaded.');
  const { records } = data.demoData;
  const next = { ...data } as unknown as Record<string, unknown>;
  for (const field of FIELDS) {
    if (PARTS[field] === 'keep' || data[field] === undefined) continue;
    if (PARTS[field] === 'entry') {
      if (Array.isArray(data[field])) next[field] = [];
      else delete next[field];
    } else {
      const loaded = new Set(records[field] ?? []);
      next[field] = listOf(data, field).filter(record => !loaded.has(keyOf(field, record)));
    }
  }
  delete next.demoData;
  const result = next as unknown as ErpSeedData;
  // The records the user added stay, but the stock and balances they picked up came from entries now removed.
  result.items = result.items.map(item => ({ ...item, onHand: 0, heldQty: undefined, weightedAvgCost: 0, inventoryCost: undefined }));
  result.dealers = result.dealers.map(dealer => ({ ...dealer, outstandingBalance: 0, overdueAmount: 0 }));
  result.suppliers = result.suppliers.map(supplier => ({ ...supplier, payableBalance: 0 }));
  result.accounts = result.accounts.map(account => ({ ...account, balance: 0 }));
  // A recipe of the user's own cannot keep parts that no longer exist.
  const items = new Set(result.items.map(item => item.id));
  result.boms = result.boms.filter(bom => items.has(bom.parentItemId) && bom.lines.every(line => items.has(line.componentItemId)));
  return result;
}

/** The dummy month is written around this Monday and moved by whole weeks, so weekly payroll days stay weekly. */
const ANCHOR = Date.UTC(2026, 11, 21);
const DAY = 86_400_000;

/** Adds the dummy month to the ledger, dated in the weeks up to `today`. */
export function addDemoData(current: ErpSeedData, today: string, newId: () => string = () => 'demo-' + crypto.randomUUID()): ErpSeedData {
  const blocked = demoDataBlocker(current);
  if (blocked) throw new Error(blocked);
  const shift = Math.floor((Date.parse(today + 'T00:00:00Z') - ANCHOR) / (7 * DAY)) * 7 * DAY;
  /** Day of the month being written: 1 is three weeks before the anchor Monday. */
  const on = (day: number) => new Date(Date.UTC(2026, 11, day) + shift).toISOString().slice(0, 10);
  const OWNER = 'owner_admin' as const;
  const ids: Record<string, string> = {};
  let data = current;

  function party(key: string, kind: 'supplier' | 'customer', input: PartyInput, opening?: number) {
    const supplier = kind === 'supplier';
    const clean = cleanPartyInput(kind, input);
    const parties = supplier ? data.suppliers : data.dealers;
    const id = ids[key] = newId();
    const common = { id, code: nextPartyCode(kind, parties.map(row => row.code)), name: clean.name, city: clean.city, phone: clean.phone, status: clean.status, ...clean.extra };
    data = supplier
      ? { ...data, suppliers: [...data.suppliers, { ...common, specialty: clean.extra.specialty ?? '', paymentTermsDays: clean.terms, payableBalance: 0 }] }
      : { ...data, dealers: [...data.dealers, { ...common, territory: clean.extra.territory ?? '', creditLimit: clean.limit,
        paymentTermsDays: clean.terms, customerType: input.customerType ?? 'dealer', outstandingBalance: 0, overdueAmount: 0 }] };
    if (opening) data = postPartyOpening(data, { side: supplier ? 'ap' : 'ar', partyId: id, date: on(1), amount: opening }, newId(), OWNER, today).data;
  }

  const LOCATION: Record<string, string> = { fan: 'Finished goods', motor: 'Motor store', wire: 'Raw material store', component: 'Component store', packaging: 'Packing store', scrap: 'Scrap store' };
  function item(key: string, name: string, kind: NewItemInput['profile']['kind'], subtype: string, baseUnit: NewItemInput['baseUnit'],
    specs: Record<string, string>, extra: { categoryId?: string; reorderLevel?: number; opening?: { quantity: number; rate: number } } = {}) {
    const id = ids[key] = newId();
    const input: NewItemInput = { name, baseUnit, status: 'active', reorderLevel: extra.reorderLevel ?? 0,
      profile: { kind, subtype, categoryId: extra.categoryId, location: LOCATION[kind as string] ?? 'Main store',
        tracking: kind === 'wire' || kind === 'scrap' || kind === 'fan' || kind === 'motor' ? 'lot' : 'none', specs } as NewItemInput['profile'] };
    data = { ...data, items: [buildCatalogItem(data.items, input, id, productCategories(data)), ...data.items] };
    if (extra.opening) {
      const { quantity, rate } = extra.opening;
      data = applyStockAdjustment(data, { itemId: id, direction: 'in', quantity, openingRate: rate, opening: true, date: on(1), reason: 'Opening stock (dummy data)' }, today, newId()).next;
    }
  }

  function recipe(outputKey: string, level: 1 | 2, lines: [string, number][]) {
    const output = data.items.find(row => row.id === ids[outputKey])!;
    const bom: BomRevision = { id: newId(), code: 'BOM-' + output.sku, parentItemId: output.id, level, revision: 'R1', status: 'active',
      effectiveDate: on(1), notes: 'Dummy recipe',
      lines: lines.map(([key, qty]) => {
        const unit = data.items.find(row => row.id === ids[key])!.baseUnit as 'pcs' | 'kg';
        return { id: newId(), componentItemId: ids[key], qtyPerParent: qty, unit, allowancePct: unit === 'kg' ? 2 : 0,
          consumptionMode: unit === 'kg' ? 'measured_weight' as const : 'auto_backflush' as const };
      }) };
    const issue = bomReleaseIssue(bom, data.items, data.boms, undefined, productCategories(data));
    if (issue) throw new Error(output.name + ': ' + issue);
    data = { ...data, boms: [bom, ...data.boms] };
  }

  function employee(key: string, input: Partial<NewEmployee> & Pick<NewEmployee, 'name' | 'designation' | 'department' | 'earningMethod' | 'paymentSchedule' | 'baseRate'>) {
    const id = ids[key] = newId();
    const row = buildEmployee(data.employees, { shift: 'Unassigned', status: 'active', phone: '', cnic: '', bankName: '', bankAccount: '', startDate: on(1), ...input } as NewEmployee,
      id, undefined, data.workShifts, departmentList(data));
    data = { ...data, employees: [...data.employees, row] };
  }

  const itemId = (id: string) => data.items.find(row => row.id === id)!;
  function rate(operation: string, key: string, ratePerGoodUnit: number, day = 1) {
    data = applyPieceRate(data, { operation, modelCode: itemId(ids[key]).sku, ratePerGoodUnit, effectiveFrom: on(day) }, newId());
  }

  /** Posts a batch. `issued` gives measured issue and return per component, `extra` the units spoiled beyond the recipe. */
  function batch(stage: ProductionRun['stage'], outputKey: string, day: number, good: number, crewKey: string, output: [string, number][],
    opts: { reject?: number; issued?: Record<string, [number, number]>; extra?: Record<string, number>; scrap?: [string, number][]; reason?: string } = {}) {
    const date = on(day);
    const bom = effectiveBom(data.boms, ids[outputKey], stage === 'winding' ? 1 : 2, date)!;
    const items = Object.fromEntries(data.items.map(row => [row.id, row]));
    const keyFor = (id: string) => Object.keys(ids).find(key => ids[key] === id)!;
    const entries = Object.fromEntries(bom.lines.map(line => {
      const issued = opts.issued?.[keyFor(line.componentItemId)];
      return [line.componentItemId, { issuedQty: issued?.[0], returnedQty: issued?.[1] ?? 0, extraRejectedQty: opts.extra?.[keyFor(line.componentItemId)] ?? 0 }];
    }));
    const crew = data.employees.find(row => row.id === ids[crewKey])!;
    const run: ProductionRun = {
      id: newId(), batchNumber: nextProductionNumber(data.productionRuns, stage, date), stage, date, outputItemId: ids[outputKey], bomId: bom.id,
      crewId: crew.crewId!, crewName: crew.crewName!, plannedQty: good + (opts.reject ?? 0), goodQty: good, rejectQty: opts.reject ?? 0,
      pieceRate: batchPieceRate(data, stage, ids[outputKey], date), materialCost: 0, directLaborCost: 0, scrapCredit: 0, unitOutputCost: 0,
      status: 'posted', consumptionLines: buildConsumption(bom, good, items, entries),
      scrapLines: (opts.scrap ?? []).map(([key, quantity]) => ({ itemId: ids[key], quantity, unit: 'kg' as const, unitCost: itemId(ids[key]).weightedAvgCost })),
      workerOutput: output.map(([key, goodQty]) => ({ employeeId: ids[key], employeeName: data.employees.find(row => row.id === ids[key])!.name, goodQty })),
      notes: opts.reject ? opts.reject + ' units failed testing' : '', varianceReason: opts.reason ?? '',
    };
    const prepared = prepareProduction(data, run, true);
    data = postProduction({ ...data, productionRuns: [prepared, ...data.productionRuns] }, prepared);
    return prepared;
  }

  function cash(kind: 'receipt' | 'payment', day: number, amount: number, cashCode: '1010' | '1020', offsetCode: string, memo: string) {
    data = applyCashbookEntry(data, { kind, date: on(day), amount, cashCode, offsetCode, memo }, newId(), today);
  }
  function purchase(action: Parameters<typeof applyPurchaseAction>[1]) {
    const result = applyPurchaseAction(data, action, newId());
    data = result.data;
    return result.reference;
  }
  function sale(action: Parameters<typeof applySale>[1]) {
    const result = applySale(data, action, newId(), { at: action.date + 'T10:00:00+05:00', role: OWNER });
    data = result.data;
    return result.reference;
  }
  const receiptOf = (grn: string) => data.goodsReceipts.find(row => row.grnNumber === grn)!;
  const billOf = (reference: string) => data.purchaseInvoices.find(row => row.invoiceNumber === reference)!;
  const invoiceOf = (reference: string) => data.salesInvoices.find(row => row.invoiceNumber === reference)!;
  function receive(orderRef: string, day: number, quantity: number, freight: number, extra: Record<string, unknown> = {}) {
    const order = data.purchaseOrders.find(row => row.poNumber === orderRef)!;
    return purchase({ kind: 'receive', date: on(day), orderId: order.id, quantity, freight, notes: 'Dummy delivery', ...extra });
  }
  const bill = (grn: string, day: number, supplierReference: string) =>
    purchase({ kind: 'invoice', date: on(day), receiptId: receiptOf(grn).id, supplierReference });
  function directBill(supplier: string, day: number, supplierReference: string, lines: [string, number, number][], labor: number, additional: number) {
    return purchase({ kind: 'direct_invoice', date: on(day), supplierId: ids[supplier], supplierReference, notes: '', labor, additional,
      lines: lines.map(([key, quantity, price]) => ({ itemId: ids[key], quantity, rate: price })) });
  }
  function payBill(reference: string, amount: number, method: 'Cash' | 'Bank Transfer' | 'Cheque', day: number) {
    data = postSupplierPayment(data, { invoiceId: billOf(reference).id, amount, method, date: on(day) }, newId(), OWNER).data;
  }
  function collect(dealer: string, invoiceNumber: string, amount: number, method: 'Cash' | 'Bank Transfer' | 'Cheque', reference: string, day: number, manualInvoice = false) {
    data = postCustomerPayment(data, { dealerId: ids[dealer], invoiceNumber, amount, method, reference, manualInvoice }, newId(), on(day)).next;
  }
  function order(dealer: string, day: number, delivery: number, lines: [string, number, number][]) {
    return sale({ kind: 'order', date: on(day), deliveryDate: on(delivery), dealerId: ids[dealer],
      lines: lines.map(([key, quantity, unitPrice]) => ({ itemId: ids[key], quantity, unitPrice })) });
  }
  function invoice(dealer: string, day: number, lines: [string, number, number][], opts: { orderRef?: string; discount?: number; taxRate?: number } = {}) {
    const source = opts.orderRef ? data.salesOrders!.find(row => row.number === opts.orderRef) : undefined;
    return sale({ kind: 'invoice', date: on(day), dealerId: ids[dealer], discount: opts.discount ?? 0, taxRate: opts.taxRate, orderId: source?.id,
      lines: lines.map(([key, quantity, unitPrice]) => ({ itemId: ids[key], quantity, unitPrice, ...(source ? { orderId: source.id } : {}) })) });
  }
  function ship(invoiceNumber: string, steps: number, vehicle: string, bilty: string, day: number) {
    for (let step = 0; step < steps; step += 1) {
      const target = data.dispatches.find(row => row.invoiceNumber === invoiceNumber)!;
      const status: 'dispatched' | 'delivered' = target.status === 'ready_to_ship' ? 'dispatched' : 'delivered';
      data = { ...data,
        dispatches: data.dispatches.map(row => row.id === target.id ? { ...row, status,
          dispatchedDate: row.dispatchedDate ?? (row.status === 'ready_to_ship' ? on(day) : row.date), vehicleNumber: vehicle, biltyNumber: bilty } : row),
        salesInvoices: data.salesInvoices.map(row => row.invoiceNumber === invoiceNumber ? { ...row, dispatchStatus: status } : row) };
    }
  }
  function salesReturn(invoiceRef: string, quantity: number, condition: 'saleable' | 'quarantine', day: number) {
    sale({ kind: 'return', date: on(day), invoiceId: invoiceOf(invoiceRef).id, lineIndex: 0, quantity, condition,
      reason: condition === 'saleable' ? 'Wrong colour' : 'Motor noise' });
  }
  function theka(day: number, bonus?: { crewKey: string; amount: number }) {
    const payDate = on(day);
    const actor = () => ({ at: payDate + 'T15:00:00+05:00', role: OWNER, today, id: newId() });
    if (bonus) {
      const crewId = data.employees.find(row => row.id === ids[bonus.crewKey])!.crewId;
      const line = weeklyThekaLines(data, payDate).find(row => row.crewId === crewId)!;
      data = applyThekaAction(data, { type: 'adjust', payDate, lineId: line.id, amount: bonus.amount, reason: 'Quality bonus for zero rejects' }, actor());
    }
    data = applyThekaAction(data, { type: 'approve', payDate, lineIds: weeklyThekaLines(data, payDate).map(line => line.id) }, actor());
    for (const line of weeklyThekaLines(data, payDate)) {
      data = applyThekaAction(data, { type: 'pay', payDate, lineId: line.id, method: 'Cash', date: payDate }, actor());
    }
  }

  // Week 1: capital, parties, items, recipes, people, rates.
  cash('receipt', 1, 2000000, '1020', '3010', 'Dummy owner capital');
  cash('receipt', 1, 250000, '1010', '3010', 'Dummy cash float');

  party('supCopper', 'supplier', { name: 'Demo Copper Wire Traders', city: 'Lahore', phone: '042-35550101', province: 'Punjab', specialty: 'Enamelled copper wire', paymentTermsDays: 30 });
  party('supSteel', 'supplier', { name: 'Demo Steel & Stampings', city: 'Gujranwala', phone: '055-35550102', province: 'Punjab', specialty: 'Cores, blades, bodies', paymentTermsDays: 15 }, 50000);
  party('supParts', 'supplier', { name: 'Demo Electric Parts Co', city: 'Karachi', phone: '021-35550103', province: 'Sindh', specialty: 'Capacitors, cartons, motors', paymentTermsDays: 30 });
  party('cusA', 'customer', { name: 'Demo Al-Noor Electronics', city: 'Lahore', phone: '042-35550201', province: 'Punjab', customerType: 'dealer', creditLimit: 1500000, paymentTermsDays: 30, territory: 'Lahore' }, 100000);
  party('cusB', 'customer', { name: 'Demo Faisal Fan House', city: 'Faisalabad', phone: '041-35550202', province: 'Punjab', customerType: 'dealer', creditLimit: 800000, paymentTermsDays: 15, territory: 'Faisalabad' });
  party('cusC', 'customer', { name: 'Demo counter customer', city: 'Gujranwala', phone: '055-35550203', province: 'Punjab', customerType: 'retailer', paymentTermsDays: 0 });

  item('wire', 'Demo copper wire 27 SWG', 'wire', 'enamelled_wire', 'kg', { gaugeSystem: 'SWG', gauge: '27', diameter: '0.42', enamel: 'Class H' }, { reorderLevel: 30 });
  item('core', 'Demo stator core 56"', 'component', 'core', 'pcs', { specification: '120 mm stack, 36 slot' }, { reorderLevel: 30 });
  item('blade', 'Demo blade set 56"', 'component', 'matched_set', 'set', { contents: '3 aluminium blades' }, { reorderLevel: 30 });
  item('body', 'Demo fan body and canopy 56"', 'component', 'housing', 'pcs', { grade: 'Die-cast aluminium' }, { reorderLevel: 30 });
  item('cap', 'Demo capacitor 2.5 µF', 'component', 'capacitor', 'pcs', { capacitance: '2.5', voltage: '450 V AC' }, { reorderLevel: 50, opening: { quantity: 100, rate: 50 } });
  item('carton', 'Demo carton 56"', 'packaging', 'carton', 'pcs', { dimensions: '60 x 30 x 25 cm' }, { reorderLevel: 50, opening: { quantity: 50, rate: 100 } });
  item('scrapCu', 'Demo copper scrap', 'scrap', 'recyclable', 'kg', { material: 'Copper', grade: 'Bare copper', stage: 'Winding' }, { opening: { quantity: 2, rate: 1500 } });
  item('stator', 'Demo wound stator 56"', 'motor', 'wound_stator', 'pcs', { model: 'DEMO-56', technology: 'AC induction', supply: 'Make' });
  item('bmotor', 'Demo bracket motor 18" (bought)', 'motor', 'complete_motor', 'pcs', { model: 'DBM-18', technology: 'AC induction', supply: 'Buy' });
  item('deluxe', 'Demo Deluxe 56" ceiling fan', 'fan', 'finished_fan', 'pcs', { model: 'Demo Deluxe', size: '56"', finish: 'Brown', power: 'AC', technology: 'AC induction' }, { categoryId: 'cat-fan-ceiling' });
  item('bracket', 'Demo Bracket 18" wall fan', 'fan', 'finished_fan', 'pcs', { model: 'Demo Bracket', size: '18"', finish: 'White', power: 'AC', technology: 'AC induction' }, { categoryId: 'cat-fan-bracket' });

  recipe('stator', 1, [['wire', 0.5], ['core', 1]]);
  recipe('deluxe', 2, [['stator', 1], ['blade', 1], ['body', 1], ['cap', 1], ['carton', 1]]);
  recipe('bracket', 2, [['bmotor', 1], ['cap', 1], ['carton', 1]]);

  employee('w1', { name: 'Demo Rasheed (winder)', designation: 'Winding karigar', department: 'Motor Winding', earningMethod: 'theka_piece_rate', paymentSchedule: 'weekly_thursday', baseRate: 1, crewName: 'Demo winding crew' });
  employee('w2', { name: 'Demo Akram (winder)', designation: 'Winding karigar', department: 'Motor Winding', earningMethod: 'theka_piece_rate', paymentSchedule: 'weekly_thursday', baseRate: 1, crewName: 'Demo winding crew' });
  employee('a1', { name: 'Demo Zahid (assembler)', designation: 'Assembly karigar', department: 'Fan Assembly', earningMethod: 'theka_piece_rate', paymentSchedule: 'weekly_thursday', baseRate: 1, crewName: 'Demo assembly line' });
  employee('a2', { name: 'Demo Tariq (assembler)', designation: 'Assembly karigar', department: 'Fan Assembly', earningMethod: 'theka_piece_rate', paymentSchedule: 'weekly_thursday', baseRate: 1, crewName: 'Demo assembly line' });
  employee('store', { name: 'Demo Asif (store keeper)', designation: 'Store keeper', department: 'Store & Dispatch', earningMethod: 'monthly_salary', paymentSchedule: 'monthly', baseRate: 40000 });
  rate('Motor Winding', 'stator', 100);
  rate('Fan Assembly', 'deluxe', 150);
  rate('Fan Assembly', 'bracket', 80);
  cash('payment', 1, 60000, '1020', '6020', 'Dummy factory rent');

  // Purchases: orders, part deliveries with freight, bills, and direct bills with landed cost.
  const poWire = purchase({ kind: 'order', date: on(2), expectedDate: on(3), supplierId: ids.supCopper, itemId: ids.wire, quantity: 100, rate: 4000 });
  const poCore = purchase({ kind: 'order', date: on(2), expectedDate: on(3), supplierId: ids.supSteel, itemId: ids.core, quantity: 120, rate: 400 });
  const grnWire = receive(poWire, 2, 60, 1200, { gross: 63, tare: 3, supplierLot: 'DEMO-LOT-1', spoolCount: 3 });
  const billWire = bill(grnWire, 2, 'DEMO-CW-101');
  bill(receive(poCore, 2, 100, 0), 2, 'DEMO-SS-201');
  const billSteel = directBill('supSteel', 2, 'DEMO-SS-202', [['blade', 100, 900], ['body', 100, 1100]], 2000, 0);
  directBill('supParts', 2, 'DEMO-EP-301', [['cap', 100, 60], ['carton', 100, 120], ['bmotor', 20, 2000]], 0, 580);

  batch('winding', 'stator', 3, 40, 'w1', [['w1', 25], ['w2', 15]],
    { reject: 2, issued: { wire: [22, 0.5] }, extra: { core: 2 }, scrap: [['scrapCu', 0.8]], reason: '2 rejects re-stripped; wire over standard' });

  // A second wire delivery, entered at the wrong rate and corrected after it has been used.
  const poWire2 = purchase({ kind: 'order', date: on(4), expectedDate: on(4), supplierId: ids.supCopper, itemId: ids.wire, quantity: 40, rate: 4100 });
  const grnWire2 = receive(poWire2, 4, 40, 0, { gross: 42, tare: 2, supplierLot: 'DEMO-LOT-2', spoolCount: 2 });
  const billWire2 = bill(grnWire2, 4, 'DEMO-CW-102');

  batch('assembly', 'deluxe', 5, 30, 'a1', [['a1', 18], ['a2', 12]]);
  batch('assembly', 'bracket', 5, 15, 'a1', [['a1', 8], ['a2', 7]]);

  const bladeReceipt = data.goodsReceipts.find(row => row.itemId === ids.blade)!;
  purchase({ kind: 'return', date: on(7), receiptId: bladeReceipt.id, quantity: 10, reason: 'Bent blades' });
  payBill(billWire, billOf(billWire).totalAmount, 'Bank Transfer', 7);

  // Week 2: sales order, invoices, dispatches and collections.
  const soDealer = order('cusA', 8, 15, [['deluxe', 20, 8000], ['bracket', 10, 4000]]);
  const inv1 = invoice('cusA', 8, [['deluxe', 15, 8000], ['bracket', 10, 4000]], { orderRef: soDealer, discount: 5000 });
  ship(inv1, 2, 'DEMO-LEA-1', 'DEMO-BLT-1', 8);
  const inv2 = invoice('cusB', 9, [['deluxe', 5, 8200]], { taxRate: 18 });
  ship(inv2, 2, 'DEMO-FSD-2', 'DEMO-BLT-2', 9);
  collect('cusA', data.partyOpenings!.find(row => row.partyId === ids.cusA)!.number, 100000, 'Cheque', 'DEMO cheque 1', 9, true);
  collect('cusA', inv1, 80000, 'Bank Transfer', 'DEMO transfer 1', 9);

  salesReturn(inv1, 2, 'saleable', 10);
  salesReturn(inv2, 1, 'quarantine', 10);
  theka(10);
  cash('payment', 10, 25000, '1020', '6010', 'Dummy electricity bill');

  // Stock count, quality hold, a second winding batch and assembly.
  data = applyStockAdjustment(data, { itemId: ids.carton, direction: 'out', quantity: 2, reason: 'Count: 2 cartons torn', date: on(11) }, today, newId()).next;
  data = applyStockAdjustment(data, { itemId: ids.bracket, direction: 'hold', quantity: 1, reason: 'Wobble check', date: on(11) }, today, newId()).next;
  const winding2 = batch('winding', 'stator', 12, 30, 'w1', [['w1', 16], ['w2', 14]], { issued: { wire: [15.5, 0] }, reason: 'Wire slightly over standard' });
  batch('assembly', 'deluxe', 14, 20, 'a1', [['a1', 11], ['a2', 9]]);
  const inv3 = invoice('cusA', 14, [['deluxe', 5, 8000]], { orderRef: soDealer });
  ship(inv3, 1, 'DEMO-LEA-3', 'DEMO-BLT-3', 14);
  const voided = invoice('cusC', 14, [['deluxe', 2, 8500]]);
  data = applySale(data, { kind: 'void_invoice', date: on(14), invoiceId: invoiceOf(voided).id, reason: 'Entered for the wrong customer' }, newId(), { at: on(14) + 'T12:00:00+05:00', role: OWNER }).data;
  const inv5 = invoice('cusC', 14, [['deluxe', 2, 8500]]);
  ship(inv5, 2, 'Customer pickup', 'Counter', 14);
  collect('cusC', inv5, 17000, 'Cash', 'DEMO cash memo', 14);

  // Damage claims: a returned fan repaired and restocked, and a customer-fault repair that is billed.
  const held = data.damageClaims!.find(row => row.source)!;
  data = inspectDamageClaim(data, { claimId: held.id, date: on(15), finding: 'Capacitor failed', fault: 'company' }, OWNER, today);
  data = settleDamageClaim(data, { claimId: held.id, date: on(15), action: 'restock', parts: [{ itemId: ids.cap, quantity: 1 }] }, newId(), OWNER, today).data;
  const opened = receiveDamageClaim(data, { dealerId: ids.cusB, itemId: ids.deluxe, quantity: 1, received: 'complete_fan', invoiceNumber: inv2,
    complaint: 'Fan fell, blade bent', receivedDate: on(15) }, newId(), OWNER, today);
  data = opened.data;
  const claim = data.damageClaims!.find(row => row.number === opened.reference)!;
  data = inspectDamageClaim(data, { claimId: claim.id, date: on(15), finding: 'Blade set bent by mishandling', fault: 'customer' }, OWNER, today);
  data = settleDamageClaim(data, { claimId: claim.id, date: on(15), action: 'repair', parts: [{ itemId: ids.blade, quantity: 1, billRate: 1200 }], labour: 300 }, newId(), OWNER, today).data;

  // Rate corrections after the stock was used, a wrong delivery reversed, and parchis.
  data = adjustReceiptCost(data, { receiptId: receiptOf(grnWire2).id, rate: 4000, landedCost: 0, reason: 'Supplier agreed 4,000 per kg', date: on(16), role: OWNER }, newId()).data;
  data = adjustProductionRate(data, { runId: winding2.id, rate: 105, date: on(16), reason: 'Agreed 105 for fine gauge', role: OWNER }, newId()).data;
  const wrong = receive(poCore, 16, 10, 0);
  data = reversePosting(data, { kind: 'goods_receipt', reference: wrong, reason: 'Wrong delivery', date: on(16) }, newId(), OWNER).data;

  const issued = createParchi(data, { direction: 'issued', partyType: 'supplier', partyId: ids.supParts, amount: 30000, issueDate: on(16), dueDate: on(20),
    slipNumber: 'DEMO cheque 501', notes: 'Part payment' }, newId(), OWNER, today);
  data = issued.data;
  data = settleParchi(data, { parchiId: data.parchis!.find(row => row.number === issued.reference)!.id, amount: 30000, date: on(20), method: 'Bank Transfer', reference: 'Cleared' }, newId(), OWNER, today).data;
  data = createParchi(data, { direction: 'received', partyType: 'customer', partyId: ids.cusB, amount: 20000, issueDate: on(16), dueDate: on(30),
    slipNumber: 'DEMO cheque 601', notes: 'Post-dated cheque' }, newId(), OWNER, today).data;

  // Week 3: pay day with a bonus, supplier payments, salary, attendance and an open order.
  theka(17, { crewKey: 'w1', amount: 500 });
  payBill(billSteel, 100000, 'Cheque', 17);
  payBill(billWire2, supplierInvoiceBalance(data, billOf(billWire2)), 'Bank Transfer', 17);
  collect('cusB', inv2, 30000, 'Cash', 'DEMO counter receipt', 18);
  cash('payment', 20, 40000, '1020', '6030', 'Dummy salary, store keeper');
  for (const day of [17, 18, 19, 21]) {
    for (const key of ['w1', 'w2', 'a1', 'a2', 'store']) {
      const absent = day === 19 && key === 'a2';
      data = applyAttendance(data, { employeeId: ids[key], date: on(day), status: absent ? 'A' : 'P', checkIn: '', checkOut: '', checkOutNextDay: false }, today);
    }
  }
  data = { ...data, leaveRequests: [{ id: newId(), employeeId: ids.a2, fromDate: on(24), toDate: on(25), reason: 'Family wedding', status: 'pending' }, ...data.leaveRequests] };
  order('cusB', 21, 28, [['deluxe', 10, 8200]]);

  // Note every record this run created, so it can be removed later.
  const records: Record<string, string[]> = {};
  for (const field of FIELDS) {
    const before = new Set(listOf(current, field).map(record => keyOf(field, record)));
    const added = listOf(data, field).map(record => keyOf(field, record)).filter(key => !before.has(key));
    if (added.length) records[field] = added;
  }
  return { ...data, demoData: { loadedOn: today, records } };
}
