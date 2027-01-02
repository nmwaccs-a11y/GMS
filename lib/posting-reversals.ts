import { appendJournal, requireOpenDate } from './accounting-controls';
import { adjustedMovementCost } from './cost-adjustments';
import type { ErpSeedData } from './erp-seed';
import type { JournalEntry, StockMovement, UserRole } from './erp-types';
import { checkStockDate, paise, valueMovement } from './inventory-cost';
import { availableStock, roundQuantity } from './item-master';
import { isDirectPayment, reverseDirectPayment } from './direct-payments';
import { partyActivity, requireSettlementDate } from './party-ledger';
import { checkDate, documentNumber, orderProgress, receiptInvoice } from './procurement';

export type ReversalInput = { kind: 'sales_return' | 'purchase_return' | 'goods_receipt' | 'purchase_invoice' | 'customer_payment' | 'supplier_payment' | 'scrap_adjustment';
  reference: string; reason: string; date: string };

export function reversePosting(data: ErpSeedData, input: ReversalInput, id: string, role: UserRole) {
  const { date, reference, kind } = input;
  const reason = input.reason.trim();
  if (role !== 'owner_admin' && role !== 'accounts_officer') throw new Error('An accounts approver must reverse posted documents.');
  checkDate(date);
  requireOpenDate(data, date);
  if (!reason) throw new Error('Enter a reason for the reversal.');
  const journals = data.journalEntries.filter(entry => entry.sourceRef === reference);
  if (journals.length !== 1) throw new Error('The posted document does not have one verified journal.');
  const original = journals[0];
  if (original.date > date || data.journalEntries.some(entry => entry.reversesEntryId === original.id)) {
    throw new Error('The reversal date must follow the original posting, and an entry can be reversed only once.');
  }
  const number = documentNumber('REV', date, data.journalEntries.map(entry => entry.sourceRef));
  if (kind === 'customer_payment' || kind === 'supplier_payment') {
    // A customer who paid our supplier is one entry with two sides: both are undone, whichever list it is reversed from.
    if (isDirectPayment(data, reference)) return { reference: number, data: reverseDirectPayment(data, original, { number, date, reason }, id) };
  }
  const reversal = { number, date };
  let next = { ...data };
  let dealerId: string | undefined;
  let supplierId: string | undefined;
  let balanceDelta = 0;
  if (kind === 'customer_payment') {
    const row = data.customerReceipts.find(entry => entry.receiptNumber === reference && !entry.reversal);
    if (!row || original.category !== 'receipt') throw new Error('Choose a posted customer receipt.');
    const invoice = row.manualInvoice ? undefined : data.salesInvoices.find(entry => entry.invoiceNumber === row.invoiceNumber && entry.dealerId === row.dealerId);
    if (invoice) requireSettlementDate(partyActivity(data, 'ar').get(row.dealerId) ?? [], invoice.id, date);
    dealerId = row.dealerId;
    balanceDelta = paise(row.amount);
    next.customerReceipts = data.customerReceipts.map(entry => entry.id === row.id ? { ...entry, reversal } : entry);
    next.salesInvoices = data.salesInvoices.map(entry => !row.manualInvoice && entry.invoiceNumber === row.invoiceNumber
      ? { ...entry, paidAmount: (paise(entry.paidAmount) - balanceDelta) / 100 } : entry);
  } else if (kind === 'supplier_payment') {
    const row = data.payments.find(entry => entry.voucherNo === reference && entry.payeeType === 'supplier' && !entry.reversal);
    const invoice = data.purchaseInvoices.find(entry => entry.invoiceNumber === row?.linkedRef);
    if (!row || !invoice || !data.journalEntries.some(entry => entry.id === original.id && entry.supplierId === invoice.supplierId) || row.reconciled) {
      throw new Error('Choose an unreconciled supplier payment with its original allocation and journal.');
    }
    requireSettlementDate(partyActivity(data, 'ap').get(invoice.supplierId) ?? [], invoice.id, date);
    balanceDelta = paise(row.amount);
    supplierId = invoice.supplierId;
    next.payments = data.payments.map(entry => entry.id === row.id ? { ...entry, reversal } : entry);
    next.purchaseInvoices = data.purchaseInvoices.map(entry => entry.id !== invoice.id ? entry : {
      ...entry, paidAmount: (paise(entry.paidAmount) - balanceDelta) / 100, status: entry.paidAmount > row.amount ? 'partial' : 'unpaid',
    });
  } else if (kind === 'purchase_invoice') {
    const invoice = data.purchaseInvoices.find(row => row.invoiceNumber === reference && !row.reversal);
    if (!invoice || original.category !== 'purchasing' || !original.lines.some(line => line.accountCode === '2010' && line.credit === invoice.totalAmount) ||
      invoice.paidAmount !== 0 || data.costAdjustments?.some(note => note.invoiceId === invoice.id) ||
      data.purchaseReturns?.some(note => note.invoiceId === invoice.id && !note.reversal)) {
      throw new Error('Resolve payments, returns, and cost adjustments before reversing this supplier invoice.');
    }
    supplierId = invoice.supplierId;
    balanceDelta = -paise(invoice.totalAmount);
    next.purchaseInvoices = data.purchaseInvoices.map(row => row === invoice ? { ...row, reversal } : row);
  } else {
    const sales = kind === 'sales_return' ? (data.salesReturns ?? []).filter(row => row.number === reference && !row.reversal) : [];
    const purchases = kind === 'purchase_return' ? (data.purchaseReturns ?? []).filter(row => row.number === reference && !row.reversal) : [];
    const receipt = kind === 'goods_receipt' ? data.goodsReceipts.find(row => row.grnNumber === reference && !row.reversedDate) : undefined;
    const adjustment = kind === 'scrap_adjustment' && original.category === 'adjustment';
    if (!sales.length && !purchases.length && !receipt && !adjustment) throw new Error('Choose an active return, receipt, or stock adjustment.');
    if (receipt && (receiptInvoice(data, receipt) || data.purchaseReturns?.some(row => row.receiptId === receipt.id && !row.reversal) ||
      data.costAdjustments?.some(note => note.receiptId === receipt.id))) throw new Error('Review the linked supplier invoice, returns and cost adjustments before reversing this receipt.');
    if (purchases.some(row => !row.invoiceId && row.receiptId && data.purchaseInvoices.some(invoice => {
      const receipt = data.goodsReceipts.find(entry => entry.id === row.receiptId);
      return receipt && (invoice.grnNumber === receipt.grnNumber || invoice.receiptNumbers?.includes(receipt.grnNumber));
    }))) throw new Error('The supplier invoice already reflects this debit note. Review the invoice before reversing it.');
    const settledClaim = data.damageClaims?.find(claim => claim.resolution && sales.some(row => row.id === claim.source?.salesReturnId));
    if (settledClaim) throw new Error('Damage claim ' + settledClaim.number + ' has already settled this return. It cannot be reversed.');
    if (sales.length) dealerId = sales[0].manual?.partyId ?? data.salesInvoices.find(invoice => invoice.id === sales[0].invoiceId)?.dealerId;
    if (purchases.length) supplierId = purchases[0].manual?.partyId ?? data.purchaseInvoices.find(invoice => invoice.id === purchases[0].invoiceId)?.supplierId;
    balanceDelta = [...sales, ...purchases].reduce((sum, row) => sum + paise(row.credit), 0);
    const moves = data.stockMovements.filter(move => move.sourceRef === reference && move.sourceType === kind);
    // A return of a line billed without stock has no stock movement to take back.
    if (moves.length !== sales.filter(row => !row.noStock).length + purchases.length + Number(Boolean(receipt)) + Number(adjustment) || moves.some(move => !move.cost)) {
      throw new Error('The original stock movements are incomplete. Reconcile the document before reversing it.');
    }
    checkStockDate(data, date, moves.map(move => move.itemId));
    const items = new Map(data.items.map(item => [item.id, item]));
    const reverseMoves: StockMovement[] = moves.map(move => {
      const originalItem = items.get(move.itemId)!;
      const quarantined = sales.some(row => 'mv-' + row.id === move.id && row.condition === 'quarantine');
      if (quarantined && (originalItem.heldQty ?? 0) < move.quantity) throw new Error('The return hold has already been released.');
      const item = quarantined ? { ...originalItem, heldQty: roundQuantity((originalItem.heldQty ?? 0) - move.quantity, originalItem.baseUnit) } : originalItem;
      if (move.direction === 'in' && (move.quantity > availableStock(item) || data.stockMovements.slice(0, data.stockMovements.indexOf(move))
        .some(later => later.itemId === move.itemId && later.sourceRef !== reference))) {
        throw new Error(item.name + ' has later stock activity. Resolve the dependent stock movements first.');
      }
      const adjusted = adjustedMovementCost(data, move);
      if (Object.keys(adjusted).some(key => adjusted[key as keyof typeof adjusted] !== move.cost![key as keyof typeof adjusted])) {
        throw new Error('The movement has a later cost adjustment. Review the linked valuation before reversing it.');
      }
      const direction = move.direction === 'in' ? 'out' : 'in';
      const valuation = valueMovement(item, direction, move.quantity, adjusted);
      items.set(item.id, valuation.next);
      return { ...move, ...valuation.fields, id: move.id + '-rev', reversesMovementId: move.id, date, direction, sourceRef: number, notes: reason };
    });
    next = { ...next, items: [...items.values()], stockMovements: [...reverseMoves.reverse(), ...data.stockMovements],
      salesReturns: data.salesReturns?.map(row => sales.includes(row) ? { ...row, reversal } : row),
      // An open damage claim for a reversed return has nothing left to inspect.
      ...(data.damageClaims?.some(claim => sales.some(row => row.id === claim.source?.salesReturnId)) ? {
        damageClaims: data.damageClaims.map(claim => sales.some(row => row.id === claim.source?.salesReturnId) && !claim.cancelled
          ? { ...claim, cancelled: { date, reason: 'Sales return ' + reference + ' reversed · ' + reason } } : claim) } : {}),
      purchaseReturns: data.purchaseReturns?.map(row => purchases.includes(row) ? { ...row, reversal } : row),
      goodsReceipts: data.goodsReceipts.map(row => row === receipt ? { ...row, reversedDate: date } : row),
    };
    next.purchaseOrders = data.purchaseOrders.map(order => {
      const progress = orderProgress(next, order);
      return { ...order, status: progress.remaining === 0 ? 'received' : progress.netReceived > 0 ? 'partially_received' : 'open' };
    });
  }
  if (dealerId) next.dealers = data.dealers.map(row => row.id === dealerId ? { ...row, outstandingBalance: (paise(row.outstandingBalance) + balanceDelta) / 100 } : row);
  if (supplierId) next.suppliers = data.suppliers.map(row => row.id === supplierId ? { ...row, payableBalance: (paise(row.payableBalance) + balanceDelta) / 100 } : row);
  const journal: JournalEntry = { ...original, id: 'je-' + id, entryNo: documentNumber('JV', date, data.journalEntries.map(row => row.entryNo)),
    date, relatedRef: reference, reversesEntryId: original.id, sourceRef: number, dealerId, supplierId,
    description: 'Reversal of ' + reference + ' · ' + reason, lines: original.lines.map(line => ({ ...line, debit: line.credit, credit: line.debit })) };
  return { reference: number, data: appendJournal(next, journal) };
}
