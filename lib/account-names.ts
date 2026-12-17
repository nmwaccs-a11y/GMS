import type { ErpSeedData } from './erp-seed';

/** Account names used by the products-neutral chart. Older books store the fan-only names below. */
export const LEGACY_ACCOUNT_NAMES: Record<string, string> = {
  'WIP & Wound Motor Subassemblies': 'WIP & Sub-assemblies',
  'Finished Goods Inventory (Fans)': 'Finished Goods Inventory',
  'Fan Wholesale Sales Revenue': 'Wholesale Sales Revenue',
  'Cost of Goods Sold — Finished Fans': 'Cost of Goods Sold',
};

export function currentAccountName(name: string) {
  return LEGACY_ACCOUNT_NAMES[name] ?? name;
}

/**
 * Shows the current names for accounts that still carry the old fan-only default names.
 * Stored records and posted journals are not rewritten; a name the owner chose is left alone.
 */
export function withCurrentAccountNames(data: ErpSeedData): ErpSeedData {
  const legacy = (name: string) => name in LEGACY_ACCOUNT_NAMES;
  const accountsChanged = data.accounts.some(account => legacy(account.name));
  const journalsChanged = data.journalEntries.some(entry => entry.lines.some(line => legacy(line.accountName)));
  if (!accountsChanged && !journalsChanged) return data;
  return {
    ...data,
    accounts: accountsChanged ? data.accounts.map(account => legacy(account.name) ? { ...account, name: currentAccountName(account.name) } : account) : data.accounts,
    journalEntries: journalsChanged ? data.journalEntries.map(entry => entry.lines.some(line => legacy(line.accountName))
      ? { ...entry, lines: entry.lines.map(line => legacy(line.accountName) ? { ...line, accountName: currentAccountName(line.accountName) } : line) }
      : entry) : data.journalEntries,
  };
}
