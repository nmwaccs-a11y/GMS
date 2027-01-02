import { appendJournal } from './accounting-controls';
import { requireFunds } from './cash-controls';
import type { ErpSeedData } from './erp-seed';
import type { JournalLine, PartyOpening, PaymentVoucher, PurchaseInvoice, SalesInvoice, UserRole } from './erp-types';
import { paise } from './inventory-cost';
import { controlBalanceAt } from './posted-reports';
import { checkDate, documentNumber, receiptInvoice } from './procurement';
import { moneyIn, settlementLedgerEffect } from './parchi';

type PartySide = 'ar' | 'ap';
type Activity = { id: string; date: string; reference: string; description: string; amount: number; invoiceId?: string; opening?: boolean; sequence?: number; dueDate?: string };

/** Names the other party on a payment that went straight from a customer to a supplier. */
const paymentNote = (text: string, direct: PaymentVoucher['direct'], side: PartySide) =>
  direct ? text + (side === 'ar' ? ' · paid to ' : ' · paid by ') + direct.partyName : text;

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
      .map(row => ({ ...row, number: row.receiptNumber })) : data.payments.filter(row => row.payeeType === 'supplier' && !row.onAccount && row.linkedRef === invoice.invoiceNumber)
      .map(row => ({ ...row, number: row.voucherNo }));
    let represented = 0;
    for (const row of receipts) {
      if (!row.reversal) represented += paise(row.amount);
      add(party, { ...row, amount: -row.amount, invoiceId: invoice.id, reference: row.number, description: paymentNote('Payment', row.direct, side) });
      if (row.reversal) add(party, { id: row.id + '-rev', date: row.reversal.date, reference: row.reversal.number,
        description: 'Payment reversal', amount: row.amount, invoiceId: invoice.id });
    }
    const legacyPayment = paise(invoice.paidAmount) - represented;
    if (legacyPayment) add(party, { id: invoice.id + '-opening-payment', date: invoice.date, reference: invoice.invoiceNumber,
      invoiceId: invoice.id, description: 'Imported settlement · date unverified', amount: -legacyPayment / 100, opening: true });
  }
  const openings = (data.partyOpenings ?? []).filter(row => row.side === side);
  for (const opening of openings) add(opening.partyId, { id: opening.id, invoiceId: opening.id, dueDate: opening.dueDate, date: opening.date,
    reference: opening.number, description: opening.amount < 0 ? 'Opening advance' : 'Opening balance', amount: opening.amount });
  const openingFor = (partyId: string, number: string) => openings.find(row => row.partyId === partyId && row.number.toLowerCase() === number.trim().toLowerCase());
  if (side === 'ar') {
    // A repair bill for damage the customer caused is owed like an invoice, due on the day it is billed.
    const repairBills = (data.damageClaims ?? []).filter(claim => claim.resolution?.charge);
    for (const claim of repairBills) add(claim.dealerId, { id: claim.id, invoiceId: claim.id, dueDate: claim.resolution!.date, date: claim.resolution!.date,
      reference: claim.resolution!.invoice?.number ?? claim.number, description: 'Damage invoice · ' + claim.number, amount: claim.resolution!.charge });
    const billFor = (partyId: string, number: string) => repairBills.find(claim => claim.dealerId === partyId
      && [claim.number, claim.resolution!.invoice?.number].some(value => value?.toLowerCase() === number.trim().toLowerCase()));
    for (const receipt of data.customerReceipts.filter(row => row.manualInvoice)) {
      const opening = receipt.onAccount ? undefined : openingFor(receipt.dealerId, receipt.invoiceNumber);
      const bill = opening || receipt.onAccount ? undefined : billFor(receipt.dealerId, receipt.invoiceNumber);
      add(receipt.dealerId, { ...receipt, amount: -receipt.amount, reference: receipt.receiptNumber, invoiceId: opening?.id ?? bill?.id,
        description: paymentNote(opening ? 'Payment on opening balance' : bill ? 'Payment on damage invoice' : receipt.onAccount ? 'Payment on account' : 'Payment on imported invoice', receipt.direct, side) });
    }
    for (const receipt of data.customerReceipts.filter(row => row.manualInvoice && row.reversal)) add(receipt.dealerId, {
      id: receipt.id + '-rev', date: receipt.reversal!.date, reference: receipt.reversal!.number, description: 'Payment reversal', amount: receipt.amount,
      invoiceId: receipt.onAccount ? undefined : openingFor(receipt.dealerId, receipt.invoiceNumber)?.id ?? billFor(receipt.dealerId, receipt.invoiceNumber)?.id });
    for (const refund of data.customerRefunds ?? []) {
      const invoice = data.salesInvoices.find(row => row.id === refund.invoiceId);
      if (invoice) add(invoice.dealerId, { ...refund, reference: refund.number, description: 'Customer refund' });
    }
    for (const note of data.salesPriceNotes ?? []) {
      const invoice = data.salesInvoices.find(row => row.id === note.invoiceId);
      if (invoice) add(invoice.dealerId, { ...note, date: note.postedDate ?? note.date, reference: note.number, description: note.voidsInvoice ? 'Invoice reversal' : 'Price adjustment' });
    }
    for (const row of data.salesReturns ?? []) {
      const party = row.manual?.partyId ?? data.salesInvoices.find(invoice => invoice.id === row.invoiceId)?.dealerId;
      if (party) {
        add(party, { ...row, reference: row.number, description: 'Return credit', amount: -row.credit });
        if (row.reversal) add(party, { ...row, id: row.id + '-rev', date: row.reversal.date, reference: row.reversal.number, description: 'Return reversal', amount: row.credit });
      }
    }
  } else {
    for (const opening of openings) {
      for (const row of data.payments.filter(entry => entry.payeeType === 'supplier' && !entry.onAccount && entry.linkedRef === opening.number)) {
        add(opening.partyId, { ...row, amount: -row.amount, invoiceId: opening.id, reference: row.voucherNo, description: paymentNote('Payment on opening balance', row.direct, side) });
        if (row.reversal) add(opening.partyId, { id: row.id + '-rev', date: row.reversal.date, reference: row.reversal.number,
          description: 'Payment reversal', amount: row.amount, invoiceId: opening.id });
      }
    }
    for (const row of data.payments) {
      if (!row.onAccount) continue;
      add(row.onAccount, { ...row, amount: -row.amount, reference: row.voucherNo, description: paymentNote('Payment on account', row.direct, side) });
      if (row.reversal) add(row.onAccount, { id: row.id + '-rev', date: row.reversal.date, reference: row.reversal.number, description: 'Payment reversal', amount: row.amount });
    }
    for (const note of data.costAdjustments ?? []) {
      const invoice = data.purchaseInvoices.find(row => row.id === note.invoiceId);
      if (invoice) add(invoice.supplierId, { ...note, date: note.ledgerDate ?? note.date, reference: note.number, description: 'Acquisition cost adjustment' });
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
  // Parchi settlements are real money against the party's balance, not tied to any one invoice.
  for (const parchi of (data.parchis ?? []).filter(row => (row.partyType === 'customer') === (side === 'ar'))) {
    for (const row of parchi.settlements) {
      const effect = settlementLedgerEffect(parchi, row.amount);
      add(parchi.partyId, { id: row.id, date: row.date, reference: row.number, amount: effect,
        description: (moneyIn(parchi) ? 'Parchi settlement received · ' : 'Parchi settlement paid · ') + parchi.number });
      if (row.reversal) add(parchi.partyId, { id: row.id + '-rev', date: row.reversal.date, reference: row.reversal.number,
        amount: -effect, description: 'Parchi settlement reversal · ' + parchi.number });
    }
  }
  return result;
}

/**
 * What a customer owed before an invoice: everything on their account up to `date`, or, for a posted invoice, up to
 * that invoice. Negative when they had paid in advance.
 */
export function customerBalanceBefore(data: ErpSeedData, dealerId: string, date: string, invoiceId?: string) {
  const activity = partyActivity(data, 'ar').get(dealerId) ?? [];
  const placeOf = (id?: string) => activity.find(line => line.id === id)?.sequence;
  const own = placeOf(invoiceId) ?? Infinity;
  return activity.reduce((sum, line) => {
    if (line.date > date || (invoiceId && line.invoiceId === invoiceId)) return sum;
    // A price correction belongs to the day's invoice it restates, not to when it was entered.
    const place = (line.description === 'Price adjustment' ? placeOf(line.invoiceId) : line.sequence) ?? -1;
    return line.date === date && place > own ? sum : sum + paise(line.amount);
  }, 0) / 100;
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
  // Opening balances age like invoices: their activity line carries its own due date.
  const due = new Map(invoices.map(invoice => [invoice.id, invoice.dueDate]));
  for (const line of activity) if (line.invoiceId && line.dueDate && line.date <= end) due.set(line.invoiceId, line.dueDate);
  for (const line of activity) {
    if (line.date > end) continue;
    if (line.invoiceId && due.has(line.invoiceId)) balances.set(line.invoiceId, (balances.get(line.invoiceId) ?? 0) + paise(line.amount));
    else if (!line.invoiceId) credits += paise(line.amount);
    else balances.set(line.invoiceId, (balances.get(line.invoiceId) ?? 0) + paise(line.amount));
  }
  let current = 0;
  let upTo30 = 0;
  let over30 = 0;
  for (const [id, dueDate] of due) {
    const balance = balances.get(id) ?? 0;
    if (balance <= 0) credits += balance;
    else {
      const days = (Date.parse(end) - Date.parse(dueDate)) / 86400000;
      if (days <= 0) current += balance;
      else if (days <= 30) upTo30 += balance;
      else over30 += balance;
    }
  }
  return { current: current / 100, upTo30: upTo30 / 100, over30: over30 / 100, credits: credits / 100,
    total: (current + upTo30 + over30 + credits) / 100 };
}

/** The supplier bill as it stands today: the original total plus every purchase cost correction posted against it. */
export function supplierBillTotal(data: ErpSeedData, invoice: PurchaseInvoice, end = '9999-12-31') {
  const corrections = (data.costAdjustments ?? []).filter(note => note.invoiceId === invoice.id && (note.ledgerDate ?? note.date) <= end);
  return (paise(invoice.totalAmount) + corrections.reduce((sum, note) => sum + paise(note.amount), 0)) / 100;
}

export function supplierInvoiceBalance(data: ErpSeedData, invoice: PurchaseInvoice, end = '9999-12-31') {
  const lines = partyActivity(data, 'ap').get(invoice.supplierId) ?? [];
  return lines.filter(line => line.invoiceId === invoice.id && line.date <= end).reduce((sum, line) => sum + paise(line.amount), 0) / 100;
}

export function requireSettlementDate(activity: Activity[], invoiceId: string, date: string) {
  const later = activity.find(line => line.invoiceId === invoiceId && line.date > date);
  if (later) throw new Error('The settlement date precedes ' + later.reference + ' on ' + later.date + '.');
}

/** Remaining amount on a customer/supplier opening balance (negative = unused advance). */
export function openingBalanceDue(data: ErpSeedData, opening: PartyOpening, end = '9999-12-31') {
  const lines = partyActivity(data, opening.side).get(opening.partyId) ?? [];
  return lines.filter(line => line.invoiceId === opening.id && line.date <= end).reduce((sum, line) => sum + paise(line.amount), 0) / 100;
}

export function postSupplierPayment(data: ErpSeedData, input: {
  invoiceId: string; amount: number; method: PaymentVoucher['method']; date: string;
}, id: string, role: UserRole) {
  if (role !== 'owner_admin' && role !== 'accounts_officer') throw new Error('An accounts approver must post supplier payments.');
  checkDate(input.date);
  const invoice = data.purchaseInvoices.find(entry => entry.id === input.invoiceId);
  const opening = invoice ? undefined : (data.partyOpenings ?? []).find(entry => entry.id === input.invoiceId && entry.side === 'ap');
  const supplierId = invoice?.supplierId ?? opening?.partyId;
  const supplier = data.suppliers.find(entry => entry.id === supplierId);
  if (invoice) requireSettlementDate(partyActivity(data, 'ap').get(invoice.supplierId) ?? [], invoice.id, input.date);
  if (opening) requireSettlementDate(partyActivity(data, 'ap').get(opening.partyId) ?? [], opening.id, input.date);
  const balance = invoice ? Math.min(supplierInvoiceBalance(data, invoice, input.date), supplierInvoiceBalance(data, invoice))
    : opening ? Math.min(openingBalanceDue(data, opening, input.date), openingBalanceDue(data, opening)) : 0;
  const document = invoice ?? opening;
  if (!document || (invoice && invoice.reversal) || !supplier || input.date < document.date || input.amount <= 0 ||
    paise(input.amount) / 100 !== input.amount || input.amount > balance) {
    throw new Error('Choose an open supplier invoice or opening balance and enter a payment within its balance.');
  }
  if (!['Cash', 'Bank Transfer', 'Cheque'].includes(input.method)) throw new Error('Choose a valid payment method.');
  const reference = documentNumber('SPV', input.date, data.payments.map(entry => entry.voucherNo));
  const cashCode = input.method === 'Cash' ? '1010' : '1020';
  const linkedRef = invoice ? invoice.invoiceNumber : opening!.number;
  const lines: JournalLine[] = [
    { accountCode: '2010', accountName: 'Accounts Payable — Suppliers', debit: input.amount, credit: 0 },
    { accountCode: cashCode, accountName: data.accounts.find(entry => entry.code === cashCode)?.name ?? cashCode, debit: 0, credit: input.amount },
  ];
  const voucher: PaymentVoucher = { id, method: input.method, date: input.date, amount: input.amount, voucherNo: reference,
    payeeType: 'supplier', payeeName: supplier.name, linkedRef, reconciled: false };
  return { reference, data: requireFunds(data, appendJournal({ ...data, payments: [voucher, ...data.payments],
    purchaseInvoices: invoice ? data.purchaseInvoices.map(row => row.id === invoice.id ? { ...row,
      paidAmount: (paise(invoice.paidAmount) + paise(input.amount)) / 100,
      status: supplierInvoiceBalance(data, invoice) === input.amount ? 'paid' : 'partial' } : row) : data.purchaseInvoices,
    suppliers: data.suppliers.map(row => row.id === supplier.id ? { ...row, payableBalance: (paise(row.payableBalance) - paise(input.amount)) / 100 } : row),
  }, { id: 'je-' + id, date: input.date, sourceRef: reference, relatedRef: linkedRef, supplierId: supplier.id,
    description: 'Supplier payment · ' + supplier.name + (opening ? ' · opening balance' : ''), category: 'purchasing', lines,
    entryNo: documentNumber('JV', input.date, data.journalEntries.map(entry => entry.entryNo)) }), input.date) };
}
