import { appendJournal, requireOpenDate } from './accounting-controls';
import { damageChargeDue } from './damage-claims';
import type { ErpSeedData } from './erp-seed';
import type { CustomerReceipt, JournalEntry, PaymentVoucher, UserRole } from './erp-types';
import { paise } from './inventory-cost';
import { openingBalanceDue, partyActivity, supplierInvoiceBalance } from './party-ledger';
import { checkDate, documentNumber } from './procurement';
import { invoiceBalance } from './sales';

/**
 * Direct payments: a customer pays our supplier, and the money never reaches our cash or bank.
 * - One entry settles both parties: the supplier account is debited (we owe less) and the customer account is credited
 *   (they owe us less). No cash or bank account is posted.
 * - The customer side is kept as customer receipts and the supplier side as payment vouchers, all under one DIR number,
 *   so balances, statements, aging and collections read them like any other payment.
 * - Naming a bill is optional on either side. Without one, the oldest due bills are settled and whatever is left
 *   stays on that party's account as an advance, so the entry can always be recorded.
 * - Both sides are reversed together, never one alone.
 */

export const PAID_TO_SUPPLIER = 'Paid to supplier';
export const PAID_BY_CUSTOMER = 'Paid by customer';
/** Shown in place of a bill number on the part of a payment that is not tied to a bill. */
export const ON_ACCOUNT = 'On account';

export type OpenBill = { id: string; kind: 'invoice' | 'opening' | 'damage'; number: string; date: string; dueDate: string; balance: number };
export type DirectPaymentInput = {
  customerId: string; supplierId: string; amount: number; date: string; reference: string;
  /** One bill to settle on that side. Left out, the oldest due bills are settled first and the rest is kept on account. */
  customerBillId?: string; supplierBillId?: string;
};

const oldestFirst = (a: OpenBill, b: OpenBill) => a.dueDate.localeCompare(b.dueDate) || a.date.localeCompare(b.date) || a.number.localeCompare(b.number);

/** Bills with money still due that a payment on `date` can settle: not dated later, and with no later activity of their own. */
function openOn(data: ErpSeedData, side: 'ar' | 'ap', partyId: string, date: string, bills: OpenBill[]) {
  const activity = partyActivity(data, side).get(partyId) ?? [];
  return bills.filter(bill => paise(bill.balance) > 0 && bill.date <= date &&
    !activity.some(line => line.invoiceId === bill.id && line.date > date)).sort(oldestFirst);
}

export function customerOpenBills(data: ErpSeedData, customerId: string, date: string): OpenBill[] {
  return openOn(data, 'ar', customerId, date, [
    ...data.salesInvoices.filter(row => row.dealerId === customerId && row.status === 'posted').map(row => ({
      id: row.id, kind: 'invoice' as const, number: row.invoiceNumber, date: row.date, dueDate: row.dueDate, balance: invoiceBalance(data, row) })),
    ...(data.partyOpenings ?? []).filter(row => row.side === 'ar' && row.partyId === customerId && row.amount > 0).map(row => ({
      id: row.id, kind: 'opening' as const, number: row.number, date: row.date, dueDate: row.dueDate, balance: openingBalanceDue(data, row) })),
    ...(data.damageClaims ?? []).filter(row => row.dealerId === customerId && row.resolution?.charge).map(row => ({
      id: row.id, kind: 'damage' as const, number: row.resolution!.invoice?.number ?? row.number, date: row.resolution!.date, dueDate: row.resolution!.date,
      balance: damageChargeDue(data, row) })),
  ]);
}

export function supplierOpenBills(data: ErpSeedData, supplierId: string, date: string): OpenBill[] {
  return openOn(data, 'ap', supplierId, date, [
    ...data.purchaseInvoices.filter(row => row.supplierId === supplierId && !row.reversal).map(row => ({
      id: row.id, kind: 'invoice' as const, number: row.invoiceNumber, date: row.date, dueDate: row.dueDate, balance: supplierInvoiceBalance(data, row) })),
    ...(data.partyOpenings ?? []).filter(row => row.side === 'ap' && row.partyId === supplierId && row.amount > 0).map(row => ({
      id: row.id, kind: 'opening' as const, number: row.number, date: row.date, dueDate: row.dueDate, balance: openingBalanceDue(data, row) })),
  ]);
}

export const billsTotal = (bills: OpenBill[]) => bills.reduce((sum, bill) => sum + paise(bill.balance), 0) / 100;

/** How an amount is spread over the bills, in their order, and what is left over. */
export function spreadPayment(bills: OpenBill[], amount: number) {
  let left = paise(amount);
  const parts = bills.flatMap(bill => {
    const part = Math.min(left, paise(bill.balance));
    if (part <= 0) return [];
    left -= part;
    return [{ bill, amount: part / 100 }];
  });
  return { parts, unused: left / 100 };
}

