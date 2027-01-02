import { claimForReturn } from './damage-claims';
import { appendJournal, requireOpenDate } from './accounting-controls';
import { adjustedMovementCost } from './cost-adjustments';
import { allocateCost, allocatePaise, addCost, checkStockDate, costIn, costTotal, lastKnownCost, paise, scaleCost, valueMovement, zeroCost } from './inventory-cost';
import type { ErpSeedData } from './erp-seed';
import { availableStock, roundQuantity } from './item-master';
import type { AccountHead, CatalogItem, JournalLine, ManualReturnReference, PreviousBalance, SalesInvoice, SalesInvoiceDetails, SalesPriceNote, SalesOrder, SalesReturn, SalesOrderLine, UserRole } from './erp-types';
import { checkDate, documentNumber, orderLineKey, shiftDate } from './procurement';
import { postReturnLines, validateManualReturn } from './return-notes';

export const salesAmount = (value: number) => Number.isFinite(value) ? paise(value) / 100 : value;

/** Output sales tax collected on invoices, owed to the tax authority. */
export const SALES_TAX_ACCOUNT: AccountHead = { code: '2210', name: 'Sales Tax Payable', type: 'Liability', balance: 0 };
/** Sales tax on an amount after discount, rounded to paisa. */
export const salesTaxOn = (taxable: number, rate = 0) => rate ? salesAmount(taxable * rate / 100) : 0;
/** The part of a tax-inclusive amount that is sales tax at `rate`. */
export const taxInside = (amount: number, rate = 0) => rate ? salesAmount(amount * rate / (100 + rate)) : 0;

/** Discount, tax and total of an invoice subtotal; a percentage discount wins over an amount. */
export function salesInvoiceTotals(subtotal: number, input: { discount?: number; discountPercent?: number; taxRate?: number }) {
  const discount = input.discountPercent !== undefined ? salesAmount(subtotal * input.discountPercent / 100) : salesAmount(input.discount ?? 0);
  const taxable = salesAmount(subtotal - discount);
  const tax = salesTaxOn(taxable, input.taxRate);
  return { discount, taxable, tax, total: salesAmount(taxable + tax) };
}

/** Days after an invoice that payment is collected: the customer's terms, or 30 when none are set. */
export const collectionDays = (dealer?: { paymentTermsDays?: number }) =>
  dealer?.paymentTermsDays != null && Number.isSafeInteger(dealer.paymentTermsDays) && dealer.paymentTermsDays >= 0 ? dealer.paymentTermsDays : 30;

const withTaxAccount = (accounts: AccountHead[]) => accounts.some(account => account.code === SALES_TAX_ACCOUNT.code) ? accounts : [...accounts, SALES_TAX_ACCOUNT];
type SaleLines = { dealerId: string } & ({ lines: SalesOrderLine[] } | SalesOrderLine);

export type SaleAction =
  | ({ kind: 'order'; date: string; deliveryDate?: string; editOrderId?: string } & SaleLines)
  | ({ kind: 'invoice'; date: string; orderId?: string; discount: number; discountPercent?: number; taxRate?: number; draft?: boolean; draftId?: string;
      notes?: string; vehicleNumber?: string; driverName?: string; externalOrderReference?: string; previousBalance?: PreviousBalance } & SaleLines)
  | ({ kind: 'return'; date: string } & (SalesReturnInput | { lines: SalesReturnInput[] }))
  | { kind: 'correct_invoice_details'; date: string; invoiceId: string; details: SalesInvoiceDetails; discount?: number; lines?: { quantity: number; unitPrice: number }[]; reason: string;
      /** Left out to keep what the invoice has; null prints no previous balance. */
      previousBalance?: PreviousBalance | null }
  | { kind: 'void_invoice'; date: string; invoiceId: string; reason: string }
  | { kind: 'delete_invoice_draft'; date: string; invoiceId: string };

export type SalesReturnInput = { quantity: number; reason: string; condition?: 'saleable' | 'quarantine' } & ({ invoiceId: string; lineIndex: number } | { manual: ManualReturnReference });

/** Splits a price correction's revenue (paise, excluding tax) over its lines in proportion to each line's change. */
export function lineRevenueSplit(lineDeltas: number[], revenue: number, taxRate = 0) {
  const total = lineDeltas.reduce((sum, value) => sum + value, 0);
  const shares = lineDeltas.map(value => total ? Math.round(value * revenue / total) : Math.round(value * 100 / (100 + taxRate)));
  let last = 0;
  lineDeltas.forEach((value, index) => { if (value) last = index; });
  if (shares.length) shares[last] += revenue - shares.reduce((sum, value) => sum + value, 0);
  return shares;
}

function checkedPreviousBalance(value?: PreviousBalance | null): PreviousBalance | undefined {
  if (!value || value.source === 'records') return value ? { source: 'records' } : undefined;
  const { amount } = value;
  if (!Number.isFinite(amount) || amount < 0 || salesAmount(amount) !== amount) throw new Error('Enter a valid previous balance.');
  return amount ? { source: 'typed', amount } : undefined;
}
const previousBalanceText = (value?: PreviousBalance) => !value ? 'Not shown' : value.source === 'records' ? 'From the customer’s account'
  : 'PKR ' + value.amount.toLocaleString('en-PK', { maximumFractionDigits: 2 }) + ' (typed)';

