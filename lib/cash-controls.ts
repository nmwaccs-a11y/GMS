import type { ErpSeedData } from './erp-seed';
import type { AccountHead } from './erp-types';
import { paise } from './inventory-cost';

export function cashbookKind(account: AccountHead) {
  return account.liquidity ?? (account.code === '1010' ? 'cash' : account.code === '1020' ? 'bank' : undefined);
}

const rupees = (value: number) => 'PKR ' + (value / 100).toLocaleString('en-PK', { maximumFractionDigits: 2 });

/** The lowest balance, in paise, an account reaches on `from` or any later date, with the date it happens. */
function lowestBalanceFrom(data: ErpSeedData, code: string, from: string, opening: number) {
  const byDate = new Map<string, number>();
  let before = opening;
  for (const entry of data.journalEntries) {
    for (const line of entry.lines) {
      if (line.accountCode !== code) continue;
      const delta = paise(line.debit) - paise(line.credit);
      if (entry.date < from) before += delta;
      else byDate.set(entry.date, (byDate.get(entry.date) ?? 0) + delta);
    }
  }
  if (!byDate.has(from)) byDate.set(from, 0);
  // Balances are compared at the end of each day, so money received earlier the same day can be paid out.
  let running = before;
  let lowest: { balance: number; date: string } | undefined;
  for (const date of [...byDate.keys()].sort()) {
    running += byDate.get(date)!;
    if (!lowest || running < lowest.balance) lowest = { balance: running, date };
  }
  return lowest ?? { balance: before, date: from };
}

/** Money held on an account's record that no journal explains, such as a balance brought over before the books started. */
function balanceNotInJournals(data: ErpSeedData, code: string) {
  const account = data.accounts.find(row => row.code === code);
  if (!account) return 0;
  const journals = data.journalEntries.reduce((sum, entry) => sum + entry.lines.reduce((total, line) =>
    total + (line.accountCode === code ? paise(line.debit) - paise(line.credit) : 0), 0), 0);
  return paise(account.balance) - journals;
}

/**
 * Refuses a posting that takes a cash or bank account below zero on its date or on any later date.
 * Compares the books before and after the posting, so payments, transfers, edits and backdated entries are all covered.
 * A posting that does not lower an account's lowest balance is allowed, so receipts still post into an overdrawn account.
 */
export function requireFunds(before: ErpSeedData, after: ErpSeedData, date: string) {
  for (const account of after.accounts) {
    if (!cashbookKind(account)) continue;
    const opening = balanceNotInJournals(before, account.code);
    const now = lowestBalanceFrom(after, account.code, date, opening);
    if (now.balance >= 0) continue;
    const was = lowestBalanceFrom(before, account.code, date, opening);
    if (now.balance >= was.balance) continue;
    const when = now.date > date ? ' from ' + date + ' through ' + now.date : ' on ' + date;
    const fix = ' Record the money coming in first, or pay from another account.';
    if (was.balance < 0) throw new Error(account.name + ' is already ' + rupees(-was.balance) + ' below zero' + when + '.' + fix);
    throw new Error(account.name + ' has ' + rupees(was.balance) + ' left to spend' + when +
      '. This would take it ' + rupees(-now.balance) + ' below zero.' + fix);
  }
  return after;
}
