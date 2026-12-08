import type { CustomerReceipt, JournalEntry } from './erp-types';
import type { ErpSeedData } from './erp-seed';
import { applyJournalDelta } from './journal-balances';
import { documentNumber } from './procurement';
import { invoiceBalance, salesAmount } from './sales';

export type CustomerPaymentInput = Pick<CustomerReceipt, 'dealerId' | 'invoiceNumber' | 'manualInvoice' | 'amount' | 'method' | 'reference'>;

export function isRecordedInvoiceNumber(data: ErpSeedData, reference: string) {
  const normalized = reference.trim().toLowerCase();
  return data.salesInvoices.some(invoice => invoice.invoiceNumber.trim().toLowerCase() === normalized);
}

export function postCustomerPayment(previous: ErpSeedData, input: CustomerPaymentInput, id: string, today: string) {
  const invoiceNumber = input.invoiceNumber.trim();
  const dealer = previous.dealers.find(entry => entry.id === input.dealerId);
  const amount = input.amount;
  if (!dealer) throw new Error('Choose a customer.');
  if (!Number.isFinite(amount) || amount <= 0 || salesAmount(amount) !== amount) throw new Error('Enter a valid payment amount.');
  if (!['Cash', 'Bank Transfer', 'Cheque'].includes(input.method)) throw new Error('Choose a valid payment method.');
  const invoice = input.manualInvoice ? undefined : previous.salesInvoices.find(entry => entry.invoiceNumber === invoiceNumber &&
    entry.dealerId === dealer.id && entry.status === 'posted');
  if (input.manualInvoice) {
    if (!invoiceNumber) throw new Error('Enter the older invoice number.');
    if (isRecordedInvoiceNumber(previous, invoiceNumber)) throw new Error('This invoice is already in the ERP. Use the recorded invoice.');
  } else if (!invoice || invoice.date > today || amount > invoiceBalance(previous, invoice)) {
    throw new Error('Choose an open invoice for this customer and enter an amount within the balance due.');
  }

  const reference = documentNumber('RCP', today, previous.customerReceipts.map(receipt => receipt.receiptNumber));
  const accountCode = input.method === 'Cash' ? '1010' : '1020';
  const journal: JournalEntry = {
    id: 'je-' + id, entryNo: documentNumber('JV', today, previous.journalEntries.map(entry => entry.entryNo)),
    date: today, sourceRef: reference,
    description: 'Customer receipt from ' + dealer.name + ' (' + input.method + ')' + (input.manualInvoice ? ' · Older invoice ' + invoiceNumber : ''),
    category: 'receipt', lines: [
      { accountCode, accountName: previous.accounts.find(account => account.code === accountCode)?.name ?? input.method, debit: amount, credit: 0 },
      { accountCode: '1100', accountName: 'Accounts Receivable — Dealers', debit: 0, credit: amount },
    ],
  };
  return { reference, next: {
    ...previous,
    customerReceipts: [{ ...input, invoiceNumber, id, receiptNumber: reference, date: today, reference: input.reference.trim() }, ...previous.customerReceipts],
    salesInvoices: invoice ? previous.salesInvoices.map(entry => entry.id === invoice.id
      ? { ...entry, paidAmount: salesAmount(entry.paidAmount + amount) } : entry) : previous.salesInvoices,
    dealers: previous.dealers.map(entry => entry.id === dealer.id ? {
      ...entry, outstandingBalance: salesAmount(entry.outstandingBalance - amount),
      ...(invoice && invoice.dueDate < today && { overdueAmount: Math.max(0, salesAmount(entry.overdueAmount - amount)) }),
    } : entry),
    accounts: applyJournalDelta(previous.accounts, [], journal.lines),
    journalEntries: [journal, ...previous.journalEntries],
  } };
}
