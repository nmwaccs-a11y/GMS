import type { ErpSeedData } from './erp-seed';

/**
 * Turns the ERP ledger (one object of collections) into rows keyed by collection and record, and back.
 * Each record keeps a position so lists come back in the order the app keeps them; values that are not
 * lists of keyed records (factory details, closing dates, ...) are stored as one row each in SETTINGS.
 */

export const SETTINGS = '_settings';

export type StoredRow = { data: unknown; pos: number };
/** collection -> record key -> stored row */
export type RowIndex = Map<string, Map<string, StoredRow>>;
export type Change = { c: string; k: string; d: unknown | null; p?: number };
/** As erp_snapshot returns them: [collection, key, data or null when deleted, position]. */
export type SnapshotRow = [string, string, unknown | null, number];

type Ledger = Record<string, unknown>;

const KEY_FIELDS: Record<string, string> = { accounts: 'code', attendance: 'employeeId' };

function keyOf(collection: string, record: unknown): string | undefined {
  if (!record || typeof record !== 'object') return undefined;
  const value = (record as Record<string, unknown>)[KEY_FIELDS[collection] ?? 'id'];
  return typeof value === 'string' && value ? value : undefined;
}

/** A list is stored record by record only if every record has its own unique key. */
function keyedList(collection: string, value: unknown): value is unknown[] {
  if (!Array.isArray(value)) return false;
  const keys = new Set<string>();
  for (const record of value) {
    const key = keyOf(collection, record);
    if (!key || keys.has(key)) return false;
    keys.add(key);
  }
  return true;
}

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Lists the row changes that turn `previous` into `next`, and updates `index` to match `next`.
 * New records get a position between their neighbours, so existing rows never have to move.
 */
export function diffLedger(previous: ErpSeedData, next: ErpSeedData, index: RowIndex): Change[] {
  const changes: Change[] = [];
  const before = previous as unknown as Ledger;
  const after = next as unknown as Ledger;
  const fields = new Set([...Object.keys(before), ...Object.keys(after)]);
  const settings = index.get(SETTINGS) ?? new Map<string, StoredRow>();
  index.set(SETTINGS, settings);

  for (const field of fields) {
    const oldValue = before[field];
    const newValue = after[field];
    if (oldValue === newValue) continue;
    const rows = index.get(field);

    if (keyedList(field, newValue)) {
      if (settings.delete(field)) changes.push({ c: SETTINGS, k: field, d: null });
      const list = index.get(field) ?? new Map<string, StoredRow>();
      index.set(field, list);
      changes.push(...diffList(field, newValue, list));
      continue;
    }

    // Everything else is one settings row. A list that stops being keyed moves there too.
    if (rows) {
      for (const key of rows.keys()) changes.push({ c: field, k: key, d: null });
      index.delete(field);
    }
    if (newValue === undefined) {
      if (settings.delete(field)) changes.push({ c: SETTINGS, k: field, d: null });
    } else if (!settings.has(field) || !same(settings.get(field)!.data, newValue)) {
      settings.set(field, { data: newValue, pos: 0 });
      changes.push({ c: SETTINGS, k: field, d: newValue, p: 0 });
    }
  }
  return changes;
}

function diffList(collection: string, records: unknown[], rows: Map<string, StoredRow>): Change[] {
  const changes: Change[] = [];
  const keys = records.map(record => keyOf(collection, record)!);
  const present = new Set(keys);
  for (const key of [...rows.keys()]) {
    if (!present.has(key)) {
      rows.delete(key);
      changes.push({ c: collection, k: key, d: null });
    }
  }

  // Positions of records that already exist must rise along the list; if the app re-sorted it, renumber.
  let last = -Infinity;
  let ordered = true;
  for (const key of keys) {
    const row = rows.get(key);
    if (!row) continue;
    if (row.pos <= last) { ordered = false; break; }
    last = row.pos;
  }

  records.forEach((record, at) => {
    const key = keys[at];
    const row = rows.get(key);
    let pos: number;
    if (!ordered) pos = at + 1;
    else if (row) pos = row.pos;
    else {
      const below = neighbourPos(keys, rows, at, -1);
      const above = neighbourPos(keys, rows, at, 1);
      pos = below === undefined && above === undefined ? at + 1
        : below === undefined ? above! - 1
          : above === undefined ? below + 1
            : (below + above) / 2;
    }
    if (!row || row.pos !== pos || !same(row.data, record)) {
      changes.push({ c: collection, k: key, d: record, p: pos });
    }
    rows.set(key, { data: record, pos });
  });
  return changes;
}

function neighbourPos(keys: string[], rows: Map<string, StoredRow>, from: number, step: 1 | -1) {
  for (let at = from + step; at >= 0 && at < keys.length; at += step) {
    const row = rows.get(keys[at]);
    if (row) return row.pos;
  }
  return undefined;
}

/** Applies snapshot rows to the index and returns the collections they touched. */
export function applyRows(index: RowIndex, rows: SnapshotRow[]) {
  const touched = new Set<string>();
  for (const [collection, key, data, pos] of rows) {
    if (collection === SETTINGS) touched.add(key); else touched.add(collection);
    const list = index.get(collection) ?? new Map<string, StoredRow>();
    index.set(collection, list);
    if (data === null) list.delete(key);
    else list.set(key, { data, pos });
  }
  return touched;
}

const REQUIRED_LISTS = [
  'items', 'boms', 'suppliers', 'purchaseOrders', 'goodsReceipts', 'purchaseInvoices', 'stockMovements',
  'productionRuns', 'employees', 'attendance', 'leaveRequests', 'pieceRates', 'thekaLines', 'thekaExceptions',
  'dealers', 'salesInvoices', 'dispatches', 'customerReceipts', 'accounts', 'expenses', 'payments', 'journalEntries',
] as const;

/**
 * Builds the ledger from the index. With `base` and `touched`, only those fields are rebuilt and every
 * other collection keeps its existing array, so unchanged records keep their identity.
 */
export function buildLedger(index: RowIndex, base?: ErpSeedData, touched?: Set<string>): ErpSeedData {
  const ledger: Ledger = base ? { ...(base as unknown as Ledger) } : {};
  const wanted = (field: string) => !base || !touched || touched.has(field);
  if (!base) for (const field of REQUIRED_LISTS) ledger[field] = [];
  for (const [collection, rows] of index) {
    if (collection === SETTINGS || !wanted(collection)) continue;
    ledger[collection] = [...rows.values()].sort((a, b) => a.pos - b.pos).map(row => row.data);
  }
  const settings = index.get(SETTINGS);
  for (const field of touched ?? []) {
    if (!index.has(field) && !settings?.has(field)) {
      if ((REQUIRED_LISTS as readonly string[]).includes(field)) ledger[field] = [];
      else delete ledger[field];
    }
  }
  for (const [field, row] of settings ?? []) if (wanted(field)) ledger[field] = row.data;
  return ledger as unknown as ErpSeedData;
}

/** A deep copy of an index, so a failed save can fall back to what the server last confirmed. */
export function cloneIndex(index: RowIndex): RowIndex {
  return new Map([...index].map(([collection, rows]) => [collection, new Map(rows)]));
}
