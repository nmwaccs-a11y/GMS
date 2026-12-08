import type { AccountHead, JournalLine } from './erp-types';

export function applyJournalDelta(accounts: AccountHead[], before: JournalLine[], after: JournalLine[]) {
  const delta = new Map<string, number>();
  function apply(lines: JournalLine[], multiplier: number) {
    for (const line of lines) {
      delta.set(line.accountCode, (delta.get(line.accountCode) ?? 0) + multiplier * (line.debit - line.credit));
    }
  }
  apply(before, -1);
  apply(after, 1);
  return accounts.map(account => {
    const change = delta.get(account.code);
    if (!change) return account;
    const debitBalance = account.type === 'Asset' || account.type === 'COGS' || account.type === 'Expense';
    return { ...account, balance: Math.round((account.balance + (debitBalance ? change : -change) + Number.EPSILON) * 100) / 100 };
  });
}
