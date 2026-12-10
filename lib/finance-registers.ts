import { appendJournal, requireOpenDate } from './accounting-controls';
import type { ErpSeedData } from './erp-seed';
import type { AccountCategory, AccountHead, JournalEntry, JournalLine, UserRole } from './erp-types';
import { applyJournalDelta } from './journal-balances';
import { checkDate, documentNumber } from './procurement';

export const ACCOUNT_TYPES = ['Asset', 'Liability', 'Equity', 'Revenue', 'COGS', 'Expense'] as const;
const categoryNames: Record<AccountHead['type'], string> = {
  Asset: 'Assets', Liability: 'Liabilities', Equity: 'Equity', Revenue: 'Revenue', COGS: 'Cost of goods sold', Expense: 'Expenses',
};
const money = (amount: number) => Math.round((amount + Number.EPSILON) * 100) / 100;

export type AccountSetup =
  | { kind: 'category'; name: string; type: AccountHead['type']; editId?: string }
  | { kind: 'account'; name: string; categoryId: string; liquidity?: 'cash' | 'bank'; editCode?: string };

export function canManageFinance(role: UserRole) {
  return role === 'owner_admin' || role === 'accounts_officer';
}

export function accountCategories(data: ErpSeedData): AccountCategory[] {
  return [...ACCOUNT_TYPES.map(type => ({ id: 'type-' + type, name: categoryNames[type], type })),
    ...(data.accountCategories ?? [])];
}

export function accountCategoryId(account: AccountHead) {
  return account.categoryId ?? 'type-' + account.type;
}

export function cashbookKind(account: AccountHead) {
  return account.liquidity ?? (account.code === '1010' ? 'cash' : account.code === '1020' ? 'bank' : undefined);
}