const rupees = (value: number) => 'PKR ' + value.toLocaleString('en-PK', { maximumFractionDigits: 2 });

export function postDirectPayment(data: ErpSeedData, input: DirectPaymentInput, id: string, role: UserRole, today: string) {
  if (role !== 'owner_admin' && role !== 'accounts_officer') throw new Error('An accounts approver must post direct payments.');
  const { amount, date } = input;
  checkDate(date);
  if (date > today) throw new Error('The payment date cannot be in the future.');
  requireOpenDate(data, date);
  const journalId = 'je-' + id;
  if (data.journalEntries.some(entry => entry.id === journalId)) throw new Error('This payment has already been posted.');
  const customer = data.dealers.find(row => row.id === input.customerId);
  const supplier = data.suppliers.find(row => row.id === input.supplierId);
  if (!customer) throw new Error('Choose the customer who paid.');
  if (!supplier) throw new Error('Choose the supplier who received the money.');
  if (!Number.isFinite(amount) || amount <= 0 || paise(amount) / 100 !== amount) throw new Error('Enter a valid payment amount.');

  const pick = (bills: OpenBill[], billId: string | undefined, whose: string) => {
    if (!billId) return bills;
    const chosen = bills.filter(bill => bill.id === billId);
    if (!chosen.length) throw new Error('The chosen ' + whose + ' bill is not open on ' + date + '. Choose another bill or date, or leave the bill out.');
    if (paise(amount) > paise(chosen[0].balance)) {
      throw new Error(chosen[0].number + ' has ' + rupees(chosen[0].balance) + ' due. Enter that amount or less, or leave the ' + whose + ' bill out.');
    }
    return chosen;
  };
  const customerBills = pick(customerOpenBills(data, customer.id, date), input.customerBillId, 'customer');
  const supplierBills = pick(supplierOpenBills(data, supplier.id, date), input.supplierBillId, 'supplier');
  const received = spreadPayment(customerBills, amount);
  const paid = spreadPayment(supplierBills, amount);

  const number = documentNumber('DIR', date, data.journalEntries.map(entry => entry.sourceRef));
  const reference = input.reference.trim();
  const receipts: CustomerReceipt[] = received.parts.map((part, index) => ({
    id: id + '-c' + index, receiptNumber: number, dealerId: customer.id, invoiceNumber: part.bill.number,
    ...(part.bill.kind !== 'invoice' && { manualInvoice: true }), date, amount: part.amount, method: PAID_TO_SUPPLIER, reference,
    direct: { partyId: supplier.id, partyName: supplier.name },
  }));
  const vouchers: PaymentVoucher[] = paid.parts.map((part, index) => ({
    id: id + '-s' + index, voucherNo: number, date, payeeType: 'supplier', payeeName: supplier.name, linkedRef: part.bill.number,
    method: PAID_BY_CUSTOMER, amount: part.amount, reconciled: false, direct: { partyId: customer.id, partyName: customer.name },
  }));
  if (received.unused) receipts.push({
    id: id + '-ca', receiptNumber: number, dealerId: customer.id, invoiceNumber: ON_ACCOUNT, manualInvoice: true, onAccount: true, date,
    amount: received.unused, method: PAID_TO_SUPPLIER, reference, direct: { partyId: supplier.id, partyName: supplier.name },
  });
  if (paid.unused) vouchers.push({
    id: id + '-sa', voucherNo: number, date, payeeType: 'supplier', payeeName: supplier.name, linkedRef: ON_ACCOUNT, onAccount: supplier.id,
    method: PAID_BY_CUSTOMER, amount: paid.unused, reconciled: false, direct: { partyId: customer.id, partyName: customer.name },
  });
  const receivedOn = new Map(received.parts.map(part => [part.bill.id, part]));
  const paidOn = new Map(paid.parts.map(part => [part.bill.id, part]));
  const overdue = received.parts.filter(part => part.bill.kind !== 'damage' && part.bill.dueDate < today).reduce((sum, part) => sum + paise(part.amount), 0);
  const journal: JournalEntry = {
    id: journalId, entryNo: documentNumber('JV', date, data.journalEntries.map(entry => entry.entryNo)), date, sourceRef: number,
    relatedRef: [...receipts.map(row => row.invoiceNumber), ...vouchers.map(row => row.linkedRef)].join(', '),
    dealerId: customer.id, supplierId: supplier.id, category: 'receipt',
    description: 'Direct payment · ' + customer.name + ' paid ' + supplier.name + (reference ? ' · ' + reference : ''),
    lines: [
      { accountCode: '2010', accountName: 'Accounts Payable — Suppliers', debit: amount, credit: 0 },
      { accountCode: '1100', accountName: 'Accounts Receivable — Dealers', debit: 0, credit: amount },
    ],
  };
  return { reference: number, data: appendJournal({
    ...data,
    customerReceipts: [...receipts, ...data.customerReceipts],
    payments: [...vouchers, ...data.payments],
    salesInvoices: data.salesInvoices.map(row => {
      const part = receivedOn.get(row.id);
      return part ? { ...row, paidAmount: (paise(row.paidAmount) + paise(part.amount)) / 100 } : row;
    }),
    purchaseInvoices: data.purchaseInvoices.map(row => {
      const part = paidOn.get(row.id);
      return part ? { ...row, paidAmount: (paise(row.paidAmount) + paise(part.amount)) / 100, status: part.amount === part.bill.balance ? 'paid' as const : 'partial' as const } : row;
    }),
    dealers: data.dealers.map(row => row.id === customer.id ? { ...row, outstandingBalance: (paise(row.outstandingBalance) - paise(amount)) / 100,
      ...(overdue && { overdueAmount: Math.max(0, paise(row.overdueAmount) - overdue) / 100 }) } : row),
    suppliers: data.suppliers.map(row => row.id === supplier.id ? { ...row, payableBalance: (paise(row.payableBalance) - paise(amount)) / 100 } : row),
  }, journal) };
}

