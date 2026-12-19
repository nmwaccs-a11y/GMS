import { appendJournal, requireOpenDate } from './accounting-controls';
import type { ErpSeedData } from './erp-seed';
import type { AccountHead, CatalogItem, DamageAction, DamageClaim, DamageFault, DamageInvoiceLine, JournalLine, SalesReturn, StockMovement, UserRole } from './erp-types';
import { checkStockDate, costTotal, paise, valueMovement } from './inventory-cost';
import { availableStock, quantityStep, roundQuantity, stockAsset, validQuantity } from './item-master';
import { checkDate, documentNumber } from './procurement';

/**
 * Damage claims: a customer's damaged fan, motor or part, from arrival to close.
 * 1. Received. Either the customer sends it for repair (their goods: stock is untouched), or it comes back on
 *    a sales return marked "Hold for inspection" (it is in stock, on quality hold, and already credited).
 * 2. Inspected: whose fault is it? A manufacturing fault is the company's; mishandling, a wrong rod or bad
 *    wiring is the customer's.
 * 3. Settled. The damaged parts are chosen (usually from the product's recipe) and replaced from stock.
 *    Customer goods are repaired, replaced with a new unit, or sent back unrepaired; a returned unit is
 *    repaired and put back into saleable stock, or written off as scrap. Parts, new units and scrapped units
 *    leave stock at their average cost, booked to Warranty & Repair Cost whoever was at fault. When the
 *    customer was at fault they get a damage invoice (parts at the billed rate, plus labour): the receivable
 *    rises and the total is Repair Charges Income.
 * 4. Sent back (customer goods only), or closed.
 * A claim can be cancelled until it is settled; once settled its posting stands.
 */

export type DamageClaimStatus = 'received' | 'inspected' | 'settled' | 'returned' | 'closed' | 'cancelled';
export type DamageClaimInput = Pick<DamageClaim, 'dealerId' | 'itemId' | 'quantity' | 'received' | 'invoiceNumber' | 'complaint' | 'receivedDate'>;
export type InspectionInput = { claimId: string; date: string; finding: string; fault: DamageFault };
export type SettlementInput = {
  claimId: string; date: string; action: DamageAction;
  parts: { itemId: string; quantity: number; billRate?: number }[];
  /** Labour and service charge billed to a customer at fault. */
  labour?: number;
  /** Rate billed per unit replaced or written off, when the customer was at fault. */
  unitBillRate?: number;
  notes?: string;
};

export const DAMAGE_STATUS_LABEL: Record<DamageClaimStatus, string> = {
  received: 'Awaiting inspection', inspected: 'Awaiting repair', settled: 'Ready to send back', returned: 'Sent back', closed: 'Closed', cancelled: 'Cancelled',
};
export const DAMAGE_FAULT_LABEL: Record<DamageFault, string> = { company: 'Company fault', customer: 'Customer fault' };
export const DAMAGE_ACTION_LABEL: Record<DamageAction, string> = {
  repair: 'Repaired', replace: 'Replaced with a new unit', no_repair: 'Sent back unrepaired', restock: 'Repaired and restocked', scrap: 'Written off as scrap',
};
export const DAMAGE_RECEIVED_LABEL: Record<DamageClaim['received'], string> = { motor: 'Motor only', complete_fan: 'Complete fan', other: 'Other part' };
/** The outcomes open to a claim: customer goods go back to them; returned stock stays with the company. */
export const damageActions = (claim: Pick<DamageClaim, 'source'>): DamageAction[] => claim.source ? ['restock', 'scrap'] : ['repair', 'replace', 'no_repair'];

export const REPAIR_COST_ACCOUNT: AccountHead = { code: '5150', name: 'Warranty & Repair Cost', type: 'COGS', balance: 0 };
export const REPAIR_INCOME_ACCOUNT: AccountHead = { code: '4150', name: 'Repair Charges Income', type: 'Revenue', balance: 0 };

const RECEIVERS: UserRole[] = ['owner_admin', 'production_supervisor', 'accounts_officer', 'dispatch_clerk'];
const INSPECTORS: UserRole[] = ['owner_admin', 'production_supervisor'];
const SETTLERS: UserRole[] = ['owner_admin', 'production_supervisor', 'accounts_officer'];
const BILLERS: UserRole[] = ['owner_admin', 'accounts_officer'];

