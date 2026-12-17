import { appendJournal, requireOpenDate } from './accounting-controls';
import { requireFunds } from './cash-controls';
import type { ErpSeedData } from './erp-seed';
import type { JournalLine, Parchi, ParchiSettlement, UserRole } from './erp-types';
import { paise } from './inventory-cost';
import { checkDate, documentNumber } from './procurement';

/**
 * Parchi rules
 * - Issuing or receiving a parchi is only a commitment: it posts nothing to the books.
 * - Each settlement is real money. A received parchi brings cash/bank in, an issued one sends it out,
 *   and the other side of the entry is the party's control account (1100 customers, 2010 suppliers),
 *   so customer and supplier balances, statements and the cashbook all stay in step.
 * - Settlements can be partial. A settlement is never deleted: it is reversed with its own entry.
 */

export type ParchiStatus = 'open' | 'partially_cleared' | 'cleared' | 'cancelled';
export type ParchiInput = Pick<Parchi, 'direction' | 'partyType' | 'partyId' | 'amount' | 'issueDate' | 'dueDate' | 'slipNumber' | 'notes'>;
export type SettlementInput = { parchiId: string; amount: number; date: string; method: ParchiSettlement['method']; reference?: string };

export const PARCHI_STATUS_LABEL: Record<ParchiStatus, string> = {
  open: 'Open', partially_cleared: 'Partially cleared', cleared: 'Cleared', cancelled: 'Cancelled',
};

const money = (value: number) => Math.round(value * 100) / 100;

function requireAccounts(role: UserRole, action: string) {
  if (role !== 'owner_admin' && role !== 'accounts_officer') throw new Error('An accounts user must ' + action + '.');
}

export function parchiSettled(parchi: Parchi) {
  return parchi.settlements.filter(row => !row.reversal).reduce((sum, row) => sum + paise(row.amount), 0) / 100;
}

export function parchiOutstanding(parchi: Parchi) {
  return parchi.cancelled ? 0 : (paise(parchi.amount) - paise(parchiSettled(parchi))) / 100;
}

export function parchiStatus(parchi: Parchi): ParchiStatus {
  if (parchi.cancelled) return 'cancelled';
  const settled = parchiSettled(parchi);
  if (settled >= parchi.amount) return 'cleared';
  return settled > 0 ? 'partially_cleared' : 'open';
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86_400_000);
}

/** Days past the due date with money still outstanding; 0 when not overdue. */
export function parchiDaysOverdue(parchi: Parchi, today: string) {
  return parchiOutstanding(parchi) > 0 && parchi.dueDate < today ? daysBetween(parchi.dueDate, today) : 0;
}

export function parchiParty(data: ErpSeedData, parchi: Pick<Parchi, 'partyType' | 'partyId'>) {
  return parchi.partyType === 'customer'
    ? data.dealers.find(row => row.id === parchi.partyId)
    : data.suppliers.find(row => row.id === parchi.partyId);
}

/** Money comes in when the party pays a parchi it gave us; it goes out when we pay one we issued. */
export const moneyIn = (parchi: Pick<Parchi, 'direction'>) => parchi.direction === 'received';

/**
 * Effect of one settlement on the party's ledger balance (receivable for customers, payable for suppliers).
 * Customers: money in lowers what they owe. Suppliers: money out lowers what we owe.
 */
export function settlementLedgerEffect(parchi: Pick<Parchi, 'direction' | 'partyType'>, amount: number) {
  const reduces = parchi.partyType === 'customer' ? moneyIn(parchi) : !moneyIn(parchi);
  return reduces ? -amount : amount;
}

