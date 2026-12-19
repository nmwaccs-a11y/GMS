import { appendJournal, requireOpenDate } from './accounting-controls';
import type { ErpSeedData } from './erp-seed';
import type { AccountHead, DamageAction, DamageClaim, DamageFault, JournalLine, StockMovement, UserRole } from './erp-types';
import { checkStockDate, costTotal, paise, valueMovement } from './inventory-cost';
import { availableStock, quantityStep, roundQuantity, stockAsset, validQuantity } from './item-master';
import { checkDate, documentNumber } from './procurement';

/**
 * Damage claims: a customer sends back a damaged fan, motor or part.
 * 1. Received: what came in, from whom, and the customer's complaint. It is the customer's goods, so it
 *    does not enter stock.
 * 2. Inspected: the factory decides whose fault it is. A manufacturing fault is the company's; damage from
 *    careless handling, a wrong rod or bad wiring is the customer's.
 * 3. Settled: the unit is repaired with spare parts from stock, replaced with a new unit, or sent back
 *    unrepaired. Parts and new units leave stock at their average cost and that cost is charged to
 *    Warranty & Repair Cost, whoever was at fault. When the customer was at fault they are also billed a
 *    repair charge, which raises what they owe (Accounts Receivable) and is booked as Repair Charges Income.
 * 4. Sent back: the goods go back to the customer.
 * A claim can be cancelled until it is settled; once settled its posting stands.
 */

export type DamageClaimStatus = 'received' | 'inspected' | 'settled' | 'returned' | 'cancelled';
export type DamageClaimInput = Pick<DamageClaim, 'dealerId' | 'itemId' | 'quantity' | 'received' | 'invoiceNumber' | 'complaint' | 'receivedDate'>;
export type InspectionInput = { claimId: string; date: string; finding: string; fault: DamageFault };
export type SettlementInput = { claimId: string; date: string; action: DamageAction; parts: { itemId: string; quantity: number }[]; charge: number; notes?: string };

export const DAMAGE_STATUS_LABEL: Record<DamageClaimStatus, string> = {
  received: 'Awaiting inspection', inspected: 'Awaiting repair', settled: 'Ready to send back', returned: 'Sent back', cancelled: 'Cancelled',
};
export const DAMAGE_FAULT_LABEL: Record<DamageFault, string> = { company: 'Company fault', customer: 'Customer fault' };
export const DAMAGE_ACTION_LABEL: Record<DamageAction, string> = { repair: 'Repaired', replace: 'Replaced with a new unit', no_repair: 'Sent back unrepaired' };
export const DAMAGE_RECEIVED_LABEL: Record<DamageClaim['received'], string> = { motor: 'Motor only', complete_fan: 'Complete fan', other: 'Other part' };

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
  if (claim.resolution) return 'settled';
  return claim.inspection ? 'inspected' : 'received';
}

/** What the claim cost the company: spare parts and new units given. */
export const damageClaimCost = (claim: DamageClaim) =>
  claim.resolution ? (claim.resolution.parts.reduce((sum, part) => sum + paise(part.value), 0) + paise(claim.resolution.replacementValue)) / 100 : 0;

/** The repair bill still unpaid: the charge less receipts recorded against the claim number. */
export function damageChargeDue(data: ErpSeedData, claim: DamageClaim) {
  const charge = claim.resolution?.charge ?? 0;
  if (!charge) return 0;
  const paid = data.customerReceipts.filter(row => row.manualInvoice && !row.reversal && row.dealerId === claim.dealerId
    && row.invoiceNumber.trim().toLowerCase() === claim.number.toLowerCase()).reduce((sum, row) => sum + paise(row.amount), 0);
  return Math.max(0, paise(charge) - paid) / 100;
}

export const findDamageClaim = (data: ErpSeedData, dealerId: string, number: string) =>
  (data.damageClaims ?? []).find(claim => claim.dealerId === dealerId && claim.number.toLowerCase() === number.trim().toLowerCase() && claim.resolution?.charge);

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