export const canInspectDamage = (role: UserRole) => INSPECTORS.includes(role);
export const canSettleDamage = (role: UserRole) => SETTLERS.includes(role);
export const canBillDamage = (role: UserRole) => BILLERS.includes(role);

export function damageClaimStatus(claim: DamageClaim): DamageClaimStatus {
  if (claim.cancelled) return 'cancelled';
  if (claim.returned) return 'returned';
  if (claim.resolution) return claim.source ? 'closed' : 'settled';
  return claim.inspection ? 'inspected' : 'received';
}

/** What the claim cost the company: spare parts, new units given and units written off. */
export const damageClaimCost = (claim: DamageClaim) => !claim.resolution ? 0
  : (claim.resolution.parts.reduce((sum, part) => sum + paise(part.value), 0) + paise(claim.resolution.replacementValue) + paise(claim.resolution.scrapValue ?? 0)) / 100;

/** The numbers a customer may quote when paying a damage invoice: the invoice number or the claim number. */
const billNumbers = (claim: DamageClaim) => [claim.number, claim.resolution?.invoice?.number].filter(Boolean).map(number => number!.toLowerCase());

/** The damage invoice still unpaid: the charge less receipts recorded against the invoice or claim number. */
export function damageChargeDue(data: ErpSeedData, claim: DamageClaim) {
  const charge = claim.resolution?.charge ?? 0;
  if (!charge) return 0;
  const numbers = billNumbers(claim);
  const paid = data.customerReceipts.filter(row => row.manualInvoice && !row.reversal && row.dealerId === claim.dealerId
    && numbers.includes(row.invoiceNumber.trim().toLowerCase())).reduce((sum, row) => sum + paise(row.amount), 0);
  return Math.max(0, paise(charge) - paid) / 100;
}

/** The billed claim a customer payment refers to, by damage invoice or claim number. */
export const findDamageClaim = (data: ErpSeedData, dealerId: string, number: string) =>
  (data.damageClaims ?? []).find(claim => claim.dealerId === dealerId && claim.resolution?.charge && billNumbers(claim).includes(number.trim().toLowerCase()));

/** The sale the claim refers to, and how long ago it was, to judge the guarantee. */
export function damageClaimSale(data: ErpSeedData, claim: Pick<DamageClaim, 'invoiceNumber' | 'dealerId' | 'receivedDate'>) {
  const number = claim.invoiceNumber?.trim().toLowerCase();
  const invoice = number ? data.salesInvoices.find(row => row.invoiceNumber.toLowerCase() === number && row.dealerId === claim.dealerId && row.status === 'posted') : undefined;
  if (!invoice) return undefined;
  const [y1, m1, d1] = invoice.date.split('-').map(Number);
  const [y2, m2, d2] = claim.receivedDate.split('-').map(Number);
  const months = Math.max(0, (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 ? 1 : 0));
  return { invoice, months };
}

/** Parts of a product, from its recipe: the fan's own parts, then each sub-assembly's parts under its name. */
export function recipeParts(data: ErpSeedData, productId: string) {
  const recipe = (parentId: string) => {
    const boms = data.boms.filter(bom => bom.parentItemId === parentId && bom.status !== 'archived');
    return boms.find(bom => bom.status === 'active') ?? boms[0];
  };
  const groups: { label: string; parts: { item: CatalogItem; perUnit: number }[] }[] = [];
  const top = recipe(productId);
  if (!top) return groups;
  const item = (id: string) => data.items.find(row => row.id === id);
  const own = top.lines.map(line => ({ item: item(line.componentItemId)!, perUnit: line.qtyPerParent })).filter(part => part.item);
  groups.push({ label: 'Product parts', parts: own });
  for (const part of own) {
    const inner = recipe(part.item.id);
    if (inner) groups.push({ label: part.item.name, parts: inner.lines.map(line => ({ item: item(line.componentItemId)!, perUnit: line.qtyPerParent * part.perUnit })).filter(entry => entry.item) });
  }
  return groups;
}

function requireRole(role: UserRole, allowed: UserRole[], action: string) {
  if (!allowed.includes(role)) throw new Error('Your role cannot ' + action + '.');
}

function requireClaim(data: ErpSeedData, claimId: string) {
  const claim = (data.damageClaims ?? []).find(row => row.id === claimId);
  if (!claim) throw new Error('This damage claim no longer exists.');
  if (claim.cancelled) throw new Error(claim.number + ' is cancelled.');
  return claim;
}

