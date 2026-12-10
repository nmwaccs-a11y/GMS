import { appendJournal } from './accounting-controls';
import type { ErpSeedData } from './erp-seed';
import type { JournalLine, PaymentVoucher, PurchaseInvoice, SalesInvoice, UserRole } from './erp-types';
import { paise } from './inventory-cost';
import { controlBalanceAt } from './posted-reports';
import { checkDate, documentNumber, receiptInvoice } from './procurement';

type PartySide = 'ar' | 'ap';
type Activity = { id: string; date: string; reference: string; description: string; amount: number; invoiceId?: string; opening?: boolean; sequence?: number };

export function partyActivity(data: ErpSeedData, side: PartySide): Map<string, Activity[]> {
  const result = new Map<string, Activity[]>();
  const postingOrder = new Map([...data.journalEntries].reverse().map((entry, index) => [entry.sourceRef, index]));
  const add = (party: string, line: Activity) => result.set(party, [...(result.get(party) ?? []), { ...line, sequence: postingOrder.get(line.reference) }]);
  const invoices = side === 'ar' ? data.salesInvoices.filter(invoice => invoice.status === 'posted') : data.purchaseInvoices;
  for (const invoice of invoices) {
    const party = 'dealerId' in invoice ? invoice.dealerId : invoice.supplierId;
    add(party, { id: invoice.id, invoiceId: invoice.id, date: invoice.date, reference: invoice.invoiceNumber, description: 'Invoice', amount: invoice.totalAmount });
    if ('reversal' in invoice && invoice.reversal) add(party, { id: invoice.id + '-rev', invoiceId: invoice.id,
      date: invoice.reversal.date, reference: invoice.reversal.number, description: 'Invoice reversal', amount: -invoice.totalAmount });
    const receipts = 'dealerId' in invoice ? data.customerReceipts.filter(row => !row.manualInvoice && row.dealerId === party && row.invoiceNumber === invoice.invoiceNumber)
      .map(row => ({ ...row, number: row.receiptNumber })) : data.payments.filter(row => row.payeeType === 'supplier' && row.linkedRef === invoice.invoiceNumber)
      .map(row => ({ ...row, number: row.voucherNo }));
    let represented = 0;
    for (const row of receipts) {
      if (!row.reversal) represented += paise(row.amount);
      add(party, { ...row, amount: -row.amount, invoiceId: invoice.id, reference: row.number, description: 'Payment' });
      if (row.reversal) add(party, { id: row.id + '-rev', date: row.reversal.date, reference: row.reversal.number,
        description: 'Payment reversal', amount: row.amount, invoiceId: invoice.id });
    }
    const legacyPayment = paise(invoice.paidAmount) - represented;
    if (legacyPayment) add(party, { id: invoice.id + '-opening-payment', date: invoice.date, reference: invoice.invoiceNumber,
      invoiceId: invoice.id, description: 'Imported settlement · date unverified', amount: -legacyPayment / 100, opening: true });
  }
  if (side === 'ar') {
    for (const receipt of data.customerReceipts.filter(row => row.manualInvoice)) add(receipt.dealerId, { ...receipt, amount: -receipt.amount,
      reference: receipt.receiptNumber, description: 'Payment on imported invoice' });
    for (const receipt of data.customerReceipts.filter(row => row.manualInvoice && row.reversal)) add(receipt.dealerId, {
      id: receipt.id + '-rev', date: receipt.reversal!.date, reference: receipt.reversal!.number, description: 'Payment reversal', amount: receipt.amount });
    for (const refund of data.customerRefunds ?? []) {
      const invoice = data.salesInvoices.find(row => row.id === refund.invoiceId);
      if (invoice) add(invoice.dealerId, { ...refund, reference: refund.number, description: 'Customer refund' });
    }
    for (const note of data.salesPriceNotes ?? []) {
      const invoice = data.salesInvoices.find(row => row.id === note.invoiceId);
      if (invoice) add(invoice.dealerId, { ...note, reference: note.number, description: note.voidsInvoice ? 'Invoice reversal' : 'Price adjustment' });
    }
    for (const row of data.salesReturns ?? []) {
      const party = row.manual?.partyId ?? data.salesInvoices.find(invoice => invoice.id === row.invoiceId)?.dealerId;
      if (party) {
        add(party, { ...row, reference: row.number, description: 'Return credit', amount: -row.credit });
        if (row.reversal) add(party, { ...row, id: row.id + '-rev', date: row.reversal.date, reference: row.reversal.number, description: 'Return reversal', amount: row.credit });
      }
    }
  } else {
    for (const note of data.costAdjustments ?? []) {
      const invoice = data.purchaseInvoices.find(row => row.id === note.invoiceId);
      if (invoice) add(invoice.supplierId, { ...note, reference: note.number, description: 'Acquisition cost adjustment' });
    }
    for (const row of data.purchaseReturns ?? []) {
      const receipt = data.goodsReceipts.find(entry => entry.id === row.receiptId);
      const invoice = data.purchaseInvoices.find(entry => entry.id === row.invoiceId);
      if (row.manual || invoice) {
        const party = row.manual?.partyId ?? invoice?.supplierId ?? receipt!.supplierId;
        add(party, { ...row, reference: row.number, description: 'Return credit', amount: -row.credit });
        if (row.reversal) add(party, { ...row, id: row.id + '-rev', date: row.reversal.date, reference: row.reversal.number, description: 'Return reversal', amount: row.credit });
      }
    }
  }
  return result;
}