export function createParchi(data: ErpSeedData, input: ParchiInput, id: string, role: UserRole, today: string) {
  requireAccounts(role, (input.direction === 'issued' ? 'issue' : 'record') + ' a parchi');
  checkDate(input.issueDate);
  checkDate(input.dueDate);
  if (input.direction !== 'issued' && input.direction !== 'received') throw new Error('Choose whether the parchi is issued or received.');
  if (!parchiParty(data, input)) throw new Error('Choose the ' + (input.partyType === 'customer' ? 'customer.' : 'supplier.'));
  if (!Number.isFinite(input.amount) || input.amount <= 0 || paise(input.amount) / 100 !== input.amount) throw new Error('Enter the parchi amount.');
  if (input.issueDate > today) throw new Error('The parchi date cannot be in the future.');
  if (input.dueDate < input.issueDate) throw new Error('The due date cannot be before the parchi date.');
  const slip = input.slipNumber?.trim();
  if (slip && (data.parchis ?? []).some(row => !row.cancelled && row.slipNumber?.toLowerCase() === slip.toLowerCase()
    && row.partyId === input.partyId && row.direction === input.direction)) {
    throw new Error('A parchi with this slip number is already recorded for this party.');
  }
  const number = documentNumber('PCH', input.issueDate, (data.parchis ?? []).map(row => row.number));
  const parchi: Parchi = { ...input, id, number, slipNumber: slip || undefined, notes: input.notes?.trim() || undefined, settlements: [] };
  return { reference: number, data: { ...data, parchis: [parchi, ...(data.parchis ?? [])] } };
}

function controlAccount(parchi: Parchi) {
  return parchi.partyType === 'customer'
    ? { accountCode: '1100', accountName: 'Accounts Receivable — Dealers' }
    : { accountCode: '2010', accountName: 'Accounts Payable — Suppliers' };
}

function applyPartyBalance(data: ErpSeedData, parchi: Parchi, effect: number): ErpSeedData {
  const delta = paise(effect);
  return parchi.partyType === 'customer'
    ? { ...data, dealers: data.dealers.map(row => row.id === parchi.partyId ? { ...row, outstandingBalance: (paise(row.outstandingBalance) + delta) / 100 } : row) }
    : { ...data, suppliers: data.suppliers.map(row => row.id === parchi.partyId ? { ...row, payableBalance: (paise(row.payableBalance) + delta) / 100 } : row) };
}

const allSettlementNumbers = (data: ErpSeedData) => (data.parchis ?? []).flatMap(row => row.settlements.flatMap(entry => [entry.number, entry.reversal?.number ?? '']));

export function settleParchi(data: ErpSeedData, input: SettlementInput, id: string, role: UserRole, today: string) {
  requireAccounts(role, 'record parchi settlements');
  const parchi = (data.parchis ?? []).find(row => row.id === input.parchiId);
  if (!parchi) throw new Error('This parchi no longer exists.');
  if (parchi.cancelled) throw new Error('This parchi is cancelled.');
  checkDate(input.date);
  if (input.date > today) throw new Error('The settlement date cannot be in the future.');
  if (input.date < parchi.issueDate) throw new Error('The settlement date cannot be before the parchi date.');
  requireOpenDate(data, input.date);
  if (!['Cash', 'Bank Transfer', 'Cheque'].includes(input.method)) throw new Error('Choose how the money was ' + (moneyIn(parchi) ? 'received.' : 'paid.'));
  const outstanding = parchiOutstanding(parchi);
  if (!Number.isFinite(input.amount) || input.amount <= 0 || paise(input.amount) / 100 !== input.amount) throw new Error('Enter the settlement amount.');
  if (input.amount > outstanding) throw new Error('Enter ' + outstanding.toLocaleString('en-PK') + ' or less. That is what is still outstanding on ' + parchi.number + '.');
  const party = parchiParty(data, parchi);
  if (!party) throw new Error('The party on this parchi no longer exists.');

  const number = documentNumber('PCS', input.date, allSettlementNumbers(data));
  const cashCode = input.method === 'Cash' ? '1010' : '1020';
  const cash = { accountCode: cashCode, accountName: data.accounts.find(row => row.code === cashCode)?.name ?? cashCode };
  const into = moneyIn(parchi);
  const lines: JournalLine[] = [
    { ...cash, debit: into ? input.amount : 0, credit: into ? 0 : input.amount },
    { ...controlAccount(parchi), debit: into ? 0 : input.amount, credit: into ? input.amount : 0 },
  ];
  const settlement: ParchiSettlement = { id, number, date: input.date, amount: input.amount, method: input.method, reference: input.reference?.trim() || undefined };
  let next: ErpSeedData = { ...data, parchis: (data.parchis ?? []).map(row => row.id === parchi.id ? { ...row, settlements: [...row.settlements, settlement] } : row) };
  next = applyPartyBalance(next, parchi, settlementLedgerEffect(parchi, input.amount));
  next = appendJournal(next, {
    id: 'je-' + id, entryNo: documentNumber('JV', input.date, data.journalEntries.map(entry => entry.entryNo)), date: input.date,
    sourceRef: number, relatedRef: parchi.number, category: parchi.partyType === 'customer' ? 'receipt' : 'purchasing', lines,
    ...(parchi.partyType === 'customer' ? { dealerId: parchi.partyId } : { supplierId: parchi.partyId }),
    description: (into ? 'Parchi settlement received from ' : 'Parchi settlement paid to ') + party.name + ' · ' + parchi.number + ' (' + input.method + ')',
  });
  if (!into) next = requireFunds(data, next, input.date);
  const remaining = money(outstanding - input.amount);
  return { reference: number, remaining, data: next };
}

