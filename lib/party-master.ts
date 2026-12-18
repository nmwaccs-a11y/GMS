import { appendJournal, requireOpenDate } from './accounting-controls';
import type { ErpSeedData } from './erp-seed';
import type { CustomerType, Dealer, JournalLine, PartyDetails, PartyOpening, Supplier, UserRole } from './erp-types';
import { paise } from './inventory-cost';
import { checkDate, documentNumber } from './procurement';
import { partyActivity } from './party-ledger';

export type PartyKind = 'customer' | 'supplier';

/** Equity account that receives the other side of every customer/supplier opening balance. */
export const OPENING_PARTY_ACCOUNT = { code: '3091', name: 'Opening Customer & Supplier Balances', type: 'Equity' as const };

export const CUSTOMER_TYPES: Record<CustomerType, string> = {
  dealer: 'Dealer', distributor: 'Distributor', retailer: 'Retailer', walk_in: 'Walk-in customer',
};

export const PROVINCES = ['Punjab', 'Sindh', 'Khyber Pakhtunkhwa', 'Balochistan', 'Islamabad Capital Territory', 'Gilgit-Baltistan', 'Azad Jammu & Kashmir'];

/** Customers keep the DLR-### series and suppliers SUP-###; codes never repeat or change. */
export function nextPartyCode(kind: PartyKind, existing: string[]) {
  const prefix = kind === 'customer' ? 'DLR-' : 'SUP-';
  const serial = Math.max(0, ...existing.filter(code => code.startsWith(prefix))
    .map(code => /^\d+$/.test(code.slice(prefix.length)) ? Number(code.slice(prefix.length)) : 0));
  return prefix + String(serial + 1).padStart(3, '0');
}

const digits = (value: string) => value.replace(/\D/g, '');

/** Checks and normalises the optional contact and tax fields. Returns a message for the first invalid field. */
export function partyFieldError(key: string, raw: string | undefined): string | undefined {
  const value = (raw ?? '').trim();
  if (!value) return;
  switch (key) {
    case 'phone': case 'mobile':
      return /^\+?[\d\s()-]+$/.test(value) && digits(value).length >= 7 && digits(value).length <= 15 ? undefined : 'Enter a valid phone number.';
    case 'email':
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? undefined : 'Enter a valid email address.';
    case 'ntn':
      return /^\d{7}-?\d$/.test(value) || /^\d{7}$/.test(value) ? undefined : 'NTN is 7 digits with a check digit, like 1234567-8.';
    case 'strn':
      return digits(value).length === 13 && /^[\d-]+$/.test(value) ? undefined : 'STRN is 13 digits.';
    case 'cnic':
      return /^\d{5}-?\d{7}-?\d$/.test(value) ? undefined : 'CNIC is 13 digits, like 35202-1234567-1.';
    case 'iban': {
      const compact = value.replace(/\s/g, '').toUpperCase();
      return /^PK\d{2}[A-Z]{4}[A-Z0-9]{16}$/.test(compact) ? undefined : 'A Pakistani IBAN is 24 characters, starting with PK.';
    }
  }
}

export function formatCnic(value: string) {
  const d = digits(value);
  return d.length === 13 ? d.slice(0, 5) + '-' + d.slice(5, 12) + '-' + d.slice(12) : value.trim();
}

export function formatNtn(value: string) {
  const d = digits(value);
  return d.length === 8 ? d.slice(0, 7) + '-' + d.slice(7) : value.trim();
}

export type PartyInput = PartyDetails & {
  name: string; city: string; phone: string;
  /** Customers: credit limit in PKR. */
  creditLimit?: number;
  paymentTermsDays?: number;
  territory?: string;
  customerType?: CustomerType;
  /** Suppliers: materials they supply. */
  specialty?: string;
  bankName?: string; bankAccountTitle?: string; iban?: string;
};

export const TEXT_KEYS = ['urduName', 'contactPerson', 'mobile', 'email', 'address', 'province', 'ntn', 'strn', 'cnic', 'notes',
  'territory', 'specialty', 'bankName', 'bankAccountTitle', 'iban'] as const;

