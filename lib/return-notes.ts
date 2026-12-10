import { paise } from './inventory-cost';
import type { ErpSeedData } from './erp-seed';
import type { JournalLine, ManualReturnReference } from './erp-types';

export function validateManualReturn(manual: ManualReturnReference, knownReferences: (string | undefined)[]) {
  const reference = manual.reference.trim();
  if (!reference) throw new Error('Enter the original invoice number.');
  if (knownReferences.some(value => value?.trim().toLowerCase() === reference.toLowerCase())) {
    throw new Error('This reference is already recorded. Select it from the list.');
  }
  if (!Number.isFinite(manual.rate) || manual.rate <= 0 || Math.round(manual.rate * 100) / 100 !== manual.rate) {
    throw new Error('Enter a positive return rate with up to two decimal places.');
  }
  return { ...manual, reference };
}

export function groupReturnNotes<T extends { number: string }>(entries: T[]) {
  const notes = new Map<string, T[]>();
  for (const entry of entries) {
    const note = notes.get(entry.number);
    if (note) note.push(entry);
    else notes.set(entry.number, [entry]);
  }
  return [...notes.values()].map(note => note.reverse());
}

export function postReturnLines<T>(
  data: ErpSeedData, lines: T[], id: string, reference: string, description: string,
  postLine: (current: ErpSeedData, line: T, lineId: string) => ErpSeedData,
) {
  if (!lines.length) throw new Error('Add at least one item to the return.');
  // Build the complete note before publishing any stock or accounting changes.
  const posted = lines.reduce((current, line, index) => postLine(current, line, `${id}-${index + 1}`), data);
  const journals = posted.journalEntries.slice(0, lines.length).reverse();
  const byAccount = new Map<string, JournalLine>();
  for (const journal of journals) {
    for (const line of journal.lines) {
      const previous = byAccount.get(line.accountCode);
      const net = paise(previous?.debit ?? 0) + paise(line.debit) - paise(previous?.credit ?? 0) - paise(line.credit);
      byAccount.set(line.accountCode, { ...line, debit: Math.max(0, net) / 100, credit: Math.max(0, -net) / 100 });
    }
  }
  return { reference, data: {
    ...posted,
    journalEntries: [
      { ...journals[0], description, lines: [...byAccount.values()] },
      ...data.journalEntries,
    ],
  } };
}
