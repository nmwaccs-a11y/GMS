import type { ErpSeedData } from './erp-seed';
import { openingBalanceDue } from './party-ledger';
import { invoiceBalance, salesAmount } from './sales';

/** How soon a pending payment is to be collected. */
export type CollectionStatus = 'overdue' | 'due_today' | 'due_soon' | 'upcoming';

export interface CollectionRow {
  /** The sales invoice or older opening balance this money is owed against. */
  id: string;
  kind: 'invoice' | 'opening';
  reference: string;
  customerId: string;
  date: string;
  dueDate: string;
  /** Days from the invoice to its due date: the collection period it was given. */
  termDays: number;
  total: number;
  collected: number;
  balance: number;
  /** Days past due (positive) or days left (negative of days until due). */
  daysPastDue: number;
  status: CollectionStatus;
}

export interface CustomerCollections {
  customerId: string;
  rows: CollectionRow[];
  balance: number;
  overdue: number;
  oldestDue: string;
}

/** Days ahead that count as "due soon". */
export const DUE_SOON_DAYS = 7;

const days = (from: string, to: string) => Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86_400_000);

export function collectionStatus(dueDate: string, today: string): CollectionStatus {
  const past = days(dueDate, today);
  return past > 0 ? 'overdue' : past === 0 ? 'due_today' : -past <= DUE_SOON_DAYS ? 'due_soon' : 'upcoming';
}

/** Every posted sales invoice and older opening balance with money still to collect, soonest due first. */
export function pendingCollections(data: ErpSeedData, today: string): CollectionRow[] {
  const rows: CollectionRow[] = [];
  for (const invoice of data.salesInvoices) {
    if (invoice.status !== 'posted' || invoice.voidedDate) continue;
    const balance = invoiceBalance(data, invoice);
    if (balance <= 0.004) continue;
    rows.push({
      id: invoice.id, kind: 'invoice', reference: invoice.invoiceNumber, customerId: invoice.dealerId, date: invoice.date, dueDate: invoice.dueDate,
      termDays: Math.max(0, days(invoice.date, invoice.dueDate)), total: invoice.totalAmount,
      collected: salesAmount(invoice.totalAmount - balance), balance,
      daysPastDue: days(invoice.dueDate, today), status: collectionStatus(invoice.dueDate, today),
    });
  }
  for (const opening of data.partyOpenings ?? []) {
    if (opening.side !== 'ar' || opening.amount <= 0) continue;
    const balance = salesAmount(openingBalanceDue(data, opening));
    if (balance <= 0.004) continue;
    rows.push({
      id: opening.id, kind: 'opening', reference: opening.number, customerId: opening.partyId, date: opening.date, dueDate: opening.dueDate,
      termDays: Math.max(0, days(opening.date, opening.dueDate)), total: opening.amount,
      collected: salesAmount(opening.amount - balance), balance,
      daysPastDue: days(opening.dueDate, today), status: collectionStatus(opening.dueDate, today),
    });
  }
  return rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.reference.localeCompare(b.reference));
}

/** The pending rows grouped by customer, the customers with the most overdue money first. */
export function collectionsByCustomer(rows: CollectionRow[]): CustomerCollections[] {
  const groups = new Map<string, CollectionRow[]>();
  for (const row of rows) groups.set(row.customerId, [...(groups.get(row.customerId) ?? []), row]);
  return [...groups].map(([customerId, own]) => ({
    customerId, rows: own,
    balance: salesAmount(own.reduce((sum, row) => sum + row.balance, 0)),
    overdue: salesAmount(own.filter(row => row.status === 'overdue').reduce((sum, row) => sum + row.balance, 0)),
    oldestDue: own[0].dueDate,
  })).sort((a, b) => b.overdue - a.overdue || a.oldestDue.localeCompare(b.oldestDue) || b.balance - a.balance);
}

export function collectionSummary(rows: CollectionRow[]) {
  const total = (filter: (row: CollectionRow) => boolean) => salesAmount(rows.filter(filter).reduce((sum, row) => sum + row.balance, 0));
  return {
    total: total(() => true),
    count: rows.length,
    customers: new Set(rows.map(row => row.customerId)).size,
    overdue: total(row => row.status === 'overdue'),
    overdueCount: rows.filter(row => row.status === 'overdue').length,
    dueSoon: total(row => row.status === 'due_today' || row.status === 'due_soon'),
    dueSoonCount: rows.filter(row => row.status === 'due_today' || row.status === 'due_soon').length,
    upcoming: total(row => row.status === 'upcoming'),
  };
}

export function collectionStatusLabel(row: Pick<CollectionRow, 'status' | 'daysPastDue'>) {
  if (row.status === 'overdue') return row.daysPastDue + (row.daysPastDue === 1 ? ' day overdue' : ' days overdue');
  if (row.status === 'due_today') return 'Due today';
  const left = -row.daysPastDue;
  return 'Due in ' + left + (left === 1 ? ' day' : ' days');
}