/** Validates a customer/supplier form and returns the clean fields to store. */
export function cleanPartyInput(kind: PartyKind, input: PartyInput) {
  const name = input.name.trim();
  const city = input.city.trim();
  const phone = input.phone.trim();
  if (!name) throw new Error('Enter the ' + kind + ' name.');
  if (!phone) throw new Error('Enter a phone number.');
  if (!city) throw new Error('Enter the city.');
  for (const key of ['phone', 'mobile', 'email', 'ntn', 'strn', 'cnic', 'iban'] as const) {
    const message = partyFieldError(key, input[key]);
    if (message) throw new Error(message);
  }
  if (!input.ntn?.trim() && !input.cnic?.trim() && input.strn?.trim()) throw new Error('A sales tax number (STRN) needs the NTN as well.');
  const terms = input.paymentTermsDays ?? 0;
  if (!Number.isSafeInteger(terms) || terms < 0 || terms > 365) throw new Error('Enter payment terms between 0 and 365 days.');
  const limit = input.creditLimit ?? 0;
  if (kind === 'customer' && (!Number.isFinite(limit) || limit < 0 || paise(limit) / 100 !== limit)) throw new Error('Enter a valid credit limit.');
  if (input.customerType && !(input.customerType in CUSTOMER_TYPES)) throw new Error('Choose a valid customer type.');
  if (input.province && !PROVINCES.includes(input.province)) throw new Error('Choose a valid province.');
  const extra: Record<string, string> = {};
  for (const key of TEXT_KEYS) {
    const value = input[key]?.trim();
    if (!value) continue;
    extra[key] = key === 'cnic' ? formatCnic(value) : key === 'ntn' ? formatNtn(value)
      : key === 'iban' ? value.replace(/\s/g, '').toUpperCase() : value;
  }
  return { name, city, phone, terms, limit, extra, status: input.status === 'inactive' ? 'inactive' as const : 'active' as const };
}

export function duplicatePartyError(parties: (Dealer | Supplier)[], kind: PartyKind, input: { name: string; ntn?: string; cnic?: string }, ignoreId?: string) {
  const others = parties.filter(party => party.id !== ignoreId);
  const name = input.name.trim().toLowerCase();
  if (others.some(party => party.name.trim().toLowerCase() === name)) return 'A ' + kind + ' with this name already exists.';
  const ntn = input.ntn ? digits(input.ntn) : '';
  if (ntn && others.some(party => party.ntn && digits(party.ntn) === ntn)) return 'Another ' + kind + ' already uses this NTN.';
  const cnic = input.cnic ? digits(input.cnic) : '';
  if (cnic && others.some(party => party.cnic && digits(party.cnic) === cnic)) return 'Another ' + kind + ' already uses this CNIC.';
}

