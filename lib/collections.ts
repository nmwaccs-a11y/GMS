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

const statusAt = (past: number): CollectionStatus =>
  past > 0 ? 'overdue' : past === 0 ? 'due_today' : -past <= DUE_SOON_DAYS ? 'due_soon' : 'upcoming';

export function collectionStatus(dueDate: string, today: string): CollectionStatus {
  return statusAt(days(dueDate, today));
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

/**
 * A phone number in the international digits WhatsApp links need, or '' when it cannot be one.
 * Pakistani numbers are written many ways: 0300-1234567, 300 1234567, +92 300 1234567 and 0092… all become 923001234567.
 */
export function whatsappNumber(phone: string | undefined) {
  let digits = (phone ?? '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (digits.startsWith('0')) digits = '92' + digits.slice(1);
  else if (digits.length === 10 && digits.startsWith('3')) digits = '92' + digits;
  return digits.length >= 10 && digits.length <= 15 ? digits : '';
}

/** A link that opens WhatsApp (desktop app or web) with the message typed in, ready to send. */
export function whatsappLink(phone: string | undefined, message: string) {
  const number = whatsappNumber(phone);
  return 'https://wa.me/' + number + '?text=' + encodeURIComponent(message);
}

const reminderDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const reminderMoney = (value: number) => 'PKR ' + value.toLocaleString('en-PK', { maximumFractionDigits: 2 });

/** What a reminder asks for when it differs from the books. `dueDate: null` asks for the amount without naming a date. */
export interface ReminderTerms {
  amount: number;
  dueDate: string | null;
}

export const reminderShowDate = (date: string) => reminderDate.format(new Date(date + 'T00:00:00Z'));

/** A polite payment reminder for one invoice or opening balance, ready to send on WhatsApp. */
export function collectionReminder(row: CollectionRow, customer: string, company: string, others: CollectionRow[] = [],
  terms: ReminderTerms = { amount: row.balance, dueDate: row.dueDate }) {
  const showDate = reminderShowDate;
  const what = row.kind === 'invoice' ? 'invoice ' + row.reference + ' dated ' + showDate(row.date) : 'opening balance ' + row.reference;
  const dueDate = terms.dueDate ?? row.dueDate;
  const daysPastDue = row.daysPastDue + days(dueDate, row.dueDate);
  const due = { dueDate, daysPastDue, status: statusAt(daysPastDue) };
  const when = due.status === 'overdue' ? 'was due on ' + showDate(due.dueDate) + ' and is now ' + collectionStatusLabel(due)
    : due.status === 'due_today' ? 'is due today' : 'is due on ' + showDate(due.dueDate);
  const lines = [
    'Assalam-o-Alaikum ' + customer + ',',
    '',
    'This is a payment reminder from ' + company + ' for ' + what + '.',
    '',
    '• Amount due: ' + reminderMoney(terms.amount),
  ];
  if (terms.amount < row.balance) lines.push('• Full balance: ' + reminderMoney(row.balance));
  else if (terms.amount === row.balance && row.collected > 0) lines.push('• ' + (row.kind === 'invoice' ? 'Invoice total: ' : 'Opening balance: ') + reminderMoney(row.total) + ', received ' + reminderMoney(row.collected));
  lines.push(terms.dueDate === null ? '• This amount is due from your side.' : '• The payment ' + when + '.');
  const rest = others.filter(other => other.id !== row.id && other.status === 'overdue');
  if (rest.length) {
    const total = rest.reduce((sum, other) => sum + other.balance, 0) + Math.max(row.balance, terms.amount);
    const word = terms.dueDate !== null && due.status === 'overdue' ? 'overdue' : 'due';
    lines.push('', (terms.dueDate === null ? 'Other amounts due: ' : 'Other overdue: ') + rest.map(other => other.reference + ' (' + reminderMoney(other.balance) + ')').join(', ')
      + '. Total ' + word + ' with us: ' + reminderMoney(total) + '.');
  }
  lines.push('', 'Kindly arrange the payment at your earliest. If you have already paid, please share the payment details so we can update our records.', '', 'Thank you,', company);
  return lines.join('\n');
}