const replace = (data: ErpSeedData, claim: DamageClaim): ErpSeedData =>
  ({ ...data, damageClaims: (data.damageClaims ?? []).map(row => row.id === claim.id ? claim : row) });

const text = (value: unknown, max: number) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const rupees = (value: unknown, label: string) => {
  const amount = Number(value ?? 0) || 0;
  if (!Number.isFinite(amount) || amount < 0 || paise(amount) / 100 !== amount || amount > 10_000_000) throw new Error('Enter ' + label + ' in rupees.');
  return amount;
};

function checkDay(date: string, today: string, what: string) {
  checkDate(date);
  if (date > today) throw new Error('The ' + what + ' date cannot be in the future.');
}

export function receiveDamageClaim(data: ErpSeedData, input: DamageClaimInput, id: string, role: UserRole, today: string): { reference: string; data: ErpSeedData } {
  requireRole(role, RECEIVERS, 'record damage claims');
  checkDay(input.receivedDate, today, 'received');
  if (!data.dealers.some(row => row.id === input.dealerId)) throw new Error('Choose the customer who sent it.');
  const item = data.items.find(row => row.id === input.itemId);
  if (!item || item.role !== 'finished_good') throw new Error('Choose the product the damaged unit belongs to.');
  if (!Number.isSafeInteger(input.quantity) || input.quantity <= 0 || input.quantity > 500) throw new Error('Enter how many units came back, as a whole number.');
  if (!(input.received in DAMAGE_RECEIVED_LABEL)) throw new Error('Choose what was received.');
  const complaint = text(input.complaint, 240);
  if (!complaint) throw new Error("Enter the customer's complaint, for example: motor not running.");
  const invoiceNumber = text(input.invoiceNumber, 40) || undefined;
  const number = documentNumber('DC', input.receivedDate, (data.damageClaims ?? []).map(row => row.number));
  const claim: DamageClaim = { id, number, dealerId: input.dealerId, receivedDate: input.receivedDate, itemId: item.id, quantity: input.quantity,
    received: input.received, ...(invoiceNumber ? { invoiceNumber } : {}), complaint, recordedBy: role };
  return { reference: number, data: { ...data, damageClaims: [claim, ...(data.damageClaims ?? [])] } };
}

/** The claim for a sales return held for inspection: the unit is in stock on hold and already credited. */
export function claimForReturn(data: ErpSeedData, entry: SalesReturn, role: UserRole): DamageClaim | undefined {
  if (entry.condition !== 'quarantine' || entry.reversal || (data.damageClaims ?? []).some(claim => claim.source?.salesReturnId === entry.id)) return undefined;
  const invoice = entry.invoiceId ? data.salesInvoices.find(row => row.id === entry.invoiceId) : undefined;
  const dealerId = entry.manual?.partyId ?? invoice?.dealerId;
  const itemId = entry.manual?.itemId ?? (invoice && entry.lineIndex !== undefined ? invoice.lines[entry.lineIndex]?.itemId : undefined);
  if (!dealerId || !itemId) return undefined;
  const reference = entry.manual?.reference ?? invoice?.invoiceNumber;
  return { id: 'dc-' + entry.id, number: documentNumber('DC', entry.date, (data.damageClaims ?? []).map(row => row.number)), dealerId, itemId,
    receivedDate: entry.date, quantity: entry.quantity, received: 'complete_fan', ...(reference ? { invoiceNumber: reference } : {}),
    complaint: text(entry.reason.replace(/ · Quality hold$/, ''), 240) || 'Returned for inspection', recordedBy: role,
    source: { salesReturnId: entry.id, salesReturnNumber: entry.number, credit: entry.credit } };
}

/** Opens a claim for every sales return held for inspection that does not have one yet. */
export function claimHeldReturns(data: ErpSeedData, role: UserRole) {
  requireRole(role, RECEIVERS, 'record damage claims');
  let next = data;
  const opened: string[] = [];
  for (const entry of [...(data.salesReturns ?? [])].reverse()) {
    const item = next.items.find(row => row.id === (entry.manual?.itemId ?? data.salesInvoices.find(invoice => invoice.id === entry.invoiceId)?.lines[entry.lineIndex ?? -1]?.itemId));
    if ((item?.heldQty ?? 0) < entry.quantity) continue;
    const claim = claimForReturn(next, entry, role);
    if (!claim) continue;
    next = { ...next, damageClaims: [claim, ...(next.damageClaims ?? [])] };
    opened.push(claim.number);
  }
  return { opened, data: next };
}