function addDays(date: string, days: number) {
  const value = new Date(date + 'T00:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export type OpeningInput = { side: PartyOpening['side']; partyId: string; date: string; amount: number };

/**
 * Posts a balance carried in from before the ERP.
 * Customer owes us:   Dr 1100 Receivable  / Cr 3091 Opening balances
 * Customer advance:   Dr 3091             / Cr 1100
 * We owe supplier:    Dr 3091             / Cr 2010 Payable
 * Supplier advance:   Dr 2010             / Cr 3091
 */
export function postPartyOpening(data: ErpSeedData, input: OpeningInput, id: string, role: UserRole, today: string) {
  if (role !== 'owner_admin' && role !== 'accounts_officer') throw new Error('An accounts user must post opening balances.');
  checkDate(input.date);
  if (input.date > today) throw new Error('The opening balance date cannot be in the future.');
  requireOpenDate(data, input.date);
  const amount = paise(input.amount);
  if (!Number.isFinite(input.amount) || amount === 0 || amount / 100 !== input.amount) throw new Error('Enter a non-zero opening balance.');
  const customer = input.side === 'ar' ? data.dealers.find(row => row.id === input.partyId) : undefined;
  const supplier = input.side === 'ap' ? data.suppliers.find(row => row.id === input.partyId) : undefined;
  const party = customer ?? supplier;
  if (!party) throw new Error('Choose a ' + (input.side === 'ar' ? 'customer.' : 'supplier.'));
  if ((data.partyOpenings ?? []).some(row => row.side === input.side && row.partyId === party.id)) {
    throw new Error(party.name + ' already has an opening balance. Reverse it with a journal before entering another.');
  }
  // Removed openings keep their number in the journal, so a number is never reused.
  const number = documentNumber('OB', input.date, [...(data.partyOpenings ?? []).map(row => row.number),
    ...data.journalEntries.map(entry => entry.sourceRef ?? '').filter(ref => ref.startsWith('OB-'))]);
  const dueDate = addDays(input.date, (customer ? customer.paymentTermsDays : supplier?.paymentTermsDays) ?? 0);
  const value = Math.abs(amount) / 100;
  const control = input.side === 'ar'
    ? { accountCode: '1100', accountName: 'Accounts Receivable — Dealers' }
    : { accountCode: '2010', accountName: 'Accounts Payable — Suppliers' };
  const offset = { accountCode: OPENING_PARTY_ACCOUNT.code, accountName: OPENING_PARTY_ACCOUNT.name };
  const controlDebit = (input.side === 'ar') === (amount > 0);
  const lines: JournalLine[] = [
    { ...control, debit: controlDebit ? value : 0, credit: controlDebit ? 0 : value },
    { ...offset, debit: controlDebit ? 0 : value, credit: controlDebit ? value : 0 },
  ];
  const opening: PartyOpening = { id, number, side: input.side, partyId: party.id, date: input.date, dueDate, amount: input.amount };
  const accounts = data.accounts.some(account => account.code === OPENING_PARTY_ACCOUNT.code)
    ? data.accounts : [...data.accounts, { ...OPENING_PARTY_ACCOUNT, balance: 0 }];
  const overdue = amount > 0 && dueDate < today ? input.amount : 0;
  const next: ErpSeedData = {
    ...data, accounts,
    partyOpenings: [opening, ...(data.partyOpenings ?? [])],
    dealers: customer ? data.dealers.map(row => row.id === customer.id ? { ...row,
      outstandingBalance: (paise(row.outstandingBalance) + amount) / 100,
      overdueAmount: (paise(row.overdueAmount) + paise(overdue)) / 100 } : row) : data.dealers,
    suppliers: supplier ? data.suppliers.map(row => row.id === supplier.id ? { ...row,
      payableBalance: (paise(row.payableBalance) + amount) / 100 } : row) : data.suppliers,
  };
  return { reference: number, data: appendJournal(next, {
    id: 'je-' + id, entryNo: documentNumber('JV', input.date, data.journalEntries.map(entry => entry.entryNo)), date: input.date,
    sourceRef: number, category: 'adjustment', lines,
    ...(customer ? { dealerId: customer.id } : { supplierId: supplier!.id }),
    description: 'Opening balance · ' + party.name + (amount < 0 ? ' (advance)' : ''),
  }) };
}

export function partyOpening(data: ErpSeedData, side: PartyOpening['side'], partyId: string) {
  return (data.partyOpenings ?? []).find(row => row.side === side && row.partyId === partyId);
}

export function openingByNumber(data: ErpSeedData, side: PartyOpening['side'], partyId: string, number: string) {
  const key = number.trim().toLowerCase();
  return (data.partyOpenings ?? []).find(row => row.side === side && row.partyId === partyId && row.number.toLowerCase() === key);
}

/** Settlements (receipts, payments, reversals) already applied to an opening balance. */
export function openingSettled(data: ErpSeedData, opening: PartyOpening) {
  return (partyActivity(data, opening.side).get(opening.partyId) ?? [])
    .some(line => line.invoiceId === opening.id && line.description !== 'Opening balance' && line.description !== 'Opening advance');
}

/**
 * Adds, corrects or removes a party's opening balance from its edit form.
 * A correction never deletes the original posting: it reverses it on its own date and posts the new
 * amount, keeping the same OB number so statements and receipts still match. Amount 0 removes it.
 */
export function changePartyOpening(data: ErpSeedData, input: OpeningInput, id: string, role: UserRole, today: string) {
  const current = partyOpening(data, input.side, input.partyId);
  if (!current) return input.amount ? postPartyOpening(data, input, id, role, today).data : data;
  if (current.amount === input.amount && (current.date === input.date || !input.amount)) return data;
  if (role !== 'owner_admin' && role !== 'accounts_officer') throw new Error('An accounts user must change opening balances.');
  if (openingSettled(data, current)) {
    throw new Error('Payments are already applied to opening balance ' + current.number + '. Reverse them before changing it.');
  }
  requireOpenDate(data, current.date);
  const original = data.journalEntries.find(entry => entry.id === 'je-' + current.id);
  if (!original) throw new Error('The posting for ' + current.number + ' could not be found.');
  const customer = input.side === 'ar' ? data.dealers.find(row => row.id === input.partyId) : undefined;
  const supplier = input.side === 'ap' ? data.suppliers.find(row => row.id === input.partyId) : undefined;
  const removed = paise(current.amount);
  const removedOverdue = removed > 0 && current.dueDate < today ? removed : 0;
  let next: ErpSeedData = {
    ...data,
    partyOpenings: (data.partyOpenings ?? []).filter(row => row.id !== current.id),
    dealers: customer ? data.dealers.map(row => row.id === customer.id ? { ...row,
      outstandingBalance: (paise(row.outstandingBalance) - removed) / 100,
      overdueAmount: Math.max(0, paise(row.overdueAmount) - removedOverdue) / 100 } : row) : data.dealers,
    suppliers: supplier ? data.suppliers.map(row => row.id === supplier.id ? { ...row,
      payableBalance: (paise(row.payableBalance) - removed) / 100 } : row) : data.suppliers,
  };
  next = appendJournal(next, {
    id: 'je-' + id + '-rev', entryNo: documentNumber('JV', current.date, next.journalEntries.map(entry => entry.entryNo)), date: current.date,
    sourceRef: current.number, category: 'adjustment',
    lines: original.lines.map(line => ({ ...line, debit: line.credit, credit: line.debit })),
    ...(customer ? { dealerId: customer.id } : { supplierId: supplier!.id }),
    description: 'Opening balance correction · reverses ' + original.entryNo,
  });
  if (!input.amount) return next;
  const posted = postPartyOpening(next, input, id, role, today).data;
  // Keep the original OB number so receipts and statements that quote it still match.
  return { ...posted, partyOpenings: (posted.partyOpenings ?? []).map(row => row.id === id ? { ...row, number: current.number } : row),
    journalEntries: posted.journalEntries.map(entry => entry.id === 'je-' + id ? { ...entry, sourceRef: current.number } : entry) };
}