export function salesInvoiceDetails(data: ErpSeedData, invoice: SalesInvoice): SalesInvoiceDetails {
  const dispatch = data.dispatches.find(entry => entry.invoiceNumber === invoice.invoiceNumber);
  return {
    notes: invoice.notes ?? '',
    vehicleNumber: (dispatch?.vehicleNumber === 'Pending Loading' ? invoice.vehicleNumber : dispatch?.vehicleNumber ?? invoice.vehicleNumber) ?? '',
    driverName: dispatch?.driverName ?? invoice.driverName ?? '',
  };
}

export function invoiceDiscountJournal(data: ErpSeedData, invoice: SalesInvoice, role: UserRole) {
  if (role !== 'owner_admin' && role !== 'accounts_officer' || invoice.voidedDate) return;
  return data.journalEntries.find(entry => entry.sourceRef === invoice.invoiceNumber && entry.category === 'sales' &&
    entry.lines.some(line => line.accountCode === '1100') && entry.lines.some(line => line.accountCode === '4010'));
}

export function invoicePriceTerms(data: ErpSeedData, invoice: SalesInvoice) {
  const note = data.salesPriceNotes?.find(entry => entry.invoiceId === invoice.id);
  return { unitPrices: note?.unitPrices ?? invoice.lines.map(line => line.unitPrice), discount: note?.discount ?? invoice.discount };
}

function priceLineAllocations(invoice: SalesInvoice, unitPrices: number[], discount: number) {
  const gross = invoice.lines.map((line, index) => paise(line.qty * unitPrices[index]));
  const subtotal = gross.reduce((sum, amount) => sum + amount, 0);
  const taxable = subtotal - paise(discount);
  if (taxable < 0) throw new Error('The discount cannot exceed the invoice subtotal.');
  // Line values include the invoice's sales tax, so credits and corrections move the customer balance by the full amount.
  const net = taxable + paise(salesTaxOn(taxable / 100, invoice.taxRate));
  let cumulative = 0;
  let previous = 0;
  return gross.map(value => {
    cumulative += value;
    const allocated = subtotal ? allocatePaise(net, cumulative, subtotal, 1) : 0;
    const lineNet = allocated - previous;
    previous = allocated;
    return lineNet;
  });
}

