import { damageChargeDue, findDamageClaim } from './damage-claims';
import { appendJournal, requireOpenDate } from './accounting-controls';
import { requireFunds } from './cash-controls';
import type { CustomerReceipt, CustomerRefund, JournalEntry, UserRole } from './erp-types';
import type { ErpSeedData } from './erp-seed';
import { checkDate, documentNumber } from './procurement';
import { invoiceBalance, salesAmount } from './sales';
import { paise } from './inventory-cost';
import { openingBalanceDue, partyActivity, requireSettlementDate } from './party-ledger';
import { openingByNumber } from './party-master';

export type CustomerPaymentInput = Pick<CustomerReceipt, 'dealerId' | 'invoiceNumber' | 'manualInvoice' | 'amount' | 'method' | 'reference'>;

export function isRecordedInvoiceNumber(data: ErpSeedData, reference: string) {
  const normalized = reference.trim().toLowerCase();
  return data.salesInvoices.some(invoice => invoice.invoiceNumber.trim().toLowerCase() === normalized);
}

export function postCustomerPayment(previous: ErpSeedData, input: CustomerPaymentInput, id: string, today: string) {
  checkDate(today);
  requireOpenDate(previous, today);
  if (previous.customerReceipts.some(row => row.id === id)) throw new Error('This customer receipt has already been posted.');
  const invoiceNumber = input.invoiceNumber.trim();
  const dealer = previous.dealers.find(entry => entry.id === input.dealerId);
  const amount = input.amount;
  if (!dealer) throw new Error('Choose a customer.');
  if (!Number.isFinite(amount) || amount <= 0 || salesAmount(amount) !== amount) throw new Error('Enter a valid payment amount.');
  if (!['Cash', 'Bank Transfer', 'Cheque'].includes(input.method)) throw new Error('Choose a valid payment method.');
  const invoice = input.manualInvoice ? undefined : previous.salesInvoices.find(entry => entry.invoiceNumber === invoiceNumber &&
    entry.dealerId === dealer.id && entry.status === 'posted');
  const opening = input.manualInvoice ? openingByNumber(previous, 'ar', dealer.id, invoiceNumber) : undefined;
  const repairBill = input.manualInvoice && !opening ? findDamageClaim(previous, dealer.id, invoiceNumber) : undefined;
  if (opening) {
    if (opening.date > today || amount > openingBalanceDue(previous, opening)) throw new Error('Enter an amount within the opening balance still due.');
    requireSettlementDate(partyActivity(previous, 'ar').get(dealer.id) ?? [], opening.id, today);
  } else if (repairBill) {
    if (repairBill.resolution!.date > today || amount > damageChargeDue(previous, repairBill)) throw new Error('Enter an amount within the damage invoice still due on ' + (repairBill.resolution?.invoice?.number ?? repairBill.number) + '.');
  } else if (input.manualInvoice) {
    if (!invoiceNumber) throw new Error('Enter the older invoice number.');
    if ((previous.damageClaims ?? []).some(claim => [claim.number, claim.resolution?.invoice?.number].some(value => value?.toLowerCase() === invoiceNumber.toLowerCase()))) {
      throw new Error(invoiceNumber + ' has no damage charge for this customer.');
    }
    if (isRecordedInvoiceNumber(previous, invoiceNumber)) throw new Error('This invoice is already in the ERP. Use the recorded invoice.');
    if ((previous.partyOpenings ?? []).some(row => row.number.toLowerCase() === invoiceNumber.toLowerCase())) throw new Error('This opening balance belongs to another customer.');
  } else if (!invoice || invoice.date > today || amount > invoiceBalance(previous, invoice)) {
    throw new Error('Choose an open invoice for this customer and enter an amount within the balance due.');
  }
  if (invoice) requireSettlementDate(partyActivity(previous, 'ar').get(dealer.id) ?? [], invoice.id, today);

  const reference = documentNumber('RCP', today, previous.customerReceipts.map(receipt => receipt.receiptNumber));
  const accountCode = input.method === 'Cash' ? '1010' : '1020';
  const journal: JournalEntry = {
    id: 'je-' + id, entryNo: documentNumber('JV', today, previous.journalEntries.map(entry => entry.entryNo)),
    date: today, sourceRef: reference, dealerId: dealer.id, relatedRef: invoiceNumber,
    description: 'Customer receipt from ' + dealer.name + ' (' + input.method + ')' + (opening ? ' · Opening balance ' + invoiceNumber : repairBill ? ' · Damage invoice ' + invoiceNumber : input.manualInvoice ? ' · Older invoice ' + invoiceNumber : ''),
    category: 'receipt', lines: [
      { accountCode, accountName: previous.accounts.find(account => account.code === accountCode)?.name ?? input.method, debit: amount, credit: 0 },
      { accountCode: '1100', accountName: 'Accounts Receivable — Dealers', debit: 0, credit: amount },
    ],
  };
  return { reference, next: appendJournal({
    ...previous,
    customerReceipts: [{ ...input, invoiceNumber, id, receiptNumber: reference, date: today, reference: input.reference.trim() }, ...previous.customerReceipts],
    salesInvoices: invoice ? previous.salesInvoices.map(entry => entry.id === invoice.id
      ? { ...entry, paidAmount: salesAmount(entry.paidAmount + amount) } : entry) : previous.salesInvoices,
    dealers: previous.dealers.map(entry => entry.id === dealer.id ? {
      ...entry, outstandingBalance: salesAmount(entry.outstandingBalance - amount),
      ...((invoice ?? opening) && (invoice ?? opening)!.dueDate < today && { overdueAmount: Math.max(0, salesAmount(entry.overdueAmount - amount)) }),
    } : entry),
  }, journal) };
}