export function partyReconciliation(data: ErpSeedData, side: PartySide, end: string, activity = partyActivity(data, side)) {
  let subtotal = 0;
  let undatedSettlements = 0;
  for (const lines of activity.values()) {
    for (const line of lines) {
      if (line.date > end) continue;
      subtotal += paise(line.amount);
      if (line.opening) undatedSettlements += Math.abs(paise(line.amount));
    }
  }
  const control = side === 'ar' ? controlBalanceAt(data, '1100', end, 'debit') : controlBalanceAt(data, '2010', end, 'credit');
  return { subtotal: subtotal / 100, control: control / 100, difference: (control - subtotal) / 100, undatedSettlements: undatedSettlements / 100 };
}

export function partyStatement(activity: Activity[], start: string, end: string) {
  const opening = activity.filter(line => line.date < start).reduce((sum, line) => sum + paise(line.amount), 0);
  let running = opening;
  const lines = activity.filter(line => line.date >= start && line.date <= end)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.sequence ?? -1) - (b.sequence ?? -1))
    .map(line => { running += paise(line.amount); return { ...line, balance: running / 100 }; });
  return { opening: opening / 100, lines, closing: running / 100 };
}

export function agedBalances(invoices: (SalesInvoice | PurchaseInvoice)[], activity: Activity[], end: string) {
  const balances = new Map<string, number>();
  let credits = 0;
  for (const line of activity) {
    if (line.date > end) continue;
    if (line.invoiceId) balances.set(line.invoiceId, (balances.get(line.invoiceId) ?? 0) + paise(line.amount));
    else credits += paise(line.amount);
  }
  let current = 0;
  let upTo30 = 0;
  let over30 = 0;
  for (const invoice of invoices) {
    const balance = balances.get(invoice.id) ?? 0;
    if (balance <= 0) credits += balance;
    else {
      const days = (Date.parse(end) - Date.parse(invoice.dueDate)) / 86400000;
      if (days <= 0) current += balance;
      else if (days <= 30) upTo30 += balance;
      else over30 += balance;
    }
  }
  return { current: current / 100, upTo30: upTo30 / 100, over30: over30 / 100, credits: credits / 100,
    total: (current + upTo30 + over30 + credits) / 100 };
}

export function supplierInvoiceBalance(data: ErpSeedData, invoice: PurchaseInvoice, end = '9999-12-31') {
  const lines = partyActivity(data, 'ap').get(invoice.supplierId) ?? [];
  return lines.filter(line => line.invoiceId === invoice.id && line.date <= end).reduce((sum, line) => sum + paise(line.amount), 0) / 100;
}

export function requireSettlementDate(activity: Activity[], invoiceId: string, date: string) {
  const later = activity.find(line => line.invoiceId === invoiceId && line.date > date);
  if (later) throw new Error('The settlement date precedes ' + later.reference + ' on ' + later.date + '.');
}

export function postSupplierPayment(data: ErpSeedData, input: {
  invoiceId: string; amount: number; method: PaymentVoucher['method']; date: string;
}, id: string, role: UserRole) {
  if (role !== 'owner_admin' && role !== 'accounts_officer') throw new Error('An accounts approver must post supplier payments.');
  checkDate(input.date);
  const invoice = data.purchaseInvoices.find(entry => entry.id === input.invoiceId);
  const supplier = data.suppliers.find(entry => entry.id === invoice?.supplierId);
  if (invoice) requireSettlementDate(partyActivity(data, 'ap').get(invoice.supplierId) ?? [], invoice.id, input.date);
  if (!invoice || invoice.reversal || !supplier || input.date < invoice.date || input.amount <= 0 || paise(input.amount) / 100 !== input.amount ||
    input.amount > supplierInvoiceBalance(data, invoice, input.date) || input.amount > supplierInvoiceBalance(data, invoice)) {
    throw new Error('Choose an open supplier invoice and enter a payment within its balance.');
  }
  if (!['Cash', 'Bank Transfer', 'Cheque'].includes(input.method)) throw new Error('Choose a valid payment method.');
  const reference = documentNumber('SPV', input.date, data.payments.map(entry => entry.voucherNo));
  const cashCode = input.method === 'Cash' ? '1010' : '1020';
  const lines: JournalLine[] = [
    { accountCode: '2010', accountName: 'Accounts Payable — Suppliers', debit: input.amount, credit: 0 },
    { accountCode: cashCode, accountName: data.accounts.find(entry => entry.code === cashCode)?.name ?? cashCode, debit: 0, credit: input.amount },
  ];
  const paidAmount = (paise(invoice.paidAmount) + paise(input.amount)) / 100;
  const voucher: PaymentVoucher = { id, method: input.method, date: input.date, amount: input.amount, voucherNo: reference,
    payeeType: 'supplier', payeeName: supplier.name, linkedRef: invoice.invoiceNumber, reconciled: false };
  return { reference, data: appendJournal({ ...data, payments: [voucher, ...data.payments],
    purchaseInvoices: data.purchaseInvoices.map(row => row.id === invoice.id ? { ...row, paidAmount,
      status: supplierInvoiceBalance(data, invoice) === input.amount ? 'paid' : 'partial' } : row),
    suppliers: data.suppliers.map(row => row.id === supplier.id ? { ...row, payableBalance: (paise(row.payableBalance) - paise(input.amount)) / 100 } : row),
  }, { id: 'je-' + id, date: input.date, sourceRef: reference, relatedRef: invoice.invoiceNumber, supplierId: supplier.id,
    description: 'Supplier payment · ' + supplier.name, category: 'purchasing', lines,
    entryNo: documentNumber('JV', input.date, data.journalEntries.map(entry => entry.entryNo)) }) };
}