/** Sales returns held for inspection that have no claim yet. */
export const heldReturnsWithoutClaim = (data: ErpSeedData) => (data.salesReturns ?? []).filter(entry =>
  entry.condition === 'quarantine' && !entry.reversal && !(data.damageClaims ?? []).some(claim => claim.source?.salesReturnId === entry.id));

/** Records the inspection. It can be redone until the claim is settled. */
export function inspectDamageClaim(data: ErpSeedData, input: InspectionInput, role: UserRole, today: string) {
  requireRole(role, INSPECTORS, 'inspect damaged goods');
  const claim = requireClaim(data, input.claimId);
  if (claim.resolution) throw new Error(claim.number + ' is already settled.');
  checkDay(input.date, today, 'inspection');
  if (input.date < claim.receivedDate) throw new Error('The inspection cannot be before the goods were received.');
  if (input.fault !== 'company' && input.fault !== 'customer') throw new Error('Choose whose fault the damage is.');
  const finding = text(input.finding, 240);
  if (!finding) throw new Error('Enter what the inspection found, for example: winding burnt, bearing broken.');
  return replace(data, { ...claim, inspection: { date: input.date, finding, fault: input.fault, by: role } });
}

/**
 * Posts the repair: damaged parts are replaced from stock, a new unit is given, or a returned unit is
 * restocked or scrapped; a customer at fault gets a damage invoice.
 */