const typedText = (value: string | undefined, max: number) => (value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Name, code, specification and unit of a sales line, whether the product is in the items list or was typed on the invoice. */
export function saleLineProduct(line: Pick<SalesOrderLine, 'itemId' | 'description' | 'specification' | 'unit'> | undefined, item?: CatalogItem) {
  return { name: item?.name ?? line?.description ?? 'Finished product', sku: item?.sku, specification: line?.specification || undefined,
    unit: (!item && line?.unit) || 'units' };
}

type SaleProduct = Pick<SalesOrderLine, 'itemId' | 'description' | 'specification'>;
/** What makes two sales lines the same product: the item, or for a typed product its name and specification. */
export const saleProductKey = (line: SaleProduct) => line.itemId ||
  'typed:' + JSON.stringify([typedText(line.description, 120).toLowerCase(), typedText(line.specification, 200).toLowerCase()]);

/** One key per product and order reference. */
export const saleLineKey = (line: SalesOrderLine) => orderLineKey({ ...line, itemId: saleProductKey(line) });

/** Marks each line the free stock cannot cover, in line order, so it is billed without taking stock. */
export function billShortLinesWithoutStock<T extends SalesOrderLine>(data: ErpSeedData, lines: T[]): T[] {
  const left = new Map(data.items.map(item => [item.id, availableStock(item)]));
  return lines.map(line => {
    const free = left.get(line.itemId) ?? 0;
    if (line.itemId && line.quantity <= free) {
      left.set(line.itemId, free - line.quantity);
      return { ...line, noStock: undefined };
    }
    return { ...line, noStock: true };
  });
}

/** The sales order a line was billed against. A typed product counts only when it was on that order itself. */
const lineOrderId = (invoice: SalesInvoice, line: SalesInvoice['lines'][number]) => line.orderId ?? (line.itemId ? invoice.salesOrderId : undefined);

export function salesOrderLines(order: SalesOrder): SalesOrderLine[] {
  return 'lines' in order ? order.lines : [{ itemId: order.itemId, quantity: order.quantity, unitPrice: order.unitPrice }];
}

export function orderInvoiced(data: ErpSeedData, order: SalesOrder, product?: SaleProduct) {
  const key = product && saleProductKey(product);
  return data.salesInvoices.filter(invoice => invoice.status === 'posted' && !invoice.voidedDate)
    .reduce((sum, invoice) => sum + invoice.lines.reduce((quantity, line) => quantity +
      (lineOrderId(invoice, line) === order.id && (!key || saleProductKey(line) === key) ? line.qty : 0), 0), 0);
}

export function invoiceOrderReferences(data: ErpSeedData, invoice: SalesInvoice) {
  return [...new Set(invoice.lines.flatMap(line => {
    const orderId = line.orderId ?? invoice.salesOrderId;
    const reference = orderId ? data.salesOrders?.find(order => order.id === orderId)?.number
      : line.externalOrderReference ?? invoice.externalOrderReference;
    return reference ? [reference] : [];
  }))];
}

export function invoiceBalance(data: ErpSeedData, invoice: SalesInvoice) {
  const credits = (data.salesReturns ?? []).filter(entry => entry.invoiceId === invoice.id && !entry.reversal).reduce((sum, entry) => sum + entry.credit, 0);
  const notes = (data.salesPriceNotes ?? []).filter(note => note.invoiceId === invoice.id).reduce((sum, note) => sum + note.amount, 0);
  const refunds = (data.customerRefunds ?? []).filter(row => row.invoiceId === invoice.id).reduce((sum, row) => sum + row.amount, 0);
  return salesAmount(invoice.totalAmount + notes - invoice.paidAmount - credits + refunds);
}

export function dispatchDate(data: ErpSeedData, invoice: SalesInvoice) {
  const dispatch = data.dispatches.find(entry => entry.invoiceNumber === invoice.invoiceNumber);
  const status = dispatch?.status ?? invoice.dispatchStatus;
  if (invoice.status !== 'posted' || invoice.voidedDate || status === 'ready_to_ship') return undefined;
  return dispatch?.dispatchedDate ?? dispatch?.date ?? invoice.date;
}

function returnMovementCost(data: ErpSeedData, id: string, fallback: number) {
  const move = data.stockMovements.find(entry => entry.id === 'mv-' + id);
  return move?.cost ? adjustedMovementCost(data, move) : costIn('unclassified', paise(fallback));
}

export function returnAmounts(data: ErpSeedData, invoice: SalesInvoice, lineIndex: number, quantity: number) {
  const line = invoice.lines[lineIndex];
  const prior = (data.salesReturns ?? []).filter(entry => entry.invoiceId === invoice.id && entry.lineIndex === lineIndex && !entry.reversal);
  const returned = prior.reduce((sum, entry) => sum + entry.quantity, 0);
  const terms = invoicePriceTerms(data, invoice);
  const lineNet = priceLineAllocations(invoice, terms.unitPrices, terms.discount)[lineIndex];
  const eligible = quantity > 0 && returned + quantity <= line.qty;
  const credit = eligible ? (allocatePaise(lineNet, returned + quantity, line.qty) - allocatePaise(lineNet, returned, line.qty)) / 100 : 0;
  const original = data.stockMovements.find(move => move.id === line.stockMovementId);
  const originalCost = original?.cost ? adjustedMovementCost(data, original) : costIn('unclassified', paise(line.lineCogs));
  const previousCost = prior.reduce((sum, entry) => addCost(sum, returnMovementCost(data, entry.id, entry.recoveredCost)), zeroCost());
  const returnCost = quantity <= line.qty - returned && quantity > 0
    ? addCost(allocateCost(originalCost, returned + quantity, line.qty), previousCost, -1) : zeroCost();
  return {
    remaining: line.qty - returned,
    cost: returnCost,
    credit,
    tax: taxInside(credit, invoice.taxRate),
    recoveredCost: costTotal(returnCost) / 100,
  };
}

export function applySale(data: ErpSeedData, action: SaleAction, id: string, actor?: { at: string; role: UserRole }): { data: ErpSeedData; reference: string } {
  if ((data.salesOrders ?? []).some(order => order.id === id && action.kind === 'order' && !action.editOrderId) ||
      data.journalEntries.some(entry => entry.id === 'je-' + id || entry.id.startsWith('je-' + id + '-'))) {
    throw new Error('This sales action has already been posted.');
  }
  return applySaleLine(data, action, id, actor);
}

function applySaleLine(data: ErpSeedData, action: SaleAction, id: string, actor?: { at: string; role: UserRole }, returnReference?: string): { data: ErpSeedData; reference: string } {
  const { date } = action;
  checkDate(date);

  if (action.kind === 'delete_invoice_draft') {
    const invoice = data.salesInvoices.find(entry => entry.id === action.invoiceId);
    if (!invoice || invoice.status !== 'draft') throw new Error('Only draft invoices can be deleted.');
    return { reference: invoice.invoiceNumber, data: {
      ...data,
      salesInvoices: data.salesInvoices.filter(entry => entry.id !== invoice.id),
      deletedSalesDraftNumbers: [...(data.deletedSalesDraftNumbers ?? []), invoice.invoiceNumber],
    } };
  }

  if (action.kind === 'correct_invoice_details' || action.kind === 'void_invoice') {
    const invoice = data.salesInvoices.find(entry => entry.id === action.invoiceId && entry.status === 'posted');
    if (!invoice || !actor || invoice.voidedDate || !invoiceDiscountJournal(data, invoice, actor.role)) {
      throw new Error('An accounts approver and a posted invoice with accounting history are required.');
    }
    requireOpenDate(data, date);
    if (date < invoice.date || (data.salesPriceNotes ?? []).some(note => note.invoiceId === invoice.id && note.date > date) ||
      (data.salesReturns ?? []).some(row => row.invoiceId === invoice.id && (row.date > date || (row.reversal && row.reversal.date > date)))) {
      throw new Error('The correction cannot precede the invoice or its later corrections.');
    }
    const reason = action.reason.trim();
    if (!reason) throw new Error('Enter a reason for the correction.');
    const terms = invoicePriceTerms(data, invoice);
    const voiding = action.kind === 'void_invoice';
    if (voiding && (dispatchDate(data, invoice) || data.salesReturns?.some(entry => entry.invoiceId === invoice.id && !entry.reversal))) {
      throw new Error('Record a physical return for an invoice that has shipped.');
    }
    const requested = voiding ? undefined : action.lines;
    if (requested && (requested.length !== invoice.lines.length || requested.some((line, index) => line.quantity !== invoice.lines[index].qty))) {
      throw new Error('Reverse and reissue an unshipped invoice, or record the physical return for shipped quantities.');
    }
    const unitPrices = requested?.map(line => line.unitPrice) ?? terms.unitPrices;
    const discount = voiding ? terms.discount : action.discount ?? terms.discount;
    if (unitPrices.some(rate => !Number.isFinite(rate) || rate <= 0 || salesAmount(rate) !== rate) ||
        !Number.isFinite(discount) || discount < 0 || salesAmount(discount) !== discount) throw new Error('Enter valid rates and discount.');
    const oldValues = priceLineAllocations(invoice, terms.unitPrices, terms.discount);
    const newValues = priceLineAllocations(invoice, unitPrices, discount);
    const lineDeltas = invoice.lines.map((line, index) => {
      const returned = (data.salesReturns ?? []).filter(entry => entry.invoiceId === invoice.id && entry.lineIndex === index && !entry.reversal)
        .reduce((qty, entry) => qty + entry.quantity, 0);
      const retained = line.qty - returned;
      const previous = oldValues[index] - allocatePaise(oldValues[index], returned, line.qty);
      const revised = voiding ? 0 : newValues[index] - allocatePaise(newValues[index], line.qty - retained, line.qty);
      return revised - previous;
    });
    const delta = lineDeltas.reduce((sum, value) => sum + value, 0) / 100;
    const previousBalance = voiding || action.previousBalance === undefined ? invoice.previousBalance : checkedPreviousBalance(action.previousBalance);
    const before = { ...salesInvoiceDetails(data, invoice), discount: terms.discount, items: terms.unitPrices.join(', '), previousBalance: previousBalanceText(invoice.previousBalance) };
    const after = voiding ? before : {
      notes: action.details.notes.trim(), vehicleNumber: action.details.vehicleNumber.trim(), driverName: action.details.driverName.trim(),
      discount, items: unitPrices.join(', '), previousBalance: previousBalanceText(previousBalance),
    };
    if (!voiding && dispatchDate(data, invoice) && before.vehicleNumber && !after.vehicleNumber) {
      throw new Error('Keep a vehicle number on a shipment that has already left the factory.');
    }
    const changedPrice = discount !== terms.discount || unitPrices.some((rate, index) => rate !== terms.unitPrices[index]);
    if (!voiding && !changedPrice && before.notes === after.notes && before.vehicleNumber === after.vehicleNumber && before.driverName === after.driverName &&
        before.previousBalance === after.previousBalance) {
      throw new Error('Change at least one invoice detail.');
    }
    const correction = { id, ...actor, reason, before, after };
    let next: ErpSeedData = {
      ...data,
      salesInvoices: data.salesInvoices.map(entry => entry.id !== invoice.id ? entry : {
        ...entry, ...(voiding ? { voidedDate: date } : { notes: after.notes, driverName: after.driverName, vehicleNumber: after.vehicleNumber, previousBalance }),
        detailCorrections: [correction, ...(entry.detailCorrections ?? [])],
      }),
      dispatches: voiding ? data.dispatches :
        data.dispatches.map(entry => entry.invoiceNumber !== invoice.invoiceNumber ? entry :
          { ...entry, vehicleNumber: after.vehicleNumber || 'Pending Loading', driverName: after.driverName }),
    };
    if (!voiding && !changedPrice) return { reference: invoice.invoiceNumber, data: next };
    const number = documentNumber(delta > 0 ? 'SDB' : 'SCR', date, (data.salesPriceNotes ?? []).map(note => note.number));
    const note: SalesPriceNote = { id, number, date, invoiceId: invoice.id, discount, unitPrices, amount: delta, reason, ...actor, voidsInvoice: voiding };
    // A price correction restates the invoice's own date, so that month's sales and profit show the right price. A void
    // brings stock back and stays on the day it is posted.
    const posted = voiding ? date : invoice.date;
    if (!voiding) {
      note.postedDate = posted;
      if (data.accountingClosedThrough && posted <= data.accountingClosedThrough) {
        throw new Error('This correction restates ' + posted + ', but accounting is closed through ' + data.accountingClosedThrough + '. Reopen that period first.');
      }
    }
    const lines: JournalLine[] = [];
    if (invoice.taxRate) next = { ...next, accounts: withTaxAccount(next.accounts) };
    const line = (accountCode: string, amount: number) => {
      if (amount) lines.push({ accountCode, accountName: next.accounts.find(account => account.code === accountCode)?.name ?? accountCode,
        debit: Math.max(0, amount), credit: Math.max(0, -amount) });
    };
    // Split the change between revenue and the sales tax owed.
    const returnedAny = (data.salesReturns ?? []).some(entry => entry.invoiceId === invoice.id && !entry.reversal);
    const taxOf = (prices: number[], cut: number) => salesTaxOn(salesAmount(invoice.lines.reduce((sum, row, index) => sum + salesAmount(row.qty * prices[index]), 0) - cut), invoice.taxRate);
    const taxDelta = !invoice.taxRate ? 0 : returnedAny ? taxInside(delta, invoice.taxRate)
      : salesAmount((voiding ? 0 : taxOf(unitPrices, discount)) - taxOf(terms.unitPrices, terms.discount));
    line('1100', delta);
    line('4010', -salesAmount(delta - taxDelta));
    note.lineRevenue = lineRevenueSplit(lineDeltas, paise(delta - taxDelta), invoice.taxRate).map(value => value / 100);
    line(SALES_TAX_ACCOUNT.code, -taxDelta);
    if (voiding) {
      const items = new Map(next.items.map(item => [item.id, item]));
      const stocked = invoice.lines.filter(entry => !entry.noStock);
      checkStockDate(data, date, stocked.map(entry => entry.itemId));
      const moves = stocked.map(entry => {
        const original = data.stockMovements.find(move => move.id === entry.stockMovementId);
        if (!original?.cost) throw new Error('The invoice stock issue has no verified cost trace. Review the legacy opening data first.');
        const valuation = valueMovement(items.get(entry.itemId)!, 'in', entry.qty, adjustedMovementCost(data, original));
        items.set(entry.itemId, valuation.next);
        line('1230', valuation.fields.totalValue);
        line('5010', -valuation.fields.totalValue);
        return { ...original, ...valuation.fields, id: original.id + '-rev', reversesMovementId: original.id,
          date, direction: 'in' as const, sourceRef: number, notes: reason };
      });
      next = { ...next, items: [...items.values()], stockMovements: [...moves.reverse(), ...next.stockMovements] };
    }
    next = { ...next, dealers: updateDealer(invoice.dealerId, delta), salesPriceNotes: [note, ...(data.salesPriceNotes ?? [])] };
    return { reference: number, data: appendJournal(next, {
      id: 'je-' + id, entryNo: documentNumber('JV', posted, data.journalEntries.map(entry => entry.entryNo)), date: posted,
      sourceRef: number, relatedRef: invoice.invoiceNumber, dealerId: invoice.dealerId,
      description: reason + (posted !== date ? ' · restated to ' + posted : ''), category: 'sales', lines,
    }) };
  }

  function post(reference: string, description: string, lines: JournalLine[]) {
    const taxed = lines.some(line => line.accountCode === SALES_TAX_ACCOUNT.code);
    const posted = appendJournal(taxed ? { ...data, accounts: withTaxAccount(data.accounts) } : data, {
      id: 'je-' + id, entryNo: documentNumber('JV', date, data.journalEntries.map(entry => entry.entryNo)),
      date, sourceRef: reference, description, category: 'sales', lines,
    });
    return { accounts: posted.accounts, journalEntries: posted.journalEntries };
  }

  function updateDealer(dealerId: string, amount: number) {
    return data.dealers.map(dealer => dealer.id === dealerId ? {
      ...dealer,
      outstandingBalance: salesAmount(dealer.outstandingBalance + amount),
    } : dealer);
  }

  if (action.kind === 'return') {
    if ('lines' in action) {
      const parties = new Set(action.lines.map(line => 'manual' in line ? line.manual.partyId : data.salesInvoices.find(invoice => invoice.id === line.invoiceId)?.dealerId));
      if (parties.size > 1) throw new Error('Use invoices from the same customer on one return.');
      const reference = documentNumber('SR', date, (data.salesReturns ?? []).map(entry => entry.number));
      return postReturnLines(data, action.lines, id, reference, 'Sales return ' + reference,
        (current, line, lineId) => applySaleLine(current, { ...line, kind: 'return', date }, lineId, actor, reference).data);
    }
    const { quantity } = action;
    if (!Number.isSafeInteger(quantity) || quantity <= 0) throw new Error('Enter a positive whole number of units.');
    const manual = 'manual' in action ? validateManualReturn(action.manual, data.salesInvoices.map(invoice => invoice.invoiceNumber)) : undefined;
    const invoice = 'invoiceId' in action ? data.salesInvoices.find(entry => entry.id === action.invoiceId) : undefined;
    const lineIndex = 'lineIndex' in action ? action.lineIndex : -1;
    const line = invoice?.lines[lineIndex];
    const item = data.items.find(entry => entry.id === (manual?.itemId ?? line?.itemId));
    const creditOnly = Boolean(line?.noStock);
    const dealerId = manual?.partyId ?? invoice?.dealerId;
    if (!dealerId || !data.dealers.some(entry => entry.id === dealerId) || (!creditOnly && item?.role !== 'finished_good')) throw new Error('Choose a customer and a finished product.');
    const source = manual?.reference ?? invoice?.invoiceNumber ?? '';
    const reason = action.reason.trim();
    if (!reason) throw new Error('Enter a reason for the return.');
    let credit = salesAmount((manual?.rate ?? 0) * quantity);
    let tax = 0;
    if (item && !creditOnly) checkStockDate(data, date, [item.id]);
    // With no invoice to trace, fans return at the current average, or at the last cost on record when none are in stock.
    // With units in stock they carry the stock's own split of materials and labour, so profit reports stay itemised.
    let returnCost = !item || creditOnly ? zeroCost() : item.onHand > 0 && item.inventoryCost
      ? scaleCost(item.inventoryCost, paise(item.weightedAvgCost * quantity))
      : costIn('unclassified', paise(lastKnownCost(item, data.stockMovements) * quantity));
    if (!manual) {
      const dispatched = invoice && dispatchDate(data, invoice);
      if (!invoice || !line || !dispatched) throw new Error('Choose a finished product from a dispatched invoice.');
      if (date < dispatched || date < invoice.date || data.salesPriceNotes?.some(note => note.invoiceId === invoice.id && note.date > date)) {
        throw new Error('The return date cannot precede the sale, dispatch, or a later price correction.');
      }
      const amounts = returnAmounts(data, invoice, lineIndex, quantity);
      if (quantity > amounts.remaining) throw new Error('This quantity exceeds the units still eligible for return.');
      credit = amounts.credit;
      tax = amounts.tax;
      returnCost = amounts.cost;
    }
    const recoveredCost = costTotal(returnCost) / 100;
    if (!Number.isFinite(credit) || !Number.isFinite(recoveredCost)) throw new Error('The return amount is too large.');
    const returns = data.salesReturns ?? [];
    const reference = returnReference ?? documentNumber('SR', date, returns.map(entry => entry.number));
    const credits: JournalLine[] = [
      { accountCode: '4010', accountName: 'Wholesale Sales Revenue', debit: salesAmount(credit - tax), credit: 0 },
      ...(tax ? [{ accountCode: SALES_TAX_ACCOUNT.code, accountName: SALES_TAX_ACCOUNT.name, debit: tax, credit: 0 }] : []),
      { accountCode: '1100', accountName: 'Accounts Receivable — Dealers', debit: 0, credit },
    ];
    // A line billed without stock never left the stock records, so its return credits the customer and nothing else.
    if (!item || creditOnly) {
      if (action.condition === 'quarantine') throw new Error('This line was billed without stock, so there is no stock to hold for inspection.');
      const entry: SalesReturn = { id, number: reference, date, quantity, credit, ...(tax ? { tax } : {}), recoveredCost: 0, reason, noStock: true,
        invoiceId: invoice!.id, lineIndex };
      return { reference, data: { ...data, salesReturns: [entry, ...returns], dealers: updateDealer(dealerId, -credit),
        ...post(reference, 'Sales return against ' + source, credits) } };
    }
    const valuation = valueMovement(item, 'in', quantity, returnCost);
    const condition = action.condition === 'quarantine' ? 'quarantine' as const : 'saleable' as const;
    const returnedItem = condition === 'quarantine' ? { ...valuation.next, heldQty: roundQuantity((item.heldQty ?? 0) + quantity, item.baseUnit) } : valuation.next;
    const entry: SalesReturn = { id, number: reference, date, quantity, credit, ...(tax ? { tax } : {}), recoveredCost, reason, condition,
      ...(manual ? { manual } : { invoiceId: invoice!.id, lineIndex }) };
    // A unit held for inspection opens a damage claim, where it is inspected and restocked or scrapped.
    const claim = condition === 'quarantine' ? claimForReturn(data, entry, actor?.role ?? 'owner_admin') : undefined;
    return { reference, data: {
      ...data,
      salesReturns: [entry, ...returns],
      ...(claim ? { damageClaims: [claim, ...(data.damageClaims ?? [])] } : {}),
      items: data.items.map(entry => entry.id === item.id ? returnedItem : entry),
      dealers: updateDealer(dealerId, -credit),
      stockMovements: [{
        id: 'mv-' + id, date, itemId: item.id, direction: 'in', unit: item.baseUnit, quantity,
        ...valuation.fields, costSourceMovementId: line?.stockMovementId, sourceType: 'sales_return', sourceRef: reference, notes: source + ' · ' + reason + (condition === 'quarantine' ? ' · Quality hold' : ''),
      }, ...data.stockMovements],
      ...post(reference, 'Sales return against ' + source, [
        ...credits,
        { accountCode: '1230', accountName: 'Finished Goods Inventory', debit: recoveredCost, credit: 0 },
        { accountCode: '5010', accountName: 'Cost of Goods Sold', debit: 0, credit: recoveredCost },
      ]),
    } };
  }

  const dealer = data.dealers.find(entry => entry.id === action.dealerId);
  if (!dealer) throw new Error('Choose a customer.');
  const requested: SalesOrderLine[] = 'lines' in action ? action.lines : [{ itemId: action.itemId, quantity: action.quantity, unitPrice: action.unitPrice }];
  const sourced = requested.map(line => action.kind !== 'invoice' ? line
    // A typed product can be added beside the order, so it is linked only when the line itself names the order.
    : { ...line, orderId: line.orderId ?? (line.itemId ? action.orderId : undefined),
      externalOrderReference: (line.externalOrderReference ?? action.externalOrderReference)?.trim() });
  if (!sourced.length || new Set(sourced.map(line => action.kind === 'invoice' ? saleLineKey(line) : saleProductKey(line))).size !== sourced.length) {
    throw new Error('Add each product once per order reference.');
  }
  const quantities = new Map<string, number>();
  const valuedItems = new Map<string, (typeof data.items)[number]>();
  const lines = sourced.map(({ itemId, quantity, unitPrice, orderId, externalOrderReference, ...typed }, index) => {
    const item = data.items.find(entry => entry.id === itemId && entry.role === 'finished_good' && entry.status === 'active');
    const description = !itemId ? typedText(typed.description, 120) : '';
    if (!item && !description) throw new Error(itemId ? 'Choose an active finished product.' : 'Choose a product or type its name.');
    const lineTotal = salesAmount(quantity * unitPrice);
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || !Number.isFinite(lineTotal) || unitPrice <= 0 || salesAmount(unitPrice) !== unitPrice) {
      throw new Error('Enter a positive whole quantity and a valid unit price for ' + (item?.name ?? description) + '.');
    }
    const invoicing = action.kind === 'invoice' && !action.draft;
    const specification = typedText(typed.specification, 200);
    const text = { ...(description ? { description, unit: typedText(typed.unit, 20) || 'units' } : {}), ...(specification ? { specification } : {}) };
    // Billed without stock: the customer is charged, and stock and its cost stay as they are.
    if (!item || (invoicing && typed.noStock)) {
      return { item, itemId, orderId, externalOrderReference, qty: quantity, unitPrice, lineTotal, unitCogs: 0, lineCogs: 0,
        valuation: undefined, stockMovementId: undefined, text: { ...text, ...(invoicing ? { noStock: true } : {}) } };
    }
    const totalQuantity = (quantities.get(itemId) ?? 0) + quantity;
    quantities.set(itemId, totalQuantity);
    if (invoicing && totalQuantity > availableStock(item)) throw new Error('There are only ' + availableStock(item) + ' units in stock that are available for ' + item.name + '.');
    if (invoicing) checkStockDate(data, date, [item.id]);
    const valuation = invoicing ? valueMovement(valuedItems.get(itemId) ?? item, 'out', quantity) : undefined;
    if (valuation) valuedItems.set(itemId, valuation.next);
    return { item, itemId, orderId, externalOrderReference, qty: quantity, unitPrice, lineTotal,
      unitCogs: valuation?.fields.unitCost ?? 0, lineCogs: valuation?.fields.totalValue ?? 0,
      valuation: valuation?.fields, stockMovementId: invoicing ? 'mv-' + id + '-' + index : undefined, text };
  });
  if (action.kind === 'order') {
    if (action.deliveryDate) {
      checkDate(action.deliveryDate);
      if (action.deliveryDate < date) throw new Error('Delivery cannot precede the order date.');
    }
    const orders = data.salesOrders ?? [];
    const previous = action.editOrderId ? orders.find(order => order.id === action.editOrderId) : undefined;
    if (action.editOrderId && !previous) throw new Error('This sales order could not be found.');
    if (previous) {
      const linked = data.salesInvoices.flatMap(invoice => invoice.lines
        .filter(line => lineOrderId(invoice, line) === previous.id).map(line => ({ invoice, line })));
      if (linked.some(({ invoice, line }) => invoice.dealerId !== dealer.id || invoice.date < date ||
          !requested.some(item => saleProductKey(item) === saleProductKey(line) && item.unitPrice === line.unitPrice &&
            item.quantity >= Math.max(line.qty, orderInvoiced(data, previous, line))))) {
        throw new Error('Keep the customer, products, rates, and quantities already used on linked invoices.');
      }
    }
    const reference = previous?.number ?? documentNumber('SO', date, orders.map(entry => entry.number));
    const order: SalesOrder = { id: previous?.id ?? id, number: reference, dealerId: dealer.id, date,
      deliveryDate: action.deliveryDate, lines: lines.map(({ itemId, qty, unitPrice, text }) => ({ itemId, ...text, quantity: qty, unitPrice })) };
    return { reference, data: { ...data, salesOrders: previous
      ? orders.map(entry => entry.id === previous.id ? order : entry) : [order, ...orders] } };
  }

  for (const line of lines) {
    const external = line.externalOrderReference;
    if (external && (line.orderId || data.salesOrders?.some(order => order.dealerId === dealer.id && order.number.toLowerCase() === external.toLowerCase()))) {
      throw new Error('This sales order is already recorded. Select it from the list.');
    }
    if (action.orderId && (line.itemId || line.orderId) && line.orderId !== action.orderId) throw new Error('This invoice is linked to a different sales order.');
    if (!line.orderId) continue;
    const order = data.salesOrders?.find(entry => entry.id === line.orderId);
    if (!order || order.dealerId !== dealer.id || date < order.date) throw new Error('The invoice must match the sales order and its date.');
    const ordered = salesOrderLines(order).find(entry => saleProductKey(entry) === saleProductKey({ ...line, ...line.text }));
    if (!ordered || ordered.unitPrice !== line.unitPrice || line.qty > ordered.quantity - orderInvoiced(data, order, { itemId: line.itemId, ...line.text })) {
      throw new Error('Check the quantity still to invoice for ' + (line.item?.name ?? line.text.description) + '.');
    }
  }
  const subtotal = salesAmount(lines.reduce((sum, line) => sum + line.lineTotal, 0));
  const { discountPercent, taxRate } = action;
  if (discountPercent !== undefined && (!Number.isFinite(discountPercent) || discountPercent < 0 || discountPercent > 100 || salesAmount(discountPercent) !== discountPercent)) {
    throw new Error('Enter a discount between 0% and 100%.');
  }
  if (taxRate !== undefined && (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100 || salesAmount(taxRate) !== taxRate)) {
    throw new Error('Enter a sales tax rate between 0% and 100%.');
  }
  const totals = salesInvoiceTotals(subtotal, { discount: action.discount, discountPercent, taxRate });
  if (!Number.isFinite(totals.discount) || totals.discount < 0 || totals.discount > subtotal || (discountPercent === undefined && salesAmount(action.discount) !== action.discount)) {
    throw new Error('Enter a discount between zero and the invoice subtotal.');
  }
  const draft = action.draftId ? data.salesInvoices.find(entry => entry.id === action.draftId) : undefined;
  if (action.draftId && (!draft || draft.status !== 'draft' || draft.salesOrderId !== action.orderId)) throw new Error('Only draft invoices can be edited.');
  const reference = draft?.invoiceNumber ?? documentNumber('INV', date, [
    ...data.salesInvoices.map(entry => entry.invoiceNumber), ...(data.deletedSalesDraftNumbers ?? []),
  ]);
  const issue = documentNumber('ISS', date, data.salesInvoices.map(entry => entry.stockIssueRef));
  const shipment = documentNumber('DSP', date, data.dispatches.map(entry => entry.dispatchNumber));
  const total = totals.total;
  const stocked = lines.filter(line => line.valuation);
  const cost = salesAmount(lines.reduce((sum, line) => sum + line.lineCogs, 0));
  const previousBalance = checkedPreviousBalance(action.previousBalance);
  const invoice: SalesInvoice = {
    id: draft?.id ?? id, invoiceNumber: reference, dealerId: dealer.id, salesOrderId: action.orderId, date, dueDate: shiftDate(date, collectionDays(dealer)),
    notes: action.notes?.trim(), vehicleNumber: action.vehicleNumber?.trim(), driverName: action.driverName?.trim(),
    externalOrderReference: action.externalOrderReference?.trim(),
    lines: lines.map(({ itemId, orderId, externalOrderReference, qty, unitPrice, unitCogs, lineTotal, lineCogs, stockMovementId, text }) =>
      ({ itemId, ...text, orderId, externalOrderReference, qty, unitPrice, unitCogs, lineTotal, lineCogs, stockMovementId })),
    subtotal, discount: totals.discount, ...(discountPercent ? { discountPercent } : {}),
    ...(taxRate ? { taxRate, tax: totals.tax } : {}), totalAmount: total, paidAmount: 0, totalCogs: action.draft ? 0 : cost, stockIssueRef: stocked.length ? issue : '',
    dispatchStatus: 'ready_to_ship', status: action.draft ? 'draft' : 'posted', ...(previousBalance ? { previousBalance } : {}),
  };
  const salesInvoices = [invoice, ...data.salesInvoices.filter(entry => entry.id !== draft?.id)];
  if (action.draft) return { reference, data: { ...data, salesInvoices } };
  return { reference, data: {
    ...data,
    salesInvoices,
    dispatches: [{
      id: 'dispatch-' + id, dispatchNumber: shipment, invoiceNumber: reference, dealerId: dealer.id, date,
      vehicleNumber: invoice.vehicleNumber || 'Pending Loading', driverName: invoice.driverName, biltyNumber: 'Pending Gate Pass',
      cartons: lines.reduce((sum, line) => sum + line.qty, 0), status: 'ready_to_ship',
    }, ...data.dispatches],
    items: data.items.map(entry => valuedItems.get(entry.id) ?? entry),
    dealers: updateDealer(dealer.id, total),
    stockMovements: [...stocked.map(line => ({
      id: line.stockMovementId!, date, itemId: line.itemId, direction: 'out' as const, unit: line.item!.baseUnit, quantity: line.qty,
      ...line.valuation!, sourceType: 'sales_invoice' as const, sourceRef: reference, notes: dealer.name + ' · ' + issue,
    })).reverse(), ...data.stockMovements],
    ...post(reference, 'Sales invoice for ' + dealer.name, [
      { accountCode: '1100', accountName: 'Accounts Receivable — Dealers', debit: total, credit: 0 },
      { accountCode: '4010', accountName: 'Wholesale Sales Revenue', debit: 0, credit: totals.taxable },
      ...(totals.tax ? [{ accountCode: SALES_TAX_ACCOUNT.code, accountName: SALES_TAX_ACCOUNT.name, debit: 0, credit: totals.tax }] : []),
      ...(stocked.length ? [
        { accountCode: '5010', accountName: 'Cost of Goods Sold', debit: cost, credit: 0 },
        { accountCode: '1230', accountName: 'Finished Goods Inventory', debit: 0, credit: cost },
      ] : []),
    ]),
  } };
}