/** True when this number is a direct payment, so both of its sides must be reversed together. */
export const isDirectPayment = (data: ErpSeedData, number: string) => data.payments.some(row => row.voucherNo === number && row.direct);

/** Puts both parties back to what they owed before. The caller has checked the role, date, reason and original journal. */
export function reverseDirectPayment(data: ErpSeedData, original: JournalEntry, input: { number: string; date: string; reason: string }, id: string): ErpSeedData {
  const { number, date } = input;
  const receipts = data.customerReceipts.filter(row => row.receiptNumber === original.sourceRef && row.direct);
  const vouchers = data.payments.filter(row => row.voucherNo === original.sourceRef && row.direct);
  const total = (rows: { amount: number }[]) => rows.reduce((sum, row) => sum + paise(row.amount), 0);
  const amount = total(vouchers);
  if (!receipts.length || !vouchers.length || total(receipts) !== amount || [...receipts, ...vouchers].some(row => row.reversal)) {
    throw new Error('Choose a direct payment that has not been reversed.');
  }
  // Later payments or returns on the same bills were made against the balance this payment left behind.
  for (const [side, partyId, numbers] of [['ar', original.dealerId!, receipts.filter(row => !row.onAccount).map(row => row.invoiceNumber)],
    ['ap', original.supplierId!, vouchers.filter(row => !row.onAccount).map(row => row.linkedRef)]] as const) {
    const activity = partyActivity(data, side).get(partyId) ?? [];
    const bills = new Set(activity.filter(line => line.reference === original.sourceRef && line.invoiceId).map(line => line.invoiceId));
    const later = activity.find(line => line.invoiceId && bills.has(line.invoiceId) && line.date > date);
    if (later || bills.size !== new Set(numbers).size) throw new Error(later ? 'The reversal date precedes ' + later.reference + ' on ' + later.date + '.' : 'The bills this payment settled could not be found.');
  }
  const reversal = { number, date };
  const received = new Map(receipts.filter(row => !row.manualInvoice).map(row => [row.invoiceNumber, paise(row.amount)]));
  const paid = new Map(vouchers.filter(row => !row.onAccount).map(row => [row.linkedRef, paise(row.amount)]));
  return appendJournal({
    ...data,
    customerReceipts: data.customerReceipts.map(row => receipts.includes(row) ? { ...row, reversal } : row),
    payments: data.payments.map(row => vouchers.includes(row) ? { ...row, reversal } : row),
    salesInvoices: data.salesInvoices.map(row => row.dealerId === original.dealerId && received.has(row.invoiceNumber)
      ? { ...row, paidAmount: (paise(row.paidAmount) - received.get(row.invoiceNumber)!) / 100 } : row),
    purchaseInvoices: data.purchaseInvoices.map(row => {
      if (row.supplierId !== original.supplierId || !paid.has(row.invoiceNumber)) return row;
      const left = paise(row.paidAmount) - paid.get(row.invoiceNumber)!;
      return { ...row, paidAmount: left / 100, status: left > 0 ? 'partial' as const : 'unpaid' as const };
    }),
    dealers: data.dealers.map(row => row.id === original.dealerId ? { ...row, outstandingBalance: (paise(row.outstandingBalance) + amount) / 100 } : row),
    suppliers: data.suppliers.map(row => row.id === original.supplierId ? { ...row, payableBalance: (paise(row.payableBalance) + amount) / 100 } : row),
  }, { ...original, id: 'je-' + id, entryNo: documentNumber('JV', date, data.journalEntries.map(row => row.entryNo)), date, sourceRef: number,
    relatedRef: original.sourceRef, reversesEntryId: original.id, description: 'Reversal of ' + original.sourceRef + ' · ' + input.reason,
    lines: original.lines.map(line => ({ ...line, debit: line.credit, credit: line.debit })) });
}