export function postCustomerRefund(data: ErpSeedData, input: Omit<CustomerRefund, 'id' | 'number' | 'date'>,
  id: string, date: string, role: UserRole) {
  checkDate(date);
  if (role !== 'owner_admin' && role !== 'accounts_officer') throw new Error('An accounts approver must post refunds.');
  const invoice = data.salesInvoices.find(row => row.id === input.invoiceId && row.status === 'posted');
  const amount = paise(input.amount);
  const reason = input.reason.trim();
  if (!invoice || amount <= 0 || amount / 100 !== input.amount || !reason || !['Cash', 'Bank Transfer'].includes(input.method)) {
    throw new Error('Choose an invoice and enter the amount, refund method, and reason.');
  }
  const activity = partyActivity(data, 'ar').get(invoice.dealerId) ?? [];
  requireSettlementDate(activity, invoice.id, date);
  const historical = activity.filter(line => line.invoiceId === invoice.id && line.date <= date)
    .reduce((sum, line) => sum + paise(line.amount), 0);
  if (amount > -historical || amount > -paise(invoiceBalance(data, invoice))) throw new Error('The refund exceeds the available invoice credit.');
  const number = documentNumber('RFD', date, (data.customerRefunds ?? []).map(row => row.number));
  const cash = input.method === 'Cash' ? '1010' : '1020';
  return { reference: number, data: requireFunds(data, appendJournal({ ...data,
    customerRefunds: [{ ...input, id, number, date, reason }, ...(data.customerRefunds ?? [])],
    dealers: data.dealers.map(row => row.id === invoice.dealerId ? { ...row, outstandingBalance: (paise(row.outstandingBalance) + amount) / 100 } : row),
  }, { id: 'je-' + id, date, sourceRef: number, relatedRef: invoice.invoiceNumber, dealerId: invoice.dealerId,
    entryNo: documentNumber('JV', date, data.journalEntries.map(entry => entry.entryNo)), description: 'Customer refund · ' + reason,
    category: 'receipt', lines: [
      { accountCode: '1100', accountName: 'Accounts Receivable — Dealers', debit: input.amount, credit: 0 },
      { accountCode: cash, accountName: data.accounts.find(row => row.code === cash)?.name ?? cash, debit: 0, credit: input.amount },
    ],
  }), date) };
}
