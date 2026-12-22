import { requireOpenDate } from './accounting-controls';
import { receiptCostTerms } from './cost-adjustments';
import { allocateCost, allocatePaise, checkStockDate, costIn, costTotal, itemCost, paise, valueMovement, zeroCost } from './inventory-cost';
import type { ErpSeedData } from './erp-seed';
import type { BaseUnit, CatalogItem, GoodsReceipt, JournalLine, ManualReturnReference, OrderLineReference, PurchaseOrder, StockMovement } from './erp-types';
import { availableStock, isPurchasable, itemKind, quantityStep, roundQuantity, stockAsset, validQuantity } from './item-master';
import { postReturnLines, validateManualReturn } from './return-notes';

const round = (value: number) => paise(value) / 100;

export const purchaseAccounts = {
  inventory: { accountCode: '1210', accountName: 'Raw Material Inventory' },
  payable: { accountCode: '2010', accountName: 'Accounts Payable — Suppliers' },
  accrual: { accountCode: '2025', accountName: 'Goods Received Not Invoiced' },
  variance: { accountCode: '5130', accountName: 'Purchase Return Valuation Difference' },
};

export function factoryDate(at = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

export function shiftDate(date: string, days: number) {
  const value = new Date(date + 'T00:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function checkDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || shiftDate(value, 0) !== value) {
    throw new Error('Enter a valid date.');
  }
}

function checkQuantity(value: number, unit: BaseUnit) {
  if (value <= 0 || !validQuantity(value, unit)) {
    throw new Error('Enter a positive quantity in increments of ' + quantityStep(unit) + ' ' + unit + '.');
  }
}

function checkCost(value: number) {
  if (!Number.isFinite(value) || value < 0 || round(value) !== value) {
    throw new Error('Enter an amount of zero or more, with up to two decimal places.');
  }
}

export function receiptAmount(receipt: Pick<GoodsReceipt, 'receivedQty' | 'unitPrice' | 'landedCost'>) {
  return round(receipt.receivedQty * receipt.unitPrice + receipt.landedCost);
}

export function orderProgress(data: ErpSeedData, order: PurchaseOrder) {
  const receipts = data.goodsReceipts.filter((receipt) => receipt.status === 'posted' && !receipt.reversedDate &&
    receipt.poNumber === order.poNumber && receipt.itemId === order.itemId && receipt.supplierId === order.supplierId);
  const unit = data.items.find(item => item.id === order.itemId)?.baseUnit ?? 'pcs';
  const received = roundQuantity(receipts.reduce((sum, receipt) => sum + receipt.receivedQty, 0), unit);
  const returned = roundQuantity(receipts.reduce((sum, receipt) => sum + receiptReturns(data, receipt).quantity, 0), unit);
  const netReceived = roundQuantity(received - returned, unit);
  return { received, returned, netReceived, remaining: Math.max(0, roundQuantity(order.orderedQty - netReceived, unit)) };
}

export function receiptReturns(data: ErpSeedData, receipt: GoodsReceipt) {
  const returns = (data.purchaseReturns ?? []).filter((record) => record.receiptId === receipt.id && !record.reversal);
  return {
    quantity: roundQuantity(returns.reduce((sum, record) => sum + record.quantity, 0), data.items.find(item => item.id === receipt.itemId)?.baseUnit ?? 'pcs'),
    credit: round(returns.reduce((sum, record) => sum + record.credit, 0)),
  };
}

export function receiptInvoice(data: ErpSeedData, receipt: GoodsReceipt) {
  return data.purchaseInvoices.find(invoice => !invoice.reversal && (invoice.grnNumber === receipt.grnNumber || invoice.receiptNumbers?.includes(receipt.grnNumber)));
}

export function receiptBillingDetails(data: ErpSeedData, receipt: GoodsReceipt) {
  const receipts = receipt.deliveryId ? data.goodsReceipts.filter(entry => entry.deliveryId === receipt.deliveryId
    && entry.supplierId === receipt.supplierId && entry.status === 'posted' && !entry.reversedDate) : [receipt];
  const value = round(receipts.reduce((sum, entry) => {
    const terms = receiptCostTerms(data, entry.id);
    return sum + receiptAmount({ ...entry, unitPrice: terms.rate, landedCost: terms.landedCost });
  }, 0));
  const landedCost = round(receipts.reduce((sum, entry) => sum + receiptCostTerms(data, entry.id).landedCost, 0));
  const credits = round(receipts.reduce((sum, entry) => sum + receiptReturns(data, entry).credit, 0));
  return { receipts, value, landedCost, credits, total: round(value - credits) };
}

export function purchaseReturnCredit(receipt: GoodsReceipt, returned: ReturnType<typeof receiptReturns>, quantity: number) {
  return round(round((returned.quantity + quantity) * receipt.unitPrice) - returned.credit);
}

/**
 * Returned goods leave stock at what that receipt cost (bill rate plus its share of freight),
 * not at the item's running average, so the units still on hand keep the cost of the
 * other purchases. Freight shares are allocated cumulatively so repeated partial
 * returns never drift by a paisa. The value is capped at the stock value on hand, and
 * returning the last units takes the whole remaining value.
 */
export function returnedReceiptCost(item: CatalogItem, receipt: GoodsReceipt, terms: { rate: number; landedCost: number },
  alreadyReturned: number, quantity: number) {
  const freight = paise(terms.landedCost);
  const freightShare = allocatePaise(freight, alreadyReturned + quantity, receipt.receivedQty) - allocatePaise(freight, alreadyReturned, receipt.receivedQty);
  return stockAtValue(item, quantity, paise(terms.rate * quantity) + freightShare);
}

/** Takes `quantity` out of stock at a set value in paise (capped at the stock value); the last units take all of it. */
export function stockAtValue(item: CatalogItem, quantity: number, value: number) {
  const stock = itemCost(item);
  const available = costTotal(stock);
  if (quantity >= item.onHand || available <= 0) return quantity >= item.onHand ? stock : zeroCost();
  return allocateCost(stock, Math.min(available, Math.max(0, value)), available);
}

export function documentNumber(prefix: string, date: string, existing: string[]) {
  const head = prefix + '-' + date.slice(0, 4) + '-';
  const sequence = Math.max(0, ...existing.filter((number) => number.startsWith(head))
    .map((number) => Number(number.slice(head.length)) || 0)) + 1;
  return head + String(sequence).padStart(3, '0');
}

/** The number a bill gets when the supplier's own is not typed in: BILL-2026-001, then 002. */
export function nextSupplierReference(data: { purchaseInvoices: { supplierReference?: string }[] }, date: string) {
  return documentNumber('BILL', date, data.purchaseInvoices.map(entry => entry.supplierReference ?? ''));
}

type PurchaseAction =
  | { kind: 'order'; date: string; expectedDate: string; supplierId: string; itemId: string; quantity: number; rate: number }
  | { kind: 'receive'; date: string; orderId: string; quantity: number; gross?: number; tare?: number; supplierLot?: string; spoolCount?: number; freight: number; notes: string }
  | { kind: 'invoice'; date: string; receiptId: string; supplierReference: string }
  | (DirectDelivery & ({ kind: 'direct_invoice'; supplierReference: string } | { kind: 'direct_receipt' }))
  | ({ kind: 'return'; date: string } & (PurchaseReturnInput | { lines: PurchaseReturnInput[] }));

export type PurchaseReturnInput = { quantity: number; reason: string } & ({ receiptId: string } | { manual: ManualReturnReference });
export type PurchaseInvoiceInputLine = OrderLineReference & { itemId: string; quantity: number; rate: number; supplierLot?: string; spoolCount?: number };

export function orderLineKey(line: OrderLineReference & { itemId: string }) {
  return JSON.stringify([line.itemId, line.orderId ?? '', line.externalOrderReference?.trim().toLowerCase() ?? '']);
}
type DirectDelivery = { date: string; supplierId: string; orderId?: string; externalOrderReference?: string;
  vehicleNumber?: string; driverName?: string; notes: string; labor: number; additional: number; lines: PurchaseInvoiceInputLine[] };

export type { PurchaseAction };

export function applyPurchaseAction(data: ErpSeedData, action: PurchaseAction, id: string): { data: ErpSeedData; reference: string } {
  if (data.purchaseOrders.some(order => order.id === id) || data.journalEntries.some(entry => entry.id === 'je-' + id || entry.id.startsWith('je-' + id + '-'))) {
    throw new Error('This purchase action has already been posted.');
  }
  return applyPurchaseLine(data, action, id);
}

function applyPurchaseLine(data: ErpSeedData, action: PurchaseAction, id: string, returnReference?: string,
  deliverySource?: { order?: PurchaseOrder; deliveryId?: string; vehicleNumber?: string; driverName?: string }): { data: ErpSeedData; reference: string } {
  checkDate(action.date);
  if (action.kind !== 'order') requireOpenDate(data, action.date);
  const date = action.date;

  if (action.kind === 'return' && 'lines' in action) {
    const parties = new Set(action.lines.map(line => 'manual' in line ? line.manual.partyId : data.goodsReceipts.find(receipt => receipt.id === line.receiptId)?.supplierId));
    if (parties.size > 1) throw new Error('Use receipts from the same supplier on one return.');
    const reference = documentNumber('DN', date, (data.purchaseReturns ?? []).map(entry => entry.number));
    return postReturnLines(data, action.lines, id, reference, 'Purchase return ' + reference,
      (current, line, lineId) => applyPurchaseLine(current, { ...line, kind: 'return', date }, lineId, reference).data);
  }

  function postJournal(reference: string, description: string, lines: JournalLine[], current = data) {
    if (lines.reduce((sum, line) => sum + paise(line.debit) - paise(line.credit), 0) !== 0) throw new Error('The purchase journal does not balance.');
    const accounts = new Map(current.accounts.map(account => [account.code, account]));
    for (const line of lines) {
      const account = accounts.get(line.accountCode);
      const type = account?.type ?? (['2010', '2025'].includes(line.accountCode) ? 'Liability' : line.accountCode.startsWith('12') ? 'Asset' : 'COGS');
      const delta = type === 'Liability' ? line.credit - line.debit : line.debit - line.credit;
      accounts.set(line.accountCode, {
        code: line.accountCode, name: account?.name ?? line.accountName, type, balance: round((account?.balance ?? 0) + delta),
      });
    }
    const journalEntries = [{
      id: 'je-' + id, entryNo: documentNumber('JV', date, current.journalEntries.map((entry) => entry.entryNo)),
      date, sourceRef: reference, description, category: 'purchasing' as const, lines,
    }, ...current.journalEntries];
    return { accounts: [...accounts.values()], journalEntries };
  }
  function updateSupplier(supplierId: string, delta: number) {
    return data.suppliers.map((supplier) => supplier.id === supplierId
      ? { ...supplier, payableBalance: round(supplier.payableBalance + delta) } : supplier);
  }

  if (action.kind === 'return' && 'manual' in action) {
    const manual = validateManualReturn(action.manual, [
      ...data.purchaseInvoices.map(invoice => invoice.invoiceNumber),
      ...data.purchaseInvoices.filter(invoice => invoice.supplierId === action.manual.partyId).map(invoice => invoice.supplierReference),
      ...data.goodsReceipts.map(receipt => receipt.grnNumber),
    ]);
    const item = data.items.find(entry => entry.id === manual.itemId && isPurchasable(entry));
    if (!item || !data.suppliers.some(entry => entry.id === manual.partyId)) throw new Error('Choose a supplier and a purchasable item.');
    const reason = action.reason.trim();
    const { quantity } = action;
    checkQuantity(quantity, item.baseUnit);
    if (!reason) throw new Error('Enter a reason for the return.');
    if (quantity > availableStock(item)) throw new Error('There is not enough stock to return this quantity.');
    const credit = round(manual.rate * quantity);
    checkStockDate(data, date, [item.id]);
    // The supplier credits what was paid, so the goods leave stock at that rate, not the running average.
    const valuation = valueMovement(item, 'out', quantity, stockAtValue(item, quantity, paise(credit)));
    const value = valuation.fields.totalValue;
    if (!Number.isFinite(credit) || !Number.isFinite(value)) throw new Error('The return amount is too large.');
    const variance = round(value - credit);
    const reference = returnReference ?? documentNumber('DN', date, (data.purchaseReturns ?? []).map(entry => entry.number));
    const lines: JournalLine[] = [
      { ...purchaseAccounts.payable, debit: credit, credit: 0 },
      { ...stockAsset(item), debit: 0, credit: value },
    ];
    if (variance) lines.push({ ...purchaseAccounts.variance, debit: Math.max(0, variance), credit: Math.max(0, -variance) });
    return { reference, data: {
      ...data,
      suppliers: updateSupplier(manual.partyId, -credit),
      purchaseReturns: [{ id, number: reference, manual, date, quantity, credit, reason }, ...(data.purchaseReturns ?? [])],
      items: data.items.map(entry => entry.id === item.id ? valuation.next : entry),
      stockMovements: [{
        id: 'mv-' + id, date, itemId: item.id, direction: 'out', quantity, unit: item.baseUnit,
        ...valuation.fields, ...(quantity < item.onHand ? { receiptCosted: true as const } : {}), sourceType: 'purchase_return', sourceRef: reference,
        notes: manual.reference + ' · ' + reason,
      }, ...data.stockMovements],
      ...postJournal(reference, 'Purchase return against ' + manual.reference, lines),
    } };
  }

  if (action.kind === 'direct_invoice' || action.kind === 'direct_receipt') {
    const supplier = data.suppliers.find(entry => entry.id === action.supplierId);
    const supplierReference = action.kind === 'direct_invoice' ? action.supplierReference.trim() || nextSupplierReference(data, date) : undefined;
    if (!supplier) throw new Error('Choose a supplier.');
    if (supplierReference && data.purchaseInvoices.some(entry => entry.supplierId === supplier.id && [entry.supplierReference, entry.invoiceNumber]
      .some(value => value?.trim().toLowerCase() === supplierReference.toLowerCase()))) throw new Error('This supplier invoice number is already recorded.');
    const sourced = action.lines.map(line => ({
      ...line, orderId: line.orderId ?? action.orderId,
      externalOrderReference: (line.externalOrderReference ?? action.externalOrderReference)?.trim(),
    }));
    if (!sourced.length || new Set(sourced.map(orderLineKey)).size !== sourced.length) throw new Error('Add each material once per order reference.');
    checkCost(action.labor);
    checkCost(action.additional);
    const amounts = sourced.map(line => {
      const item = data.items.find(entry => entry.id === line.itemId && isPurchasable(entry) && entry.status === 'active');
      if (!item) throw new Error('Choose an active purchasable item.');
      checkQuantity(line.quantity, item.baseUnit);
      checkCost(line.rate);
      if (line.rate <= 0) throw new Error('Enter a positive rate for each material.');
      return round(line.quantity * line.rate);
    });
    const subtotal = round(amounts.reduce((sum, amount) => sum + amount, 0));
    const landedCost = round(action.labor + action.additional);
    const total = round(subtotal + landedCost);
    if (!Number.isFinite(total) || subtotal <= 0) throw new Error('Enter a valid material subtotal.');
    const reference = documentNumber('PINV', date, data.purchaseInvoices.map(entry => entry.invoiceNumber));
    const references = new Set<string>();
    let next = data;
    let runningSubtotal = 0;
    let allocated = 0;
    const receiptNumbers = sourced.map((line, index) => {
      const external = line.externalOrderReference;
      const order = data.purchaseOrders.find(entry => entry.id === line.orderId);
      if ((line.orderId && order?.supplierId !== supplier.id) || (order && external)) throw new Error('Choose a purchase order from this supplier.');
      if (external && data.purchaseOrders.some(entry => entry.supplierId === supplier.id && entry.poNumber.toLowerCase() === external.toLowerCase())) {
        throw new Error('This purchase order is already recorded. Select it from the list.');
      }
      if (order && (line.itemId !== order.itemId || line.rate !== order.unitPrice)) throw new Error('Use the material and rate from the selected purchase order.');
      const poNumber = order?.poNumber ?? (external || 'Direct purchase');
      references.add(poNumber);
      runningSubtotal += amounts[index];
      const nextAllocation = index === action.lines.length - 1 ? landedCost : round(landedCost * runningSubtotal / subtotal);
      const freight = round(nextAllocation - allocated);
      allocated = nextAllocation;
      const manualOrder: PurchaseOrder | undefined = order ? undefined : { id: id + '-source', poNumber, supplierId: supplier.id,
        itemId: line.itemId, date, expectedDate: date, orderedQty: line.quantity, unitPrice: line.rate, status: 'open' };
      const result = applyPurchaseLine(next, { kind: 'receive', date, orderId: order?.id ?? '', quantity: line.quantity,
        freight, notes: action.notes, supplierLot: line.supplierLot, spoolCount: line.spoolCount }, id + '-receipt-' + index, undefined, {
          order: manualOrder, deliveryId: action.kind === 'direct_receipt' ? id : undefined,
          vehicleNumber: action.vehicleNumber?.trim(), driverName: action.driverName?.trim(),
        });
      next = result.data;
      return result.reference;
    });
    if (action.kind === 'direct_receipt') return { reference: receiptNumbers.join(', '), data: next };
    return { reference, data: { ...next, suppliers: updateSupplier(supplier.id, total),
      purchaseInvoices: [{ id, invoiceNumber: reference, supplierReference, supplierId: supplier.id, poNumber: [...references].join(', '), grnNumber: receiptNumbers[0], receiptNumbers,
        date, dueDate: shiftDate(date, supplier.paymentTermsDays), subtotal, landedCost, totalAmount: total, paidAmount: 0,
        matchStatus: 'matched', status: 'unpaid', vehicleNumber: action.vehicleNumber?.trim(), driverName: action.driverName?.trim(), notes: action.notes.trim() },
      ...next.purchaseInvoices],
      ...postJournal(reference, 'Supplier invoice for ' + receiptNumbers.join(', '), [
        { ...purchaseAccounts.accrual, debit: total, credit: 0 },
        { ...purchaseAccounts.payable, debit: 0, credit: total },
      ], next),
    } };
  }

  if (action.kind === 'order') {
    const item = data.items.find((candidate) => candidate.id === action.itemId && isPurchasable(candidate) && candidate.status === 'active');
    if (!item || !data.suppliers.some((supplier) => supplier.id === action.supplierId)) throw new Error('Choose a supplier and an active purchasable item.');
    checkDate(action.expectedDate);
    if (action.expectedDate < date) throw new Error('The expected delivery cannot precede the purchase order.');
    checkQuantity(action.quantity, item.baseUnit);
    checkCost(action.rate);
    if (action.rate === 0) throw new Error('Enter the agreed supplier price.');
    const reference = documentNumber('PO', date, data.purchaseOrders.map((order) => order.poNumber));
    const order: PurchaseOrder = {
      id, poNumber: reference, supplierId: action.supplierId, itemId: item.id, date,
      expectedDate: action.expectedDate, orderedQty: action.quantity, unitPrice: action.rate, status: 'open',
    };
    return { data: { ...data, purchaseOrders: [order, ...data.purchaseOrders] }, reference };
  }

  if (action.kind === 'receive') {
    const order = deliverySource?.order ?? data.purchaseOrders.find((candidate) => candidate.id === action.orderId);
    const item = data.items.find((candidate) => candidate.id === order?.itemId);
    if (!order || !item || item.status !== 'active' || !isPurchasable(item)) throw new Error('Choose a purchase order for an active purchasable item.');
    if (date < order.date) throw new Error('The delivery date cannot precede the purchase order.');
    checkQuantity(action.quantity, item.baseUnit);
    checkCost(action.freight);
    if (!deliverySource && item.baseUnit === 'kg' && (action.gross === undefined || action.tare === undefined ||
      !validQuantity(action.gross, 'kg') || !validQuantity(action.tare, 'kg') || roundQuantity(action.gross - action.tare, 'kg') !== action.quantity)) {
      throw new Error('Enter valid gross and empty-container weights.');
    }
    if (action.spoolCount !== undefined && (!Number.isSafeInteger(action.spoolCount) || action.spoolCount <= 0 || itemKind(item) !== 'wire')) {
      throw new Error('Enter a positive whole spool count for winding wire.');
    }
    const available = deliverySource?.order ? order.orderedQty : orderProgress(data, order).remaining;
    if (action.quantity > available) throw new Error('Received quantity exceeds the balance on this order.');
    const reference = documentNumber('GRN', date, data.goodsReceipts.map((receipt) => receipt.grnNumber));
    checkStockDate(data, date, [item.id]);
    const receipt: GoodsReceipt = {
      id, grnNumber: reference, poNumber: order.poNumber, supplierId: order.supplierId, date, itemId: item.id,
      deliveryId: deliverySource?.deliveryId,
      orderedQty: order.orderedQty, receivedQty: action.quantity, unitPrice: order.unitPrice, landedCost: action.freight,
      supplierLot: action.supplierLot?.trim() || undefined, spoolCount: action.spoolCount,
      grossWeightKg: action.gross, tareWeightKg: action.tare, measuredNetWeightKg: item.baseUnit === 'kg' ? action.quantity : undefined,
      vehicleNumber: deliverySource?.vehicleNumber, driverName: deliverySource?.driverName,
      notes: action.notes.trim(), status: 'posted',
    };
    const inventory = (paise(action.quantity * order.unitPrice) + paise(action.freight)) / 100;
    const valuation = valueMovement(item, 'in', action.quantity, costIn('materials', paise(inventory)));
    const movement: StockMovement = {
      id: 'mv-' + id, date, itemId: item.id, direction: 'in', unit: item.baseUnit, quantity: action.quantity,
      ...valuation.fields, sourceType: 'goods_receipt', sourceRef: reference, notes: order.poNumber, lot: receipt.supplierLot,
    };
    const remaining = available - action.quantity;
    return { reference, data: {
      ...data,
      purchaseOrders: data.purchaseOrders.map((entry) => entry.id === order.id
        ? { ...entry, status: remaining > 0 ? 'partially_received' : 'received' } : entry),
      goodsReceipts: [receipt, ...data.goodsReceipts],
      items: data.items.map((entry) => entry.id === item.id ? valuation.next : entry),
      stockMovements: [movement, ...data.stockMovements],
      ...postJournal(reference, 'Material received for ' + order.poNumber, [
        { ...stockAsset(item), debit: inventory, credit: 0 },
        { ...purchaseAccounts.accrual, debit: 0, credit: inventory },
      ]),
    } };
  }

  const receipt = data.goodsReceipts.find((entry) => entry.id === action.receiptId && entry.status === 'posted' && !entry.reversedDate);
  if (!receipt) throw new Error('Choose a posted receipt.');
  if (date < receipt.date) throw new Error('The document date cannot precede the receipt.');
  const invoice = receiptInvoice(data, receipt);
  const returned = receiptReturns(data, receipt);

  if (action.kind === 'invoice') {
    const billing = receiptBillingDetails(data, receipt);
    if (billing.receipts.some(entry => receiptInvoice(data, entry))) throw new Error('An invoice is already linked to this receipt.');
    if (billing.receipts.some(entry => entry.date > date)) throw new Error('The invoice date cannot precede the delivery.');
    const receiptIds = new Set(billing.receipts.map(entry => entry.id));
    if ((data.purchaseReturns ?? []).some(entry => entry.receiptId && !entry.reversal && receiptIds.has(entry.receiptId) && entry.date > date)) {
      throw new Error('The invoice date cannot precede a return included in this invoice.');
    }
    const reference = documentNumber('PINV', date, data.purchaseInvoices.map((entry) => entry.invoiceNumber));
    const supplierReference = action.supplierReference.trim() || nextSupplierReference(data, date);
    if (data.purchaseInvoices.some((entry) => !entry.reversal && entry.supplierId === receipt.supplierId &&
      entry.supplierReference?.toLowerCase() === supplierReference.toLowerCase())) throw new Error('This supplier invoice number is already recorded.');
    if (data.costAdjustments?.some(note => note.receiptId && receiptIds.has(note.receiptId) && note.date > date)) throw new Error('The invoice cannot precede a linked cost adjustment.');
    const { total, landedCost } = billing;
    if (total <= 0) throw new Error('There is no balance to invoice on this receipt.');
    const supplier = data.suppliers.find((entry) => entry.id === receipt.supplierId);
    return { reference, data: {
      ...data,
      suppliers: updateSupplier(receipt.supplierId, total),
      purchaseInvoices: [{
        id, invoiceNumber: reference, supplierReference, supplierId: receipt.supplierId, poNumber: [...new Set(billing.receipts.map(entry => entry.poNumber))].join(', '),
        grnNumber: receipt.grnNumber, date, dueDate: shiftDate(date, supplier?.paymentTermsDays ?? 0),
        receiptNumbers: billing.receipts.map(entry => entry.grnNumber),
        subtotal: round(total - landedCost), landedCost, totalAmount: total,
        vehicleNumber: receipt.vehicleNumber, driverName: receipt.driverName,
        paidAmount: 0, matchStatus: 'matched', status: 'unpaid',
      }, ...data.purchaseInvoices],
      ...postJournal(reference, 'Supplier invoice for ' + receipt.grnNumber, [
        { ...purchaseAccounts.accrual, debit: total, credit: 0 },
        { ...purchaseAccounts.payable, debit: 0, credit: total },
      ]),
    } };
  }

  const item = data.items.find((entry) => entry.id === receipt.itemId);
  if (!item) throw new Error('This receipt has no linked material.');
  if (invoice && date < invoice.date) throw new Error('The purchase return cannot precede the linked invoice.');
  checkQuantity(action.quantity, item.baseUnit);
  if (!action.reason.trim()) throw new Error('Enter a reason for the return.');
  if (action.quantity > roundQuantity(receipt.receivedQty - returned.quantity, item.baseUnit)) throw new Error('The return exceeds the remaining quantity on this receipt.');
  if (action.quantity > availableStock(item)) throw new Error('There is not enough stock to return this quantity.');

  const reference = returnReference ?? documentNumber('DN', date, (data.purchaseReturns ?? []).map((entry) => entry.number));
  const terms = receiptCostTerms(data, receipt.id);
  const credit = purchaseReturnCredit({ ...receipt, unitPrice: terms.rate }, returned, action.quantity);
  checkStockDate(data, date, [item.id]);
  const valuation = valueMovement(item, 'out', action.quantity, returnedReceiptCost(item, receipt, terms, returned.quantity, action.quantity));
  const value = valuation.fields.totalValue;
  const variance = round(value - credit);
  const lines: JournalLine[] = [
    { ...(invoice ? purchaseAccounts.payable : purchaseAccounts.accrual), debit: credit, credit: 0 },
    { ...stockAsset(item), debit: 0, credit: value },
  ];
  if (variance) lines.push({ ...purchaseAccounts.variance, debit: Math.max(0, variance), credit: Math.max(0, -variance) });
  const purchaseOrders = data.purchaseOrders.map((order) => {
    if (order.poNumber !== receipt.poNumber || order.itemId !== receipt.itemId || order.supplierId !== receipt.supplierId) return order;
    const remainingReceived = roundQuantity(orderProgress(data, order).netReceived - action.quantity, item.baseUnit);
    const status = remainingReceived >= order.orderedQty ? 'received' : remainingReceived > 0 ? 'partially_received' : 'open';
    return { ...order, status } as const;
  });
  return { reference, data: {
    ...data,
    purchaseOrders,
    suppliers: invoice ? updateSupplier(receipt.supplierId, -credit) : data.suppliers,
    purchaseReturns: [{ id, number: reference, receiptId: receipt.id, invoiceId: invoice?.id, date, quantity: action.quantity, credit, reason: action.reason.trim() }, ...(data.purchaseReturns ?? [])],
    items: data.items.map((entry) => entry.id === item.id ? valuation.next : entry),
    stockMovements: [{
      id: 'mv-' + id, date, itemId: item.id, direction: 'out', unit: item.baseUnit, quantity: action.quantity,
      ...valuation.fields, ...(action.quantity < item.onHand ? { receiptCosted: true as const } : {}), sourceType: 'purchase_return', sourceRef: reference, notes: receipt.grnNumber + ' · ' + action.reason.trim(),
    }, ...data.stockMovements],
    ...postJournal(reference, 'Purchase return against ' + receipt.grnNumber, lines),
  } };
}