/** Posts the repair or replacement: parts and new units leave stock; a customer at fault is billed. */
export function settleDamageClaim(data: ErpSeedData, input: SettlementInput, id: string, role: UserRole, today: string): { reference: string; data: ErpSeedData } {
  requireRole(role, SETTLERS, 'settle damage claims');
  const claim = requireClaim(data, input.claimId);
  if (claim.resolution) throw new Error(claim.number + ' is already settled.');
  if (!claim.inspection) throw new Error('Inspect ' + claim.number + ' and decide whose fault it is first.');
  checkDay(input.date, today, 'repair');
  if (input.date < claim.inspection.date) throw new Error('The repair cannot be before the inspection.');
  requireOpenDate(data, input.date);
  if (!(input.action in DAMAGE_ACTION_LABEL)) throw new Error('Choose whether it was repaired, replaced or sent back unrepaired.');
  const charge = Number(input.charge) || 0;
  if (!Number.isFinite(charge) || charge < 0 || paise(charge) / 100 !== charge || charge > 10_000_000) throw new Error('Enter the repair charge in rupees.');
  if (charge && claim.inspection.fault !== 'customer') throw new Error('Only damage that was the customer\'s fault is billed to them.');
  if (charge) requireRole(role, BILLERS, 'bill a customer for repairs (ask the owner or an accounts officer)');

  // Combine repeated parts, then check each against free stock.
  const wanted = new Map<string, number>();
  for (const part of input.action === 'no_repair' ? [] : input.parts) {
    if (!part.itemId) continue;
    wanted.set(part.itemId, (wanted.get(part.itemId) ?? 0) + Number(part.quantity));
  }
  if (input.action === 'no_repair' && input.parts.some(part => part.itemId)) throw new Error('Goods sent back unrepaired use no parts.');
  const product = data.items.find(row => row.id === claim.itemId);
  if (input.action === 'replace') {
    if (!product) throw new Error('The product on this claim no longer exists.');
    wanted.set(product.id, (wanted.get(product.id) ?? 0) + claim.quantity);
  }
  for (const [itemId, quantity] of wanted) {
    const item = data.items.find(row => row.id === itemId);
    if (!item) throw new Error('Choose the spare parts from the item list.');
    if (item.role === 'finished_good' && !(input.action === 'replace' && itemId === claim.itemId)) {
      throw new Error(item.name + ' is a finished product. To give a new unit, choose "Replace with a new unit".');
    }
    if (!(quantity > 0) || !validQuantity(quantity, item.baseUnit)) {
      throw new Error('Enter the quantity of ' + item.name + ' in steps of ' + quantityStep(item.baseUnit) + ' ' + item.baseUnit + '.');
    }
    if (quantity > availableStock(item)) {
      throw new Error('Only ' + availableStock(item) + ' ' + item.baseUnit + ' of ' + item.name + ' is free in stock.');
    }
  }
  if (wanted.size) checkStockDate(data, input.date, wanted.keys());

  const reference = claim.number;
  const moves: StockMovement[] = [];
  const credits = new Map<string, { accountName: string; value: number }>();
  const parts: NonNullable<DamageClaim['resolution']>['parts'] = [];
  let replacementValue = 0;
  let items = data.items;
  let index = 0;
  for (const [itemId, quantity] of wanted) {
    const item = items.find(row => row.id === itemId)!;
    const amount = roundQuantity(quantity, item.baseUnit);
    const valuation = valueMovement(item, 'out', amount);
    items = items.map(row => row.id === itemId ? valuation.next : row);
    const value = costTotal(valuation.fields.cost) / 100;
    const isReplacement = input.action === 'replace' && itemId === claim.itemId;
    moves.push({ id: 'mv-' + id + '-' + index++, date: input.date, itemId, direction: 'out', unit: item.baseUnit, quantity: amount,
      ...valuation.fields, sourceType: 'damage_repair', sourceRef: reference,
      notes: (isReplacement ? 'New unit given for ' : 'Spare part used for ') + reference });
    if (isReplacement) replacementValue = value;
    else parts.push({ itemId, quantity: amount, value });
    const asset = stockAsset(item);
    credits.set(asset.accountCode, { accountName: asset.accountName, value: (credits.get(asset.accountCode)?.value ?? 0) + paise(value) });
  }
  const cost = [...credits.values()].reduce((sum, entry) => sum + entry.value, 0);
  const notes = text(input.notes, 240) || undefined;
  const resolutionBase = { date: input.date, action: input.action, parts, replacementValue, charge, ...(notes ? { notes } : {}), by: role };

  let next: ErpSeedData = { ...data, items, stockMovements: [...moves.reverse(), ...data.stockMovements] };
  let journalNumber: string | undefined;
  if (cost || charge) {
    const dealer = data.dealers.find(row => row.id === claim.dealerId);
    const accounts = [...next.accounts];
    if (cost && !accounts.some(row => row.code === REPAIR_COST_ACCOUNT.code)) accounts.push(REPAIR_COST_ACCOUNT);
    if (charge && !accounts.some(row => row.code === REPAIR_INCOME_ACCOUNT.code)) accounts.push(REPAIR_INCOME_ACCOUNT);
    const name = (code: string, fallback: string) => accounts.find(row => row.code === code)?.name ?? fallback;
    const lines: JournalLine[] = [
      ...(cost ? [{ accountCode: REPAIR_COST_ACCOUNT.code, accountName: name(REPAIR_COST_ACCOUNT.code, REPAIR_COST_ACCOUNT.name), debit: cost / 100, credit: 0 }] : []),
      ...[...credits].map(([accountCode, entry]) => ({ accountCode, accountName: entry.accountName, debit: 0, credit: entry.value / 100 })),
      ...(charge ? [
        { accountCode: '1100', accountName: name('1100', 'Accounts Receivable — Dealers'), debit: charge, credit: 0 },
        { accountCode: REPAIR_INCOME_ACCOUNT.code, accountName: name(REPAIR_INCOME_ACCOUNT.code, REPAIR_INCOME_ACCOUNT.name), debit: 0, credit: charge },
      ] : []),
    ];
    journalNumber = documentNumber('JV', input.date, data.journalEntries.map(entry => entry.entryNo));
    next = appendJournal({ ...next, accounts }, {
      id: 'je-' + id, entryNo: journalNumber, date: input.date, sourceRef: reference, category: 'adjustment', lines,
      ...(charge ? { dealerId: claim.dealerId } : {}),
      description: 'Damage claim ' + reference + ' · ' + DAMAGE_ACTION_LABEL[input.action].toLowerCase() + ' · '
        + DAMAGE_FAULT_LABEL[claim.inspection.fault].toLowerCase() + (dealer ? ' · ' + dealer.name : ''),
    });
    if (charge) next = { ...next, dealers: next.dealers.map(row => row.id === claim.dealerId
      ? { ...row, outstandingBalance: (paise(row.outstandingBalance) + paise(charge)) / 100 } : row) };
  }
  return { reference, data: replace(next, { ...claim, resolution: { ...resolutionBase, ...(journalNumber ? { journalNumber } : {}) } }) };
}

export function returnDamageClaim(data: ErpSeedData, input: { claimId: string; date: string; reference?: string }, role: UserRole, today: string) {
  requireRole(role, RECEIVERS, 'send goods back');
  const claim = requireClaim(data, input.claimId);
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
  const reason = text(input.reason, 200);
  if (!reason) throw new Error('Enter why the claim is being cancelled.');
  return replace(data, { ...claim, cancelled: { date: today, reason } });
}