export function settleDamageClaim(data: ErpSeedData, input: SettlementInput, id: string, role: UserRole, today: string): { reference: string; data: ErpSeedData } {
  requireRole(role, SETTLERS, 'settle damage claims');
  const claim = requireClaim(data, input.claimId);
  if (claim.resolution) throw new Error(claim.number + ' is already settled.');
  if (!claim.inspection) throw new Error('Inspect ' + claim.number + ' and decide whose fault it is first.');
  checkDay(input.date, today, 'repair');
  if (input.date < claim.inspection.date) throw new Error('The repair cannot be before the inspection.');
  requireOpenDate(data, input.date);
  const action = input.action;
  if (!damageActions(claim).includes(action)) {
    throw new Error(claim.source ? 'A returned unit is either repaired and restocked, or written off as scrap.' : 'Choose whether it was repaired, replaced or sent back unrepaired.');
  }
  const customerFault = claim.inspection.fault === 'customer';
  const labour = customerFault ? rupees(input.labour, 'the labour charge') : 0;
  const unitBillRate = customerFault && (action === 'replace' || action === 'scrap') ? rupees(input.unitBillRate, 'the unit rate') : 0;
  const product = data.items.find(row => row.id === claim.itemId);
  if (!product) throw new Error('The product on this claim no longer exists.');

  // Parts: combine repeats and check each against free stock.
  const parts = action === 'no_repair' || action === 'scrap' ? [] : input.parts.filter(part => part.itemId);
  if ((action === 'no_repair' || action === 'scrap') && input.parts.some(part => part.itemId)) {
    throw new Error(action === 'scrap' ? 'A unit written off uses no spare parts.' : 'Goods sent back unrepaired use no parts.');
  }
  const wanted = new Map<string, { quantity: number; billRate: number }>();
  for (const part of parts) {
    const billRate = customerFault ? rupees(part.billRate, 'the rate billed for each part') : 0;
    const previous = wanted.get(part.itemId);
    if (previous && previous.billRate !== billRate) throw new Error('Bill each part at one rate.');
    wanted.set(part.itemId, { quantity: (previous?.quantity ?? 0) + Number(part.quantity), billRate });
  }
  for (const [itemId, { quantity }] of wanted) {
    const item = data.items.find(row => row.id === itemId);
    if (!item) throw new Error('Choose the spare parts from the item list.');
    if (item.role === 'finished_good') throw new Error(item.name + ' is a finished product. To give a new unit, choose "Replace with a new unit".');
    if (!(quantity > 0) || !validQuantity(quantity, item.baseUnit)) {
      throw new Error('Enter the quantity of ' + item.name + ' in steps of ' + quantityStep(item.baseUnit) + ' ' + item.baseUnit + '.');
    }
    if (quantity > availableStock(item)) throw new Error('Only ' + availableStock(item) + ' ' + item.baseUnit + ' of ' + item.name + ' is free in stock.');
  }
  if (action === 'replace' && claim.quantity > availableStock(product)) throw new Error('Only ' + availableStock(product) + ' ' + product.name + ' are free in stock to give.');
  if (claim.source && (product.heldQty ?? 0) < claim.quantity) throw new Error('The returned units are no longer on quality hold. Check the stock of ' + product.name + '.');
  const touched = [...wanted.keys(), ...(action === 'replace' || action === 'scrap' || action === 'restock' ? [product.id] : [])];
  if (touched.length) checkStockDate(data, input.date, touched);

  const reference = claim.number;
  const moves: StockMovement[] = [];
  const credits = new Map<string, { accountName: string; value: number }>();
  const used: NonNullable<DamageClaim['resolution']>['parts'] = [];
  let items = data.items;
  let index = 0;
  const takeOut = (item: CatalogItem, quantity: number, notes: string) => {
    const valuation = valueMovement(item, 'out', quantity);
    items = items.map(row => row.id === item.id ? valuation.next : row);
    moves.push({ id: 'mv-' + id + '-' + index++, date: input.date, itemId: item.id, direction: 'out', unit: item.baseUnit, quantity,
      ...valuation.fields, sourceType: 'damage_repair', sourceRef: reference, notes });
    const value = costTotal(valuation.fields.cost) / 100;
    const asset = stockAsset(item);
    credits.set(asset.accountCode, { accountName: asset.accountName, value: (credits.get(asset.accountCode)?.value ?? 0) + paise(value) });
    return value;
  };
  for (const [itemId, { quantity, billRate }] of wanted) {
    const item = items.find(row => row.id === itemId)!;
    const amount = roundQuantity(quantity, item.baseUnit);
    const value = takeOut(item, amount, 'Spare part used for ' + reference);
    used.push({ itemId, quantity: amount, value, ...(customerFault ? { billRate } : {}) });
  }
  // A returned unit leaves quality hold whatever happens to it.
  if (claim.source) items = items.map(row => row.id === product.id ? { ...row, heldQty: roundQuantity((row.heldQty ?? 0) - claim.quantity, row.baseUnit) } : row);
  const replacementValue = action === 'replace' ? takeOut(items.find(row => row.id === product.id)!, claim.quantity, 'New unit given for ' + reference) : 0;
  const scrapValue = action === 'scrap' ? takeOut(items.find(row => row.id === product.id)!, claim.quantity, 'Returned unit written off · ' + reference) : 0;

  // The damage invoice, for a customer at fault.
  const lines: DamageInvoiceLine[] = [];
  for (const part of used) {
    if (!part.billRate) continue;
    const item = data.items.find(row => row.id === part.itemId)!;
    lines.push({ description: item.name, itemId: item.id, quantity: part.quantity, unit: item.baseUnit, rate: part.billRate, amount: Math.round(part.quantity * part.billRate * 100) / 100 });
  }
  if (unitBillRate) lines.push({ description: product.name + (action === 'replace' ? ' · new unit' : ' · damaged beyond repair'), itemId: product.id,
    quantity: claim.quantity, unit: product.baseUnit, rate: unitBillRate, amount: Math.round(claim.quantity * unitBillRate * 100) / 100 });
  if (labour) lines.push({ description: 'Labour and service', quantity: 1, unit: 'job', rate: labour, amount: labour });
  const charge = lines.reduce((sum, line) => sum + paise(line.amount), 0) / 100;
  if (charge) requireRole(role, BILLERS, 'bill a customer for damage (ask the owner or an accounts officer)');
  const invoiceNumber = charge ? documentNumber('DI', input.date, (data.damageClaims ?? []).map(row => row.resolution?.invoice?.number ?? '')) : undefined;

  const cost = [...credits.values()].reduce((sum, entry) => sum + entry.value, 0);
  const notes = text(input.notes, 240) || undefined;
  let next: ErpSeedData = { ...data, items, stockMovements: [...moves.reverse(), ...data.stockMovements] };
  let journalNumber: string | undefined;
  if (cost || charge) {
    const dealer = data.dealers.find(row => row.id === claim.dealerId);
    const accounts = [...next.accounts];
    if (cost && !accounts.some(row => row.code === REPAIR_COST_ACCOUNT.code)) accounts.push(REPAIR_COST_ACCOUNT);
    if (charge && !accounts.some(row => row.code === REPAIR_INCOME_ACCOUNT.code)) accounts.push(REPAIR_INCOME_ACCOUNT);
    const name = (code: string, fallback: string) => accounts.find(row => row.code === code)?.name ?? fallback;
    const journal: JournalLine[] = [
      ...(cost ? [{ accountCode: REPAIR_COST_ACCOUNT.code, accountName: name(REPAIR_COST_ACCOUNT.code, REPAIR_COST_ACCOUNT.name), debit: cost / 100, credit: 0 }] : []),
      ...[...credits].map(([accountCode, entry]) => ({ accountCode, accountName: entry.accountName, debit: 0, credit: entry.value / 100 })),
      ...(charge ? [
        { accountCode: '1100', accountName: name('1100', 'Accounts Receivable — Dealers'), debit: charge, credit: 0 },
        { accountCode: REPAIR_INCOME_ACCOUNT.code, accountName: name(REPAIR_INCOME_ACCOUNT.code, REPAIR_INCOME_ACCOUNT.name), debit: 0, credit: charge },
      ] : []),
    ];
    journalNumber = documentNumber('JV', input.date, data.journalEntries.map(entry => entry.entryNo));
    next = appendJournal({ ...next, accounts }, {
      id: 'je-' + id, entryNo: journalNumber, date: input.date, sourceRef: invoiceNumber ?? reference, relatedRef: invoiceNumber ? reference : undefined,
      category: 'adjustment', lines: journal, ...(charge ? { dealerId: claim.dealerId } : {}),
      description: (invoiceNumber ? 'Damage invoice ' + invoiceNumber + ' · ' : 'Damage claim ' + reference + ' · ') + DAMAGE_ACTION_LABEL[action].toLowerCase()
        + ' · ' + DAMAGE_FAULT_LABEL[claim.inspection.fault].toLowerCase() + (dealer ? ' · ' + dealer.name : ''),
    });
    if (charge) next = { ...next, dealers: next.dealers.map(row => row.id === claim.dealerId
      ? { ...row, outstandingBalance: (paise(row.outstandingBalance) + paise(charge)) / 100 } : row) };
  }
  const resolution: NonNullable<DamageClaim['resolution']> = {
    date: input.date, action, parts: used, replacementValue, ...(scrapValue ? { scrapValue } : {}), charge, ...(labour ? { labour } : {}),
    ...(invoiceNumber ? { invoice: { number: invoiceNumber, lines } } : {}), ...(notes ? { notes } : {}), ...(journalNumber ? { journalNumber } : {}), by: role,
  };
  return { reference: invoiceNumber ?? reference, data: replace(next, { ...claim, resolution }) };
}