export function applyAccountSetup(data: ErpSeedData, input: AccountSetup, id: string): ErpSeedData {
  const name = input.name.trim();
  if (!name) throw new Error('Enter a name.');
  if (input.kind === 'category') {
    if (!ACCOUNT_TYPES.includes(input.type)) throw new Error('Choose an account type.');
    const custom = data.accountCategories ?? [];
    const existing = custom.find(entry => entry.id === input.editId);
    if (input.editId && !existing) throw new Error('This category could not be edited.');
    if (existing && existing.type !== input.type) throw new Error('The account type of an existing category is fixed.');
    if (accountCategories(data).some(entry => entry.id !== input.editId && entry.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('A category with this name already exists.');
    }
    const category = { id: existing?.id ?? id, name, type: input.type };
    return { ...data, accountCategories: existing ? custom.map(entry => entry.id === existing.id ? category : entry) : [...custom, category] };
  }

  const category = accountCategories(data).find(entry => entry.id === input.categoryId);
  if (!category) throw new Error('Choose an account category.');
  const existing = input.editCode ? data.accounts.find(account => account.code === input.editCode) : undefined;
  if (input.editCode && !existing) throw new Error('This account could not be found.');
  if (existing && existing.type !== category.type) throw new Error('Keep the original accounting type.');
  const occupied = new Set([...data.accounts.map(account => account.code),
    ...data.journalEntries.flatMap(entry => entry.lines.map(line => line.accountCode))]);
  let nextCode = 10000;
  while (!existing && occupied.has(String(nextCode))) nextCode++;
  const code = existing?.code ?? String(nextCode);
  const liquidity = existing ? cashbookKind(existing) : input.liquidity;
  if (liquidity && (category.type !== 'Asset' || !['cash', 'bank'].includes(liquidity))) throw new Error('Only asset accounts can be cash or bank accounts.');
  const account: AccountHead = { code, name, type: category.type, categoryId: category.id, liquidity, balance: existing?.balance ?? 0 };
  const accounts = existing ? data.accounts.map(entry => entry.code === code ? account : entry) : [...data.accounts, account];
  const journalEntries = existing && name !== existing.name ? data.journalEntries.map(entry => entry.lines.some(line => line.accountCode === code)
    ? { ...entry, lines: entry.lines.map(line => line.accountCode === code ? { ...line, accountName: name } : line) } : entry) : data.journalEntries;
  return { ...data, accounts, journalEntries };
}

export type CashbookEntry = NonNullable<JournalEntry['cashbook']>;
export type CashbookInput = CashbookEntry & { date: string; amount: number; editId?: string };

export function cashbookOffsets(accounts: AccountHead[], kind: CashbookEntry['kind']) {
  return accounts.filter(account => kind === 'payment' ? account.type === 'Expense'
    : (account.type === 'Equity' && account.code !== '3090') || (account.type === 'Liability' && !['2010', '2025', '2110', '2190', '2200'].includes(account.code)));
}

export function applyCashbookEntry(data: ErpSeedData, input: CashbookInput, id: string, today: string) {
  const { date, amount, cashCode, offsetCode, kind, editId } = input;
  checkDate(date);
  requireOpenDate(data, date);
  if (date > today) throw new Error('Enter today or a prior date.');
  if (kind !== 'receipt' && kind !== 'payment') throw new Error('Choose receipt or expense payment.');
  if (!Number.isFinite(amount) || amount <= 0 || Math.abs(money(amount) - amount) > 0.000001 || !Number.isSafeInteger(Math.round(amount * 100))) {
    throw new Error('Enter a positive amount with up to two decimal places.');
  }
  const memo = input.memo.trim();
  if (!memo) throw new Error('Enter a description.');
  const cash = data.accounts.find(account => account.code === cashCode && cashbookKind(account));
  const offset = cashbookOffsets(data.accounts, kind).find(account => account.code === offsetCode);
  if (!cash || !offset) throw new Error('Choose a cash or bank account and a matching offset account.');
  const existing = editId ? data.journalEntries.find(entry => entry.id === editId && entry.cashbook) : undefined;
  if (editId && (!existing || existing.cashbook?.kind !== kind)) throw new Error('This cashbook record could not be edited.');
  const debit = kind === 'payment' ? offset : cash;
  const credit = kind === 'payment' ? cash : offset;
  const lines: JournalLine[] = [
    { accountCode: debit.code, accountName: debit.name, debit: amount, credit: 0 },
    { accountCode: credit.code, accountName: credit.name, debit: 0, credit: amount },
  ];
  if (existing && (existing.reversesEntryId || data.journalEntries.some(entry => entry.reversesEntryId === existing.id))) {
    throw new Error('Choose the active replacement entry to make a further correction.');
  }
  const sourceRef = documentNumber(kind === 'payment' ? 'EXP' : 'CBR', date,
    [...data.expenses.map(expense => expense.voucherNo), ...data.journalEntries.map(entry => entry.sourceRef)]);
  let current = data;
  if (existing) {
    const reversalDate = data.accountingClosedThrough && existing.date <= data.accountingClosedThrough ? date : existing.date;
    current = appendJournal(current, { id: id + '-rev', entryNo: documentNumber('JV', reversalDate, data.journalEntries.map(entry => entry.entryNo)),
      date: reversalDate, sourceRef: documentNumber('REV', reversalDate, data.journalEntries.map(entry => entry.sourceRef)),
      reversesEntryId: existing.id, relatedRef: existing.sourceRef, description: 'Cashbook correction · ' + memo, category: existing.category,
      lines: existing.lines.map(line => ({ ...line, debit: line.credit, credit: line.debit })),
    });
  }
  const journal: JournalEntry = {
    id, date, sourceRef, relatedRef: existing?.sourceRef, description: memo, lines,
    entryNo: documentNumber('JV', date, current.journalEntries.map(entry => entry.entryNo)),
    category: kind === 'payment' ? 'expense' : 'receipt', cashbook: { kind, cashCode, offsetCode, memo },
  };
  const expense = { id, voucherNo: sourceRef, date, category: offset.name,
    description: memo, amount, paymentStatus: 'paid' as const };
  return appendJournal({ ...current, expenses: kind === 'payment' ? [expense, ...current.expenses] : current.expenses }, journal);
}

export function cashbookDay(data: ErpSeedData, date: string, codes: string[]) {
  const selected = new Set(codes);
  const liveBalance = data.accounts.filter(account => selected.has(account.code)).reduce((sum, account) => sum + account.balance, 0);
  const entries = data.journalEntries.flatMap(journal => {
    const lines = journal.lines.filter(line => selected.has(line.accountCode));
    if (!lines.length) return [];
    return [{ journal, accounts: [...new Set(lines.map(line => line.accountName))].join(', '),
      received: lines.reduce((sum, line) => sum + line.debit, 0), paid: lines.reduce((sum, line) => sum + line.credit, 0) }];
  });
  const opening = money(entries.filter(entry => entry.journal.date >= date)
    .reduce((balance, entry) => balance - entry.received + entry.paid, liveBalance));
  const rows = entries.filter(entry => entry.journal.date === date).sort((a, b) => a.journal.entryNo.localeCompare(b.journal.entryNo, undefined, { numeric: true }));
  const received = money(rows.reduce((sum, row) => sum + row.received, 0));
  const paid = money(rows.reduce((sum, row) => sum + row.paid, 0));
  return { opening, received, paid, closing: money(opening + received - paid), rows };
}