export function customerDispatches(data: ErpSeedData, from: string, to: string) {
  const results = new Map<string, { customerId: string; sent: number; returned: number; invoices: number; lastDispatch: string }>();
  function customer(id: string) {
    const entry = results.get(id) ?? { customerId: id, sent: 0, returned: 0, invoices: 0, lastDispatch: '' };
    results.set(id, entry);
    return entry;
  }
  const fans = new Set(data.items.filter(entry => entry.role === 'finished_good').map(entry => entry.id));
  for (const invoice of data.salesInvoices) {
    const date = dispatchDate(data, invoice);
    if (!date || date < from || date > to) continue;
    const quantity = invoice.lines.reduce((sum, line) => !line.itemId || fans.has(line.itemId) ? sum + line.qty : sum, 0);
    if (!quantity) continue;
    const row = customer(invoice.dealerId);
    row.sent += quantity;
    row.invoices++;
    if (row.lastDispatch < date) row.lastDispatch = date;
  }
  for (const entry of data.salesReturns ?? []) {
    const invoice = data.salesInvoices.find(record => record.id === entry.invoiceId);
    const dealerId = entry.manual?.partyId ?? invoice?.dealerId;
    if (dealerId && entry.date >= from && entry.date <= to) customer(dealerId).returned += entry.quantity;
    if (dealerId && entry.reversal && entry.reversal.date >= from && entry.reversal.date <= to) customer(dealerId).returned -= entry.quantity;
  }
  return [...results.values()].sort((a, b) => b.lastDispatch.localeCompare(a.lastDispatch));
}
