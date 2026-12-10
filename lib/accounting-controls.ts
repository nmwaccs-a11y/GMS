import type { ErpSeedData } from './erp-seed';
import type { JournalEntry } from './erp-types';
import { paise } from './inventory-cost';
import { applyJournalDelta } from './journal-balances';

export function requireOpenDate(data: ErpSeedData, date: string) {
  if (data.accountingClosedThrough && date <= data.accountingClosedThrough) {
    throw new Error('Accounting is closed through ' + data.accountingClosedThrough + '. Choose an open posting date.');
  }
}

export function appendJournal(data: ErpSeedData, journal: JournalEntry) {
  requireOpenDate(data, journal.date);
  if (data.journalEntries.some(entry => entry.id === journal.id || entry.entryNo === journal.entryNo)) {
    throw new Error('This journal entry has already been posted.');
  }
  const accounts = new Set(data.accounts.map(account => account.code));
  if (journal.lines.some(line => !accounts.has(line.accountCode))) throw new Error('The journal references an account that has not been set up.');
  if (journal.lines.some(line => line.debit < 0 || line.credit < 0 || (line.debit > 0 && line.credit > 0)) ||
    journal.lines.reduce((total, line) => total + paise(line.debit) - paise(line.credit), 0) !== 0) {
    throw new Error('The journal entry does not balance.');
  }
  return { ...data, accounts: applyJournalDelta(data.accounts, [], journal.lines), journalEntries: [journal, ...data.journalEntries] };
}