export function returnDamageClaim(data: ErpSeedData, input: { claimId: string; date: string; reference?: string }, role: UserRole, today: string) {
  requireRole(role, RECEIVERS, 'send goods back');
  const claim = requireClaim(data, input.claimId);
  if (claim.source) throw new Error(claim.number + ' came back on a sales return: the unit stays with the company.');
  if (!claim.resolution) throw new Error('Settle ' + claim.number + ' before sending it back.');
  if (claim.returned) throw new Error(claim.number + ' has already been sent back.');
  checkDay(input.date, today, 'dispatch');
  if (input.date < claim.resolution.date) throw new Error('The goods cannot go back before the repair date.');
  const reference = text(input.reference, 60);
  return replace(data, { ...claim, returned: { date: input.date, ...(reference ? { reference } : {}) } });
}

export function cancelDamageClaim(data: ErpSeedData, input: { claimId: string; reason: string }, role: UserRole, today: string) {
  requireRole(role, SETTLERS, 'cancel damage claims');
  const claim = requireClaim(data, input.claimId);
  if (claim.resolution) throw new Error(claim.number + ' is settled and posted, so it cannot be cancelled.');
  if (claim.source) throw new Error(claim.number + ' belongs to sales return ' + claim.source.salesReturnNumber + '. Reverse that return instead.');
  const reason = text(input.reason, 200);
  if (!reason) throw new Error('Enter why the claim is being cancelled.');
  return replace(data, { ...claim, cancelled: { date: today, reason } });
}