export function reverseParchiSettlement(data: ErpSeedData, input: { parchiId: string; settlementId: string; reason: string }, id: string, role: UserRole, today: string) {
  requireAccounts(role, 'reverse parchi settlements');
  const parchi = (data.parchis ?? []).find(row => row.id === input.parchiId);
  const settlement = parchi?.settlements.find(row => row.id === input.settlementId);
  if (!parchi || !settlement) throw new Error('This settlement no longer exists.');
  if (settlement.reversal) throw new Error(settlement.number + ' is already reversed.');
  const reason = input.reason.trim();
  if (!reason) throw new Error('Enter why the settlement is being reversed.');
  requireOpenDate(data, today);
  const original = data.journalEntries.find(entry => entry.id === 'je-' + settlement.id);
  if (!original) throw new Error('The posting for ' + settlement.number + ' could not be found.');
  const number = documentNumber('PCS', today, allSettlementNumbers(data));
  let next: ErpSeedData = { ...data, parchis: (data.parchis ?? []).map(row => row.id === parchi.id ? { ...row,
    settlements: row.settlements.map(entry => entry.id === settlement.id ? { ...entry, reversal: { number, date: today, reason } } : entry) } : row) };
  next = applyPartyBalance(next, parchi, -settlementLedgerEffect(parchi, settlement.amount));
  next = appendJournal(next, {
    ...original, id: 'je-' + id, date: today, sourceRef: number, relatedRef: settlement.number,
    entryNo: documentNumber('JV', today, data.journalEntries.map(entry => entry.entryNo)),
    lines: original.lines.map(line => ({ ...line, debit: line.credit, credit: line.debit })),
    description: 'Reversal of parchi settlement ' + settlement.number + ' · ' + reason,
  });
  return { reference: number, data: next };
}

export function cancelParchi(data: ErpSeedData, input: { parchiId: string; reason: string }, role: UserRole, today: string) {
  requireAccounts(role, 'cancel a parchi');
  const parchi = (data.parchis ?? []).find(row => row.id === input.parchiId);
  if (!parchi) throw new Error('This parchi no longer exists.');
  if (parchi.cancelled) throw new Error(parchi.number + ' is already cancelled.');
  if (parchi.settlements.some(row => !row.reversal)) throw new Error('Reverse the settlements on ' + parchi.number + ' before cancelling it.');
  const reason = input.reason.trim();
  if (!reason) throw new Error('Enter why the parchi is being cancelled.');
  return { ...data, parchis: (data.parchis ?? []).map(row => row.id === parchi.id ? { ...row, cancelled: { date: today, reason } } : row) };
}

/** Parchis due soon or overdue, for the notification bell and the dashboard. */
export function parchiReminders(data: ErpSeedData, today: string, withinDays = 3) {
  const live = (data.parchis ?? []).filter(row => parchiOutstanding(row) > 0);
  const overdue = live.filter(row => row.dueDate < today).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const dueSoon = live.filter(row => row.dueDate >= today && daysBetween(today, row.dueDate) <= withinDays).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const sum = (rows: Parchi[]) => money(rows.reduce((total, row) => total + parchiOutstanding(row), 0));
  return { overdue, dueSoon, overdueAmount: sum(overdue), dueSoonAmount: sum(dueSoon) };
}

export const AGING_BUCKETS = [
  { id: 'not_due', label: 'Not yet due' },
  { id: 'd1_30', label: '1–30 days overdue' },
  { id: 'd31_60', label: '31–60 days overdue' },
  { id: 'd61_90', label: '61–90 days overdue' },
  { id: 'd90', label: 'Over 90 days overdue' },
] as const;

export function agingBucket(parchi: Parchi, today: string): (typeof AGING_BUCKETS)[number]['id'] {
  const days = parchiDaysOverdue(parchi, today);
  return days <= 0 ? 'not_due' : days <= 30 ? 'd1_30' : days <= 60 ? 'd31_60' : days <= 90 ? 'd61_90' : 'd90';
}

/** Figures for the parchi report, split by direction. */
export function parchiReport(data: ErpSeedData, today: string) {
  const all = data.parchis ?? [];
  const monthStart = today.slice(0, 8) + '01';
  const side = (direction: Parchi['direction']) => {
    const rows = all.filter(row => row.direction === direction && !row.cancelled);
    const live = rows.filter(row => parchiOutstanding(row) > 0);
    const overdue = live.filter(row => row.dueDate < today);
    const dueWeek = live.filter(row => row.dueDate >= today && daysBetween(today, row.dueDate) <= 7);
    const total = (list: Parchi[]) => money(list.reduce((sum, row) => sum + parchiOutstanding(row), 0));
    const settledThisMonth = money(rows.flatMap(row => row.settlements).filter(row => !row.reversal && row.date >= monthStart && row.date <= today)
      .reduce((sum, row) => sum + row.amount, 0));
    const aging = Object.fromEntries(AGING_BUCKETS.map(bucket => [bucket.id, total(live.filter(row => agingBucket(row, today) === bucket.id))])) as Record<(typeof AGING_BUCKETS)[number]['id'], number>;
    const issuedValue = money(rows.reduce((sum, row) => sum + row.amount, 0));
    const settledValue = money(rows.reduce((sum, row) => sum + parchiSettled(row), 0));
    const byParty = new Map<string, { partyType: Parchi['partyType']; partyId: string; count: number; outstanding: number; overdue: number }>();
    for (const row of live) {
      const key = row.partyType + ':' + row.partyId;
      const entry = byParty.get(key) ?? { partyType: row.partyType, partyId: row.partyId, count: 0, outstanding: 0, overdue: 0 };
      entry.count += 1;
      entry.outstanding = money(entry.outstanding + parchiOutstanding(row));
      if (row.dueDate < today) entry.overdue = money(entry.overdue + parchiOutstanding(row));
      byParty.set(key, entry);
    }
    return {
      count: rows.length, openCount: live.length, outstanding: total(live), overdueCount: overdue.length, overdueAmount: total(overdue),
      dueWeekCount: dueWeek.length, dueWeekAmount: total(dueWeek), settledThisMonth, aging,
      clearedCount: rows.filter(row => parchiStatus(row) === 'cleared').length,
      clearanceRate: issuedValue ? Math.round((settledValue / issuedValue) * 1000) / 10 : 0,
      parties: [...byParty.values()].sort((a, b) => b.outstanding - a.outstanding),
    };
  };
  return {
    received: side('received'), issued: side('issued'),
    overdue: all.filter(row => parchiDaysOverdue(row, today) > 0).sort((a, b) => parchiDaysOverdue(b, today) - parchiDaysOverdue(a, today)),
  };
}
